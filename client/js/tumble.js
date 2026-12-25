// v68: koziołkowanie po wyskoku z jadącego auta. t = 0..1 (postęp), dur – ile trwa cały upadek (s).
import * as THREE from 'three';
const _e = new THREE.Euler(), ease = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const TUCK = 0.52; // m – wysokość środka zwiniętego ciała nad ziemią, wokół niego obraca się postać
const PIVOT = 1.13; // środek zwiniętego ciała w układzie modelu
export function tumblePose(u, t, dur = 1.2) {
  const set = (n, x, y = 0, z = 0) => ((u.bones ||= {})[n] ||= u.model.getObjectByName(n))?.quaternion.setFromEuler(_e.set(x, y, z));
  const turns = dur > 1.35 ? 3 : dur > 1.05 ? 2 : 1, q = Math.min(1, t / 0.8), a = (1 - (1 - q) ** 2) * Math.PI * 2 * turns; // tyle obrotu, ile drogi (bailFade)
  const k = 1 - ease((t - 0.8) / 0.2), flop = Math.sin(a * 1.3) * 0.18 * k, mix = (x, y) => x + (y - x) * k; // k – jak bardzo zwinięty
  for (const [s, m] of [['L', 1], ['R', -1]]) {
    set('UpperLeg_' + s, mix(-0.5, -1.75 + m * flop), 0, m * 0.12 * k); set('LowerLeg_' + s, mix(0.9, 1.9 - m * flop)); set('Foot_' + s, mix(-0.4, 0.3));
    set('UpperArm_' + s, mix(-0.3, -1.35 - m * flop), 0, m * mix(0.2, 0.3)); set('LowerArm_' + s, mix(-0.4, -1.5), 0, -m * 0.3 * k); set('Hand_' + s, 0);
  }
  set('Spine', mix(0.25, 0.55)); set('Chest', mix(0.1, 0.35)); set('Neck', mix(-0.1, 0.4)); set('Head', mix(-0.1, 0.4));
  const M = u.model, h = mix(PIVOT - 0.12, TUCK), c = Math.cos(a), s = Math.sin(a); // obrót wokół środka ciała, a nie stóp
  M.rotation.x = Math.atan2(s, c); // w granicach ±180°, bo przejście do stania (applyFade) prostuje ten kąt wprost
  M.position.set(0, h - PIVOT * c, -PIVOT * s);
}
