// v75: ładniejsza grafika – powietrze, niebo, drzewa, łąka, pobocza. Sam wygląd ocenia się na zdjęciach; tu pilnowane są rzeczy, które psują się po cichu.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';

const src = (f) => readFileSync(new URL(`../client/js/${f}`, import.meta.url), 'utf8');
const before = { ...THREE.ShaderChunk };
const { SUN_DIR, AIR_GLSL } = await import('../client/js/atmosphere.js').catch(async () => {
  throw new Error('atmosphere.js nie może zależeć od przeglądarki');
});

test('mgła: podmienione są wszystkie cztery kawałki shaderów three.js', () => {
  // po zmianie wersji three.js replace() mogłoby po cichu nic nie znaleźć – wtedy shader odwoływałby się do nieistniejącego vFogW
  for (const k of ['fog_pars_vertex', 'fog_vertex', 'fog_pars_fragment', 'fog_fragment']) { assert.notEqual(THREE.ShaderChunk[k], before[k], k); assert.match(THREE.ShaderChunk[k], /vFogW/, k); }
  assert.match(THREE.ShaderChunk.fog_pars_fragment, /vec3 airLight/);
});

test('słońce: jeden kierunek dla nieba, cieni, mgły i smug', () => {
  assert.ok(Math.abs(SUN_DIR.length() - 1) < 1e-6); assert.ok(SUN_DIR.y > 0.45 && SUN_DIR.y < 0.7, 'słońce nisko, ale ulice nie toną w cieniu');
  assert.ok(AIR_GLSL.includes(SUN_DIR.x.toFixed(5)));
  assert.match(src('sky.js'), /export \{ SUN_DIR \}/); assert.match(src('nature.js'), /SUN_DIR.*from '\.\/atmosphere\.js'/);
  assert.match(src('world.js'), /sunDir = DAY\.dir/); assert.match(src('postfx.js'), /SUN_P\.copy\(DAY\.dir\)/); // v85: cienie i smugi – słońce albo księżyc (daytime.js)
});

test('podmiany w shaderach trafiają w istniejące miejsca', () => {
  const L = THREE.ShaderLib.lambert;
  for (const k of ['#include <opaque_fragment>', '#include <normal_fragment_begin>', '#include <color_fragment>']) assert.ok(L.fragmentShader.includes(k), k);
  for (const k of ['#include <color_vertex>', '#include <begin_vertex>', '#include <fog_vertex>']) assert.ok(L.vertexShader.includes(k), k);
  // kwiaty przerabiają shader trawy – obie strony muszą do siebie pasować
  const n = src('nature.js'); for (const k of ['vColor.rgb *= mix(vec3(0.125', 'float an = aOff.z']) assert.ok(n.split(k).length >= 3, k);
});
