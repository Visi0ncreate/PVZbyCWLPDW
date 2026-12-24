// v46: ronda – oznakowanie jezdni, podniesiona wyspa z krawężnikiem i kwiatami oraz ozdoba na środku.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bake, box, cyl, mat } from './models.js';
import { lam } from './materials.js';
import { shrub, blossom } from './shrubs.js';

const TAU = Math.PI * 2, STONE = 0xb8b2a6, STEEL = 0xc3cbd4, GOLD = 0xe0a81c;
const at = (r, a) => [Math.cos(a) * r, Math.sin(a) * r];
const flat = (r0, r1, y, c, a0 = 0, len = TAU) => { const m = new THREE.Mesh(new THREE.RingGeometry(r0, r1, Math.max(2, Math.ceil(len * 9)), 1, a0, len).rotateX(-Math.PI / 2), mat(c)); m.position.y = y; return m; };
function flowers(g, r, n, colors, y) { // rabata: kępki zieleni i kwiaty w kole
  g.add(flat(r - 0.6, r + 0.6, y + 0.02, 0x4a3526));
  for (let i = 0; i < n; i++) { const [x, z] = at(r + (i % 3 - 1) * 0.32, i / n * TAU); g.add(...(i % 2 ? shrub(0.34, i % 4 > 1 ? 0x55803a : 0x4b7434, x, y + 0.2, z, { seed: i }) : [-0.16, 0.14].flatMap((d, k) => blossom(0.12, colors[(i / 2) % colors.length], x + d, y + 0.3 + k * 0.07, z - d, { seed: i + k })))); }
}
const DECO = {
  cuffs(g) { // dwie bransolety kajdanek spięte łańcuchem
    g.add(cyl(3.1, 3.4, 0.9, STONE, 0, 0.45, 0, 8), cyl(2.5, 2.6, 0.5, 0x1f3b6d, 0, 1.15, 0, 8));
    for (const s of [-1, 1]) {
      const c = new THREE.Group(); c.position.set(s * 1.95, 3.2, 0); c.rotation.set(0, s * 0.35, 0);
      c.add(new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.24, 10, 36), mat(STEEL)), box(0.9, 1.1, 0.62, 0x9aa5b1, -s * 1.45, 0, 0), cyl(0.12, 0.12, 0.66, 0x23282f, -s * 1.45, 0.1, 0, 10).rotateX(Math.PI / 2));
      g.add(c, box(0.5, 0.6, 0.6, STONE, s * 1.95, 1.6, 0));
    }
    for (let i = 0; i < 3; i++) { const l = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.07, 6, 14), mat(0x7d8894)); l.position.set((i - 1) * 0.34, 3.75, 0); l.rotation.x = i % 2 ? Math.PI / 2 : 0; g.add(l); }
    return [0x2f6bd6, 0xf4f1ea, 0xd33b3b];
  },
  fountain(g) { // trzy misy z wodą i strumienie
    const W = 0x7fd0f0;
    g.add(cyl(3.4, 3.4, 0.8, STONE, 0, 0.4, 0, 24), cyl(3.05, 3.05, 0.06, W, 0, 0.8, 0, 24), cyl(0.5, 0.75, 2, STONE, 0, 1.6, 0, 12), cyl(1.8, 0.7, 0.45, STONE, 0, 2.4, 0, 20), cyl(1.6, 1.6, 0.06, W, 0, 2.62, 0, 20), cyl(0.28, 0.4, 1.1, STONE, 0, 3.1, 0, 10), cyl(0.9, 0.35, 0.3, STONE, 0, 3.65, 0, 16), cyl(0.78, 0.78, 0.06, W, 0, 3.8, 0, 16));
    const jet = (r0, y0, r1, y1, h, n) => { for (let i = 0; i < n; i++) { const [cx, cz] = at(1, i / n * TAU), P = (t) => new THREE.Vector3(cx * (r0 + (r1 - r0) * t), y0 + (y1 - y0) * t + h * 4 * t * (1 - t), cz * (r0 + (r1 - r0) * t)); g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([0, 0.25, 0.5, 0.75, 1].map(P)), 8, 0.045, 5), mat(0xd6f1fb))); } };
    jet(0.1, 3.85, 1.4, 2.65, 0.75, 8); jet(1.7, 2.6, 2.7, 0.85, 0.35, 12);
    return [0xe0518a, 0xf6c637, 0xf4f1ea];
  },
  loot(g) { // worek z łupem na stosie sztabek złota
    g.add(cyl(3.1, 3.4, 0.7, STONE, 0, 0.35, 0, 8));
    const bar = (x, y, z, r) => { const b = box(1.3, 0.34, 0.6, GOLD, x, y, z); b.rotation.y = r; g.add(b); };
    for (let i = 0; i < 12; i++) { const [x, z] = at(2.3, i / 12 * TAU); bar(x, 0.87, z, -i / 12 * TAU + Math.PI / 2); } for (let i = 0; i < 8; i++) { const [x, z] = at(1.75, i / 8 * TAU + 0.2); bar(x, 1.21, z, -i / 8 * TAU - 0.2 + Math.PI / 2); }
    const bag = new THREE.Mesh(new THREE.SphereGeometry(1.5, 18, 12), mat(0xb08d57)); bag.scale.y = 0.95; bag.position.y = 2.2; g.add(bag, cyl(0.42, 0.85, 0.6, 0xb08d57, 0, 3.7, 0, 14), cyl(0.5, 0.5, 0.16, 0x6b3f1d, 0, 3.95, 0, 14), cyl(0.8, 0.42, 0.45, 0xb08d57, 0, 4.2, 0, 10));
    const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d'); x.font = 'bold 120px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#1f5130'; x.fillText('$', 64, 70);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2, p = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.4), new THREE.MeshLambertMaterial({ map: tex, transparent: true, alphaTest: 0.4 })); p.position.set(Math.sin(a) * 1.53, 2.3, Math.cos(a) * 1.53); p.rotation.y = a; g.add(p); }
    return [0xf2c14e, 0xf08a24, 0xf4f1ea];
  },
};

export function buildRoundabouts(root, map) {
  for (const q of map.roundabouts || []) {
    const g = new THREE.Group(), top = q.lift + 0.02, arms = [], lines = [];
    for (const r of map.roads) if (r.kind === 'highway') for (const [ax, az, bx, bz] of [[r.ax, r.az, r.bx, r.bz], [r.bx, r.bz, r.ax, r.az]]) if (Math.hypot(ax - q.x, az - q.z) < 3) arms.push(Math.atan2(bz - az, bx - ax));
    // linie na jezdni: ciągła wokół wyspy, przerywana i trójkąty ustąp pierwszeństwa na wjazdach
    lines.push(flat(q.r + 0.35, q.r + 0.55, 0.15, 0xe6e4dc));
    for (const a of arms) for (let k = 0; k < 5; k++) { const d = q.R + 2.2, o = -(0.9 + k * 1.05), t = new THREE.Mesh(new THREE.CircleGeometry(0.42, 3, -Math.PI / 2).rotateX(-Math.PI / 2), mat(0xe6e4dc)); t.position.set(Math.cos(a) * d - Math.sin(a) * o, 0.17, Math.sin(a) * d + Math.cos(a) * o); t.rotation.y = -a + Math.PI / 2 + Math.PI / 2; lines.push(t); }
    const paint = new THREE.Mesh(mergeGeometries(lines.map((o) => { o.updateMatrix(); return o.geometry.applyMatrix4(o.matrix).toNonIndexed(); })), lam({ color: 0xe6e4dc, vertexColors: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }));
    paint.position.set(q.x, q.y, q.z); paint.receiveShadow = true; root.add(paint);
    // wyspa: krawężnik w biało-czerwone pola, kostka na obrzeżu, trawa
    for (let i = 0; i < 40; i++) { const a = i / 40 * TAU, [x, z] = at(q.r - 0.15, a), b = box(0.3, q.lift, q.r * TAU / 40, i % 2 ? 0xc8281e : 0xf2f2ee, x, q.lift / 2 + 0.03, z); b.rotation.y = -a; g.add(b); }
    g.add(flat(q.r - 1.5, q.r - 0.25, top, 0xc9c2b4), flat(0, q.r - 1.5, top, 0x5f9a3f));
    const D = new THREE.Group(), colors = DECO[q.deco](D); D.position.y = q.lift; g.add(D);
    flowers(g, q.core + 1.7, 36, colors, top);
    const baked = bake(g); baked.position.set(q.x, q.y, q.z);
    baked.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); root.add(baked);
  }
}
