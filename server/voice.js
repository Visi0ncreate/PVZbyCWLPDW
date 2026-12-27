// Czat głosowy – serwer tylko poznaje ze sobą przeglądarki (przekazuje opisy połączeń WebRTC) i mówi, kto na jakim
// kanale nadaje. W prywatnych lobby dźwięk idzie bezpośrednio między graczami, w publicznych przez serwer (audio).
import { teamHears, VOICE_RANGE } from '../shared/voice.js';

const AUDIO_MAX = 600; // bajtów w paczce głosu; 60 ms mowy to ok. 150
const SDP_MAX = 14000, CAND_MAX = 600;
const okId = (s) => typeof s === 'string' && /^[\w-]{8,40}$/.test(s);

// Serwery pomocnicze WebRTC. STUN (darmowy) podpowiada przeglądarce jej adres. TURN pośredniczy, gdy bezpośrednie połączenie
// się nie uda (np. internet mobilny) – włącza się go zmiennymi środowiska TURN_URL, TURN_USER i TURN_PASS.
export function iceServers(env = process.env) {
  const list = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
  if (env.TURN_URL) list.push({ urls: env.TURN_URL.split(',').map((s) => s.trim()).filter(Boolean), username: env.TURN_USER || '', credential: env.TURN_PASS || '' });
  return list;
}

// Publiczne lobby: grają obcy, a połączenie bezpośrednie zdradza adres IP, więc tam dźwięk idzie przez serwer gry (audio niżej).
export const setup = (lobby) => (lobby.pub ? { ice: [], relay: 1 } : { ice: iceServers() });

// Włączenie / wyłączenie czatu głosowego. sid = numer uruchomienia strony: po odświeżeniu jest nowy i inni łączą się od zera.
// Zwraca true, gdy coś się zmieniło (trzeba rozesłać lobby).
export function join(me, sid) {
  const v = okId(sid) ? sid : null;
  if ((me.voice ?? null) === v) return false;
  me.voice = v; me.voiceCh = null;
  return true;
}

// Przekazuje jednemu graczowi opis połączenia (d), adres (c) albo prośbę o ponowienie (again)
export function relay(lobby, me, m) {
  if (lobby.pub) return; // żaden adres nie wychodzi do obcych
  const to = lobby.players.get(m.to);
  if (!me.voice || !to || to === me || !to.voice || to.voice !== m.sid || !Number.isInteger(m.n)) return;
  const out = { t: 'rtc', from: me.id, sid: me.voice, n: m.n };
  if (m.again) out.again = 1;
  else if (m.d) {
    if ((m.d.type !== 'offer' && m.d.type !== 'answer') || typeof m.d.sdp !== 'string' || m.d.sdp.length > SDP_MAX) return;
    out.d = { type: m.d.type, sdp: m.d.sdp };
  } else if (m.c) {
    const { candidate, sdpMid, sdpMLineIndex, usernameFragment } = m.c;
    if (typeof candidate !== 'string' || candidate.length > CAND_MAX) return;
    const s = (v) => (typeof v === 'string' && v.length <= 64 ? v : null);
    out.c = { candidate, sdpMid: s(sdpMid), sdpMLineIndex: Number.isInteger(sdpMLineIndex) ? sdpMLineIndex : null };
    if (s(usernameFragment)) out.c.usernameFragment = usernameFragment;
  } else return;
  to.conn?.send(out);
}

// Kto na jakim kanale nadaje. Przeciwnicy nie dowiadują się o rozmowie drużyny.
export function talk(lobby, me, m) {
  if (!me.voice) return;
  const ch = m.ch === 'team' || m.ch === 'near' ? m.ch : null;
  me.voiceCh = ch;
  for (const p of lobby.players.values()) {
    if (p === me || !p.voice) continue;
    const hears = ch && (ch === 'near' || teamHears(me, p, lobby.settings.mode));
    p.conn?.send({ t: 'vt', from: me.id, ch: hears ? ch : null, sp: hears && m.sp ? 1 : 0 });
  }
}

// Paczka głosu w publicznym lobby. Dostają ją tylko ci, którzy mają ją słyszeć: swoi albo gracze w pobliżu.
// Przed dźwiękiem idzie 8 znaków id mówiącego.
export function audio(lobby, me, data) {
  if (!lobby.pub || !me.voice || !me.voiceCh || !data.length || data.length > AUDIO_MAX) return;
  const g = lobby.state === 'game' ? lobby.game : null, a = g?.players.get(me.id);
  let out = null;
  for (const p of lobby.players.values()) {
    if (p === me || !p.voice || !p.conn?.sendBin) continue;
    if (me.voiceCh === 'team') { if (!teamHears(me, p, lobby.settings.mode)) continue; }
    else if (g) { const b = g.players.get(p.id); if (!a || !b || Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) > VOICE_RANGE) continue; }
    p.conn.sendBin(out ||= Buffer.concat([Buffer.from(me.id, 'latin1'), data]));
  }
}
