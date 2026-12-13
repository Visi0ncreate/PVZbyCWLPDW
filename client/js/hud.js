// HUD: pieniądze, zegar, broń, prędkość, minimapa, powiadomienia, napad, pościg, nakładki.
import { WEAPON_BY_ID, weaponsForTeam } from '/shared/weapons.js';
import { VEHICLE_BY_ID, KMH } from '/shared/vehicles.js';
import { heightAt, townAt } from '/shared/map.js';
import { weaponIcon } from './icons.js';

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
    this.speedoCtx = $('speedo').getContext('2d');
    this.lastHp = 100; this.iconFor = '';
    const police = game.team === 'police';
    $('hud').classList.toggle('thieves', !police);
    $('teamBadge').textContent = police ? '★' : '$';
    $('teamName').textContent = police ? 'Policja' : 'Złodzieje';
  }

  // Warstwa statyczna mapy rysowana raz: rzeźba terenu z cieniowaniem, pola, lasy, drogi, budynki, bazy.
  buildBaseLayer(size) {
    const m = this.g.map, H = m.half;
    const c = document.createElement('canvas'); c.width = c.height = size;
    const ctx = c.getContext('2d');
    const s = size / (H * 2);
    const P = (x, z) => [(x + H) * s, (z + H) * s];
    // teren: kolor wg wysokości + cieniowanie od północnego zachodu
    const R = 256, img = ctx.createImageData(R, R), cell = (2 * H) / R;
    for (let j = 0; j < R; j++) for (let i = 0; i < R; i++) {
      const x = -H + (i + 0.5) * cell, z = -H + (j + 0.5) * cell;
      const h = heightAt(m, x, z), hx = heightAt(m, x + cell, z) - h, hz = heightAt(m, x, z + cell) - h;
      const shade = Math.max(0.55, Math.min(1.25, 1 - (hx + hz) * 0.06));
      let r, g, b;
      if (h < 60) { r = 86; g = 128; b = 70; } else if (h < 150) { const t = (h - 60) / 90; r = 86 + t * 40; g = 128 - t * 10; b = 70 + t * 20; }
      else if (h < 220) { r = 135; g = 130; b = 120; } else { r = 225; g = 228; b = 232; }
      const k = (j * R + i) * 4;
      img.data[k] = r * shade; img.data[k + 1] = g * shade; img.data[k + 2] = b * shade; img.data[k + 3] = 255;
    }
    const tmp = document.createElement('canvas'); tmp.width = tmp.height = R; tmp.getContext('2d').putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = true; ctx.drawImage(tmp, 0, 0, size, size);
    // pola uprawne
    const CROP = { wheat: '#d9b44a', green: '#7fae4a', plowed: '#6b4f36', corn: '#4f7d2a', rapeseed: '#e9d21f' };
    for (const f of m.fields) {
      ctx.save(); ctx.translate(...P(f.x, f.z)); ctx.rotate(f.rot); ctx.fillStyle = CROP[f.crop] || '#7fae4a'; ctx.globalAlpha = 0.85;
      ctx.fillRect((-f.w / 2) * s, (-f.d / 2) * s, f.w * s, f.d * s); ctx.restore();
    }
    // drzewa
    ctx.fillStyle = 'rgba(22,60,28,.55)';
    for (const t of m.trees) { const [x, y] = P(t.x, t.z); ctx.beginPath(); ctx.arc(x, y, Math.max(1, 3 * t.s * s), 0, 7); ctx.fill(); }
    // miasta: tło dzielnic
    for (const t of m.towns) for (const d of t.districts) {
      const [x, y] = P(d.cx - d.hw - 6, d.cz - d.hd - 6); ctx.fillStyle = '#5b6068'; ctx.fillRect(x, y, (d.hw * 2 + 12) * s, (d.hd * 2 + 12) * s);
    }
    for (const sw of m.sidewalks) { const [x, y] = P(sw.x0, sw.z0); ctx.fillStyle = '#b9b5ad'; ctx.fillRect(x, y, (sw.x1 - sw.x0) * s, (sw.z1 - sw.z0) * s); }
    for (const r of m.roads) {
      if (r.kind === 'street') continue;
      ctx.strokeStyle = '#2b2f36'; ctx.lineWidth = Math.max(2, r.w * s * 1.6); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(...P(r.ax, r.az)); ctx.lineTo(...P(r.bx, r.bz)); ctx.stroke();
      ctx.strokeStyle = '#f1f5f9'; ctx.lineWidth = Math.max(1.2, r.w * s * 1.1);
      ctx.beginPath(); ctx.moveTo(...P(r.ax, r.az)); ctx.lineTo(...P(r.bx, r.bz)); ctx.stroke();
    }
    for (const b of m.buildings) { const [x, y] = P(b.x - b.w / 2, b.z - b.d / 2); ctx.fillStyle = b.kind === 'pawn' ? '#facc15' : b.kind === 'shop' ? '#22c55e' : 'rgba(40,40,46,.85)'; ctx.fillRect(x, y, Math.max(1, b.w * s), Math.max(1, b.d * s)); }
    for (const team of ['thieves', 'police']) {
      const b = m.bases[team]; const [x, y] = P(b.x - b.halfW, b.z - b.halfD);
      ctx.fillStyle = team === 'police' ? 'rgba(59,130,246,.25)' : 'rgba(239,68,68,.25)'; ctx.fillRect(x, y, b.halfW * 2 * s, b.halfD * 2 * s);
      ctx.strokeStyle = team === 'police' ? '#3b82f6' : '#ef4444'; ctx.lineWidth = 3; ctx.strokeRect(x, y, b.halfW * 2 * s, b.halfD * 2 * s);
    }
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

  // Rysuje mapę: minimapa okrągła, obracana zgodnie z kamerą (kierunek patrzenia = góra); duża mapa – całość, północ u góry.
  drawMap(ctx, size, full) {
    const g = this.g, m = g.map, H = m.half, me = g.me;
    if (!this.baseLayer) this.baseLayer = this.buildBaseLayer(2048);
    const k = full ? 1.6 : size / 220; // skala elementów (canvas minimapy ma 2× rozdzielczość)
    const view = full ? H * 2 : 520;
    const s = size / view;
    const cx = full ? 0 : me.x, cz = full ? 0 : me.z;
    const rot = full ? 0 : g.camYaw - Math.PI;
    const R = size / 2;
    ctx.save();
    ctx.clearRect(0, 0, size, size);
    if (!full) { ctx.beginPath(); ctx.arc(R, R, R, 0, Math.PI * 2); ctx.clip(); }
    ctx.fillStyle = '#4d6e43'; ctx.fillRect(0, 0, size, size);
    ctx.translate(R, R); ctx.rotate(rot);
    const P = (x, z) => [(x - cx) * s, (z - cz) * s];
    const [ox, oy] = P(-H, -H);
    ctx.drawImage(this.baseLayer, ox, oy, H * 2 * s, H * 2 * s);
    const now = performance.now() / 1000;
    const team = g.team;
    const inView = (x, y) => full || Math.hypot(x, y) < R - 10 * k;
    // ikonka, która nie obraca się razem z mapą
    const upright = (x, y, fn) => { ctx.save(); ctx.translate(x, y); ctx.rotate(-rot); fn(); ctx.restore(); };
    for (const c of m.cameras) { const [x, y] = P(c.x, c.z); if (inView(x, y)) dot(ctx, x, y, 4 * k, '#facc15', '#000'); }
    for (const t of m.targets) {
      const [x, y] = P(t.x, t.z); if (!inView(x, y)) continue;
      const active = g.heistByTarget.get(t.id), cd = g.cooldowns[t.id];
      const col = active ? '#ef4444' : cd ? '#6b7280' : t.type === 'pawn' ? '#facc15' : '#22c55e';
      upright(x, y, () => { square(ctx, 0, 0, (t.type === 'pawn' ? 6 : 4.5) * k, col); });
    }
    this.markers = this.markers.filter((mk) => mk.until > now);
    for (const mk of this.markers) {
      const [x, y] = P(mk.x, mk.z);
      const col = mk.kind === 'camera' ? '#facc15' : mk.kind === 'spot' ? '#fde68a' : '#ef4444';
      if (!inView(x, y)) {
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
      const def = VEHICLE_BY_ID[v.d]; if (def.team !== team) continue;
      const [x, y] = P(v.x, v.z); if (inView(x, y)) square(ctx, x, y, 3 * k, team === 'police' ? '#93c5fd' : '#fca5a5');
    }
    for (const p of g.players.values()) {
      if (p.id === g.myId) continue;
      const mine = p.team === team;
      const visible = mine || (team === 'police' && p.sp) || (dist2(p.x, p.z, me.x, me.z) < 60 * 60);
      if (!visible || p.st === 'jailed' && !mine) continue;
      const [x, y] = P(p.x, p.z); if (!inView(x, y)) continue;
      dot(ctx, x, y, (p.sp && !mine ? 6 : 4.5) * k, p.team === 'police' ? '#3b82f6' : '#ef4444', p.sp && !mine ? '#fde68a' : '#fff');
    }
    // napisy zawsze prosto (mapa się obraca)
    const label = (text, x, z, col) => {
      const [lx, ly] = P(x, z); if (!full && Math.hypot(lx, ly) > R + 40 * k) return;
      upright(lx, ly, () => { ctx.font = `800 ${(full ? 13 : 10) * k}px system-ui`; ctx.textAlign = 'center'; ctx.lineWidth = 3 * k; ctx.strokeStyle = 'rgba(0,0,0,.75)'; ctx.fillStyle = col; ctx.strokeText(text, 0, 0); ctx.fillText(text, 0, 0); });
    };
    for (const t of m.towns) label(t.name, t.x, full ? t.minZ - 18 : t.z, '#fff');
    label('POLICJA', m.bases.police.x, m.bases.police.z + (full ? m.bases.police.halfD + 40 : 0), '#93c5fd');
    label('ZŁODZIEJE', m.bases.thieves.x, m.bases.thieves.z - (full ? m.bases.thieves.halfD + 20 : 0), '#fca5a5');
    // ja
    const [mx, my] = P(me.x, me.z);
    ctx.save(); ctx.translate(mx, my); ctx.rotate(-g.camYaw + Math.PI);
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5 * k;
    ctx.beginPath(); ctx.moveTo(0, -9 * k); ctx.lineTo(6 * k, 7 * k); ctx.lineTo(0, 3.5 * k); ctx.lineTo(-6 * k, 7 * k); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    ctx.restore();
    if (!full) {
      // pierścień kompasu
      ctx.save(); ctx.translate(R, R);
      const ring = ctx.createRadialGradient(0, 0, R - 26 * k, 0, 0, R);
      ring.addColorStop(0, 'rgba(10,14,22,0)'); ring.addColorStop(0.55, 'rgba(10,14,22,.55)'); ring.addColorStop(1, 'rgba(10,14,22,.85)');
      ctx.fillStyle = ring; ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill();
      ctx.font = `800 ${13 * k}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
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
    ctx.strokeStyle = grd; ctx.beginPath(); ctx.arc(c, c, r, a0, ang(Math.abs(kmh))); ctx.stroke();
    ctx.fillStyle = '#cbd5e1'; ctx.font = '600 17px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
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
    ctx.fillStyle = '#f8fafc'; ctx.font = '900 46px system-ui'; ctx.fillText(Math.round(Math.abs(kmh)), c, c + 62);
    ctx.fillStyle = '#94a3b8'; ctx.font = '700 16px system-ui'; ctx.fillText(kind === 'heli' ? `km/h · ${Math.round(alt)} m` : 'km/h', c, c + 98);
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
      `<div class="${p.st === 'jailed' ? 'jail' : p.st === 'downed' ? 'down' : p.stn ? 'stun' : ''}">${esc(g.names.get(p.id) || '?')}${p.id === g.myId ? ' (ty)' : ''}${p.st === 'jailed' ? ' – ARESZT' : p.st === 'downed' ? ' – powalony' : p.stn ? ' – taser' : ''}</div>`).join('');
    // HP
    $('hpFill').style.width = Math.max(0, mm.hp) + '%';
    $('hpText').textContent = `${Math.round(mm.hp)}`;
    if (mm.hp < this.lastHp - 0.5) { const v = $('vignette'); v.classList.add('on'); clearTimeout(this._vg); this._vg = setTimeout(() => v.classList.remove('on'), 60); }
    this.lastHp = mm.hp;
    const stun = mm.stun > 0 && mm.st === 'alive';
    $('stunFx').classList.toggle('hidden', !stun); $('stunChip').classList.toggle('hidden', !stun);
    if (stun) $('stunLeft').textContent = mm.stun.toFixed(1) + ' s';
    // strefa (nazwa miejsca pod minimapą)
    const town = townAt(g.map, me.x, me.z);
    const inB = ['police', 'thieves'].find((k) => { const b = g.map.bases[k]; return Math.abs(me.x - b.x) < b.halfW && Math.abs(me.z - b.z) < b.halfD; });
    $('zoneName').textContent = town ? town.name : inB ? (inB === 'police' ? 'Siedziba policji' : 'Kryjówka złodziei') : `Teren otwarty · ${Math.round(heightAt(g.map, me.x, me.z))} m n.p.m.`;
    // pojazd
    const v = g.myVehicle;
    $('vehBox').classList.toggle('hidden', !v);
    if (v) {
      const def = VEHICLE_BY_ID[v.d];
      const spd = g.driving ? g.local.speed : v.s;
      const vy = g.driving ? g.local.y : v.y, vx = g.driving ? g.local.x : v.x, vz = g.driving ? g.local.z : v.z;
      const alt = vy - heightAt(g.map, vx, vz);
      this.drawSpeedo((spd || 0) / KMH, def.maxSpeed, def.kind, alt);
      $('vehName').textContent = def.name;
      $('vehAlt').textContent = def.kind === 'heli' ? `wysokość ${Math.round(alt)} m` : (g.driving && g.local.drift > 0.3 ? 'POŚLIZG!' : '');
      $('vhpFill').style.width = Math.max(0, (v.hp / def.hp) * 100) + '%';
    }
    // broń
    const w = WEAPON_BY_ID[mm.cur];
    $('weaponName').textContent = w.name;
    if (this.iconFor !== w.id) { this.iconFor = w.id; try { $('weaponIcon').src = weaponIcon(w); } catch { /* brak WebGL */ } }
    const a = mm.w[mm.cur] || [0, 0];
    $('ammo').innerHTML = w.melee ? '∞' : `${a[0]}<small> / ${a[1] < 0 || w.infiniteReserve ? '∞' : a[1]}</small>`;
    $('ammo').classList.toggle('low', !w.melee && a[0] <= Math.max(1, Math.floor(w.mag / 4)));
    const rl = g.reloadingUntil - performance.now() / 1000;
    $('reloadFill').style.width = rl > 0 ? `${100 - (rl / w.reload) * 100}%` : '0';
    const slotsSig = weaponsForTeam(g.team).map((x) => (mm.w[x.id] ? 1 : 0) + (x.id === mm.cur ? 'c' : '')).join();
    if (slotsSig !== this.slotsSig) {
      this.slotsSig = slotsSig;
      $('slots').innerHTML = weaponsForTeam(g.team).map((x) => `<span class="${mm.w[x.id] ? 'own' : ''} ${x.id === mm.cur ? 'cur' : ''}" title="${esc(x.name)}">${x.slot}${mm.w[x.id] ? `<em>${esc(x.short || x.name.split(' ')[0])}</em>` : ''}</span>`).join('');
    }
    // celownik rozszerza się w ruchu i po strzale
    const spread = 6 + Math.min(14, (g.me.speed || 0) * 1.2) + Math.max(0, 0.25 - (performance.now() / 1000 - g.lastShotT)) * 40;
    $('crosshair').style.setProperty('--gap', spread.toFixed(1) + 'px');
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
    if (hint.dataset.t !== g.hintText) { hint.dataset.t = g.hintText || ''; hint.innerHTML = esc(g.hintText || '').replace(/\[([^\]]+)\]/g, '<kbd>$1</kbd>'); }
    // mapy
    this.drawMap(this.mini, 440, false);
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
