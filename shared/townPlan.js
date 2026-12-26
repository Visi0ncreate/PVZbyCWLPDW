// v90: plany pięciu miast. Każde ma własny obrys i własną sieć ulic, zapisane ręcznie jako łamane [x, z] w metrach świata.
// Ulice mogą iść pod dowolnym kątem. Tam, gdzie się przecinają, powstaje skrzyżowanie, a kwartały to po prostu pola między
// ulicami (planStreets). Kwartał jest wielokątem; te, które są prostokątami, działają jak dawniej (rect).
//  streets – łamane; zones – [typ, x0, x1, z0, z1] (pierwszy pasujący środek kwartału wygrywa), type – typ pozostałych;
//  parks – punkty, wokół których kwartał jest placem albo skwerem.
// Kwartały z salonem, parkingiem, wieżowcami, garażem wywrotki i targiem muszą zostać prostokątami 52 × 52 m w tych samych miejscach.
import { pointSegDist } from './geom.js';

const ring = (cx, cz, r, from, to, n) => Array.from({ length: n + 1 }, (_, i) => { const a = (from + (to - from) * i / n) * Math.PI / 180; return [cx + Math.cos(a) * r, cz + Math.sin(a) * r]; }); // kąt 0 = wschód, 90 = południe
const spoke = (cx, cz, r0, r1, deg) => ring(cx, cz, r0, deg, deg, 1).slice(0, 1).concat(ring(cx, cz, r1, deg, deg, 1).slice(0, 1));

const SUN = [-208, -702]; // środek Słonecznej Doliny
export const TOWN_PLANS = {
  // Kurort jak słońce: okrągły plac, promieniste ulice, na zachodzie kręte osiedle, na wschodzie magazyny.
  'Słoneczna Dolina': {
    type: 'downtown', zones: [['residential', -420, -330, -840, -560], ['industrial', -88, 60, -840, -560]], parks: [SUN],
    streets: [
      ring(...SUN, 130, 0, 360, 16), ring(...SUN, 56, 0, 360, 8), ...[0, 45, 90, 135, 180, 225, 270, 315].map((a) => spoke(...SUN, 56, 130, a)),
      [ring(...SUN, 130, 45, 45, 1)[0], [-52, -598], [20, -598], [52, -630], [52, -760], [10, -806], [-60, -806], ring(...SUN, 130, 315, 315, 1)[0]],
      [[-78, -702], [52, -702]], [[-26, -598], [-26, -806]],
      [ring(...SUN, 130, 135, 135, 1)[0], [-345, -594], [-394, -594], [-416, -616], [-416, -746], [-398, -782], [-352, -800], ring(...SUN, 130, 225, 225, 1)[0]],
      [[-338, -702], [-380, -694], [-416, -670]],
    ],
  },
  // Duże miasto: siatka przecięta ukośną aleją, ścięte narożniki, a na południowym zachodzie bulwar po łuku.
  'Jastrzębie Miasto': {
    type: 'residential', zones: [['downtown', -156, 156, -156, 104]], parks: [[10, 26], [86, -69]],
    streets: [
      [[-208, 52], [-208, -104], [-104, -208], [52, -208], [156, -104], [156, 104], [52, 208], ...ring(-52, 52, 156, 90, 180, 4)],
      [[104, -104], [-52, 52]], [[26, -26], [52, 0]],
      [[-156, -156], [-156, 104], [-162.3, 162.3]], [[-104, -208], [-104, 104], [-111.7, 196.1]], [[-52, -104], [-52, 0]], [[-52, 52], [-52, 208]],
      [[0, -208], [0, 0]], [[0, 52], [0, 208]], [[52, -208], [52, -104]], [[52, 0], [52, 208]], [[104, -104], [104, 104]],
      [[-104, -156], [52, -156]], [[-156, -104], [156, -104]], [[-104, -52], [0, -52]], [[52, -52], [156, -52]],
      [[-208, 0], [0, 0]], [[52, 0], [156, 0]], [[-208, 52], [156, 52]], [[-156, 104], [156, 104]], [[-52, 156], [52, 156]],
    ],
  },
  // Przemysł: mało ulic, wielkie działki pod hale i skośna trasa przez całą strefę.
  'Strefa Przemysłowa': {
    type: 'industrial', zones: [['downtown', 780, 930, 0, 182], ['residential', 780, 1144, 183, 260]], parks: [],
    streets: [
      [[780, 52], [832, 52], [936, 0], [1144, 0], [1144, 156], [1040, 260], [832, 260], [780, 208], [780, 52]],
      [[780, 104], [1144, 104]], [[832, 52], [832, 260]], [[884, 26], [1040, 260]], [[1040, 0], [1109.33, 104]], [[780, 182], [1118, 182]],
    ],
  },
  // Wzgórze: kręte ulice układające się na zboczu, obrys jak fasola.
  'Ciche Wzgórza': {
    type: 'residential', zones: [['downtown', -520, -360, -364, -208]], parks: [],
    streets: [
      [[-832, -364], [-806, -400], [-750, -416], [-680, -416], [-620, -402], [-560, -388], [-500, -388], [-440, -402], [-400, -390], [-364, -350], [-364, -260],
        [-390, -222], [-440, -208], [-690, -208], [-750, -226], [-800, -280], [-832, -330], [-832, -364]],
      [[-832, -364], [-780, -364], [-728, -352], [-680, -326], [-632, -312], [-364, -312]], [[-800, -280], [-745, -284], [-690, -262], [-630, -260], [-364, -260]],
      [[-728, -352], [-750, -416]], [[-632, -312], [-620, -402]], [[-520, -312], [-500, -388]], [[-416, -312], [-400, -390]], [[-680, -326], [-690, -262]],
      [[-580, -312], [-580, -260]], [[-468, -312], [-468, -208]], [[-416, -312], [-416, -260]], [[-630, -260], [-619.1, -208]],
    ],
  },
  // Wieś: jedna główna droga, wokół niej pierścień pól i domów, w środku nawsie.
  'Zielone Pola': {
    type: 'residential', zones: [['downtown', 470, 582, 312, 468]], parks: [[338, 392]],
    streets: [
      [[208, 364], [240, 326], [290, 312], [520, 312], [580, 326], [624, 370], [618, 420], [580, 458], [520, 468], [430, 468], [416, 467], [350, 466], [280, 440], [232, 402], [208, 364]],
      [[208, 364], [520, 364], [580, 380], [618, 420]], [[290, 364], [286, 404], [280, 440]], [[286, 404], [350, 424], [416, 412]], [[416, 312], [416, 467]],
      [[290, 312], [290, 364]], [[364, 312], [364, 364]], [[468, 312], [468, 468]], [[520, 312], [520, 468]], [[580, 326], [580, 380]],
    ],
  },
};

// ------------------------------------------------------------------ wielokąty
export const polyArea = (P) => { let s = 0; for (let i = 0, j = P.length - 1; i < P.length; j = i++) s += P[j][0] * P[i][1] - P[i][0] * P[j][1]; return s / 2; };
export const polyBox = (P) => ({ x0: Math.min(...P.map((p) => p[0])), x1: Math.max(...P.map((p) => p[0])), z0: Math.min(...P.map((p) => p[1])), z1: Math.max(...P.map((p) => p[1])) });
export function polyCentre(P) { const A = polyArea(P) * 6; let x = 0, z = 0; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const k = P[j][0] * P[i][1] - P[i][0] * P[j][1]; x += (P[j][0] + P[i][0]) * k; z += (P[j][1] + P[i][1]) * k; } return [x / A, z / A]; }
// odległość od brzegu, dodatnia w środku
export function polyDist(x, z, P) {
  let d = Infinity, inside = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [ax, az] = P[j], [bx, bz] = P[i]; d = Math.min(d, pointSegDist(x, z, ax, az, bx, bz));
    if ((bz > z) !== (az > z) && x < ((ax - bx) * (z - bz)) / (az - bz) + bx) inside = !inside;
  }
  return inside ? d : -d;
}
function straighten(P) { // bez punktów leżących na prostej
  return P.filter((p, i) => { const a = P[(i + P.length - 1) % P.length], b = P[(i + 1) % P.length], ux = p[0] - a[0], uz = p[1] - a[1], vx = b[0] - p[0], vz = b[1] - p[1]; return Math.abs(ux * vz - uz * vx) > 0.012 * Math.hypot(ux, uz) * Math.hypot(vx, vz); });
}
// Wielokąt (pole dodatnie) zmniejszony o d; ujemne d powiększa. Krawędź krótsza niż odsunięcie znika, a sąsiednie się przecinają.
export function insetPoly(P, d) {
  let E = P.map((a, i) => { const b = P[(i + 1) % P.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L; return { x: a[0] - dz * d, z: a[1] + dx * d, dx, dz }; });
  for (;;) {
    const V = E.map((e, i) => { const p = E[(i + E.length - 1) % E.length], den = p.dx * e.dz - p.dz * e.dx; if (Math.abs(den) < 1e-6) return [e.x, e.z]; const t = ((e.x - p.x) * e.dz - (e.z - p.z) * e.dx) / den; return [p.x + p.dx * t, p.z + p.dz * t]; });
    const bad = E.findIndex((e, i) => { const a = V[i], b = V[(i + 1) % V.length]; return (b[0] - a[0]) * e.dx + (b[1] - a[1]) * e.dz <= 0.05; });
    if (bad < 0 || E.length <= 3) return V;
    E = E.filter((_, i) => i !== bad);
  }
}

// ------------------------------------------------------------------ ulice -> skrzyżowania, kwartały, obrys
export function planStreets(plan) {
  const nodes = [], add = (x, z) => { let i = nodes.findIndex((n) => Math.hypot(n[0] - x, n[1] - z) < 1.5); if (i < 0) i = nodes.push([x, z]) - 1; return i; };
  const segs = []; for (const L of plan.streets) for (let i = 1; i < L.length; i++) segs.push([add(...L[i - 1]), add(...L[i])]);
  const cross = []; // przecięcia w środku obu odcinków
  for (let i = 0; i < segs.length; i++) for (let j = 0; j < i; j++) {
    const [a, b] = segs[i].map((k) => nodes[k]), [c, d] = segs[j].map((k) => nodes[k]), ux = b[0] - a[0], uz = b[1] - a[1], vx = d[0] - c[0], vz = d[1] - c[1], den = ux * vz - uz * vx;
    if (Math.abs(den) < 1e-6) continue;
    const t = ((c[0] - a[0]) * vz - (c[1] - a[1]) * vx) / den, u = ((c[0] - a[0]) * uz - (c[1] - a[1]) * ux) / den;
    if (t > 0 && t < 1 && u > 0 && u < 1) cross.push([a[0] + ux * t, a[1] + uz * t]);
  }
  for (const [x, z] of cross) add(x, z);
  const edges = new Map(); // każdy odcinek dzielimy we wszystkich węzłach, które na nim leżą
  for (const [i, j] of segs) {
    const a = nodes[i], b = nodes[j], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const on = nodes.map((p, k) => [k, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / L]).filter(([k, s]) => s > -0.1 && s < L + 0.1 && pointSegDist(nodes[k][0], nodes[k][1], a[0], a[1], b[0], b[1]) < 0.6).sort((p, q) => p[1] - q[1]);
    for (let k = 1; k < on.length; k++) { const p = Math.min(on[k - 1][0], on[k][0]), q = Math.max(on[k - 1][0], on[k][0]); edges.set(p + ':' + q, [on[k - 1][0], on[k][0]]); }
  }
  const nb = nodes.map(() => []); for (const [a, b] of edges.values()) { nb[a].push(b); nb[b].push(a); }
  const ang = (a, b) => Math.atan2(nodes[b][1] - nodes[a][1], nodes[b][0] - nodes[a][0]); nb.forEach((l, i) => l.sort((p, q) => ang(i, p) - ang(i, q)));
  const seen = new Set(), faces = []; let outline = null;
  for (const [i, j] of edges.values()) for (const [s, t] of [[i, j], [j, i]]) {
    if (seen.has(s + '>' + t)) continue;
    const F = []; let a = s, b = t;
    while (!seen.has(a + '>' + b)) { seen.add(a + '>' + b); F.push(nodes[a]); const l = nb[b], k = l.indexOf(a); [a, b] = [b, l[(k + l.length - 1) % l.length]]; }
    if (polyArea(F) > 0) faces.push(straighten(F)); else outline = straighten(F.reverse());
  }
  const typeOf = (x, z) => (plan.zones.find(([, x0, x1, z0, z1]) => x > x0 && x < x1 && z > z0 && z < z1) || [plan.type])[0];
  const blocks = faces.map((face) => {
    const [cx, cz] = polyCentre(face), rect = face.length === 4 && face.every((p, i) => { const q = face[(i + 1) % 4]; return Math.abs(p[0] - q[0]) < 0.01 || Math.abs(p[1] - q[1]) < 0.01; });
    return { face, cx, cz, rect, type: plan.parks.some((p) => polyDist(p[0], p[1], face) > 0) ? 'park' : typeOf(cx, cz) };
  });
  return { nodes, edges: [...edges.values()].map(([a, b]) => [nodes[a], nodes[b]]), degree: nb.map((l) => l.length), blocks, outline };
}

// ------------------------------------------------------------------ pytania o miasto i kwartał
// Punkt w granicach miasta (oś ulic na obrzeżu) powiększonych o m.
export function inTown(t, x, z, m = 0) { return x > t.minX - m && x < t.maxX + m && z > t.minZ - m && z < t.maxZ + m && polyDist(x, z, t.outline) > -m; }
// Odległość od krawężnika w głąb kwartału (ujemna = poza nim).
export const blockDist = (s, x, z) => (s.rect ? Math.min(x - s.x0, s.x1 - x, z - s.z0, s.z1 - z) : polyDist(x, z, s.poly));
export function onBlock(s, x, z, m = 0) { return x > s.x0 + m && x < s.x1 - m && z > s.z0 + m && z < s.z1 - m && (s.rect || polyDist(x, z, s.poly) > m); }
// Krawędzie kwartału: { x, z – początek, dx, dz – kierunek, nx, nz – na zewnątrz, len }.
export function blockEdges(s) {
  return s.poly.map((a, i) => { const b = s.poly[(i + 1) % s.poly.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len; return { x: a[0], z: a[1], dx, dz, nx: dz, nz: -dx, len }; });
}
