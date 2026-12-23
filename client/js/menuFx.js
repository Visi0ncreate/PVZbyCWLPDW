// v49: ruch w tle menu – deszcz na płótnie i lekkie przesunięcie sceny za myszą. W grze nic się tu nie liczy.
const calm = matchMedia('(prefers-reduced-motion: reduce)');
export function startMenuFx() {
  const c = document.getElementById('bgRain'), x = c.getContext('2d'), shots = document.querySelectorAll('.bg-shot'), drops = [];
  let w = 0, h = 0, last = 0, mx = 0, my = 0, px = 0, py = 0;
  const fit = () => { w = c.width = innerWidth; h = c.height = innerHeight; const n = Math.round((w * h) / 9000); drops.length = 0; for (let i = 0; i < n; i++) drops.push({ x: Math.random() * 1.2 * w, y: Math.random() * h, z: 0.35 + Math.random() * 0.65 }); };
  addEventListener('resize', fit); fit();
  addEventListener('pointermove', (e) => { mx = e.clientX / w - 0.5; my = e.clientY / h - 0.5; });
  const frame = (t) => {
    requestAnimationFrame(frame);
    if (document.body.classList.contains('in-game') || document.hidden || calm.matches || t - last < 15) return;
    const dt = Math.min(0.05, (t - last) / 1000); last = t;
    x.clearRect(0, 0, w, h); x.lineCap = 'round';
    for (const d of drops) {
      const len = 26 * d.z + 8; d.y += dt * 1350 * d.z; d.x -= dt * 230 * d.z;
      if (d.y > h + len) { d.y = -len; d.x = Math.random() * 1.2 * w; }
      x.strokeStyle = `rgba(190,212,255,${0.05 + 0.15 * d.z * d.z})`; x.lineWidth = 0.6 + d.z * 0.8;
      x.beginPath(); x.moveTo(d.x, d.y); x.lineTo(d.x + len * 0.17, d.y - len); x.stroke();
    }
    px += (mx - px) * Math.min(1, dt * 3); py += (my - py) * Math.min(1, dt * 3);
    for (const s of shots) s.style.transform = `translate3d(${(-px * 22).toFixed(2)}px, ${(-py * 12).toFixed(2)}px, 0)`;
  };
  requestAnimationFrame(frame);
}
