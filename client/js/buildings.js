// v31: budynki. Fasady z materiałów PBR (textures.js → facadeMaps), partery ze sklepami, dachy z okapem i dachówką,
// gzymsy, pilastry, balkony, markizy, szyldy, kominy, okna dachowe, panele słoneczne i urządzenia na dachach.
// Bryły i kolizje są te same co wcześniej (dane z shared/map.js) – zmienia się tylko wygląd.
import * as THREE from 'three';
import { onBlock } from '/shared/townPlan.js';
import { WALL_T, DOOR_H } from '/shared/map.js';
import * as TX from './textures.js';
import { Geo, WHITE, TILE, Z4, gbox, cbox, slab, hb } from './geo.js';
import { lam, std, facadeMaterial } from './materials.js';
import { Reliefs, ReliefField, DOOR_COLORS } from './relief.js';
import { cityGarageShell } from './cityGarage.js';

const ROOF_COLORS = { // stonowane kolory dachówek, papy i blachy
  brick: [0x8c3b2c, 0x6f3227, 0x4d5259], plaster: [0xa8492f, 0x8a3a28, 0x5a4a42, 0x9c5a33, 0x4a5058], wood: [0x5f4030, 0x47524a, 0x7a4a2c],
  stone: [0x4c5563, 0x3f4650, 0x5d6874], office: [0x565b61], industrial: [0x8b9198],
};
const TRIMS = [0xf1eee7, 0x8f3d30, 0x3a424c, 0xb99a6c, 0x2f6b64, 0xc9b06a, 0xe6e6e2, 0x2b3f63];
const PLINTH = new THREE.Color(0x77756f), ROOF_TOP = new THREE.Color(0x8f9296), PROP_GREY = new THREE.Color(0xb9bec4), DARK = new THREE.Color(0x2f3237), SOFFIT = new THREE.Color(0xe7e1d5), PANEL = new THREE.Color(0x101c33), GLASSC = new THREE.Color(0x28404f);
function facadeStyle(b) {
  if (b.kind === 'wall') return 'wall';
  if (b.kind === 'hall' || b.kind === 'garage' || b.style === 'industrial') return 'industrial';
  if (b.kind === 'barn') return 'wood';
  return b.style || 'plaster';
}
// v46: wyższe otynkowane domy i część wysokich ceglanych w miastach to bloki z wielkiej płyty z kolorową elewacją
const BLOK_ACCENT = [0xd9793f, 0x4f8fb0, 0x6fa05a, 0xd8a838, 0xb5555a, 0x4a9a94, 0x8a77a8];
function isBlok(b) {
  if (b.kind !== 'house' || b.roof === 'gable' || b.townId == null) return false;
  return b.style === 'plaster' ? b.h >= 11 : b.style === 'brick' && b.h >= 15 && hb(b.id, 80) < 0.45;
}
const matCache = new Map();
function facade(style, variant) {
  const k = style + variant;
  if (!matCache.has(k)) matCache.set(k, facadeMaterial(TX.facadeMaps(style, variant), { glass: style !== 'wall', cols: style === 'office' && variant < 2 || style === 'industrial' ? 4 : 1 }));
  return matCache.get(k);
}
// Naturalniejsze kolory ścian: jaskrawe barwy z danych mapy są przygaszane i rozjaśniane.
function wallColor(b, style, out) {
  out.setHex(b.color); const hsl = {}; out.getHSL(hsl, THREE.SRGBColorSpace);
  const L = { office: [0.62, 0.86], blok: [0.84, 0.92], plaster: [0.72, 0.9], brick: [0.42, 0.62], wood: [0.5, 0.8], industrial: [0.6, 0.82], stone: [0.55, 0.75], wall: [0.6, 0.75] }[style] || [0.6, 0.85];
  return out.setHSL(hsl.h, Math.min(hsl.s, style === 'brick' ? 0.5 : style === 'office' ? 0.14 : 0.42), L[0] + (L[1] - L[0]) * hsl.l, THREE.SRGBColorSpace);
}
const SIDES = (x0, x1, z0, z1) => [[x0, z1, x1, z1, 0, 1], [x1, z1, x1, z0, 1, 0], [x1, z0, x0, z0, 0, -1], [x0, z0, x0, z1, -1, 0]];

// Malowanie bloku: ściana dzielona na kolumny okien i piętra; kolorowe pasy pionowe, cokół i ostatnie piętro, klatka schodowa z luksferami.
function blokPaint(b, col, G, W, balconies, variant) {
  const k = (q) => hb(b.id, q), acc = new THREE.Color(BLOK_ACCENT[Math.floor(k(81) * BLOK_ACCENT.length)]).lerp(col, 0.22), pale = acc.clone().lerp(col, 0.55), pat = Math.floor(k(82) * 4), stairs = G('blok:3');
  const side = G('blok:' + (balconies || variant === 2 ? 0 : variant)); // boczne ściany bez balustrad
  return (ax, az, bx, bz, y0, y1, front, tile, n, floors) => {
    const st = front ? -1 : Math.floor(n / 2), ux = (bx - ax) / n, uz = (bz - az) / n, f0 = y0 > b.y0 + 0.5 ? 1 : 0;
    for (let i = 0; i < n; i++) {
      const edge = i === 0 || i === n - 1, geo = i === st && n > 2 ? stairs : front ? W : side;
      const cAt = (f) => (geo === stairs ? acc : f === floors - 1 && pat !== 2 ? pale : pat === 0 ? (edge ? acc : col) : pat === 1 ? (i % 2 ? pale : col) : pat === 2 ? ((f + i) % 3 === 0 ? acc : (f + i) % 3 === 1 ? pale : col) : (f < 2 ? pale : i === 1 || i === n - 2 ? acc : col));
      for (let f = f0; f < floors;) { // sąsiednie piętra w tym samym kolorze = jeden czworokąt
        const c = cAt(f); let e = f + 1; while (e < floors && cAt(e) === c) e++;
        const a0 = f === f0 ? y0 : b.y0 + f * tile.h, a1 = e === floors ? y1 : b.y0 + e * tile.h;
        geo.wall(ax + ux * i, az + uz * i, ax + ux * (i + 1), az + uz * (i + 1), a0, a1, c, { vBase: b.y0, tile, u0: i * tile.w }); f = e;
      }
    }
  };
}

// Ściana z oknami: ta sama siatka co zwykle, a przy okazji lista okien do wypukłych ram (relief.js)
function reliefGeo(relief, key, owner = null) {
  const g = new Geo(), wall = g.wall; g.wall = (x0, z0, x1, z1, yb, yt, col, o = {}) => { wall.call(g, x0, z0, x1, z1, yb, yt, col, o); relief.wall(key, x0, z0, x1, z1, yb, yt, { ...o, tile: o.tile || TILE }, owner); };
  return g;
}
// rysunek drzwi z daleka jest dębowy; odcień zbliża go do koloru skrzydła z bliska
const DOOR_TINT = DOOR_COLORS.map((c) => { const q = new THREE.Color(c), o = new THREE.Color(DOOR_COLORS[0]); return new THREE.Color(Math.min(3, q.r / o.r), Math.min(4, q.g / o.g), Math.min(8, q.b / o.b)); });

export function buildBuildings(root, map) {
  const walls = new Map(); // "styl:wariant" albo "g:rodzaj parteru" -> Geo
  const tiles = new Geo(), sheet = new Geo(), flatG = new Geo(), doors = new Geo(), gables = new Map(), plinth = new Geo(), deco = new Geo(), gloss = new Geo(), signs = new Geo(), awn = new Geo();
  const relief = new Reliefs(); // v76: wypukłe okna i drzwi – każda ściana z oknami zgłasza swoje kafle
  const G = (key) => { if (!walls.has(key)) walls.set(key, reliefGeo(relief, key)); return walls.get(key); };
  const col = new THREE.Color(), rc = new THREE.Color(), enterables = [];
  const districtOf = (b) => map.sidewalks.find((s) => s.town === b.townId && onBlock(s, b.x, b.z))?.type;
  // v90: budynek przy skośnej ulicy rysuje się prosto, a potem to, co dołożył do wspólnych siatek, obraca się wokół jego środka
  const geos = () => [...walls.values(), ...gables.values(), tiles, sheet, flatG, doors, plinth, deco, gloss, signs, awn], fronts = (root.userData.shopFronts ||= []);
  const turned = (b, draw) => {
    const G0 = new Map(geos().map((g) => [g, g.p.length])), R0 = new Map([...relief.sets].map(([k, l]) => [k, l.length])), F0 = fronts.length; draw();
    const c = Math.cos(b.ry), s = Math.sin(b.ry), M = new THREE.Matrix4().makeTranslation(b.x, 0, b.z).multiply(new THREE.Matrix4().makeRotationY(b.ry)).multiply(new THREE.Matrix4().makeTranslation(-b.x, 0, -b.z)), m = new THREE.Matrix4();
    const at = (x, z) => [b.x + (x - b.x) * c + (z - b.z) * s, b.z - (x - b.x) * s + (z - b.z) * c];
    for (const g of geos()) for (let i = G0.get(g) || 0; i < g.p.length; i += 3) { [g.p[i], g.p[i + 2]] = at(g.p[i], g.p[i + 2]); const nx = g.n[i], nz = g.n[i + 2]; g.n[i] = nx * c + nz * s; g.n[i + 2] = nz * c - nx * s; }
    for (const [k, l] of relief.sets) for (let i = R0.get(k) || 0; i < l.length; i++) { const q = l[i]; [q.x, q.z] = at(q.x, q.z); m.fromArray(q.m).premultiply(M).toArray(q.m); }
    for (let i = F0; i < fronts.length; i++) { const q = fronts[i]; [q.x, q.z] = at(q.x, q.z); [q.fx, q.fz] = [q.fx * c + q.fz * s, q.fz * c - q.fx * s]; }
  };
  for (const b of map.buildings) if (b.ry) turned(b, () => drawBuilding(b)); else drawBuilding(b);
  function drawBuilding(b) {
    if (b.enter) { enterables.push(buildEnterable(root, map, b, relief)); return; }
    if (b.kind === 'cityGarage') { cityGarageShell(b, map.cityGarages.find((c) => c.buildingId === b.id), { G, deco, gloss, flatG }); return; } // v68
    const blok = isBlok(b), style = blok ? 'blok' : facadeStyle(b), R = (k) => hb(b.id, k), tc = new THREE.Color(TRIMS[Math.floor(R(2) * TRIMS.length)]);
    wallColor(b, style, col);
    const house = b.kind === 'house' || b.kind === 'farmhouse', flat = b.roof !== 'gable';
    const balconies = house && b.facing && flat && b.h >= 6.4 && (style === 'plaster' || style === 'brick' || blok) && R(4) < (blok ? 0.8 : 0.55);
    const variant = style === 'office' ? Math.floor(R(1) * 3) : house && style !== 'industrial' ? Math.floor(R(1) * 4) : 0;
    const x0 = b.x - b.w / 2, x1 = b.x + b.w / 2, z0 = b.z - b.d / 2, z1 = b.z + b.d / 2;
    const yb = b.y0 - (b.townId == null ? 1.5 : 0.05), yt = b.y0 + b.h;
    const floors = b.kind === 'wall' ? 1 : Math.max(1, Math.round(b.h / TILE.h)), fh = b.h / floors;
    const front = b.kind === 'pawn' ? 'pawn' : ['shop', 'store', 'fuelShop'].includes(b.kind) ? 'shop' : null;
    const town = house && b.facing && floors >= 2 && style !== 'wood' && districtOf(b) === 'downtown';
    const ground = front || (town ? (style === 'office' && R(40) < 0.6 ? 'lobby' : 'shop' + Math.floor(R(41) * 3)) : null);
    const W = G(`${style}:${balconies ? 2 : variant}`), paint = blok ? blokPaint(b, col, G, W, balconies, variant) : null;
    for (const [ax, az, bx, bz, fx, fz] of SIDES(x0, x1, z0, z1)) {
      const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / TILE.w)), tile = { w: len / n, h: fh };
      const isFront = b.facing && fx === b.facing[0] && fz === b.facing[1];
      if (ground && isFront && len > 5) {
        const ng = Math.max(1, Math.round(len / 8)); fronts.push({ x: (ax + bx) / 2, z: (az + bz) / 2, y: b.y0, fx, fz, len, hue: b.id }); // v83: światło witryn na chodniku
        G('g:' + ground).wall(ax, az, bx, bz, b.y0 - 0.05, b.y0 + fh, col, { vBase: b.y0, tile: { w: len / ng, h: fh } });
        if (floors > 1) if (paint) paint(ax, az, bx, bz, b.y0 + fh, yt, isFront, tile, n, floors); else W.wall(ax, az, bx, bz, b.y0 + fh, yt, col, { vBase: b.y0, tile });
        const ux = (bx - ax) / len, uz = (bz - az) / len, P = (a, o, y) => [ax + ux * a + fx * o, y, az + uz * a + fz * o];
        // gzyms nad parterem, szyld i markiza
        cboxAlong(deco, P(len / 2, 0.12, 0), ux, len, 0.3, b.y0 + fh - 0.16, 0.22, ground === 'lobby' ? PROP_GREY : tc);
        if (ground !== 'lobby') for (let k = 0; k < ng; k++) {
          const a0 = (len / ng) * k, sw = len / ng, c = a0 + sw / 2, y = b.y0 + fh * 0.915, sh = fh * 0.075;
          if (!front) { const q = Math.floor(hb(b.id, 50 + k) * 16), u0 = (q % 2) / 2, v1 = 1 - Math.floor(q / 2) / 8, hw = Math.min(1.9, sw * 0.24); signs.quad(P(c - hw, 0.06, y - sh * 1.9), P(c + hw, 0.06, y - sh * 1.9), P(c + hw, 0.06, y + sh * 1.1), P(c - hw, 0.06, y + sh * 1.1), [fx, 0, fz], [[u0, v1 - 1 / 8], [u0 + 0.5, v1 - 1 / 8], [u0 + 0.5, v1], [u0, v1]], WHITE); }
          if (hb(b.id, 60 + k) < 0.6 || front) for (const m of [0.195, 0.805]) { // pasiaste markizy nad witrynami
            const w0 = c - sw / 2 + sw * m - sw * 0.19, wd = sw * 0.38, st = 6, yh = b.y0 + fh * 0.83;
            for (let i = 0; i < st; i++) { const p0 = w0 + wd * i / st, p1 = w0 + wd * (i + 1) / st, cc = i % 2 ? WHITE : tc; slab(awn, awn, [P(p0, 1.15, yh - 0.55), P(p1, 1.15, yh - 0.55), P(p1, 0.05, yh), P(p0, 0.05, yh)], Z4, cc, cc, 0.04); awn.quad(P(p0, 1.15, yh - 0.77), P(p1, 1.15, yh - 0.77), P(p1, 1.15, yh - 0.55), P(p0, 1.15, yh - 0.55), [fx, 0, fz], Z4, cc); }
          }
        }
      } else {
        if (paint) paint(ax, az, bx, bz, yb, yt, isFront, tile, n, floors); else W.wall(ax, az, bx, bz, yb, yt, col, { vBase: b.y0, tile });
        // drzwi na granicy dwóch kafli (między oknami)
        if (isFront && b.kind !== 'wall' && b.kind !== 'hall' && len > 3) {
          const a = tile.w * Math.max(n > 1 ? 1 : 0.5, Math.round(n / 2)), ux = (bx - ax) / len, uz = (bz - az) / len, P = (q, o, y) => [ax + ux * q + fx * o, y, az + uz * q + fz * o], hw = 0.6, y = b.y0 + 0.16, dk = Math.floor(R(44) * DOOR_COLORS.length);
          doors.quad(P(a - hw, 0.07, y), P(a + hw, 0.07, y), P(a + hw, 0.07, y + 2.3), P(a - hw, 0.07, y + 2.3), [fx, 0, fz], [[0, 0], [1, 0], [1, 1], [0, 1]], DOOR_TINT[dk]);
          const dp = P(a - hw, 0.12, y); relief.put('door:' + dk, dp[0], dp[1], dp[2], ux, uz, hw * 2, 2.3);
          for (const q of [-hw - 0.08, hw + 0.08]) cboxAlong(deco, P(a + q, 0.06, 0), ux, 0.16, 0.36, y, 2.38, SOFFIT);
          cboxAlong(deco, P(a, 0.06, 0), ux, 1.52, 0.38, y + 2.3, 0.16, SOFFIT); cboxAlong(deco, P(a, 0.5, 0), ux, 1.9, 1.0, b.y0, 0.16, PLINTH);
          if (house) { const yh = y + 2.95; slab(deco, deco, [P(a - 1.05, 1.15, yh - 0.3), P(a + 1.05, 1.15, yh - 0.3), P(a + 1.05, 0.02, yh), P(a - 1.05, 0.02, yh)], Z4, tc, SOFFIT, 0.09); }
        }
      }
    }
    if (b.kind !== 'wall' && b.kind !== 'hall') { // cokół
      const o = 0.07, yp = b.y0 + 0.5;
      for (const [ax, az, bx, bz, fx, fz] of SIDES(x0 - o, x1 + o, z0 - o, z1 + o)) { if (ground && fx === b.facing[0] && fz === b.facing[1]) continue; plinth.wall(ax, az, bx, bz, yb, yp, PLINTH); plinth.quad([ax, yp, az], [bx, yp, bz], [bx - fx * o, yp, bz - fz * o], [ax - fx * o, yp, az - fz * o], [0, 1, 0], Z4, PLINTH); }
    }
    const rcols = ROOF_COLORS[style] || ROOF_COLORS.plaster;
    rc.setHex(rcols[b.id % rcols.length]);
    if (flat) flatRoof(b, { style, house, col, tc, x0, x1, z0, z1, yt, floors, fh, W, R, deco, flatG, gloss, sheet });
    else if (R(21) < 0.4 && Math.abs(b.w - b.d) < Math.min(b.w, b.d) * 0.9 && b.kind !== 'barn') hipRoof(tiles, deco, b, x0, x1, z0, z1, yt, rc);
    else gableRoof(b, { col, rc: rc.clone(), x0, x1, z0, z1, yt, R, roof: b.kind === 'barn' ? sheet : tiles, deco, gloss, wall: (() => { if (!gables.has(style)) gables.set(style, new Geo()); return gables.get(style); })() });
    // narożniki (boniowanie / listwy)
    if (house && (style === 'brick' || style === 'plaster' || style === 'wood') && R(25) < 0.6) {
      const c = style === 'wood' ? SOFFIT : style === 'brick' ? new THREE.Color(0xcfc8bb) : tc, o = 0.07, w = style === 'wood' ? 0.2 : 0.42;
      for (const [px, sx] of [[x0, 1], [x1, -1]]) for (const [pz, sz] of [[z0, 1], [z1, -1]]) gbox(deco, Math.min(px - sx * o, px + sx * w), Math.max(px - sx * o, px + sx * w), ground ? b.y0 + fh : b.y0, yt, Math.min(pz - sz * o, pz + sz * w), Math.max(pz - sz * o, pz + sz * w), c);
    }
    if (balconies) { // balkony dokładnie pod oknami frontu
      const [fx, fz] = b.facing, [ax, az, bx, bz] = SIDES(x0, x1, z0, z1).find((s) => s[4] === fx && s[5] === fz), len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / TILE.w)), ux = (bx - ax) / len, uz = (bz - az) / len;
      const rail = R(23) < 0.5 ? DARK : tc;
      for (let f = 1; f < floors; f++) for (let i = 0; i < n; i++) {
        if (hb(b.id, 70 + i) < 0.25) continue;
        const a = (i + 0.5) * len / n, y = b.y0 + f * fh, P = (q, o) => [ax + ux * q + fx * o, 0, az + uz * q + fz * o];
        cboxAlong(deco, P(a, 0.6), ux, 2.8, 1.2, y - 0.08, 0.16, SOFFIT, true);
        cboxAlong(deco, P(a, 1.16), ux, 2.8, 0.06, y + 0.98, 0.07, rail); cboxAlong(deco, P(a, 1.16), ux, 2.8, 0.04, y + 0.14, 0.05, rail);
        for (const e of [-1.37, 1.37]) { cboxAlong(deco, P(a + e, 0.6), ux, 0.05, 1.16, y + 0.98, 0.07, rail); }
        if (R(26) < 0.5) for (let k = -6; k <= 6; k++) cboxAlong(deco, P(a + k * 0.228, 1.16), ux, 0.035, 0.035, y + 0.1, 0.9, rail);
        else { cboxAlong(gloss, P(a, 1.16), ux, 2.7, 0.03, y + 0.2, 0.76, GLASSC); }
        if (hb(b.id, 90 + i * 7 + f) < 0.35) { cboxAlong(deco, P(a, 1.27), ux, 1.6, 0.22, y + 0.72, 0.2, new THREE.Color(0x6b4a34)); const at = (q, o, h, r, col) => { const p = P(a + q, o); tuft(deco, p[0], y + h, p[2], r, col, q * 9 + i + f); }, pc = FLOWER[(b.id + i + f) % FLOWER.length]; for (let k = -2; k <= 2; k++) at(k * 0.31, 1.27 + (k & 1 ? 0.03 : -0.03), 0.99, 0.19, LEAFY[(k + 2) % 2]); for (let k = -3; k <= 3; k++) at(k * 0.22 + 0.04, 1.33 + (k & 1 ? 0.05 : -0.05), 1.09 + (k & 1 ? 0.05 : -0.03), 0.075, pc); } // skrzynki z kwiatami
      }
    }
  }
  const solid = (geo, m, cast = true) => { if (geo.empty) return; const mesh = new THREE.Mesh(geo.build(), m); mesh.castShadow = cast; mesh.receiveShadow = true; root.add(mesh); return mesh; };
  const overlay = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 };
  for (const [key, geo] of walls) {
    const [s, v] = key.split(':');
    solid(geo, s === 'g' ? facadeMaterial(TX.groundMaps(v), { glass: true, cols: 2 }) : facade(s, +v));
  }
  const rt = TX.roofTileMaps();
  solid(tiles, std({ map: rt.map, normalMap: rt.normal, roughness: 0.8 }));
  solid(sheet, facade('industrial', 1));
  solid(flatG, lam({ map: TX.roofFlatTexture() }));
  for (const [s, g] of gables) solid(g, facade(s === 'stone' || s === 'brick' ? 'gable-' + s : 'gable-' + s, 0));
  solid(plinth, lam()); solid(deco, lam());
  solid(gloss, std({ roughness: 0.12, metalness: 0.75 }), false);
  solid(awn, lam({ side: THREE.DoubleSide }));
  const rm = lam(); for (const [key, list] of relief.sets) (root.userData.reliefs ||= []).push(new ReliefField(root, list, key, rm));
  if (!signs.empty) root.add(new THREE.Mesh(signs.build(), lam({ map: TX.signAtlas(), ...overlay })));
  if (!doors.empty) root.add(new THREE.Mesh(doors.build(), lam({ map: TX.doorTexture(), ...overlay })));
  return enterables;
}
// klocek ustawiony wzdłuż ściany: środek P (x,z), kierunek ux (1/0 – wzdłuż X albo Z), L – długość, T – grubość
function cboxAlong(geo, P, ux, L, T, y, h, c, bottom = false) { const ax = Math.abs(ux) > 0.5; cbox(geo, P[0], y, P[2], ax ? L : T, h, ax ? T : L, c, bottom); }

// ------------------------------------------------------------------ dachy
function flatRoof(b, { style, house, col, tc, x0, x1, z0, z1, yt, floors, fh, W, R, deco, flatG, gloss, sheet }) {
  if (b.kind === 'wall') { gbox(deco, x0 - 0.08, x1 + 0.08, yt - 0.02, yt + 0.16, z0 - 0.08, z1 + 0.08, new THREE.Color(0xa9a59c)); return; }
  const para = 0.6, S = 6, uvq = (a0, a1, b0, b1) => [[a0 / S, b1 / S], [a1 / S, b1 / S], [a1 / S, b0 / S], [a0 / S, b0 / S]];
  flatG.quad([x0, yt, z1], [x1, yt, z1], [x1, yt, z0], [x0, yt, z0], [0, 1, 0], uvq(x0, x1, z0, z1), ROOF_TOP);
  // attyka z obróbką blacharską i gzymsem (dwa uskoki)
  const band = (o, i, ya, yh, c) => { gbox(deco, x0 - o, x1 + o, ya, yh, z1 - i, z1 + o, c, true); gbox(deco, x0 - o, x1 + o, ya, yh, z0 - o, z0 + i, c, true); gbox(deco, x0 - o, x0 + i, ya, yh, z0 + i, z1 - i, c, true); gbox(deco, x1 - i, x1 + o, ya, yh, z0 + i, z1 - i, c, true); };
  const metal = style === 'industrial', wallc = metal || style === 'office' ? col : tc;
  band(0.02, 0.25, yt - 0.02, yt + para, wallc.clone().lerp(WHITE, 0.1));
  if (b.kind === 'tower') { // v19: wieżowiec z lądowiskiem – pilastry i gzyms, dach pusty (lądowisko: prop roofPad)
    band(0.3, 0.25, yt, yt + para, tc);
    for (let y = b.y0 + fh * 5; y < yt - 4; y += fh * 5) gbox(deco, x0 - 0.12, x1 + 0.12, y - 0.25, y + 0.25, z0 - 0.12, z1 + 0.12, tc);
    for (const [px, pz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) gbox(deco, px - 0.6, px + 0.6, b.y0, yt, pz - 0.6, pz + 0.6, tc);
    return;
  }
  if (!metal) { band(0.32, 0.25, yt + para - 0.2, yt + para, SOFFIT); if (style !== 'office') band(0.18, 0.1, yt - 0.12, yt + 0.06, SOFFIT); } else band(0.1, 0.25, yt + para - 0.12, yt + para, PROP_GREY);
  if (house && style !== 'office' && style !== 'wood' && R(6) < 0.5) for (let f = 1; f < floors; f++) { const y = b.y0 + f * fh; gbox(deco, x0 - 0.07, x1 + 0.07, y - 0.1, y + 0.08, z0 - 0.07, z1 + 0.07, SOFFIT, true); }
  let top = yt, sx0 = x0, sx1 = x1, sz0 = z0, sz1 = z1;
  if (b.h >= 12 && b.kind !== 'hall' && R(7) < 0.45) { // cofnięta kondygnacja
    const k = 0.16 + R(8) * 0.1, nf = 1 + Math.floor(R(9) * 2), hh = fh * nf;
    sx0 = x0 + b.w * k; sx1 = x1 - b.w * k; sz0 = z0 + b.d * k; sz1 = z1 - b.d * k;
    for (const [ax, az, bx, bz] of SIDES(sx0, sx1, sz0, sz1)) { const len = Math.hypot(bx - ax, bz - az); W.wall(ax, az, bx, bz, yt, yt + hh, col, { vBase: yt, tile: { w: len / Math.max(1, Math.round(len / TILE.w)), h: fh } }); }
    top = yt + hh; flatG.quad([sx0, top, sz1], [sx1, top, sz1], [sx1, top, sz0], [sx0, top, sz0], [0, 1, 0], uvq(sx0, sx1, sz0, sz1), ROOF_TOP);
    gbox(deco, sx0 - 0.3, sx1 + 0.3, top - 0.12, top + 0.12, sz0 - 0.3, sz1 + 0.3, SOFFIT, true);
    top += 0.12;
  }
  const cx = (sx0 + sx1) / 2, cz = (sz0 + sz1) / 2, rw = (sx1 - sx0) / 2 - 1.4, rd = (sz1 - sz0) / 2 - 1.4;
  if (rw < 0.8 || rd < 0.8) return;
  if (metal) { // hala: świetliki i wentylatory
    for (let x = sx0 + 3; x < sx1 - 3; x += 6) { cbox(deco, x, top, cz, 1.7, 0.4, rd * 1.5, PROP_GREY); cbox(gloss, x, top + 0.4, cz, 1.5, 0.08, rd * 1.46, GLASSC); }
    for (let k = 0; k < 3; k++) { const x = cx + (R(30 + k) - 0.5) * 2 * rw, z = cz + (k % 2 ? 1 : -1) * rd * 0.92; cbox(deco, x, top, z, 1.0, 0.7, 1.0, PROP_GREY); cbox(deco, x, top + 0.7, z, 1.25, 0.14, 1.25, DARK); }
    return;
  }
  const n = 1 + Math.floor(R(10) * 3);
  for (let i = 0; i < n; i++) { // klimatyzatory
    const x = cx + (R(11 + i) - 0.5) * 2 * rw, z = cz + (R(15 + i) - 0.5) * 2 * rd;
    cbox(deco, x, top + 0.12, z, 1.5, 0.95, 1.1, PROP_GREY); cbox(deco, x, top, z, 1.3, 0.12, 0.9, DARK); cbox(deco, x, top + 1.07, z, 0.8, 0.06, 0.8, DARK); cbox(deco, x, top + 0.3, z + 0.555, 1.2, 0.6, 0.02, DARK);
  }
  if (rw > 2.4 && rd > 2.4 && R(27) < 0.6) { // wyjście na dach
    const x = cx - rw * 0.45, z = cz - rd * 0.45; cbox(deco, x, top, z, 2.6, 2.4, 2.4, wallc.clone().lerp(WHITE, 0.25)); cbox(deco, x, top + 2.4, z, 2.9, 0.16, 2.7, DARK, true); cbox(deco, x, top, z + 1.21, 0.95, 2, 0.05, DARK);
  }
  if (rw > 2 && rd > 1.6 && R(28) < 0.3) for (let r = 0; r < 2; r++) for (let k = -1; k <= 1; k++) { // panele słoneczne
    const x = cx + rw * 0.35 + k * 1.1, z = cz + rd * 0.3 + r * 1.5; if (x + 0.6 > sx1 - 0.4 || z + 0.7 > sz1 - 0.4) continue;
    slab(gloss, deco, [[x - 0.5, top + 0.2, z + 0.6], [x + 0.5, top + 0.2, z + 0.6], [x + 0.5, top + 0.75, z - 0.5], [x - 0.5, top + 0.75, z - 0.5]], Z4, PANEL, PROP_GREY, 0.06);
  }
  if (R(19) < 0.25) { const tx = cx - rw * 0.5, tz = cz + rd * 0.4, wd = new THREE.Color(0x7a5a3c); for (const [a, c] of [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]]) cbox(deco, tx + a, top, tz + c, 0.14, 1.6, 0.14, DARK); prism(deco, tx, tz, 1.15, top + 1.6, top + 3.5, 10, wd); prism(deco, tx, tz, 1.25, top + 3.5, top + 4.2, 10, DARK, 0.05); }
  if (b.h >= 18 && R(20) < 0.6) { const ax = cx + rw * 0.4, az = cz - rd * 0.4; cbox(deco, ax, top, az, 0.16, 6, 0.16, DARK); for (const y of [2.5, 4]) cbox(deco, ax, top + y, az, 1.3, 0.07, 0.07, DARK); cbox(deco, ax, top + 6, az, 0.3, 0.3, 0.3, new THREE.Color(0xd23b3b)); }
}
// graniastosłup (zbiorniki, rury); r1 – promień góry
function prism(geo, x, z, r, y0, y1, n, c, r1 = r) {
  for (let k = 0; k < n; k++) {
    const a = k / n * 6.2832, b = (k + 1) / n * 6.2832, p = (q, R, y) => [x + Math.cos(q) * R, y, z + Math.sin(q) * R], m = (a + b) / 2;
    geo.quad(p(b, r, y0), p(a, r, y0), p(a, r1, y1), p(b, r1, y1), [Math.cos(m), (r - r1) / (y1 - y0), Math.sin(m)], Z4, c); geo.tri(p(b, r1, y1), p(a, r1, y1), [x, y1, z], [0, 1, 0], Z4, c);
  }
}
function gableRoof(b, { col, rc, x0, x1, z0, z1, yt, R, roof, deco, gloss, wall }) {
  const alongX = b.roofAxis !== 'z', o = 0.55, half = (alongX ? b.d : b.w) / 2, rh = Math.min(b.w, b.d) * 0.38, ry = yt + rh + 0.12, k = rh / half, sy = yt + 0.12 - o * k, sl = Math.hypot(half + o, rh + o * k);
  const a0 = (alongX ? x0 : z0) - o, a1 = (alongX ? x1 : z1) + o, c = alongX ? b.z : b.x;
  const P = (a, q, y) => (alongX ? [a, y, c + q] : [c + q, y, a]), T = roof === deco ? 1 : 3, uv = [[a0 / T, 0], [a1 / T, 0], [a1 / T, sl / T], [a0 / T, sl / T]], uvR = [uv[1], uv[0], uv[3], uv[2]];
  const f = alongX ? 1 : -1; // orientacja trójkątów dla obu osi
  const S1 = [P(a0, f * (half + o), sy), P(a1, f * (half + o), sy), P(a1, 0, ry), P(a0, 0, ry)], S2 = [P(a1, -f * (half + o), sy), P(a0, -f * (half + o), sy), P(a0, 0, ry), P(a1, 0, ry)];
  slab(roof, deco, S1, uv, rc, SOFFIT, 0.2); slab(roof, deco, S2, uvR, rc, SOFFIT, 0.2);
  // gąsior na kalenicy i rynny
  const rcD = rc.clone().multiplyScalar(0.75), L = a1 - a0, m = (a0 + a1) / 2, bar = (q, y, w, h, cc) => { const p = P(m, q, y); cbox(deco, p[0], y, p[2], alongX ? L : w, h, alongX ? w : L, cc, true); };
  bar(0, ry - 0.06, 0.34, 0.16, rcD); for (const s of [-1, 1]) bar(s * (half + o + 0.06), sy - 0.2, 0.14, 0.13, PROP_GREY);
  // szczyty w materiale ściany
  const g0 = alongX ? x0 : z0, g1 = alongX ? x1 : z1, uvT = [[-half / 4, 0], [half / 4, 0], [0, rh / 3.2]];
  const tri = (a, s) => { const n = alongX ? [s, 0, 0] : [0, 0, s], w = alongX ? -s : s; wall.tri(P(a, -w * half, yt), P(a, w * half, yt), P(a, 0, yt + rh), n, uvT, col); };
  tri(g1, 1); tri(g0, -1);
  if (rh > 1.6 && b.kind !== 'barn') for (const [a, s] of [[g1, 1], [g0, -1]]) { // okrągłe / kwadratowe okienko strychowe
    const p = P(a + s * 0.04, 0, 0), y = yt + rh * 0.28; cbox(deco, p[0], y - 0.08, p[2], alongX ? 0.1 : 1.0, 1.0, alongX ? 1.0 : 0.1, SOFFIT, true); cbox(gloss, p[0], y, p[2], alongX ? 0.16 : 0.8, 0.84, alongX ? 0.8 : 0.16, GLASSC);
  }
  if (b.kind === 'barn') return;
  if (R(22) < 0.75) { // komin z czapą
    const p = P(g0 + (g1 - g0) * (0.22 + R(31) * 0.5), half * 0.35 * (R(32) < 0.5 ? 1 : -1), 0); cbox(deco, p[0], yt, p[2], 0.75, rh + 1.0, 0.75, new THREE.Color(0x7a3f31)); cbox(deco, p[0], yt + rh + 1.0, p[2], 0.95, 0.14, 0.95, PROP_GREY, true); cbox(deco, p[0], yt + rh + 1.14, p[2], 0.36, 0.3, 0.36, DARK);
  }
  // okna połaciowe albo panele słoneczne na połaci
  const onSlope = (s, a, t0, t1, w, cc, geo, trim) => { const q = (t) => s * (half + o) * (1 - t), y = (t) => sy + (ry - sy) * t + 0.09, u = [P(a - w / 2, q(t0), y(t0)), P(a + w / 2, q(t0), y(t0)), P(a + w / 2, q(t1), y(t1)), P(a - w / 2, q(t1), y(t1))]; if (s * f < 0) { [u[0], u[1]] = [u[1], u[0]]; [u[2], u[3]] = [u[3], u[2]]; } slab(geo, deco, u, Z4, cc, trim, 0.12); };
  const s = R(33) < 0.5 ? 1 : -1;
  if (R(34) < 0.4) for (let a = g0 + 1.8; a < g1 - 1.2; a += 3.1) onSlope(s, a, 0.38, 0.62, 0.95, GLASSC, gloss, DARK);
  else if (R(34) > 0.78) for (let i = 0; i < Math.min(5, Math.floor((g1 - g0 - 1.6) / 1.08)); i++) for (const t of [0.3, 0.56]) onSlope(-s, g0 + 1.4 + i * 1.08, t, t + 0.24, 1.0, PANEL, gloss, PROP_GREY);
}
// Dach kopertowy (cztery połacie)
// v75: kępka zieleni albo kwiat w skrzynce balkonowej – nieregularny ośmiościan zamiast kostki
const LEAFY = [new THREE.Color(0x3f7033), new THREE.Color(0x558541)], FLOWER = [0xc8324e, 0xe0a030, 0xe8e2ee, 0x9a55c4].map((c) => new THREE.Color(c));
function tuft(geo, x, y, z, r, col, sd) {
  const h = (k) => { const v = Math.sin(sd * 12.9 + k * 78.2) * 43758.5; return v - Math.floor(v); }, ring = [0, 1, 2, 3].map((k) => { const a = k * 1.571 + h(9), q = r * (0.8 + 0.45 * h(k)); return [x + Math.cos(a) * q, y + (h(k + 4) - 0.5) * r * 0.5, z + Math.sin(a) * q]; });
  const T = [x, y + r * (0.8 + 0.4 * h(8)), z], B = [x, y - r * 0.7, z], up = (p, q) => { const n = [(p[0] + q[0]) / 2 - x, r * 0.9, (p[2] + q[2]) / 2 - z], l = Math.hypot(...n); return n.map((v) => v / l); };
  for (let k = 0; k < 4; k++) { const p = ring[k], q = ring[(k + 1) % 4], n = up(p, q); geo.tri(q, p, T, n, Z4, col); geo.tri(p, q, B, n, Z4, col); }
}
function hipRoof(geo, deco, b, x0, x1, z0, z1, yt, rc) {
  const o = 0.55, ax0 = x0 - o, ax1 = x1 + o, az0 = z0 - o, az1 = z1 + o, rh = Math.min(b.w, b.d) * 0.4, ry = yt + rh, inset = Math.min(b.w, b.d) / 2 + o, sy = yt - 0.02;
  const wx = b.w >= b.d, r0 = wx ? [Math.min(b.x, ax0 + inset), ry, b.z] : [b.x, ry, Math.min(b.z, az0 + inset)], r1 = wx ? [Math.max(b.x, ax1 - inset), ry, b.z] : [b.x, ry, Math.max(b.z, az1 - inset)];
  const A = [ax0, sy, az1], B = [ax1, sy, az1], C = [ax1, sy, az0], D = [ax0, sy, az0], sl = Math.hypot(inset, rh) / 3;
  const uX = (p, up) => [p[0] / 3, up ? sl : 0], uZ = (p, up) => [p[2] / 3, up ? sl : 0], c = rc.clone(), S = (pts, U, ups) => slab(geo, deco, pts, pts.map((p, i) => U(p, ups[i])), c, SOFFIT, 0.18);
  if (wx) { S([A, B, r1, r0], uX, [0, 0, 1, 1]); S([C, D, r0, r1], uX, [0, 0, 1, 1]); S([B, C, r1], uZ, [0, 0, 1]); S([D, A, r0], uZ, [0, 0, 1]); }
  else { S([B, C, r0, r1], uZ, [0, 0, 1, 1]); S([D, A, r1, r0], uZ, [0, 0, 1, 1]); S([A, B, r1], uX, [0, 0, 1]); S([C, D, r0], uX, [0, 0, 1]); }
  for (const [q, w, d] of [[[b.x, az1 + 0.06], b.w + 2 * o, 0.14], [[b.x, az0 - 0.06], b.w + 2 * o, 0.14], [[ax0 - 0.06, b.z], 0.14, b.d + 2 * o], [[ax1 + 0.06, b.z], 0.14, b.d + 2 * o]]) cbox(deco, q[0], sy - 0.2, q[1], w, 0.13, d, PROP_GREY, true);
  if (hb(b.id, 22) < 0.7) { const x = b.x + b.w * 0.18, z = b.z + b.d * 0.12; cbox(deco, x, yt, z, 0.75, rh + 0.7, 0.75, new THREE.Color(0x7a3f31)); cbox(deco, x, yt + rh + 0.7, z, 0.95, 0.14, 0.95, PROP_GREY, true); }
}
function parapet(geo, x0, x1, z0, z1, yt, para) {
  const i = 0.25, pc = new THREE.Color(0x9a9a9a);
  geo.wall(x1 - i, z1 - i, x0 + i, z1 - i, yt, yt + para, pc); geo.wall(x0 + i, z1 - i, x0 + i, z0 + i, yt, yt + para, pc);
  geo.wall(x0 + i, z0 + i, x1 - i, z0 + i, yt, yt + para, pc); geo.wall(x1 - i, z0 + i, x1 - i, z1 - i, yt, yt + para, pc);
  const yp = yt + para, cap = new THREE.Color(0xc9c6bf), u = [[0, 0], [1, 0], [1, 0.1], [0, 0.1]];
  geo.quad([x0, yp, z1], [x1, yp, z1], [x1 - i, yp, z1 - i], [x0 + i, yp, z1 - i], [0, 1, 0], u, cap);
  geo.quad([x1, yp, z0], [x0, yp, z0], [x0 + i, yp, z0 + i], [x1 - i, yp, z0 + i], [0, 1, 0], u, cap);
  geo.quad([x1, yp, z1], [x1, yp, z0], [x1 - i, yp, z0 + i], [x1 - i, yp, z1 - i], [0, 1, 0], u, cap);
  geo.quad([x0, yp, z0], [x0, yp, z1], [x0 + i, yp, z1 - i], [x0 + i, yp, z0 + i], [0, 1, 0], u, cap);
}

// ------------------------------------------------------------------ budynki z wnętrzem
// Ściany z otworami drzwi (z obu stron), podłoga, meble. Część nad sufitem (wyższe piętra
// i dach) jest osobną siatką, którą gra chowa, gdy gracz jest w środku – widać wtedy wnętrze.
const SHOP_KINDS = ['pawn', 'shop', 'fuelShop', 'store', 'gunShop'];
// v35: witryny – prawdziwe okna w ścianie frontowej (widać wnętrze z ulicy i ulicę ze środka). Kolizja ściany zostaje.
export function shopPanes(b, w) {
  if (w.win) return w.win.map((q) => ({ a0: q.c - q.w / 2, a1: q.c + q.w / 2, y0: q.y0, y1: q.y1 })).sort((p, q) => p.a0 - q.a0); // v40: okna baz
  if (!SHOP_KINDS.includes(b.kind) || w.kind !== 'outer' || !w.gaps.length) return [];
  const out = []; let a = w.a0;
  for (const g of [...w.gaps, { c: w.a1 + 1, w: 2 }]) { const e = g.c - g.w / 2; if (e - a > 1.6) out.push({ a0: a + 0.55, a1: e - 0.35, y0: 0.75, y1: 2.75 }); a = g.c + g.w / 2; }
  return out.filter((p) => p.a1 - p.a0 > 0.6);
}
function buildEnterable(root, map, b, relief) {
  const T = WALL_T, E = b.enter, y0 = b.y0, yc = y0 + E.ceil, yt = y0 + b.h;
  const style = facadeStyle(b);
  const ext = wallColor(b, style, new THREE.Color()), inn = new THREE.Color(E.inner), cap = new THREE.Color(0xd6d3cd);
  const group = new THREE.Group(), upper = new THREE.Group(), winKey = `${style}:${b.kind === 'tower' ? 1 : 0}`;
  const shell = new Geo(), wallG = reliefGeo(relief, winKey, group), plainG = new Geo(), up = new Geo(), upWall = reliefGeo(relief, winKey, upper), bars = new Geo(), glass = new Geo();
  const floors = Math.max(1, Math.round(b.h / TILE.h));
  const salon = !!b.salon; // v50: salon samochodowy – gładkie ściany, ciemne ramy; pas z napisem, dach i daszek rysuje salon.js
  const frameC = new THREE.Color(salon ? 0x20242b : b.kind === 'hq' ? 0x1f3557 : b.kind === 'hideout' ? 0x33231a : TRIMS[Math.floor(hb(b.id, 2) * TRIMS.length)]);
  const shop = SHOP_KINDS.includes(b.kind), based = b.storey != null; // v40: baza = parter (storey 0) + piętro (storey 1)
  const st = based ? map.storeys.find((q) => q.base.mainId === b.id || q.base.upId === b.id) : null, H0 = st && st.stairs;
  // pionowy prostokąt w płaszczyźnie ściany; n = znak normalnej (na zewnątrz płaszczyzny)
  const vrect = (geo, alongX, a0, a1, plane, ya, yb, n, c, opt) => {
    if (a1 - a0 < 1e-3 || yb - ya < 1e-3) return;
    if (alongX) n > 0 ? geo.wall(a0, plane, a1, plane, ya, yb, c, opt) : geo.wall(a1, plane, a0, plane, ya, yb, c, opt);
    else n > 0 ? geo.wall(plane, a1, plane, a0, ya, yb, c, opt) : geo.wall(plane, a0, plane, a1, ya, yb, c, opt);
  };
  // ścianka prostopadła (ościeże) w punkcie a, między płaszczyznami p0..p1, normalna wzdłuż ściany (n)
  const jamb = (geo, alongX, a, p0, p1, ya, yb, n, c) => {
    if (alongX) n > 0 ? geo.wall(a, p1, a, p0, ya, yb, c) : geo.wall(a, p0, a, p1, ya, yb, c);
    else n > 0 ? geo.wall(p0, a, p1, a, ya, yb, c) : geo.wall(p1, a, p0, a, ya, yb, c);
  };
  const hrect = (geo, alongX, a0, a1, p0, p1, y, up1, c) => {
    const [xa, xb, za, zb] = alongX ? [a0, a1, p0, p1] : [p0, p1, a0, a1];
    const z4 = [[0, 0], [0, 0], [0, 0], [0, 0]];
    if (up1) geo.quad([xa, y, zb], [xb, y, zb], [xb, y, za], [xa, y, za], [0, 1, 0], z4, c);
    else geo.quad([xa, y, za], [xb, y, za], [xb, y, zb], [xa, y, zb], [0, -1, 0], z4, c);
  };
  const pieces = (w) => { const out = []; let a = w.a0; for (const gp of w.gaps) { const g0 = gp.c - gp.w / 2, g1 = gp.c + gp.w / 2; if (g0 > a) out.push([a, g0]); a = Math.max(a, g1); } if (a < w.a1) out.push([a, w.a1]); return out; };
  for (const w of b.walls) {
    if (w.kind === 'bars') { // krata celi
      for (let a = w.a0 + 0.1; a < w.a1; a += 0.24) {
        const [x, z] = w.alongX ? [a, w.fixed] : [w.fixed, a];
        cbox(bars, x, y0, z, 0.06, w.h, 0.06, DARK);
      }
      for (const yy of [0.05, 1.1, w.h - 0.12]) {
        const [xa, xb, za, zb] = w.alongX ? [w.a0, w.a1, w.fixed - 0.06, w.fixed + 0.06] : [w.fixed - 0.06, w.fixed + 0.06, w.a0, w.a1];
        gbox(bars, xa, xb, y0 + yy, y0 + yy + 0.1, za, zb, DARK);
      }
      continue;
    }
    if (w.kind === 'rail') { // v40: balustrada przy schodach
      const pol = b.kind === 'hq', mc = new THREE.Color(pol ? 0xb8c2cd : 0x2b2622), y = y0 + 0.2, seg = (a0, a1, ya, h, t, c, geo) => { const [xa, xb, za, zb] = w.alongX ? [a0, a1, w.fixed - t, w.fixed + t] : [w.fixed - t, w.fixed + t, a0, a1]; gbox(geo, xa, xb, ya, ya + h, za, zb, c, true); };
      seg(w.a0, w.a1, y + w.h - 0.16, 0.07, 0.05, pol ? new THREE.Color(0x24416f) : new THREE.Color(0x6b4a2e), shell); seg(w.a0, w.a1, y, 0.1, 0.06, mc, shell);
      const n = Math.max(1, Math.round((w.a1 - w.a0) / (pol ? 1.3 : 0.28))); for (let i = 0; i <= n; i++) { const a = w.a0 + (w.a1 - w.a0) * i / n; seg(a - 0.02, a + 0.02, y, w.h - 0.14, 0.02, mc, shell); }
      if (pol) seg(w.a0, w.a1, y + 0.14, w.h - 0.36, 0.01, WHITE, glass);
      continue;
    }
    if (w.kind === 'inner') {
      const p0 = w.fixed - T / 2, p1 = w.fixed + T / 2, top = y0 + w.h;
      for (const [a0, a1] of pieces(w)) {
        vrect(shell, w.alongX, a0, a1, p1, y0, top, 1, inn); vrect(shell, w.alongX, a0, a1, p0, y0, top, -1, inn);
        hrect(shell, w.alongX, a0, a1, p0, p1, top, true, cap);
        jamb(shell, w.alongX, a0, p0, p1, y0, top, -1, inn); jamb(shell, w.alongX, a1, p0, p1, y0, top, 1, inn);
      }
      continue;
    }
    // ściana zewnętrzna
    const s = w.alongX ? w.out[1] : w.out[0];
    const pe = w.fixed + s * T / 2, pi = w.fixed - s * T / 2;
    const L = w.a1 - w.a0, tile = { w: L / Math.max(1, Math.round(L / TILE.w)), h: b.h / floors };
    const opt = (a0, a1) => ({ vBase: y0, tile, u0: (w.alongX ? s > 0 : s < 0) ? a0 - w.a0 : w.a1 - a1 }); // całe okna na ścianie, bez cięcia na rogach
    const front = w.gaps.length > 0;
    const panes = shopPanes(b, w), lo = Math.min(pe, pi), hi = Math.max(pe, pi);
    for (const [a0, a1] of pieces(w)) {
      const PP = panes.filter((q) => q.a0 >= a0 && q.a1 <= a1), g = based || salon || front && shop ? plainG : wallG;
      const both = (m0, m1, ya, yb) => { if (based) ya = Math.max(ya, b.storey ? y0 : y0 - 0.3); vrect(g, w.alongX, m0, m1, pe, ya, yb, s, ext, opt(m0, m1)); vrect(shell, w.alongX, m0, m1, pi, Math.max(y0, ya), yb, -s, inn); };
      if (!PP.length) { both(a0, a1, y0 - 0.3, yc); continue; }
      both(PP[PP.length - 1].a1, a1, y0 - 0.3, yc);
      PP.forEach((P, k) => {
      const p0 = y0 + P.y0, p1 = y0 + P.y1;
      both(k ? PP[k - 1].a1 : a0, P.a0, y0 - 0.3, yc); both(P.a0, P.a1, y0 - 0.3, p0); both(P.a0, P.a1, p1, yc);
      jamb(shell, w.alongX, P.a0, lo, hi, p0, p1, 1, frameC); jamb(shell, w.alongX, P.a1, lo, hi, p0, p1, -1, frameC);
      hrect(shell, w.alongX, P.a0, P.a1, lo, hi, p0, true, frameC); hrect(shell, w.alongX, P.a0, P.a1, lo, hi, p1, false, frameC);
      vrect(glass, w.alongX, P.a0, P.a1, w.fixed, p0, p1, s, WHITE);
      const n = Math.max(1, Math.round((P.a1 - P.a0) / (salon ? 1.9 : 1.5))), bar = (a, wd, ya, h) => { const [bw, bd] = w.alongX ? [wd, 0.08] : [0.08, wd]; cbox(shell, w.alongX ? a : w.fixed, ya, w.alongX ? w.fixed : a, bw, h, bd, frameC, true); }; // szprosy
      for (let i = 0; i <= n; i++) bar(P.a0 + (P.a1 - P.a0) * i / n, 0.07, p0, p1 - p0); bar((P.a0 + P.a1) / 2, P.a1 - P.a0, p0, 0.07); bar((P.a0 + P.a1) / 2, P.a1 - P.a0, p1 - 0.07, 0.07);
      if (salon && p1 - p0 > 3) bar((P.a0 + P.a1) / 2, P.a1 - P.a0, y0 + DOOR_H, 0.09);
      if (based && b.kind === 'hideout') bar((P.a0 + P.a1) / 2, P.a1 - P.a0, (p0 + p1) / 2, 0.06); // okna jak w starej hali
      });
    }
    hrect(shell, w.alongX, w.a0, w.a1, Math.min(pe, pi), Math.max(pe, pi), yc, true, cap); // wierzch ściany (widoczny po schowaniu dachu)
    for (const gp of w.gaps) {
      const DH = gp.h || DOOR_H, g0 = gp.c - gp.w / 2, g1 = gp.c + gp.w / 2, yd = y0 + DH; // v15: brama garażu wyższa niż drzwi
      vrect(shell, w.alongX, g0, g1, pe, yd, yc, s, ext); vrect(shell, w.alongX, g0, g1, pi, yd, yc, -s, inn);
      jamb(shell, w.alongX, g0, Math.min(pe, pi), Math.max(pe, pi), y0, yd, 1, frameC); jamb(shell, w.alongX, g1, Math.min(pe, pi), Math.max(pe, pi), y0, yd, -1, frameC);
      hrect(shell, w.alongX, g0, g1, Math.min(pe, pi), Math.max(pe, pi), yd, false, frameC);
      if (gp.roller) { // v40: brama garażu bazy
        const pol = b.kind === 'hq', f = pe - s * 0.12, n = 11, c1 = new THREE.Color(pol ? 0x2d4a78 : salon ? 0x8b9299 : 0x6d5a48), c2 = new THREE.Color(pol ? 0x3a5b90 : salon ? 0xa2a9af : 0x7f6a55);
        for (let i = 0; i < n; i++) { const [bw, bd] = w.alongX ? [gp.w - 0.04, 0.1 + (i % 2) * 0.05] : [0.1 + (i % 2) * 0.05, gp.w - 0.04]; cbox(shell, w.alongX ? gp.c : f, y0 + i * DH / n, w.alongX ? f : gp.c, bw, DH / n - 0.015, bd, i % 2 ? c1 : c2, true); }
      } else if (gp.closed) { // v35: drzwi bazy są zamknięte – przechodzi się klawiszem [E]
        const pol = b.kind === 'hq', dc = new THREE.Color(pol ? 0x27436e : 0x4a3226), mc = new THREE.Color(pol ? 0xc3ccd6 : 0x8a7a66), f = pe - s * 0.1;
        const bit = (a, wd, y, h, dep, c, off = 0) => { const [bw, bd] = w.alongX ? [wd, dep] : [dep, wd]; cbox(shell, w.alongX ? a : f + s * off, y0 + y, w.alongX ? f + s * off : a, bw, h, bd, c, true); };
        for (const k of [-1, 1]) {
          const m = gp.c + k * gp.w / 4, W2 = gp.w / 2; bit(m, W2 - 0.04, 0.15, DH - 0.17, 0.08, dc);
          if (pol) { bit(m, W2 - 0.42, DH * 0.5, DH * 0.38, 0.03, new THREE.Color(0xbfe0f2), 0.04); bit(m, W2 - 0.3, 0.3, 0.3, 0.02, mc, 0.045); } else for (let i = 0; i < 4; i++) bit(m, W2 - 0.14, 0.4 + i * (DH - 0.8) / 3, 0.1, 0.03, mc, 0.045);
          bit(gp.c + k * 0.14, 0.05, 0.95, pol ? 0.9 : 0.4, 0.05, mc, 0.1);
        }
        bit(gp.c, 0.03, 0.15, DH - 0.17, 0.06, new THREE.Color(0x0d0f12)); bit(gp.c + gp.w / 2 + 0.3, 0.18, 1.25, 0.3, 0.06, new THREE.Color(0x15181c), 0.14); bit(gp.c + gp.w / 2 + 0.3, 0.1, 1.45, 0.05, 0.02, new THREE.Color(0x4ade80), 0.18);
      }
      // ramka drzwi i szyld/markiza nad wejściem
      const [cx, cz] = w.alongX ? [gp.c, pe + s * 0.06] : [pe + s * 0.06, gp.c];
      const along = (lw, lt) => (w.alongX ? [lw, lt] : [lt, lw]);
      const [fw, fd] = along(gp.w + 0.5, 0.14);
      cbox(shell, cx, yd, cz, fw, 0.22, fd, frameC);
      for (const k of [-1, 1]) { const [px, pz] = w.alongX ? [gp.c + k * (gp.w / 2 + 0.12), cz] : [cx, gp.c + k * (gp.w / 2 + 0.12)]; const [bw, bd] = along(0.22, 0.14); cbox(shell, px, y0, pz, bw, DH, bd, frameC); }
      if (based || salon) continue; // daszek i szyld rysuje basesExterior.js
      const [mw, md] = along(gp.w + 2.4, 1.3);
      const [mx, mz] = w.alongX ? [gp.c, pe + s * 0.65] : [pe + s * 0.65, gp.c];
      cbox(shell, mx, yd + 0.45, mz, mw, 0.18, md, frameC);
    }
    // wyższe piętra (chowane razem z dachem)
    if (yt > yc + 0.05 && !salon) vrect(upWall, w.alongX, w.a0, w.a1, pe, yc, yt, s, ext, opt(w.a0, w.a1));
  }
  const x0 = b.x - b.w / 2, x1 = b.x + b.w / 2, z0 = b.z - b.d / 2, z1 = b.z + b.d / 2;
  // podłoga (nad chodnikiem)
  // v40: prostokąt z otworem na schody (strop i podłoga piętra bazy)
  const holed = (X0, X1, Z0, Z1, fn) => { const S = H0; for (const [a, c, d, e] of [[X0, X1, Z0, Math.min(Z1, S.minZ)], [X0, X1, Math.max(Z0, S.maxZ), Z1], [X0, Math.min(X1, S.minX), Math.max(Z0, S.minZ), Math.min(Z1, S.maxZ)], [Math.max(X0, S.maxX), X1, Math.max(Z0, S.minZ), Math.min(Z1, S.maxZ)]]) if (c - a > 0.01 && e - d > 0.01) fn(a, c, d, e); };
  const Q4 = [[0, 0], [1, 0], [1, 1], [0, 1]], flatUp = (geo, y, c) => (a, d, e, f) => geo.quad([a, y, f], [d, y, f], [d, y, e], [a, y, e], [0, 1, 0], Q4, c);
  if (b.storey === 1) { holed(x0, x1, z0, z1, flatUp(shell, y0 + 0.19, new THREE.Color(E.floor))); }
  else shell.quad([x0 + T, y0 + 0.19, z1 - T], [x1 - T, y0 + 0.19, z1 - T], [x1 - T, y0 + 0.19, z0 + T], [x0 + T, y0 + 0.19, z0 + T], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], new THREE.Color(E.floor));
  // sufit (od spodu) + dach z attyką i gzymsem
  if (b.storey === 0) { // parter bazy: strop z otworem na schody i posadzka tarasu nad garażem (dach ma piętro)
    holed(x0, x1, z0, z1, (a, c, d, e) => shell.quad([a, yc - 0.03, d], [c, yc - 0.03, d], [c, yc - 0.03, e], [a, yc - 0.03, e], [0, -1, 0], Q4, inn));
    const R = st.terrace; flatUp(shell, yt + 0.2, new THREE.Color(b.kind === 'hq' ? 0xb9b4aa : 0x8a6a4c))(R.minX, R.maxX, R.minZ, R.maxZ);
  } else {
  up.quad([x0, yc - 0.01, z0], [x1, yc - 0.01, z0], [x1, yc - 0.01, z1], [x0, yc - 0.01, z1], [0, -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], inn);
  if (!salon) {
  up.quad([x0, yt, z1], [x1, yt, z1], [x1, yt, z0], [x0, yt, z0], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], ROOF_TOP);
  parapet(up, x0, x1, z0, z1, yt, 0.6);
  up.wall(x0, z1, x1, z1, yt, yt + 0.6, ext); up.wall(x1, z1, x1, z0, yt, yt + 0.6, ext); up.wall(x1, z0, x0, z0, yt, yt + 0.6, ext); up.wall(x0, z0, x0, z1, yt, yt + 0.6, ext);
  if (b.kind === 'tower') { // v20: na dach wieżowca się wchodzi – gzyms tylko wokół krawędzi, dach czysty (lądowisko)
    const o = 0.3, r = 0.5, yc = yt + 0.6;
    gbox(up, x0 - o, x1 + o, yc - 0.6, yc, z1 - r, z1 + o, frameC); gbox(up, x0 - o, x1 + o, yc - 0.6, yc, z0 - o, z0 + r, frameC);
    gbox(up, x0 - o, x0 + r, yc - 0.6, yc, z0 + r, z1 - r, frameC); gbox(up, x1 - r, x1 + o, yc - 0.6, yc, z0 + r, z1 - r, frameC);
    for (let y = b.y0 + 16; y < yt - 4; y += 16) gbox(up, x0 - 0.12, x1 + 0.12, y - 0.25, y + 0.25, z0 - 0.12, z1 + 0.12, frameC); // pasy jak na drugiej wieży
  } else if (!based) { // dach bazy (gzyms, klimatyzacja) rysuje basesExterior.js
    gbox(up, x0 - 0.22, x1 + 0.22, yt + 0.15, yt + 0.6, z0 - 0.22, z1 + 0.22, frameC);
    for (let i = 0; i < 2; i++) cbox(up, b.x + (hb(b.id, 30 + i) - 0.5) * (b.w - 3), yt, b.z + (hb(b.id, 32 + i) - 0.5) * (b.d - 3), 1.3, 0.9, 1.0, PROP_GREY);
  }
  }
  }
  const mk = (geo, m, parent, cast = true) => { if (geo.empty) return; const mesh = new THREE.Mesh(geo.build(), m); mesh.castShadow = cast; mesh.receiveShadow = true; parent.add(mesh); return mesh; };
  mk(shell, lam({ side: THREE.DoubleSide }), group);
  mk(wallG, facade(style, b.kind === 'hq' ? 0 : b.kind === 'tower' ? 1 : 0), group); mk(plainG, facade(based ? 'gable-' + style : 'wall', 0), group);
  mk(upWall, facade(style, b.kind === 'hq' ? 0 : b.kind === 'tower' ? 1 : 0), upper);
  mk(glass, new THREE.MeshStandardMaterial({ color: 0x9fc4d6, transparent: true, opacity: based ? 0.26 : salon ? 0.12 : 0.16, roughness: 0.05, metalness: 0.4, depthWrite: false, side: THREE.DoubleSide }), group, false);
  mk(bars, lam(), group);
  mk(up, lam(), upper);
  group.add(upper);
  root.add(group);
  // kamera w środku: sufit i nadproża drzwi zatrzymują ją tak jak ściany (game.js → cameraArm)
  const camBoxes = b.storey === 0 ? [] : [{ minX: x0 - 6, maxX: x1 + 6, minZ: z0 - 6, maxZ: z1 + 6, y0: yc - 0.35, h: 30 }];
  for (const w of b.walls) if (w.kind === 'outer') for (const gp of w.gaps) { const yd = y0 + (gp.h || DOOR_H) - 0.2, m = gp.w / 2, q = w.alongX ? [gp.c - m, gp.c + m, w.fixed - T / 2, w.fixed + T / 2] : [w.fixed - T / 2, w.fixed + T / 2, gp.c - m, gp.c + m]; camBoxes.push({ minX: q[0], maxX: q[1], minZ: q[2], maxZ: q[3], y0: yd, h: 30 }); }
  return { b, camBoxes, floorY: b.enter.theme ? y0 + 0.2 : null, upper, minX: x0, maxX: x1, minZ: z0, maxZ: z1, topY: yt };
}
