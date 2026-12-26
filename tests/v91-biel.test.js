// v91: matowa biel nie wpada w poświatę, a źródła światła dalej świecą.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import * as nodeModule from 'node:module';

const hooks = !!nodeModule.registerHooks;
if (hooks) nodeModule.registerHooks({ resolve: (s, c, next) => next(s.startsWith('/shared/') ? new URL('..' + s, import.meta.url).href : s, c) });
const { matte, MATTE, BLOOM_AT } = await import('../client/js/atmosphere.js');
const src = (f) => readFileSync(new URL('../client/js/' + f, import.meta.url), 'utf8');

test('jasność matowej powierzchni rośnie do granicy poniżej progu poświaty, odcień zostaje', () => {
  assert.ok(MATTE.max < BLOOM_AT); assert.deepEqual(matte([0.3, 0.2, 0.1]), [0.3, 0.2, 0.1], 'ciemniejsze kolory bez zmian');
  let was = 0; for (const v of [0.3, 0.42, 0.421, 0.6, 1, 2, 8]) { const m = matte([v, v, v])[0]; assert.ok(m > was && m <= MATTE.max, v + ' → ' + m); was = m; }
  const c = matte([2, 1, 0.5]); assert.ok(Math.abs(c[0] / c[1] - 2) < 1e-9 && Math.abs(c[1] / c[2] - 2) < 1e-9);
});

test('ograniczenie jest w shaderach i obejmuje tylko światło rozproszone; poświata używa tego samego progu', () => {
  const C = THREE.ShaderChunk; assert.match(C.fog_pars_fragment, /vec3 matte\(/);
  assert.match(C.opaque_fragment, /mD = reflectedLight\.directDiffuse \+ reflectedLight\.indirectDiffuse/); assert.match(C.opaque_fragment, /matte\( mD \+ diffuseColor\.rgb \* mL \)/);
  for (const k of ['lambert', 'phong', 'physical', 'toon']) assert.match(THREE.ShaderLib[k].fragmentShader, /ReflectedLight reflectedLight/, k);
  assert.match(src('postfx.js'), /0\.72, BLOOM_AT\)/);
});

test('wnętrze z wieloma lampami: białe ściany pod progiem, lampa świeci', { skip: !hooks && 'stary Node' }, async () => {
  const { Room } = await import('../client/js/interiorKit.js');
  const r = new Room({ hw: 5, hd: 5, H: 3, amb: [0.7, 0.7, 0.72] }); r.box(10, 3, 0.1, 0xffffff, 0, 0, -4.9); r.box(1, 0.1, 1, 0xffffff, 0, 2.9, 0, 'glow'); for (const x of [-3, 0, 3]) r.lamp(x, 2.8, -2, 0xffffff, 4, 5);
  const top = r.finish().children.map((m) => Math.max(...m.geometry.attributes.color.array)); assert.ok(top[0] <= MATTE.max + 1e-6 && top[0] > 0.6, 'ściana ' + top[0]); assert.equal(top[1], 1);
  assert.ok(new THREE.Color(+src('signs.js').match(/UNLIT_WHITE = (0x\w+)/)[1]).r < BLOOM_AT);
});
