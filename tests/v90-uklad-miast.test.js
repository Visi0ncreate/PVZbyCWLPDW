// v90: każde z pięciu miast ma własny obrys i własną sieć ulic; budynki przy skośnych ulicach stoją obrócone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateMap, resolveCircle, heightAt, collidersInBox, isOnRoad } from '../shared/map.js';
import { TOWN_PLANS, polyArea, polyDist, polyBox, insetPoly, onBlock, inTown } from '../shared/townPlan.js';
import { inBuilding, buildingCorners, rayCollider, fromBox, toBox, pointSegDist } from '../shared/geom.js';
import { throughWall } from '../shared/walls.js';
import { trafficOf } from '../shared/traffic.js';
import { NpcSim } from '../shared/npcsim.js';
import { CONFIG } from '../shared/config.js';

const M = generateMap(), streets = (t) => M.roads.filter((r) => r.kind === 'street' && r.town === t.id);
const angle = (r) => { const a = Math.atan2(r.bz - r.az, r.bx - r.ax) * 180 / Math.PI; return ((a % 180) + 180) % 180; };
const len = (r) => Math.hypot(r.bx - r.ax, r.bz - r.az);

test('żadne miasto nie jest prostokątem, a każde ma skośne ulice', () => {
  assert.deepEqual(M.towns.map((t) => t.name).sort(), Object.keys(TOWN_PLANS).sort());
  for (const t of M.towns) {
    const B = polyBox(t.outline), fill = polyArea(t.outline) / ((B.x1 - B.x0) * (B.z1 - B.z0));
    assert.ok(fill < 0.93, `${t.name}: obrys wypełnia ${(fill * 100).toFixed(0)}% prostokąta`); assert.ok(t.outline.length >= 6, t.name);
    const S = streets(t), all = S.reduce((a, r) => a + len(r), 0), slant = S.filter((r) => { const a = angle(r) % 90; return a > 4 && a < 86; }).reduce((a, r) => a + len(r), 0);
    assert.ok(slant / all > 0.15, `${t.name}: skośnych ulic ${(slant / all * 100).toFixed(0)}%`);
  }
});

test('miasta różnią się między sobą: inny obrys i inne kierunki ulic w każdej parze', () => {
  const sig = M.towns.map((t) => { const h = Array(12).fill(0); let sum = 0; for (const r of streets(t)) { h[Math.floor(((angle(r) + 7.5) % 180) / 15)] += len(r); sum += len(r); } return h.map((v) => v / sum); });
  for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) assert.ok(sig[i].reduce((a, v, k) => a + Math.abs(v - sig[j][k]), 0) > 0.2, `${M.towns[i].name} i ${M.towns[j].name}`);
});

test('ulice: żadna nie kończy się ślepo, a skrzyżowanie ma najwyżej cztery wyloty', () => {
  for (const t of M.towns) t.plan.degree.forEach((d, i) => assert.ok(d >= 2 && d <= 4, `${t.name}: węzeł ${t.plan.nodes[i]} ma ${d}`));
  const T = trafficOf(M); assert.ok(T.nodes.every((n) => n.arms.length <= 4));
});

test('kwartały i budynki: nic nie stoi na jezdni ani na sąsiednim budynku', () => {
  for (const s of M.sidewalks) assert.ok(inTown(M.towns[s.town], (s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2, 30));
  const B = M.buildings.filter((b) => b.townId != null);
  assert.ok(B.filter((b) => b.ry).length > 150, 'domy obrócone do skośnych ulic');
  for (const b of B) {
    const S = M.roads.filter((r) => r.kind === 'street' && r.town === b.townId);
    for (const [x, z] of buildingCorners(b)) for (const r of S) assert.ok(pointSegDist(x, z, r.ax, r.az, r.bx, r.bz) > r.w / 2, `budynek ${b.id} na ulicy`);
    for (const o of B) if (o !== b && Math.abs(o.x - b.x) < 60 && Math.abs(o.z - b.z) < 60) for (const [x, z] of buildingCorners(b, -0.25)) assert.ok(!inBuilding(o, x, z, -0.2), `budynek ${b.id} w ${o.id}`);
  }
});

test('obrócony budynek: kolizja, kula i kontrola ruchu trzymają się jego ścian, a nie pudełka wokół niego', () => {
  const list = M.colliders.filter((c) => c.o && !c.fence); assert.ok(list.length > 150); let corner = 0;
  for (const c of list) {
    const o = c.o, y = c.y0 + 1, face = fromBox(o, 0, o.hd), n = [o.s, o.c], out = [face[0] + n[0] * 0.2, face[1] + n[1] * 0.2], r = resolveCircle(M, ...out, 0.45, y);
    if (!collidersInBox(M, out[0] - 1, out[1] - 1, out[0] + 1, out[1] + 1).size) continue;
    const [, v] = toBox(o, r.x, r.z); assert.ok(v >= o.hd + 0.44 || r.hit, `ściana ${c.id}`);
    const t = rayCollider(face[0] + n[0] * 5, y, face[1] + n[1] * 5, -n[0], 0, -n[1], c); assert.ok(Math.abs(t - 5) < 1e-6, `kula ${c.id}: ${t}`);
    assert.ok(throughWall(M, face[0] + n[0], face[1] + n[1], c.y0, o.x - n[0] * (o.hd + 1), o.z - n[1] * (o.hd + 1), c.y0));
    const near = [c.minX + 0.05, c.minZ + 0.05], [u, w] = toBox(o, ...near); if (Math.abs(u) > o.hw + 0.6 || Math.abs(w) > o.hd + 0.6) corner++; // róg pudełka jest poza ścianami
  }
  assert.ok(corner > 80, `${corner}`);
});

test('podwórza i skwery: trawnik nie wchodzi pod budynki ani na chodnik przy ulicy', () => {
  const Y = M.sidewalks.filter((s) => s.yard); assert.ok(Y.length > 10);
  for (const s of Y) for (const b of M.buildings) if (b.townId === s.town) for (const [x, z] of buildingCorners(b)) assert.ok(polyDist(x, z, s.yard) < 0.01, `budynek ${b.id}`);
  for (const s of M.sidewalks) for (const [x, z] of insetPoly(s.poly, 1.4)) assert.ok(onBlock(s, x, z), 'trasa przechodniów na chodniku');
});

test('billboardy Łysego stoją na wolnym placu, a trasy misji dalej biegną drogami', () => {
  for (const b of M.lysy.boards) assert.ok(M.trees.every((t) => Math.hypot(t.x - b.x, t.z - b.z) > 10), b.town);
  for (const r of [M.volcanoMission.a.route, M.volcanoMission.b.route, M.rotex.route.route || M.rotex.route]) {
    let off = 0, n = 0;
    for (let i = 1; i < r.length; i++) for (let k = 0; k < 20; k++) { const x = r[i - 1][0] + (r[i][0] - r[i - 1][0]) * k / 20, z = r[i - 1][1] + (r[i][1] - r[i - 1][1]) * k / 20; n++; if (!isOnRoad(M, x, z)) off++; assert.ok(!resolveCircle(M, x, z, 1.5, heightAt(M, x, z) + 0.6).hit, `trasa ${x.toFixed(0)}, ${z.toFixed(0)}`); }
    assert.ok(off / n < 0.05, `poza drogą ${off}/${n}`);
  }
});

test('auta NPC przejeżdżają przez nowe skrzyżowania i nie korkują się na dobre', () => {
  const s = new NpcSim(M, { cars: CONFIG.npcCars }), wait = s.cars.map(() => 0); let t = 0, longest = 0;
  while (t < 300) { t += 0.05; s.step(0.05, t, [], { time: t, viewers: s.cars.map((c) => ({ x: c.x + 15, z: c.z })) }); s.cars.forEach((c, i) => { wait[i] = c.speed < 0.1 ? wait[i] + 0.05 : 0; longest = Math.max(longest, wait[i]); }); }
  assert.ok(longest < 90, `najdłuższy postój ${longest.toFixed(0)} s`);
});

test('wjazd do Słonecznej Doliny od ronda nie ma świateł, tylko pierwszeństwo', () => {
  const T = trafficOf(M), n = T.nodes.find((q) => Math.hypot(q.x + 208, q.z + 572) < 3), rounds = T.nodes.filter((q) => q.round);
  assert.ok(n && !n.sig && n.prio); assert.ok(rounds.length >= 3 && rounds.every((q) => !q.sig));
});
