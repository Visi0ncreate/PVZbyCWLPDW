// v92: tablet policji [X] – zgłoszenia, kto do którego jedzie, poszukiwani, własna służba i mapa. Zgłoszenia liczy serwer
// (server/systems/dispatch.js); tu tylko obraz: me.dp = { c: zgłoszenia, s: gdzie widziano złodziei, h: kiedy znów można wezwać
// wsparcie, me: [zatrzymania, przejęte $, udaremnione], j: ile razy kto siedział }. Czasy w sekundach od początku gry.
// Klasa ma te same metody co Laptop złodzieja, bo w game.js zajmuje jego miejsce.
import { CALLS, ARRIVE_R, placeOf } from '/shared/dispatch.js';
import { esc, money } from './hud.js';
import { waypoint } from './mapIcons.js';
import { MapView } from './mapView.js';
import { islandBounds } from './mapBase.js';
import * as sfx from './audio.js';

const $ = (id) => document.getElementById(id);
const KEY = 'pvz_tablet';
const TABS = [['calls', 'Zgłoszenia'], ['wanted', 'Poszukiwani'], ['duty', 'Służba']];
const COL = { 1: '#d66867', 2: '#e2bf8c', 3: '#86a3c9' };
const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const SUN = svg('M12 4v2M12 18v2M4 12h2M18 12h2M6.5 6.500l1.4 1.400M16.1 16.100l1.4 1.400M17.5 6.500l-1.4 1.400M7.9 16.100l-1.4 1.400M12 8.500a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z'), MOON = svg('M19.5 14.500A8 8 0 0 1 9.5 4.500a8 8 0 1 0 10 10z');
const PIN = svg('M12 21c4-5 6-8 6-11a6 6 0 1 0-12 0c0 3 2 6 6 11zM12 8a2 2 0 1 0 0 4 2 2 0 0 0 0-4z');
const FRESH = 12; // s – tyle napis na ekranie gry przypomina o nowym zgłoszeniu

export class Tablet {
  constructor(game) {
    this.g = game; this.on = true; this.el = $('tablet'); this.main = $('tbMain'); this.cv = $('tbMap'); this.ctx = this.cv.getContext('2d');
    this.tab = 'calls'; this.sel = null; this.sig = ''; this.acc = 0; this.mapAcc = 1; this.dpr = 1;
    this.view = new MapView(islandBounds(game.map));
    this.theme = 'noc'; try { if (localStorage.getItem(KEY) === 'dzien') this.theme = 'dzien'; } catch { /* tryb prywatny */ }
    this.ac = new AbortController(); const o = { signal: this.ac.signal };
    this.el.addEventListener('mousedown', (e) => e.preventDefault(), o); // przyciski nie przejmują klawiatury
    this.el.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b) this.act(b.dataset.a, b.dataset.v); else if (e.target === this.el) this.toggle(false); }, o);
    // mapa: kółko przybliża, przeciąganie przesuwa
    this.cv.addEventListener('wheel', (e) => { e.preventDefault(); const r = this.cv.getBoundingClientRect(); this.view.zoomAt(e.deltaY < 0 ? 1.3 : 1 / 1.3, e.clientX - r.left, e.clientY - r.top); this.mapAcc = 1; }, { ...o, passive: false });
    this.cv.addEventListener('pointerdown', (e) => { this.drag = [e.clientX, e.clientY]; try { this.cv.setPointerCapture(e.pointerId); } catch { /* wskaźnik już puszczony */ } }, o);
    this.cv.addEventListener('pointermove', (e) => { if (!this.drag) return; this.view.pan(e.clientX - this.drag[0], e.clientY - this.drag[1]); this.drag = [e.clientX, e.clientY]; this.mapAcc = 1; }, o);
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) this.cv.addEventListener(ev, () => { this.drag = null; }, o);
    $('tbTabs').innerHTML = TABS.map(([id, name]) => `<button data-a="tab" data-v="${id}">${name}</button>`).join('');
    this.skin();
  }
  get open() { return !this.el.classList.contains('hidden'); }
  get me() { return this.g.snap?.me; }
  get dp() { return this.me?.dp || { c: [], s: [], me: [0, 0, 0], j: [] }; }
  get now() { return this.g.setup.roundDurationSec - this.g.snap.tl; }
  get active() { return this.dp.c.filter((c) => c.e == null); }
  get mine() { return this.active.find((c) => c.u?.includes(this.g.myId)) || null; }
  get help() { return this.active.find((c) => c.k === 'help' && c.pid === this.g.myId) || null; }
  dispose() { this.ac.abort(); this.el.classList.add('hidden'); $('squadChip').classList.add('hidden'); }
  block(key, ctx) { return ctx; } // laptop złodzieja blokuje tak cudze zlecenia

  toggle(on = !this.open) {
    if (on === this.open) return;
    const g = this.g;
    if (on && (g.shop.open || g.inv.open)) return;
    if (on) {
      g.closeOverlay(); g.releaseKeys(); g.mouseDown = g.aimHeld = false; document.exitPointerLock?.();
      this.sig = ''; this.mapAcc = 1; this.el.classList.remove('hidden'); this.render();
    } else { this.el.classList.add('hidden'); this.drag = null; g.freeLook = true; g.requestLock(); }
    sfx.playClick();
  }
  skin() { this.el.dataset.theme = this.theme; $('tbTheme').innerHTML = this.theme === 'noc' ? SUN : MOON; }

  act(a, v) {
    const send = (m) => this.g.net.send({ t: 'dp', ...m }); sfx.playClick();
    if (a === 'close') this.toggle(false);
    else if (a === 'theme') { this.theme = this.theme === 'noc' ? 'dzien' : 'noc'; try { localStorage.setItem(KEY, this.theme); } catch { /* tryb prywatny */ } this.skin(); }
    else if (a === 'tab') { this.tab = v; this.main.scrollTop = 0; }
    else if (a === 'whole') { this.sel = null; this.view.reset(); }
    else if (a === 'show') { const c = this.dp.c.find((q) => q.id === +v); if (c) { this.sel = c.id; this.view.centre(c.x, c.z, 0.9); } }
    else if (a === 'seen') { const s = this.dp.s.find((q) => q[0] === v); if (s) this.view.centre(s[1], s[2], 0.9); }
    else if (a === 'take') { send({ a, id: +v }); this.act('show', v); return; }
    else send({ a });
    this.sig = ''; this.mapAcc = 1; this.render();
  }

  // ---------------- dane
  name(id) { return this.g.names.get(id) || '?'; }
  // „Napad: Lombard (…)” – rodzaj i miejsce osobno, żeby każde dało się przetłumaczyć
  title(c) {
    const T = CALLS[c.k], tg = c.k === 'heist' ? this.g.map.targets[+c.key.slice(1)] : null, who = c.k === 'help' || c.k === 'downed' ? c.pid : null;
    return `<span>${T.name}</span>${tg ? `: <span>${esc(tg.name)}</span>` : who ? `: <span translate="no">${esc(this.name(who))}</span>` : ''}`;
  }
  dist(c) { const m = this.g.me; return Math.hypot(c.x - m.x, c.z - m.z); }
  km(d) { return d >= 1000 ? `${(d / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(d / 10) * 10} m`; }
  ago(t) { const s = Math.max(0, Math.round(this.now - t)); return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min`; }
  sorted() { const my = this.mine?.id; return [...this.active].sort((a, b) => (b.id === my) - (a.id === my) || CALLS[a.k].p - CALLS[b.k].p || b.at - a.at); }
  cops() { return this.g.setup.players.filter((p) => p.team === 'police').map((p) => ({ id: p.id, q: this.g.players.get(p.id) })); }
  thieves() { return this.g.setup.players.filter((p) => p.team === 'thieves').map((p) => { const q = this.g.players.get(p.id), st = q?.st || this.g.snap.far?.find((f) => f[0] === p.id)?.[1]; return { id: p.id, st, ch: !!q?.ch, seen: this.dp.s.find((s) => s[0] === p.id), n: this.dp.j.find((j) => j[0] === p.id)?.[1] || 0 }; }); }
  // stan policjanta: [klasa, html]
  status({ id, q }) {
    if (!q) return ['off', 'rozłączony']; if (q.st === 'downed') return ['bad', 'ranny'];
    if (this.active.some((c) => c.k === 'help' && c.pid === id)) return ['bad', 'prosi o wsparcie'];
    const c = this.active.find((o) => o.u?.includes(id)); if (!c) return ['ok', 'wolny'];
    return Math.hypot(q.x - c.x, q.z - c.z) < ARRIVE_R ? ['busy', `<span>na miejscu</span> · ${this.title(c)}`] : ['busy', `<span>jedzie</span> · ${this.title(c)}`];
  }

  // ---------------- liczby zmieniające się na żywo (bez przebudowy okna)
  live(k) {
    const [t, v] = k.split('|'), c = t === 'd' || t === 'at' ? this.dp.c.find((q) => q.id === +v) : null, tl = this.g.snap.tl;
    if (t === 'd') return c ? this.km(this.dist(c)) : '';
    if (t === 'at') return c ? this.ago(c.at) : '';
    if (t === 'seen') { const s = this.dp.s.find((q) => q[0] === v); return s ? this.ago(s[3]) : ''; }
    if (t === 'clock') return `${String(Math.floor(tl / 60)).padStart(2, '0')}:${String(Math.floor(tl % 60)).padStart(2, '0')}`;
    if (t === 'hold') return `${Math.ceil(this.g.holdLeft())} s`;
    if (t === 'pay') return `${this.me.salaryIn ?? 0} s`;
    if (t === 'cash') return money(this.me.money);
    if (t === 'hw') return `${Math.max(0, Math.ceil((this.dp.h ?? 0) - this.now))} s`;
    if (t === 'u') { const q = this.g.players.get(v), m = this.g.me; return !q ? '' : v === this.g.myId ? `${q.hp} HP` : `${q.hp} HP · ${this.km(Math.hypot(q.x - m.x, q.z - m.z))}`; }
    return '';
  }

  // ---------------- rysowanie okna
  render() {
    if (!this.open || !this.me) return;
    const held = this.g.holdLeft() > 0, wait = (this.dp.h ?? 0) > this.now, cops = this.cops();
    const sig = JSON.stringify([this.tab, this.sel, held, wait, this.me.st, this.dp.c, this.dp.me, this.dp.s.map((s) => s[0]), this.thieves().map((t) => [t.st, t.ch, t.n]), cops.map((c) => this.status(c))]);
    if (sig !== this.sig) {
      this.sig = sig;
      for (const b of $('tbTabs').children) b.classList.toggle('on', b.dataset.v === this.tab);
      this.main.innerHTML = (held ? '<p class="tb-hold"><span>Wyjazd z komendy za</span> <b data-live="hold"></b></p>' : '') + (this.tab === 'calls' ? this.calls() : this.tab === 'wanted' ? this.wanted() : this.duty());
      $('tbUnits').innerHTML = this.units(cops, wait);
    }
    for (const e of this.el.querySelectorAll('[data-live]')) { const v = this.live(e.dataset.live); if (e._v !== v) { e._v = v; e.textContent = v; } }
  }
  calls() {
    const list = this.sorted(), done = this.dp.c.filter((c) => c.e != null).sort((a, b) => b.e - a.e), me = this.g.myId;
    const row = (c) => {
      const T = CALLS[c.k], my = c.u?.includes(me), own = c.pid === me;
      return `<article class="p${T.p}${my ? ' mine' : ''}${c.id === this.sel ? ' sel' : ''}"><img src="img/${T.img}.png" alt=""><div class="tb-call"><h3>${this.title(c)}</h3>${c.k === 'heist' ? '' : `<p>${esc(c.tx)}</p>`}
        <div class="tb-meta"><button data-a="show" data-v="${c.id}" title="Pokaż na mapie">${PIN}<span>${esc(placeOf(this.g.map, c.x, c.z))}</span><em data-live="d|${c.id}"></em></button><span><span data-live="at|${c.id}"></span> <span>temu</span></span></div>
        <footer><span class="tb-who">${c.u?.length ? `<span>Jadą:</span> <b translate="no">${c.u.map((id) => esc(this.name(id))).join(', ')}</b>` : 'Nikt jeszcze nie jedzie'}</span>${own ? '' : my ? '<button class="tb-b quiet" data-a="drop">Rezygnuję</button>' : this.me.st === 'alive' ? `<button class="tb-b" data-a="take" data-v="${c.id}">Jadę</button>` : ''}</footer></div></article>`;
    };
    return (list.length ? list.map(row).join('') : '<p class="tb-none">Spokój na wyspie. Nowe zgłoszenia pojawią się tutaj same.</p>')
      + (done.length ? `<h2>Zakończone</h2><ul class="tb-done">${done.map((c) => `<li><b>${this.title(c)}</b><span>${esc(c.n)}</span></li>`).join('')}</ul>` : '');
  }
  wanted() {
    const T = this.thieves(), place = (s) => `<button data-a="seen" data-v="${s[0]}" title="Pokaż na mapie">${PIN}<span>${esc(placeOf(this.g.map, s[1], s[2]))}</span></button><span><span data-live="seen|${s[0]}"></span> <span>temu</span></span>`;
    return `<ul class="tb-list">${T.map((t) => {
      const [cls, st] = t.st === 'jailed' ? ['ok', 'w areszcie'] : t.st === 'downed' ? ['bad', 'powalony'] : !t.st ? ['off', 'rozłączony'] : t.ch ? ['bad', 'w pościgu'] : ['busy', 'na wolności'];
      return `<li><div class="tb-row"><b translate="no">${esc(this.name(t.id))}</b><i class="tb-st ${cls}">${st}</i></div><div class="tb-meta">${t.st === 'jailed' ? '' : t.seen ? `<span>Ostatnio widziany:</span> ${place(t.seen)}` : '<span>Nikt go jeszcze nie widział</span>'}</div>${t.n ? `<small><span>Zatrzymania:</span> ${t.n}</small>` : ''}</li>`;
    }).join('')}</ul><p class="tb-none">Miejsce zapisuje się, gdy policjant jest bliżej niż 60 m od złodzieja albo złapie go reflektor helikoptera.</p>`;
  }
  duty() {
    const [a, s, m] = this.dp.me, S = this.g.setup, box = (n, v) => `<div><span>${n}</span><b>${v}</b></div>`;
    return `<div class="tb-boxes">${box('Gotówka', '<i data-live="cash"></i>')}${box('Wypłata za', '<i data-live="pay"></i>')}${box('Twoje zatrzymania', a)}${box('Przejęte pieniądze', money(s))}${box('Udaremnione misje', m)}</div>
      <h2>Regulamin</h2><ul class="tb-rules"><li>Skuj złodzieja, który leży albo ma najwyżej ${S.cuffHpThreshold} HP. Dostajesz ${Math.round(S.arrestCashShare * 100)}% jego gotówki.</li><li>Dobicie daje tylko ${Math.round(S.killCashShare * 100)}%.</li><li>Za udaremnioną misję jest ${money(S.missionStopReward)}.</li><li>Do bazy złodziei wejdziesz tylko w pościgu.</li></ul>`;
  }
  units(cops, wait) {
    const h = this.help, st = this.me.st, can = st === 'alive' || st === 'downed';
    return `<ul>${cops.map((c) => { const [cls, t] = this.status(c); return `<li><i class="tb-dot ${cls}"></i><b translate="no">${esc(this.name(c.id))}</b>${c.id === this.g.myId ? '<small>(ty)</small>' : ''}<span class="tb-what">${t}</span><em data-live="u|${c.id}"></em></li>`; }).join('')}</ul>`
      + (h ? '<button class="tb-b quiet" data-a="help">Odwołaj wezwanie</button>' : !can ? '' : wait ? '<button class="tb-b sos" disabled><span>Wsparcie za</span> <span data-live="hw"></span></button>' : '<button class="tb-b sos" data-a="help">Wezwij wsparcie</button>');
  }

  // ---------------- co klatkę: okno, mapa w oknie, napis na ekranie gry
  update(dt) {
    if (!this.me) return;
    if (this.open) this.drawOwnMap(dt);
    this.acc += dt; if (this.acc < 0.2) return; this.acc = 0;
    this.render();
    const hud = this.g.hud, c = this.mine, hold = this.g.holdLeft(), fresh = this.active.find((q) => this.now - q.at < FRESH && q.pid !== this.g.myId && !q.u?.length);
    const html = hold > 0 ? `<span><span>Wyjazd z komendy za</span> ${Math.ceil(hold)} s</span><small>[X] tablet policji</small>`
      : c ? `<span>${this.title(c)}</span><small>${this.dist(c) < ARRIVE_R ? '<span>na miejscu</span>' : this.km(this.dist(c))} · [X] tablet</small>`
        : fresh ? `<span><span>Nowe zgłoszenie:</span> ${this.title(fresh)}</span><small>[X] tablet</small>` : '';
    hud.cls('squadChip', 'hidden', this.open || !html); if (html) hud.html('squadChip', html);
  }
  drawOwnMap(dt) {
    const w = this.cv.clientWidth, h = this.cv.clientHeight; if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2), cw = Math.round(w * dpr), ch = Math.round(h * dpr);
    if (this.cv.width !== cw || this.cv.height !== ch || this.view.w !== w || this.view.h !== h) { this.cv.width = cw; this.cv.height = ch; this.dpr = dpr; this.view.resize(w, h); this.mapAcc = 1; }
    this.mapAcc += dt; if (this.mapAcc < 0.1) return;
    this.mapAcc = this.g.hud.drawMap(this.ctx, cw, true, this) ? 0 : 1; // kafelki jeszcze się rysują: dokończ w następnej klatce
  }

  // Na mapach: zgłoszenia i ostatnie znane miejsca złodziei (duża mapa i tablet), a na minimapie cel, do którego jadę.
  drawMap(ctx, P, inView, upright, k, full, now, s, R) {
    const mine = this.mine;
    if (full) {
      for (const q of this.dp.s) {
        const age = this.now - q[3], p = this.g.players.get(q[0]); if (age > 120 || (age < 4 && p)) continue; // świeżo widzianego pokazuje już kropka gracza
        const [x, y] = P(q[1], q[2]); if (!inView(x, y)) continue;
        upright(x, y, () => { ctx.globalAlpha = 1 - age / 160; ctx.fillStyle = '#b3474a'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5 * k; ctx.beginPath(); ctx.arc(0, 0, 8 * k, 0, 7); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#fff'; ctx.font = `700 ${12 * k}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('?', 0, 0); ctx.globalAlpha = 1; });
      }
      for (const c of this.active) { const [x, y] = P(c.x, c.z); if (inView(x, y)) upright(x, y, () => { waypoint(ctx, k * (c.id === this.sel ? 1.9 : 1.4), c === mine ? '#fff' : COL[CALLS[c.k].p], now); }); }
      return;
    }
    if (!mine) return;
    const [x, y] = P(mine.x, mine.z); if (inView(x, y)) { upright(x, y, () => waypoint(ctx, k * 1.3, '#fff', now)); return; }
    const a = Math.atan2(y, x), rr = R - 14 * k; ctx.save(); ctx.translate(Math.cos(a) * rr, Math.sin(a) * rr); ctx.rotate(a); ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5 * k;
    ctx.beginPath(); ctx.moveTo(10 * k, 0); ctx.lineTo(-6 * k, -8 * k); ctx.lineTo(-6 * k, 8 * k); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
  }
}
