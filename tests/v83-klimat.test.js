// v83: ponury klimat – mapa światła latarni, światła aut i kogutów, mokra jezdnia, tło menu. Wygląd ocenia się na zdjęciach; tu to, co psuje się po cichu.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import * as nodeModule from 'node:module';

const src = (f) => readFileSync(new URL('../client/' + f, import.meta.url), 'utf8');
// moduły gry biorą wspólny kod spod adresu /shared/ – w Node to katalog shared (Node 22.15+)
const hooks = !!nodeModule.registerHooks;
if (hooks) nodeModule.registerHooks({ resolve: (s, c, next) => next(s.startsWith('/shared/') ? new URL('..' + s, import.meta.url).href : s, c) });
const A = await import('../client/js/atmosphere.js');

test('światła zmierzchu są w każdym materiale i mają wspólne uniformy', () => {
  const C = THREE.ShaderChunk;
  assert.match(C.opaque_fragment, /lampAt\( mP\.xz \)/); assert.match(C.fog_pars_fragment, /uniform sampler2D uLampMap/);
  for (const k of ['fog_pars_fragment', 'opaque_fragment']) assert.doesNotMatch(C[k], /\S[ \t]*#(if|endif|include)/, k + ': dyrektywa musi zaczynać wiersz');
  for (const k of ['lambert', 'phong', 'standard', 'physical', 'toon']) {
    const u = THREE.UniformsUtils.clone(THREE.ShaderLib[k].uniforms); // tak robi three.js dla każdego materiału
    assert.equal(u.uLampK.value, A.LIGHTS.uLampK.value, k); assert.equal(u.uBeamA.value[0], A.LIGHTS.uBeamA.value[0], k); assert.equal(u.uBeamB.value.length, A.BEAMS);
  }
});

test('latarnie: plama światła gaśnie do zera, a przewrócona lampa przestaje świecić', { skip: !hooks && 'stary Node' }, async () => {
  const { lampList, falloff, LampMap } = await import('../client/js/moodLight.js'); const { generateMap } = await import('../shared/map.js');
  assert.equal(falloff(17, 17), 0); assert.equal(falloff(30, 17), 0); assert.ok(falloff(0, 17) === 1 && falloff(4, 17) > falloff(9, 17));
  const map = generateMap(1), L = lampList(map); assert.ok(L.length > 300, 'latarnie: ' + L.length); assert.ok(L.every((l) => [l.x, l.y, l.z, l.r, l.k].every(Number.isFinite)));
  const M = new LampMap(map, L), N = M.tex.image.width, at = (x, z) => M.px[(Math.floor((z + map.half) / (2 * map.half) * N) * N + Math.floor((x + map.half) / (2 * map.half) * N)) * 4];
  const k = L.findIndex((l) => l.id >= 0 && l.glow && at(l.x, l.z) > 60 && !L.some((q) => q !== l && Math.hypot(q.x - l.x, q.z - l.z) < q.r + 3)); assert.ok(k >= 0, 'samotna latarnia');
  const was = at(L[k].x, L[k].z), sent = [], r = { copyTextureToTexture: (s, d, reg, to) => sent.push([s.image.width, s.image.height, to.x, to.y]) };
  M.set(k, false, r); assert.equal(at(L[k].x, L[k].z), 0); assert.ok(sent[0][0] < 40 && sent[0][1] < 40, 'na kartę idzie tylko kawałek mapy');
  M.set(k, true, r); assert.equal(at(L[k].x, L[k].z), was); M.set(k, true, r); assert.equal(sent.length, 2); M.dispose();
});

test('światła aut: snop z obu reflektorów, bez kul światła blisko kamery', { skip: !hooks && 'stary Node' }, async () => {
  const { MoodLights } = await import('../client/js/moodLight.js'), { lampSpot, lampMaterial, pbrVertexMaterial } = await import('../client/js/assets.js');
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0.7, 0.6, 2, -0.7, 0.8, 2.2], 3));
  assert.deepEqual(lampSpot([g], true).map((v) => +v.toFixed(3)), [0.7, 0.7, 2.2]); assert.equal(lampSpot([], true), null);
  const off = pbrVertexMaterial(), on = lampMaterial(off, 1); assert.notEqual(on, off); assert.equal(on.userData.lamp.value, 1); assert.equal(lampMaterial(on, 1), on); assert.equal(lampMaterial(on, 0), off); assert.equal(on.customProgramCacheKey(), off.customProgramCacheKey());
  const lens = { material: off }, car = { obj: { visible: true, position: new THREE.Vector3(0, 0, 0), rotation: { y: 0 }, userData: { size: new THREE.Vector3(1.9, 1.4, 4.6), lamps: { head: [0.7, 0.65, 2.2], tail: [0.6, 0.8, -2.2] }, lens: [lens] } }, def: { kind: 'car' }, on: true, siren: false, mine: true };
  const glow = { n: 0, add() { this.n++; }, flush() {} }, mood = { cars: glow, lit: [], sirens: [] }, up = (z, v = car) => MoodLights.prototype.update.call(mood, { x: 0, y: 2, z }, 0, [v]);
  up(8); assert.equal(glow.n, 0, 'z bliska żadnych kul'); assert.ok(A.LIGHTS.uBeamA.value[0].w > 0); assert.equal(A.LIGHTS.uBeamB.value[0].w, 0.7, 'rozstaw reflektorów'); assert.equal(lens.material.userData.lamp.value, 1);
  up(150); assert.equal(glow.n, 2, 'z daleka dwa punkty'); up(8, { ...car, on: false }); assert.equal(lens.material, off); assert.equal(A.LIGHTS.uBeamA.value[0].w, 0);
});

test('mokra jezdnia to tylko wygląd, a tło menu ma własną noc', () => {
  for (const f of ['physics.js', 'surface.js']) assert.doesNotMatch(readFileSync(new URL('../shared/' + f, import.meta.url), 'utf8'), /DAMP/);
  assert.match(src('js/rain.js'), /export const DAMP/); assert.match(src('dev/menu-tlo.html'), /clearAir\(\); DAMP\.value = 0; DUSK_WINDOWS\.value = 0;/);
  assert.match(THREE.ShaderChunk.opaque_fragment, /uLampMap|lampAt/); A.clearAir(); assert.doesNotMatch(THREE.ShaderChunk.opaque_fragment, /lampAt/);
});
