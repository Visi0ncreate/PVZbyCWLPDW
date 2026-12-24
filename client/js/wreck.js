// v64: rozbite auto na podwórku bazy złodziei. Prawdziwy model z gry z mocno przerdzewiałym lakierem, bez trzech kół, na pustakach,
// z wybitymi szybami i otwartymi drzwiami. Otoczenie (pustaki, opony, skrzynka) i kolizja: basesExterior.js i shared/bases.js.
import * as THREE from 'three';
import { buildVehicle, setGlass, setDoor, vehicleDetail } from './models.js';
import { PANE } from '/shared/vehicles.js';

const DEF = { id: 'baseWreck', team: 'civ', kind: 'car', body: 'muscle', paint: 0xb4551c, wreck: true };
const FAR = 110;
export class Wrecks {
  constructor(g) {
    this.scene = g.scene; this.g = g; this.list = [];
    for (const b of g.map.allBases) for (const q of b.yard || []) if (q.kind === 'wreck') { const p = b.local(q.lx, q.lz); this.list.push({ x: p.x, z: p.z, y: (b.y ?? 0) + 0.05, rot: b.rot || 0, obj: null }); }
  }
  build(w) {
    const o = buildVehicle(DEF), u = o.userData, car = new THREE.Group();
    u.wheels.forEach((q) => { if (!/FR$/.test(q.name)) q.visible = false; else { q.rotation.y = 0.5; q.rotation.z = 0.08; } }); // zostało jedno, skręcone koło
    if (u.shadow) u.shadow.visible = true;
    setGlass(o, (1 << PANE.FRONT) | (1 << PANE.FL) | (1 << PANE.RR)); setDoor(o, 0, 0.85);
    o.position.y = 0.1; o.rotation.set(0.018, 0, 0.03); car.add(o); car.position.set(w.x, w.y, w.z); car.rotation.y = w.rot; this.scene.add(car); w.obj = car; w.car = o; vehicleDetail(o, 1, true);
  }
  update(cam) {
    let made = false;
    for (const w of this.list) {
      const d = Math.hypot(cam.x - w.x, cam.z - w.z), vis = d < FAR;
      if (vis && !w.obj && !made) { made = true; this.build(w); }
      if (w.obj) w.obj.visible = vis;
    }
  }
}
