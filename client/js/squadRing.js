// v74: białe koło wokół szefa ekipy w świecie gry – tylko brzeg: kreska na ziemi i niska poświata nad nią, środek jest pusty.
import * as THREE from 'three';

const N = 180, WALL = 4, LINE = 1.1;
export class SquadRing {
  constructor(scene, surface) {
    this.surface = surface; this.x = this.z = this.r = null;
    const strip = (rows) => { const g = new THREE.BufferGeometry(), idx = []; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((N + 1) * rows * 3), 3)); for (let i = 0; i < N; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } g.setIndex(idx); return g; };
    const base = { color: 0xffffff, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false };
    this.line = new THREE.Mesh(strip(2), new THREE.MeshBasicMaterial({ ...base, opacity: 0.9, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    const wg = strip(2), col = new Float32Array((N + 1) * 2 * 4); // dół jasny, góra przezroczysta
    for (let i = 0; i <= N; i++) col.set([1, 1, 1, 0.35, 1, 1, 1, 0], i * 8);
    wg.setAttribute('color', new THREE.BufferAttribute(col, 4));
    this.wall = new THREE.Mesh(wg, new THREE.MeshBasicMaterial({ ...base, vertexColors: true, opacity: 0.8 }));
    this.obj = new THREE.Group(); this.obj.add(this.line, this.wall); this.obj.visible = false; this.line.frustumCulled = this.wall.frustumCulled = false; this.line.renderOrder = 3; this.wall.renderOrder = 4;
    scene.add(this.obj);
  }
  update(c, now, warn) {
    this.obj.visible = !!c; if (!c) return;
    const k = warn ? 0.65 + 0.35 * Math.sin(now * 9) : 1; this.line.material.opacity = 0.9 * k; this.wall.material.opacity = (warn ? 1.4 : 0.8) * k;
    if (this.r === c.r && Math.abs(c.x - this.x) < 0.05 && Math.abs(c.z - this.z) < 0.05) return;
    this.x = c.x; this.z = c.z; this.r = c.r;
    const L = this.line.geometry.attributes.position, W = this.wall.geometry.attributes.position;
    for (let i = 0; i <= N; i++) {
      const a = (i % N) / N * Math.PI * 2, sx = Math.sin(a), cz = Math.cos(a), x = c.x + sx * c.r, z = c.z + cz * c.r;
      const x0 = x - sx * LINE, z0 = z - cz * LINE, y = this.surface(x, z) + 0.25, y0 = this.surface(x0, z0) + 0.25;
      L.setXYZ(i * 2, x0, y0, z0); L.setXYZ(i * 2 + 1, x, y, z); W.setXYZ(i * 2, x, y - 0.6, z); W.setXYZ(i * 2 + 1, x, y + WALL, z);
    }
    L.needsUpdate = W.needsUpdate = true;
  }
}
