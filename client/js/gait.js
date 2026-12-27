// v53: ruch postaci liczony na bieżąco (zamiast sztywnych klipów) – chód, bieg, kucanie, skok, stanie i trzymanie broni.
// Stopy mają cele na ziemi (IK), więc przy każdej prędkości i w każdym kierunku kroki pasują do ruchu i nie ślizgają się.
// Każda klatka liczy pozę OD ZERA i zapisuje wszystkie kości: nic się nie sumuje, więc postać nie może zacząć się kręcić.
// Klatka piersiowa i głowa zawsze patrzą przed siebie (przód = +Z), skręcają tylko miednica i nogi.
// Ten sam kod porusza graczami (police/thief*.glb) i przechodniami (human.glb) – różnią się tylko nazwami kości.
import * as THREE from 'three';

const SLOTS = ['hips', 'spine', 'chest', 'neck', 'head', 'uaL', 'laL', 'haL', 'uaR', 'laR', 'haR', 'ulL', 'llL', 'ftL', 'ulR', 'llR', 'ftR'];
const PAR = [-1, 0, 1, 2, 3, 2, 5, 6, 2, 8, 9, 0, 11, 12, 0, 14, 15];
const [HIPS, SPINE, CHEST, NECK, HEAD] = [0, 1, 2, 3, 4], ARM = { L: 5, R: 8 }, LEG = { L: 11, R: 14 }, SIDES = ['L', 'R'];
export const TEAM_BONES = ['Hips', 'Spine', 'Chest', 'Neck', 'Head', 'UpperArm_L', 'LowerArm_L', 'Hand_L', 'UpperArm_R', 'LowerArm_R', 'Hand_R', 'UpperLeg_L', 'LowerLeg_L', 'Foot_L', 'UpperLeg_R', 'LowerLeg_R', 'Foot_R'];
export const CIVIL_BONES = ['Bone', 'spine', 'chest', 'neck', 'head', 'upperarmL', 'forearmL', 'handL', 'upperarmR', 'forearmR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'];

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const PI = Math.PI, TAU = PI * 2;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const damp = (v, to, rate, dt) => v + (to - v) * (1 - Math.exp(-rate * dt)); // tak samo płynnie przy 20 i 144 FPS

// --- narzędzia (bez tworzenia obiektów w pętli gry)
const _m = new THREE.Matrix4(), _x = V(), _y = V(), _z = V(), _a = V(), _b = V(), _c = V(), _e = V(), _k = V(), _pv = V(), _T = V(), _h = V();
const _q = Q(), _q2 = Q(), _eu = new THREE.Euler(0, 0, 0, 'YXZ');
const D = SLOTS.map(Q), P = SLOTS.map(V); // poza: obroty (względem spoczynku) i stawy w układzie modelu
const eul = (q, x, y, z) => q.setFromEuler(_eu.set(x, y, z, 'YXZ'));
// układ odcinka kości: -Y wzdłuż kości, +Z w stronę „przodu” (kolano, biceps) – pilnuje też skrętu wokół osi kości
function basis(out, dir, fwd) {
  _y.copy(dir).normalize().negate(); _z.copy(fwd).addScaledVector(_y, -fwd.dot(_y));
  if (_z.lengthSq() < 1e-8) _z.set(0, 0, 1).addScaledVector(_y, -_y.z);
  _z.normalize(); _x.crossVectors(_y, _z);
  return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
}

const _ax = V();
function hinge(out, dir) { _y.copy(dir).normalize().negate(); _z.crossVectors(_ax, _y).normalize(); return out.setFromRotationMatrix(_m.makeBasis(_ax, _y, _z)); }

// ---------------------------------------------------------------- szkielet
export function makeSkeleton(model, names) {
  model.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(model.matrixWorld).invert(), mq = Q().setFromRotationMatrix(inv);
  const bones = names.map((n) => model.getObjectByName(n)); if (bones.some((b) => !b)) return null;
  const rest = bones.map((b) => b.getWorldPosition(V()).applyMatrix4(inv));
  const rq = bones.map((b) => mq.clone().multiply(b.getWorldQuaternion(Q()))), ipq = bones.map((b) => mq.clone().multiply(b.parent.getWorldQuaternion(Q())).invert());
  const pelvis = names === CIVIL_BONES ? rest[SPINE].clone() : rest[HIPS].clone();
  const hipInv = new THREE.Matrix4().copy(inv).multiply(bones[HIPS].parent.matrixWorld).invert();
  const S = { bones, rest, rq, ipq, pelvis, hipOff: rest[HIPS].clone().sub(pelvis), hipInv, off: PAR.map((p, i) => (p < 0 ? V() : rest[i].clone().sub(p === HIPS ? pelvis : rest[p]))), len: [], ib: [], al: [], q0: bones.map((b) => b.quaternion.clone()), p0: bones[HIPS].position.clone() };
  const fwd = V().set(0, 0, 1);
  for (const s of SIDES) for (const i of [ARM[s], ARM[s] + 1, LEG[s], LEG[s] + 1]) {
    const d = rest[i + 1].clone().sub(rest[i]); S.len[i] = d.length(); S.ib[i] = basis(Q(), d, fwd).invert();
    const down = V().set((s === 'L' ? 1 : -1) * 0.12, -1, 0).normalize(), n = d.clone().normalize();
    S.al[i] = n.angleTo(down) < 0.12 ? Q() : Q().setFromUnitVectors(n, down); // ręce modelu w pozie „A” → zwisające
  }
  S.w = Math.abs(rest[LEG.L].x); S.ankle = rest[LEG.L + 2].y;
  return S;
}

// ---------------------------------------------------------------- klipy (przeładowanie, cios, siedzenie…)
const clipCache = new WeakMap();
function sampler(clip) {
  let c = clipCache.get(clip);
  if (!c) { c = clip.tracks.map((t) => { const i = t.name.lastIndexOf('.'); return { bone: t.name.slice(0, i), kind: t.name.slice(i + 1), it: t.createInterpolant() }; }); clipCache.set(clip, c); }
  return c;
}
// nakłada klip na kości z wagą w (0..1)
export function overlayClip(u, clip, time, w) {
  if (!clip || w <= 0.001) return;
  const t = time <= clip.duration ? Math.max(0, time) : time % clip.duration;
  for (const s of sampler(clip)) {
    const b = (u.bones ||= {})[s.bone] ||= u.model.getObjectByName(s.bone); if (!b) continue;
    const r = s.it.evaluate(t);
    if (s.kind === 'quaternion') b.quaternion.slerp(_q.fromArray(r), w); else if (s.kind === 'position') b.position.lerp(_a.fromArray(r), w);
  }
}
export function restPose(S) { S.bones.forEach((b, i) => b.quaternion.copy(S.q0[i])); S.bones[HIPS].position.copy(S.p0); }

// miejsce broni (względem klatki) wzięte z klipu Weapon_Idle, gdy lufa patrzy prosto przed siebie
export function gunHold(u, S, clip) {
  const w = u.model.getObjectByName('Weapon_R'); if (!clip || !w) return null;
  restPose(S); overlayClip(u, clip, 0, 1); u.model.updateMatrixWorld(true);
  const inv = _m.copy(u.model.matrixWorld).invert().clone(), p = w.getWorldPosition(V()).applyMatrix4(inv).sub(S.bones[CHEST].getWorldPosition(V()).applyMatrix4(inv));
  restPose(S); return p;
}

// ---------------------------------------------------------------- kinematyka
const joint = (i) => P[i].copy(S0.off[i]).applyQuaternion(D[PAR[i]]).add(P[PAR[i]]);
let S0 = null;
// dwie kości do celu T, staw środkowy wygięty w stronę pole; arm = łokieć (przód ramienia jest przeciwny do łokcia)
function ik(i, T, pole, arm) {
  const A = P[i], l1 = S0.len[i], l2 = S0.len[i + 1];
  _e.copy(T).sub(A); let dist = Math.max(_e.length(), Math.abs(l1 - l2) + 0.02); _e.normalize();
  const top = (l1 + l2) * 0.9985, soft = (l1 + l2) * 0.965; if (dist > soft) dist = soft + (top - soft) * (1 - Math.exp(-(dist - soft) / (top - soft))); // miękki wyprost – kolano nie „strzela”
  _pv.copy(pole).addScaledVector(_e, -pole.dot(_e)); if (_pv.lengthSq() < 1e-8) _pv.set(0, 0, 1); _pv.normalize();
  const cs = clamp((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), -1, 1);
  _k.copy(_e).multiplyScalar(l1 * cs).addScaledVector(_pv, l1 * Math.sqrt(1 - cs * cs)); // A → staw
  _c.copy(_e).multiplyScalar(dist).sub(_k); // staw → koniec
  if (arm) _pv.negate();
  _ax.crossVectors(_pv, _e).normalize(); // oś zawiasu (kolano / łokieć) – wspólna dla obu kości, więc noga nie przekręca się nawet przy pięcie pod pośladkiem
  hinge(_q, _k).multiply(S0.ib[i]); hinge(_q2, _c).multiply(S0.ib[i + 1]);
}

export const newGait = (seed = 0) => ({ t: (Math.abs(seed) * 1.7) % 20, ph: (Math.abs(seed) * 0.37) % 1, vx: 0, vz: 0, ax: 0, az: 0, legYaw: 0, back: 1, cr: 0, gun: 0, hot: 0, low: 0, up: 0, air: 0, airT: 0, ld: 1, ldK: 0, yaw: null, lag: { L: 0, R: 0 }, step: -1, still: 0, turnV: 0, carry: 0, pitch: 0 });

// Parametry kroku dla prędkości v (m/s): cykle na sekundę, część cyklu ze stopą na ziemi, droga stopy na ziemi.
export function stride(v, cr = 0) {
  const r = sstep(1.9, 3.3, v) * (1 - cr);
  const f = lerp(lerp(0.55 + 0.3 * v, 0.98 + 0.115 * v, r), 0.75 + 0.36 * v, cr), duty = lerp(lerp(0.62, clamp(0.4 - 0.019 * v, 0.23, 0.4), r), 0.6, cr);
  return { f, duty, len: v * duty / f, run: r };
}

const SMALL = V().set(0, 0.17, 0.57), SMALL_AIM = V().set(0, 0.25, 0.57); // lekka broń – położenie względem klatki: obie ręce wyciągnięte przed siebie, broń na środku
// pierwsza osoba: broń względem oczu (x – w prawo ujemne, y – w dół, z – do przodu); [długa, lekka], biodro i celowanie
export const EYE = V().set(0, 0.07, 0.11), EYE_GUN = [[V().set(-0.13, -0.24, 0.3), V().set(0, -0.15, 0.27)], [V().set(-0.09, -0.2, 0.44), V().set(0, -0.11, 0.44)]], _eg = V();
const GUN_POLE = { L: V().set(0.35, -0.7, 0), R: V().set(-0.45, -0.6, -0.1) }, SHOULDER = V().set(0, 0.12, 0.02);
const _W = V(), _Wq = Q(), _belt = V(), _gp = V(), _gq = Q();
const foot = { x: 0, y: 0, z: 0, pitch: 0, yaw: 0 }, _R = Q(), _u1 = Q(), _u2 = Q(), _u3 = Q(), _pole = V(), _t = V();

// a jak w animateRig; G – stan (newGait), S – szkielet, hold – chwyt broni albo null, yaw – obrót postaci w świecie albo null
export function solveGait(S, G, dt, a, hold, yaw) {
  S0 = S; dt = clamp(dt, 0, 0.25); G.t += dt;
  // --- prędkość w układzie postaci, przyspieszenie, tempo obrotu
  const sp = Math.max(0, a.speed || 0), tr = Number.isFinite(a.turn) ? a.turn : 0, ox = G.vx, oz = G.vz;
  G.vx = damp(G.vx, Math.sin(tr) * sp, 13, dt); G.vz = damp(G.vz, Math.cos(tr) * sp, 13, dt);
  const v = Math.hypot(G.vx, G.vz), move = sstep(0.15, 0.9, v), dy = G.yaw == null || yaw == null ? 0 : wrap(yaw - G.yaw); G.yaw = yaw;
  if (dt > 0) { G.turnV = damp(G.turnV, clamp(dy / dt, -8, 8), 8, dt); G.ax = damp(G.ax, clamp((G.vx - ox) / dt, -30, 30) + G.vz * G.turnV, 7, dt); G.az = damp(G.az, clamp((G.vz - oz) / dt, -30, 30), 7, dt); }
  G.cr = damp(G.cr, a.crouch ? 1 : 0, 10, dt); G.gun = damp(G.gun, hold && a.gun ? 1 : 0, 12, dt); G.carry = damp(G.carry, a.carry ? 1 : 0, 9, dt); G.eyes = damp(G.eyes || 0, a.eyes ? 1 : 0, 14, dt);
  const cr = G.cr, gun = G.gun, st = stride(v, cr), run = st.run, sprint = sstep(5.8, 8.3, v) * run;
  // --- skok i lądowanie
  if (a.air) { G.airT += dt; } else if (G.airT > 0) { if (G.airT > 0.15) { G.ld = 0; G.ldK = Math.min(1, 0.4 + G.airT * 0.5); } G.airT = 0; }
  G.air = damp(G.air, a.air ? 1 : 0, a.air ? 13 : 18, dt); G.ld = Math.min(1, G.ld + dt / 0.42);
  const air = G.air, land = G.ldK * Math.sin(PI * Math.pow(G.ld, 0.55)) * (1 - 0.45 * run);
  if (!a.air) G.ph = (G.ph + dt * st.f * sstep(0.05, 0.3, v)) % 1;
  // --- kierunek kroków. Nogi skręcają w stronę ruchu (maks. 63°), przy cofaniu idą tyłem – z zapasem, żeby nie przeskakiwały
  const dir = v > 0.05 ? Math.atan2(G.vx, G.vz) : 0;
  let want = 0;
  if (v > 0.5) { if (Math.abs(dir) > PI * (G.back < 0 ? 0.53 : 0.62)) { G.back = -1; want = dir > 0 ? dir - PI : dir + PI; } else { G.back = 1; want = dir; } }
  G.legYaw = damp(G.legYaw, clamp(want, -1.1, 1.1) * move, 9, dt);
  const ly = G.legYaw, dx = v > 0.05 ? G.vx / v : 0, dz = v > 0.05 ? G.vz / v : 1, along = Math.cos(dir - ly), fw = (1 + along) / 2;
  // --- obrót w miejscu: stopy zostają na ziemi, a gdy skręt jest duży, dostawiają się krokami
  for (const s of SIDES) G.lag[s] = clamp(wrap(G.lag[s] - dy), -0.85, 0.85);
  const lagMax = Math.max(Math.abs(G.lag.L), Math.abs(G.lag.R)); G.still = Math.abs(G.turnV) < 0.25 ? G.still + dt : 0;
  if (move > 0.3 || a.air || yaw == null) { G.step = -1; for (const s of SIDES) G.lag[s] = damp(G.lag[s], 0, 14, dt); }
  else if (G.step < 0 && (lagMax > 0.5 || lagMax > 0.1 && G.still > 0.45)) { G.step = 0; G.lead = G.lag.L < 0 ? 'L' : 'R'; }
  let up = { L: 0, R: 0 };
  if (G.step >= 0) {
    G.step += dt / 0.46;
    for (const s of SIDES) { const k = clamp((G.step - (s === G.lead ? 0 : 0.45)) / 0.55, 0, 1); if (k > 0 && k < 1) { up[s] = Math.sin(PI * k); G.lag[s] = damp(G.lag[s], 0, 16, dt); } }
    if (G.step >= 1) G.step = -1;
  }
  const lagM = (G.lag.L + G.lag.R) / 2 * (1 - move);

  // --- tułów. Wszystkie kąty podane względem modelu, więc klatka i głowa nie dziedziczą skrętu bioder
  const p = G.ph, mid = p - st.duty / 2, side = Math.cos(TAU * mid) * move * (1 - air), bob = Math.cos(2 * TAU * mid) * move * (1 - air), reach = Math.cos(TAU * p) * move * (1 - air) * (along >= 0 ? 1 : -1);
  const br = Math.sin(G.t * 1.75), idle = (1 - move) * (1 - air), shift = Math.sin(G.t * 0.62) * idle * (1 - 0.6 * gun) * (1 - cr);
  const pitchTo = clamp(a.pitch || 0, a.eyes ? -1.35 : -0.9, a.eyes ? 1.35 : 0.9) * gun; G.pitch = damp(G.pitch, pitchTo, 25, dt);
  const lean = (lerp(0.025, 0.09, run) + 0.1 * sprint) * move * dz + clamp(G.az * 0.011, -0.13, 0.13) * (1 - air), bank = clamp(-G.ax * 0.009, -0.13, 0.13) * (1 - air) - dx * 0.05 * run;
  const rec = a.recoil || 0, mel = a.melee > 0 ? 1 - a.melee : -1, hit = mel < 0 ? 0 : mel < 0.3 ? -mel / 0.3 : mel < 0.62 ? lerp(-1, 1, (mel - 0.3) / 0.32) : (1 - mel) / 0.38;
  const ouch = Math.sin(PI * Math.sqrt(clamp(a.hurt || 0, 0, 1))); // v70: trafiony kuli się na chwilę
  const pel = P[HIPS].copy(S.pelvis);
  pel.x += (0.022 + 0.016 * cr) * side * (1 - 0.6 * run) + 0.022 * shift; pel.z += -lerp(0.03, 0.08, move) * cr + 0.02 * lean;
  pel.y += -0.014 - 0.02 * gun * idle - lerp(0.022, 0.062, run) * move * (1 - cr) - lerp(0.5, 0.42, move) * cr + lerp(0.016, -0.034, run) * bob * (1 - 0.6 * cr) - 0.17 * land - 0.004 * Math.abs(shift) - 0.03 * Math.abs(hit) - 0.05 * ouch;
  const pyaw = ly * 0.5 + lagM * 0.55 - lerp(0.075, 0.11, run) * reach * (1 - 0.35 * gun), proll = lerp(0.045, 0.055, run) * side + 0.03 * shift + bank * 0.6;
  const cyaw = (ly * 0.1 + 0.05 * reach * (1 + 0.5 * run)) * (1 - gun) + 0.24 * hit, croll = -0.022 * side + bank - 0.016 * shift;
  const crl = lerp(0.24, 0.5, move) * cr; // v68: w miejscu klęk z prostszymi plecami, w ruchu nisko pochylony
  const cpitch = lean + 0.03 * gun + crl + 0.16 * land + G.pitch * 0.5 + (0.012 + 0.012 * cr) * br * (1 - 0.6 * move) - 0.03 * rec + 0.05 * air + 0.1 * Math.max(0, hit) + (a.jailed ? 0.07 : 0) + 0.2 * ouch;
  eul(D[HIPS], lean * 0.7 + 0.5 * crl + 0.08 * land + G.pitch * 0.08, pyaw, proll);
  eul(D[SPINE], lerp(lean * 0.7 + 0.5 * crl, cpitch, 0.55), lerp(pyaw, cyaw, 0.55), lerp(proll, croll, 0.55));
  eul(D[CHEST], cpitch, cyaw, croll);
  G.look = damp(G.look || 0, clamp(a.look || 0, -1.05, 1.05), 4, dt); // v66: przechodzień odwraca głowę za graczem
  const look = G.look + (1 - Math.min(1, Math.abs(G.look) * 3)) * Math.sin(G.t * 0.41) * Math.sin(G.t * 0.17 + 1) * 0.13 * idle * (1 - gun), hp = lean * 0.25 + 0.06 * cr + G.pitch * 0.85 + 0.05 * land - 0.006 * br + (a.jailed ? 0.3 : 0);
  eul(D[NECK], lerp(cpitch, hp, 0.5), lerp(cyaw, look, 0.5), croll * 0.4); eul(D[HEAD], hp, look, croll * 0.2);
  for (const i of [SPINE, CHEST, NECK, HEAD]) joint(i);

  // --- nogi
  const half = st.len / 2, front = lerp(0.5, 0.43, run), lift = lerp(lerp(0.075, 0.24 + 0.022 * v, run), 0.13, cr) * Math.min(1, v / 1.1) * lerp(0.45, 1, fw);
  for (const s of SIDES) {
    const k = s === 'L' ? 1 : -1, i = LEG[s], q = (p + (s === 'L' ? 0 : 0.5)) % 1; joint(i);
    const z1 = st.len * front, z0 = z1 - st.len; let z, h = 0, pf, pb;
    const off = lerp(0.62, 0.95, run), strike = lerp(0.3, 0.1, run);
    if (q < st.duty) { // stopa na ziemi: cofa się dokładnie z prędkością ruchu; pięta → cała stopa → palce
      const t = q / st.duty; z = z1 - st.len * t;
      pf = -strike * (1 - sstep(0, 0.2, t)) + off * sstep(0.5, 1, t) ** 1.4; pb = 0.35 * (1 - sstep(0, 0.35, t)) - 0.18 * sstep(0.7, 1, t);
    } else { // stopa w powietrzu: płynnie przejmuje prędkość z ziemi i oddaje ją przed postawieniem
      const t = (q - st.duty) / (1 - st.duty), m = -st.len * (1 - st.duty) / st.duty * lerp(0.75, 0.3, run), t2 = t * t, t3 = t2 * t;
      z = (2 * t3 - 3 * t2 + 1) * z0 + (t3 - 2 * t2 + t) * m + (-2 * t3 + 3 * t2) * z1 + (t3 - t2) * m;
      h = lift * Math.sin(PI * Math.pow(t, lerp(0.85, 0.72, run)));
      pf = lerp(off, lerp(0.35, 1.05, run), sstep(0, 0.25, t)) * (1 - sstep(0.25, 0.8, t)) - strike * sstep(0.55, 1, t); pb = -0.18 * (1 - t) + 0.35 * sstep(0.4, 1, t);
    }
    // wersja „stoi”: nogi lekko rozstawione, przy broni wykrok, w kucki tylna pięta w górze
    const sz = lerp(k * 0.035, k * 0.11, gun) + cr * (k > 0 ? 0.2 : -0.24), sw = S.w + 0.022 + 0.03 * gun + 0.03 * cr, sPitch = cr * (k > 0 ? 0 : 0.95);
    const w = lerp(S.w * lerp(0.92, 0.72, run), S.w + 0.03, cr), stYaw = k * 0.16 + G.lag[s], ca = Math.cos(stYaw - k * 0.16), sa = Math.sin(stYaw - k * 0.16), cl = Math.cos(ly), sl = Math.sin(ly);
    foot.x = lerp(k * sw * ca + sz * sa, k * w * cl + dx * z, move); foot.z = lerp(-k * sw * sa + sz * ca, -k * w * sl + dz * z, move);
    foot.y = h * move + up[s] * 0.07 * (1 - move); foot.yaw = lerp(stYaw, ly + k * 0.07, move); foot.pitch = lerp(sPitch + up[s] * 0.3, lerp(pb, pf, fw), move);
    // kostka: stopa obraca się na palcach (pięta w górze) albo na pięcie (palce w górze)
    const piv = foot.pitch > 0 ? 0.125 : -0.05, cp = Math.cos(foot.pitch), sn = Math.sin(foot.pitch), az = piv - piv * cp + S.ankle * sn, ay = piv * sn + S.ankle * cp;
    _T.set(foot.x + Math.sin(foot.yaw) * az, foot.y + ay, foot.z + Math.cos(foot.yaw) * az);
    if (air > 0.002) { // w powietrzu: w biegu jedna noga z przodu, druga z tyłu; z miejsca – podkulone, przed lądowaniem prostują się
      const lead = (p < 0.5) === (s === 'R'), tuck = Math.max(0.3, Math.sin(PI * Math.min(1, G.airT / 0.85))), m = Math.min(1, v / 4);
      const oz = lerp(lead ? 0.1 : -0.06, lead ? 0.32 : -0.4, m) * tuck, oy = lerp(lead ? 0.2 : 0.13, lead ? 0.3 : 0.17, m) * tuck;
      _b.set(P[i].x + k * 0.03 + dx * oz * m, P[i].y - (S.len[i] + S.len[i + 1]) * 0.985 + oy, P[i].z + (m > 0.3 ? dz : 1) * oz);
      _T.lerp(_b, air); foot.pitch = lerp(foot.pitch, lerp(0.55, lead ? 0.1 : 0.9, m) * tuck, air);
    }
    const ky = lerp(foot.yaw, pyaw, 0.35) + k * (0.05 + 0.28 * cr * (1 - 0.5 * move)); _pole.set(Math.sin(ky), 0.05, Math.cos(ky));
    ik(i, _T, _pole, false); D[i].copy(_q); D[i + 1].copy(_q2); eul(D[i + 2], foot.pitch, foot.yaw, 0);
  }

  // --- ręce: swobodny wymach (przeciwny do nogi) i/lub chwyt broni
  const rl = a.reload >= 0 ? clamp(a.reload, 0, 1) : -1, rk = rl < 0 ? 0 : sstep(0, 0.16, rl) * (1 - sstep(0.86, 1, rl)); // v70: przeładowanie
  G.hot = rec > 0.05 || a.aim ? 0.9 : Math.max(0, G.hot - dt);
  G.low = damp(G.low, G.hot > 0 || a.aim || a.eyes || rl >= 0 ? 0 : a.small ? 0.05 + 0.3 * sprint : lerp(0.34, 0.62, sprint) * (1 - 0.6 * cr), G.hot > 0 ? 22 : 5, dt); // broń opuszczona, dopóki nie strzela / nie celuje
  G.up = damp(G.up, a.aim && rl < 0 ? 1 : 0, 14, dt); // celowanie: broń wyżej, bliżej oka
  // v64: po ciosie prawa ręka spokojnie wraca do wymachu; od razu wracała do przodu i przy chodzeniu wyglądało to na drugi cios
  G.mel = a.melee > 0 ? 1 : Math.max(0, (G.mel || 0) - dt / 0.7);
  const swA = lerp(lerp(0.34, 0.6, run), 0.88, sprint) * Math.min(1, v / 1.3) * move * (0.45 + 0.55 * Math.abs(dz)) * (1 - 0.55 * cr) * (1 - air);
  eul(_u1, cpitch * 0.45, cyaw, croll);
  if (hold && gun > 0.005) { // v70: najpierw broń (kierunek lufy, nie tułów – nie buja się z krokiem), potem dłonie na jej chwytach
    const sm = a.small ? 1 : 0; eul(_Wq, G.pitch + G.low - (0.07 + 0.09 * sm) * rec - 0.3 * rk, G.low * 0.5 * (1 - sm) + 0.25 * rk, 0.45 * rk);
    if (sm) _W.copy(SMALL).lerp(SMALL_AIM, G.up); else _W.copy(hold.W).add(_a.set(0.05, 0.06 + 0.06 * G.up, 0));
    _W.z -= rk * (sm ? 0.2 : 0.05); _W.y -= rk * 0.06 * sm; _W.sub(SHOULDER).applyQuaternion(eul(_R, G.pitch + G.low, G.low * 0.5 * (1 - sm), 0)).add(SHOULDER).add(P[CHEST]);
    if (G.eyes > 0.005) { // własna postać oglądana jej oczami: broń w polu widzenia, a nie przy biodrze
      const E = EYE_GUN[sm]; _eg.copy(E[0]).lerp(E[1], G.up).add(EYE); _eg.y -= 0.05 * rk; _eg.z -= 0.04 * sprint;
      _W.lerp(_eg.applyQuaternion(eul(_R, G.pitch, 0, 0)).add(P[HEAD]), G.eyes);
    }
    _W.z -= (0.035 + 0.025 * sm) * rec; _W.y += 0.006 * bob + 0.003 * br;
  }
  G.tool = damp(G.tool || 0, a.eyes && a.tool ? 1 : 0, 12, dt);
  for (const s of SIDES) {
    const k = s === 'L' ? 1 : -1, i = ARM[s], gun = G.gun; joint(i);
    if (gun < 0.995) {
      const c = Math.cos(TAU * (p - 0.05)) * k * (dz < -0.3 ? -1 : 1) * (k < 0 ? 1 - sstep(0, 1, G.mel) : 1), wob = Math.sin(G.t * 1.05 + k) * 0.02 * idle, fl = Math.sin(G.t * 9 + k) * sstep(0.95, 1.4, G.airT) * air;
      let sw = c * swA + lerp(-0.02, 0.1, run) * move + wob - 0.04 * idle, el = lerp(-0.2 - 0.02 * br, lerp(-0.3, -1.45, run), move) + c * lerp(0.13, 0.32, run) * move, out = lerp(0.045, 0.13, run * move) + 0.02 * Math.abs(shift);
      sw = lerp(sw, -0.2 + c * swA * 0.7, cr); el = lerp(el, -1.05, cr); out = lerp(out, 0.16, cr);
      const lead = (p < 0.5) === (s === 'R'), m = Math.min(1, v / 4);
      sw = lerp(sw, lerp(-0.35, lead ? 0.55 : -0.95, m) + fl * 0.6, air); el = lerp(el, -0.75, air); out = lerp(out, 0.42 + 0.35 * Math.abs(fl), air) + 0.3 * land;
      sw = lerp(sw, -0.62 + 0.04 * c * move, G.carry); el = lerp(el, -0.85, G.carry); out = lerp(out, 0.02, G.carry);
      if (k < 0 && G.tool > 0.005) { // pierwsza osoba: łom albo pałka w uniesionej ręce; cios – zamach w górę i w dół
        const up = Math.max(0, -hit), dn = Math.max(0, hit), tp = clamp(a.pitch || 0, -1, 1); sw = lerp(sw, -0.68 + tp * 0.8 + 0.05 * c * move - 0.8 * up - 0.75 * dn, G.tool); el = lerp(el, -0.95 - 0.5 * up + 0.85 * dn, G.tool); out = lerp(out, 0.14 - 0.2 * dn, G.tool);
      }
      D[i].copy(_u1).multiply(eul(_u2, 0, 0, k * out)).multiply(eul(_u3, sw, 0, 0));
      D[i + 1].copy(D[i]).multiply(eul(_u3, el, 0, 0)).multiply(eul(_u2, 0, 0, -k * lerp(0.05, 0.3, run * move)));
      D[i + 2].copy(D[i + 1]).multiply(eul(_u3, -0.08 + 0.12 * c * move, 0, 0)).multiply(S.al[i + 1]); D[i + 1].multiply(S.al[i + 1]); D[i].multiply(S.al[i]);
      const kn = cr * (1 - move) * (1 - air) * (1 - G.carry) * (k < 0 ? 1 - sstep(0, 1, G.mel) : 1); // v68: w klęku ręce opierają się na udach
      if (kn > 0.01) {
        const l = LEG[s]; joint(l + 1); _T.copy(P[l + 1]).lerp(P[l], k > 0 ? 0.12 : 0.42); _T.y += 0.1; _T.x += k * 0.02; _T.z += k > 0 ? -0.03 : 0.02;
        ik(i, _T, _pole.set(k * 0.9, -0.5, -0.45), true); D[i].slerp(_q, kn); D[i + 1].slerp(_q2, kn); D[i + 2].slerp(_u3.copy(_q2).multiply(eul(_u2, -0.35, 0, 0)), kn);
      }
    }
    if (gun > 0.005 && hold?.[s]) {
      _gq.copy(_Wq).multiply(hold[s].q); _T.copy(hold[s].p).applyQuaternion(_Wq).add(_W); let away = 0;
      if (k > 0 && rk > 0) { // lewa ręka: magazynek → pas → magazynek → zamek → łoże
        _gp.copy(hold.mag).sub(_a.set(hold.at[0], hold.at[1], hold.at[2])).applyQuaternion(_Wq).add(_T); // dłoń przy magazynku
        _belt.copy(P[HIPS]).add(_b.set(0.2, 0.02, 0.13)); away = sstep(0.24, 0.4, rl) * (1 - sstep(0.44, 0.6, rl));
        _T.lerp(_gp, sstep(0.02, 0.18, rl) * (1 - sstep(0.7, 0.92, rl))).lerp(_belt, away); _T.y += 0.05 * Math.sin(PI * sstep(0.66, 0.9, rl)) - 0.02 * Math.sin(PI * sstep(0.6, 0.7, rl));
      }
      ik(i, _T, _pole.copy(GUN_POLE[s]), true); if (away > 0) _gq.slerp(_q2, away);
      if (gun > 0.995) { D[i].copy(_q); D[i + 1].copy(_q2); D[i + 2].copy(_gq); } else { D[i].slerp(_q, gun); D[i + 1].slerp(_q2, gun); D[i + 2].slerp(_gq, gun); }
    }
  }
  applyPose(S);
}
// ---------------------------------------------------------------- v55: wspinanie po drabinie i wciąganie się na burtę łodzi
// Dłonie i stopy trzymają się PRAWDZIWYCH szczebli: wszystko wynika z wysokości h nad ziemią, więc ta sama funkcja działa w górę,
// w dół i w bezruchu (także u innych graczy), a kończyna stoi na szczeblu, dopóki nie przyjdzie jej kolej (prawa ręka z lewą nogą).
//   c: { h, d, r0, rs, rail, top } – drabina (shared/ladders.js), top = wysokość wejścia; albo { edge: [y, z] } – krawędź burty, nogi w wodzie
export function rungOf(c, phase, up) { // { y, k } – wysokość dłoni / stopy nad ziemią (y) i jak bardzo jest w ruchu (k 0..1)
  const w = (c.h - c.r0) / (2 * c.rs) + phase, n = Math.floor(w), f = w - n, S = sstep(0, 0.45, f);
  return { y: c.r0 + c.rs * (2 * (n + S) + up - 2 * phase), k: f < 0.45 ? Math.sin(PI * f / 0.45) : 0 };
}
export function solveClimb(S, G, dt, c) {
  S0 = S; G.t += clamp(dt, 0, 0.25);
  const br = Math.sin(G.t * 1.9), E = c.edge, w = E ? 0 : (c.h - c.r0) / (2 * c.rs), sway = E ? 0 : Math.sin(TAU * (w - 0.2));
  const pel = P[HIPS].copy(S.pelvis); pel.x += 0.035 * sway; pel.y -= E ? 0 : 0.05; pel.z += E ? 0 : c.d - 0.45;
  eul(D[HIPS], E ? 0.05 : 0.1, -0.06 * sway, 0.07 * sway); eul(D[SPINE], 0.1, 0, 0.03 * sway); eul(D[CHEST], 0.1 + 0.012 * br, 0.07 * sway, -0.03 * sway);
  for (const i of [SPINE, CHEST]) joint(i);
  eul(D[NECK], -0.08, 0, 0); eul(D[HEAD], -0.2, 0.05 * sway, 0); joint(NECK); joint(HEAD);
  for (const s of SIDES) {
    const k = s === 'L' ? 1 : -1; let i = LEG[s]; joint(i);
    if (E) { const q = Math.sin(G.t * 7 + (k > 0 ? 0 : PI)); _T.set(k * (S.w + 0.03), S.ankle + 0.1 + 0.05 * q, -0.12 + 0.16 * q); foot.pitch = 0.7; }
    else {
      const f = rungOf(c, k > 0 ? 0 : 0.5, 0), y = Math.max(0, f.y - (f.y < c.r0 - 0.01 ? 1 : 0)) - c.h; // poniżej pierwszego szczebla jest ziemia
      _T.set(k * 0.13, Math.max(y, -c.h) + S.ankle + 0.03 + 0.05 * f.k, c.d - 0.13 - 0.07 * f.k); foot.pitch = 0.12 - 0.25 * f.k;
    }
    _pole.set(k * 0.75, 0.1, 1); ik(i, _T, _pole, false); D[i].copy(_q); D[i + 1].copy(_q2); eul(D[i + 2], foot.pitch, k * 0.18, 0);
    i = ARM[s]; joint(i);
    if (E) _T.set(k * 0.3, E[0], E[1]);
    else {
      const f = rungOf(c, k > 0 ? 0.5 : 0, Math.round(1.3 / c.rs)), last = c.r0 + c.rs * Math.floor((c.top + 0.12 - c.r0) / c.rs), over = f.y > last + 0.01; // nad ostatnim szczeblem – poręcz
      _T.set(k * (over ? 0.26 : 0.17), Math.max(0.72, Math.min(f.y, Math.max(last, c.rail - 0.05)) - c.h) + 0.05 * f.k, c.d - 0.05 - 0.09 * f.k);
    }
    // nadgarstek jest tuż przed szczeblem, dłoń zagina się na nim
    _T.z -= 0.05; _T.y -= 0.03; ik(i, _T, _pole.set(k * 0.75, -0.8, -0.35), true); D[i].copy(_q); D[i + 1].copy(_q2);
    D[i + 2].copy(eul(_u1, -2.2, 0, 0)).multiply(eul(_u2, 0, k * GRIP_TWIST, 0)).multiply(S.al[i + 1]);
  }
  applyPose(S);
}
// ---------------------------------------------------------------- v68: pływanie i przewrót
// Pozę liczymy jak dla stojącej postaci, a potem obracamy całe ciało (R) wokół bioder, które trafiają w punkt at.
function turnBody(R, at) {
  const c = _pv.copy(P[HIPS]);
  for (let i = 0; i < SLOTS.length; i++) { P[i].sub(c).applyQuaternion(R).add(at); D[i].premultiply(R); }
}
// Klatki kluczowe [czas 0..1, x, y, z] w pętli, z płynnym przejściem między nimi.
function keys(out, K, t) {
  t -= Math.floor(t); let i = 0; while (i < K.length - 1 && K[i + 1][0] <= t) i++;
  const a = K[i], b = K[(i + 1) % K.length], len = (b[0] - a[0] + 1) % 1 || 1, u = sstep(0, 1, (t - a[0]) / len);
  return out.set(lerp(a[1], b[1], u), lerp(a[2], b[2], u), lerp(a[3], b[3], u));
}
// Żabka: dłonie względem barku, stopy względem biodra, w długościach ręki / nogi. x – na zewnątrz, y – w stronę głowy, z – brzuch (w dół).
const FROG_HAND = [[0, -0.12, 0.96, 0.12], [0.14, -0.1, 0.96, 0.14], [0.36, 0.72, 0.42, 0.34], [0.52, 0.1, -0.12, 0.62], [0.62, -0.18, 0.12, 0.55], [0.8, -0.14, 0.84, 0.22]];
const FROG_FOOT = [[0, 0, -0.98, 0], [0.42, 0.02, -0.97, -0.02], [0.66, 0.1, -0.5, -0.2], [0.76, 0.4, -0.56, -0.08], [0.88, 0.22, -0.9, 0], [0.96, 0, -0.985, 0]];
const FROG_SEC = 1.45, CRAWL_SEC = 1.15, _H = V(), _F = V(), _B = Q(), _at = V();
// sp – prędkość: 0 = utrzymuje się w miejscu, zwykła = żabka, z Shiftem = kraul. Lustro wody jest 1,2 m nad stopami postaci.
export function solveSwim(S, G, dt, sp) {
  S0 = S; dt = clamp(dt, 0, 0.25); G.t += dt;
  const W = G.sw ||= { k: 0, c: 0, frog: 0.8, crawl: 0 };
  W.k = damp(W.k, sstep(0.3, 1.3, sp), 4.5, dt); W.c = damp(W.c, sstep(2.7, 3.4, sp), 3.5, dt);
  W.frog = (W.frog + dt / FROG_SEC) % 1; W.crawl = (W.crawl + dt / CRAWL_SEC) % 2; // 2 cykle, bo oddech bierze co drugi
  const k = W.k, c = W.c, t = G.t, mix = (tread, frog, crawl) => lerp(tread, lerp(frog, crawl, c), k);
  const arm = (s) => { const p = TAU * (W.crawl + (s === 'L' ? 0 : 0.5)); return p - 0.38 * Math.sin(p); }; // przy sięganiu do przodu ręka chwilę „jedzie”
  const aR = arm('R'), roll = Math.sin(aR) * 0.52 * k * c, pull = Math.exp(-(((W.frog - 0.5) / 0.15) ** 2)); // pull – głowa i barki wychodzą nad wodę
  const breath = W.crawl % 2 > 1 ? Math.max(0, -Math.sin(aR)) ** 1.5 * k * c : 0, sway = Math.sin(t * 1.3) * 0.03 * (1 - k);
  P[HIPS].copy(S.pelvis);
  eul(D[HIPS], mix(-0.04, 0.05 - 0.07 * pull, 0), roll * 0.55, sway); eul(D[SPINE], mix(0.02, -0.03 - 0.1 * pull, -0.03), roll * 0.8, sway * 0.5); eul(D[CHEST], mix(0.06, -0.08 - 0.14 * pull, -0.05), roll, 0);
  const look = -1.05 * breath, hx = mix(-0.02, -0.62 - 0.22 * pull, -0.42 + 0.12 * breath);
  eul(D[NECK], hx * 0.55, roll * 0.45 + look * 0.5, 0); eul(D[HEAD], hx, roll * 0.1 + look, 0);
  for (const i of [SPINE, CHEST, NECK, HEAD]) joint(i);
  for (const s of SIDES) {
    const q = s === 'L' ? 1 : -1; let i = LEG[s]; joint(i);
    const ll = S.len[i] + S.len[i + 1], al = S.len[ARM[s]] + S.len[ARM[s] + 1], e = t * 4.6 + (q > 0 ? 0 : PI);
    // nogi: w miejscu „rowerek” na boki, żabka, w kraulu szybkie kopnięcia
    keys(_F, FROG_FOOT, W.frog); const kick = Math.sin(TAU * W.crawl * 3 + (q > 0 ? 0 : PI));
    _F.lerp(_a.set(0.01, -0.965, 0.02 + 0.13 * kick), c);
    _b.set(0.2 + 0.09 * Math.cos(e), -0.78 + 0.09 * Math.sin(e), 0.06 + 0.13 * Math.sin(e)).lerp(_F, k);
    _T.copy(P[i]); _T.x += q * _b.x * ll; _T.y += _b.y * ll; _T.z += _b.z * ll;
    const bend = sstep(0.95, 0.6, -_b.y); // im bardziej zgięta noga, tym bardziej kolano ucieka w bok
    ik(i, _T, _pole.set(q * (0.12 + 0.75 * bend), 0, 1), false); D[i].copy(_q); D[i + 1].copy(_q2);
    D[i + 2].copy(_q2).multiply(eul(_u1, mix(0.45, lerp(1.05, -0.1, sstep(0.75, 0.5, -_F.y)), 0.95 - 0.2 * kick), 0, 0));
    // ręce: w miejscu ósemki tuż pod powierzchnią, żabka, w kraulu pełny obrót z wysokim łokciem nad wodą
    i = ARM[s]; joint(i);
    keys(_H, FROG_HAND, W.frog);
    const a = arm(s), under = Math.sin(a), r = under > 0 ? 0.97 - 0.2 * under : 0.97 - 0.36 * -under;
    _H.lerp(_a.set(under > 0 ? -0.1 * under : 0.3 * -under, r * Math.cos(a), r * under), c);
    const w = t * 2.5; _b.set(0.42 + 0.24 * Math.sin(w), -0.36 + 0.06 * Math.sin(w * 2 + q), 0.52 - 0.1 * Math.sin(w)).lerp(_H, k);
    if (c * k > 0.01) _b.applyQuaternion(eul(_B, 0, roll * 0.6 * q, 0)); // ręka idzie za obrotem barków (x jest „na zewnątrz”, stąd q)
    _T.copy(P[i]); _T.x += q * _b.x * al; _T.y += _b.y * al; _T.z += _b.z * al;
    ik(i, _T, _pole.set(q * mix(0.8, 0.9, 0.6), mix(-0.6, -0.1, 0), mix(-0.3, -0.5, -0.8)), true); D[i].copy(_q); D[i + 1].copy(_q2);
    D[i + 2].copy(_q2).multiply(eul(_u1, mix(-0.25, 0.1, 0.05), 0, 0));
  }
  // zmiana stylu w połowie ruchu: ręka przechodzi do nowego toru płynnie, a nie przeskokiem
  if (!W.q || G.t - W.at > 0.5) W.q = D.map((q) => q.clone()); else for (let i = ARM.L; i < LEG.L; i++) D[i].copy(W.q[i].rotateTowards(D[i], 15 * dt));
  W.at = G.t;
  const tilt = mix(0.14, 1.36 - 0.1 * pull, 1.45), bob = Math.sin(t * 1.7) * 0.03 * (1 - k) + 0.035 * pull * k * (1 - c) + 0.012 * Math.sin(2 * aR) * k * c;
  turnBody(eul(_B, tilt, 0, 0), _at.set(0, mix(0.68, 1.07, 1.11) + bob, mix(0.02, 0.05, 0.05)));
  applyPose(S);
}

const GROUND_R = [0.13, 0.13, 0.14, 0.1, 0.1, 0.07, 0.06, 0.04, 0.07, 0.06, 0.04, 0.09, 0.07, 0, 0.09, 0.07, 0]; // grubość ciała przy stawach (stopy: wysokość kostki)
// u 0..1 – postęp, turn – kierunek względem przodu postaci. Do tyłu – przewrót w tył, bez obracania się.
export function solveRoll(S, G, dt, u, turn) {
  S0 = S; G.t += clamp(dt, 0, 0.25); u = clamp(u, 0, 1);
  if (G.rollBack == null || u < (G.rollU ?? 1)) G.rollBack = Math.abs(turn) > 2; G.rollU = u;
  const back = G.rollBack, yaw = (back ? wrap(turn - PI) : turn) * sstep(0, 0.16, u) * (1 - sstep(0.84, 1, u));
  const x = clamp((u - 0.06) / 0.84, 0, 1), ang = TAU * lerp(x, sstep(0, 1, x), 0.6) * (back ? -1 : 1), tuck = sstep(0, 0.24, u) * (1 - sstep(0.76, 1, u)), reach = back ? 0 : (1 - sstep(0.2, 0.36, u)) * sstep(0, 0.12, u);
  P[HIPS].copy(S.pelvis);
  eul(D[HIPS], 0.25 * (1 - tuck), 0, 0); eul(D[SPINE], lerp(0.4, 0.55, tuck), 0.06 * tuck, 0); eul(D[CHEST], lerp(0.5, 1.05, tuck), 0.12 * tuck, 0); eul(D[NECK], lerp(0.3, 1.5, tuck), 0.1 * tuck, 0); eul(D[HEAD], lerp(0.1, 1.95, tuck), 0.1 * tuck, 0);
  for (const i of [SPINE, CHEST, NECK, HEAD]) joint(i);
  for (const s of SIDES) {
    const k = s === 'L' ? 1 : -1; let i = LEG[s]; joint(i); const ll = S.len[i] + S.len[i + 1], al = S.len[ARM[s]] + S.len[ARM[s] + 1];
    _T.copy(P[i]); _T.x += k * 0.03; _T.y -= ll * lerp(0.62, 0.44 + (k > 0 ? 0 : 0.05), tuck); _T.z += ll * lerp(k > 0 ? 0.2 : -0.2, k > 0 ? 0.2 : 0.14, tuck);
    ik(i, _T, _pole.set(k * 0.22, 0.35 * tuck, 1), false); D[i].copy(_q); D[i + 1].copy(_q2); eul(D[i + 2], lerp(k > 0 ? 0 : 0.6, 0.5, tuck), 0, 0);
    i = ARM[s]; joint(i);
    _a.set(k * 0.02, -0.55, 0.45); _b.set(-k * 0.02, -0.5, 0.62); _a.lerp(_b, tuck).lerp(_c.set(k * 0.02, -0.22, 0.85), reach);
    _T.copy(P[i]).addScaledVector(_a, al); ik(i, _T, _pole.set(k, -0.3, -0.4), true); D[i].copy(_q); D[i + 1].copy(_q2); D[i + 2].copy(_q2).multiply(eul(_u1, -0.5 * reach, 0, 0));
  }
  // przez bark, nie przez czubek głowy; najniższy punkt ciała dotyka ziemi
  eul(_B, 0, yaw, 0).multiply(eul(_u1, ang, 0, 0)).multiply(eul(_u2, 0, 0, 0.42 * Math.sin(Math.abs(ang) / 2) * tuck));
  turnBody(_B, _at.set(0, 0, 0)); let low = Infinity;
  for (let i = 0; i < SLOTS.length; i++) low = Math.min(low, (i ? joint(i) : P[0]).y - (GROUND_R[i] || S.ankle));
  P[HIPS].y = -low; applyPose(S);
}
// ---------------------------------------------------------------- taniec (klawisz B)
// t – sekundy, 120 uderzeń na minutę. Pętla 16 uderzeń: krok w bok z pracą rąk (8), młynek dłońmi (4), ręce w górze i biodra (4).
// Wszystko wynika z samego t, więc każdy gracz widzi ten sam ruch. Głowa zostaje w strefie trafień stojącej postaci.
const BEAT = 0.5, LOOP = 16, _d1 = V(), _d2 = V(), _d3 = V(), _p2 = V();
const part = (b, from, to) => sstep(from - 0.4, from + 0.4, b) * (1 - sstep(to - 0.4, to + 0.4, b));
export function solveDance(S, G, dt, t) {
  S0 = S; G.t += clamp(dt, 0, 0.25); G.vx = G.vz = 0;
  const b = ((t / BEAT) % LOOP + LOOP) % LOOP, B = part(b, 4, 8), C = part(b, 8, 12), A = Math.max(0, 1 - B - C); // pętla zamyka się w środku kroku w bok, więc szwu nie widać
  const g = Math.sin(PI * b), hit = Math.cos(TAU * b) * 0.5 + 0.5, roll = TAU * 0.75 * b; // g – ciężar na lewej (+) i prawej (−) nodze, hit – ugięcie w rytm
  const pel = P[HIPS].copy(S.pelvis); pel.x += lerp(0.075, 0.1, C) * g; pel.y -= 0.04 + (0.03 + 0.02 * B) * hit; pel.z -= 0.015;
  const cy = (0.2 * A + 0.08 * C) * g;
  eul(D[HIPS], 0.03, -0.12 * g * A, lerp(0.05, 0.13, C) * -g); eul(D[SPINE], 0.05, cy * 0.4, 0.05 * g); eul(D[CHEST], 0.05 + 0.05 * hit, cy, lerp(0.05, 0.1, C) * g);
  eul(D[NECK], 0.03 + 0.05 * hit, cy * 0.4, 0.03 * g); eul(D[HEAD], 0.02 + 0.1 * hit, 0.05 * g, 0.05 * g);
  for (const i of [SPINE, CHEST, NECK, HEAD]) joint(i);
  for (const s of SIDES) {
    const k = s === 'L' ? 1 : -1; let i = LEG[s]; joint(i);
    // nogi: ta bez ciężaru unosi się i dostawia do drugiej; gdy ręce są w górze, tylko pięta odrywa się od ziemi
    const free = sstep(0.1, 0.95, -k * g), up = free * (1 - C); foot.pitch = 0.3 * up + 0.42 * free * C; foot.yaw = k * 0.2;
    const cp = Math.cos(foot.pitch), sn = Math.sin(foot.pitch), az = 0.125 - 0.125 * cp + S.ankle * sn, ay = 0.125 * sn + S.ankle * cp;
    _T.set(k * (S.w + 0.07 - 0.08 * up) + Math.sin(foot.yaw) * az, 0.09 * up + ay, 0.02 + 0.05 * up + Math.cos(foot.yaw) * az);
    ik(i, _T, _pole.set(k * (0.25 + 0.15 * free), 0.05, 1), false); D[i].copy(_q); D[i + 1].copy(_q2); eul(D[i + 2], foot.pitch, foot.yaw, 0);
    // ręce: na zmianę w górę i w dół z ugiętymi łokciami / dłonie krążą wokół siebie przed klatką / w górze, falują z biodrami
    i = ARM[s]; joint(i); const al = S.len[i] + S.len[i + 1], q = roll + (k > 0 ? 0 : PI);
    _d1.set(k * 0.16, -0.28 + 0.36 * k * g, 0.6 - 0.08 * k * g).multiplyScalar(al).add(P[i]);
    _d2.set(k * 0.05, -0.02 + 0.1 * Math.sin(q), 0.34 + 0.1 * Math.cos(q)).add(P[CHEST]);
    _d3.set((k * 0.26 + 0.24 * g) * al, 0.84 * al - 0.05 * hit, 0.2 * al).add(P[i]);
    _T.set(0, 0, 0).addScaledVector(_d1, A).addScaledVector(_d2, B).addScaledVector(_d3, C);
    _p2.set(k * (0.7 * A + 0.95 * B + 0.9 * C), -0.75 * A - 0.45 * B - 0.1 * C, -0.4 * A - 0.1 * B + 0.1 * C);
    ik(i, _T, _p2, true); D[i].copy(_q); D[i + 1].copy(_q2); D[i + 2].copy(_q2).multiply(eul(_u1, -0.12 - 0.15 * hit * C, 0, 0));
  }
  applyPose(S);
}
// ---------------------------------------------------------------- v70: upadek po trafieniu albo ciosie
// f: { t – sekundy od trafienia, dir – kierunek pchnięcia względem przodu postaci (0 = do przodu, czyli trafiony w plecy), shot – postrzał
//      (nogi się uginają, ręka łapie się za brzuch) albo cios / potrącenie (pada sztywniej i szybciej), seed – odmiana pozy }.
// Ciało przewraca się w stronę pchnięcia, dobija do ziemi i zostaje na plecach albo na brzuchu. Czas wstecz = podnoszenie się.
export const FALL_SEC = 1.15;
const _fa = V(), _fR = Q(), _ft = Q(), HAND_END = { back: [[0.72, 0.42, -0.02], [0.8, -0.5, -0.02]], front: [[0.62, 0.62, 0.1], [0.5, -0.78, 0.06]] };
export function solveFall(S, G, dt, f) {
  S0 = S; G.t += clamp(dt, 0, 0.25); G.vx = G.vz = 0;
  const sd = Math.abs(Math.floor(f.seed || 0)), shot = f.shot ? 1 : 0, t = clamp(f.t / (shot ? 1 : 0.88), 0, FALL_SEC), dir = wrap(f.dir || 0), back = Math.abs(dir) > 1.2, flat = back ? PI : 0;
  const hitT = 0.68, e = clamp((t - 0.06) / (hitT - 0.06), 0, 1), fall = e * e * (0.55 + 0.45 * e), after = Math.max(0, t - hitT), bounce = after > 0 ? Math.sin(Math.min(1, after / 0.24) * PI) * (1 - Math.min(1, after / 0.24)) : 0;
  const jolt = Math.sin(PI * clamp(t / 0.3, 0, 1)), buckle = sstep(0.05, 0.42, t) * lerp(0.2, 0.52, shot), settle = sstep(hitT - 0.12, FALL_SEC, t), dx = Math.sin(dir), dz = Math.cos(dir);
  const twist = wrap(dir - flat) * sstep(0.12, 0.6, t), tilt = PI / 2 * fall - 0.1 * bounce;
  _fR.setFromAxisAngle(_fa.set(dz, 0, -dx), tilt).multiply(eul(_ft, 0, twist, 0)); // najpierw obrót przodem / tyłem do kierunku upadku, potem przechył
  const curl = back ? 0.62 * sstep(0.05, 0.4, t) * (1 - settle) - 0.22 * jolt : -0.3 * jolt + 0.35 * buckle * (1 - settle) - 0.08 * settle, side = sd & 1 ? 1 : -1;
  const pel = P[HIPS].copy(S.pelvis); pel.y = lerp(pel.y * (1 - 0.62 * buckle), 0.14, Math.pow(fall, 1.25)) + 0.05 * bounce; const go = 0.1 * jolt + lerp(0.62, 0.42, shot) * fall; pel.x += dx * go; pel.z += dz * go;
  D[HIPS].copy(_fR).multiply(eul(_ft, 0, 0, 0.05 * side * settle));
  D[SPINE].copy(_fR).multiply(eul(_ft, curl * 0.5, 0.05 * side * settle, 0)); D[CHEST].copy(_fR).multiply(eul(_ft, curl, 0.1 * side * settle, 0));
  const hx = back ? curl * 1.5 - 0.55 * jolt : curl * 1.3 - 0.35 * fall * (1 - settle), look = side * settle * (back ? 0.55 : 1.15); // na brzuchu głowa leży bokiem
  D[NECK].copy(_fR).multiply(eul(_ft, (curl + hx) / 2, look * 0.45, 0)); D[HEAD].copy(_fR).multiply(eul(_ft, hx, look, 0));
  let up = 0; for (const i of [SPINE, CHEST, NECK, HEAD]) { joint(i); up = Math.max(up, GROUND_R[i] - P[i].y); } if (up > 0) for (const i of [HIPS, SPINE, CHEST, NECK, HEAD]) P[i].y += up;
  const rel = sstep(0.3, hitT + 0.08, t), keep = shot && !(sd & 2); // keep – jedna ręka zostaje na brzuchu
  for (const s of SIDES) {
    const k = s === 'L' ? 1 : -1, bent = k === side; let i = LEG[s]; joint(i); const ll = S.len[i] + S.len[i + 1], al = S.len[ARM[s]] + S.len[ARM[s] + 1];
    _T.set(k * (S.w + 0.03), S.ankle + 0.08 * jolt * (bent ? 1 : 0), k * 0.06); // stopa stoi, dopóki ciało się nie przechyli
    _b.set(k * (bent ? 0.2 : 0.11), -(bent ? (back ? 0.74 : 0.84) : 0.97), back ? 0.02 : -0.02).multiplyScalar(ll).applyQuaternion(_fR).add(P[i]); _b.y = Math.max(_b.y, back ? 0.075 : 0.09); _T.lerp(_b, rel); _T.y += 0.16 * Math.sin(PI * rel) * (bent ? 1 : 0.45);
    _pole.set(k * lerp(0.15, bent ? (back ? 0.75 : 1.6) : 0.35, rel), 0, 1).applyQuaternion(_fR); if (!back && rel > 0.6) _pole.y = Math.max(_pole.y, -0.15);
    ik(i, _T, _pole, false); D[i].copy(_q); D[i + 1].copy(_q2); D[i + 2].copy(eul(_u1, 0, k * 0.16, 0)).slerp(_u2.copy(_q2).multiply(eul(_u3, back ? 0.45 : 1.15, k * (back ? 0.5 : 0.2), 0)), sstep(0.14, 0.44, t)); // stopa puszcza ziemię, zanim łydka się przewróci
    i = ARM[s]; joint(i); const E = HAND_END[back ? 'back' : 'front'][(k > 0 ? 0 : 1) ^ (sd >> 2 & 1)], hold = keep && k > 0 ? 1 : 0, fl = sstep(0.02, 0.26, t) * (1 - sstep(0.46, 0.82, t));
    _a.set(k * 0.12, -0.95, 0.1); // ręka wzdłuż ciała → zarzut (do tyłu: przed siebie, do przodu: podparcie) → leży na ziemi
    if (hold) _a.lerp(_b.set(-k * 0.42, -0.62, 0.42), sstep(0.04, 0.3, t)); else { _a.lerp(back ? _b.set(k * 0.55, -0.05 + 0.25 * (sd >> 3 & 1), 0.72) : _b.set(k * 0.35, 0.1, 0.82), fl); _a.lerp(_b.set(k * E[0], E[1], E[2]), sstep(0.5, 0.98, t)); }
    _T.copy(_a).multiplyScalar(al).applyQuaternion(_fR).add(P[i]); _T.y = Math.max(_T.y, 0.05);
    _pole.set(k * 0.8, -0.35, lerp(-0.5, 0.05, settle)).applyQuaternion(_fR); _pole.y += 0.25 * settle; ik(i, _T, _pole, true); D[i].copy(_q); D[i + 1].copy(_q2); D[i + 2].copy(_q2).multiply(eul(_u1, -0.15 * (1 - settle), 0, 0));
  }
  applyPose(S);
}
const GRIP_TWIST = -1.4; // dłoń wnętrzem do drabiny
// poza w układzie modelu → obroty lokalne kości (zapisywane wszystkie, co klatkę)
function applyPose(S) {
  for (let i = 0; i < SLOTS.length; i++) {
    const q = S.bones[i].quaternion.copy(S.ipq[i]);
    if (PAR[i] >= 0) q.multiply(_q.copy(D[PAR[i]]).invert());
    q.multiply(D[i]).multiply(S.rq[i]);
  }
  S.bones[HIPS].position.copy(_h.copy(S.hipOff).applyQuaternion(D[HIPS]).add(P[HIPS]).applyMatrix4(S.hipInv));
}

// ---------------------------------------------------------------- płynne przejścia między stanami (wsiadanie, upadek, wstawanie)
export function fadeFrom(u, S, key, time) {
  if (u.poseKey === key) return;
  const first = u.poseKey == null; u.poseKey = key; if (first || !(time > 0)) { u.fade = 0; return; }
  u.fadeQ ||= S.bones.map(Q); u.fadeP ||= V(); u.fadeM ||= V();
  S.bones.forEach((b, i) => u.fadeQ[i].copy(b.quaternion)); u.fadeP.copy(S.bones[HIPS].position); u.fadeM.copy(u.model.position); u.fadeX = u.model.rotation.x; u.fade = 1; u.fadeLen = time;
}
export function applyFade(u, S, dt) {
  if (!(u.fade > 0)) return;
  u.fade = Math.max(0, u.fade - dt / u.fadeLen); const w = u.fade * u.fade * (3 - 2 * u.fade); if (!w) return;
  S.bones.forEach((b, i) => b.quaternion.slerp(u.fadeQ[i], w)); S.bones[HIPS].position.lerp(u.fadeP, w); u.model.position.lerp(u.fadeM, w); u.model.rotation.x = lerp(u.model.rotation.x, u.fadeX, w);
}
