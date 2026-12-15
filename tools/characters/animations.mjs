// Procedural animation clips for the rigs built in characters.mjs.
// Poses are described per frame (hips offset, spine/head rotations, foot & hand targets),
// solved with analytic two-bone IK and sampled into glTF-friendly keyframe tracks.
import * as THREE from 'three';
import { V, HOLD, quatFromAxes } from './characters.mjs';
import { extraClips } from './extra-animations.mjs';

const FPS = 30;
// (v9, PVZ) tułów nie skręca się: w grze wyglądało to jak obracanie się postaci podczas chodu i biegu.
// TWIST – skręt tułowia przy broni (było 0.3 rad), SWAY – mnożnik skrętu bioder/ramion w rytm kroków (było 1).
const TWIST = 0;
const SWAY = 0;
// (v10, PVZ) tułów całkiem nieruchomy w chodzie i biegu: bez pochylenia, bez kołysania; biodra tylko lekko w pionie
const BOB = 0.25;
const TAU = Math.PI * 2;
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
const smoothstep = (a, b, x) => smooth(clamp01((x - a) / (b - a)));
// piecewise eased interpolation through [time, value] keys
function keys(t, k) {
  if (t <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) {
    if (t <= k[i][0]) return lerp(k[i - 1][1], k[i][1], smooth((t - k[i - 1][0]) / (k[i][0] - k[i - 1][0])));
  }
  return k[k.length - 1][1];
}

// Foot cycle: phase in [0,1), swing (foot in the air, back -> front) for the first `sf`.
function stride(phase, S, lift, sf = 0.5) {
  const p = ((phase % 1) + 1) % 1;
  if (p < sf) {
    const s = p / sf;
    return { z: -S * Math.cos(Math.PI * s), y: lift * Math.sin(Math.PI * Math.pow(s, 0.8)), pitch: 0.35 * (1 - s) * (1 - s) - 0.2 * s * s };
  }
  const s = (p - sf) / (1 - sf);
  return { z: S * Math.cos(Math.PI * s), y: 0, pitch: -0.2 * (1 - smoothstep(0, 0.15, s)) + 0.35 * smoothstep(0.75, 1, s) };
}

export function makeClips(char, { salute = false } = {}) {
  const { group, bones: B, joints: J } = char;
  const restQ = Object.fromEntries(Object.entries(B).map(([n, b]) => [n, b.quaternion.clone()]));
  const restHips = B.Hips.position.clone();
  const P = (n) => V(J[n].pos);
  const ankle = { L: P('Foot_L'), R: P('Foot_R') };
  const legLen = P('UpperLeg_L').y - ankle.L.y;
  const finger = { L: P('Hand_L').sub(P('LowerArm_L')).normalize(), R: P('Hand_R').sub(P('LowerArm_R')).normalize() };
  const holdQ = {
    R: quatFromAxes(finger.R, [1, 0, 0], HOLD.R.finger, HOLD.R.palm),
    L: quatFromAxes(finger.L, [1, 0, 0], HOLD.L.finger, HOLD.L.palm),
  };
  const sign = { L: 1, R: -1 };

  const upd = () => group.updateMatrixWorld(true);
  const wq = (o) => o.getWorldQuaternion(new THREE.Quaternion());
  const wp = (o) => o.getWorldPosition(new THREE.Vector3());
  const euler = (b, r = []) => b.quaternion.setFromEuler(new THREE.Euler(r[0] ?? 0, r[1] ?? 0, r[2] ?? 0));
  function setWorldQ(b, q) { upd(); b.quaternion.copy(wq(b.parent).invert().multiply(q)); }

  // analytic two-bone IK: place `end` at target, bending towards pole
  function ik(up, lo, end, target, pole) {
    upd();
    const A = wp(up);
    const l1 = lo.position.length(), l2 = end.position.length();
    const d = target.clone().sub(A);
    const dist = THREE.MathUtils.clamp(d.length(), Math.abs(l1 - l2) + 1e-4, l1 + l2 - 1e-4);
    const u = d.normalize();
    const pv = pole.clone().sub(A);
    const v = pv.sub(u.clone().multiplyScalar(pv.dot(u))).normalize();
    const cosA = THREE.MathUtils.clamp((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), -1, 1);
    const E = A.clone().addScaledVector(u, l1 * cosA).addScaledVector(v, l1 * Math.sqrt(1 - cosA * cosA));
    const T = A.clone().addScaledVector(u, dist);
    const qp = wq(up.parent);
    const qu = new THREE.Quaternion().setFromUnitVectors(lo.position.clone().normalize().applyQuaternion(qp), E.clone().sub(A).normalize()).multiply(qp);
    up.quaternion.copy(qp.clone().invert().multiply(qu));
    const ql = new THREE.Quaternion().setFromUnitVectors(end.position.clone().normalize().applyQuaternion(qu), T.clone().sub(E).normalize()).multiply(qu);
    lo.quaternion.copy(qu.clone().invert().multiply(ql));
  }

  // pose: { hips:[dx,dy,dz], hipsRot, spine, chest, neck, head, legs:{L,R}, arms:{L,R} | arms:'weapon' }
  function apply(p) {
    for (const n in B) B[n].quaternion.copy(restQ[n]);
    B.Hips.position.copy(restHips).add(V(p.hips ?? [0, 0, 0]));
    euler(B.Hips, p.hipsRot); euler(B.Spine, p.spine); euler(B.Chest, p.chest);
    euler(B.Neck, p.neck); euler(B.Head, p.head);
    upd();
    for (const side of ['L', 'R']) {
      const s = sign[side];
      const leg = p.legs[side];
      if (leg.fk) { // (dodatek) noga sterowana kątami zamiast IK – np. leżenie
        euler(B[`UpperLeg_${side}`], leg.fk);
        euler(B[`LowerLeg_${side}`], [leg.knee ?? 0, 0, 0]);
        euler(B[`Foot_${side}`], [leg.pitch ?? 0, 0, 0]);
        continue;
      }
      const hipW = wp(B[`UpperLeg_${side}`]);
      const pole = hipW.clone().add(V(leg.pole ?? [s * 0.1, -0.3, 1]));
      ik(B[`UpperLeg_${side}`], B[`LowerLeg_${side}`], B[`Foot_${side}`], V(leg.foot), pole);
      setWorldQ(B[`Foot_${side}`], new THREE.Quaternion().setFromEuler(new THREE.Euler(leg.pitch ?? 0, 0, 0)));
    }
    if (p.arms === 'weapon') {
      upd();
      const C = wp(B.Chest);
      const tgt = { R: C.clone().add(V([-0.13, -0.11, 0.2])), L: C.clone().add(V([-0.1, -0.1, 0.38])) };
      if (p.wL) tgt.L.add(V(p.wL)); // (dodatek) przesunięcie lewej dłoni – przeładowanie
      if (p.wR) tgt.R.add(V(p.wR));
      const poleOff = { R: [-0.45, -0.6, -0.1], L: [0.35, -0.7, 0] };
      for (const side of ['R', 'L']) {
        const S = wp(B[`UpperArm_${side}`]);
        ik(B[`UpperArm_${side}`], B[`LowerArm_${side}`], B[`Hand_${side}`], tgt[side], S.add(V(poleOff[side])));
        if (side === 'R' || !p.wLfree) setWorldQ(B[`Hand_${side}`], holdQ[side]);
      }
    } else {
      for (const side of ['L', 'R']) {
        const a = p.arms[side];
        if (a.ik) {
          const S = wp(B[`UpperArm_${side}`]);
          ik(B[`UpperArm_${side}`], B[`LowerArm_${side}`], B[`Hand_${side}`], V(a.ik), S.add(V(a.pole)));
          if (a.handQ) setWorldQ(B[`Hand_${side}`], a.handQ);
        } else {
          euler(B[`UpperArm_${side}`], a.fk);
          euler(B[`LowerArm_${side}`], [a.elbow ?? 0, 0, 0]);
        }
      }
    }
  }

  function clip(name, T, poseAt) {
    const n = Math.round(T * FPS);
    const times = [];
    const q = Object.fromEntries(Object.keys(B).map((k) => [k, []]));
    const hp = [];
    const prev = {};
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * T;
      times.push(t);
      apply(poseAt(t, t / T));
      for (const k in B) {
        const cur = B[k].quaternion.clone();
        if (prev[k] && prev[k].dot(cur) < 0) cur.set(-cur.x, -cur.y, -cur.z, -cur.w); // keep continuity
        prev[k] = cur;
        q[k].push(cur.x, cur.y, cur.z, cur.w);
      }
      hp.push(...B.Hips.position.toArray());
    }
    const tracks = [new THREE.VectorKeyframeTrack('Hips.position', times, hp)];
    for (const k in B) if (k !== 'Weapon_R') tracks.push(new THREE.QuaternionKeyframeTrack(`${k}.quaternion`, times, q[k]));
    for (const k in B) B[k].quaternion.copy(restQ[k]);
    B.Hips.position.copy(restHips);
    return new THREE.AnimationClip(name, T, tracks);
  }

  // ---- building blocks
  const feetAt = (zL = 0, zR = 0, yL = 0, yR = 0, spread = 0, extra = {}) => ({
    L: { foot: [ankle.L.x + spread, ankle.L.y + yL, zL], ...extra.L },
    R: { foot: [ankle.R.x - spread, ankle.R.y + yR, zR], ...extra.R },
  });
  function gaitLegs(u, S, lift, sf, spread = 0.0) {
    const l = stride(u, S, lift, sf), r = stride(u + 0.5, S, lift, sf);
    return {
      l, r,
      legs: {
        L: { foot: [ankle.L.x + spread, ankle.L.y + l.y, l.z], pitch: l.pitch },
        R: { foot: [ankle.R.x - spread, ankle.R.y + r.y, r.z], pitch: r.pitch },
      },
    };
  }
  const relaxedArms = (u, amp = 0.0) => ({
    L: { fk: [-0.03 + amp * Math.sin(TAU * u), 0, 0.07], elbow: -0.12 },
    R: { fk: [-0.03 + amp * Math.sin(TAU * u), 0, -0.07], elbow: -0.12 },
  });

  // ---- poses (weapon=true swaps arm FK for the two-handed weapon hold)
  const idle = (weapon) => (t, u) => ({
    hips: [0, -0.012, 0],
    chest: [0, weapon ? -TWIST : 0, 0],
    head: [-0.02 * Math.sin(TAU * u), weapon ? TWIST : 0, 0],
    legs: feetAt(0, 0, 0, 0, 0.015),
    arms: weapon ? 'weapon' : relaxedArms(u, 0.02),
  });

  const walk = (weapon) => (t, u) => {
    const S = 0.24;
    const { l, r, legs } = gaitLegs(u, S, 0.11, 0.5);
    const sway = (l.z - r.z) / (2 * S);
    return {
      hips: [0, -0.04 - BOB * 0.02 * Math.cos(2 * TAU * u), 0],
      hipsRot: [0, -0.08 * SWAY * sway, 0],
      spine: [0, 0, 0],
      chest: [0, 0.16 * SWAY * sway + (weapon ? -TWIST : 0), 0],
      head: [-0.04, -0.08 * SWAY * sway + (weapon ? TWIST : 0), 0],
      legs,
      arms: weapon ? 'weapon' : {
        L: { fk: [0.38 * l.z / S, 0, 0.07], elbow: -0.2 - 0.3 * clamp01(-l.z / S) },
        R: { fk: [0.38 * r.z / S, 0, -0.07], elbow: -0.2 - 0.3 * clamp01(-r.z / S) },
      },
    };
  };

  const run = (weapon) => (t, u) => {
    const S = 0.32;
    const { l, r, legs } = gaitLegs(u, S, 0.3, 0.6);
    const sway = (l.z - r.z) / (2 * S);
    return {
      hips: [0, -0.075 - BOB * 0.035 * Math.cos(2 * TAU * (u - 0.8)), 0],
      hipsRot: [0, -0.12 * SWAY * sway, 0],
      spine: [0, 0, 0],
      chest: [0, 0.25 * SWAY * sway + (weapon ? -TWIST : 0), 0],
      head: [-0.03, -0.13 * SWAY * sway + (weapon ? TWIST : 0), 0],
      legs,
      arms: weapon ? 'weapon' : {
        L: { fk: [0.75 * l.z / S - 0.15, 0, 0.12], elbow: -1.45 },
        R: { fk: [0.75 * r.z / S - 0.15, 0, -0.12], elbow: -1.45 },
      },
    };
  };

  const crouchBody = (u, dy) => ({
    hips: [0, dy, -0.04],
    hipsRot: [0.15, 0, 0],
    spine: [0.25, 0, 0],
    chest: [0.12, 0, 0],
    neck: [-0.2, 0, 0],
    head: [-0.3, 0, 0],
  });
  const crouchArms = (sw = 0) => ({
    L: { fk: [-0.55 + sw, 0, 0.13], elbow: -1.05 },
    R: { fk: [-0.55 - sw, 0, -0.13], elbow: -1.05 },
  });
  const weaponChest = (b) => ({ ...b, chest: [b.chest[0], -TWIST, 0], head: [b.head[0], TWIST, 0] });

  const crouchIdle = (weapon) => (t, u) => {
    const body = crouchBody(u, -0.36);
    return {
      ...(weapon ? weaponChest(body) : body),
      legs: {
        L: { foot: [ankle.L.x + 0.04, ankle.L.y, 0.1], pole: [0.45, 0, 1] },
        R: { foot: [ankle.R.x - 0.04, ankle.R.y + 0.05, -0.14], pitch: 0.55, pole: [-0.25, -0.4, 1] },
      },
      arms: weapon ? 'weapon' : crouchArms(),
    };
  };

  const crouchWalk = (weapon) => (t, u) => {
    const S = 0.2;
    const { l, r, legs } = gaitLegs(u, S, 0.08, 0.5, 0.04);
    legs.L.pole = [0.35, 0, 1];
    legs.R.pole = [-0.35, 0, 1];
    const body = crouchBody(u, -0.32 - BOB * 0.015 * Math.cos(2 * TAU * u));
    return {
      ...(weapon ? weaponChest(body) : body),
      legs,
      arms: weapon ? 'weapon' : crouchArms(0.18 * (l.z - r.z) / (2 * S)),
    };
  };

  // jump: anticipation 0-0.22, push-off -0.3, air -0.94, landing -1.3
  const jump = (t) => {
    const A0 = 0.3, A1 = 0.94;
    let dy, tuck = 0, zL = 0, zR = 0, pitch = 0;
    if (t < A0) {
      dy = keys(t, [[0, 0], [0.22, -0.2], [A0, 0.04]]);
      pitch = keys(t, [[0.2, 0], [A0, 0.5]]);
    } else if (t < A1) {
      const s = (t - A0) / (A1 - A0);
      dy = lerp(0.04, -0.03, s) + 4 * 0.35 * s * (1 - s);
      tuck = 0.24 * Math.sin(Math.PI * s);
      zL = 0.06 * Math.sin(Math.PI * s);
      zR = -0.09 * Math.sin(Math.PI * s);
      pitch = lerp(0.5, 0, smoothstep(0, 0.8, s));
    } else {
      dy = keys(t, [[A1, -0.03], [1.04, -0.22], [1.3, 0]]);
    }
    const hipY = J.UpperLeg_L.pos[1] + dy;
    const fy = Math.max(0, hipY - (legLen - 0.005 - tuck) - ankle.L.y);
    const ax = keys(t, [[0, 0], [0.22, 0.8], [0.32, -2.3], [0.62, -1.2], [A1, -0.7], [1.06, -0.4], [1.3, -0.03]]);
    const az = keys(t, [[0, 0.07], [0.32, 0.25], [0.62, 0.55], [A1, 0.35], [1.3, 0.07]]);
    const el = keys(t, [[0, -0.12], [0.22, -0.2], [0.32, -0.4], [0.62, -0.65], [1.06, -0.5], [1.3, -0.12]]);
    const sp = keys(t, [[0, 0], [0.22, 0.35], [A0, -0.05], [0.62, 0.05], [A1, 0.1], [1.04, 0.35], [1.3, 0]]);
    return {
      hips: [0, dy, 0],
      spine: [sp, 0, 0],
      head: [-sp * 0.7, 0, 0],
      legs: { L: { foot: [ankle.L.x, ankle.L.y + fy, zL], pitch }, R: { foot: [ankle.R.x, ankle.R.y + fy, zR], pitch } },
      arms: { L: { fk: [ax, 0, az], elbow: el }, R: { fk: [ax, 0, -az], elbow: el } },
    };
  };

  const clips = [
    clip('Idle', 3, idle(false)),
    clip('Walk', 1.0, walk(false)),
    clip('Run', 0.66, run(false)),
    clip('Jump', 1.3, jump),
    clip('Crouch_Idle', 2.4, crouchIdle(false)),
    clip('Crouch_Walk', 1.3, crouchWalk(false)),
    clip('Weapon_Idle', 3, idle(true)),
    clip('Weapon_Walk', 1.0, walk(true)),
    clip('Weapon_Run', 0.66, run(true)),
    clip('Weapon_Crouch_Idle', 2.4, crouchIdle(true)),
    clip('Weapon_Crouch_Walk', 1.3, crouchWalk(true)),
  ];

  clips.push(...extraClips({ clip, idle, ankle, J, keys, TAU }));

  if (salute) {
    // salute target relative to the rest chest: wrist at the brim, fingers to the brow
    const W = V([-0.2, 1.71, 0.21]), F = V([-0.05, 1.775, 0.17]);
    const qS = quatFromAxes(finger.R, [1, 0, 0], F.clone().sub(W), [0.2, -1, 0.15]);
    const restW = P('Hand_R'), chest0 = P('Chest');
    clips.push(clip('Salute', 2.4, (t, u) => {
      const s = keys(t, [[0, 0], [0.45, 1], [1.7, 1], [2.25, 0]]);
      const base = idle(false)(t, u);
      apply({ ...base, chest: [-0.04 * s, 0, 0], arms: base.arms }); // to read the chest position
      upd();
      const C = wp(B.Chest).sub(chest0);
      const target = restW.clone().lerp(W, s).add(C.multiplyScalar(s));
      return {
        ...base,
        chest: [-0.04 * s, 0, 0],
        head: [-0.03 * s, 0, 0],
        arms: {
          L: base.arms.L,
          R: { ik: target.toArray(), pole: [-1, 0.2, 0.5], handQ: new THREE.Quaternion().slerp(qS, s) },
        },
      };
    }));
  }
  return clips;
}
