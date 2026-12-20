// v20: klient napadu na jubilera w Wieży Wschodniej (Jasło): wnętrza pięter (hol, dwa salony ze skrzynkami,
// dwa piętra z laserami), szyld nad wejściem, kiosk windy na dachu, lasery zsynchronizowane z zegarem serwera,
// podpowiedzi [E], panel napadu, ikona na mapie i efekty (rozbita skrzynka, trafienie laserem, śmierć po skoku).
import * as THREE from 'three';
import { dist } from '/shared/geom.js';
import { deckAt } from '/shared/map.js';
import * as JW from '/shared/jeweler.js';
import { textSprite } from './world.js';
import { box, bake } from './models.js';
import * as sfx from './audio.js';
import { pin } from './mapIcons.js';

const fmtM = (v) => '$' + Math.round(v).toLocaleString('pl-PL');
const EMO = { diamonds: '💎', gold: '🥇', watches: '⌚', rings: '💍', pearls: '⚪', necklaces: '📿' };
const FLOOR_NAME = ['parter – hol', '1. piętro – salon', '2. piętro – salon', '3. piętro – lasery', '4. piętro – lasery'];

function canvasTex(w, h, draw, repeat = null) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
const signTex = () => canvasTex(1024, 220, (x, w, h) => {
  const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#111827'); g.addColorStop(1, '#1f2937');
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  x.strokeStyle = '#facc15'; x.lineWidth = 10; x.strokeRect(10, 10, w - 20, h - 20);
  x.fillStyle = '#fde68a'; x.font = '900 104px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText('💎 JUBILER „DIAMENT”', w / 2, h / 2 - 6);
  x.fillStyle = '#e5e7eb'; x.font = '600 30px system-ui, sans-serif'; x.fillText('ZŁOTO · ZEGARKI · BRYLANTY · 1–4 PIĘTRO', w / 2, h - 34);
});
const windowTex = () => canvasTex(256, 256, (x, w, h) => { // pas okien od środka
  x.fillStyle = '#e7e2d6'; x.fillRect(0, 0, w, h);
  const g = x.createLinearGradient(0, 40, 0, 200); g.addColorStop(0, '#bfe3f5'); g.addColorStop(1, '#7fb9d8');
  x.fillStyle = g; x.fillRect(0, 52, w, 150);
  x.fillStyle = '#9ca3af'; x.fillRect(0, 48, w, 8); x.fillRect(0, 198, w, 8); x.fillRect(0, 52, 8, 150); x.fillRect(w - 8, 52, 8, 150);
  x.fillStyle = 'rgba(255,255,255,.35)'; x.beginPath(); x.moveTo(30, 60); x.lineTo(90, 60); x.lineTo(40, 190); x.lineTo(20, 190); x.fill();
}, [8, 1]);
const carpetTex = (c1, c2) => canvasTex(128, 128, (x, w, h) => {
  x.fillStyle = c1; x.fillRect(0, 0, w, h); x.strokeStyle = c2; x.lineWidth = 6;
  x.strokeRect(8, 8, w - 16, h - 16); x.beginPath(); x.moveTo(w / 2, 20); x.lineTo(w - 20, h / 2); x.lineTo(w / 2, h - 20); x.lineTo(20, h / 2); x.closePath(); x.stroke();
}, [10, 10]);
const gridTex = () => canvasTex(128, 128, (x, w, h) => {
  x.fillStyle = '#4b5563'; x.fillRect(0, 0, w, h);
  x.fillStyle = '#6b7280'; x.fillRect(4, 4, w - 8, h - 8); x.fillStyle = 'rgba(255,255,255,.06)'; x.fillRect(8, 8, w / 2 - 12, h / 2 - 12);
}, [17, 17]);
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
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(12, 2.6), new THREE.MeshBasicMaterial({ map: signTex() }));
    sign.position.set(J.x, J.y0 + JW.FH - 1.4, J.z + J.half + 0.06); g.add(sign);
    const tag = textSprite('💎 Jubiler „Diament” · 1.–4. piętro', { size: 40, color: '#fde68a', bg: 'rgba(17,24,39,0.85)', scale: 1.1 });
    tag.position.set(J.x, J.y0 + JW.FH + 2.2, J.z + J.half + 2); g.add(tag);
    // kiosk windy na dachu
    const L = J.lift, k = new THREE.Group();
    const kx0 = L.x - 3.15, kx1 = L.x + 0.4, kz0 = L.z + 1.2, kz1 = L.z + 3.15;
    k.add(box(kx1 - kx0, 3, kz1 - kz0, 0x64748b, (kx0 + kx1) / 2, J.roofY + 1.5, (kz0 + kz1) / 2));
    k.add(box(kx1 - kx0 + 0.3, 0.25, kz1 - kz0 + 0.3, 0x334155, (kx0 + kx1) / 2, J.roofY + 3.1, (kz0 + kz1) / 2));
    k.add(box(1.6, 2.3, 0.08, 0xcbd5e1, L.x - 0.6, J.roofY + 1.15, kz0 - 0.03)); // drzwi windy
    k.add(box(0.06, 2.3, 0.1, 0x1f2937, L.x - 0.6, J.roofY + 1.15, kz0 - 0.06));
    // stojak z lotniami
    for (let i = 0; i < 3; i++) {
      const w = new THREE.Mesh(new THREE.ConeGeometry(0.9, 3.2, 3).rotateZ(Math.PI / 2).scale(1, 0.12, 1), new THREE.MeshLambertMaterial({ color: i % 2 ? 0xdc2626 : 0xfacc15, flatShading: true }));
      w.position.set(kx0 - 1.2, J.roofY + 0.6 + i * 0.45, (kz0 + kz1) / 2); k.add(w);
    }
    g.add(bake(k));
    const lt = textSprite('🛗 WINDA · 🪂 LOTNIE', { size: 36, color: '#fde68a', bg: 'rgba(17,24,39,0.85)', scale: 0.7 });
    lt.position.set((kx0 + kx1) / 2, J.roofY + 4.4, (kz0 + kz1) / 2); g.add(lt);
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.6, 1.95, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.7 }));
    ring.position.set(L.x, J.roofY + 0.05, L.z); g.add(ring);
    this.root.add(g);
  }

  buildFloor(k) {
    const J = this.J, y = J.levels[k], FH = JW.FH, I = JW.IN, grp = new THREE.Group();
    const lasersFloor = JW.LASER_FLOORS.includes(k);
    // podłoga i sufit (sufit widoczny tylko od spodu – kamera nad nim widzi pomieszczenie)
    if (k > 0) {
      const fl = new THREE.Mesh(new THREE.PlaneGeometry(2 * I, 2 * I).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: lasersFloor ? gridTex() : carpetTex('#5b1218', '#b08d3c') }));
      fl.position.set(J.x, y + 0.02, J.z); fl.receiveShadow = true; grp.add(fl);
      // ściany zewnętrzne od środka z pasem okien
      const wm = new THREE.MeshLambertMaterial({ map: windowTex() });
      for (const [nx, nz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
        const w = new THREE.Mesh(new THREE.PlaneGeometry(2 * I, FH), wm);
        w.position.set(J.x - nx * I, y + FH / 2, J.z - nz * I); w.lookAt(J.x, y + FH / 2, J.z); grp.add(w);
      }
    }
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(2 * I, 2 * I).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: lasersFloor ? 0x3a414d : 0xd9d3c6 })); // bez oświetlenia (od spodu łapałby zielone światło „od ziemi”)
    ceil.position.set(J.x, y + FH - 0.27, J.z); grp.add(ceil);
    const deco = new THREE.Group();
    // ściany toru przeszkód
    for (const w of J.walls) if (w.f === k) deco.add(box(w.maxX - w.minX, FH - 0.3, w.maxZ - w.minZ, 0x3f4654, (w.minX + w.maxX) / 2, y + (FH - 0.3) / 2, (w.minZ + w.maxZ) / 2));
    // schody (w górę i w dół) – stopnie w rogu + napis
    const stairs = (s, up) => {
      const dx = Math.sign(s.x - J.x), dz = Math.sign(s.z - J.z);
      for (let i = 0; i < 5; i++) {
        const h = up ? 0.22 * (i + 1) : 0.22 * (5 - i);
        deco.add(box(2.2, h, 0.55, up ? 0xa8a29e : 0x78716c, s.x + dx * 1.0, y + h / 2, s.z + dz * (0.2 + i * 0.55)));
      }
      const lbl = textSprite(up ? `▲ Schody: ${k + 1 === 3 || k + 1 === 4 ? `${k + 1}. piętro – lasery` : `${k + 1}. piętro`}` : `▼ Schody: ${k - 1 === 0 ? 'parter' : `${k - 1}. piętro`}`, { size: 34, color: up ? '#bbf7d0' : '#e5e7eb', bg: 'rgba(17,24,39,0.8)', scale: 0.3 });
      lbl.position.set(s.x + dx * 1.6, y + 3.6, s.z + dz * 1.6); grp.add(lbl);
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.6, 1.9, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: up ? 0x22c55e : 0x94a3b8, transparent: true, opacity: 0.6 }));
      ring.position.set(s.x, y + 0.06, s.z); grp.add(ring);
    };
    if (k < JW.FLOORS - 1) stairs(J.stairs[k], true);
    if (k > 0) stairs(J.stairs[k - 1], false);
    if (k === 0) { // hol: recepcja, kanapy, rośliny, drzwi wind
      deco.add(box(6, 1.1, 1, 0x1f2937, J.x, y + 0.55, J.z + 4.9)); deco.add(box(6.2, 0.08, 1.2, 0xd4af37, J.x, y + 1.14, J.z + 4.9));
      deco.add(box(9, 3.2, 0.2, 0x111827, J.x, y + 2.4, J.z - I + 0.12)); // ściana z logo
      for (const sx of [-1, 1]) { deco.add(box(3, 0.5, 1, 0x7c2d12, J.x + sx * 9, y + 0.25, J.z + 10)); deco.add(box(0.6, 0.6, 0.6, 0x57534e, J.x + sx * 13, y + 0.3, J.z + 14)); deco.add(box(0.9, 1.4, 0.9, 0x15803d, J.x + sx * 13, y + 1.2, J.z + 14)); }
      for (const sx of [-1, 1]) deco.add(box(2.2, 2.6, 0.1, 0xcbd5e1, J.x + sx * 6.5, y + 1.3, J.z - I + 0.08));
      const logo = new THREE.Mesh(new THREE.PlaneGeometry(8, 1.7), new THREE.MeshBasicMaterial({ map: signTex() }));
      logo.position.set(J.x, y + 2.8, J.z - I + 0.24); grp.add(logo);
      const hint = textSprite('Salon jubilera: 1. i 2. piętro · schody w rogu ▲', { size: 30, color: '#fde68a', bg: 'rgba(17,24,39,0.8)', scale: 0.28 });
      hint.position.set(J.x, y + 4.3, J.z - I + 1); grp.add(hint);
    }
    if (JW.CRATE_FLOORS.includes(k)) { // salon: gabloty pod ścianami, kolumny, skrzynki
      for (const sx of [-1, 1]) for (let i = -2; i <= 2; i++) {
        deco.add(box(0.8, 1.0, 3, 0x1f2937, J.x + sx * (I - 0.5), y + 0.5, J.z + i * 5.5));
        deco.add(box(0.7, 0.5, 2.8, 0x9fd3ea, J.x + sx * (I - 0.5), y + 1.25, J.z + i * 5.5));
      }
      for (const [cx, cz] of [[-6, -3], [6, -3], [-6, 3], [6, 3]]) deco.add(box(0.7, FH - 0.3, 0.7, 0xe7dcc8, J.x + cx, y + (FH - 0.3) / 2, J.z + cz));
      for (const c of J.crates) if (c.f === k) this.buildCrate(grp, c);
    }
    if (k === 4) { // winda na dach
      const L = J.lift, dx = Math.sign(L.x - J.x), dz = Math.sign(L.z - J.z);
      deco.add(box(2.6, 3, 0.3, 0x64748b, L.x + dx * 1.4, y + 1.5, L.z + dz * 3));
      deco.add(box(1.8, 2.5, 0.1, 0xcbd5e1, L.x + dx * 1.4, y + 1.25, L.z + dz * 2.82));
      const lbl = textSprite('🛗 WINDA NA DACH · 🪂 lotnia', { size: 34, color: '#fde68a', bg: 'rgba(17,24,39,0.85)', scale: 0.32 });
      lbl.position.set(L.x + dx * 1.4, y + 3.9, L.z + dz * 2.6); grp.add(lbl);
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.6, 1.9, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.7 }));
      ring.position.set(L.x, y + 0.06, L.z); grp.add(ring);
    }
    if (lasersFloor) {
      const title = textSprite(`⚠ ${k}. PIĘTRO – SYSTEM LASEROWY`, { size: 34, color: '#fecaca', bg: 'rgba(127,29,29,0.85)', scale: 0.32 });
      const st = JW.arrivalPoint(J, J.start[k]); title.position.set(st.x + (J.x - st.x) * 0.25, y + 4.4, st.z + (J.z - st.z) * 0.25); grp.add(title);
      for (const l of J.lasers) if (l.f === k) this.buildLaser(grp, l, y);
    }
    const baked = bake(deco); baked.traverse((o) => { if (o.isMesh) o.receiveShadow = true; });
    grp.add(baked);
    grp.visible = k === 0;
    this.root.add(grp);
    this.floors[k] = grp;
  }

  buildCrate(grp, c) {
    const o = new THREE.Group(); o.position.set(c.x, c.y, c.z);
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.95, 1.3), new THREE.MeshLambertMaterial({ color: 0x1e293b, flatShading: true }));
    body.position.y = 0.6; o.add(body);
    o.add(box(1.42, 0.14, 1.42, 0xb8892d, 0, 0.07, 0));
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) o.add(box(0.1, 0.95, 0.1, 0xd4af37, sx * 0.62, 0.6, sz * 0.62));
    const em = box(0.42, 0.42, 0.04, c.color, 0, 0.62, 0.66); em.rotation.z = Math.PI / 4; o.add(em);
    const lid = new THREE.Group(); lid.position.set(-0.65, 1.08, 0);
    lid.add(box(1.36, 0.14, 1.36, 0x334155, 0.68, 0.07, 0)); lid.add(box(0.5, 0.06, 0.2, 0xd4af37, 0.68, 0.17, 0.5));
    o.add(lid);
    const loot = new THREE.Group(); // błyszczący towar (widoczny przy uchylonym wieku)
    for (let i = 0; i < 6; i++) loot.add(box(0.22, 0.12, 0.22, c.color, -0.35 + (i % 3) * 0.35, 1.02, -0.25 + Math.floor(i / 3) * 0.5, new THREE.MeshLambertMaterial({ color: c.color, emissive: c.color, emissiveIntensity: 0.25 })));
    o.add(loot);
    const tag = textSprite(`${EMO[c.kind] || '💎'} ${c.name}`, { size: 30, color: '#fde68a', bg: 'rgba(17,24,39,0.75)', scale: 0.17 });
    tag.position.y = 1.65; o.add(tag);
    grp.add(o);
    this.crates[c.i] = { c, o, body, lid, loot, tag, h: -1 };
  }

  // v22: nowy tor – wiązki poziome (stałe i jeżdżące wzdłuż pasa), ruchome ściany laserów i pionowe skanery
  beamH() { // pozioma wiązka o długości 1 (skalowana), wzdłuż osi x grupy
    const m = new THREE.Group();
    m.add(new THREE.Mesh(this.geoCoreH, this.laserMat), new THREE.Mesh(this.geoGlowH, this.glowMat));
    return m;
  }
  beamV(h) { // pionowa wiązka od podłogi do wysokości h
    const m = new THREE.Group();
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, h, 5), this.laserMat), glow = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, h, 6), this.glowMat);
    core.position.y = glow.position.y = h / 2; m.add(core, glow);
    m.add(box(0.3, 0.12, 0.3, 0x111111, 0, 0.06, 0), box(0.3, 0.12, 0.3, 0x111111, 0, h, 0));
    return m;
  }
  buildLaser(grp, l, y) {
    const J = this.J, [ya, yb] = JW.LASER_Y[l.t], s0 = l.span[0], s1 = l.span[1];
    const P = (along, across) => (l.ax === 'u' ? [J.x + along, J.z + across] : [J.x + across, J.z + along]);
    const rotY = l.ax === 'u' ? -Math.PI / 2 : 0; // wiązka w poprzek pasa
    const floorMark = (a0, a1, col, op) => { // pas na podłodze: gdzie jeździ laser
      const [x0, z0] = P(a0, s0), [x1, z1] = P(a1, s1);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(Math.abs(x1 - x0) || 0.12, Math.abs(z1 - z0) || 0.12).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: op, depthWrite: false }));
      m.position.set((x0 + x1) / 2, y + 0.035, (z0 + z1) / 2); grp.add(m);
    };
    const objs = [];
    if (l.t === 'low' || l.t === 'high' || l.t === 'floor' || l.t === 'duck') {
      const m = this.beamH(); m.scale.x = s1 - s0; m.rotation.y = rotY; m.position.y = y + (ya + yb) / 2;
      // „sanki” z emiterami przy ścianach (jadą razem z wiązką)
      const e = new THREE.Group();
      for (const k of [-0.5, 0.5]) e.add(box(0.05, 0.3, 0.3, 0x111111, k, 0, 0));
      m.add(e);
      grp.add(m); objs.push(m);
      if (l.t === 'floor' || l.t === 'duck') {
        floorMark(l.a[0], l.a[1], l.t === 'floor' ? 0xef4444 : 0xf59e0b, 0.16);
        // szyny na ścianach bocznych pasa – widać, którędy jeździ wiązka
        for (const c of [s0 + 0.03, s1 - 0.03]) {
          const [x0, z0] = P(l.a[0], c), [x1, z1] = P(l.a[1], c);
          grp.add(box(Math.abs(x1 - x0) || 0.06, 0.06, Math.abs(z1 - z0) || 0.06, 0x7f1d1d, (x0 + x1) / 2, y + (ya + yb) / 2, (z0 + z1) / 2));
        }
      } else {
        const [px, pz] = P(l.at, 0); m.position.x = px; m.position.z = pz;
        if (l.ax === 'u') m.position.z = J.z + (s0 + s1) / 2; else m.position.x = J.x + (s0 + s1) / 2;
        floorMark(l.at - 0.08, l.at + 0.08, 0xef4444, 0.5);
      }
    } else if (l.t === 'gate') {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, CURTAIN_H), this.curtainMat);
      m.rotation.y = rotY; m.position.y = y + CURTAIN_H / 2;
      grp.add(m); objs.push(m);
      floorMark(l.at - 0.1, l.at + 0.1, 0xef4444, 0.55);
      const [x0, z0] = P(l.at, s0), [x1, z1] = P(l.at, s1);
      grp.add(box(Math.abs(x1 - x0) || 0.2, 0.12, Math.abs(z1 - z0) || 0.2, 0x111111, (x0 + x1) / 2, y + JW.FH - 0.35, (z0 + z1) / 2));
    } else if (l.t === 'scan') {
      for (let k = 0; k < l.n; k++) { const m = this.beamV(JW.FH - 0.3); m.position.y = y; grp.add(m); objs.push(m); }
      floorMark(l.at - 0.1, l.at + 0.1, 0xef4444, 0.55);
      const [x0, z0] = P(l.at, s0), [x1, z1] = P(l.at, s1);
      grp.add(box(Math.abs(x1 - x0) || 0.25, 0.1, Math.abs(z1 - z0) || 0.25, 0x111111, (x0 + x1) / 2, y + JW.FH - 0.3, (z0 + z1) / 2));
    }
    this.lasers.push({ l, objs, y });
  }

  // ---------------------------------------------------------------- co klatkę
  update(dt, now) {
    if (!this.J) return;
    const g = this.g, f = this.myFloor();
    for (let k = 1; k < JW.FLOORS; k++) this.floors[k].visible = f === k;
    // skrzynki
    for (const C of this.crates) {
      if (!C) continue;
      const h = this.hits(C.c.i);
      if (h === C.h) continue;
      C.h = h;
      const broken = h >= this.need;
      C.lid.rotation.z = broken ? 0 : -0.12 * h;
      C.lid.visible = !broken;
      C.loot.visible = !broken && h > 0;
      C.body.material.color.setHex(broken ? 0x0b1220 : 0x1e293b);
      C.tag.visible = !broken;
      C.o.rotation.z = broken ? 0.05 : 0;
    }
    // lasery (czas serwera – te same pozycje, które sprawdza serwer)
    if (f === 3 || f === 4) {
      const t = g.clock.now(performance.now()) ?? now; // czas serwera w sekundach (ServerClock.now zwraca już sekundy)
      const pulse = 0.8 + 0.2 * Math.sin(now * 9);
      this.glowMat.opacity = 0.22 + 0.1 * pulse;
      for (const L of this.lasers) {
        if (L.l.f !== f || L.l.t === 'low' || L.l.t === 'high') continue;
        const segs = JW.laserSegs(this.J, L.l, t);
        segs.forEach((s, k) => {
          const m = L.objs[k]; if (!m) return;
          if (L.l.t === 'scan') { m.position.x = s.ax; m.position.z = s.az; return; }
          m.position.x = (s.ax + s.bx) / 2; m.position.z = (s.az + s.bz) / 2;
          if (L.l.t === 'gate') m.scale.x = Math.hypot(s.bx - s.ax, s.bz - s.az);
        });
      }
    }
  }

  onFx(m) {
    const g = this.g;
    if (m.k === 'crate') {
      const d = dist(g.me.x, g.me.z, m.x, m.z), near = d < 60 && Math.abs(g.me.y - m.y) < 6;
      if (near) {
        g.effects.sparks(m.x, m.y, m.z, m.h >= this.need ? 26 : 10, m.h >= this.need ? 7 : 4);
        sfx.playCrash(0.2, Math.max(0, 1 - d / 60));
        if (m.h >= this.need) sfx.playCash();
      }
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
      if (Math.abs(me.y - J.y0) < 3 && dist(me.x, me.z, J.door.x, J.door.z) < 5) return { text: `💎 Jubiler „Diament” – wejście. Skrzynki na 1. i 2. piętrze, lasery na 3. i 4., ucieczka lotnią z dachu.` };
      return null;
    }
    const sp = JW.spotNear(J, f, me.x, me.z);
    if (sp) {
      if (sp.kind === 'liftUp') return { text: thief ? '[E] Winda na dach – czeka tam jednorazowa lotnia 🪂' : '[E] Winda na dach', action: () => g.net.send({ t: 'jw' }) };
      const where = sp.to === 0 ? 'parter' : `${sp.to}. piętro${sp.to >= 3 ? ' (lasery)' : ''}`;
      return { text: `[E] Schody ${sp.kind === 'up' ? 'w górę' : 'w dół'} – ${where}`, action: () => g.net.send({ t: 'jw' }) };
    }
    if (JW.CRATE_FLOORS.includes(f)) {
      let best = null, bd = Infinity;
      for (const c of J.crates) { if (c.f !== f) continue; const d = dist(me.x, me.z, c.x, c.z); if (d < bd) { bd = d; best = c; } }
      if (best && bd < JW.CRATE_REACH + 0.3) {
        const h = this.hits(best.i), need = this.need, emo = EMO[best.kind] || '💎';
        if (h >= need) return { text: `${emo} Skrzynka (${best.name}) – rozbita i pusta` };
        if (!thief) return { text: `${emo} Skrzynka jubilera: ${best.name}${h ? ` · ktoś ją rozbija (${h}/${need})` : ''}` };
        if (S?.cur !== 'crowbar') { const sl = (S?.inv || []).findIndex((e) => e && e[0] === 'crowbar'); return { text: `${emo} Skrzynka: ${best.name} · weź łom${sl >= 0 && sl < 5 ? ` [${sl + 1}]` : ''} i uderzaj [LPM]` }; }
        return { text: `${emo} Skrzynka: ${best.name} (${h}/${need}) · uderzaj łomem [LPM] → ${fmtM(g.setup?.jewelerCrateValue ?? 1000)}` };
      }
    }
    if (JW.LASER_FLOORS.includes(f)) return { text: thief ? 'Lasery: przy ziemi – przeskocz [Spacja] · wysokie – kucnij [C] · ściany i skanery – przebiegnij w dobrym momencie' : 'Lasery nie reagują na policję (kody do systemu)' };
    return null;
  }

  // podpowiedź na dachu wieżowca (niski priorytet – po wszystkich innych [E])
  roofHint() {
    const g = this.g, me = g.me, dk = deckAt(g.map, me.x, me.z);
    if (!dk || dk.kind !== 'roof' || me.y < dk.y - 1 || g.me.glide) return null;
    if (g.canGlide()) return { text: `🪂 Zejdź z krawędzi dachu – ${g.hasParaglider() ? 'paralotnia' : 'lotnia'} rozłoży się sama` };
    return { text: `⚠ Nie masz lotni – skok z dachu to śmierć!${this.J && dk.tower === this.J.tower ? ' Zjedź windą [E] przy kiosku.' : ''}` };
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
    if (pol) return { title: st.al ? '🚨 NAPAD NA JUBILERA' : '💎 JUBILER „DIAMENT”', pct: broken / 24, html: `${where}Rozbite skrzynki: ${broken}/24${rs}. ${st.al ? 'Złodzieje uciekają przez lasery na dach – po lotnie. Łap ich na piętrach albo pod wieżą!' : ''}` };
    return { title: '💎 NAPAD NA JUBILERA', pct: broken / 24, html: `${where}Skrzynki: ${broken}/24 rozbite (${fmtM(g.setup?.jewelerCrateValue ?? 1000)} każda, łom ×${this.need})${rs}.<br>${st.al ? '<b style="color:#fca5a5">Policja wie o napadzie!</b> ' : 'Pierwsza rozbita skrzynka = alarm dla policji. '}Ucieczka: lasery na 3. i 4. piętrze → winda → lotnia z dachu.` };
  }

  drawMap(ctx, P, inView, upright, k, full, now, PIN = 15 * k) {
    const J = this.J; if (!J) return;
    const [x, y] = P(J.x, J.z); if (!inView(x, y)) return;
    const al = !!this.st?.al;
    upright(x, y, () => {
      if (al) { ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 2.5 * k; ctx.beginPath(); ctx.arc(0, 0, (9 + 3 * Math.sin(now * 5)) * k, 0, 7); ctx.stroke(); }
      pin(ctx, 'jubiler', PIN * 1.2); // v21: ikona z obrazka (napis JUBILER już na niej)
    });
  }
}
