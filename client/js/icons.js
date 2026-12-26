// Ikonki do sklepów renderowane z tych samych modeli 3D (jeden ukryty renderer),
// oraz mały podgląd 3D obracającego się pojazdu/broni.
import * as THREE from 'three';
import { buildVehicle, buildWeapon } from './models.js';
import { makeEnvironment } from './sky.js';
import { ITEM_BY_ID } from '/shared/items.js';

let renderer, scene, camera, rim;
const cache = new Map();

function setup() {
  if (renderer) return;
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(160, 110);
  scene = new THREE.Scene();
  scene.environment = makeEnvironment(renderer, true).texture; scene.environmentIntensity = 0.8;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x556070, 1.5));
  const d = new THREE.DirectionalLight(0xfff2de, 2.4); d.position.set(3, 5, 4); scene.add(d);
  rim = new THREE.DirectionalLight(0xdce8ff, 7); rim.position.set(-1, 2.5, 5); rim.visible = false; scene.add(rim); // tylko broń: ciemna stal ma być czytelna na ciemnym tle
  camera = new THREE.PerspectiveCamera(30, 160 / 110, 0.05, 100);
}

function frame(obj) {
  const bb = new THREE.Box3().setFromObject(obj);
  const size = bb.getSize(new THREE.Vector3()), c = bb.getCenter(new THREE.Vector3());
  const r = Math.max(size.x, size.y, size.z);
  camera.position.set(c.x + r * 1.25, c.y + r * 0.7, c.z + r * 1.5);
  camera.lookAt(c);
}

export function vehicleIcon(def) {
  const key = 'v:' + def.id;
  if (cache.has(key)) return cache.get(key);
  setup();
  const obj = buildVehicle(def);
  obj.rotation.y = -0.5;
  scene.add(obj); frame(obj);
  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL();
  scene.remove(obj);
  cache.set(key, url);
  return url;
}

export function weaponIcon(w) {
  const key = 'w:' + w.id;
  if (cache.has(key)) return cache.get(key);
  setup();
  const obj = buildWeapon(w.model);
  const vest = w.model === 'vest'; // v67: kamizelka przodem do kamery (broń – bokiem)
  obj.rotation.y = vest ? 0.35 : -Math.PI / 2 + 0.25; obj.rotation.z = vest ? 0 : 0.1;
  scene.add(obj); frame(obj);
  camera.position.set(camera.position.x * 0.2, camera.position.y, camera.position.z);
  const c = new THREE.Box3().setFromObject(obj).getCenter(new THREE.Vector3()); camera.lookAt(c);
  camera.position.lerp(c, vest ? -0.35 : 0.14); rim.visible = true; scene.environmentIntensity = 2.2;
  renderer.render(scene, camera);
  rim.visible = false; scene.environmentIntensity = 0.8;
  const url = renderer.domElement.toDataURL();
  scene.remove(obj);
  cache.set(key, url);
  return url;
}

// Podgląd 3D w sklepie: obracający się model w podanym <canvas>.
export class Preview {
  // Jeden podgląd (i jeden kontekst WebGL) na element <canvas> – kolejne rundy używają tego samego.
  static for(canvas) { return canvas.__preview || (canvas.__preview = new Preview(canvas)); }
  constructor(canvas) {
    this.r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.r.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.scene = new THREE.Scene();
    this.scene.environment = makeEnvironment(this.r, true).texture; this.scene.environmentIntensity = 0.8;
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x556070, 1.4));
    const d = new THREE.DirectionalLight(0xfff2de, 2.4); d.position.set(3, 5, 4); this.scene.add(d);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(6, 32), new THREE.MeshLambertMaterial({ color: 0x2a3140 }));
    floor.rotation.x = -Math.PI / 2; this.scene.add(floor);
    this.cam = new THREE.PerspectiveCamera(35, 1, 0.05, 200);
    this.obj = null; this.running = false;
  }
  show(kind, def) {
    const key = kind + def.id + ':' + (def.paint ?? ''); // v25: podgląd z lakierem z tuningu
    if (this.current === key) { if (!this.running) { this.running = true; this.loop(); } return; }
    this.current = key;
    if (this.obj) this.scene.remove(this.obj);
    this.obj = kind === 'vehicle' ? buildVehicle(def) : buildWeapon(def.model);
    if (kind === 'weapon') { this.obj.scale.setScalar(4); this.obj.position.y = 1; }
    this.scene.add(this.obj);
    const bb = new THREE.Box3().setFromObject(this.obj);
    const size = bb.getSize(new THREE.Vector3()), c = bb.getCenter(new THREE.Vector3());
    const r = Math.max(size.x, size.y, size.z);
    this.cam.position.set(r * 1.2, c.y + r * 0.6, r * 1.4); this.cam.lookAt(c);
    if (!this.running) { this.running = true; this.loop(); }
  }
  loop() {
    if (!this.running) return;
    const cv = this.r.domElement;
    const w = cv.clientWidth, h = cv.clientHeight;
    if (w && (cv.width !== w || cv.height !== h)) { this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); }
    if (this.obj) { this.obj.rotation.y += 0.01; const u = this.obj.userData; if (u.rotor) u.rotor.rotation.y += 0.2; }
    this.r.render(this.scene, this.cam);
    requestAnimationFrame(() => this.loop());
  }
  stop() { this.running = false; }
}

// Ikonka dowolnego przedmiotu ekwipunku (broń, kajdanki, apteczka, wytrych).
export function itemIcon(id) {
  const def = ITEM_BY_ID[id];
  if (!def) return '';
  try { return weaponIcon({ id: def.id, model: def.model }); } catch { return ''; }
}
