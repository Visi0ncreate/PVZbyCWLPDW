// Statyczny świat z danych mapy: teren, drogi, budynki (InstancedMesh), drzewa,
// bazy, fotoradary, strefy napadów, napisy. Wszystko maksymalnie tanie w renderingu.
import * as THREE from 'three';
import { box, cyl, mat } from './models.js';

export function textSprite(text, { size = 48, color = '#fff', bg = 'rgba(0,0,0,0.55)', scale = 1 } = {}) {
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  ctx.font = `bold ${size}px system-ui, sans-serif`;
  const w = Math.ceil(ctx.measureText(text).width) + size;
  c.width = w; c.height = size * 1.6;
  ctx.font = `bold ${size}px system-ui, sans-serif`;
  if (bg) { ctx.fillStyle = bg; roundRect(ctx, 0, 0, c.width, c.height, size * 0.35); ctx.fill(); }
  ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, c.width / 2, c.height / 2 + 2);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false }));
  s.scale.set((c.width / c.height) * 2 * scale, 2 * scale, 1);
  return s;
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

export function buildWorld(map, myTeam) {
  const root = new THREE.Group();
  const H = map.half;

  // Teren
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(H * 2 + 400, H * 2 + 400), mat(0x6a9f58));
  ground.rotation.x = -Math.PI / 2; root.add(ground);
  for (const t of map.towns) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(t.half * 2 + 20, t.half * 2 + 20), mat(t.ground));
    p.rotation.x = -Math.PI / 2; p.position.set(t.x, 0.02, t.z); root.add(p);
  }
  for (const team of ['thieves', 'police']) {
    const b = map.bases[team];
    const p = new THREE.Mesh(new THREE.PlaneGeometry(b.halfW * 2, b.halfD * 2), mat(team === 'police' ? 0x6e7781 : 0x5f574d));
    p.rotation.x = -Math.PI / 2; p.position.set(b.x, 0.03, b.z); root.add(p);
  }

  // Drogi: jedna siatka scalona z prostokątów (tani rendering).
  const roadGeo = { highway: [], street: [], base: [], line: [] };
  for (const r of map.roads) {
    const len = Math.hypot(r.bx - r.ax, r.bz - r.az);
    const g = new THREE.PlaneGeometry(r.w, len + (r.kind === 'street' ? r.w : 0));
    g.rotateX(-Math.PI / 2);
    g.rotateY(Math.atan2(r.bx - r.ax, r.bz - r.az));
    g.translate((r.ax + r.bx) / 2, r.kind === 'highway' ? 0.05 : 0.06, (r.az + r.bz) / 2);
    roadGeo[r.kind].push(g);
    if (r.kind === 'highway') { // linia środkowa
      const lg = new THREE.PlaneGeometry(0.3, len); lg.rotateX(-Math.PI / 2); lg.rotateY(Math.atan2(r.bx - r.ax, r.bz - r.az));
      lg.translate((r.ax + r.bx) / 2, 0.07, (r.az + r.bz) / 2); roadGeo.line.push(lg);
    }
  }
  const merged = (arr) => mergeGeos(arr);
  root.add(new THREE.Mesh(merged(roadGeo.highway), mat(0x3a3d42)));
  root.add(new THREE.Mesh(merged([...roadGeo.street, ...roadGeo.base]), mat(0x4b4f56)));
  if (roadGeo.line.length) root.add(new THREE.Mesh(merged(roadGeo.line), mat(0xe9d8a6)));

  // Budynki – jeden InstancedMesh z kolorami instancji + dachy
  const houses = map.buildings;
  const bGeo = new THREE.BoxGeometry(1, 1, 1); bGeo.translate(0, 0.5, 0);
  const inst = new THREE.InstancedMesh(bGeo, new THREE.MeshLambertMaterial({ flatShading: true }), houses.length);
  const m4 = new THREE.Matrix4(), col = new THREE.Color();
  const roofs = houses.filter((b) => b.kind === 'house' && b.h < 11);
  const rGeo = new THREE.ConeGeometry(0.72, 1, 4); rGeo.rotateY(Math.PI / 4); rGeo.translate(0, 0.5, 0);
  const roofInst = new THREE.InstancedMesh(rGeo, new THREE.MeshLambertMaterial({ flatShading: true }), Math.max(1, roofs.length));
  houses.forEach((b, i) => {
    m4.makeScale(b.w, b.h, b.d).setPosition(b.x, 0, b.z);
    inst.setMatrixAt(i, m4);
    inst.setColorAt(i, col.setHex(b.color));
  });
  roofs.forEach((b, i) => {
    m4.makeScale(b.w * 1.02, Math.min(b.w, b.d) * 0.35, b.d * 1.02).setPosition(b.x, b.h, b.z);
    roofInst.setMatrixAt(i, m4);
    roofInst.setColorAt(i, col.setHex(i % 3 === 0 ? 0x7f1d1d : i % 3 === 1 ? 0x57534e : 0x9a3412));
  });
  root.add(inst, roofInst);

  // Okna – pasy na wysokich budynkach (prosto: ciemne paski)
  const winGeos = [];
  for (const b of houses) {
    if (b.kind !== 'house' || b.h < 12) continue;
    for (let y = 3; y < b.h - 1; y += 3.2) {
      const g = new THREE.BoxGeometry(b.w + 0.1, 0.9, b.d + 0.1); g.translate(b.x, y, b.z); winGeos.push(g);
    }
  }
  if (winGeos.length) root.add(new THREE.Mesh(mergeGeos(winGeos), mat(0x1e293b)));

  // Drzewa
  const tc = map.trees.length;
  const crown = new THREE.InstancedMesh(new THREE.ConeGeometry(2.2, 6, 6).translate(0, 5, 0), mat(0x2f6b3a), tc);
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.3, 0.4, 2.2, 5).translate(0, 1.1, 0), mat(0x6b4423), tc);
  map.trees.forEach((t, i) => { m4.makeScale(t.s, t.s, t.s).setPosition(t.x, 0, t.z); crown.setMatrixAt(i, m4); trunk.setMatrixAt(i, m4); });
  root.add(crown, trunk);

  // Nazwy miasteczek
  for (const t of map.towns) {
    const s = textSprite(t.name, { size: 56, scale: 5 }); s.position.set(t.x, 45, t.z); root.add(s);
  }

  // Cele napadów: szyld + pierścień strefy
  const rings = new Map();
  for (const tg of map.targets) {
    const b = map.buildings[tg.buildingId];
    const sign = box(Math.min(b.w, b.d) * 0.7, 1.4, 0.3, tg.type === 'pawn' ? 0xd4a017 : 0x16a34a);
    const dx = tg.x - b.x, dz = tg.z - b.z;
    sign.position.set(b.x + dx * 0.72, b.h - 1.2, b.z + dz * 0.72);
    sign.rotation.y = Math.atan2(dx, dz);
    root.add(sign);
    const label = textSprite(tg.shortName, { size: 40, bg: tg.type === 'pawn' ? 'rgba(160,110,0,0.85)' : 'rgba(20,110,50,0.85)', scale: 1.6 });
    label.position.set(b.x, b.h + 3, b.z); root.add(label);
    const ring = new THREE.Mesh(new THREE.RingGeometry(map.heistRadius ? map.heistRadius - 0.6 : 6.4, map.heistRadius || 7, 32), new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.6, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(tg.x, 0.12, tg.z);
    root.add(ring); rings.set(tg.id, ring);
  }

  // Fotoradary
  const camLights = new Map();
  for (const c of map.cameras) {
    const g = new THREE.Group();
    g.add(cyl(0.12, 0.12, 4, 0x9ca3af, 0, 2, 0));
    g.add(box(0.6, 0.6, 0.9, 0xfacc15, 0, 4.2, 0));
    g.add(box(0.5, 0.5, 0.05, 0x111111, 0, 4.2, 0.46));
    const light = box(0.25, 0.25, 0.1, 0, 0, 4.6, 0.46, new THREE.MeshBasicMaterial({ color: 0x550000 }));
    g.add(light);
    g.position.set(c.x, 0, c.z);
    g.rotation.y = Math.atan2(c.rx - c.x, c.rz - c.z);
    const lbl = textSprite(`📷 ${c.id + 1}`, { size: 32, scale: 0.8 }); lbl.position.y = 6; g.add(lbl);
    root.add(g); camLights.set(c.id, light);
  }

  // Bazy
  for (const team of ['thieves', 'police']) buildBase(root, map, team, myTeam);

  return { root, rings, camLights };
}

function buildBase(root, map, team, myTeam) {
  const b = map.bases[team];
  const police = team === 'police';
  const lbl = (text, x, y, z, bg) => { const s = textSprite(text, { size: 40, bg, scale: 1.5 }); s.position.set(x, y, z); root.add(s); };
  const accent = police ? 'rgba(29,78,216,0.9)' : 'rgba(127,29,29,0.9)';
  lbl(police ? 'SIEDZIBA POLICJI' : 'KRYJÓWKA ZŁODZIEI', b.x, 22, b.z, accent);
  lbl('🔫 BROŃ', b.weaponShop.x, 10, b.weaponShop.z, accent);
  lbl('🚗 POJAZDY', b.vehicleShop.x, 10, b.vehicleShop.z, accent);
  lbl('🔧 GARAŻ', b.garage.x, 11, b.garage.z, accent);
  // strefy interakcji
  for (const z of [b.weaponShop.zone, b.vehicleShop.zone, b.garage.zone]) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(3.2, 3.8, 24), new THREE.MeshBasicMaterial({ color: team === myTeam ? 0x22d3ee : 0x777777, transparent: true, opacity: 0.7 }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(z.x, 0.1, z.z); root.add(ring);
  }
  // stanowiska
  for (const p of b.pads) {
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(5, 7), mat(0x52525b)); pad.rotation.x = -Math.PI / 2; pad.position.set(p.x, 0.07, p.z); root.add(pad);
  }
  // lądowisko z literą H
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#3f3f46'; ctx.beginPath(); ctx.arc(64, 64, 62, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#facc15'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(64, 64, 52, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.font = 'bold 70px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('H', 64, 68);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const pad = new THREE.Mesh(new THREE.CircleGeometry(12, 24), new THREE.MeshBasicMaterial({ map: tex }));
  pad.rotation.x = -Math.PI / 2; pad.position.set(b.helipad.x, 0.08, b.helipad.z); root.add(pad);
  // flaga / maszt
  root.add(cyl(0.15, 0.15, 12, 0xd4d4d8, b.spawn.x + 8, 6, b.spawn.z));
  root.add(box(3, 1.8, 0.05, police ? 0x1d4ed8 : 0x111111, b.spawn.x + 9.5, 11, b.spawn.z));
  if (police && b.jail) {
    const j = b.jail;
    const g = new THREE.Group();
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(j.w, j.d), mat(0x52525b)); floor.rotation.x = -Math.PI / 2; floor.position.y = 0.09; g.add(floor);
    for (let x = -j.w / 2; x <= j.w / 2 + 0.01; x += 1) { g.add(box(0.08, 3, 0.08, 0x27272a, x, 1.5, -j.d / 2)); g.add(box(0.08, 3, 0.08, 0x27272a, x, 1.5, j.d / 2)); }
    for (let z = -j.d / 2; z <= j.d / 2 + 0.01; z += 1) { g.add(box(0.08, 3, 0.08, 0x27272a, -j.w / 2, 1.5, z)); g.add(box(0.08, 3, 0.08, 0x27272a, j.w / 2, 1.5, z)); }
    g.add(box(j.w + 0.4, 0.2, j.d + 0.4, 0x3f3f46, 0, 3.1, 0));
    g.position.set(j.x, 0, j.z); root.add(g);
    lbl('⛓ ARESZT', j.x, 6, j.z, 'rgba(60,60,60,0.9)');
  }
}

// Minimalny "merge" geometrii bez dodatkowych importów (BufferGeometryUtils).
function mergeGeos(geos) {
  let total = 0, idxTotal = 0;
  const parts = geos.map((g) => { const ng = g.index ? g : g; total += ng.attributes.position.count; idxTotal += ng.index ? ng.index.count : ng.attributes.position.count; return ng; });
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3);
  const idx = new Uint32Array(idxTotal);
  let vo = 0, io = 0;
  for (const g of parts) {
    pos.set(g.attributes.position.array, vo * 3);
    nor.set(g.attributes.normal.array, vo * 3);
    if (g.index) for (let i = 0; i < g.index.count; i++) idx[io++] = g.index.array[i] + vo;
    else for (let i = 0; i < g.attributes.position.count; i++) idx[io++] = vo + i;
    vo += g.attributes.position.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}
