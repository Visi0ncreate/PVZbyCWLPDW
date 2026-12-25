// v45: monitoring miejski w komendzie. [E] w pokoju monitoringu = pełny ekran z wybranej kamery na żywo (kamera gry staje na maszcie,
// więc widać prawdziwych graczy, auta i przechodniów), a monitory w pokoju pokazują po kolei wszystkie kamery (obraz do tekstury).
import { actionsOf } from './keys.js';
import { trWorld } from './tr.js';
import * as THREE from 'three';
import { cctvOf, inCctvRoom } from '/shared/cctv.js';
import * as sfx from './audio.js';

const RW = 384, RH = 216, ALARM_SEC = 60, SWEEP = { low: 0.6, medium: 0.35, high: 0.2 }; // co ile sekund odświeża się kolejny monitor
const PASS = new Set(['map', 'score', 'chatAll', 'chatTeam', 'quality', 'fps']); // mapa, wyniki i czat działają też przy kamerach
const pad = (n) => String(n).padStart(2, '0');

export class CctvClient {
  constructor(g) {
    this.g = g; Object.assign(this, cctvOf(g.map));
    this.active = null; this.view = 0; this.last = 0; this.alarms = new Map(); // numer kamery → do kiedy świeci alarm
    this.screens = null; this.nextT = 0; this.k = 0;
    const el = this.el = document.createElement('div'); el.id = 'cctv'; el.className = 'hidden';
    el.innerHTML = '<div class="cc-lines"></div><div class="cc-head"><b class="cc-rec">● NA ŻYWO</b><span class="cc-name"></span><span class="cc-alarm">NAPAD</span></div><div class="cc-time"></div><div class="cc-foot"><div class="cc-list"></div><div class="cc-keys"><b>‹left›</b> / <b>‹right›</b> albo <b>1–5</b> – kamera · <b>‹fwd›</b> / <b>‹back›</b> – ujęcie · <b>‹interact›</b> – wyjdź</div></div>';
    document.getElementById('hud').prepend(el);
    this.cam = new THREE.PerspectiveCamera(66, RW / RH, 0.3, 700);
  }
  get on() { return this.active != null; }
  get shot() { return this.cams[this.active].views[this.view]; }
  // punkt, z którego patrzę: kamera miejska albo moja postać (wnętrza, deszcz i piętra jubilera zależą od niego)
  get eye() { if (!this.on) return this.g.me; const v = this.shot; return { x: v.x, y: v.floor || this.view ? v.ty : v.y, z: v.z }; }
  usable() { const g = this.g; return g.team === 'police' && g.snap?.me.st === 'alive' && !g.myVehicle && inCctvRoom(g.map, g.me); }
  alarm(i) { const c = this.cams[i]; return c.jeweler ? !!this.g.snap?.jw?.al : (this.alarms.get(i) || 0) > this.g.gameSec(); }

  onEvent(ev) {
    if (ev.tg == null) return; const c = this.cams.find((q) => q.tg === ev.tg); if (!c) return;
    if (ev.kind === 'heistAlert') this.alarms.set(c.i, this.g.gameSec() + ALARM_SEC); else if (ev.kind === 'heistEnd') this.alarms.delete(c.i);
  }
  context() {
    if (!this.usable()) return null; const c = this.cams.find((q) => this.alarm(q.i));
    return { text: `[E] Monitoring miejski – kamery na żywo${c ? ` · NAPAD: ${c.town}, ${c.place}` : ''}`, action: () => this.open() };
  }

  open() {
    const g = this.g, c = this.cams.find((q) => this.alarm(q.i));
    g.releaseKeys(); g.aimHeld = g.mouseDown = false; g.zoom = 0; document.getElementById('scope')?.classList.remove('on'); document.body.classList.remove('ads');
    this.show(c ? c.i : this.last, c ? 1 : 0); document.body.classList.add('cctv'); this.el.classList.remove('hidden');
  }
  show(i, view = 0) {
    const n = this.cams.length; i = ((i % n) + n) % n;
    if (i !== this.active) this.g.net.send({ t: 'cctv', i });
    this.active = this.last = i; this.view = view % this.cams[i].views.length; this.sig = ''; sfx.playLock?.(true, 0.4);
    this.el.classList.remove('cut'); void this.el.offsetWidth; this.el.classList.add('cut'); // krótkie śnieżenie przy przełączaniu
  }
  close() {
    if (!this.on) return; this.active = null; this.g.net.send({ t: 'cctv', i: null });
    document.body.classList.remove('cctv'); this.el.classList.add('hidden'); this.g.releaseKeys();
  }
  // Klawisze przy kamerach; true = klawisz obsłużony (postać się nie rusza)
  onKey(k, e) {
    const acts = actionsOf(k), is = (...ids) => ids.some((a) => acts.includes(a));
    if (acts.some((a) => PASS.has(a))) return false;
    e.preventDefault?.(); if (e.repeat) return true;
    const V = this.cams[this.active].views.length, d = /^(?:Digit|Numpad)([1-9])$/.exec(k);
    if (d && this.cams[d[1] - 1]) this.show(d[1] - 1);
    else if (k === 'ArrowLeft' || is('left')) this.show(this.active - 1); else if (k === 'ArrowRight' || is('right')) this.show(this.active + 1);
    else if (k === 'ArrowUp' || k === 'Space' || is('fwd')) this.show(this.active, this.view + 1); else if (k === 'ArrowDown' || is('back')) this.show(this.active, this.view + V - 1);
    else if (k === 'Escape' || is('interact', 'vehicle')) this.close();
    return true;
  }

  // Ustawia kamerę gry w miejscu kamery miejskiej (zamiast updateCamera gracza).
  pose(cam, v = this.shot) {
    if (cam.fov !== v.fov) { cam.fov = v.fov; cam.updateProjectionMatrix(); }
    cam.position.set(v.x, v.y, v.z); cam.up.set(0, 1, 0); cam.lookAt(v.tx, v.ty, v.tz);
  }

  update() {
    if (!this.on) return; if (!this.usable()) { this.close(); return; }
    const t = Math.max(0, Math.floor(this.g.setup.roundDurationSec - this.g.snap.tl)), al = this.cams.map((c) => this.alarm(c.i)), sig = `${this.active}|${this.view}|${t}|${al}`;
    if (sig === this.sig) return; this.sig = sig;
    const c = this.cams[this.active], q = (s) => this.el.querySelector(s);
    q('.cc-name').textContent = `KAM ${c.i + 1} · ${c.town} · ${c.place} · ${c.views[this.view].name}`;
    q('.cc-time').textContent = `czas rundy ${pad(Math.floor(t / 60))}:${pad(t % 60)}`; this.el.classList.toggle('alarm', al[this.active]);
    q('.cc-list').innerHTML = this.cams.map((p) => `<span class="${p.i === this.active ? 'on' : ''}${al[p.i] ? ' al' : ''}"><b>${p.i + 1}</b>${p.town}<i>${p.place}</i></span>`).join('');
  }

  // ---------------------------------------------------------------- monitory w pokoju
  buildScreens() {
    const e = this.g.interiors.list.find((q) => q.group?.userData.cctv); if (!e) return false;
    const plane = new THREE.PlaneGeometry(1, 1);
    this.screens = this.cams.map((c) => {
      const rt = new THREE.WebGLRenderTarget(RW, RH, { type: THREE.HalfFloatType, samples: 2 });
      return { c, rt, mat: new THREE.MeshBasicMaterial({ map: rt.texture, color: 0x000000, fog: false }), lab: [0, 1].map((al) => new THREE.MeshBasicMaterial({ map: caption(c, al), transparent: true, depthWrite: false, fog: false })), over: [] };
    });
    for (const [m, i] of e.group.userData.cctv) {
      const s = this.screens[i]; if (!s) continue;
      const put = (mat, dz) => { const o = new THREE.Mesh(plane, mat); o.matrixAutoUpdate = false; o.matrix.copy(m).multiply(new THREE.Matrix4().makeTranslation(0, 0, dz)); o.userData.noAO = true; e.group.add(o); o.updateMatrixWorld(true); return o; };
      put(s.mat, 0); s.over.push(put(s.lab[0], 0.004));
    }
    return true;
  }
  // Jedna kamera na raz: mały obraz z ulicy zapisany do tekstury. Działa tylko, gdy policjant jest w pokoju i nie ogląda dużego obrazu.
  renderWall(now) {
    const g = this.g; if (this.on || g.team !== 'police' || !g.snap || now < this.nextT || !inCctvRoom(g.map, g.me)) return;
    if (!this.screens && !this.buildScreens()) return;
    this.nextT = now + (this.k < this.cams.length ? 0.1 : SWEEP[g.quality] || 0.35);
    const hot = this.cams.filter((c) => this.alarm(c.i)), s = this.screens[hot.length && this.k % 2 ? hot[(this.k >> 1) % hot.length].i : this.k % this.cams.length]; this.k++;
    for (const q of this.screens) { const L = q.lab[this.alarm(q.c.i) ? 1 : 0]; for (const o of q.over) o.material = L; }
    const r = g.renderer, W = g.world, C = W.culler, v = s.c.views[0], P = C.p, near = [], sky = W.sky.position.clone();
    this.pose(this.cam, v);
    C.p = { ...P, viewDist: 420, propDist: 160, detailDist: 110, treeLod: 60, cropDist: 0 }; C.dirty = true; C.update(this.cam.position); W.sky.position.copy(this.cam.position);
    for (const m of [g.npcs.peds, g.npcs.cars]) for (const n of m.values()) if (n.seen > now - 0.9 && !n.obj.visible && Math.hypot(n.x - v.x, n.z - v.z) < 110) { n.obj.visible = true; near.push(n.obj); }
    const au = r.shadowMap.autoUpdate, rt0 = r.getRenderTarget(); r.shadowMap.autoUpdate = false;
    for (const q of near) q.updateMatrixWorld(true);
    r.setRenderTarget(s.rt); r.clear(); r.render(g.scene, this.cam); r.setRenderTarget(rt0);
    r.shadowMap.autoUpdate = au; for (const o of near) o.visible = false;
    C.p = P; C.dirty = true; C.update(g.camera.position); W.sky.position.copy(sky); s.mat.color.setHex(0xe4eef2);
  }
  dispose() { document.body.classList.remove('cctv'); this.el.remove(); for (const s of this.screens || []) { s.rt.dispose(); for (const m of s.lab) { m.map.dispose(); m.dispose(); } } }
}

function caption(c, alarm) {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 288; const x = cv.getContext('2d');
  x.fillStyle = 'rgba(0,0,0,.62)'; x.fillRect(0, 238, 512, 50); x.font = '700 32px Rajdhani, system-ui, sans-serif'; x.textBaseline = 'middle'; x.fillStyle = '#fff'; x.fillText(`${c.i + 1}  ${trWorld(c.town)} · ${trWorld(c.place)}`, 14, 265, 484);
  if (alarm) { x.strokeStyle = '#ff2d2d'; x.lineWidth = 16; x.strokeRect(8, 8, 496, 272); x.fillStyle = '#ff2d2d'; x.fillRect(16, 16, 134, 46); x.fillStyle = '#fff'; x.fillText('NAPAD', 34, 41); } else { x.fillStyle = '#ff3b30'; x.beginPath(); x.arc(28, 28, 9, 0, 7); x.fill(); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
