// v42: rozmieszczenie znaków drogowych, sygnalizatorów i tablic. Wynika tylko z mapy, więc serwer (kolizje, naprawa)
// i klient (wygląd: client/js/roadside.js) liczą tę samą listę, a przez sieć idą same numery przewróconych elementów.
import { heightAt } from './map.js';
import { trafficOf, streetClearance, isLink } from './traffic.js';
import { hb } from './geom.js';

export const ROADSIDE_LEG_R = 0.12; // promień słupka (m)
const CELL = 20, cache = new WeakMap();
export function roadsideOf(map) { map = map.root || map; if (!cache.has(map)) cache.set(map, buildLayout(map)); return cache.get(map); }

// Element: { i, kind: 'post' | 'signal' | 'signalHw' | 'boardPosts', x, y, z, yaw, legs: [[x, z]…] } oraz
//  signs – znaki na słupku od góry, bus – słupek przystanku, sig: { off, group, arm } – sygnalizator, board: { town } | { rows } – tablica.
function buildLayout(map) {
  const T = trafficOf(map), { nearHwy } = streetClearance(map), H = (x, z) => heightAt(map, x, z), items = [];
  const walk = (x, z) => map.sidewalks.find((s) => x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1), ground = (x, z) => { const s = walk(x, z); return s ? s.y + 0.16 : H(x, z); };
  const inBuilding = (x, z, m) => map.buildings.some((b) => Math.abs(x - b.x) < b.w / 2 + m && Math.abs(z - b.z) < b.d / 2 + m);
  const inTown = (x, z, m = 12) => map.towns.some((t) => x > t.minX - m && x < t.maxX + m && z > t.minZ - m && z < t.maxZ + m), inBase = (x, z, m = 10) => map.allBases.some((b) => Math.abs(x - b.x) < b.halfW + m && Math.abs(z - b.z) < b.halfD + m);
  const onBridge = (x, z, m = 6) => map.bridges.some((b) => x > b.minX - m && x < b.maxX + m && z > b.minZ - m && z < b.maxZ + m);
  const TG = map.volcanoMission.garage, byTruckGate = (x, z) => Math.abs(x - TG.x) < TG.w / 2 + 1 && z < TG.doorZ + 1 && z > TG.doorZ - 9; // v66: wyjazd wywrotki bez znaków
  const put = (kind, x, y, z, yaw, extra) => {
    const c = Math.cos(yaw), s = Math.sin(yaw), legs = (kind === 'boardPosts' ? [-1.2, 0, 1.2] : [0]).map((a) => [x + c * a, z - s * a]);
    items.push({ i: items.length, kind, x, y, z, yaw, legs, ...extra });
  };
  const sign = (x, z, yaw, ...signs) => { // słupek ze znakami jeden pod drugim, przodem do kierowcy
    if (nearHwy(x, z, 6.4) || inBuilding(x, z, 0.4) || onBridge(x, z, 0) || byTruckGate(x, z) || items.some((q) => Math.hypot(q.x - x, q.z - z) < 1.6)) return;
    put('post', x, ground(x, z), z, yaw, { signs });
  };
  // miejsce przy ramieniu skrzyżowania: d – odległość od środka, o – od krawędzi jezdni na zewnątrz, side 1 = prawa strona nadjeżdżającego
  const by = (n, a, d, o, side = 1) => [n.x + a.dx * d + a.dz * (a.h + o) * side, n.z + a.dz * d - a.dx * (a.h + o) * side, Math.atan2(a.dx, a.dz)];
  const R = (x, z, q) => hb(Math.round(x * 3 + z * 7) & 0xffff, q);

  // --- sygnalizacja i znaki pierwszeństwa
  for (const n of T.nodes) for (const a of n.arms) {
    if (n.arms.length < 3 || isLink(a.e)) continue; // v70: łącznik – para skrzyżowań ma światła i znaki tylko na wjazdach
    const st = a.e.street; let [x, z, yaw] = by(n, a, a.stop + 0.3, st ? 0.6 : 1.9);
    if (st && nearHwy(x, z, 15) && !walk(x, z)) [x, z] = nearHwy(x, z, 10) ? by(n, a, a.stop + 7.5, 1.4) : by(n, a, a.stop + 0.3, 2.6); // v65: za łukiem, którym szosa rozszerza się w ulicę
    if (n.round) { sign(...by(n, a, a.stop + 1, 2), 'rondo', 'yield'); continue; } // v46
    if (n.sig) {
      if (nearHwy(x, z, 6.4) || inBuilding(x, z, 0.3)) continue;
      put(st ? 'signal' : 'signalHw', x, ground(x, z), z, yaw, { sig: { off: n.sig.off, group: a.group, arm: st ? 3.35 : 4.9 } });
      if (!st && a.e.len > 110) sign(...by(n, a, a.stop + 75, 2.2), 'lights');
    } else if (n.prio) {
      const h = R(x, z, 3);
      if (a.group) sign(x, z, yaw, h < 0.35 ? 'stop' : 'yield'); else if (h < 0.75) sign(x, z, yaw, 'prio', ...(h < 0.25 ? ['zebra'] : []));
    }
    if (st && walk(...by(n, a, 9.6, 0.6, -1)) && R(x, z, 5) < 0.4) sign(...by(n, a, 9.6, 0.6, -1), 'zebra');
    if (st && R(x, z, 6) < 0.16) sign(...by(n, a, 17, 0.6, -1).map((v, i) => (i === 2 ? v + Math.PI : v)), ['l40', 'noStop', 'parking', 'l50'][Math.floor(R(x, z, 7) * 4)]);
  }

  // --- tablice: miejscowości przy wjazdach i drogowskazy przed skrzyżowaniami szos
  const board = (x, z, yaw, b) => { if (nearHwy(x, z, 7) || inBuilding(x, z, 2) || onBridge(x, z) || inBase(x, z, 2) || inTown(x, z, -8) || items.some((q) => Math.hypot(q.x - x, q.z - z) < 4)) return; put('boardPosts', x, ground(x, z), z, yaw, { board: b }); };
  for (const n of T.nodes) for (const a of n.arms) {
    if (a.e.street || n.town < 0) continue; // szosa wchodząca do miasta
    const name = map.towns[n.town].name, d = Math.min(62, a.e.len * 0.6);
    board(...by(n, a, d, 2.6), { town: name }); sign(...by(n, a, Math.max(16, d - 16), 2.4), 'town', 'l50'); // v72: na krótkim dojeździe nie na łuku, którym szosa wchodzi w ulicę
    { const [x, z, y] = by(n, a, Math.max(16, d - 8), 2.4, -1); sign(x, z, y + Math.PI, 'townEnd', 'l90'); }
  }
  const goals = map.towns.map((t) => ({ name: t.name, node: T.nodes.filter((n) => n.town === t.id).reduce((p, n) => (Math.hypot(n.x - t.x, n.z - t.z) < Math.hypot(p.x - t.x, p.z - t.z) ? n : p)) }));
  const cost = goals.map((g) => { // najkrótsza droga z każdego węzła do miasta
    const D = new Array(T.nodes.length).fill(Infinity), q = [g.node]; D[g.node.id] = 0;
    while (q.length) { let i = 0; for (let k = 1; k < q.length; k++) if (D[q[k].id] < D[q[i].id]) i = k; const n = q.splice(i, 1)[0]; for (const a of n.arms) { const m = a.out ? a.e.b : a.e.a, d = D[n.id] + a.e.len; if (d < D[m.id] - 0.01) { D[m.id] = d; if (!q.includes(m)) q.push(m); } } }
    return D;
  });
  for (const n of T.nodes) {
    if (n.arms.length < 3 || n.arms.some((a) => a.e.street)) continue;
    for (const a of n.arms) {
      if (a.e.len < 40) continue;
      const rows = [];
      goals.forEach((g, gi) => {
        let best = null; for (const o of n.arms) { const m = o.out ? o.e.b : o.e.a, d = o.e.len + cost[gi][m.id]; if (!best || d < best.d) best = { o, d }; }
        if (best.o === a) return; // trzeba by zawrócić
        const dot = -(best.o.dx * a.dx + best.o.dz * a.dz), side = -a.dx * best.o.dz + a.dz * best.o.dx; // side > 0 – w prawo
        rows.push({ name: g.name, d: best.d, dir: dot > 0.75 ? 0 : side > 0 ? 1 : -1 });
      });
      rows.sort((p, q) => p.d - q.d); const top = rows.slice(0, 3).sort((p, q) => [0, -1, 1].indexOf(p.dir) - [0, -1, 1].indexOf(q.dir));
      let d = Math.min(a.stop + 42, a.e.len * 0.6);
      const byYard = () => { const [x, z] = by(n, a, d, 3.6); return map.flats.some((f) => f.paved && Math.abs(x - f.x) < f.hw + 14 && Math.abs(z - f.z) < f.hd + 14); };
      while (d > a.stop + 12 && byYard()) d -= 3; // v65: nie na łuku wjazdu na plac (Orlen)
      if (top.length) board(...by(n, a, d, 3.6), { rows: top });
    }
  }

  // --- fotoradary: znak D-51 i ograniczenie do 80 przed urządzeniem, z obu stron drogi
  for (const c of map.cameras) for (const s of cameraSigns(map, c, (x, z) => !nearHwy(x, z, 6.4) && !inBuilding(x, z, 0.4) && !onBridge(x, z, 1) && !inTown(x, z, 0) && !inBase(x, z))) {
    put('post', s.x, ground(s.x, s.z), s.z, s.yaw, { signs: ['radar', 'l80'], cam: c.id });
  }

  // --- szosy: ograniczenia, zakręty, zwierzęta
  map.roadLines.forEach((rl) => {
    const pts = rl.pts;
    for (let i = 1; i < pts.length; i++) for (const rev of [0, 1]) {
      const A = rev ? pts[i] : pts[i - 1], B = rev ? pts[i - 1] : pts[i], C = rev ? pts[i - 2] : pts[i + 1], L = Math.hypot(B[0] - A[0], B[1] - A[1]), dx = (B[0] - A[0]) / L, dz = (B[1] - A[1]) / L;
      const at = (d, ...n) => { const x = A[0] + dx * d - dz * 8.3, z = A[1] + dz * d + dx * 8.3; if (!inTown(x, z) && !inBase(x, z)) sign(x, z, Math.atan2(-dx, -dz), ...n); };
      if (C && L > 60) { const l2 = Math.hypot(C[0] - B[0], C[1] - B[1]), cr = dx * (C[1] - B[1]) / l2 - dz * (C[0] - B[0]) / l2, dt = dx * (C[0] - B[0]) / l2 + dz * (C[1] - B[1]) / l2; if (Math.acos(Math.max(-1, Math.min(1, dt))) > 0.55) at(L - Math.min(60, L * 0.7), cr > 0 ? 'right' : 'left', 'l50'); }
      const h = R(A[0], B[1], 9 + rev); if (L > 170) at(70, rl.mountain ? 'l40' : h < 0.45 ? 'l70' : 'l90'); if (L > 200 && h > 0.6) at(L * 0.55, 'deer');
    }
  });

  // --- słupki przystanków
  for (const s of T.stops) { const c = Math.cos(s.yaw), n = Math.sin(s.yaw); put('post', s.x - c * 2.3 + n * 0.65, ground(s.x, s.z), s.z + n * 2.3 + c * 0.65, s.yaw + Math.PI / 2, { bus: true }); }

  for (const s of map.parking.signs) sign(...s, 'parking'); // v66

  const grid = new Map();
  for (const q of items) for (const [x, z] of q.legs) { const k = `${Math.floor(x / CELL)}:${Math.floor(z / CELL)}`; if (!grid.has(k)) grid.set(k, new Set()); grid.get(k).add(q); }
  return { items, grid };
}

// Miejsca znaków przed fotoradarem: po jednym dla każdego kierunku jazdy, wzdłuż drogi (także za zakrętem), ok. 110 m wcześniej.
export const CAMERA_SIGN_DIST = 110;
function cameraSigns(map, c, free) {
  let best = null;
  for (const rl of map.roadLines) { let s = 0; for (let i = 1; i < rl.pts.length; i++) {
    const [ax, az] = rl.pts[i - 1], [bx, bz] = rl.pts[i], L = Math.hypot(bx - ax, bz - az) || 1e-6, t = Math.max(0, Math.min(1, ((c.rx - ax) * (bx - ax) + (c.rz - az) * (bz - az)) / (L * L)));
    const d = Math.hypot(ax + (bx - ax) * t - c.rx, az + (bz - az) * t - c.rz); if (!best || d < best.d) best = { d, rl, s: s + L * t }; s += L;
  } }
  const at = (q) => { let s = 0; const P = best.rl.pts; for (let i = 1; i < P.length; i++) { const L = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); if (q >= s && q <= s + L) { const dx = (P[i][0] - P[i - 1][0]) / L, dz = (P[i][1] - P[i - 1][1]) / L; return { x: P[i - 1][0] + dx * (q - s), z: P[i - 1][1] + dz * (q - s), dx, dz }; } s += L; } return null; };
  const out = [];
  for (const k of [1, -1]) for (const D of [0, 10, -10, 20, -20, 30, -30, 40, -40, 50, -50, 60, -60, 70, -70]) { // k = 1: jadący zgodnie z linią drogi
    const p = at(best.s - k * (CAMERA_SIGN_DIST + D)); if (!p) continue;
    const dx = p.dx * k, dz = p.dz * k, x = p.x - dz * 8.3, z = p.z + dx * 8.3; // prawe pobocze
    if (free(x, z)) { out.push({ x, z, yaw: Math.atan2(-dx, -dz) }); break; }
  }
  return out;
}

// Elementy, których słupki dotyka pojazd (prostokąt: s = { x, z, yaw }, size = { hw, hl }).
export function roadsideTouching(map, s, size, out = []) {
  out.length = 0;
  const { grid } = roadsideOf(map), sy = Math.sin(s.yaw), cy = Math.cos(s.yaw), R = size.hl + 1, i0 = Math.floor((s.x - R) / CELL), i1 = Math.floor((s.x + R) / CELL), j0 = Math.floor((s.z - R) / CELL), j1 = Math.floor((s.z + R) / CELL);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const q of grid.get(`${i}:${j}`) || []) {
    if (!out.includes(q) && q.legs.some(([x, z]) => { const dx = x - s.x, dz = z - s.z; return Math.abs(dx * sy + dz * cy) < size.hl + ROADSIDE_LEG_R && Math.abs(dx * cy - dz * sy) < size.hw + ROADSIDE_LEG_R; })) out.push(q);
  }
  return out;
}
