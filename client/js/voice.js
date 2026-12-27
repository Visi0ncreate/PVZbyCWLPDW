// Czat głosowy. W prywatnych lobby dźwięk idzie bezpośrednio między przeglądarkami (WebRTC, każdy z każdym), a serwer gry tylko
// pomaga się połączyć. W publicznych idzie przez serwer (voiceRelay.js), żeby obcy nie poznali swoich adresów IP.
// O tym, kto dostaje głos, decyduje nadawca: przeciwnik nie dostaje rozmów drużyny, a daleki gracz kanału „W pobliżu”.
import { settings, onSettings } from './settings.js';
import { actionsOf, mouseKey, capturing } from './keys.js';
import { audioCtx } from './audio.js';
import { Uplink, Downlink, canSpeak } from './voiceRelay.js';
import { teamHears, nearGain, VOICE_RANGE } from '/shared/voice.js';

const KEYS = { voiceTeam: 'team', voiceNear: 'near' }; // czynności z keys.js
const CH_PL = { team: 'Drużyna', near: 'W pobliżu' };
const TAIL_MS = 250;           // tyle nadajemy jeszcze po puszczeniu klawisza – nie ucina końcówek słów
const TICK_MS = 100;
const CONNECT_MS = 15000;      // po tylu ms bez połączenia próbujemy od nowa
const RETRY_MAX_MS = 60000;
const SPEAK_LEVEL = 0.02, SPEAK_HOLD_MS = 500; // od jakiego poziomu mikrofonu pokazujemy „mówi” przy stale włączonym
const BITRATE = 32000;
const MIC_MSG = {
  denied: 'Przeglądarka blokuje mikrofon. Kliknij ikonę przy adresie strony, zezwól na mikrofon i spróbuj ponownie. Innych nadal słyszysz.',
  none: 'Nie znaleziono mikrofonu. Innych nadal słyszysz.',
  insecure: 'Mikrofon działa tylko na stronie z https:// albo na localhost. Innych nadal słyszysz.',
  error: 'Nie udało się włączyć mikrofonu. Może używa go inny program. Innych nadal słyszysz.',
};
const newId = () => [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join('');

class Voice {
  constructor() {
    this.sid = newId(); this.ice = []; this.relay = false;
    this.silenced = new Set(); // id graczy wyciszonych tylko u mnie
    this.up = new Uplink((b) => this.net.sendAudio(b));
    this.peers = new Map();  // id gracza -> { id, sid, n, pc, sender, audio, track, ch, sp, … }
    this.held = [];          // wciśnięte klawisze mówienia, ostatni wygrywa
    this.tail = null;        // { ch, until }
    this.micState = 'off'; this.mics = []; this.track = null; this.stream = null; this.micNo = 0; this.testing = false;
    this.level = 0; this.loudAt = -1e9; this.sent = ''; this.onChange = null;
  }

  init(net, app, toast) {
    this.net = net; this.app = app; this.toast = toast; this.hud = document.getElementById('voiceHud');
    this.on = settings().voiceOn; this.mic = settings().voiceMic;
    window.addEventListener('keydown', (e) => this.onKey(e, true), true);
    window.addEventListener('keyup', (e) => this.onKey(e, false), true);
    window.addEventListener('mousedown', (e) => this.onKey(mouseKey(e), true), true);
    window.addEventListener('mouseup', (e) => this.onKey(mouseKey(e), false), true);
    window.addEventListener('blur', () => { this.held = []; this.tick(); });
    // przeglądarka może wstrzymać dźwięk do pierwszego kliknięcia
    for (const ev of ['pointerdown', 'keydown']) window.addEventListener(ev, () => { for (const p of this.peers.values()) if (p.audio?.paused) p.audio.play().catch(() => {}); });
    navigator.mediaDevices?.addEventListener?.('devicechange', () => this.listMics());
    onSettings(() => this.onSettings());
    setInterval(() => this.tick(), TICK_MS);
  }

  // ---------------- lobby i ustawienia
  get lobby() { return this.app.lobby; }
  playerOf(id) { return this.lobby?.players.find((p) => p.id === id); }
  onWelcome(m) { this.ice = m.ice || []; this.relay = !!m.relay; this.net.send({ t: 'voice', sid: this.on ? this.sid : null }); }
  onSettings() {
    const s = settings();
    if (s.voiceOn !== this.on) {
      this.on = s.voiceOn; this.held = [];
      if (this.app.pid && this.lobby) this.net.send({ t: 'voice', sid: this.on ? this.sid : null });
      if (!this.on) this.testing = false;
      this.onLobby();
    }
    if (s.voiceMic !== this.mic) { this.mic = s.voiceMic; if (this.micState !== 'off') this.openMic(); }
    this.tick();
  }
  // Wołane po każdej wiadomości o lobby i po wyjściu do menu
  onLobby() {
    const joined = this.on && this.playerOf(this.app.pid)?.vc === this.sid;
    const want = new Map(joined ? this.lobby.players.filter((p) => p.vc && p.id !== this.app.pid).map((p) => [p.id, p.vc]) : []);
    for (const [id, p] of this.peers) if (want.get(id) !== p.sid) { this.closePc(p); this.peers.delete(id); }
    for (const [id, sid] of want) {
      if (this.peers.has(id)) continue;
      const p = { id, sid, n: 0, tries: 0, pc: null, ch: null, sp: 0, track: null, q: Promise.resolve() };
      this.peers.set(id, p);
      if (this.relay) { p.rx = new Downlink(); p.ok = true; } else if (this.offers(p)) this.dial(p);
    }
    if (joined && this.micState === 'off') this.openMic();
    if (!this.on || (!this.lobby && !this.testing)) this.closeMic();
    this.sent = ''; // drużyny albo skład mogły się zmienić – powtórz, kto na czym nadaje
    this.tick(); this.onChange?.(false);
  }

  // ---------------- mikrofon
  async openMic() {
    const no = ++this.micNo;
    if (!navigator.mediaDevices?.getUserMedia) return this.setMic(no, window.isSecureContext ? 'none' : 'insecure');
    if (this.micState !== 'on') this.micState = 'ask'; // przeglądarka pokazuje pytanie – drugiego nie zadajemy
    const base = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
    let stream = null, err = null;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: this.mic ? { ...base, deviceId: { exact: this.mic } } : base }); } catch (e) { err = e; }
    // wybrany mikrofon jest odłączony – bierzemy domyślny, wybór zostaje na później
    if (!stream && this.mic && err.name !== 'NotAllowedError' && no === this.micNo) try { stream = await navigator.mediaDevices.getUserMedia({ audio: base }); } catch (e) { err = e; }
    if (no !== this.micNo) { stream?.getTracks().forEach((t) => t.stop()); return; } // w międzyczasie wybrano inny albo wyłączono
    if (!stream) return this.setMic(no, { NotAllowedError: 'denied', SecurityError: 'denied', NotFoundError: 'none' }[err.name] || 'error');
    this.dropStream();
    this.stream = stream; this.track = stream.getAudioTracks()[0];
    this.track.onended = () => { if (no === this.micNo) this.openMic(); }; // odłączony w trakcie gry
    this.meterCtx = null;
    this.setMic(no, 'on');
    this.listMics();
  }
  setMic(no, state) {
    if (state !== 'on') this.dropStream();
    const changed = this.micState !== state; this.micState = state;
    if (changed && MIC_MSG[state]) this.toast(MIC_MSG[state], 9000);
    this.tick(); this.onChange?.(true);
  }
  dropStream() {
    this.stream?.getTracks().forEach((t) => { t.onended = null; t.stop(); });
    this.src?.disconnect(); this.src = this.analyser = this.meterCtx = null;
    this.stream = this.track = null; this.level = 0;
  }
  closeMic() { if (this.micState === 'off') return; this.micNo++; this.micState = 'off'; this.dropStream(); this.onChange?.(true); }
  // Podgląd mikrofonu w ustawieniach, także poza lobby; zamknięcie okna w menu głównym wyłącza mikrofon
  testMic(on) {
    if (on) { this.testing = true; if (this.micState !== 'on') this.openMic(); return; }
    if (this.testing && !this.lobby) { this.testing = false; this.closeMic(); }
    this.testing = false;
  }
  async listMics() {
    try {
      const all = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications');
      const key = (l) => l.map((d) => d.deviceId + d.label).join();
      if (key(all) === key(this.mics)) return;
      const back = this.mic && all.some((d) => d.deviceId === this.mic) && !this.mics.some((d) => d.deviceId === this.mic);
      this.mics = all; this.onChange?.(true);
      if ((back && this.micState === 'on' && this.track?.getSettings().deviceId !== this.mic) || (all.length && this.micState === 'none')) this.openMic(); // wybrany mikrofon wrócił
    } catch { /* przeglądarka nie podaje listy – zostaje domyślny */ }
  }
  measure(now) {
    const ctx = audioCtx();
    if (!this.stream || !ctx || ctx.state !== 'running') { this.level = 0; return; }
    if (this.meterCtx !== ctx) {
      this.meterCtx = ctx;
      try { this.src = ctx.createMediaStreamSource(this.stream); this.analyser = ctx.createAnalyser(); this.analyser.fftSize = 1024; this.buf = new Uint8Array(1024); this.src.connect(this.analyser); }
      catch { this.analyser = null; } // brak miernika nie przeszkadza w rozmowie
    }
    if (!this.analyser) { this.level = 0; this.loudAt = now; return; }
    this.analyser.getByteTimeDomainData(this.buf);
    let sum = 0; for (const v of this.buf) sum += ((v - 128) / 128) ** 2;
    this.level = Math.max(Math.sqrt(sum / this.buf.length), this.level * 0.6);
    if (this.level > SPEAK_LEVEL) this.loudAt = now;
  }

  // ---------------- mówienie
  onKey(e, down) {
    const ch = KEYS[actionsOf(e.code).find((a) => KEYS[a])];
    if (!ch || (down && capturing())) return;
    if (!down) {
      if (!this.held.includes(ch)) return;
      this.held = this.held.filter((c) => c !== ch); this.tail = { ch, until: performance.now() + TAIL_MS };
      return this.tick();
    }
    const el = e.target, typing = el?.tagName === 'SELECT' || el?.tagName === 'TEXTAREA' || (el?.tagName === 'INPUT' && el.type !== 'range' && el.type !== 'checkbox');
    if (e.repeat || typing || !this.on || !this.lobby) return;
    if (this.relay && !canSpeak()) {
      if (performance.now() - (this.oldAt ?? -1e9) > 10000) { this.oldAt = performance.now(); this.toast('Ta przeglądarka nie obsługuje rozmów w publicznych lobby. Zaktualizuj ją albo użyj Chrome.', 6000); }
      return;
    }
    if (this.micState !== 'on') { // po odmowie pytamy ponownie dopiero, gdy ktoś naprawdę chce mówić
      if (this.micState !== 'off' && this.micState !== 'ask' && performance.now() - (this.askedAt ?? -1e9) > 10000) { this.askedAt = performance.now(); this.openMic(); }
      return;
    }
    this.held = [...this.held.filter((c) => c !== ch), ch];
    this.tick();
  }
  channel(now) {
    if (!this.on || !this.lobby || !this.track) return null;
    if (this.held.length) return this.held.at(-1);
    if (this.tail && now < this.tail.until) return this.tail.ch;
    return settings().voiceMode === 'open' ? settings().voiceCh : null;
  }
  // Odległość do gracza (m): 0 poza rundą (lobby, przerwa, wyniki), nieskończoność, gdy runda się dopiero wczytuje
  dist(id) {
    if (this.lobby?.state !== 'game') return 0;
    const g = this.app.game, a = g?.players.get(this.app.pid), b = g?.players.get(id);
    return a && b ? Math.hypot(a.tx - b.tx, a.ty - b.ty, a.tz - b.tz) : Infinity;
  }
  tick() {
    const now = performance.now();
    if (now - (this.measuredAt ?? 0) > 40) { this.measuredAt = now; this.measure(now); }
    const ch = this.channel(now), me = this.playerOf(this.app.pid), mode = this.lobby?.settings.mode, vol = (settings().voiceVol / 100) * Math.min(1, settings().master / 80);
    const sp = !!ch && (this.held.length > 0 || settings().voiceMode === 'ptt' || now - this.loudAt < SPEAK_HOLD_MS);
    const st = `${ch}|${sp}`;
    if (st !== this.sent) { this.sent = st; if (this.peers.size) this.net.send({ t: 'vt', ch, sp: sp ? 1 : 0 }); }
    let heard = false;
    for (const p of this.peers.values()) {
      const who = this.playerOf(p.id);
      const to = ch === 'team' ? teamHears(me, who, mode) : ch === 'near' ? this.dist(p.id) < VOICE_RANGE + 5 : false;
      heard ||= to;
      const track = to ? this.track : null;
      if (p.sender && p.track !== track) { p.track = track; p.sender.replaceTrack(track).catch(() => {}); }
      p.gain = p.ch === 'team' ? (teamHears(who, me, mode) ? 1 : 0) : p.ch === 'near' ? nearGain(this.dist(p.id)) : 0;
      if (this.silenced.has(p.id)) p.gain = 0;
      if (p.ch || this.silenced.has(p.id)) p.rx?.setGain(p.gain * vol); // po puszczeniu klawisza niech dogra to, co już przyszło
      if (p.audio) p.audio.volume += (Math.min(1, p.gain * vol) - p.audio.volume) * (p.gain ? 0.6 : 1);
    }
    if (this.relay) { this.up.live = heard && sp; this.up.keep = !!ch; this.up.tap(this.meterCtx, this.lobby && this.on ? this.src : null); }
    else if (this.up.src) this.up.tap(null, null);
    this.drawHud(ch, sp);
  }
  // Paczka głosu z serwera: 8 znaków id mówiącego i dźwięk
  onAudio(buf) {
    const p = this.peers.get(String.fromCharCode(...new Uint8Array(buf, 0, 8)));
    if (this.relay) p?.rx?.push(audioCtx(), new Uint8Array(buf, 8));
  }
  others() { return this.on && this.lobby ? this.lobby.players.filter((p) => p.vc && p.id !== this.app.pid) : []; }
  silence(id, on) { if (on) this.silenced.add(id); else this.silenced.delete(id); this.tick(); }
  onTalk(m) { const p = this.peers.get(m.from); if (p) { p.ch = m.ch; p.sp = m.sp; this.tick(); } }

  // ---------------- połączenia: dzwoni gracz z mniejszym id, drugi odbiera
  offers(p) { return this.app.pid < p.id; }
  signal(p, o) { this.net.send({ t: 'rtc', to: p.id, sid: p.sid, n: p.n, ...o }); }
  closePc(p) {
    clearTimeout(p.timer); p.rx?.close(); p.rx = null;
    if (p.pc) { p.pc.onicecandidate = p.pc.ontrack = p.pc.onconnectionstatechange = null; p.pc.close(); }
    if (p.audio) { p.audio.pause(); p.audio.srcObject = null; }
    p.pc = p.sender = p.audio = p.track = null; p.ok = false; p.cands = [];
  }
  newPc(p, n) {
    this.closePc(p); p.n = n;
    const pc = p.pc = new RTCPeerConnection({ iceServers: this.ice });
    pc.onicecandidate = (e) => { if (e.candidate?.candidate) this.signal(p, { c: e.candidate.toJSON() }); };
    pc.ontrack = (e) => {
      const a = p.audio = new Audio(); a.autoplay = true; a.volume = 0; a.srcObject = new MediaStream([e.track]);
      a.play().catch(() => {}); // ponowimy po kliknięciu
    };
    pc.onconnectionstatechange = () => {
      const s = pc.connectionState;
      p.ok = s === 'connected';
      if (p.ok) { p.tries = 0; clearTimeout(p.timer); this.limitBitrate(p); }
      if (s === 'failed') { if (this.offers(p)) this.redial(p); else this.signal(p, { again: 1 }); }
      this.onChange?.(false);
    };
    return pc;
  }
  async limitBitrate(p) {
    try { const q = p.sender.getParameters(); if (!q.encodings?.length) return; q.encodings[0].maxBitrate = BITRATE; await p.sender.setParameters(q); } catch { /* bez limitu też działa */ }
  }
  async dial(p) {
    const pc = this.newPc(p, p.n + 1);
    p.timer = setTimeout(() => { if (p.pc === pc && !p.ok) this.redial(p); }, CONNECT_MS);
    try {
      p.sender = pc.addTransceiver('audio', { direction: 'sendrecv' }).sender;
      await pc.setLocalDescription(await pc.createOffer());
      if (p.pc === pc) this.signal(p, { d: { type: 'offer', sdp: pc.localDescription.sdp } });
    } catch (e) { if (p.pc === pc) console.warn('Czat głosowy: nie udało się zadzwonić', e); }
    this.tick();
  }
  redial(p) {
    if (this.peers.get(p.id) !== p) return;
    clearTimeout(p.timer);
    p.timer = setTimeout(() => { if (this.peers.get(p.id) === p) this.dial(p); }, Math.min(RETRY_MAX_MS, 1000 * 2 ** p.tries++));
  }
  onRtc(m) {
    const p = this.peers.get(m.from);
    if (!p || this.relay || p.sid !== m.sid) return;
    p.q = p.q.then(() => this.handleRtc(p, m)).catch((e) => console.warn('Czat głosowy: błąd połączenia', e)); // po kolei
  }
  async handleRtc(p, m) {
    if (this.peers.get(p.id) !== p) return;
    if (m.d?.type === 'offer' && !this.offers(p)) {
      const pc = this.newPc(p, m.n);
      await pc.setRemoteDescription(m.d);
      const t = pc.getTransceivers()[0]; t.direction = 'sendrecv'; p.sender = t.sender;
      await pc.setLocalDescription(await pc.createAnswer());
      this.signal(p, { d: { type: 'answer', sdp: pc.localDescription.sdp } });
      this.tick();
    } else if (m.n !== p.n || !p.pc) return; // spóźniona wiadomość z poprzedniej próby
    else if (m.again) { if (this.offers(p)) this.redial(p); return; }
    else if (m.d?.type === 'answer') await p.pc.setRemoteDescription(m.d);
    else if (m.c) { if (p.pc.remoteDescription) await p.pc.addIceCandidate(m.c); else p.cands.push(m.c); return; }
    for (const c of p.cands.splice(0)) await p.pc.addIceCandidate(c);
  }

  // ---------------- co widać
  statusText() {
    if (!this.lobby) return 'Połączenia z graczami powstaną po wejściu do lobby.';
    const n = this.peers.size, ok = [...this.peers.values()].filter((p) => p.ok).length;
    if (!n) return 'Nikt inny w lobby nie ma teraz włączonego czatu głosowego.';
    if (this.relay) return `Połączono z graczami: ${n} z ${n}. W publicznym lobby głos idzie przez serwer gry, więc nikt nie pozna twojego adresu IP.`;
    return `Połączono z graczami: ${ok} z ${n}.${ok < n ? ' Jeśli liczba nie rośnie, sieć któregoś gracza (np. internet mobilny) blokuje bezpośrednie połączenie.' : ''}`;
  }
  drawHud(ch, sp) {
    const rows = [], all = this.lobby?.state !== 'game' ? 1 : 0; // poza rundą „W pobliżu” słyszą wszyscy
    if (ch) rows.push({ me: 1, on: sp, ch, name: 'Ty', all: ch === 'near' && all });
    for (const p of this.peers.values()) if (p.sp && p.gain > 0.01) rows.push({ on: true, ch: p.ch, name: this.playerOf(p.id)?.name || '?', all: p.ch === 'near' && all });
    const key = JSON.stringify(rows);
    if (key === this.hudKey) return;
    this.hudKey = key;
    this.hud.replaceChildren(...rows.map((r) => {
      const el = document.createElement('div'); el.className = `vh ${r.ch}${r.on ? ' on' : ''}${r.me ? ' me' : ''}`;
      el.innerHTML = '<svg class="ic" aria-hidden="true"><use href="#i-mic"/></svg><b></b><span></span>';
      if (!r.me) el.children[1].translate = false; el.children[1].textContent = r.name; el.children[2].textContent = r.all ? 'Wszyscy' : CH_PL[r.ch];
      return el;
    }));
  }
}
export const voice = new Voice();
