// HUD: pieniądze, zegar, broń, prędkość, minimapa, powiadomienia, napad, pościg, nakładki.
import { WEAPON_BY_ID, weaponsForTeam } from '/shared/weapons.js';
import { VEHICLE_BY_ID, KMH } from '/shared/vehicles.js';

const $ = (id) => document.getElementById(id);
const fmt = (n) => '$' + Math.round(n).toLocaleString('pl-PL');
export const money = fmt;

export class Hud {
  constructor(game) {
    this.g = game;
    this.mini = $('minimap').getContext('2d');
    this.big = $('bigmap');
    this.bigCtx = this.big.getContext('2d');
    this.markers = []; // {x,z,kind,until,text}
    this.feedEl = $('feed');
    this.baseLayer = null;
  }

  // Warstwa statyczna mapy (drogi, miasteczka, bazy) rysowana raz do offscreen canvasa.
  buildBaseLayer(size) {
    const m = this.g.map, H = m.half;
    const c = document.createElement('canvas'); c.width = c.height = size;
    const ctx = c.getContext('2d');
    const s = size / (H * 2);
    const P = (x, z) => [(x + H) * s, (z + H) * s];
    ctx.fillStyle = '#4d7a43'; ctx.fillRect(0, 0, size, size);
    for (const t of m.towns) { const [x, y] = P(t.x - t.half, t.z - t.half); ctx.fillStyle = '#' + t.ground.toString(16).padStart(6, '0'); ctx.fillRect(x, y, t.half * 2 * s, t.half * 2 * s); }
    for (const r of m.roads) {
      ctx.strokeStyle = r.kind === 'street' ? '#9ca3af' : '#e5e7eb'; ctx.lineWidth = Math.max(1.2, r.w * s * (r.kind === 'street' ? 1 : 1.4));
      ctx.beginPath(); ctx.moveTo(...P(r.ax, r.az)); ctx.lineTo(...P(r.bx, r.bz)); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(30,30,30,.65)';
    for (const b of m.buildings) { const [x, y] = P(b.x - b.w / 2, b.z - b.d / 2); ctx.fillRect(x, y, Math.max(1, b.w * s), Math.max(1, b.d * s)); }
    for (const team of ['thieves', 'police']) {
      const b = m.bases[team]; const [x, y] = P(b.x - b.halfW, b.z - b.halfD);
      ctx.strokeStyle = team === 'police' ? '#3b82f6' : '#ef4444'; ctx.lineWidth = 3; ctx.strokeRect(x, y, b.halfW * 2 * s, b.halfD * 2 * s);
    }
    ctx.font = `bold ${Math.max(10, size / 45)}px system-ui`; ctx.textAlign = 'center'; ctx.fillStyle = '#fff';
    for (const t of m.towns) { const [x, y] = P(t.x, t.z - t.half - 12); ctx.fillText(t.name, x, y); }
    ctx.fillStyle = '#93c5fd'; { const b = m.bases.police; const [x, y] = P(b.x, b.z + b.halfD + 40); ctx.fillText('POLICJA', x, y); }
    ctx.fillStyle = '#fca5a5'; { const b = m.bases.thieves; const [x, y] = P(b.x, b.z - b.halfD - 20); ctx.fillText('ZŁODZIEJE', x, y); }
    return c;
  }

  addMarker(ev) {
    if (ev.x == null) return;
    this.markers.push({ x: ev.x, z: ev.z, kind: ev.kind, until: performance.now() / 1000 + (ev.ttl || 15), dir: ev.dir });
  }

  feed(ev) {
    const el = document.createElement('div');
    el.className = 'fe ' + ev.kind;
    el.textContent = ev.text;
    this.feedEl.prepend(el);
    while (this.feedEl.children.length > 7) this.feedEl.lastChild.remove();
    setTimeout(() => el.remove(), (ev.ttl ? Math.min(ev.ttl, 20) : 9) * 1000);
  }

  // Rysuje mapę: na minimapie wycinek wokół gracza, na dużej całość.
  drawMap(ctx, size, full) {
    const g = this.g, m = g.map, H = m.half, me = g.me;
    if (!this.baseLayer) this.baseLayer = this.buildBaseLayer(1024);
    const scaleFull = size / (H * 2);
    const view = full ? H * 2 : 520; // metrów na szerokość minimapy
    const s = size / view;
    const cx = full ? 0 : me.x, cz = full ? 0 : me.z;
    const P = (x, z) => [(x - cx) * s + size / 2, (z - cz) * s + size / 2];
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#4d7a43'; ctx.fillRect(0, 0, size, size);
    const [ox, oy] = P(-H, -H);
    ctx.drawImage(this.baseLayer, ox, oy, H * 2 * s, H * 2 * s);
    void scaleFull;
    const now = performance.now() / 1000;
    const team = g.team;
    // fotoradary
    for (const c of m.cameras) { const [x, y] = P(c.x, c.z); dot(ctx, x, y, 4, '#facc15', '#000'); }
    // cele napadów
    for (const t of m.targets) {
      const [x, y] = P(t.x, t.z);
      const active = g.heistByTarget.get(t.id);
      const cd = g.cooldowns[t.id];
      const col = active ? '#ef4444' : cd ? '#6b7280' : t.type === 'pawn' ? '#facc15' : '#22c55e';
      square(ctx, x, y, t.type === 'pawn' ? 6 : 4.5, col);
    }
    // znaczniki zdarzeń
    this.markers = this.markers.filter((mk) => mk.until > now);
    for (const mk of this.markers) {
      let [x, y] = P(mk.x, mk.z);
      if (!full && (x < 8 || y < 8 || x > size - 8 || y > size - 8)) {
        // poza minimapą: strzałka przy krawędzi w stronę zdarzenia
        const ang = Math.atan2(y - size / 2, x - size / 2);
        const ex = size / 2 + Math.cos(ang) * (size / 2 - 12), ey = size / 2 + Math.sin(ang) * (size / 2 - 12);
        ctx.save(); ctx.translate(ex, ey); ctx.rotate(ang);
        ctx.fillStyle = mk.kind === 'camera' ? '#facc15' : '#ef4444'; ctx.strokeStyle = '#000';
        ctx.beginPath(); ctx.moveTo(9, 0); ctx.lineTo(-6, -7); ctx.lineTo(-6, 7); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.restore();
        continue;
      }
      const pulse = 6 + 5 * Math.abs(Math.sin(now * 4));
      ctx.strokeStyle = mk.kind === 'camera' ? '#facc15' : mk.kind === 'spot' ? '#fde68a' : '#ef4444'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(x, y, pulse * (full ? 1.6 : 1), 0, Math.PI * 2); ctx.stroke();
      if (mk.kind === 'camera' && mk.dir) { ctx.fillStyle = '#facc15'; ctx.font = 'bold 12px system-ui'; ctx.fillText(mk.dir, x + 12, y - 8); }
    }
    // pojazdy własnej drużyny
    for (const v of g.vehicles.values()) {
      const def = VEHICLE_BY_ID[v.d]; if (def.team !== team) continue;
      const [x, y] = P(v.x, v.z); square(ctx, x, y, 3, team === 'police' ? '#93c5fd' : '#fca5a5');
    }
    // gracze
    for (const p of g.players.values()) {
      if (p.id === g.myId) continue;
      const mine = p.team === team;
      const visible = mine || (team === 'police' && p.sp) || (dist2(p.x, p.z, me.x, me.z) < 60 * 60);
      if (!visible || p.st === 'jailed' && !mine) continue;
      const [x, y] = P(p.x, p.z);
      const col = p.team === 'police' ? '#3b82f6' : '#ef4444';
      dot(ctx, x, y, p.sp && !mine ? 6 : 4.5, col, p.sp && !mine ? '#fde68a' : '#fff');
    }
    // ja – strzałka
    const [mx, my] = P(me.x, me.z);
    ctx.save(); ctx.translate(mx, my); ctx.rotate(-g.camYaw + Math.PI);
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(5.5, 6); ctx.lineTo(0, 3); ctx.lineTo(-5.5, 6); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    if (!full) { ctx.fillStyle = '#fff'; ctx.font = 'bold 12px system-ui'; ctx.fillText('N', size / 2 - 4, 13); }
  }

  update(dt) {
    const g = this.g, me = g.me, s = g.snap;
    if (!s) return;
    // zegar
    const tl = Math.max(0, s.tl);
    $('timer').textContent = `${String(Math.floor(tl / 60)).padStart(2, '0')}:${String(Math.floor(tl % 60)).padStart(2, '0')}`;
    $('timer').classList.toggle('low', tl < 120);
    const th = g.setup.lootThreshold;
    $('lootFill').style.width = Math.min(100, (s.loot / th) * 100) + '%';
    $('lootText').textContent = `Łup złodziei: ${fmt(s.loot)} / ${fmt(th)}`;
    // pieniądze
    const mm = s.me;
    $('hudMoney').innerHTML = g.team === 'thieves'
      ? `${fmt(mm.money + mm.bank)}<span class="sm">przy sobie ${fmt(mm.money)} · w kryjówce ${fmt(mm.bank)}</span>`
      : `${fmt(mm.money)}<span class="sm">wypłata +$${g.setup.policeSalary || ''} za ${mm.salaryIn ?? '-'} s</span>`;
    // drużyna
    $('hudTeam').innerHTML = [...g.players.values()].filter((p) => p.team === g.team).map((p) =>
      `<div class="${p.st === 'jailed' ? 'jail' : p.st === 'downed' ? 'down' : ''}">${p.team === 'police' ? '🚓' : '💰'} ${esc(g.names.get(p.id) || '?')}${p.st === 'jailed' ? ' – ARESZT' : p.st === 'downed' ? ' – powalony' : ''}</div>`).join('');
    // HP
    $('hpFill').style.width = Math.max(0, mm.hp) + '%';
    $('hpText').textContent = `${Math.round(mm.hp)} HP`;
    // pojazd
    const v = g.myVehicle;
    $('vehBox').classList.toggle('hidden', !v);
    if (v) {
      const def = VEHICLE_BY_ID[v.d];
      const spd = g.driving ? g.local.speed : v.s;
      $('speedo').textContent = Math.round(Math.abs(spd || 0) / KMH);
      $('vehName').textContent = def.name + (def.kind === 'heli' ? ` · wys. ${Math.round(g.driving ? g.local.y : v.y)} m` : '');
      $('vhpFill').style.width = Math.max(0, (v.hp / def.hp) * 100) + '%';
    }
    // broń
    const w = WEAPON_BY_ID[mm.cur];
    $('weaponName').textContent = w.name;
    const a = mm.w[mm.cur] || [0, 0];
    $('ammo').innerHTML = w.melee ? '∞' : `${a[0]}<small> / ${a[1] < 0 ? '∞' : a[1]}</small>`;
    const rl = g.reloadingUntil - performance.now() / 1000;
    $('reloadFill').style.width = rl > 0 ? `${100 - (rl / w.reload) * 100}%` : '0';
    $('slots').innerHTML = weaponsForTeam(g.team).map((x) => `<span class="${mm.w[x.id] ? 'own' : ''} ${x.id === mm.cur ? 'cur' : ''}">${x.slot}</span>`).join('');
    // napad
    const myHeist = s.h.find((h) => h.by === g.myId);
    $('heistBox').classList.toggle('hidden', !myHeist);
    if (myHeist) {
      const dur = g.setup.heistDurationSec;
      $('heistFill').style.width = myHeist.pr * 100 + '%';
      $('heistText').textContent = `${g.map.targets[myHeist.tg].name} – ${Math.floor(myHeist.pr * dur)} / ${dur} s · nie ruszaj się ze strefy!`;
    }
    $('chase').classList.toggle('hidden', !(g.team === 'thieves' && mm.ch && mm.st === 'alive'));
    // nakładki stanu
    const ov = $('overlay');
    if (mm.st === 'downed') { ov.classList.remove('hidden'); ov.innerHTML = `POWALONY<div class="sm">${g.team === 'thieves' ? 'Policja może cię skuć. Powrót do kryjówki' : 'Powrót do siedziby'} za ${mm.dl} s</div>`; }
    else if (mm.st === 'jailed') {
      const my = (mm.bail || []).find((b) => b.id === g.myId);
      ov.classList.remove('hidden');
      ov.innerHTML = `⛓ ARESZT<div class="sm">Kaucja: ${my ? fmt(my.amount) : '-'} · zapłać sam lub poczekaj na drużynę [B]</div>`;
    } else ov.classList.add('hidden');
    // podpowiedź
    const hint = $('hint');
    hint.style.display = g.hintText ? 'block' : 'none';
    hint.textContent = g.hintText || '';
    // mapy
    this.drawMap(this.mini, 220, false);
    if (!this.big.classList.contains('hidden')) this.drawMap(this.bigCtx, 900, true);
  }

  scoreboard(show) {
    const el = $('scoreboard');
    el.classList.toggle('hidden', !show);
    if (!show) return;
    const g = this.g;
    const rows = g.setup.players.map((p) => {
      const live = g.players.get(p.id);
      return `<tr><td class="${p.team === 'police' ? 'pol' : 'thf'}">${p.team === 'police' ? 'POLICJA' : 'ZŁODZIEJE'}</td><td>${esc(p.name)}${p.id === g.myId ? ' (ty)' : ''}</td><td>${live ? (live.st === 'jailed' ? 'areszt' : live.st === 'downed' ? 'powalony' : 'w grze') : 'rozłączony'}</td></tr>`;
    }).join('');
    el.innerHTML = `<h2>Gracze</h2><table><tr><th>Drużyna</th><th>Gracz</th><th>Stan</th></tr>${rows}</table>`;
  }
}

function dot(ctx, x, y, r, fill, stroke) { ctx.fillStyle = fill; ctx.strokeStyle = stroke; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
function square(ctx, x, y, r, fill) { ctx.fillStyle = fill; ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.fillRect(x - r, y - r, r * 2, r * 2); ctx.strokeRect(x - r, y - r, r * 2, r * 2); }
function dist2(ax, az, bx, bz) { return (ax - bx) ** 2 + (az - bz) ** 2; }
export function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
