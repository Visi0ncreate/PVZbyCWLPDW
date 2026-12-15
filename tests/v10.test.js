// v10: sieć dróg (skrzyżowania z łukami, ucinanie odcinków) i ciągłe mosty.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generateMap, heightAt, ROAD_WIDTH } from '../shared/map.js';

// roadNetwork jest czystą funkcją w client/js/world.js (który importuje three i ścieżki przeglądarki),
// więc wycinamy jej źródło i uruchamiamy je osobno
const src = readFileSync(new URL('../client/js/world.js', import.meta.url), 'utf8');
const body = src.slice(src.indexOf('export function roadNetwork'), src.indexOf('function buildRoads('));
const roadNetwork = new Function(body.replace('export ', '') + '; return roadNetwork;')();
const map = generateMap();

function network() {
  const lines = map.roadLines.map((rl) => ({ pts: rl.pts.map((p) => [...p]), w: ROAD_WIDTH, hwy: true }));
  for (const r of map.roads) if (r.kind === 'base') lines.push({ pts: [[r.ax, r.az], [r.bx, r.bz]], w: r.w, hwy: false });
  return roadNetwork(lines);
}

test('skrzyżowania: każde ma ≥2 ramiona, zamknięty pierścień bez NaN i ucięte odcinki dróg', () => {
  const { pieces, junctions } = network();
  assert.ok(junctions.length >= 15, `za mało skrzyżowań: ${junctions.length}`);
  for (const j of junctions) {
    assert.ok(j.arms.length >= 2);
    assert.ok(j.ring.length >= 3 * j.arms.length);
    for (const [x, z] of j.ring) {
      assert.ok(Number.isFinite(x) && Number.isFinite(z));
      assert.ok(Math.hypot(x - j.x, z - j.z) < 9 * ROAD_WIDTH, 'pierścień skrzyżowania zbyt rozległy');
    }
    // obrys bez samoprzecięć (inaczej łata asfaltu ma dziury i zakładki)
    const R = j.ring, n = R.length, d = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const cross = (p, q, r, s) => d(p, q, r) * d(p, q, s) < 0 && d(r, s, p) * d(r, s, q) < 0;
    for (let a = 0; a < n; a++) for (let b = a + 2; b < n; b++) {
      if (a === 0 && b === n - 1) continue;
      assert.ok(!cross(R[a], R[(a + 1) % n], R[b], R[(b + 1) % n]), `samoprzecięcie obrysu skrzyżowania ${Math.round(j.x)},${Math.round(j.z)}`);
    }
  }
  // końce odcinków w skrzyżowaniu są ucięte (łata skrzyżowania zaczyna się tam, gdzie kończy się wstęga)
  const trimmed = pieces.filter((p) => (p.trimA || 0) > 0 || (p.trimB || 0) > 0);
  assert.ok(trimmed.length >= junctions.length, 'odcinki nie są ucinane przy skrzyżowaniach');
});

test('mosty: na zakręcie mostu nie ma szczeliny między przęsłami', () => {
  for (const rl of map.roadLines) {
    for (let i = 1; i < rl.pts.length - 1; i++) {
      const [x, z] = rl.pts[i];
      const on = map.bridges.filter((b) => !b.pier && (Math.hypot(b.ax - x, b.az - z) < 8 || Math.hypot(b.bx - x, b.bz - z) < 8));
      if (on.length < 2) continue;
      // wierzchołek w środku mostu: punkty po zewnętrznej stronie łuku też mają pomost
      const y = heightAt(map, x, z);
      for (const [ox, oz] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) assert.ok(Math.abs(heightAt(map, x + ox, z + oz) - y) < 1.5, `uskok na moście przy ${x},${z}`);
    }
  }
  assert.ok(map.bridges.length > 5);
  for (const b of map.bridges) if (!b.pier) assert.ok(b.w >= ROAD_WIDTH + 3.6, 'pomost węższy niż droga z poboczem');
});
