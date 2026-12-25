// v20: klient napadu na jubilera w Wieży Wschodniej (Jasło): wnętrza pięter (hol, dwa salony z gablotami,
// dwa piętra z laserami), szyld nad wejściem, kiosk windy na dachu, lasery zsynchronizowane z zegarem serwera,
// podpowiedzi [E], panel napadu, ikona na mapie i efekty (rozbita gablota, trafienie laserem, śmierć po skoku).
import * as THREE from 'three';
import { buildFoldedGlider } from './gliders.js';
import { dist, sameFloor } from '/shared/geom.js';
import { deckAt } from '/shared/map.js';
import * as JW from '/shared/jeweler.js';
import { textSprite, placeSign } from './signs.js';
import { box, bake } from './models.js';
import * as sfx from './audio.js';
import { jewelerRoom, caseBase, caseGlass, caseShards, caseLoot } from './interiorsHeist.js';
import { canvasTexture } from './interiorTextures.js';
import { pin, JEWELER_PIN } from './mapIcons.js';

const fmtM = (v) => '$' + Math.round(v).toLocaleString('pl-PL');
const EMO = { diamonds: '{diamenty}', gold: '{zloto}', watches: '{zegarki}', rings: '{pierscionki}', pearls: '{perly}', necklaces: '{naszyjniki}' }; // ikony (uiIcons.js)
const FLOOR_NAME = ['parter – hol', '1. piętro – salon', '2. piętro – salon', '3. piętro – lasery', '4. piętro – lasery'];

function canvasTex(w, h, draw, repeat = null) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
const SIGN = { w: 15, h: 2.6 }; // szyld nad wejściem do wieży (m)
const signTex = () => canvasTexture('jubiler-szyld', 1280, 222, (x, w, h) => {
  const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#1d2430'); g.addColorStop(1, '#0c1017'); x.fillStyle = g; x.fillRect(0, 0, w, h);
  x.strokeStyle = '#d9b455'; x.lineWidth = 8; x.strokeRect(10, 10, w - 20, h - 20); x.lineWidth = 2; x.strokeRect(24, 24, w - 48, h - 48);
  const t = x.createLinearGradient(0, 40, 0, 140); t.addColorStop(0, '#fff3c4'); t.addColorStop(1, '#d9a93a');
  const fit = (s, px, y) => { do x.font = `700 ${px}px Rajdhani, system-ui, sans-serif`; while (x.measureText(s).width > w - 110 && --px > 12); x.fillText(s, w / 2, y); }; // zawsze mieści się w ramce
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = t; fit('JUBILER „DIAMENT”', 112, h / 2 - 20); x.fillStyle = '#e5e7eb'; fit('ZŁOTO  ·  ZEGARKI  ·  BRYLANTY  ·  1.–4. PIĘTRO', 36, h - 52);
});
// v20b: kurtyna = siatka poziomych wiązek (do ~2,4 m), a nie pełna ściana – od razu widać, że to laser
const CURTAIN_H = 2.4;
const curtainTex = () => canvasTex(32, 256, (x, w, h) => {
  x.clearRect(0, 0, w, h);
  x.fillStyle = 'rgba(255,40,40,0.10)'; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 9; i++) {
    const yy = Math.round(h - 8 - i * (h - 16) / 8);
    const g = x.createLinearGradient(0, yy - 6, 0, yy + 6);
    g.addColorStop(0, 'rgba(255,40,40,0)'); g.addColorStop(0.5, 'rgba(255,90,90,1)'); g.addColorStop(1, 'rgba(255,40,40,0)');
    x.fillStyle = g; x.fillRect(0, yy - 6, w, 12);
  }
}, [1, 1]);

export class JewelerClient {
  constructor(g) {
    this.g = g; const J = this.J = g.map.jeweler; if (!J) return;
    this.root = new THREE.Group(); g.scene.add(this.root);
    this.floors = [];
    this.crates = [];
    this.lasers = [];
    this.rooms = [];
    this.curtain = curtainTex();
    this.laserMat = new THREE.MeshBasicMaterial({ color: 0xff2a2a, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
    this.glowMat = new THREE.MeshBasicMaterial({ color: 0xff0000, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false });
    this.geoCoreH = new THREE.CylinderGeometry(0.03, 0.03, 1, 5).rotateZ(Math.PI / 2);
    this.geoGlowH = new THREE.CylinderGeometry(0.11, 0.11, 1, 6).rotateZ(Math.PI / 2);
    this.curtainMat = new THREE.MeshBasicMaterial({ map: this.curtain, color: 0xffffff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    this.buildExterior();
    for (let k = 0; k < JW.FLOORS; k++) this.buildFloor(k);
    this.lastHits = null;
  }

  get st() { return this.g.snap?.jw; } // { c: '0123…', al, rs }
  hits(i) { const c = this.st?.c; return c ? +c[i] || 0 : 0; }
  get need() { return this.g.setup?.jewelerCrateHits ?? 3; }
  myFloor() { const m = this.g.me; return this.J ? JW.floorAt(this.J, m.x, m.z, m.y) : -1; }
  inside() { return this.myFloor() >= 0; }

  // ---------------------------------------------------------------- budowa
  buildExterior() {
    const J = this.J, g = new THREE.Group();
    // szyld nad drzwiami (południowa ściana)
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(SIGN.w, SIGN.h), new THREE.MeshBasicMaterial({ map: signTex() }));
    sign.position.set(J.x, J.y0 + JW.FH - 0.7, J.z + J.half + 0.4); g.add(sign);
    const tag = placeSign('Jubiler „Diament”', { icon: 'jubiler', sub: 'DUŻY NAPAD · 1.–4. PIĘTRO', accent: '#ffd34d', scale: 3.4 });
    tag.position.set(J.x, J.y0 + JW.FH + 2.8, J.z + J.half + 2); g.add(tag); this.tag = tag;
    // kiosk windy na dachu
    const L = J.lift, k = new THREE.Group();
    const kx0 = L.x - 3.15, kx1 = L.x + 0.4, kz0 = L.z + 1.2, kz1 = L.z + 3.15;
    k.add(box(kx1 - kx0, 3, kz1 - kz0, 0x64748b, (kx0 + kx1) / 2, J.roofY + 1.5, (kz0 + kz1) / 2));
    k.add(box(kx1 - kx0 + 0.3, 0.25, kz1 - kz0 + 0.3, 0x334155, (kx0 + kx1) / 2, J.roofY + 3.1, (kz0 + kz1) / 2));
    k.add(box(1.6, 2.3, 0.08, 0xcbd5e1, L.x - 0.6, J.roofY + 1.15, kz0 - 0.03)); // drzwi windy
    k.add(box(0.06, 2.3, 0.1, 0x1f2937, L.x - 0.6, J.roofY + 1.15, kz0 - 0.06));
    // stojak z lotniami
    for (let i = 0; i < 3; i++) {
      const w = buildFoldedGlider(i); w.rotation.y = Math.PI / 2; w.position.set(kx0 - 1.2, J.roofY + 0.6 + i * 0.45, (kz0 + kz1) / 2); k.add(w);
    }
    g.add(bake(k));
    const lt = textSprite('{winda} WINDA · {lotnia} LOTNIE', { size: 36, color: '#fde68a', bg: 'rgba(17,24,39,0.85)', scale: 0.7, world: true });
    lt.position.set((kx0 + kx1) / 2, J.roofY + 4.4, (kz0 + kz1) / 2); g.add(lt);
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.6, 1.95, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.7 }));
    ring.position.set(L.x, J.roofY + 0.05, L.z); g.add(ring);
    this.root.add(g);
  }

  buildFloor(k) {
    const J = this.J, y = J.levels[k], grp = new THREE.Group();
    const lasersFloor = JW.LASER_FLOORS.includes(k);
    // schody (w górę i w dół) – stopnie w rogu + napis
    const stairs = (s, up) => {
      const dx = Math.sign(s.x - J.x), dz = Math.sign(s.z - J.z);
      const lbl = textSprite(up ? `▲ Schody: ${k + 1 === 3 || k + 1 === 4 ? `${k + 1}. piętro – lasery` : `${k + 1}. piętro`}` : `▼ Schody: ${k - 1 === 0 ? 'parter' : `${k - 1}. piętro`}`, { size: 34, color: up ? '#bbf7d0' : '#e5e7eb', bg: 'rgba(17,24,39,0.8)', scale: 0.3, world: true });
      lbl.position.set(s.x + dx * 1.6, y + 3.6, s.z + dz * 1.6); grp.add(lbl);
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.6, 1.9, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: up ? 0x22c55e : 0x94a3b8, transparent: true, opacity: 0.6 }));
      ring.position.set(s.x, y + (k ? 0.07 : 0.24), s.z); grp.add(ring);
    };
    if (k < JW.FLOORS - 1) stairs(J.stairs[k], true);
    if (k > 0) stairs(J.stairs[k - 1], false);
    if (k === 0) { // hol
      this.hallLabels = grp.children.filter((o) => o.isSprite); // v45: tylko dla gracza w środku – obrócone do kamery przebijały ścianę na ulicę
    }
    if (JW.CRATE_FLOORS.includes(k)) { // salon z gablotami do rozbicia
      for (const c of J.crates) if (c.f === k) this.buildCrate(grp, c);
    }
    if (k === 4) { // winda na dach
      const L = J.lift, dx = Math.sign(L.x - J.x), dz = Math.sign(L.z - J.z);
      const lbl = textSprite('{winda} WINDA NA DACH · {lotnia} lotnia', { size: 34, color: '#fde68a', bg: 'rgba(17,24,39,0.85)', scale: 0.32, world: true });
      lbl.position.set(L.x + dx * 1.4, y + 3.9, L.z + dz * 2.6); grp.add(lbl);
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.6, 1.9, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.7 }));
      ring.position.set(L.x, y + 0.06, L.z); grp.add(ring);
    }
    if (lasersFloor) {
      const title = textSprite(`{ostrzezenie} ${k}. PIĘTRO – SYSTEM LASEROWY`, { size: 34, color: '#fecaca', bg: 'rgba(127,29,29,0.85)', scale: 0.32, world: true });
      const st = JW.arrivalPoint(J, J.start[k]); title.position.set(st.x + (J.x - st.x) * 0.25, y + 4.4, st.z + (J.z - st.z) * 0.25); grp.add(title);
      for (const l of J.lasers) if (l.f === k) this.buildLaser(grp, l, y);
    }
    grp.visible = k === 0;
    this.root.add(grp);
    this.floors[k] = grp;
  }

  // v42: gablota = podstawa + towar + jedna z wersji szyby (cała, 2× pęknięta, rozbita). Geometria wspólna dla wszystkich.
  buildCrate(grp, c) {
    const G = this.caseParts ||= { base: caseBase(), glass: [caseGlass(0), caseGlass(1), caseGlass(2)], shards: caseShards(), loot: {} };
    const o = new THREE.Group(); o.position.set(c.x, c.y + 0.03, c.z); // 0.03 – tyle nad stropem leży posadzka (jewelerRoom)
    const add = (m) => { const q = m.clone(); o.add(q); return q; };
    add(G.base);
    const glass = G.glass.map(add), shards = add(G.shards), loot = add(G.loot[c.kind] ||= caseLoot(c.kind));
    const tag = textSprite(`${EMO[c.kind] || '{diamenty}'} ${c.name}`, { size: 30, color: '#fde68a', bg: 'rgba(17,24,39,0.75)', scale: 0.17 });
    tag.position.y = 1.6; o.add(tag);
    grp.add(o);
    this.crates[c.i] = { c, o, glass, shards, loot, tag, h: -1 };
  }

  // v23: tor z nieruchomymi laserami – wiązki poziome i ściany laserów na pół korytarza
  beamH() { // pozioma wiązka o długości 1 (skalowana), wzdłuż osi x grupy
    const m = new THREE.Group();
    m.add(new THREE.Mesh(this.geoCoreH, this.laserMat), new THREE.Mesh(this.geoGlowH, this.glowMat));
    return m;
  }
  buildLaser(grp, l, y) {
    const J = this.J, [ya, yb] = JW.LASER_Y[l.t], s0 = l.span[0], s1 = l.span[1];
    const P = (along, across) => (l.ax === 'u' ? [J.x + along, J.z + across] : [J.x + across, J.z + along]);
    const rotY = l.ax === 'u' ? -Math.PI / 2 : 0; // wiązka w poprzek pasa
    const floorMark = (a0, a1, col, op) => { // czerwony pas na podłodze pod wiązką
      const [x0, z0] = P(a0, s0), [x1, z1] = P(a1, s1);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(Math.abs(x1 - x0) || 0.12, Math.abs(z1 - z0) || 0.12).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: op, depthWrite: false }));
      m.position.set((x0 + x1) / 2, y + 0.035, (z0 + z1) / 2); grp.add(m);
    };
    const objs = [];
    // v23: wszystkie lasery stoją w miejscu
    if (l.t === 'low' || l.t === 'high') {
      const m = this.beamH(); m.scale.x = s1 - s0; m.rotation.y = rotY; m.position.y = y + (ya + yb) / 2;
      for (const k of [-0.5, 0.5]) m.add(box(0.05, 0.3, 0.3, 0x111111, k, 0, 0)); // emitery przy ścianach
      const [px, pz] = P(l.at, (s0 + s1) / 2); m.position.x = px; m.position.z = pz;
      grp.add(m); objs.push(m);
      floorMark(l.at - 0.08, l.at + 0.08, 0xef4444, 0.5);
    } else if (l.t === 'wall') {
      const sg = JW.laserSegs(J, l)[0], len = Math.hypot(sg.bx - sg.ax, sg.bz - sg.az);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, CURTAIN_H), this.curtainMat);
      m.scale.x = len; m.rotation.y = rotY; m.position.set((sg.ax + sg.bx) / 2, y + CURTAIN_H / 2, (sg.az + sg.bz) / 2);
      grp.add(m); objs.push(m);
      // listwa z emiterami pod sufitem i czerwony pas na podłodze – tylko nad zasłoniętą połową
      const a0 = l.ax === 'u' ? sg.az - J.z : sg.ax - J.x, a1 = l.ax === 'u' ? sg.bz - J.z : sg.bx - J.x;
      const [x0, z0] = P(l.at - 0.1, a0), [x1, z1] = P(l.at + 0.1, a1);
      grp.add(box(Math.abs(x1 - x0) || 0.2, 0.12, Math.abs(z1 - z0) || 0.2, 0x111111, (x0 + x1) / 2, y + CURTAIN_H + 0.06, (z0 + z1) / 2));
      const fm = new THREE.Mesh(new THREE.PlaneGeometry(Math.abs(x1 - x0) || 0.2, Math.abs(z1 - z0) || 0.2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.55, depthWrite: false }));
      fm.position.set((x0 + x1) / 2, y + 0.035, (z0 + z1) / 2); grp.add(fm);
    }
    this.lasers.push({ l, objs, y });
  }

  // ---------------------------------------------------------------- co klatkę
  update(dt, now) {
    if (!this.J) return;
    const g = this.g, eye = g.cctv.eye, f = JW.floorAt(this.J, eye.x, eye.z, eye.y); // v45: piętro, na które patrzę (także przez kamerę miejską)
    const tg = this.tag, dx = eye.x - tg.position.x, wall = this.J.z + this.J.half, dz = eye.z - wall; // v72: tablica obraca się do kamery – im bardziej z boku, tym dalej od ściany, żeby jej nie ucinała
    tg.position.z = wall + 0.8 + tg.scale.x / 2 * Math.abs(dx) / Math.max(1, Math.hypot(dx, dz));
    for (let k = 1; k < JW.FLOORS; k++) this.floors[k].visible = f === k;
    // v35: wystrój piętra powstaje, gdy ktoś podejdzie do wieży (po jednym na raz, żeby gra nie przycinała)
    const J = this.J, near = Math.max(Math.abs(eye.x - J.x), Math.abs(eye.z - J.z)) < J.half + 45, cam = g.camera.position, low = cam.y < J.y0 + 60;
    if (near && low && now > (this.nextRoom || 0)) for (let i = 0; i < JW.FLOORS; i++) { const k = f >= 0 ? (f + i) % JW.FLOORS : i; if (!this.rooms[k]) { this.rooms[k] = jewelerRoom(J, k, g.map.buildings.find((b) => b.kind === 'tower' && b.enter)); this.floors[k].add(this.rooms[k]); this.nextRoom = now + (k === f ? 0 : 0.7); break; } }
    this.floors[0].visible = f === 0 || (f < 0 && near && low); for (const o of this.hallLabels) o.visible = f === 0;
    // gabloty
    for (const C of this.crates) {
      if (!C) continue;
      const h = this.hits(C.c.i);
      if (h === C.h) continue;
      C.h = h;
      const need = this.need, broken = h >= need, stage = Math.min(2, Math.ceil(h * 2 / Math.max(1, need - 1)));
      C.glass.forEach((m, i) => { m.visible = !broken && i === stage; });
      C.shards.visible = broken;
      C.loot.visible = C.tag.visible = h <= need; // need + 1 = zebrana
    }
    // lasery (v23: nieruchome – co klatkę pulsuje tylko poświata)
    if (f === 3 || f === 4) {
      const pulse = 0.8 + 0.2 * Math.sin(now * 9);
      this.glowMat.opacity = 0.22 + 0.1 * pulse;
    }
  }

  onFx(m) {
    const g = this.g;
    if (m.k === 'crate') {
      const d = dist(g.me.x, g.me.z, m.x, m.z), near = d < 60 && Math.abs(g.me.y - m.y) < 6, full = m.h >= this.need;
      if (near) {
        g.effects.glass(m.x, m.y - 0.1, m.z, full ? 60 : 8, full ? JW.CASE_L : 0.5, full ? JW.CASE_D : 0.4, m.y - JW.CRATE_H);
        sfx.playGlass(Math.max(0, 1 - d / 60), full);
      }
      return true;
    }
    if (m.k === 'jwTake') {
      if (dist(g.me.x, g.me.z, m.x, m.z) < 25 && Math.abs(g.me.y - m.y) < 6) sfx.playCash();
      return true;
    }
    if (m.k === 'laser') {
      if (dist(g.me.x, g.me.z, m.x, m.z) < 40) { g.effects.sparks(m.x, m.y, m.z, 18, 5); sfx.playFlash(); }
      return true;
    }
    if (m.k === 'accident') {
      const d = dist(g.me.x, g.me.z, m.x, m.z);
      if (d < 150) {
        if (m.why === 'sea') g.effects.dust(m.x, 0.2, m.z, { n: 6, size: 2.2, col: 0xdbeafe, a: 0.6, spread: 1.6 });
        else { g.effects.dust(m.x, m.y + 0.2, m.z, { n: 6, size: 2, col: 0x9c8a6a, a: 0.5, spread: 1.2 }); sfx.playThud(Math.max(0, 1 - d / 150)); }
      }
      if (m.pid === g.myId) g.shake = Math.max(g.shake, 0.8);
      return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- [E] i podpowiedzi
  context() {
    const g = this.g, J = this.J; if (!J) return null;
    const me = g.me, S = g.snap?.me, thief = g.team === 'thieves';
    if (JW.nearRoofLift(J, me.x, me.z, me.y)) return { text: '[E] Winda w dół – 4. piętro (lasery)', action: () => g.net.send({ t: 'jw' }) };
    const f = this.myFloor();
    if (f < 0) {
      if (Math.abs(me.y - J.y0) < 3 && dist(me.x, me.z, J.door.x, J.door.z) < 5) return { text: `{diamenty} Jubiler „Diament” – wejście. Gabloty na 1. i 2. piętrze, lasery na 3. i 4., ucieczka lotnią z dachu.` };
      return null;
    }
    const sp = JW.spotNear(J, f, me.x, me.z);
    if (sp) {
      if (sp.kind === 'liftUp') return { text: thief ? '[E] Winda na dach – czeka tam jednorazowa lotnia {lotnia}' : '[E] Winda na dach', action: () => g.net.send({ t: 'jw' }) };
      const where = sp.to === 0 ? 'parter' : `${sp.to}. piętro${sp.to >= 3 ? ' (lasery)' : ''}`;
      return { text: `[E] Schody ${sp.kind === 'up' ? 'w górę' : 'w dół'} – ${where}`, action: () => g.net.send({ t: 'jw' }) };
    }
    if (JW.CRATE_FLOORS.includes(f)) {
      const best = JW.crateNear(J, f, me.x, me.z);
      if (best) {
        const h = this.hits(best.i), need = this.need, emo = EMO[best.kind] || '{diamenty}';
        if (h > need) return { text: `${emo} Gablota (${best.name}) – pusta` };
        if (h === need) return thief ? { text: `[E] ${emo} Zbierz: ${best.name} ×${JW.KIND_BY_ID[best.kind].qty}`, action: () => g.net.send({ t: 'jw', a: 'take' }) } : { text: `${emo} Rozbita gablota: ${best.name}` };
        if (!thief) return { text: `${emo} Gablota jubilera: ${best.name}${h ? ` · ktoś ją rozbija (${h}/${need})` : ''}` };
        if (S?.cur !== 'crowbar') { const sl = (S?.inv || []).findIndex((e) => e && e[0] === 'crowbar'); return { text: `${emo} Gablota: ${best.name} · weź łom${sl >= 0 && sl < 5 ? ` [${sl + 1}]` : ''} i uderzaj [LPM]` }; }
        return { text: `${emo} Gablota: ${best.name} (${h}/${need}) · uderzaj łomem [LPM]` };
      }
    }
    if (JW.LASER_FLOORS.includes(f)) return { text: 'Lasery: przy ziemi – przeskocz [Spacja] · wysokie – kucnij [C] · ściany – obejdź wolną stroną' };
    return null;
  }

  // v42: wartość biżuterii w ekwipunku i sprzedaż w lombardzie
  lootValue() { const cv = this.g.setup?.jewelerCrateValue ?? 1000; return (this.g.snap?.me?.inv || []).reduce((v, e) => v + (e ? e[1] * JW.jewelPrice(e[0], cv) : 0), 0); }
  pawnContext() {
    const g = this.g, v = g.team === 'thieves' ? this.lootValue() : 0; if (!v) return null;
    const t = g.map.targets.find((q) => q.type === 'pawn' && dist(g.me.x, g.me.z, q.x, q.z) <= g.setup.heistRadius && sameFloor(g.me, q));
    if (!t || g.heistByTarget.get(t.id)) return null;
    return { text: `[E] ${t.name} – sprzedaj biżuterię za ${fmtM(v)}`, action: () => g.net.send({ t: 'pawn' }) };
  }

  // podpowiedź na dachu wieżowca (niski priorytet – po wszystkich innych [E])
  roofHint() {
    const g = this.g, me = g.me, dk = deckAt(g.map, me.x, me.z);
    if (!dk || dk.kind !== 'roof' || me.y < dk.y - 1 || g.me.glide) return null;
    if (g.canGlide()) return { text: `{lotnia} Zejdź z krawędzi dachu – ${g.hasParaglider() ? 'paralotnia' : 'lotnia'} rozłoży się sama` };
    return { text: `{ostrzezenie} Nie masz lotni – skok z dachu to śmierć!${this.J && dk.tower === this.J.tower ? ' Zjedź windą [E] przy kiosku.' : ''}` };
  }

  // panel napadu: w środku wieżowca albo (policja) podczas alarmu
  panel() {
    const g = this.g, J = this.J, st = this.st; if (!J || !st) return null;
    const f = this.myFloor(), pol = g.team === 'police';
    if (f < 0 && !(st.al && (pol || g.team === 'thieves'))) return null;
    if (f < 0 && !st.al) return null;
    const broken = [...(st.c || '')].filter((ch) => +ch >= this.need).length;
    const rs = st.rs ? ` · nowy towar za ${Math.floor(st.rs / 60)}:${String(st.rs % 60).padStart(2, '0')}` : '';
    const where = f >= 0 ? `Jesteś: <b>${FLOOR_NAME[f]}</b>. ` : '';
    if (pol) return { title: st.al ? '{alarm} NAPAD NA JUBILERA' : '{diamenty} JUBILER „DIAMENT”', pct: broken / 24, html: `${where}Rozbite gabloty: ${broken}/24${rs}. ${st.al ? 'Złodzieje uciekają przez lasery na dach – po lotnie. Łap ich na piętrach albo pod wieżą!' : ''}` };
    return { title: '{diamenty} NAPAD NA JUBILERA', pct: broken / 24, html: `${where}Gabloty: ${broken}/24 rozbite (łom ×${this.need}, potem [E])${rs}. Łup przy tobie: <b>${fmtM(this.lootValue())}</b> – sprzedasz go w lombardzie.<br>${st.al ? '<b style="color:#fca5a5">Policja wie o napadzie!</b> ' : 'Pierwsza rozbita gablota = alarm dla policji. '}Ucieczka: lasery na 3. i 4. piętrze → winda → lotnia z dachu.` };
  }

  drawMap(ctx, P, inView, upright, k, full, now, PIN = 15 * k) {
    const J = this.J; if (!J) return;
    const [x, y] = P(J.x, J.z); if (!inView(x, y)) return;
    const al = !!this.st?.al;
    upright(x, y, () => {
      if (al) { ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 2.5 * k; ctx.beginPath(); ctx.arc(0, 0, (9 + 3 * Math.sin(now * 5)) * k, 0, 7); ctx.stroke(); }
      pin(ctx, 'jubiler', PIN * JEWELER_PIN); // v21: ikona z obrazka (napis JUBILER już na niej)
    });
  }
}
