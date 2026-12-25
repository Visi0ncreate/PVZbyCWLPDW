// v29: klient misji „Dostawa z Rotexu”: piwnica pod sklepem (regał, skrzynki, schody, szyb windy, lampy),
// drzwi do piwnicy na zapleczu, budka windy towarowej i rampa za sklepem, T. Fnęg, ochroniarz z latarką
// (plama światła liczona promieniami – widać, gdzie patrzy), palety z towarem (bez napisów) i wózek paletowy,
// Simon kicked w Gamracie ze znacznikiem dostawy, okno zlecenia, podpowiedzi [E], panel misji, pasek „widzi cię”, mapa.
import * as THREE from 'three';
import { heightAt, collidersInBox } from '/shared/map.js';
import { dist } from '/shared/geom.js';
import { fmtWait } from '/shared/config.js';
import * as SH from '/shared/rotex.js';
import { cellarRoom } from './interiorsHeist.js';
import { textSprite } from './world.js';
import { buildCharacter, setCharacterWeapon, animateCharacter, blobShadow, box, cyl, mat, bake } from './models.js';
import * as sfx from './audio.js';
import { pin, waypoint, MISSION_PIN } from './mapIcons.js';

const $ = (id) => document.getElementById(id);
const fmtM = (v) => '$' + Math.round(v).toLocaleString('pl-PL');
const RAYS = 28;

// ---------------------------------------------------------------- palety (bez napisów – Patryk: „nie podpisuj ich”)
function buildPallet(look) {
  const g = new THREE.Group();
  // paleta EUR: deski i klocki
  for (const x of [-0.42, 0, 0.42]) g.add(box(0.14, 0.1, 1.2, 0xc8a26b, x, 0.05, 0));
  for (const z of [-0.5, 0, 0.5]) g.add(box(1.0, 0.03, 0.14, 0xb48a54, 0, 0.115, z));
  g.add(box(1.0, 0.025, 1.2, 0xd2ae78, 0, 0.14, 0));
  const Y = 0.155;
  if (look === 'flour') { // białe worki w trzech warstwach
    for (let l = 0; l < 3; l++) for (const [x, z] of [[-0.24, -0.3], [0.24, -0.3], [-0.24, 0.3], [0.24, 0.3]]) {
      const s = box(0.46, 0.22, 0.56, l % 2 ? 0xf5f5f4 : 0xe7e5e4, x + (l % 2 ? 0.01 : 0), Y + 0.11 + l * 0.23, z); s.rotation.y = (l % 2 ? 0.04 : -0.03); g.add(s);
    }
  } else if (look === 'crystal') { // niebieskie kryształki w przezroczystych woreczkach
    for (let l = 0; l < 3; l++) for (let i = 0; i < 6; i++) {
      const x = -0.3 + (i % 2) * 0.6, z = -0.4 + Math.floor(i / 2) * 0.4;
      g.add(box(0.46, 0.18, 0.34, l % 2 ? 0x7dd3fc : 0x93c5fd, x, Y + 0.09 + l * 0.19, z));
    }
    for (let i = 0; i < 9; i++) { const c = new THREE.Mesh(new THREE.OctahedronGeometry(0.06 + (i % 3) * 0.02), mat(0x38bdf8)); c.position.set(-0.35 + (i % 3) * 0.35, Y + 0.62, -0.4 + Math.floor(i / 3) * 0.4); c.rotation.set(i, i * 2, 0); g.add(c); }
  } else if (look === 'tobacco') { // brązowe bele przewiązane sznurkiem
    for (let l = 0; l < 2; l++) for (const z of [-0.3, 0.3]) {
      g.add(box(0.94, 0.34, 0.56, l ? 0x8b5a2b : 0x7c4a1e, 0, Y + 0.17 + l * 0.35, z));
      for (const x of [-0.3, 0.3]) g.add(box(0.03, 0.35, 0.58, 0xd6c29b, x, Y + 0.17 + l * 0.35, z));
    }
  } else { // zielone liście – bele i kępki na wierzchu
    for (let l = 0; l < 2; l++) for (const z of [-0.3, 0.3]) g.add(box(0.94, 0.33, 0.56, l ? 0x4d7c0f : 0x3f6212, 0, Y + 0.165 + l * 0.34, z));
    for (let i = 0; i < 7; i++) { const t = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.24, 5), mat(i % 2 ? 0x65a30d : 0x4d7c0f)); t.position.set(-0.36 + (i % 4) * 0.24, Y + 0.78, -0.32 + Math.floor(i / 4) * 0.5); t.rotation.z = (i % 3 - 1) * 0.5; g.add(t); }
  }
  const out = bake(g);
  // folia stretch
  const wrap = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.66, 1.22), new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.16, depthWrite: false }));
  wrap.position.y = Y + 0.33; out.add(wrap);
  out.traverse((o) => { if (o.isMesh && !o.material.transparent) { o.castShadow = true; o.receiveShadow = true; } });
  return out;
}
function buildJack() { // wózek paletowy: widły pod paletą + dyszel z rączką od strony pchającego
  const g = new THREE.Group();
  for (const x of [-0.26, 0.26]) g.add(box(0.16, 0.06, 1.15, 0xdc2626, x, 0.06, 0.02));
  g.add(box(0.7, 0.18, 0.22, 0xdc2626, 0, 0.12, -0.66));
  const bar = box(0.06, 1.0, 0.06, 0x1f2937, 0, 0.6, -0.86); bar.rotation.x = -0.35; g.add(bar);
  g.add(box(0.38, 0.06, 0.06, 0x111827, 0, 1.06, -1.02));
  g.add(cyl(0.08, 0.08, 0.06, 0x111827, 0, 0.08, -0.7, 10));
  return bake(g);
}

export class RotexClient {
  constructor(g) {
    this.g = g; const R = this.R = g.map.rotex; if (!R) return;
    this.buildCellar();
    this.buildOutside();
    this.buildNpcs();
    // palety
    this.spots = []; this.seed = null; // v37: miejsca palet z ziarna od serwera (snapshot rx.s)
    const looks = {};
    this.pallets = SH.PALLET_LOOKS.map((look) => {
      const root = new THREE.Group(); root.add(looks[look] ? looks[look].clone() : (looks[look] = buildPallet(look)));
      const jack = buildJack(); jack.visible = false; root.add(jack);
      g.scene.add(root);
      return { root, jack };
    });
    // ochroniarz z latarką
    const o = buildCharacter('civ', { seed: 4242, look: { Shirt: 0x1f2937, Pants: 0x111827, Shoes: 0x111111, Hair: 0x1c1917, Accent: 0x1b2430 }, spec: { outfit: 'jacket', hair: 'cap', beard: '', glasses: 0, pack: 0 } });
    setCharacterWeapon(o, null); o.add(blobShadow(0.9, 0.9));
    const lamp = cyl(0.04, 0.05, 0.26, 0x111827, 0.22, 1.12, 0.32); lamp.rotation.x = Math.PI / 2; o.add(lamp);
    const beam = new THREE.Mesh(new THREE.ConeGeometry(0.9, 3.2, 16, 1, true).translate(0, -1.6, 0).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xfff3b0, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false }));
    beam.position.set(0.22, 1.12, 0.45); beam.rotation.x = 0.08; o.add(beam);
    const tag = textSprite('Ochroniarz', { size: 30, color: '#fde68a', scale: 0.26 }); tag.position.y = 2.2; o.add(tag);
    g.scene.add(o); this.guard = o; this.gx = null;
    // plama światła latarki (wielokąt promieni – kończy się na ścianach i regałach)
    const pos = new Float32Array((RAYS + 2) * 3), idx = [];
    for (let i = 1; i <= RAYS; i++) idx.push(0, i + 1, i);
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setIndex(idx);
    this.pool = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, fog: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    this.pool.frustumCulled = false; this.pool.renderOrder = 2; g.scene.add(this.pool);
    this.alarmT = 0;
    // v37: kółko wokół rozładowywanego dostawczaka (widzą je obie drużyny)
    const r = g.setup?.rotexCircleR || 8, zone = new THREE.Group();
    const flat = (geo, o) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: o, depthWrite: false, side: THREE.DoubleSide })); m.rotation.x = -Math.PI / 2; zone.add(m); return m; };
    this.zoneFill = flat(new THREE.CircleGeometry(r, 48), 0.16); this.zoneRing = flat(new THREE.RingGeometry(r - 0.35, r, 64), 0.9); this.zoneRing.position.y = 0.02;
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1.1, 48, 1, true), new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide })); wall.position.y = 0.55; zone.add(wall); this.zoneWall = wall;
    zone.visible = false; g.scene.add(zone); this.zone = zone;
  }

  // ---------------------------------------------------------------- piwnica
  buildCellar() {
    const g = this.g, R = this.R;
    this.cellar = null; // v35: wystrój piwnicy (interiorsHeist.js) powstaje, gdy gracz podejdzie do Rotexu
    // drzwi do piwnicy na zapleczu sklepu (w tylnej ścianie, nad schodami)
    const st2 = new THREE.Group(), top = R.stairsTop, wz = R.b.z + R.b.d / 2 - 0.4; // wewnętrzne lico tylnej ściany (ściana 0,35 m)
    st2.add(box(1.5, 0.12, 0.1, 0x3f3f46, top.x, R.y + 2.2, wz)); for (const s of [-1, 1]) st2.add(box(0.1, 2.2, 0.1, 0x3f3f46, top.x + s * 0.7, R.y + 1.1, wz));
    const frame = bake(st2); g.scene.add(frame);
    const hole = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 2.15), new THREE.MeshBasicMaterial({ color: 0x0b0b0f }));
    hole.position.set(top.x, R.y + 1.08, wz - 0.06); hole.rotation.y = Math.PI; g.scene.add(hole);
    const door = new THREE.Group(); door.position.set(top.x - 0.65, R.y, wz - 0.08);
    const leaf = box(1.3, 2.15, 0.06, 0x6b7280, 0.65, 1.075, 0); door.add(leaf); door.add(box(0.08, 0.08, 0.12, 0xd1d5db, 1.15, 1.05, -0.05));
    g.scene.add(door); this.door = door;
  }

  buildOutside() {
    const g = this.g, R = this.R, L0 = R.lift, st = new THREE.Group();
    // budka windy towarowej przy wschodniej ścianie, drzwi na wschód (na rampę)
    st.add(box(L0.w, L0.h, L0.d, 0x71717a, L0.x, R.y + L0.h / 2, L0.z));
    st.add(box(0.08, 2.5, L0.d - 0.5, 0x9ca3af, L0.x + L0.w / 2 + 0.03, R.y + 1.25, L0.z));
    for (let k = 0; k < 6; k++) st.add(box(0.1, 0.14, (L0.d - 0.5) / 6, k % 2 ? 0x111827 : 0xfacc15, L0.x + L0.w / 2 + 0.06, R.y + 2.6, L0.z - (L0.d - 0.5) / 2 + (k + 0.5) * (L0.d - 0.5) / 6));
    st.add(box(0.2, 0.2, 0.1, 0x22c55e, L0.x + L0.w / 2 + 0.08, R.y + 1.4, L0.z + L0.d / 2 - 0.15)); // przycisk
    // rampa: żółte linie wokół miejsca dostawczaka
    const v = R.van, hw = 1.7, hd = 3.4;
    for (const s of [-1, 1]) { st.add(box(0.12, 0.02, hd * 2, 0xfacc15, v.x + s * hw, R.y + 0.02, v.z)); }
    st.add(box(hw * 2, 0.02, 0.12, 0xfacc15, v.x, R.y + 0.02, v.z + hd));
    // palety-zasłony i kontener na śmieci przy rampie
    st.add(box(1.6, 1.3, 1.1, 0x166534, R.liftTop.x + 3.6, R.y + 0.65, R.fneg.z - 0.7));
    const baked = bake(st); baked.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); g.scene.add(baked);
    // znacznik dostawy u Simona (dla złodziei z kompletem palet)
    const D = R.drop, gy = heightAt(g.map, D.x, D.z), mk = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.RingGeometry(D.r - 0.7, D.r, 40), new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.8, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.2; mk.add(ring);
    const col = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 120, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    col.position.y = 60; mk.add(col);
    const t = textSprite('{paczka} Kierownik Sprzedaży – stań tu dostawczakiem', { size: 36, color: '#dcfce7', bg: 'rgba(20,83,45,.85)', scale: 0.8 }); t.position.y = 6; mk.add(t);
    mk.position.set(D.x, gy, D.z); mk.visible = false; g.scene.add(mk); this.dropMark = mk; this.dropRing = ring;
    const vb = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 90, 8, 1, true), new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    vb.visible = false; g.scene.add(vb); this.vanBeacon = vb;
  }

  buildNpcs() {
    const g = this.g, R = this.R;
    const mk = (n, seed, look, name, color, spec) => {
      const o = buildCharacter('civ', { seed, look, spec }); setCharacterWeapon(o, null); o.add(blobShadow(1, 1));
      o.position.set(n.x, n.y ?? heightAt(g.map, n.x, n.z), n.z); o.rotation.y = n.yaw;
      const t1 = textSprite(name, { size: 30, color, scale: 0.26 }); t1.position.y = 2.6; o.add(t1);
      g.scene.add(o); g.baseNpcs.push({ obj: o, b: { team: 'civ', npc: n } });
      return o;
    };
    const f = mk(R.fneg, 2929, { Shirt: 0xc8553d, Pants: 0x1f2937, Shoes: 0x111111, Hair: 0x57534e }, 'Właściciel sklepu', '#fecaca', { outfit: 'shirt', hair: 'side', beard: '', glasses: 1, pack: 0 });
    if (g.team === 'thieves') { const t2 = textSprite('[E] rozmowa', { size: 26, color: '#fde68a', scale: 0.22 }); t2.position.y = 2.05; f.add(t2); }
    const s = R.simon;
    mk({ x: s.x, z: s.z, yaw: s.yaw }, 7331, { Shirt: 0x111111, Pants: 0x374151, Shoes: 0xe5e7eb, Hair: 0x0c0a09 }, 'Kierownik Sprzedaży', '#bbf7d0', { outfit: 'hoodie', hair: 'beanie', beard: 'goatee', glasses: 0, pack: 0 });
  }

  // ---------------------------------------------------------------- stan z serwera
  get rc() { return this.g.snap?.rx; }       // wspólny: st, n (palety w aucie), al (alarm), vid, g (ochroniarz), p (palety)
  get me() { return this.g.snap?.me?.rx; }   // ja: cd, by, via, al, pl (moja paleta), sus (podejrzliwość ochroniarza)
  carrying() { return this.me?.pl != null; }
  carrierIds() { const s = new Set(); for (const e of this.rc?.p || []) if (e[0] === 2) s.add(e[1]); return s; }
  van() { const rc = this.rc; return rc && rc.vid != null ? this.g.vehicles.get(rc.vid) : null; }

  // ---------------------------------------------------------------- co klatkę
  update(dt, now) {
    if (!this.R) return;
    const g = this.g, R = this.R, rc = this.rc || {}, thief = g.team === 'thieves';
    const cam = g.camera.position, near = Math.hypot(cam.x - R.b.x, cam.z - R.b.z) < 160;
    if (!this.cellar && Math.hypot(g.me.x - R.b.x, g.me.z - R.b.z) < 45) g.scene.add(this.cellar = cellarRoom(R));
    if (this.cellar) this.cellar.visible = g.me.y < R.y - 1;
    // drzwi do piwnicy uchylone, gdy T. Fnęg „zapomniał” ich zamknąć
    const open = rc.st === 1 ? 1 : 0;
    this.doorK = (this.doorK ?? open) + (open - (this.doorK ?? open)) * Math.min(1, dt * 3);
    this.door.rotation.y = -this.doorK * 1.6;
    // ochroniarz
    const gs = rc.g;
    if (gs) {
      if (!this.gx) this.gx = { x: gs[0], y: gs[1], z: gs[2], yaw: gs[3] };
      const k = 1 - Math.exp(-dt * 10), G = this.gx;
      if (Math.hypot(gs[0] - G.x, gs[2] - G.z) > 4 || Math.abs(gs[1] - G.y) > 1) Object.assign(G, { x: gs[0], y: gs[1], z: gs[2] });
      G.x += (gs[0] - G.x) * k; G.y += (gs[1] - G.y) * k; G.z += (gs[2] - G.z) * k;
      G.yaw += Math.atan2(Math.sin(gs[3] - G.yaw), Math.cos(gs[3] - G.yaw)) * k;
      this.guard.visible = !gs[4] && near;
      this.guard.position.set(G.x, G.y, G.z); this.guard.rotation.y = G.yaw;
      this.gAcc = (this.gAcc || 0) + dt;
      if (this.guard.visible && this.gAcc > 1 / 30) { animateCharacter(this.guard, this.gAcc, { speed: gs[5] ? SH.GUARD_SPEED : 0, recoil: 0, reload: -1, melee: 0, noAim: true }); this.gAcc = 0; }
      this.pool.visible = this.guard.visible;
      if (this.pool.visible) this.lightPool(G, now, rc.al);
    }
    // palety
    const me = g.me;
    if (rc.s && rc.s !== this.seed) { this.seed = rc.s; this.spots = SH.palletSpots(R, rc.s); }
    (rc.p || []).forEach((e, i) => {
      const P = this.pallets[i]; if (!P) return;
      const s = this.spots[i]; if (!s) { P.root.visible = false; return; }
      let x, y, z, yaw, vis = near, jack = false;
      if (e[0] === 0) { x = s.x; y = s.y; z = s.z; yaw = s.yaw; }
      else if (e[0] === 1 || e[0] === 4) { [, x, y, z, yaw] = e; vis = near || dist(cam.x, cam.z, x, z) < 160; }
      else if (e[0] === 2) {
        const src = e[1] === g.myId ? me : g.players.get(e[1]);
        if (!src) vis = false; else { yaw = src.yaw ?? 0; x = src.x + Math.sin(yaw) * 0.95; z = src.z + Math.cos(yaw) * 0.95; y = src.y + 0.06; jack = true; vis = true; }
      } else vis = false;
      P.root.visible = vis; P.jack.visible = jack;
      if (vis) { P.root.position.set(x, y, z); P.root.rotation.y = yaw; }
    });
    // znaczniki: Simon (komplet palet), dostawczak (gdy nie siedzę w środku)
    const full = (rc.n || 0) >= SH.PALLETS && rc.st === 1;
    const U = rc.st === 1 ? rc.u : null;
    this.zone.visible = !!U;
    if (U) {
      this.zone.position.set(U[0], heightAt(g.map, U[0], U[1]) + 0.12, U[1]);
      const c = U[4] === 2 ? (Math.floor(now * 4) % 2 ? 0xef4444 : 0x3b82f6) : U[4] === 1 ? 0xf59e0b : 0x22c55e;
      for (const m of [this.zoneFill, this.zoneRing, this.zoneWall]) m.material.color.setHex(c);
    }
    this.dropMark.visible = thief && full && !U;
    if (this.dropMark.visible) this.dropRing.material.opacity = 0.55 + 0.35 * Math.sin(now * 4);
    const v = this.van(), myV = g.myVehicle;
    this.vanBeacon.visible = !!v && !g.rival('rotex') && rc.st === 1 && (!myV || myV.id !== v.id) && (thief || !!this.me?.al) && dist(me.x, me.z, v.x, v.z) > 25;
    if (this.vanBeacon.visible) { this.vanBeacon.position.set(v.x, v.y + 46, v.z); this.vanBeacon.material.color.setHex(thief ? 0xf59e0b : 0xef4444); }
    // alarm: syrena w sklepie
    if (rc.al && rc.st === 1 && dist(me.x, me.z, R.b.x, R.b.z) < 90 && now - this.alarmT > 1.1) { this.alarmT = now; sfx.playAlert(); }
  }

  // Plama światła latarki: promienie od ochroniarza do najbliższej przeszkody zasłaniającej głowę stojącego.
  lightPool(G, now, alarm) {
    const R = this.R, pos = this.pool.geometry.attributes.position.array, range = SH.VIEW_RANGE, y = G.y + 0.03, head = G.y + 1.6;
    const cols = [...collidersInBox(this.g.map, G.x - range, G.z - range, G.x + range, G.z + range)].filter((c) => !c.tree && c.y0 <= head - 0.05 && c.y0 + c.h >= head);
    pos[0] = G.x; pos[1] = y; pos[2] = G.z;
    for (let i = 0; i <= RAYS; i++) {
      const a = G.yaw - SH.VIEW_HALF + (2 * SH.VIEW_HALF * i) / RAYS, dx = Math.sin(a), dz = Math.cos(a);
      let t = range;
      for (const c of cols) {
        let t0 = 0, t1 = t, ok = true;
        for (const [o, d, mn, mx] of [[G.x, dx, c.minX, c.maxX], [G.z, dz, c.minZ, c.maxZ]]) {
          if (Math.abs(d) < 1e-9) { if (o < mn || o > mx) { ok = false; break; } continue; }
          let p = (mn - o) / d, q = (mx - o) / d; if (p > q) [p, q] = [q, p];
          t0 = Math.max(t0, p); t1 = Math.min(t1, q); if (t0 > t1) { ok = false; break; }
        }
        if (ok && t0 > 0.05 && t0 < t) t = t0;
      }
      pos[(i + 1) * 3] = G.x + dx * t; pos[(i + 1) * 3 + 1] = y; pos[(i + 1) * 3 + 2] = G.z + dz * t;
    }
    this.pool.geometry.attributes.position.needsUpdate = true;
    this.pool.geometry.computeBoundingSphere();
    this.pool.material.color.setHex(alarm ? (Math.floor(now * 4) % 2 ? 0xef4444 : 0xfde047) : 0xfde047);
  }

  onFx(m) {
    const g = this.g, d = m.x != null ? dist(g.me.x, g.me.z, m.x, m.z) : 999;
    if (m.k === 'rxLift') { if (d < 40) sfx.playDoor(); return true; }
    if (m.k === 'rxLoad') { if (d < 60) { sfx.playThud(0.6); sfx.playClick(); } return true; }
    if (m.k === 'rxAlarm') { if (d < 200) sfx.playAlert(); return true; }
    if (m.k === 'rxDone') { if (d < 150) { sfx.playCash(); const y = heightAt(g.map, m.x, m.z); for (let k = 0; k < 3; k++) setTimeout(() => g.effects.sparks(m.x, y + 2.5, m.z, 30, 6), k * 250); } return true; }
    return false;
  }

  // ---------------------------------------------------------------- [E]
  // v48: schody i winda są dla każdego, resztę robi tylko ekipa, która wzięła zlecenie
  context() {
    const g = this.g, c = this.ctx();
    return c && /schod|piwnic|Winda/i.test(c.text) && !/palet/i.test(c.text) ? c : g.jobCtx('rotex', c);
  }
  ctx() {
    const g = this.g, R = this.R; if (!R) return null;
    const rc = this.rc || {}, me = g.me, thief = g.team === 'thieves', m = this.me || {};
    const at = (s, r = SH.SPOT_R) => dist(me.x, me.z, s.x, s.z) < r && Math.abs((me.y ?? 0) - s.y) < 1.5;
    if (m.pl != null) {
      const v = this.van();
      if (v) { const r = SH.rearPoint(v); if (dist(me.x, me.z, r.x, r.z) < SH.REAR_R && Math.abs(me.y - v.y) < 2) return { text: `[E] Załaduj paletę do dostawczaka (${(rc.n || 0) + 1}/${SH.PALLETS})`, action: () => g.net.send({ t: 'rotex', a: 'load' }) }; }
      if (at(R.liftBottom) || at(R.liftTop, SH.SPOT_R + 0.4)) return { text: at(R.liftBottom) ? '[E] Winda towarowa – na rampę za sklepem' : '[E] Winda towarowa – do piwnicy', action: () => g.net.send({ t: 'rotex', a: 'lift' }) };
      if (at(R.stairsBottom)) return { text: 'Z wózkiem po schodach się nie da – winda towarowa jest pod ścianą (żółto-czarna listwa)' };
      return { text: '[E] Odstaw paletę · pchasz wózek: do windy towarowej, potem do tylnych drzwi dostawczaka', action: () => g.net.send({ t: 'rotex', a: 'load' }) };
    }
    if (thief && rc.st === 1 && rc.u) { // v37: rozpakowywanie w Gamracie
      const v = this.van(), r = v && SH.rearPoint(v);
      if (v && dist(me.x, me.z, r.x, r.z) < SH.REAR_R && Math.abs(me.y - v.y) < 2) {
        if (rc.u[4] === 2) return { text: 'Policja w kółku – najpierw ją wygońcie!' };
        if (m.up != null) return { text: 'Rozpakowujesz paletę… zostań przy tylnych drzwiach' };
        return { text: `[E] Rozpakuj paletę (${rc.u[2] + 1}/${SH.PALLETS})`, action: () => g.net.send({ t: 'rotex', a: 'unpack' }) };
      }
    }
    if (dist(me.x, me.z, R.fneg.x, R.fneg.z) < SH.NPC_R && Math.abs(me.y - R.y) < 1.5 && !at(R.liftTop, SH.SPOT_R + 0.4)) { // przy drzwiach windy [E] należy do windy
      if (!thief) return { text: 'Właściciel sklepu: „Dzień dobry, panie władzo. Inwentaryzacja, nic ciekawego”.' };
      if (rc.st === 2) return { text: `Właściciel sklepu: „Kierownik Sprzedaży zadowolony. Następna dostawa za ${fmtWait(m.cd || 0)}”.` };
      return { text: '[E] Właściciel sklepu – zlecenie „Dostawa z Cichego Sklepu”', action: () => this.open() };
    }
    if (at(R.stairsTop)) return rc.st === 1 ? { text: '[E] Zejdź do piwnicy', action: () => g.net.send({ t: 'rotex', a: 'stairs' }) } : { text: '{klodka-zamknieta} Drzwi do piwnicy – zamknięte na klucz' };
    if (at(R.stairsBottom)) return { text: '[E] Wejdź po schodach na zaplecze', action: () => g.net.send({ t: 'rotex', a: 'stairs' }) };
    if (at(R.liftBottom) || at(R.liftTop, SH.SPOT_R + 0.4)) {
      if (rc.st !== 1) return { text: '{klodka-zamknieta} Winda towarowa – wyłączona' };
      return { text: at(R.liftBottom) ? '[E] Winda towarowa – na rampę za sklepem' : '[E] Winda towarowa – do piwnicy', action: () => g.net.send({ t: 'rotex', a: 'lift' }) };
    }
    const ps = rc.p || [];
    for (let i = 0; i < ps.length; i++) {
      const e = ps[i], s = e[0] === 0 ? this.spots[i] : e[0] === 1 ? { x: e[1], y: e[2], z: e[3] } : null;
      if (!s || dist(me.x, me.z, s.x, s.z) > SH.SPOT_R + 0.2 || Math.abs(me.y - s.y) > 1.5) continue;
      if (!thief) return rc.st === 1 && e[0] === 1 ? { text: '[E] Zabezpiecz kradziony towar', action: () => g.net.send({ t: 'rotex', a: 'grab', i }) } : { text: 'Paleta z towarem' };
      if (rc.st !== 1) return { text: 'Paleta z towarem – najpierw zlecenie od właściciela sklepu (rampa za sklepem)' };
      return { text: '[E] Weź paletę na wózek', action: () => g.net.send({ t: 'rotex', a: 'grab', i }) };
    }
    return null;
  }

  // ---------------------------------------------------------------- okno zlecenia
  open() {
    const g = this.g; document.exitPointerLock?.(); g.mouseDown = false; g.modalKind = 'rotex';
    this.render();
    $('missionModal').classList.remove('hidden');
  }
  render() {
    const g = this.g, rc = this.rc || {}, m = this.me || {}, S = g.setup;
    $('missionModal').querySelector('h2').textContent = 'Dostawa z Cichego Sklepu';
    let status, can = false;
    if (rc.st === 2) status = `Towar dostarczony. Następna dostawa za ${fmtWait(m.cd || 0)}.`;
    else if (rc.st === 1) status = 'Ktoś z twojej drużyny już wynosi palety.';
    else if (m.cd > 0) status = `Właściciel sklepu musi odczekać po ostatniej wpadce: ${fmtWait(m.cd)}.`;
    else { status = 'Właściciel sklepu czeka na odpowiedź. Bierzesz?'; can = true; }
    const full = S.rotexReward ?? 20000, bonus = Math.round((S.rotexSilentBonus ?? 0.5) * 100);
    $('missionBody').innerHTML = `<p class="mission-quote">„Słuchaj, ja tylko prowadzę ten sklep. Drzwi do piwnicy na zapleczu dziś… przypadkiem nie będą zamknięte. Na dole stoi dziesięć palet – mają trafić do dostawczaka przy rampie, a potem do Kierownika Sprzedaży w Strefie Przemysłowej. Jedź przez Zielone Pola, tak jak się umawialiśmy. I uważaj na ochroniarza z latarką – jak cię zobaczy, to mnie tu nie było.”</p>
      <ul class="mission-list"><li><b>[E]</b> przy drzwiach na zapleczu sklepu – schody do piwnicy</li>
      <li><b>[E]</b> przy palecie – wózek paletowy (wolniej, bez broni). Z paletą tylko <b>windą towarową</b> na rampę, potem <b>[E]</b> przy tylnych drzwiach dostawczaka</li>
      <li>Ochroniarz chodzi po piwnicy. Nie wchodź w światło jego latarki (żółta plama). Kucaj [C] i chowaj się za regałami – jak cię zobaczy, <b>policja od razu dostaje zgłoszenie</b></li>
      <li>Z ${SH.PALLETS} paletami: <b>przez Zielone Pola do Kierownika Sprzedaży w Strefie Przemysłowej</b> (trasa na mapie [M])</li>
      <li>Na miejscu rozpakujcie wszystkie palety: <b>[E]</b> przy tylnych drzwiach. Policjant, który postoi w kółku wokół auta ${S.rotexCaptureSec ?? 15} s, przejmuje towar</li>
      <li>Koniec także, gdy policja złapie całą ekipę albo auto zostanie zniszczone</li>
      <li>Nagroda dla szefa misji: do <b>${fmtM(full)}</b> – im więcej szkód na aucie, tym mniej. Bez alarmu: <b>+${bonus}%</b></li></ul>
      <p class="mission-status ${can ? 'ok' : ''}">${status}</p>`;
    const btn = $('missionAccept'); btn.disabled = !can;
    btn.onclick = () => { g.net.send({ t: 'rotex', a: 'accept' }); g.closeMission(); };
  }

  // ---------------------------------------------------------------- HUD
  panel() {
    const g = this.g, rc = this.rc, m = this.me || {}; if (!this.R || !rc || rc.st !== 1 || g.rival('rotex')) return null;
    const n = rc.n || 0, pol = g.team === 'police', U = rc.u, S = g.setup;
    if (U) {
      const N = SH.PALLETS, pay = fmtM(S.rotexCaptureReward ?? 15000), cap = S.rotexCaptureSec ?? 15;
      if (pol) return { title: 'PRZEJMIJ DOSTAWCZAK', pct: U[2] / N, html: `Złodzieje rozpakowali <b>${U[2]}/${N}</b> palet. Stań <b>pieszo w kółku</b> na ${cap} s – <b>${pay}</b> dla policji.` };
      return { title: '{paczka} ROZPAKUJCIE PALETY', pct: U[2] / N, html: `Rozpakowane: <b>${U[2]}/${N}</b> · [E] przy tylnych drzwiach. ${U[4] === 2 ? '<b style="color:#fca5a5">Policja w kółku – wygońcie ją!</b>' : `Nie wpuśćcie policji do kółka na ${cap} s.`}` };
    }
    if (pol) return m.al ? { title: '{alarm} KRADZIEŻ Z CICHEGO SKLEPU', pct: n / SH.PALLETS, html: rc.al ? `Alarm w Cichym Sklepie! Złodzieje wynoszą palety z piwnicy do dostawczaka (${n}/${SH.PALLETS}). Zatrzymaj ich albo zniszcz dostawczak (czerwony słup).` : 'Dostawczak pełen palet z Cichego Sklepu jedzie na wschód (czerwony słup, mapa [M]). Zatrzymaj go!' } : null;
    const v = this.van(), hp = v ? Math.round((v.hp / (v.def.hp || 400)) * 100) : 100;
    if (n < SH.PALLETS) return { title: '{paczka} DOSTAWA Z CICHEGO SKLEPU', pct: (n / SH.PALLETS) * 0.6, html: `Palety w dostawczaku: <b>${n}/${SH.PALLETS}</b>${m.pl != null ? ' · <b>pchasz wózek</b> – do windy towarowej, potem do auta' : ''}<br>${rc.al ? '<b style="color:#fca5a5">Alarm! Policja już jedzie – premia za cichą robotę przepadła.</b>' : 'Ochroniarz cię nie widział – policja nic nie wie. Unikaj żółtego światła latarki.'}` };
    return { title: 'DOSTAWA DO KIEROWNIKA SPRZEDAŻY', pct: m.via ? 0.85 : 0.7, html: `${m.via ? '<b class="ok">✓</b> Zielone Pola' : 'Przejazd przez <b>Zielone Pola</b>'} · potem do <b>Kierownika Sprzedaży w Strefie Przemysłowej</b> (zielony słup)<br>Stan auta: <b>${hp}%</b> – każda rysa to mniej kasy. <b style="color:#fca5a5">Policja wie o dostawczaku!</b>` };
  }
  bar() {
    if (this.g.rival('rotex')) return null;
    const up = this.me?.up;
    const U = this.rc?.st === 1 ? this.rc.u : null;
    if (U && U[3] > 0 && (this.g.team === 'thieves' || dist(this.g.me.x, this.g.me.z, U[0], U[1]) < 60)) {
      const cap = this.g.setup.rotexCaptureSec ?? 15, th = this.g.team === 'thieves';
      return { title: th ? '{alarm} POLICJA PRZEJMUJE TOWAR' : 'PRZEJMOWANIE DOSTAWCZAKA', pr: Math.min(1, U[3] / cap), text: `${Math.floor(U[3])} / ${cap} s · ${th ? 'wygońcie ją z kółka!' : 'nie wychodź z kółka!'}` };
    }
    if (U && up != null) return { title: '{paczka} ROZPAKOWUJESZ PALETĘ', pr: Math.min(1, up), text: `${U[2] + 1} / ${SH.PALLETS} · zostań przy tylnych drzwiach` };
    const s = this.me?.sus; if (!s || this.g.team !== 'thieves' || this.rc?.st !== 1) return null;
    return { title: this.rc?.al ? '{alarm} OCHRONIARZ CIĘ WIDZI' : 'OCHRONIARZ COŚ ZAUWAŻYŁ', pr: s, text: this.rc?.al ? 'Alarm już wyje – uciekaj z towarem!' : 'Zejdź z jego światła, zanim włączy alarm!' };
  }
  drawMap(ctx, P, inView, upright, k, full, now, PIN) {
    const g = this.g, R = this.R, rc = this.rc || {}, m = this.me || {}; if (!R) return;
    const at = (x, z, fn) => { const [ex, ey] = P(x, z); if (inView(ex, ey)) upright(ex, ey, fn); };
    const thief = g.team === 'thieves', active = rc.st === 1 && !g.rival('rotex');
    if (active && (thief || m.al)) {
      const pts = R.route.route;
      const line = () => { ctx.beginPath(); pts.forEach(([x, z], i) => { const q = P(x, z); if (i) ctx.lineTo(...q); else ctx.moveTo(...q); }); ctx.stroke(); };
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.lineWidth = 7 * k; line();
      ctx.strokeStyle = thief ? '#f59e0b' : '#ef4444'; ctx.lineWidth = 4 * k; ctx.setLineDash([10 * k, 6 * k]); ctx.lineDashOffset = -now * 30 * k; line(); ctx.setLineDash([]);
      if (thief) at(R.drop.x, R.drop.z, () => waypoint(ctx, k, '#22c55e', now));
      const v = this.van();
      if (v) { const [vx, vy] = P(v.x, v.z); if (inView(vx, vy)) { ctx.strokeStyle = thief ? '#f59e0b' : '#ef4444'; ctx.lineWidth = 2.5 * k; ctx.beginPath(); ctx.arc(vx, vy, (7 + 3 * Math.sin(now * 5)) * k, 0, 7); ctx.stroke(); } }
    }
    if (thief) at(R.fneg.x, R.fneg.z, () => pin(ctx, 'misja', PIN * MISSION_PIN, { alpha: rc.st === 0 && !m.cd ? 1 : 0.55 }));
    if (!thief && rc.al && active) at(R.b.x, R.b.z, () => waypoint(ctx, k, '#ef4444', now));
  }
}
