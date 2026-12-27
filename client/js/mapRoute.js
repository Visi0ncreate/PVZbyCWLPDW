// Punkt postawiony kliknięciem na mapie pod [M] i trasa do niego (duża mapa i minimapa). Widzi ją tylko ten gracz.
import { findRoute, distText } from './route.js';

const COL = '#fff', DARK = 'rgba(8,12,20,.8)'; // biel z ciemnym brzegiem – trasy misji są pomarańczowe, fioletowe i czerwone
const REACH = 22;   // m od punktu, przy których trasa znika
const FONT = 'Rajdhani, system-ui, sans-serif';

export class MapRoute {
  constructor(map) { this.map = map; this.dest = null; this.route = null; this.t = 0; }

  set(x, z, me) { this.dest = { x, z, r: Math.min(REACH, Math.hypot(x - me.x, z - me.z) / 2) }; this.route = null; } // tuż obok gracza punkt nie znika od razu
  clear() { this.dest = this.route = null; }

  // Co ćwierć sekundy trasa od nowa, jeśli gracz się ruszył. straight – lot albo pływanie: linia prosta.
  update(dt, me, straight) {
    const d = this.dest; if (!d) return;
    if (Math.hypot(me.x - d.x, me.z - d.z) < d.r) { this.clear(); return; }
    this.t -= dt;
    if (this.route && (this.t > 0 || (straight === this.straight && Math.hypot(me.x - this.x, me.z - this.z) < 2))) return;
    this.t = 0.25; this.x = me.x; this.z = me.z; this.straight = straight;
    this.route = straight ? { pts: [[me.x, me.z], [d.x, d.z]], len: Math.hypot(me.x - d.x, me.z - d.z), i0: null, i1: null } : findRoute(this.map, me.x, me.z, d.x, d.z);
  }

  // Linia pod ikonami. s – piksele na metr.
  drawLine(ctx, P, k, s, me) {
    const r = this.route; if (!r) return;
    const q = r.pts.map(([x, z], i) => (i ? P(x, z) : P(me.x, me.z))), n = q.length - 1;
    const path = (a, b) => {
      ctx.beginPath(); ctx.moveTo(...q[a]);
      for (let i = a + 1; i < b; i++) { // zakręty zaokrąglone tak jak drogi na mapie
        const la = Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]), lb = Math.hypot(q[i + 1][0] - q[i][0], q[i + 1][1] - q[i][1]);
        const cos = la && lb ? ((q[i - 1][0] - q[i][0]) * (q[i + 1][0] - q[i][0]) + (q[i - 1][1] - q[i][1]) * (q[i + 1][1] - q[i][1])) / (la * lb) : 0;
        ctx.arcTo(...q[i], ...q[i + 1], Math.min(17 * s, Math.min(la, lb) * 0.45 * Math.tan(Math.acos(Math.max(-1, Math.min(1, cos))) / 2)));
      }
      ctx.lineTo(...q[b]);
    };
    ctx.save(); ctx.lineCap = ctx.lineJoin = 'round';
    const draw = (a, b, dots) => { if (b <= a) return; path(a, b); ctx.setLineDash(dots ? [0.1, 8 * k] : []); ctx.strokeStyle = DARK; ctx.lineWidth = 7.5 * k; ctx.stroke(); ctx.strokeStyle = COL; ctx.lineWidth = 4.5 * k; ctx.stroke(); };
    if (r.i0 == null) draw(0, n, true); else { draw(0, r.i0, true); draw(r.i1, n, true); draw(r.i0, r.i1); }
    ctx.restore();
  }

  // Znacznik celu nad ikonami; na minimapie poza zasięgiem – strzałka przy krawędzi. R – promień minimapy.
  drawPin(ctx, P, inView, upright, k, full, R) {
    const d = this.dest; if (!d) return;
    const [x, y] = P(d.x, d.z);
    if (!inView(x, y)) {
      if (full) return;
      const a = Math.atan2(y, x), rr = R - 14 * k; ctx.save(); ctx.translate(Math.cos(a) * rr, Math.sin(a) * rr); ctx.rotate(a); ctx.fillStyle = COL; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5 * k;
      ctx.beginPath(); ctx.moveTo(10 * k, 0); ctx.lineTo(-6 * k, -8 * k); ctx.lineTo(-6 * k, 8 * k); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore(); return;
    }
    upright(x, y, () => {
      const r = (full ? 8 : 6.5) * k; ctx.fillStyle = COL; ctx.strokeStyle = DARK; ctx.lineWidth = 2 * k;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-r * 0.86, -r * 1.5); ctx.arc(0, -r * 2, r, Math.PI * 0.83, Math.PI * 2.17); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#10151f'; ctx.beginPath(); ctx.arc(0, -r * 2, r * 0.38, 0, 7); ctx.fill();
      if (!full || !this.route) return;
      const t = distText(this.route.len); ctx.fillStyle = COL; ctx.font = `700 ${15 * k}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.lineWidth = 4 * k; ctx.strokeText(t, 0, 4 * k); ctx.fillText(t, 0, 4 * k); ctx.textBaseline = 'alphabetic';
    });
  }
}
