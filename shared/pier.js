// Pomosty na palach: gdzie stoją pale, barierka i pachołki. Wspólne dla wyglądu (client/js/props.js) i kolizji pieszych
// (shared/street.js), żeby nic nie stało w przejściu i żeby przez barierkę nie dało się przejść.
// p = { x, w, z0, z1, y, y0, head: { x0, x1, z, d } } – kładka wzdłuż Z i poprzeczny pomost na jednym z jej końców.
export const POST = 0.3, POST_H = 0.9, RAIL_H = 0.95;
export function pierLayout(p) {
  const h = p.head, W = p.w, h0 = h.z - h.d / 2, h1 = h.z + h.d / 2;
  const atEnd = h.z > (p.z0 + p.z1) / 2;                                   // pomost przy z1 czy przy z0
  const walk = atEnd ? [p.z0, h0] : [h1, p.z1], entry = atEnd ? -1 : 1;    // kładka bez części pod pomostem; strona wejścia na pomost
  const deckY = (z) => p.y0 + (p.y - p.y0) * Math.min(1, Math.max(0, (z - p.z0) / (p.z1 - p.z0)));
  const posts = [], rails = [];
  for (let z = walk[0] + 1.5; z < walk[1] - 0.8; z += 3) for (const s of [-1, 1]) posts.push({ x: p.x + s * (W / 2 + 0.1), z, y: deckY(z) });
  const n = Math.max(2, Math.round((h.x1 - h.x0 - 1) / 3)), open = (x) => Math.abs(x - p.x) < W / 2 + 0.25;
  for (const s of [-1, 1]) {
    const z = h.z + s * (h.d / 2 + 0.1), xs = [];
    for (let k = 0; k <= n; k++) { const x = h.x0 + 0.5 + (h.x1 - h.x0 - 1) * k / n; if (s !== entry || !open(x)) xs.push(x); }
    if (s === entry) xs.push(p.x - W / 2 - 0.25, p.x + W / 2 + 0.25);       // słupki po obu stronach wejścia z kładki
    xs.sort((a, b) => a - b).forEach((x, i) => { if (!i || x - xs[i - 1] > 0.6) posts.push({ x, z, y: p.y }); });
    if (s > 0) for (const [a, b] of s === entry ? [[h.x0, p.x - W / 2 - 0.25], [p.x + W / 2 + 0.25, h.x1]] : [[h.x0, h.x1]]) rails.push({ x0: a, x1: b, z, y: p.y });
  }
  const bollards = [h.x0 + 2, h.x1 - 2].map((x) => ({ x, z: h.z - h.d / 2 + 0.4, y: p.y }));
  return { walk, deckY, posts, rails, bollards };
}
// Przeszkody dla pieszych: [x, y, z, szer., głęb., wys.]
export function pierSolids(p) {
  const L = pierLayout(p);
  return [...L.posts.map((q) => [q.x, q.y, q.z, POST, POST, POST_H]), ...L.rails.map((r) => [(r.x0 + r.x1) / 2, r.y, r.z, r.x1 - r.x0, 0.16, RAIL_H]), ...L.bollards.map((q) => [q.x, q.y, q.z, 0.45, 0.45, 0.6])];
}
