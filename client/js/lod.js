// v52: uproszczone modele rysowane z daleka (auta, przechodnie, gracze). Liczone raz przy wczytywaniu: mniej trójkątów,
// ale te same wierzchołki, kolory i kości – z bliska zawsze jest pełny model.
import * as THREE from 'three';
import { MeshoptSimplifier as S } from 'three/addons/libs/meshopt_simplifier.module.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export const lodReady = S.ready.catch(() => {});
// geo – pełna geometria, tris – ile trójkątów ma zostać, err – największe odkształcenie jako ułamek wielkości modelu.
// Zwraca nową geometrię; gdy uproszczenie się nie uda, oddaje pełną.
export function simplify(geo, tris, err = 0.02, weld = true) {
  try {
    const g = !weld ? geo : mergeVertices(geo, 1e-4);
    const idx = new Uint32Array(g.index.array), pos = plain(g.attributes.position, 3); if (idx.length / 3 <= tris) return geo;
    const nor = plain(g.attributes.normal, 3), col = g.attributes.color ? plain(g.attributes.color, 3) : null, n = pos.length / 3, W = col ? 6 : 3, at = new Float32Array(n * W);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { at[i * W + k] = nor[i * 3 + k]; if (col) at[i * W + 3 + k] = col[i * 3 + k]; }
    const [out] = S.simplifyWithAttributes(idx, pos, 3, at, W, col ? [0.25, 0.25, 0.25, 0.8, 0.8, 0.8] : [0.25, 0.25, 0.25], null, tris * 3, err, ['Prune', 'Permissive']);
    if (!out.length) return geo;
    const r = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(g.attributes)) r.setAttribute(k, a);
    r.setIndex(new THREE.BufferAttribute(n > 65535 ? out : new Uint16Array(out), 1)); r.boundingSphere = (g.computeBoundingSphere(), g.boundingSphere); r.boundingBox = (g.computeBoundingBox(), g.boundingBox); r.userData = { ...geo.userData, panes: undefined };
    return r;
  } catch (e) { console.warn('LOD', e); return geo; }
}
function plain(a, n) { const o = new Float32Array(a.count * n); for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) o[i * n + k] = a.getComponent(i, k); return o; }

// Teleobiektyw (lunety) przybliża obraz, więc progi odległości liczymy od wielkości na ekranie. Ustawia game.js co klatkę.
export const VIEW = { k: 1, car: 55, ped: 32 };
// Czy rysować wersję uproszczoną: z histerezą, żeby model nie przełączał się w kółko na granicy.
export const isFar = (was, d, limit) => d > limit * VIEW.k * (was ? 0.92 : 1);
