// Low-poly Ford Fiesta Mk7 facelift (5-door hatchback, 2013-2017) built from flat-shaded lofts.
// Units: metres. +X = front, +Y = up, Z = width. Origin on the ground under the car's centre.
// Real car: 3.97 m long, 1.72 m wide, 1.50 m tall, wheelbase 2.489 m, tyres 195/45 R16.

export function buildFiesta(THREE, opts = {}) {
  const mat = (name, color, o = {}) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness: .6, metalness: 0, flatShading: true, side: THREE.DoubleSide, ...o });
    m.name = name;
    return m;
  };
  const M = {
    paint: mat('paint', opts.color ?? 0x0e1013, { roughness: .22, metalness: .55 }),
    glass: mat('glass', 0x26323c, { roughness: .05, metalness: .8 }),
    trim: mat('trim', 0x141517, { roughness: .55 }),
    grille: mat('grille', 0x08090a, { roughness: .85 }),
    chrome: mat('chrome', 0xe3e7ea, { roughness: .18, metalness: 1 }),
    head: mat('headlight', 0xe8eef3, { roughness: .1, metalness: .4, emissive: 0x30353a }),
    tail: mat('taillight', 0x9a0c14, { roughness: .12, metalness: .3, emissive: 0x4a0208 }),
    amber: mat('amber', 0xe8820f, { roughness: .3, emissive: 0x3a1a00 }),
    tire: mat('tire', 0x1a1a1b, { roughness: .95 }),
    rim: mat('rim', 0xc4c8cc, { roughness: .3, metalness: .75 }),
    hub: mat('hub', 0x1c3c86, { roughness: .4, metalness: .4 }),
    plate: mat('plate', 0xf4f4f2, { roughness: .5, map: opts.plateMap ?? null }),
    eu: mat('plate_eu', 0x1d46a8, { roughness: .5 }),
  };

  const car = new THREE.Group();
  car.name = 'Fiesta_Mk7_lowpoly';

  // ---- triangle buckets, one per material ----
  const B = {};
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  function tri(k, a, b, c, ref) {
    const n = cross(sub(b, a), sub(c, a));
    if (Math.hypot(...n) < 1e-8) return;
    if (ref) {
      const g = [(a[0] + b[0] + c[0]) / 3 - ref[0], (a[1] + b[1] + c[1]) / 3 - ref[1], (a[2] + b[2] + c[2]) / 3 - ref[2]];
      if (dot(n, g) < 0) [b, c] = [c, b];
    }
    (B[k] ||= []).push(...a, ...b, ...c);
  }
  const quad = (k, a, b, c, d, ref) => { tri(k, a, b, c, ref); tri(k, a, c, d, ref); };

  const ring = half => {
    const r = half.slice();
    for (let j = half.length - 2; j > 0; j--) r.push([-half[j][0], half[j][1]]);
    return r;
  };
  function loft(st, key, caps) {
    const R = st.map(s => ring(s.half).map(([z, y]) => [s.x, y, z]));
    const k = st[0].half.length - 1, m = R[0].length;
    for (let i = 0; i < R.length - 1; i++)
      for (let j = 0; j < m; j++) {
        const j2 = (j + 1) % m, e = j < k ? j : m - 1 - j;
        quad(key(i, e), R[i][j], R[i][j2], R[i + 1][j2], R[i + 1][j]);
      }
    [[0, -1], [R.length - 1, 1]].forEach(([i, dir], n) => {
      const r = R[i], c = r.reduce((s, p) => [s[0] + p[0] / m, s[1] + p[1] / m, s[2] + p[2] / m], [0, 0, 0]);
      const ref = [c[0] + dir * .3, c[1], 0];
      for (let j = 0; j < m; j++) tri(caps[n], c, r[j], r[(j + 1) % m], ref);
    });
  }

  // ---- lower body: x, bottom y, wheel-arch y, shoulder y, belt/hood edge y, centre-top y, half width, top half width
  const LB = [
    [1.985, .38, .38, .55, .70, .72, .55, .45],
    [1.94, .20, .20, .58, .73, .76, .72, .60],
    [1.80, .16, .16, .62, .77, .81, .81, .70],
    [1.66, .16, .16, .65, .80, .84, .845, .74],
    [1.545, .16, .16, .67, .82, .86, .855, .755],
    [1.465, .16, .52, .68, .835, .875, .86, .76],
    [1.315, .16, .64, .69, .86, .90, .86, .765],
    [1.165, .16, .67, .70, .88, .92, .86, .77],
    [1.015, .16, .64, .71, .90, .94, .86, .77],
    [0.865, .16, .52, .72, .92, .955, .86, .775],
    [0.785, .15, .15, .73, .93, .96, .86, .775],
    [0.30, .15, .15, .77, .948, .97, .86, .78],
    [-0.40, .15, .15, .81, .97, .98, .86, .78],
    [-0.944, .15, .15, .85, 1.005, 1.02, .855, .775],
    [-1.024, .16, .52, .86, 1.01, 1.03, .855, .77],
    [-1.174, .16, .64, .87, 1.02, 1.04, .85, .765],
    [-1.324, .16, .67, .88, 1.027, 1.05, .845, .76],
    [-1.474, .16, .64, .89, 1.032, 1.055, .84, .755],
    [-1.624, .16, .52, .89, 1.03, 1.055, .83, .745],
    [-1.704, .16, .16, .89, 1.03, 1.055, .82, .74],
    [-1.90, .22, .22, .88, 1.02, 1.045, .79, .71],
    [-1.985, .34, .34, .85, .99, 1.015, .72, .64],
  ];
  const N = LB.length;
  loft(
    LB.map(([x, yb, ya, ys, yt, yc, w, wt]) => ({ x, half: [[0, yb], [w - .26, yb], [w - .26, ya], [w, ya], [w, ys], [wt, yt], [0, yc]] })),
    (i, e) => e === 0 ? (i === 0 ? 'grille' : 'trim')
      : e < 3 ? 'trim'
      : e === 4 ? (i < 4 ? 'head' : i >= N - 3 ? 'tail' : 'paint')
      : 'paint',
    ['paint', 'paint']
  );

  // ---- cabin: x, belt y, belt half width, roof-edge y, roof-edge half width, roof centre y
  const CAB = [
    [0.85, .925, .765, .945, .755, .955],
    [0.40, .944, .77, 1.19, .69, 1.22],
    [-0.15, .962, .775, 1.42, .62, 1.45],
    [-0.65, .985, .775, 1.465, .62, 1.49],
    [-1.25, 1.02, .76, 1.43, .61, 1.46],
    [-1.62, 1.03, .735, 1.36, .59, 1.385],
    [-1.95, .995, .66, 1.012, .65, 1.03],
  ];
  loft(
    CAB.map(([x, by, bw, ry, rw, rc]) => ({ x, half: [[0, by - .1], [bw, by], [rw, ry], [rw * .55, ry + (rc - ry) * .8], [0, rc]] })),
    (i, e) => e === 0 ? 'trim' : e === 1 ? (i === 5 ? 'paint' : 'glass') : (i < 2 || i > 4) ? 'glass' : 'paint',
    ['paint', 'paint']
  );

  const cab = x => {
    for (let i = 0; i < CAB.length - 1; i++) {
      const a = CAB[i], b = CAB[i + 1];
      if (x <= a[0] && x >= b[0]) { const t = (a[0] - x) / (a[0] - b[0]); return a.slice(1).map((v, n) => v + (b[n + 1] - v) * t); }
    }
    return CAB[x > 0 ? 0 : CAB.length - 1].slice(1);
  };
  const side = (x, t, s) => { const [by, bw, ry, rw] = cab(x); return [x, by + (ry - by) * t, s * (bw + (rw - bw) * t)]; };
  const top = (x, u, s) => {
    const [, , ry, rw, rc] = cab(x), my = ry + (rc - ry) * .8;
    const y = u < .45 ? ry + (my - ry) * u / .45 : my + (rc - my) * (u - .45) / .55;
    return [x, y, s * rw * (1 - u)];
  };
  function strip(k, f, x0, x1, a0, a1, s) {
    const xs = [x0, ...CAB.map(c => c[0]).filter(x => x < x0 - 1e-6 && x > x1 + 1e-6), x1];
    const off = p => { const dy = p[1] - 1, l = Math.hypot(dy, p[2]) || 1; return [p[0], p[1] + dy / l * .007, p[2] + p[2] / l * .007]; };
    for (let n = 0; n < xs.length - 1; n++) {
      const a = xs[n], b = xs[n + 1];
      quad(k, off(f(a, a0, s)), off(f(b, a0, s)), off(f(b, a1, s)), off(f(a, a1, s)), [(a + b) / 2, 1, 0]);
    }
  }

  // ---- separate small parts ----
  const add = (geo, k, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, M[k]);
    m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.name = k;
    car.add(m);
    return m;
  };
  const box = (k, sx, sy, sz, x, y, z) => add(new THREE.BoxGeometry(sx, sy, sz), k, x, y, z);
  const bar = (k, a, b, t) => {
    const A = new THREE.Vector3(...a), C = new THREE.Vector3(...b), d = C.clone().sub(A);
    const m = add(new THREE.BoxGeometry(d.length(), t, t), k, 0, 0, 0);
    m.position.copy(A).add(C).multiplyScalar(.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), d.normalize());
    return m;
  };

  for (const s of [1, -1]) {
    // pillars and the chrome window line of the Titanium trim
    strip('paint', side, .85, -.15, .88, 1, s);       // A-pillar
    strip('paint', top, .85, -.15, 0, .05, s);        // windscreen frame
    strip('chrome', side, .60, -1.50, .955, .99, s);  // chrome window top
    strip('chrome', side, .55, -1.55, 0, .035, s);    // chrome belt line
    strip('trim', side, -.55, -.66, .03, .96, s);     // B-pillar
    strip('trim', side, -1.24, -1.30, .03, .96, s);   // rear door / quarter glass divider
    strip('paint', side, -1.50, -1.62, 0, 1, s);      // D-pillar

    // front corners: headlight tip, fog lamp pocket
    box('head', .03, .10, .10, 1.985, .62, s * .49);
    box('grille', .05, .09, .20, 1.935, .30, s * .56);
    add(new THREE.CylinderGeometry(.038, .038, .02, 10), 'head', 1.962, .30, s * .58, 0, 0, Math.PI / 2);
    bar('chrome', [1.962, .35, s * .47], [1.950, .345, s * .66], .012);
    // rear lights: tall clusters at the corners
    box('tail', .04, .22, .16, -1.985, .91, s * .58);
    box('head', .045, .05, .07, -1.985, .84, s * .60);
    box('tail', .02, .04, .10, -1.985, .44, s * .58);
    // mirrors
    bar('trim', [.76, .95, s * .77], [.73, .99, s * .86], .04);
    box('paint', .10, .11, .17, .70, 1.0, s * .91);
    // door seams, handles
    box('trim', .006, .55, .004, .80, .48, s * .865);
    box('trim', .006, .66, .004, -.55, .49, s * .865);
    box('trim', .006, .36, .004, -1.22, .70, s * .858);
    box('trim', .12, .026, .025, .00, .82, s * .868);
    box('trim', .12, .026, .025, -.88, .86, s * .862);
  }
  strip('trim', top, .85, .79, 0, 1, 1);  // cowl
  strip('trim', top, .85, .79, 0, 1, -1);

  // front: trapezoid grille with chrome slats, lip, plate
  const gs = new THREE.Shape([[-.36, .66], [.36, .66], [.43, .60], [.31, .40], [-.31, .40], [-.43, .60]].map(([x, y]) => new THREE.Vector2(x, y)));
  add(new THREE.ExtrudeGeometry(gs, { depth: .03, bevelEnabled: false }), 'grille', 1.98, 0, 0, 0, Math.PI / 2, 0);
  const hw = y => y > .60 ? .43 - .07 * (y - .60) / .06 : .31 + .12 * (y - .40) / .20;
  for (const y of [.63, .60, .57, .54, .51, .48, .45, .42]) bar('chrome', [2.012, y, hw(y) - .03], [2.012, y, -hw(y) + .03], .012);
  const go = [[-.36, .66], [.36, .66], [.43, .60], [.31, .40], [-.31, .40], [-.43, .60]];
  go.forEach((p, i) => { const q = go[(i + 1) % go.length]; bar('chrome', [2.012, p[1], p[0]], [2.012, q[1], q[0]], .016); });
  box('trim', .10, .02, 1.30, 1.93, .17, 0);
  box('plate', .012, .114, .52, 2.022, .505, 0);
  box('plate', .012, .114, .52, -1.991, .74, 0);
  if (!opts.plateMap) {
    box('eu', .014, .11, .04, 2.023, .505, .235);
    box('eu', .014, .11, .04, -1.992, .74, -.235);
  }
  // rear: bumper insert, roof spoiler, wiper; wipers, aerial, exhaust
  box('trim', .03, .08, 1.20, -1.985, .42, 0);
  bar('paint', [-1.58, 1.395, .56], [-1.58, 1.395, -.56], .035);
  box('paint', .16, .03, 1.14, -1.665, 1.375, 0).rotation.z = .12;
  bar('trim', [-1.81, 1.205, 0], [-1.72, 1.295, .32], .014);
  bar('trim', [.81, .985, -.55], [.70, 1.05, 0], .018);
  bar('trim', [.81, .985, .06], [.70, 1.05, .60], .018);
  bar('trim', [-0.22, 1.455, 0], [-0.58, 1.78, 0], .008);
  add(new THREE.CylinderGeometry(.03, .03, .14, 8), 'trim', -1.95, .22, -.45, 0, 0, Math.PI / 2);

  // ---- wheels: 195/45 R16 on silver ten-spoke alloys ----
  const tireGeo = new THREE.LatheGeometry(
    [[.20, -.0975], [.27, -.0975], [.291, -.07], [.291, .07], [.27, .0975], [.20, .0975]].map(([r, y]) => new THREE.Vector2(r, y)), 18);
  const barrelGeo = new THREE.CylinderGeometry(.203, .203, .17, 18);
  const lipGeo = new THREE.RingGeometry(.175, .203, 18);
  const spokeGeo = new THREE.BoxGeometry(.15, .022, .02);
  const hubGeo = new THREE.CylinderGeometry(.045, .05, .03, 10);
  const capGeo = new THREE.CylinderGeometry(.028, .028, .034, 10);
  for (const [x, s] of [[1.165, 1], [1.165, -1], [-1.324, 1], [-1.324, -1]]) {
    const w = new THREE.Group();
    w.name = 'wheel';
    const part = (geo, k, z, rx = 0, rz = 0, px = 0, py = 0) => {
      const m = new THREE.Mesh(geo, M[k]); m.position.set(px, py, z); m.rotation.set(rx, 0, rz); w.add(m);
    };
    part(tireGeo, 'tire', 0, Math.PI / 2);
    part(barrelGeo, 'grille', 0, Math.PI / 2);
    part(lipGeo, 'rim', .086);
    for (let n = 0; n < 5; n++) for (const d of [-.16, .16]) {
      const a = n * Math.PI * 2 / 5 + Math.PI / 2 + d;
      part(spokeGeo, 'rim', .088, 0, a, Math.cos(a) * .11, Math.sin(a) * .11);
    }
    part(hubGeo, 'rim', .092, Math.PI / 2);
    part(capGeo, 'hub', .096, Math.PI / 2);
    w.position.set(x, .291, s * .73);
    if (s < 0) w.rotation.y = Math.PI;
    car.add(w);
  }

  for (const [k, arr] of Object.entries(B)) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, M[k]);
    m.name = 'body_' + k;
    car.add(m);
  }
  return { car, materials: M };
}
