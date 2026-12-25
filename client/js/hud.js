// HUD: pieniądze, zegar, broń, prędkość, minimapa, powiadomienia, napad, pościg, nakładki.
import { rich } from './uiIcons.js';
import { CREWS } from '/shared/config.js';
import { WEAPON_BY_ID } from '/shared/weapons.js';
import { ITEM_BY_ID, HOTBAR } from '/shared/items.js';
import { VEHICLE_BY_ID, KMH } from '/shared/vehicles.js';
import { heightAt, areaAt } from '/shared/map.js';
import { weaponIcon, itemIcon } from './icons.js';
import { pin, waypoint, MISSION_PIN } from './mapIcons.js';
import { mapBase, SEA_COLOR } from './mapBase.js';
import { BigMap } from './bigMap.js';
import { settings, setSetting } from './settings.js';
import { STAMINA } from '/shared/stamina.js';

const $ = (id) => document.getElementById(id);
const fmt = (n) => '$' + Math.round(n).toLocaleString('pl-PL');
export const money = fmt;

const MINI_VIEWS = [320, 520, 850]; // zasięg minimapy (m): blisko, normalnie, daleko
const MAP_FONT = "Rajdhani, system-ui, sans-serif";

export class Hud {
  constructor(game) {
    this.g = game;
    this.mini = $('minimap').getContext('2d');
    this.markers = []; // {x,z,kind,until,text}
    this.feedEl = $('feed');
    this.speedoCtx = $('speedo').getContext('2d');
    this.lastHp = 100; this.iconFor = '';
    const police = game.team === 'police';
    $('hud').classList.toggle('thieves', !police);
    $('teamBadge').textContent = police ? '★' : '$';
    $('teamName').textContent = police ? 'Policja' : 'Złodzieje';
    // v48: tryb z ekipami – nazwa i kolor ekipy, wspólny pasek z sejfami wszystkich ekip
    this.crews = game.crew != null ? CREWS.slice(0, game.setup.crews) : null;
    $('lootBar').classList.toggle('crews', !!this.crews);
    if (this.crews) { const c = CREWS[game.crew]; $('teamName').textContent = `Ekipa ${c.name}`; $('teamName').style.color = $('teamBadge').style.background = c.color; } else $('teamName').style.color = $('teamBadge').style.background = '';
    // pamięć podręczna DOM: elementy i ostatnio wpisane wartości (zapis tylko przy zmianie)
    this.els = new Map(); this.vals = new Map();
    this.mapAcc = 1; this.zoneAcc = 1;
    this.base = mapBase(game.map); // v51: teren, drogi i budynki mapy (kafelki)
    this.miniView = settings().miniView; // średnica minimapy w metrach
    this.bigMap = new BigMap(this);
  }

  el(id) { let e = this.els.get(id); if (!e) { e = $(id); this.els.set(id, e); } return e; }
  // zmiana DOM tylko, gdy wartość jest inna niż ostatnio (przeglądarka nie przelicza wtedy układu strony)
  text(id, v) { const k = 't' + id; if (this.vals.get(k) === v) return; this.vals.set(k, v); this.el(id).textContent = v; }
  html(id, v) { const k = 'h' + id; if (this.vals.get(k) === v) return; this.vals.set(k, v); this.el(id).innerHTML = rich(v); } // {nazwa} = ikona (uiIcons.js)
  css(id, prop, v) { const k = 's' + id + prop; if (this.vals.get(k) === v) return; this.vals.set(k, v); this.el(id).style[prop] = v; }
  cls(id, c, on) { const k = 'c' + id + c; on = !!on; if (this.vals.get(k) === on) return; this.vals.set(k, on); this.el(id).classList.toggle(c, on); }

  // [+] / [-] przy zamkniętej dużej mapie: zasięg minimapy
  zoomMini(dir) {
    const i = MINI_VIEWS.indexOf(settings().miniView), n = MINI_VIEWS[Math.max(0, Math.min(MINI_VIEWS.length - 1, (i < 0 ? 1 : i) - dir))];
    setSetting('miniView', n);
  }

  crewAt(b) { return this.crews && b.team === 'thieves' ? this.crews.find((c) => c.base === b.index) || null : null; }

  addMarker(ev) {
    if (ev.x == null) return;
    this.markers.push({ x: ev.x, z: ev.z, kind: ev.kind, src: ev.src, until: this.g.gameSec() + (ev.ttl || 15), dir: ev.dir });
  }

  feed(ev) {
    const el = document.createElement('div');
    el.className = 'fe ' + ev.kind;
    el.textContent = ev.text; if (ev.src) el.dataset.src = ev.src;
    this.feedEl.prepend(el);
    while (this.feedEl.children.length > 7) this.feedEl.lastChild.remove();
    setTimeout(() => el.remove(), (ev.ttl ? Math.min(ev.ttl, 20) : 9) * 1000);
  }

  // v66: koniec akcji, o której było zgłoszenie – usuwa wpis i znacznik
  endAlert(src) {
    this.markers = this.markers.filter((m) => m.src !== src);
    for (const el of [...this.feedEl.children]) if (el.dataset.src === src) el.remove();
  }

  // Rysuje mapę: minimapa okrągła, obracana zgodnie z kamerą (kierunek patrzenia = góra); duża mapa – całość, północ u góry.
  // Zwraca false, gdy część kafelków terenu jeszcze się rysuje.
  drawMap(ctx, size, full) {
    const g = this.g, m = g.map, me = g.me, V = full ? this.bigMap.view : null, dpr = full ? this.bigMap.dpr : 1;
    const HW = size / 2, HH = full ? ctx.canvas.height / 2 : HW, R = HW; // połowa płótna; R – promień minimapy
    const k = full ? dpr * Math.max(0.95, Math.min(1.3, V.h / 760)) : size / 220; // skala elementów (canvas minimapy ma 2× rozdzielczość)
    const s = full ? V.s * dpr : size / this.miniView;
    const cx = full ? V.x : me.x, cz = full ? V.z : me.z;
    const rot = full ? 0 : g.camYaw - Math.PI;
    ctx.save();
    ctx.clearRect(0, 0, HW * 2, HH * 2);
    if (!full) { ctx.beginPath(); ctx.arc(R, R, R, 0, Math.PI * 2); ctx.clip(); }
    ctx.fillStyle = SEA_COLOR; ctx.fillRect(0, 0, HW * 2, HH * 2);
    ctx.translate(HW, HH); ctx.rotate(rot);
    const P = (x, z) => [(x - cx) * s, (z - cz) * s];
    const ready = this.base.draw(ctx, P, s, cx - HW / s, cz - HH / s, cx + HW / s, cz + HH / s, full ? 9 : 4);
    // v48: teren bazy w kolorze drużyny albo ekipy, zamknięta – szara
    for (const b of m.allBases) {
      const cr = this.crewAt(b), col = b.team === 'police' ? '#3b82f6' : !this.crews ? '#ef4444' : cr ? cr.color : '#6b7280', [x, y] = P(b.x - b.halfW, b.z - b.halfD), w = b.halfW * 2 * s, h = b.halfD * 2 * s;
      ctx.globalAlpha = 0.22; ctx.fillStyle = col; ctx.fillRect(x, y, w, h);
      ctx.globalAlpha = 1; ctx.strokeStyle = col; ctx.lineWidth = 2 * k; ctx.strokeRect(x, y, w, h);
    }
    const now = this.g.gameSec();
    const team = g.team;
    const inView = (x, y) => (full ? Math.abs(x) < HW + 60 * k && Math.abs(y) < HH + 60 * k : Math.hypot(x, y) < R - 10 * k);
    // ikonka, która nie obraca się razem z mapą
    const upright = (x, y, fn) => { ctx.save(); ctx.translate(x, y); ctx.rotate(-rot); fn(); ctx.restore(); };
    // v21: ikony-pinezki (czubek = miejsce na mapie); PIN = wysokość ikony
    const zoom = full ? Math.min(1, Math.log2(V.zoom) / 3) : 0; // 0 = cała wyspa, 1 = blisko
    const PIN = (full ? 40 + 13 * zoom : 35) * k; // wysokość pinezki
    // wysokość napisu z nazwą miasta na dużej mapie: tuż nad miastem, a wyżej tylko tam, gdzie przy górnej krawędzi stoi pinezka garażu
    const townY = (t) => P(0, t.minZ - 6)[1] - ((m.cityGarages || []).some((c) => c.townId === t.id && c.z - t.minZ < 70) ? PIN * 0.85 : 9 * k);
    // napady: małe (sklepy) – zielona pinezka, średnie (lombard, Orlen, Rotex) – bank; trwający = czerwony pierścień, odnowienie = szara
    for (const t of m.targets) {
      const [x, y] = P(t.x, t.z); if (!inView(x, y)) continue;
      const active = g.heistByTarget.get(t.id), cd = g.cooldowns[t.id];
      upright(x, y, () => {
        if (active) { ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 2.5 * k; ctx.beginPath(); ctx.arc(0, 0, (6 + 3 * Math.sin(now * 5)) * k, 0, 7); ctx.stroke(); }
        pin(ctx, t.type === 'shop' ? 'maly-napad' : 'sredni-napad', t.type === 'shop' ? PIN * 0.6 : PIN * 0.7, { grey: !active && !!cd, alpha: !active && cd ? 0.7 : 1 }); // v27: trochę większe (v24: 0.425 / 0.5)
      });
    }
    // v24: salon pojazdów, sklep z bronią i darmowe garaże miejskie
    for (const cs of Object.values(m.cityShops || {})) {
      const [x, y] = P(cs.x, cs.z); if (inView(x, y)) upright(x, y, () => pin(ctx, cs.key === 'weapons' ? 'sklep-bron' : 'salon', PIN));
    }
    for (const cg of m.cityGarages || []) {
      const [x, y] = P(cg.x, cg.z); if (inView(x, y)) upright(x, y, () => pin(ctx, 'garaz', PIN * 0.85));
    }
    // przedmioty na ziemi (niebieskie romby)
    for (const gi of g.snap?.gi || []) {
      const [x, y] = P(gi.x, gi.z); if (!inView(x, y)) continue;
      upright(x, y, () => { ctx.rotate(Math.PI / 4); square(ctx, 0, 0, 3.5 * k, '#38bdf8'); });
    }
    // ikony baz (zawsze prosto)
    for (const b of m.allBases) {
      const [x, y] = P(b.x, b.z); if (!full && Math.hypot(x, y) > R + 20 * k) continue;
      const own = g.isOwnBase(b), shut = this.crews && b.team === 'thieves' && !this.crewAt(b);
      upright(x, y, () => pin(ctx, b.team === 'police' ? 'policja' : 'baza', PIN * 1.2, { alpha: shut ? 0.45 : own ? 1 : 0.8, grey: shut }));
    }
    // drzwi aresztu – cel odbijania dla złodziei
    if (team === 'thieves' && (g.snap?.me.bail || []).length) {
      const dd = m.bases.police.jailDoor; const [x, y] = P(dd.x, dd.z);
      if (inView(x, y)) { ctx.strokeStyle = '#fde68a'; ctx.lineWidth = 2 * k; ctx.beginPath(); ctx.arc(x, y, (6 + 3 * Math.sin(now * 5)) * k, 0, 7); ctx.stroke(); }
    }
    // v11: misja przemytu – trasa GPS (złodzieje: od startu; policja: po zgłoszeniu), port i punkt oddania
    const MS = m.mission, ms = g.snap?.me.ms;
    if (MS) {
      const showRoute = ms && ms.st && ms.pr != null;
      if (showRoute) {
        const done = ms.pr * MS.length, pol = team === 'police';
        const path = (from, to) => {
          ctx.beginPath(); let started = false;
          for (let i = 0; i < MS.route.length - 1; i++) {
            const a0 = MS.cum[i], a1 = MS.cum[i + 1]; if (a1 < from || a0 > to) continue;
            const f0 = Math.max(0, (from - a0) / (a1 - a0)), f1 = Math.min(1, (to - a0) / (a1 - a0));
            const [ax, az] = MS.route[i], [bx, bz] = MS.route[i + 1];
            const p0 = P(ax + (bx - ax) * f0, az + (bz - az) * f0), p1 = P(ax + (bx - ax) * f1, az + (bz - az) * f1);
            if (!started) { ctx.moveTo(...p0); started = true; } ctx.lineTo(...p1);
          }
          ctx.stroke();
        };
        ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.lineWidth = 7 * k; path(done, MS.length);
        ctx.strokeStyle = pol ? '#ef4444' : '#f59e0b'; ctx.lineWidth = 4 * k; ctx.setLineDash([10 * k, 6 * k]); ctx.lineDashOffset = -now * 30 * k; path(done, MS.length); ctx.setLineDash([]);
        ctx.strokeStyle = 'rgba(148,163,184,.6)'; ctx.lineWidth = 3 * k; path(0, done);
        const [dx, dy] = P(MS.drop.x, MS.drop.z);
        if (inView(dx, dy)) upright(dx, dy, () => waypoint(ctx, k, pol ? '#ef4444' : '#f59e0b', now));
        else if (!full && team === 'thieves') { const ang = Math.atan2(dy, dx), rr = R - 14 * k; ctx.save(); ctx.translate(Math.cos(ang) * rr, Math.sin(ang) * rr); ctx.rotate(ang); ctx.fillStyle = '#22c55e'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5 * k; ctx.beginPath(); ctx.moveTo(10 * k, 0); ctx.lineTo(-6 * k, -8 * k); ctx.lineTo(-6 * k, 8 * k); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore(); }
        const van = ms.vid != null ? g.vehicles.get(ms.vid) : null;
        if (van) { const [vx, vy] = P(van.x, van.z); if (inView(vx, vy)) { ctx.strokeStyle = pol ? '#ef4444' : '#f59e0b'; ctx.lineWidth = 2.5 * k; ctx.beginPath(); ctx.arc(vx, vy, (7 + 3 * Math.sin(now * 5)) * k, 0, 7); ctx.stroke(); } }
      }
      if (team === 'thieves') {
        const [nx, ny] = P(MS.npc.x, MS.npc.z);
        if (inView(nx, ny)) upright(nx, ny, () => pin(ctx, 'misja', PIN * MISSION_PIN, { alpha: ms && !ms.st && !ms.cd ? 1 : 0.55 }));
      }
    }
    // v19: Ślusarz – etap morski (latarnia → pas startowy) i lot (pas → wieżowce w Jaśle)
    if (MS && ms && ms.st && ms.sg >= 2 && MS.runway) {
      const RW = MS.runway, rx0 = P(RW.x0, RW.z), rx1 = P(RW.x1, RW.z);
      ctx.strokeStyle = '#e5e7eb'; ctx.lineWidth = 4 * k; ctx.beginPath(); ctx.moveTo(...rx0); ctx.lineTo(...rx1); ctx.stroke();
      if (MS.apron) { const a = MS.apron, q0 = P(a.x0, (a.z0 + a.z1) / 2), q1 = P(a.x1, (a.z0 + a.z1) / 2), u = P(a.x0, a.z0), d = P(a.x0, a.z1); ctx.save(); ctx.strokeStyle = 'rgba(203,213,225,.75)'; ctx.lineWidth = Math.hypot(u[0] - d[0], u[1] - d[1]); ctx.beginPath(); ctx.moveTo(...q0); ctx.lineTo(...q1); ctx.stroke(); ctx.restore(); }
      const pol = team === 'police', guide = (pts) => { ctx.strokeStyle = pol ? '#ef4444' : '#f59e0b'; ctx.lineWidth = 3 * k; ctx.setLineDash([10 * k, 6 * k]); ctx.lineDashOffset = -now * 30 * k; ctx.beginPath(); pts.forEach((q, i) => (i ? ctx.lineTo(...P(q[0], q[1])) : ctx.moveTo(...P(q[0], q[1])))); ctx.stroke(); ctx.setLineDash([]); };
      if (ms.sg === 2 && !pol) guide([[MS.boat.x, MS.boat.z], [MS.boat.x + 40, MS.boat.z - 300], [MS.dock.x, MS.dock.z]]);
      if (ms.sg === 3 && !pol) { const t0 = MS.towers[MS.target ?? 0]; guide([[RW.x0, RW.z], [-520, -780], [-560, -200], [t0.x - 300, t0.z], [t0.x, t0.z]]); }
      if (ms.sg === 2 && !pol) { const [bx, by] = P(MS.boat.x, MS.boat.z); if (inView(bx, by)) upright(bx, by, () => waypoint(ctx, k, '#f59e0b', now)); const [cx, cy] = P(MS.dock.x, MS.dock.z); if (inView(cx, cy)) upright(cx, cy, () => waypoint(ctx, k, '#22c55e', now)); }
      for (const id of [ms.bid, ms.pid]) { const vv = id != null ? g.vehicles.get(id) : null; if (!vv) continue; const [vx, vy] = P(vv.x, vv.z); if (inView(vx, vy)) { ctx.strokeStyle = pol ? '#ef4444' : '#f59e0b'; ctx.lineWidth = 2.5 * k; ctx.beginPath(); ctx.arc(vx, vy, (7 + 3 * Math.sin(now * 5)) * k, 0, 7); ctx.stroke(); } }
    }
    // v19b: cel lądowania – wyższy wieżowiec (Wieża Zachodnia), zawsze zaznaczony dla złodziei
    if (MS && MS.towers && team === 'thieves') {
      const T = MS.towers[MS.target ?? 0], hot = !!(ms && ms.st && ms.sg === 3);
      const [tx, ty] = P(T.x, T.z);
      if (inView(tx, ty)) upright(tx, ty, () => {
        const r = (full ? 11 : 8) * k * (hot ? 1 + 0.18 * Math.sin(now * 5) : 1);
        ctx.globalAlpha = hot ? 1 : 0.7;
        ctx.fillStyle = 'rgba(6,78,59,.85)'; ctx.strokeStyle = '#22c55e'; ctx.lineWidth = 2.5 * k;
        ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill(); ctx.stroke();
        ctx.font = `${(full ? 15 : 11) * k}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, 0, r * 0.35, 0, 7); ctx.fill();
        if (full || hot) { ctx.font = `700 ${(full ? 13 : 11) * k}px ${MAP_FONT}`; ctx.textBaseline = 'top'; ctx.lineWidth = 3 * k; ctx.strokeStyle = 'rgba(0,0,0,.8)'; const tl = `${T.name} ${T.h} m`; ctx.strokeText(tl, 0, r + 2 * k); ctx.fillStyle = '#bbf7d0'; ctx.fillText(tl, 0, r + 2 * k); }
        ctx.globalAlpha = 1; ctx.textBaseline = 'alphabetic';
      });
      else if (hot && !full) { const ang = Math.atan2(ty, tx), rr = R - 14 * k; ctx.save(); ctx.translate(Math.cos(ang) * rr, Math.sin(ang) * rr); ctx.rotate(ang); ctx.fillStyle = '#22c55e'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5 * k; ctx.beginPath(); ctx.moveTo(10 * k, 0); ctx.lineTo(-6 * k, -8 * k); ctx.lineTo(-6 * k, 8 * k); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore(); }
    }
    // v15: misja „Artur do wulkanu” – trasa GPS (1: garaż → szopa, 2: szopa → wulkan), wulkan, właściciel, Artur
    const VM = m.volcanoMission, vm = g.snap?.me.vm, vc = g.snap?.vm;
    if (VM) {
      const at = (x, z, fn) => { const [ex, ey] = P(x, z); if (inView(ex, ey)) upright(ex, ey, fn); };
      const ph = vm?.ph, R0 = ph === 1 ? VM.a : ph === 2 ? VM.b : null;
      if (R0) {
        const pol = team === 'police';
        const line = () => { ctx.beginPath(); R0.route.forEach(([x, z], i) => { const q = P(x, z); if (i) ctx.lineTo(...q); else ctx.moveTo(...q); }); ctx.stroke(); };
        ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.lineWidth = 7 * k; line();
        ctx.strokeStyle = pol ? '#ef4444' : '#c084fc'; ctx.lineWidth = 4 * k; ctx.setLineDash([10 * k, 6 * k]); ctx.lineDashOffset = -now * 30 * k; line(); ctx.setLineDash([]);
        const end = R0.route[R0.route.length - 1], [ex, ey] = P(end[0], end[1]);
        if (!inView(ex, ey) && !full) { const ang = Math.atan2(ey, ex), rr = R - 14 * k; ctx.save(); ctx.translate(Math.cos(ang) * rr, Math.sin(ang) * rr); ctx.rotate(ang); ctx.fillStyle = pol ? '#ef4444' : '#c084fc'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5 * k; ctx.beginPath(); ctx.moveTo(10 * k, 0); ctx.lineTo(-6 * k, -8 * k); ctx.lineTo(-6 * k, 8 * k); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore(); }
        if (ph === 1) at(VM.shed.x, VM.shed.z, () => waypoint(ctx, k, pol ? '#ef4444' : '#c084fc', now));
        if (ph === 2) at(m.volcano.x, m.volcano.z, () => waypoint(ctx, k, pol ? '#ef4444' : '#c084fc', now));
      }
      // wywrotka w Święcanach – zleceniodawca (ikona misji)
      if (team === 'thieves' && vc && vc.st !== 2) at(VM.owner.x, VM.owner.z, () => {
        // na dużej mapie pinezka weszłaby na nazwę miasta – wtedy stoi nad napisem, a kreska prowadzi do właściwego miejsca
        const y0 = P(0, VM.owner.z)[1], T = m.towns.find((t) => VM.owner.x > t.minX && VM.owner.x < t.maxX && VM.owner.z > t.minZ - 5 && VM.owner.z < t.maxZ), ly = T ? townY(T) : 0, half = 10 * k;
        const up = full && T && y0 - PIN * MISSION_PIN < ly + half && y0 > ly - half ? y0 - ly + half : 0;
        if (up) { ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 2 * k; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -up); ctx.stroke(); dot(ctx, 0, 0, 3.5 * k, '#f59e0b', '#10151f'); }
        ctx.translate(0, -up); pin(ctx, 'misja', PIN * MISSION_PIN, { alpha: vc.st === 0 && !vm?.cd ? 1 : 0.55 });
      });
      if (vc && vc.st === 1 && ph) { const [mx, my] = P(vc.x, vc.z); if (inView(mx, my)) { ctx.strokeStyle = team === 'police' ? '#ef4444' : '#c084fc'; ctx.lineWidth = 2.5 * k; ctx.beginPath(); ctx.arc(mx, my, (7 + 3 * Math.sin(now * 5)) * k, 0, 7); ctx.stroke(); } }
    }
    g.lysy?.drawMap(ctx, P, inView, upright, k, full, PIN); // v17: billboardy, willa Łysego, błotnista droga
    g.jeweler?.drawMap(ctx, P, inView, upright, k, full, now, PIN); // v20: jubiler w Wieży Wschodniej
    g.kombajn?.drawMap(ctx, P, inView, upright, k, full, now, PIN); // v44
    g.rotex?.drawMap(ctx, P, inView, upright, k, full, now, PIN); // v29: dostawa z Rotexu – T. Fnęg, trasa, Simon
    this.markers = this.markers.filter((mk) => mk.until > now);
    for (const mk of this.markers) {
      const [x, y] = P(mk.x, mk.z);
      const col = mk.kind === 'camera' ? '#facc15' : mk.kind === 'spot' ? '#fde68a' : '#ef4444';
      if (!inView(x, y)) {
        if (full) continue;
        const ang = Math.atan2(y, x), rr = R - 14 * k;
        ctx.save(); ctx.translate(Math.cos(ang) * rr, Math.sin(ang) * rr); ctx.rotate(ang);
        ctx.fillStyle = col; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5 * k;
        ctx.beginPath(); ctx.moveTo(10 * k, 0); ctx.lineTo(-6 * k, -8 * k); ctx.lineTo(-6 * k, 8 * k); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.restore(); continue;
      }
      const pulse = (6 + 5 * Math.abs(Math.sin(now * 4))) * k;
      ctx.strokeStyle = col; ctx.lineWidth = 2.5 * k;
      ctx.beginPath(); ctx.arc(x, y, pulse * (full ? 1.6 : 1), 0, Math.PI * 2); ctx.stroke();
      if (mk.kind === 'camera' && mk.dir) upright(x, y, () => { ctx.fillStyle = '#facc15'; ctx.font = `bold ${12 * k}px system-ui`; ctx.fillText(mk.dir, 12 * k, -8 * k); });
    }
    for (const v of g.vehicles.values()) {
      const def = VEHICLE_BY_ID[v.d]; if (def.team !== team || (this.crews && !g.ownVehicle(v))) continue;
      const [x, y] = P(v.x, v.z); if (inView(x, y)) square(ctx, x, y, 3 * k, team === 'police' ? '#93c5fd' : '#fca5a5');
    }
    // v69: obława – policja widzi złodziei zależnie od poziomu: 0 wcale, 1–4 koło z ostatniego meldunku, 5 na żywo
    const wl = team === 'police' && !this.crews ? g.snap?.me.wl || [] : null, lvOf = new Map((wl || []).map((w) => [w.id, w.lv]));
    if (wl) this.drawWanted(ctx, wl, P, s, k, full, inView, upright, now, R);
    for (const p of g.players.values()) {
      if (p.id === g.myId) continue;
      const mine = g.same(p), near = dist2(p.x, p.z, me.x, me.z) < 60 * 60, lv = lvOf.get(p.id) || 0;
      const visible = mine || (wl ? lv === 5 || (lv > 0 && (p.sp || near)) : near);
      if (!visible || p.st === 'jailed' && !mine) continue;
      const [x, y] = P(p.x, p.z); if (!inView(x, y)) continue;
      dot(ctx, x, y, (p.sp && !mine ? 6 : 4.5) * k, CREWS[p.crew]?.color || (p.team === 'police' ? '#3b82f6' : '#ef4444'), p.sp && !mine ? '#fde68a' : '#fff');
    }
    // napisy zawsze prosto (mapa się obraca). kind: town – miasta, area – krainy, poi – miejsca, shop – podpisy pinezek z bliska
    const STYLE = { town: [17, '#fff', '700', 1.5], area: [16, '#e8f5d8', '500', 5], poi: [13.5, '#ffe9ad', '700', 0.6], shop: [12, '#fff', '700', 0.2] };
    const label = (text, x, z, kind = 'poi', col = null, dy = 0) => {
      const [lx, ly0] = P(x, z), ly = ly0 + dy; if (full ? !inView(lx, ly) : Math.hypot(lx, ly) > R + 40 * k) return;
      const [fs, c, w, sp] = STYLE[kind], px = (full ? fs * (1 + 0.25 * zoom) : 12) * k;
      upright(lx, ly, () => {
        ctx.font = `${w} ${px}px ${MAP_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
        if ('letterSpacing' in ctx) ctx.letterSpacing = `${sp * k}px`;
        const t = kind === 'shop' ? text : text.toUpperCase(); ctx.lineWidth = 3.6 * k; ctx.strokeStyle = 'rgba(12,18,28,.78)'; ctx.fillStyle = col || c; ctx.strokeText(t, 0, 0); ctx.fillText(t, 0, 0);
      });
    };
    const mid = (a, i) => a.reduce((q, p) => q + p[i], 0) / a.length;
    if (full) { for (const a of [m.mountains, m.forest]) label(a.name, mid(a.area, 0), mid(a.area, 1), 'area', a === m.mountains ? '#f1f5f9' : null); label(m.swamp.name, m.swamp.x, m.swamp.z, 'area'); }
    for (const t of m.towns) { if (full) label(t.name, t.x, t.minZ, 'town', null, townY(t) - P(0, t.minZ)[1]); else label(t.name, t.x, t.z, 'town'); }
    if (full) {
      const above = (b) => [b.x, b.z, 'poi'], up = -PIN * 1.2 - 8 * k;
      label('Policja', ...above(m.bases.police), '#a9cbff', up);
      for (const b of m.thiefBases) label(this.crews ? this.crewAt(b)?.name || 'Zamknięta' : `Baza #${b.index + 1}`, ...above(b), this.crews ? this.crewAt(b)?.color || '#c3c9d4' : '#ffb3b3', up);
      for (const p of Object.values(m.pois)) if (p.name) label(p.name, p.x, p.z, 'poi', null, p.key === 'fuel' ? -PIN * 0.7 - 12 * k : 16 * k); // Orlen: nad ikoną, bo niżej jest napis Jasło
      label('Pas startowy', m.mission?.runway ? (m.mission.runway.x0 + m.mission.runway.x1) / 2 : 0, m.mission?.runway?.z ?? -1e5, 'poi', '#dbeafe', 24 * k);
      if (V.s > 1.5) { // z bliska: podpisy sklepów pod pinezkami
        const nm = (o, t, col) => label(t, o.x, o.z, 'shop', col, 9 * k);
        for (const t of m.targets) if (t.type !== 'fuel') nm(t, t.name.replace(/ \(.*/, ''));
        for (const q of Object.values(m.cityShops || {})) nm(q, q.name, '#ffe08a');
        for (const q of m.cityGarages || []) nm(q, 'Garaż miejski', '#bfe3ff');
        if (m.jeweler) nm(m.jeweler, 'Jubiler', '#ffe08a');
      }
    }
    // ja
    const [mx, my] = P(me.x, me.z);
    ctx.save(); ctx.translate(mx, my); ctx.rotate(-g.camYaw + Math.PI);
    if (full) ctx.scale(1.35, 1.35);
    ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 5 * k;
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#10151f'; ctx.lineWidth = 1.8 * k;
    ctx.beginPath(); ctx.moveTo(0, -9 * k); ctx.lineTo(6 * k, 7 * k); ctx.lineTo(0, 3.5 * k); ctx.lineTo(-6 * k, 7 * k); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    ctx.restore();
    if (!full) {
      // pierścień kompasu
      ctx.save(); ctx.translate(R, R);
      const ring = ctx.createRadialGradient(0, 0, R - 26 * k, 0, 0, R);
      ring.addColorStop(0, 'rgba(10,14,22,0)'); ring.addColorStop(0.55, 'rgba(10,14,22,.55)'); ring.addColorStop(1, 'rgba(10,14,22,.85)');
      ctx.fillStyle = ring; ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill();
      ctx.font = `700 ${14 * k}px ${MAP_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const [lbl, a] of [['N', 0], ['E', Math.PI / 2], ['S', Math.PI], ['W', -Math.PI / 2]]) {
        // kierunek świata a (0 = północ, -z) po obrocie mapy
        const ang = a + rot - Math.PI / 2;
        const x = Math.cos(ang) * (R - 11 * k), y = Math.sin(ang) * (R - 11 * k);
        ctx.fillStyle = lbl === 'N' ? '#f87171' : '#e2e8f0'; ctx.fillText(lbl, x, y);
      }
      for (let i = 0; i < 36; i++) {
        const ang = (i / 36) * Math.PI * 2 + rot - Math.PI / 2;
        if (i % 9 === 0) continue;
        const r0 = R - (i % 3 === 0 ? 7 : 4) * k;
        ctx.strokeStyle = 'rgba(226,232,240,.55)'; ctx.lineWidth = 1 * k;
        ctx.beginPath(); ctx.moveTo(Math.cos(ang) * r0, Math.sin(ang) * r0); ctx.lineTo(Math.cos(ang) * (R - 1), Math.sin(ang) * (R - 1)); ctx.stroke();
      }
      ctx.restore();
    }
    return ready;
  }

  // Analogowy prędkościomierz (łuk 270°, podziałka co 20 km/h).
  drawSpeedo(kmh, maxKmh, kind, alt) {
    const ctx = this.speedoCtx, S = 300, c = S / 2, r = 128;
    ctx.clearRect(0, 0, S, S);
    const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25, top = Math.ceil(maxKmh / 40) * 40;
    const ang = (v) => a0 + (a1 - a0) * Math.min(1, v / top);
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(255,255,255,.1)'; ctx.lineWidth = 14; ctx.beginPath(); ctx.arc(c, c, r, a0, a1); ctx.stroke();
    const grd = ctx.createLinearGradient(0, S, S, 0); grd.addColorStop(0, '#22c55e'); grd.addColorStop(0.6, '#facc15'); grd.addColorStop(1, '#ef4444');
    // v14: segmentowa (LED) skala prędkości z poświatą
    ctx.lineCap = 'butt'; ctx.setLineDash([7, 4]); ctx.shadowColor = 'rgba(250,204,21,.55)'; ctx.shadowBlur = 10;
    ctx.strokeStyle = grd; ctx.beginPath(); ctx.arc(c, c, r, a0, ang(Math.abs(kmh))); ctx.stroke();
    ctx.setLineDash([]); ctx.shadowBlur = 0; ctx.lineCap = 'round';
    ctx.fillStyle = '#cbd5e1'; ctx.font = '700 19px Rajdhani, system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let v = 0; v <= top; v += 20) {
      const a = ang(v), big = v % 40 === 0;
      ctx.strokeStyle = big ? '#e2e8f0' : 'rgba(226,232,240,.5)'; ctx.lineWidth = big ? 4 : 2;
      ctx.beginPath(); ctx.moveTo(c + Math.cos(a) * (r - 20), c + Math.sin(a) * (r - 20)); ctx.lineTo(c + Math.cos(a) * (r - (big ? 34 : 28)), c + Math.sin(a) * (r - (big ? 34 : 28))); ctx.stroke();
      if (big && top <= 240 || v % 80 === 0) ctx.fillText(v, c + Math.cos(a) * (r - 54), c + Math.sin(a) * (r - 54));
    }
    const a = ang(Math.abs(kmh));
    ctx.strokeStyle = '#f87171'; ctx.lineWidth = 5; ctx.shadowColor = '#ef4444'; ctx.shadowBlur = 12;
    ctx.beginPath(); ctx.moveTo(c - Math.cos(a) * 14, c - Math.sin(a) * 14); ctx.lineTo(c + Math.cos(a) * (r - 24), c + Math.sin(a) * (r - 24)); ctx.stroke();
    ctx.shadowBlur = 0; ctx.fillStyle = '#0f172a'; ctx.strokeStyle = '#f87171'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(c, c, 12, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#f8fafc'; ctx.font = '700 54px Rajdhani, system-ui'; ctx.fillText(Math.round(Math.abs(kmh)), c, c + 62);
    ctx.fillStyle = '#94a3b8'; ctx.font = '700 17px Rajdhani, system-ui'; ctx.fillText(kind === 'heli' || kind === 'plane' ? `km/h · ${Math.round(alt)} m` : 'km/h', c, c + 98);
  }

  // v69: meldunki o poszukiwanych. Koło blednie, aż przyjdzie następne; na poziomie 5 zamiast koła pulsuje sam złodziej.
  drawWanted(ctx, wl, P, s, k, full, inView, upright, now, R) {
    const seen = this.pings || (this.pings = new Map());
    for (const id of seen.keys()) if (!wl.some((w) => w.id === id)) seen.delete(id);
    for (const w of wl) {
      const p = this.g.players.get(w.id), live = w.lv === 5; if (live && !p) continue;
      let q = seen.get(w.id); if (!q || q.n !== w.n) seen.set(w.id, q = { n: w.n, at: now });
      const age = now - q.at, [x, y] = live ? P(p.x, p.z) : P(w.x, w.z), r = live ? (8 + 3 * Math.sin(now * 5)) * k : w.r * s;
      if (inView(x, y) || (!full && Math.hypot(x, y) < R + r)) {
        ctx.save(); ctx.globalAlpha = live ? 1 : Math.max(0.55, 1 - age / 90);
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
        if (!live) { ctx.fillStyle = 'rgba(239,68,68,.34)'; ctx.fill(); ctx.setLineDash([6 * k, 5 * k]); }
        ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 3 * k; ctx.stroke(); ctx.restore();
      } else if (!full && live) { // strzałka na brzegu minimapy
        const a = Math.atan2(y, x), rr = R - 14 * k; ctx.save(); ctx.translate(Math.cos(a) * rr, Math.sin(a) * rr); ctx.rotate(a); ctx.fillStyle = '#ef4444'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5 * k;
        ctx.beginPath(); ctx.moveTo(10 * k, 0); ctx.lineTo(-6 * k, -8 * k); ctx.lineTo(-6 * k, 8 * k); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
      }
      if (full && inView(x, y)) upright(x, y, () => {
        const t = `${this.g.names.get(w.id) || '?'} · obława ${w.lv}`, ty = live ? -18 * k : 0;
        ctx.font = `700 ${12.5 * k}px ${MAP_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; ctx.lineWidth = 3.6 * k; ctx.strokeStyle = 'rgba(12,18,28,.85)'; ctx.fillStyle = '#fecaca'; ctx.strokeText(t, 0, ty); ctx.fillText(t, 0, ty);
      });
    }
  }

  // v69: pasek obławy złodzieja – 5 odcinków, które ładują się i maleją płynnie
  drawHeat(mm) {
    const on = this.g.team === 'thieves' && mm.ht != null; this.cls('heatBox', 'hidden', !on); if (!on) return;
    const box = this.el('heatBox'), h = mm.ht, lv = Math.min(5, Math.ceil(h - 1e-6)), pct = Math.round(h * 100);
    if (pct === this.heatPct) return;
    this.heatPct = pct;
    [...box.querySelectorAll('i')].forEach((el, i) => { el.style.setProperty('--f', Math.max(0, Math.min(1, h - i)).toFixed(3)); });
    this.text('heatLv', String(lv)); box.dataset.lv = lv; box.setAttribute('aria-label', `Obława: poziom ${lv} z 5`);
  }

  update(dt) {
    const g = this.g, me = g.me, s = g.snap;
    if (!s) return;
    // zegar
    const tl = Math.max(0, s.tl);
    this.text('timer', `${String(Math.floor(tl / 60)).padStart(2, '0')}:${String(Math.floor(tl % 60)).padStart(2, '0')}`);
    this.cls('timer', 'low', tl < 120);
    const rain = g.rainNow; // v36: ile jeszcze pada
    this.cls('rainChip', 'hidden', !rain.left);
    if (rain.left) { const rl = Math.ceil(rain.left); this.html('rainChip', `{deszcz} Deszcz ${Math.floor(rl / 60)}:${String(rl % 60).padStart(2, '0')} · ślisko`); }
    const half = g.setup.half || { n: 1 }; // v47: bez progu – w 2. połowie pasek pokazuje wynik do pobicia
    if (this.crews) {
      this.css('lootFill', 'width', '0%');
      const top = Math.max(...s.bk);
      this.html('lootText', this.crews.map((c, i) => `<span class="cb${i === g.crew ? ' me' : ''}${top > 0 && s.bk[i] === top ? ' top' : ''}" style="--c:${c.color}"><i></i>${c.name} <b>${fmt(s.bk[i])}</b></span>`).join(''));
    } else {
      this.css('lootFill', 'width', (half.n === 1 ? 0 : half.target > 0 ? Math.min(100, (s.ern / half.target) * 100) : s.ern > 0 ? 100 : 0) + '%');
      this.text('lootText', half.n === 1 ? `1. połowa · złodzieje zarobili: ${fmt(s.ern)}` : `2. połowa · ${fmt(s.ern)} · do pobicia: ${fmt(half.target)}`);
    }
    // pieniądze
    const mm = s.me;
    this.html('hudMoney', g.team === 'thieves'
      ? `${fmt(mm.money)}<span class="sm">${mm.money > 0 ? '{ostrzezenie} niezabezpieczone – zanieś do sejfu' : 'gotówka przy sobie'} · sejf ${this.crews ? 'ekipy' : 'drużyny'} ${fmt(s.loot)}</span>`
      : `${fmt(mm.money)}<span class="sm">wypłata +${fmt(g.setup.policeSalary || 0)} za ${mm.salaryIn ?? '-'} s</span>`);
    // drużyna (z licznikiem odsiadki)
    const left = new Map((mm.bail || []).map((b) => [b.id, b.left]));
    this.html('hudTeam', [...g.players.values()].filter((p) => g.same(p)).map((p) =>
      `<div class="${p.st === 'jailed' ? 'jail' : p.st === 'downed' ? 'down' : p.stn ? 'stun' : ''}">${esc(g.names.get(p.id) || '?')}${p.id === g.myId ? ' (ty)' : ''}${p.st === 'jailed' ? ` – ARESZT ${left.get(p.id) > 0 ? left.get(p.id) + ' s' : ''}` : p.st === 'downed' ? ' – powalony' : p.stn ? ' – taser' : ''}</div>`).join(''));
    // HP
    const hp = Math.max(0, Math.min(1, mm.hp / 100)); this.css('hpFill', 'transform', `scaleX(${hp})`); this.css('hpGhost', 'transform', `scaleX(${hp})`); // v68: jasny ślad pokazuje, ile właśnie ubyło
    const ar = Math.ceil(mm.ar || 0); // v67: pancerz – niebieski pasek i dopisek przy zdrowiu
    this.text('hpText', String(Math.round(mm.hp)));
    this.cls('arBar', 'none', !ar); this.css('arFill', 'transform', `scaleX(${Math.min(1, ar / ITEM_BY_ID.vest.armor)})`); this.text('arText', String(ar));
    this.cls('hpBox', 'low', mm.hp < 30);
    { // v68: stamina
      const M = g.me, k = (M.sta ?? STAMINA.max) / STAMINA.max, t = performance.now(); if (M.noSta) { M.noSta = false; this.noStaT = t + 700; }
      this.css('stFill', 'transform', `scaleX(${k.toFixed(3)})`); this.text('stText', String(Math.round(k * 100))); this.cls('stBar', 'tired', !!M.tired); this.cls('stBar', 'no', t < (this.noStaT || 0));
    }
    this.drawHeat(mm);
    if (mm.hp + ar < this.lastHp - 0.5) { const v = $('vignette'); v.classList.add('on'); clearTimeout(this._vg); this._vg = setTimeout(() => v.classList.remove('on'), 60); }
    this.lastHp = mm.hp + ar;
    const stun = mm.stun > 0 && mm.st === 'alive';
    this.cls('stunFx', 'hidden', !stun); this.cls('stunChip', 'hidden', !stun);
    if (stun) this.text('stunLeft', mm.stun.toFixed(1) + ' s');
    // strefa (nazwa miejsca pod minimapą) – 4 razy na sekundę wystarczy
    this.zoneAcc += dt;
    if (this.zoneAcc >= 0.25) {
      this.zoneAcc = 0;
      const area = areaAt(g.map, me.x, me.z);
      this.text('zoneName', `${area || 'Teren otwarty'} · ${Math.max(0, Math.round(heightAt(g.map, me.x, me.z, me.y)))} m n.p.m.`);
    }
    // pojazd
    const v = g.myVehicle;
    this.cls('vehBox', 'hidden', !v);
    if (v) {
      const def = v.def || VEHICLE_BY_ID[v.d]; // v25: tuning – wyższa prędkość max i HP
      const spd = g.driving ? g.local.speed : v.s;
      const vy = g.driving ? g.local.y : v.y, vx = g.driving ? g.local.x : v.x, vz = g.driving ? g.local.z : v.z;
      const alt = vy - heightAt(g.map, vx, vz);
      const air = def.kind === 'heli' || def.kind === 'plane';
      const sk = `${Math.round(Math.abs(spd || 0) / KMH)}|${def.id}|${air ? Math.round(alt) : 0}`;
      if (sk !== this.speedoSig) { this.speedoSig = sk; this.drawSpeedo((spd || 0) / KMH, def.maxSpeed, def.kind, alt); } // tylko gdy wskazanie się zmienia
      this.html('vehName', def.name + (v.lk ? ' {klodka-zamknieta}' : ''));
      const stallW = def.kind === 'plane' && alt > 2 && Math.abs(spd || 0) < (def.stall || 70) * KMH;
      this.html('vehAlt', stallW ? '{ostrzezenie} ZA WOLNO – SAMOLOT OPADA!' : air ? `wysokość ${Math.round(alt)} m` : g.driving && def.kind === 'boat' && g.local.aground > 0.15 && Math.abs(spd) < 2 ? 'NA BRZEGU – [S] DO WODY' : g.driving && g.local.air && g.local.airT > 0.35 ? 'SKOK!' : (g.driving && g.local.drift > 0.3 ? 'POŚLIZG!' : ''));
      this.css('vhpFill', 'width', Math.max(0, (v.hp / def.hp) * 100) + '%');
    }
    // broń
    const w = WEAPON_BY_ID[mm.cur], it = ITEM_BY_ID[mm.cur];
    this.text('weaponName', it ? it.name : 'Puste ręce');
    if (this.iconFor !== (mm.cur || '')) { this.iconFor = mm.cur || ''; try { $('weaponIcon').src = it ? (w ? weaponIcon(w) : itemIcon(it.id)) : ''; } catch { /* brak WebGL */ } this.css('weaponIcon', 'visibility', it ? 'visible' : 'hidden'); }
    const a = mm.w[mm.cur] || [0, 0];
    const cnt = (mm.inv || []).reduce((n, e) => n + (e && e[0] === mm.cur ? e[1] : 0), 0);
    this.html('ammo', !it ? '—' : !w ? (it.kind === 'consumable' ? `×${cnt}<small> LPM: użyj</small>` : it.kind === 'key' ? '<small>[U] zamknij / otwórz</small>' : '<small>[E]</small>') : w.melee ? '∞' : `${a[0]}<small> / ${a[1] < 0 || w.infiniteReserve ? '∞' : a[1]}</small>`);
    this.cls('ammo', 'low', !!w && !w.melee && a[0] <= Math.max(1, Math.floor(w.mag / 4)));
    // v14: naboje w magazynku jako „kreski” (do 30 – przy większych magazynkach skalowane)
    const pipSig = w && !w.melee ? `${w.id}:${a[0]}` : '';
    if (pipSig !== this.pipSig) {
      this.pipSig = pipSig;
      const n = pipSig ? Math.min(30, w.mag) : 0, full = pipSig ? Math.round((a[0] / w.mag) * n) : 0;
      this.html('ammoPips', Array.from({ length: n }, (_, i) => `<i class="${i < full ? 'on' : ''}"></i>`).join(''));
    }
    const rl = g.reloadingUntil - g.gameSec();
    this.css('reloadFill', 'width', rl > 0 && w ? `${100 - (rl / w.reload) * 100}%` : '0');
    // pasek szybkiego dostępu 1–5 (z ekwipunku)
    const hot = (mm.inv || []).slice(0, HOTBAR);
    const slotsSig = JSON.stringify(hot) + mm.cur;
    if (slotsSig !== this.slotsSig) {
      this.slotsSig = slotsSig;
      this.html('slots', Array.from({ length: HOTBAR }, (_, i) => {
        const e = hot[i]; const d = e ? ITEM_BY_ID[e[0]] : null;
        return `<span class="${d ? 'own' : ''} ${d && e[0] === mm.cur ? 'cur' : ''}" title="${d ? esc(d.name) : 'pusto'}"><u class="k">${i + 1}</u>${d ? `<img src="${itemIcon(d.id)}" alt=""><em>${esc(d.name.split(' ')[0])}</em>${e[1] > 1 ? `<b>×${e[1]}</b>` : ''}` : ''}</span>`;
      }).join(''));
    }
    // celownik rozszerza się w ruchu i po strzale
    const spread = (6 + Math.min(14, (g.me.speed || 0) * 1.2) + Math.max(0, 0.25 - (g.gameSec() - g.lastShotT)) * 40) * (1 - 0.6 * (g.zoom || 0));
    const gap = spread.toFixed(1) + 'px';
    if (gap !== this.gap) { this.gap = gap; this.el('crosshair').style.setProperty('--gap', gap); }
    // napad
    const myHeist = s.h.find((h) => h.by === g.myId);
    const myBreak = s.bo && (s.bo.by === g.myId || g.team === 'thieves') ? s.bo : null;
    const lyBar = !myHeist && !myBreak ? g.kombajn?.bar() || g.lysy?.bar() || g.rotex?.bar() : null; // v29: + „ochroniarz cię widzi” // v17: wieszanie / zrywanie plakatu
    this.cls('heistBox', 'hidden', !myHeist && !myBreak && !lyBar);
    this.css('heistFill', 'background', lyBar?.color || ''); // v44: hałas – zielony, żółty, czerwony
    if (lyBar) { this.html('heistTitle', lyBar.title); this.css('heistFill', 'width', lyBar.pr * 100 + '%'); this.text('heistText', lyBar.text); }
    if (myHeist) {
      const dur = myHeist.d || g.setup.heistDurationSec;
      this.html('heistTitle', '{pieniadze} NAPAD W TOKU');
      this.css('heistFill', 'width', myHeist.pr * 100 + '%');
      this.text('heistText', `${g.map.targets[myHeist.tg].name} – ${Math.floor(myHeist.pr * dur)} / ${dur} s · nie ruszaj się ze strefy!`);
    } else if (myBreak) {
      const dur = g.setup.breakoutSec;
      this.html('heistTitle', '{klodka-otwarta} ODBIJANIE Z ARESZTU');
      this.css('heistFill', 'width', myBreak.pr * 100 + '%');
      this.text('heistText', `${g.names.get(myBreak.by) || '?'} wyważa drzwi – ${Math.floor(myBreak.pr * dur)} / ${dur} s`);
    }
    // v11: panel misji przemytu
    const ms = mm.ms;
    const showM = !!(ms && ms.st && (ms.pr != null || (ms.sg >= 2 && (g.team === 'thieves' || ms.al))));
    let boxOn = showM; this.cls('missionBox', 'police', g.team === 'police');
    if (showM && ms.sg >= 2) { // v19: łódź / samolot
      const boat = ms.bid != null ? g.vehicles.get(ms.bid) : null, plane = ms.pid != null ? g.vehicles.get(ms.pid) : null;
      const pol = g.team === 'police', need = (v, n) => (v && v.lk ? `${v.kh || 0}/${n}` : 'otwarty');
      this.html('missionTitle', pol ? '{alarm} KRADZIEŻ SAMOLOTU' : ms.sg === 2 ? 'ŁÓDŹ I SAMOLOT ŚLUSARZA' : 'LOT NA WIEŻOWIEC');
      const prog = ms.sg === 3 ? 0.66 : boat && !boat.lk ? 0.4 : 0.2;
      this.css('missionFill', 'width', prog * 100 + '%'); this.css('missionMark', 'display', 'none');
      this.html('missionText', pol ? 'Złodzieje ukradli samolot z pasa na morzu i lecą nad Jasło. Zestrzel go albo czekaj na nich przy wieżowcach!'
        : ms.sg === 2 ? `Łódź przy pomoście latarni – kłódka: <b>${need(boat, 3)}</b> · samolot na pasie startowym – zamek: <b>${need(plane, 10)}</b><br>Uderzaj łomem [LPM]. Płyń łodzią na pas startowy na morzu i zacumuj w zielonym kręgu [E].`
        : 'Przeleć nad dachem <b>Wieży Zachodniej</b> – wyższego wieżowca w Jaśle (zielony słup, zielone kółko na mapie) – a samolot sam zaparkuje. Niższa wieża się nie liczy. <b style="color:#fca5a5">Nie zahacz o żaden budynek!</b>');
    } else if (showM) {
      const pct = Math.round(ms.pr * 100), alertAt = Math.round((g.setup.missionAlertShare ?? 0.3) * 100);
      this.html('missionTitle', g.team === 'police' ? '{alarm} PRZEMYT: BUS Z TAJNYM TOWAREM' : 'ROBOTA DLA ŚLUSARZA: BUS DO LATARNI');
      this.css('missionFill', 'width', pct + '%'); this.css('missionMark', 'left', alertAt + '%'); this.css('missionMark', 'display', '');
      const inVan = g.myVehicle && g.myVehicle.id === ms.vid;
      this.html('missionText', g.team === 'police'
        ? `Bus jedzie z portu do latarni morskiej – trasa ${pct}% (czerwona linia na mapie [M]). Zatrzymaj go lub zniszcz!`
        : `Trasa: ${pct}% · ${ms.al ? '<b style="color:#fca5a5">policja zna trasę!</b>' : `zgłoszenie do policji przy ${alertAt}%`}${ms.off ? '<br><b style="color:#fca5a5">Zjechałeś z trasy – wróć na pomarańczową linię.</b>' : ''}${!inVan && pct < 1 ? '<br>Bus czeka w hangarze w porcie.' : ''}${pct >= 90 ? '<br>Zaparkuj na zielonym znaczniku przy latarni i oddaj bus [E].' : ''}`);
    }
    // v15: panel misji „Artur do wulkanu” (gdy nie trwa przemyt busem)
    const vm = mm.vm, vc = g.snap.vm;
    if (!showM && vm && vm.ph && vc) {
      boxOn = true;
      const pol = g.team === 'police', at = vc.at;
      this.html('missionTitle', pol ? '{alarm} PORWANIE ARTURA' : 'ARTUR DO WULKANU');
      const stage = vm.ph === 1 ? 0.15 : at === 'carried' ? 0.4 : at === 'bed' ? 0.7 : 0.4;
      this.css('missionFill', 'width', Math.round(stage * 100) + '%'); this.css('missionMark', 'display', 'none');
      const carrier = vc.pid ? g.names.get(vc.pid) : null;
      this.html('missionText', pol
        ? `Złodzieje wiozą Artura w Tatry, do wulkanu (czerwona linia na mapie [M]). ${at === 'ground' ? '<b>Artur leży na ziemi – podejdź i [E] odprowadź go do domu!</b>' : at === 'bed' ? 'Leży na pace żółtej wywrotki – zatrzymaj ją!' : carrier ? `Niesie go ${esc(carrier)}.` : ''}`
        : vm.ph === 1 ? 'Weź wywrotkę z garażu właściciela i jedź do szopy w Bieździadce (fioletowa linia). [E] przy Arturze – bierzesz go do ekwipunku.'
          : at === 'carried' ? (vc.pid === g.myId ? 'Niesiesz Artura. Podejdź do tylnej klapy wywrotki i [E] – na pakę.' : `Artura niesie ${esc(carrier || '?')} – trzeba go położyć na pace wywrotki.`)
            : at === 'bed' ? 'Artur leży na pace. Jedź na parking przy kraterze, stań TYŁEM do wulkanu i [Y] – wywrot paki. <b style="color:#fca5a5">Policja zna trasę!</b>'
              : at === 'ground' ? '<b style="color:#fca5a5">Artur leży na ziemi!</b> Podnieś go [E], zanim zrobi to policja.' : '');
    }
    // v17: panel misji „Na kopaninach” (gdy nie trwa inna misja)
    const lp = !boxOn ? g.kombajn?.panel() || g.rotex?.panel() || g.lysy?.panel() || g.jeweler?.panel() : null; // v29: + dostawa z Rotexu // v20: panel napadu na jubilera
    if (lp) {
      boxOn = true;
      this.html('missionTitle', lp.title); this.css('missionFill', 'width', Math.round(lp.pct * 100) + '%'); this.css('missionMark', 'display', 'none');
      this.html('missionText', lp.html);
    }
    this.cls('missionBox', 'hidden', !boxOn);
    this.cls('chase', 'hidden', !(g.team === 'thieves' && mm.ch && mm.st === 'alive'));
    // nakładki stanu
    if (mm.st === 'downed') { this.cls('overlay', 'hidden', false); this.html('overlay', `POWALONY<div class="sm">${this.crews ? 'Tracisz gotówkę przy sobie. Wracasz do bazy ekipy' : g.team === 'thieves' ? `Policja może cię skuć (−60% gotówki) lub dobić (−30%). Wykrwawienie` : 'Powrót do komendy'} za ${mm.dl} s</div>`); }
    else if (mm.st === 'jailed') {
      const my = (mm.bail || []).find((b) => b.id === g.myId);
      const mmss = `${Math.floor(mm.jl / 60)}:${String(mm.jl % 60).padStart(2, '0')}`;
      this.cls('overlay', 'hidden', false);
      this.html('overlay', mm.jl < 0 ? `{klodka-zamknieta} WIĘZIEŃ<div class="sm">Siedzisz bez limitu czasu · kaucja ${my ? fmt(my.amount) : '-'} [B] (gotówką lub z sejfu drużyny)<br>Koledzy mogą cię odbić przy drzwiach aresztu${s.bo ? ` – <b>odbijanie trwa ${Math.round(s.bo.pr * 100)}%</b>` : ''}.</div>`
        : `{klodka-zamknieta} WIĘZIEŃ · ${mmss}<div class="sm">Do końca odsiadki: ${mmss} · kaucja ${my ? fmt(my.amount) : '-'} [B] (gotówką lub z sejfu drużyny)<br>Koledzy mogą cię odbić przy drzwiach aresztu${s.bo ? ` – <b>odbijanie trwa ${Math.round(s.bo.pr * 100)}%</b>` : ''}.</div>`);
    } else this.cls('overlay', 'hidden', true);
    // podpowiedź
    const hint = this.el('hint');
    this.css('hint', 'display', g.hintText ? 'block' : 'none');
    if (hint.dataset.t !== g.hintText) { hint.dataset.t = g.hintText || ''; hint.innerHTML = rich(esc(g.hintText || '').replace(/\[([^\]]+)\]/g, '<kbd>$1</kbd>')); }
    // minimapa 20 razy na sekundę; duża mapa odświeża się sama, gdy jest otwarta
    this.mapAcc += dt;
    const want = settings().miniView, far = Math.abs(want - this.miniView) > 1; if (far) this.miniView += (want - this.miniView) * Math.min(1, dt * 10); else this.miniView = want;
    if (this.mapAcc >= 0.05) { this.mapAcc = 0; this.drawMap(this.mini, 440, false); }
    this.bigMap.update(dt);
  }

  scoreboard(show) {
    const el = $('scoreboard');
    el.classList.toggle('hidden', !show);
    if (!show) return;
    const g = this.g;
    const rows = g.setup.players.map((p) => {
      const live = g.players.get(p.id);
      return `<tr><td class="${p.team === 'police' ? 'pol' : 'thf'}"${this.crews ? ` style="color:${CREWS[p.crew].color}"` : ''}>${this.crews ? CREWS[p.crew].name.toUpperCase() : p.team === 'police' ? 'POLICJA' : 'ZŁODZIEJE'}</td><td>${esc(p.name)}${p.id === g.myId ? ' (ty)' : ''}</td><td>${live ? (live.st === 'jailed' ? 'areszt' : live.st === 'downed' ? 'powalony' : 'w grze') : 'rozłączony'}</td></tr>`;
    }).join('');
    el.innerHTML = `<h2>Gracze</h2><table><tr><th>${this.crews ? 'Ekipa' : 'Drużyna'}</th><th>Gracz</th><th>Stan</th></tr>${rows}</table>`;
  }
}

function dot(ctx, x, y, r, fill, stroke) { ctx.fillStyle = fill; ctx.strokeStyle = stroke; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
function square(ctx, x, y, r, fill) { ctx.fillStyle = fill; ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.fillRect(x - r, y - r, r * 2, r * 2); ctx.strokeRect(x - r, y - r, r * 2, r * 2); }
function dist2(ax, az, bx, bz) { return (ax - bx) ** 2 + (az - bz) ** 2; }
export function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
