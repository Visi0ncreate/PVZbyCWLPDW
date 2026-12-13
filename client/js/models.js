// Proceduralne modele low-poly: postacie, bronie, pojazdy. Wszystko z prostych brył,
// przodem w +Z, środek przy ziemi. Materiały są współdzielone (cache), żeby było lekko.
import * as THREE from 'three';

const matCache = new Map();
export function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshLambertMaterial({ color, flatShading: true, ...opts }));
  return matCache.get(key);
}
const geoCache = new Map();
function boxGeo(w, h, d) {
  const k = `b${w},${h},${d}`;
  if (!geoCache.has(k)) geoCache.set(k, new THREE.BoxGeometry(w, h, d));
  return geoCache.get(k);
}
function cylGeo(rt, rb, h, seg = 8) {
  const k = `c${rt},${rb},${h},${seg}`;
  if (!geoCache.has(k)) geoCache.set(k, new THREE.CylinderGeometry(rt, rb, h, seg));
  return geoCache.get(k);
}
export function box(w, h, d, color, x = 0, y = 0, z = 0, m) {
  const mesh = new THREE.Mesh(boxGeo(w, h, d), m || mat(color));
  mesh.position.set(x, y, z);
  return mesh;
}
export function cyl(rt, rb, h, color, x = 0, y = 0, z = 0, seg = 8, m) {
  const mesh = new THREE.Mesh(cylGeo(rt, rb, h, seg), m || mat(color));
  mesh.position.set(x, y, z);
  return mesh;
}

// ------------------------------------------------------------------ BRONIE
const GUN = 0x2b2d31, STEEL = 0x8a9099, WOOD = 0x7a4a24;
export function buildWeapon(model) {
  const g = new THREE.Group();
  const add = (m) => (g.add(m), m);
  switch (model) {
    case 'pistol':
      add(box(0.05, 0.07, 0.2, GUN, 0, 0.03, 0.06)); add(box(0.045, 0.12, 0.06, GUN, 0, -0.04, -0.01)); break;
    case 'revolver':
      add(box(0.04, 0.04, 0.22, STEEL, 0, 0.04, 0.1)); add(cyl(0.035, 0.035, 0.06, STEEL, 0, 0.03, 0.0, 8).rotateX(Math.PI / 2));
      add(box(0.045, 0.12, 0.05, WOOD, 0, -0.04, -0.04)); break;
    case 'baton':
      add(cyl(0.018, 0.022, 0.55, 0x111111, 0, 0, 0.22).rotateX(Math.PI / 2)); add(box(0.08, 0.04, 0.04, STEEL, 0.07, -0.03, -0.02)); break;
    case 'crowbar':
      add(box(0.03, 0.03, 0.62, 0xb22222, 0, 0, 0.26)); add(box(0.03, 0.1, 0.03, 0xb22222, 0, 0.05, 0.56)); break;
    case 'shotgun':
      add(box(0.06, 0.06, 0.7, GUN, 0, 0.03, 0.25)); add(box(0.05, 0.05, 0.3, WOOD, 0, -0.01, 0.25));
      add(box(0.05, 0.12, 0.25, WOOD, 0, -0.04, -0.18)); break;
    case 'sawnoff':
      add(box(0.09, 0.05, 0.36, STEEL, 0, 0.03, 0.14)); add(box(0.06, 0.12, 0.18, WOOD, 0, -0.04, -0.08)); break;
    case 'smg':
      add(box(0.06, 0.09, 0.34, GUN, 0, 0.03, 0.1)); add(box(0.04, 0.16, 0.05, GUN, 0, -0.08, 0.12)); add(box(0.045, 0.1, 0.05, GUN, 0, -0.05, -0.02)); break;
    case 'rifle':
      add(box(0.06, 0.1, 0.55, GUN, 0, 0.03, 0.2)); add(box(0.04, 0.17, 0.07, GUN, 0, -0.08, 0.22)); add(box(0.05, 0.1, 0.22, GUN, 0, 0.0, -0.17));
      add(box(0.02, 0.02, 0.25, GUN, 0, 0.04, 0.58)); add(box(0.03, 0.04, 0.1, 0x444444, 0, 0.1, 0.18)); break;
    case 'sniper':
      add(box(0.06, 0.09, 0.7, 0x3b4a32, 0, 0.03, 0.2)); add(box(0.022, 0.022, 0.5, GUN, 0, 0.05, 0.75));
      add(cyl(0.035, 0.035, 0.3, GUN, 0, 0.13, 0.2).rotateX(Math.PI / 2)); add(box(0.06, 0.12, 0.25, 0x3b4a32, 0, -0.03, -0.22)); break;
    default: add(box(0.05, 0.05, 0.2, GUN));
  }
  // płomień wylotowy (ukryty)
  const flash = new THREE.Mesh(new THREE.OctahedronGeometry(0.09), new THREE.MeshBasicMaterial({ color: 0xffd166 }));
  const len = { pistol: 0.18, revolver: 0.22, shotgun: 0.62, sawnoff: 0.34, smg: 0.3, rifle: 0.72, sniper: 1.0 }[model] || 0;
  flash.position.set(0, 0.04, len); flash.visible = false; g.add(flash);
  g.userData.flash = flash;
  g.userData.melee = model === 'baton' || model === 'crowbar';
  return g;
}

// ------------------------------------------------------------------ POSTAĆ
export function buildCharacter(team) {
  const police = team === 'police';
  const shirt = police ? 0x1e3a8a : 0x3f3f46, pants = police ? 0x0f172a : 0x27272a, skin = 0xe0b48a;
  const root = new THREE.Group();
  const hips = new THREE.Group(); hips.position.y = 0.9; root.add(hips);
  const legL = new THREE.Group(), legR = new THREE.Group();
  legL.position.set(-0.13, 0, 0); legR.position.set(0.13, 0, 0);
  legL.add(box(0.17, 0.85, 0.2, pants, 0, -0.43, 0)); legR.add(box(0.17, 0.85, 0.2, pants, 0, -0.43, 0));
  legL.add(box(0.18, 0.1, 0.28, 0x111111, 0, -0.85, 0.04)); legR.add(box(0.18, 0.1, 0.28, 0x111111, 0, -0.85, 0.04));
  hips.add(legL, legR);
  const torso = box(0.5, 0.62, 0.28, shirt, 0, 0.32, 0); hips.add(torso);
  if (police) { hips.add(box(0.51, 0.08, 0.29, 0x111111, 0, 0.02, 0)); hips.add(box(0.12, 0.1, 0.02, 0xfacc15, -0.12, 0.48, 0.15)); }
  else { hips.add(box(0.36, 0.3, 0.14, 0x5b4636, 0, 0.36, -0.2)); } // plecak na łup
  const head = new THREE.Group(); head.position.y = 0.82; hips.add(head);
  head.add(box(0.28, 0.3, 0.28, skin, 0, 0, 0));
  if (police) { head.add(box(0.32, 0.08, 0.32, 0x111827, 0, 0.17, 0)); head.add(box(0.3, 0.03, 0.14, 0x111827, 0, 0.13, 0.17)); head.add(box(0.06, 0.05, 0.02, 0xfacc15, 0, 0.18, 0.165)); }
  else { head.add(box(0.3, 0.14, 0.3, 0x18181b, 0, 0.12, 0)); head.add(box(0.29, 0.1, 0.02, 0x991b1b, 0, -0.06, 0.145)); }
  const armL = new THREE.Group(), armR = new THREE.Group();
  armL.position.set(-0.32, 0.58, 0); armR.position.set(0.32, 0.58, 0);
  armL.add(box(0.13, 0.6, 0.15, shirt, 0, -0.28, 0)); armL.add(box(0.11, 0.1, 0.11, skin, 0, -0.6, 0));
  armR.add(box(0.13, 0.6, 0.15, shirt, 0, -0.28, 0)); armR.add(box(0.11, 0.1, 0.11, skin, 0, -0.6, 0));
  hips.add(armL, armR);
  const hand = new THREE.Group(); hand.position.set(0, -0.62, 0.02); armR.add(hand);
  root.userData = { hips, legL, legR, armL, armR, hand, head, weapon: null, weaponModel: null, walk: 0 };
  return root;
}

export function setCharacterWeapon(ch, model, buildFn = buildWeapon) {
  const u = ch.userData;
  if (u.weaponModel === model) return;
  if (u.weapon) u.hand.remove(u.weapon);
  u.weapon = buildFn(model);
  u.weapon.rotation.x = Math.PI / 2; // ręka w dół -> broń przed siebie gdy ręka uniesiona
  u.hand.add(u.weapon);
  u.weaponModel = model;
}

// anim: { speed, aiming, recoil (0..1), reload (0..1 lub -1), melee (0..1), downed, seated }
export function animateCharacter(ch, dt, a) {
  const u = ch.userData;
  if (a.downed) { u.hips.rotation.x = -Math.PI / 2; u.hips.position.y = 0.25; return; }
  u.hips.rotation.x = 0; u.hips.position.y = a.seated ? 0.55 : 0.9;
  u.walk += dt * Math.min(a.speed, 9) * 1.6;
  const sw = a.seated ? 0 : Math.sin(u.walk) * Math.min(1, a.speed / 4) * 0.7;
  u.legL.rotation.x = a.seated ? -1.4 : sw; u.legR.rotation.x = a.seated ? -1.4 : -sw;
  u.armL.rotation.x = -sw * 0.6;
  // prawa ręka trzyma broń poziomo
  let ax = -Math.PI / 2 + 0.05;
  if (a.reload >= 0) ax = -0.6 - Math.sin(a.reload * Math.PI) * 0.5;          // opuszczona do przeładowania
  if (a.melee > 0) ax = -Math.PI / 2 - 1.0 + Math.sin(a.melee * Math.PI) * 1.8; // zamach
  ax -= a.recoil * 0.35;
  u.armR.rotation.x = ax;
  u.armL.rotation.x = a.reload >= 0 ? -1.0 + Math.sin(a.reload * Math.PI * 2) * 0.4 : u.armL.rotation.x;
  if (u.weapon) {
    u.weapon.position.z = -a.recoil * 0.08;
    u.weapon.rotation.z = a.reload >= 0 ? Math.sin(a.reload * Math.PI) * 1.2 : 0; // obrót broni przy wymianie magazynka
    if (u.weapon.userData.flash) u.weapon.userData.flash.visible = a.recoil > 0.7;
  }
}

// ------------------------------------------------------------------ POJAZDY
const THIEF_COLORS = {
  t_rat: 0x9a3412, t_alley: 0x0f766e, t_viper: 0x111111, t_ghost: 0x65a30d, t_chopper: 0x44403c, t_phantom: 0x6d28d9,
  t_rusty: 0x9c6b3f, t_getaway: 0x334155, t_muscle: 0x1c1917, t_heist: 0xd6d3d1, t_armored: 0x3f6212, t_shadow: 0x2e1065, t_heli: 0x111111,
};
const POLICE_WHITE = 0xf1f5f9, POLICE_BLUE = 0x1d4ed8, GLASS = 0x7dd3fc, TIRE = 0x18181b;

const CAR_SHAPES = {
  hatch:   { L: 3.8, W: 1.75, H: 0.75, cabL: 2.0, cabH: 0.65, cabZ: -0.3, wr: 0.34 },
  sedan:   { L: 4.6, W: 1.85, H: 0.75, cabL: 2.3, cabH: 0.62, cabZ: -0.1, wr: 0.36 },
  coupe:   { L: 4.4, W: 1.85, H: 0.62, cabL: 1.9, cabH: 0.52, cabZ: -0.3, wr: 0.36 },
  suv:     { L: 4.8, W: 2.0,  H: 1.0,  cabL: 2.9, cabH: 0.75, cabZ: -0.3, wr: 0.45 },
  van:     { L: 5.4, W: 2.1,  H: 1.6,  cabL: 1.2, cabH: 0.5,  cabZ: 1.6,  wr: 0.42, boxy: true },
  super:   { L: 4.5, W: 1.95, H: 0.5,  cabL: 1.7, cabH: 0.45, cabZ: -0.2, wr: 0.36 },
  muscle:  { L: 4.9, W: 1.95, H: 0.7,  cabL: 1.9, cabH: 0.55, cabZ: -0.6, wr: 0.4 },
  armored: { L: 5.0, W: 2.2,  H: 1.4,  cabL: 1.4, cabH: 0.5,  cabZ: 1.3,  wr: 0.48, boxy: true },
};

export function buildVehicle(def) {
  const g = new THREE.Group();
  const police = def.team === 'police';
  const color = police ? POLICE_WHITE : THIEF_COLORS[def.id] || 0x666666;
  const u = { wheels: [], lights: [], rotor: null, tail: null, spot: null, body: new THREE.Group() };
  g.add(u.body);
  if (def.kind === 'car') buildCar(u, def, color, police);
  else if (def.kind === 'moto') buildMoto(u, def, color, police);
  else buildHeli(u, def, color, police);
  g.userData = u;
  return g;
}

function buildCar(u, def, color, police) {
  const s = CAR_SHAPES[def.body] || CAR_SHAPES.sedan;
  const b = u.body, y0 = s.wr + 0.1;
  b.add(box(s.W, s.H, s.L, color, 0, y0 + s.H / 2, 0));
  if (s.boxy) {
    b.add(box(s.W * 0.98, s.cabH, s.cabL, GLASS, 0, y0 + s.H - s.cabH / 2 - 0.1, s.cabZ + 0.05)); // szyba przednia w bryle
  } else {
    b.add(box(s.W * 0.86, s.cabH, s.cabL, color, 0, y0 + s.H + s.cabH / 2, s.cabZ));
    b.add(box(s.W * 0.8, s.cabH * 0.75, 0.05, GLASS, 0, y0 + s.H + s.cabH / 2, s.cabZ + s.cabL / 2 + 0.01));
    b.add(box(s.W * 0.88, s.cabH * 0.7, s.cabL * 0.8, GLASS, 0, y0 + s.H + s.cabH / 2, s.cabZ));
  }
  // światła
  b.add(box(0.35, 0.12, 0.05, 0xfff7cc, -s.W / 2 + 0.3, y0 + s.H * 0.65, s.L / 2 + 0.01, mat(0xfff7cc, { emissive: 0x666633 })));
  b.add(box(0.35, 0.12, 0.05, 0xfff7cc, s.W / 2 - 0.3, y0 + s.H * 0.65, s.L / 2 + 0.01, mat(0xfff7cc, { emissive: 0x666633 })));
  b.add(box(0.3, 0.1, 0.05, 0xdc2626, -s.W / 2 + 0.3, y0 + s.H * 0.65, -s.L / 2 - 0.01));
  b.add(box(0.3, 0.1, 0.05, 0xdc2626, s.W / 2 - 0.3, y0 + s.H * 0.65, -s.L / 2 - 0.01));
  if (police) {
    b.add(box(s.W + 0.02, 0.22, s.L * 0.5, POLICE_BLUE, 0, y0 + s.H * 0.5, 0));       // pas na drzwiach
    b.add(box(s.W * 0.7, 0.04, s.L * 0.22, 0x0f172a, 0, y0 + s.H + 0.01, s.L / 2 - s.L * 0.14)); // czarna maska
    const top = y0 + s.H + (s.boxy ? 0 : s.cabH);
    b.add(box(s.W * 0.7, 0.1, 0.3, 0x222222, 0, top + 0.05, s.boxy ? s.L * 0.3 : s.cabZ));
    const red = box(s.W * 0.33, 0.14, 0.28, 0, -s.W * 0.18, top + 0.15, s.boxy ? s.L * 0.3 : s.cabZ, new THREE.MeshBasicMaterial({ color: 0x7f1d1d }));
    const blue = box(s.W * 0.33, 0.14, 0.28, 0, s.W * 0.18, top + 0.15, s.boxy ? s.L * 0.3 : s.cabZ, new THREE.MeshBasicMaterial({ color: 0x1e3a8a }));
    b.add(red, blue); u.lights.push(red, blue);
  } else if (def.body === 'muscle') {
    b.add(box(0.35, 0.02, s.L + 0.01, 0xf97316, 0, y0 + s.H + 0.01, 0)); // pas wyścigowy
    b.add(box(0.6, 0.18, 0.6, 0x52525b, 0, y0 + s.H + 0.1, s.L * 0.25)); // wlot
  } else if (def.body === 'super') {
    b.add(box(s.W * 0.9, 0.06, 0.4, 0x111111, 0, y0 + s.H + 0.35, -s.L / 2 + 0.25)); // spoiler
    b.add(box(0.06, 0.3, 0.06, 0x111111, -0.6, y0 + s.H + 0.18, -s.L / 2 + 0.25)); b.add(box(0.06, 0.3, 0.06, 0x111111, 0.6, y0 + s.H + 0.18, -s.L / 2 + 0.25));
  } else if (def.body === 'armored') {
    for (const sx of [-1, 1]) b.add(box(0.06, 0.25, s.L * 0.6, 0x1f2937, sx * (s.W / 2 + 0.02), y0 + s.H * 0.6, -0.2));
  } else if (def.id === 't_rusty') {
    b.add(box(0.7, 0.02, 0.6, 0x7c2d12, 0.3, y0 + s.H + 0.005, 1.2)); // rdza
  }
  const wx = s.W / 2 - 0.08, wz = s.L / 2 - s.wr - 0.35;
  for (const [x, z] of [[-wx, wz], [wx, wz], [-wx, -wz], [wx, -wz]]) {
    const w = cyl(s.wr, s.wr, 0.28, TIRE, x, s.wr, z, 10); w.rotation.z = Math.PI / 2;
    const p = new THREE.Group(); p.position.copy(w.position); w.position.set(0, 0, 0); p.add(w);
    u.body.add(p); u.wheels.push(w);
  }
}

function buildMoto(u, def, color, police) {
  const b = u.body;
  const cfg = {
    moto_small: { L: 1.7, wr: 0.3, tank: 0.3 }, moto_road: { L: 2.0, wr: 0.33, tank: 0.35 }, moto_sport: { L: 2.05, wr: 0.33, tank: 0.4, fair: true },
    moto_tour: { L: 2.3, wr: 0.35, tank: 0.45, fair: true, bags: true }, moto_dirt: { L: 2.0, wr: 0.4, tank: 0.3, high: true }, moto_chopper: { L: 2.5, wr: 0.36, tank: 0.35, chop: true, bags: true },
  }[def.body] || { L: 2, wr: 0.33, tank: 0.35 };
  const fz = cfg.L / 2 - cfg.wr, rz = -cfg.L / 2 + cfg.wr;
  for (const z of [fz, rz]) {
    const w = cyl(cfg.wr, cfg.wr, 0.14, TIRE, 0, cfg.wr, z, 10); w.rotation.z = Math.PI / 2;
    const p = new THREE.Group(); p.position.copy(w.position); w.position.set(0, 0, 0); p.add(w); b.add(p); u.wheels.push(w);
  }
  const y = cfg.wr + (cfg.high ? 0.35 : 0.25);
  b.add(box(0.22, 0.22, cfg.L * 0.6, 0x27272a, 0, y, 0));                       // rama/silnik
  b.add(box(0.3, cfg.tank, 0.5, color, 0, y + 0.25, 0.15));                      // bak
  b.add(box(0.28, 0.1, 0.6, 0x111111, 0, y + 0.22, -0.35));                      // siodło
  b.add(box(0.05, 0.05, 0.6, STEEL, 0, y + (cfg.chop ? 0.5 : 0.35), fz - 0.1).rotateX(cfg.chop ? 0.9 : 0.4)); // widelec
  b.add(box(0.7, 0.04, 0.04, STEEL, 0, y + (cfg.chop ? 0.75 : 0.55), fz - 0.25)); // kierownica
  if (cfg.fair) b.add(box(0.4, 0.4, 0.3, color, 0, y + 0.35, fz - 0.15));
  if (cfg.bags) { b.add(box(0.18, 0.3, 0.45, police ? POLICE_WHITE : 0x3f2a1e, -0.25, y + 0.05, rz + 0.25)); b.add(box(0.18, 0.3, 0.45, police ? POLICE_WHITE : 0x3f2a1e, 0.25, y + 0.05, rz + 0.25)); }
  if (police) {
    b.add(box(0.31, 0.1, 0.51, POLICE_BLUE, 0, y + 0.25, 0.15));
    const red = box(0.08, 0.08, 0.08, 0, -0.12, y + 0.75, rz + 0.1, new THREE.MeshBasicMaterial({ color: 0x7f1d1d }));
    const blue = box(0.08, 0.08, 0.08, 0, 0.12, y + 0.75, rz + 0.1, new THREE.MeshBasicMaterial({ color: 0x1e3a8a }));
    b.add(box(0.03, 0.5, 0.03, STEEL, 0, y + 0.5, rz + 0.1)); b.add(red, blue); u.lights.push(red, blue);
  }
  b.add(box(0.12, 0.08, 0.05, 0xfff7cc, 0, y + 0.45, fz + 0.05, mat(0xfff7cc, { emissive: 0x666633 })));
  u.seatY = y + 0.25;
}

function buildHeli(u, def, color, police) {
  const b = u.body;
  const main = police ? POLICE_WHITE : 0x111111;
  b.add(box(2.0, 1.7, 3.6, main, 0, 1.55, 0.4));                        // kabina
  b.add(box(1.8, 1.1, 1.2, GLASS, 0, 1.75, 2.0));                        // szyba
  b.add(box(0.5, 0.5, 4.5, main, 0, 1.9, -3.3));                         // belka ogonowa
  b.add(box(0.12, 1.2, 0.8, police ? POLICE_BLUE : 0x7f1d1d, 0, 2.5, -5.4)); // statecznik
  if (police) { b.add(box(2.02, 0.35, 3.0, POLICE_BLUE, 0, 1.2, 0.4)); }
  else { b.add(box(2.02, 0.12, 3.6, 0x7f1d1d, 0, 1.0, 0.4)); }
  for (const sx of [-0.9, 0.9]) { b.add(box(0.1, 0.1, 3.2, 0x333333, sx, 0.1, 0.4)); b.add(box(0.08, 0.6, 0.08, 0x333333, sx, 0.4, 1.2)); b.add(box(0.08, 0.6, 0.08, 0x333333, sx, 0.4, -0.4)); }
  const rotor = new THREE.Group(); rotor.position.set(0, 2.55, 0.4);
  rotor.add(box(9.5, 0.05, 0.3, 0x222222)); rotor.add(box(0.3, 0.05, 9.5, 0x222222)); rotor.add(cyl(0.2, 0.2, 0.3, 0x222222));
  b.add(rotor); u.rotor = rotor;
  const tail = new THREE.Group(); tail.position.set(0.3, 2.3, -5.5);
  tail.add(box(0.05, 1.6, 0.2, 0x222222)); b.add(tail); u.tail = tail;
  if (police) {
    const red = box(0.25, 0.15, 0.25, 0, -0.5, 2.45, -0.8, new THREE.MeshBasicMaterial({ color: 0x7f1d1d }));
    const blue = box(0.25, 0.15, 0.25, 0, 0.5, 2.45, -0.8, new THREE.MeshBasicMaterial({ color: 0x1e3a8a }));
    b.add(red, blue); u.lights.push(red, blue);
  }
  if (def.spotlight) {
    // stożek reflektora (przezroczysty), widoczny gdy helikopter leci
    const cone = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xfff3b0, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide }));
    cone.visible = false; b.add(cone); u.spot = cone;
    b.add(cyl(0.25, 0.3, 0.3, 0xfde68a, 0, 0.6, 2.1));
  }
}

// Animacja pojazdu: koła, koguty, wirniki, reflektor.
export function animateVehicle(obj, def, dt, t, st) {
  const u = obj.userData;
  const spin = (st.speed || 0) * dt;
  for (const w of u.wheels) w.rotation.x += spin / 0.35;
  if (u.lights.length) {
    const on = st.siren ? Math.floor(t * 6) % 2 : -1;
    u.lights[0].material.color.setHex(on === 0 ? 0xff2020 : 0x7f1d1d);
    u.lights[1].material.color.setHex(on === 1 ? 0x2060ff : 0x1e3a8a);
  }
  if (u.rotor) {
    const rpm = st.y > 0.2 || st.driven ? 25 : 2;
    u.rotor.rotation.y += rpm * dt; u.tail.rotation.x += rpm * 1.5 * dt;
  }
  if (u.spot) {
    u.spot.visible = st.y > 6;
    const h = st.y + 0.5;
    u.spot.scale.set(h * 0.32, h, h * 0.32); u.spot.position.set(0, -h / 2 + 0.6, 1.5);
  }
  u.body.rotation.z = st.lean || st.roll || 0;
  u.body.rotation.x = st.pitch || 0;
}
