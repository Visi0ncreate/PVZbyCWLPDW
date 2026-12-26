// v51: duża mapa pod [M] – okno, przybliżanie kółkiem, przesuwanie przeciąganiem, kliknięcie stawia punkt trasy (mapRoute.js), przyciski i legenda.
// Sam rysunek robi Hud.drawMap (ikony, trasy, gracze) na kafelkach z mapBase.js.
import { actionsOf, mouseKey } from './keys.js';
import { MapView, ZOOM_STEP, niceScale } from './mapView.js';
import { islandBounds } from './mapBase.js';

const $ = (id) => document.getElementById(id);
const SLOP = 5; // px – mniejszy ruch myszy to kliknięcie, większy to przesuwanie mapy
const PANS = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
const LEGEND = [
  ['policja', 'Komenda policji'], ['baza', 'Baza złodziei'], ['misja', 'Misja', 'thieves'], ['jubiler', 'Jubiler'], ['sredni-napad', 'Lombard, Stacja Paliw'], ['maly-napad', 'Sklep do okradzenia'],
  ['salon', 'Salon pojazdów'], ['sklep-bron', 'Sklep z bronią'], ['garaz', 'Garaż miejski'],
];

export class BigMap {
  constructor(hud) {
    this.hud = hud; this.g = hud.g;
    this.el = $('bigmap'); this.cv = $('bigmapCv'); this.ctx = this.cv.getContext('2d');
    this.el.style.setProperty('--team', this.g.team === 'police' ? '#3b82f6' : '#ef4444');
    this.view = new MapView(islandBounds(this.g.map));
    this.pins = []; this.held = new Set(); this.goal = null; this.drag = null; this.acc = 1; this.dirty = true;
    $('bmLegend').innerHTML = LEGEND.filter((q) => !q[2] || q[2] === this.g.team).map(([n, t]) => `<span><img src="img/map/${n}.png" alt="">${t}</span>`).join('');
    const ac = this.ac = new AbortController(), on = (t, ev, f, o = {}) => t.addEventListener(ev, f, { signal: ac.signal, ...o });
    const pos = (e) => { const r = this.cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    on(this.el, 'wheel', (e) => { e.preventDefault(); const d = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 300 : 1); this.zoom(Math.exp(-Math.max(-240, Math.min(240, d)) * 0.0026), ...pos(e)); }, { passive: false });
    on(this.cv, 'pointerdown', (e) => { if (e.button > 1) return; e.preventDefault(); this.goal = null; this.drag = [e.clientX, e.clientY]; this.from = this.drag; try { this.cv.setPointerCapture(e.pointerId); } catch { /* wskaźnik już puszczony */ } this.el.classList.add('drag'); });
    on(this.cv, 'pointermove', (e) => { if (!this.drag) return; if (this.from) { if (Math.hypot(e.clientX - this.from[0], e.clientY - this.from[1]) < SLOP) return; this.from = null; } this.view.pan(e.clientX - this.drag[0], e.clientY - this.drag[1]); this.drag = [e.clientX, e.clientY]; this.dirty = true; });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) on(this.cv, ev, () => { this.drag = null; this.el.classList.remove('drag'); });
    on(this.cv, 'click', (e) => { if (this.from) this.click(...pos(e), e.detail > 1); this.from = null; });
    on(this.cv, 'dblclick', (e) => this.zoom(2, ...pos(e)));
    on(this.el, 'contextmenu', (e) => { e.preventDefault(); if (e.target === this.cv) { this.hud.route.clear(); this.dirty = true; } });
    on(this.el, 'mousedown', (e) => e.preventDefault()); // przyciski nie przejmują klawiatury (Spacja to hamulec i skok)
    on($('bmIn'), 'click', () => this.zoom(ZOOM_STEP ** 2)); on($('bmOut'), 'click', () => this.zoom(ZOOM_STEP ** -2));
    on($('bmMe'), 'click', () => this.toMe()); on($('bmAll'), 'click', () => this.whole()); on($('bmClose'), 'click', () => this.toggle(false));
    on(document, 'keydown', (e) => this.onKey(e)); on(document, 'mousedown', (e) => this.onKey(mouseKey(e))); on(document, 'keyup', (e) => this.held.delete(e.code)); on(window, 'blur', () => this.held.clear());
  }

  get open() { return !this.el.classList.contains('hidden'); }

  // Otwarta mapa potrzebuje kursora; po zamknięciu mysz wraca do gry.
  toggle(on = !this.open) {
    if (on === this.open) return;
    this.el.classList.toggle('hidden', !on); this.held.clear(); this.drag = null; this.goal = null; this.el.classList.remove('drag');
    const g = this.g;
    if (on) { this.size(); this.view.reset(); this.dirty = true; this.acc = 1; g.mouseDown = g.aimHeld = false; if (document.pointerLockElement) { g.mapUnlock = true; document.exitPointerLock?.(); } }
    else { g.freeLook = true; if (!g.cctv?.on) g.requestLock(); }
  }

  // Kliknięcie: nowy punkt trasy, w pinezkę – jej miejsce, w postawiony punkt – usuwa go. Podwójne tylko przybliża, więc cofa pierwsze.
  click(px, py, double) {
    const R = this.hud.route, v = this.view; this.dirty = true;
    if (double) { R.dest = this.before; R.route = null; return; }
    this.before = R.dest;
    if (R.dest) { const [x, y] = v.toScreen(R.dest.x, R.dest.z); if (Math.abs(px - x) < 13 && py - y < 6 && py - y > -30) { R.clear(); return; } }
    const hit = this.pins.findLast(([x, y, h]) => { x /= this.dpr; y /= this.dpr; h /= this.dpr; return Math.abs(px - x) < h * 0.36 && py <= y && py > y - h; }); // ostatnia narysowana jest na wierzchu
    R.set(...(hit ? v.toWorld(hit[0] / this.dpr, (hit[1] + hit[3]) / this.dpr) : v.toWorld(px, py)), this.g.me);
  }

  onKey(e) {
    if (e.target?.tagName === 'INPUT' || e.target?.tagName === 'SELECT' || e.ctrlKey || e.metaKey) return;
    const acts = actionsOf(e.code), dir = acts.includes('zoomIn') ? 1 : acts.includes('zoomOut') ? -1 : 0;
    if (!this.open) { if (dir && !e.repeat) this.hud.zoomMini(dir); return; } // przy zamkniętej mapie te klawisze zmieniają zasięg minimapy
    if (dir) this.zoom(ZOOM_STEP ** (dir * 1.5));
    else if (PANS[e.code] && !acts.includes('map')) { e.preventDefault(); this.goal = null; this.held.add(e.code); }
  }

  // Płynne dojście do nowego kadru: cel liczymy od razu, a widok goni go w update().
  target() { if (!this.goal) { const v = this.view; this.goal = Object.assign(new MapView(v.b, v.w, v.h), { x: v.x, z: v.z, s: v.s }); } return this.goal; }
  zoom(k, px, py) { const v = this.view, t = this.target(); this.pivot = null; if (px != null) { const w = v.toWorld(px, py); t.zoomAt(k); this.pivot = { px, py, w }; } else t.zoomAt(k); }
  toMe() { const m = this.g.me; this.pivot = null; this.target().centre(m.x, m.z, Math.max(this.view.s, 2)); }
  whole() { this.pivot = null; this.target().reset(); }

  size() {
    const w = this.cv.clientWidth, h = this.cv.clientHeight; if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2, 2600 / w), cw = Math.round(w * dpr), ch = Math.round(h * dpr);
    // płótno zostaje na stronie między rundami, więc sam jego rozmiar nie wystarczy: nowa runda ma nowy kadr (view), jeszcze bez rozmiaru
    if (this.cv.width === cw && this.cv.height === ch && this.dpr === dpr && this.view.w === w && this.view.h === h) return;
    this.cv.width = cw; this.cv.height = ch; this.dpr = dpr; this.view.resize(w, h); this.goal = null; this.dirty = true;
  }

  update(dt) {
    if (!this.open) return;
    this.size();
    const v = this.view, t = this.goal;
    if (this.held.size) { let x = 0, z = 0; for (const k of this.held) { x += PANS[k][0]; z += PANS[k][1]; } v.pan(x * 700 * dt, z * 700 * dt); this.dirty = true; }
    if (t) {
      const f = 1 - Math.exp(-dt * 14), done = Math.abs(Math.log(t.s / v.s)) < 0.002;
      const s = done ? t.s : v.s * (t.s / v.s) ** f;
      if (this.pivot) { const p = this.pivot; v.s = s; v.x = p.w[0] - (p.px - v.w / 2) / s; v.z = p.w[1] - (p.py - v.h / 2) / s; v.limit(); if (done) this.goal = null; }
      else { const near = Math.hypot(t.x - v.x, t.z - v.z) * s < 0.5; v.s = s; v.x += (t.x - v.x) * (near ? 1 : f); v.z += (t.z - v.z) * (near ? 1 : f); if (done && near) this.goal = null; }
      this.dirty = true;
    }
    this.acc += dt;
    if (!this.dirty && this.acc < 0.05) return; // w ruchu co klatkę, w spoczynku 20 razy na sekundę
    this.acc = 0; this.dirty = !this.hud.drawMap(this.ctx, this.cv.width, true);
    const m = niceScale(150 / v.s), px = Math.round(m * v.s);
    this.hud.css('bmBar', 'width', px + 'px'); this.hud.text('bmDist', m >= 1000 ? m / 1000 + ' km' : m + ' m');
    this.hud.cls('bmIn', 'off', v.s >= 5.99); this.hud.cls('bmOut', 'off', v.zoom < 1.001);
  }

  dispose() { this.ac.abort(); this.el.classList.add('hidden'); }
}
