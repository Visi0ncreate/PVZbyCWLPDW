// Low-poly Mitsubishi Lancer X (sedan, 2008+) built from flat-shaded lofts.
// Units: metres. +X = front, +Y = up, Z = width. Origin on the ground under the car's centre.
// Real car: 4.57 m long, 1.76 m wide, 1.49 m tall, wheelbase 2.635 m, tyres 205/60 R16.

export function buildLancer(THREE, opts = {}) {
  const mat = (name, color, o = {}) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness: .6, metalness: 0, flatShading: true, side: THREE.DoubleSide, ...o });
    m.name = name;
    return m;
  };
  const M = {
    paint: mat('paint', opts.color ?? 0xb5121b, { roughness: .38, metalness: .3 }),
    glass: mat('glass', 0x1b232b, { roughness: .08, metalness: .7 }),
    trim: mat('trim', 0x121315, { roughness: .55 }),
    grille: mat('grille', 0x0a0a0b, { roughness: .85 }),
    chrome: mat('chrome', 0xdfe4e8, { roughness: .2, metalness: 1 }),
    head: mat('headlight', 0xe8eef3, { roughness: .1, metalness: .4, emissive: 0x30353a }),
    tail: mat('taillight', 0x3d0207, { roughness: .12, metalness: .5, emissive: 0x2c0004 }),
    amber: mat('amber', 0xe8820f, { roughness: .3, emissive: 0x3a1a00 }),
    tire: mat('tire', 0x1a1a1b, { roughness: .95 }),
    rim: mat('rim', 0x2b2d31, { roughness: .45, metalness: .5 }),
    plate: mat('plate', 0xf4f4f2, { roughness: .5, map: opts.plateMap ?? null }),
    eu: mat('plate_eu', 0x1d46a8, { roughness: .5 }),
  };

  const car = new THREE.Group();
  car.name = 'Lancer_X_lowpoly';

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

  // Half profile goes bottom-centre -> outer edge -> top-centre; mirrored to a closed ring.
  const ring = half => {
    const r = half.slice();
    for (let j = half.length - 2; j > 0; j--) r.push([-half[j][0], half[j][1]]);
    return r;
  };
  // Stations ordered front -> rear. key(segment, halfEdge) picks the material.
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
    [2.29, .42, .42, .62, .76, .78, .62, .50],
    [2.22, .21, .21, .64, .80, .83, .78, .64],
    [2.05, .18, .18, .70, .85, .88, .86, .74],
    [1.92, .18, .18, .73, .87, .90, .87, .76],
    [1.76, .18, .18, .76, .89, .92, .88, .78],
    [1.66, .18, .58, .77, .90, .93, .88, .78],
    [1.50, .18, .70, .78, .91, .945, .885, .785],
    [1.335, .18, .745, .79, .92, .955, .885, .79],
    [1.17, .18, .70, .80, .935, .965, .885, .79],
    [1.01, .18, .58, .81, .95, .98, .885, .79],
    [0.91, .17, .17, .82, .96, .99, .885, .79],
    [0.30, .17, .17, .84, .97, 1.0, .89, .80],
    [-0.40, .17, .17, .86, .99, 1.0, .89, .80],
    [-0.875, .17, .17, .87, 1.01, 1.02, .89, .80],
    [-0.975, .18, .58, .88, 1.02, 1.03, .885, .795],
    [-1.135, .18, .70, .89, 1.03, 1.05, .88, .79],
    [-1.30, .18, .745, .90, 1.05, 1.07, .875, .785],
    [-1.465, .18, .70, .91, 1.06, 1.09, .87, .78],
    [-1.625, .18, .58, .92, 1.07, 1.10, .865, .775],
    [-1.725, .18, .18, .92, 1.075, 1.10, .86, .77],
    [-2.10, .23, .23, .91, 1.07, 1.10, .84, .74],
    [-2.24, .31, .31, .88, 1.05, 1.08, .80, .70],
    [-2.29, .40, .40, .84, 1.01, 1.04, .74, .64],
  ];
  const N = LB.length;
  loft(
    LB.map(([x, yb, ya, ys, yt, yc, w, wt]) => ({ x, half: [[0, yb], [w - .27, yb], [w - .27, ya], [w, ya], [w, ys], [wt, yt], [0, yc]] })),
    (i, e) => e === 0 ? (i === 0 ? 'grille' : 'trim')
      : e < 3 ? 'trim'
      : e === 4 ? (i < 3 ? 'head' : i >= N - 3 ? 'tail' : 'paint')
      : 'paint',
    ['grille', 'paint']
  );

  // ---- cabin: x, belt y, belt half width, roof-edge y, roof-edge half width, roof centre y
  const CAB = [
    [0.97, .955, .775, .975, .765, .985],
    [0.60, .965, .785, 1.22, .70, 1.25],
    [0.25, .975, .785, 1.43, .625, 1.46],
    [-0.30, .99, .79, 1.475, .615, 1.495],
    [-0.98, 1.015, .785, 1.40, .60, 1.425],
    [-1.35, 1.045, .775, 1.245, .64, 1.27],
    [-1.70, 1.07, .765, 1.085, .74, 1.10],
  ];
  loft(
    CAB.map(([x, by, bw, ry, rw, rc]) => ({ x, half: [[0, by - .1], [bw, by], [rw, ry], [rw * .55, ry + (rc - ry) * .8], [0, rc]] })),
    (i, e) => e === 0 ? 'trim' : e === 1 ? (i === 5 ? 'paint' : 'glass') : (i < 2 || i > 3) ? 'glass' : 'paint',
    ['paint', 'paint']
  );

  // Points on the cabin surface, for pillars and trim laid on top of it.
  const cab = x => {
    for (let i = 0; i < CAB.length - 1; i++) {
      const a = CAB[i], b = CAB[i + 1];
      if (x <= a[0] && x >= b[0]) { const t = (a[0] - x) / (a[0] - b[0]); return a.slice(1).map((v, n) => v + (b[n + 1] - v) * t); }
    }
    return CAB[x > 0 ? 0 : CAB.length - 1].slice(1);
  };
  const side = (x, t, s) => { const [by, bw, ry, rw] = cab(x); return [x, by + (ry - by) * t, s * (bw + (rw - bw) * t)]; };
  // roof/windscreen crown: edge -> 45% in at 80% of the rise -> centre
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
    // pillars and window trim
    strip('paint', side, .97, .25, .88, 1, s);        // A-pillar
    strip('paint', top, .97, .25, 0, .05, s);         // windscreen frame
    strip('trim', side, .25, -1.35, .92, 1, s);       // window top frame
    strip('trim', side, -.24, -.37, 0, 1, s);         // B-pillar
    strip('trim', side, -1.02, -1.07, 0, 1, s);       // rear door / quarter glass divider
    strip('trim', side, .80, -1.35, 0, .05, s);       // belt rubber
    strip('paint', top, -.98, -1.70, 0, .07, s);      // rear window frame

    // front corners
    box('head', .03, .11, .13, 2.29, .69, s * .555);
    bar('chrome', [2.296, .735, s * .47], [2.296, .615, s * .36], .02);
    // rear lights
    box('tail', .04, .16, .30, -2.29, .93, s * .55);
    box('amber', .045, .05, .07, -2.29, .95, s * .62);
    box('head', .045, .04, .07, -2.29, .89, s * .48);
    box('tail', .02, .04, .12, -2.29, .48, s * .58);
    // mirrors
    bar('trim', [.80, .99, s * .78], [.76, 1.03, s * .88], .04);
    box('trim', .10, .12, .18, .74, 1.04, s * .94);
    // door seams, handles, side repeater
    box('trim', .006, .55, .004, .88, .52, s * .889);
    box('trim', .006, .62, .004, -.30, .53, s * .893);
    box('trim', .006, .36, .004, -.93, .68, s * .892);
    box('trim', .13, .028, .025, .25, .79, s * .895);
    box('trim', .13, .028, .025, -.62, .81, s * .895);
    box('amber', .07, .03, .012, .96, .75, s * .888);
  }
  strip('trim', top, .97, .90, 0, 1, 1);  // cowl
  strip('trim', top, .97, .90, 0, 1, -1);

  // front: grille frame, bumper band, plate
  bar('chrome', [2.296, .735, .47], [2.296, .735, -.47], .022);
  bar('chrome', [2.296, .615, .36], [2.296, .615, -.36], .018);
  box('paint', .05, .14, 1.24, 2.27, .54, 0);
  box('plate', .012, .114, .52, 2.301, .545, 0);
  box('plate', .012, .114, .52, -2.296, .80, 0);
  if (!opts.plateMap) {
    box('eu', .014, .11, .04, 2.302, .545, .235);
    box('eu', .014, .11, .04, -2.297, .80, -.235);
  }
  bar('trim', [-2.293, .868, .40], [-2.293, .868, -.40], .008);   // boot lid line
  // wipers, aerial, exhaust
  bar('trim', [.95, 1.005, -.56], [.87, 1.075, 0], .018);
  bar('trim', [.95, 1.005, .06], [.87, 1.075, .62], .018);
  bar('trim', [-1.0, 1.42, 0], [-1.2, 1.53, 0], .012);
  add(new THREE.CylinderGeometry(.035, .035, .15, 8), 'trim', -2.25, .24, -.5, 0, 0, Math.PI / 2);

  // ---- wheels: 205/60 R16 on black five-spoke alloys ----
  const tireGeo = new THREE.LatheGeometry(
    [[.205, -.1025], [.30, -.1025], [.326, -.075], [.326, .075], [.30, .1025], [.205, .1025]].map(([r, y]) => new THREE.Vector2(r, y)), 18);
  const barrelGeo = new THREE.CylinderGeometry(.206, .206, .18, 18);
  const lipGeo = new THREE.RingGeometry(.168, .206, 18);
  const spokeGeo = new THREE.BoxGeometry(.15, .055, .025);
  const hubGeo = new THREE.CylinderGeometry(.055, .062, .03, 10);
  for (const [x, s] of [[1.335, 1], [1.335, -1], [-1.30, 1], [-1.30, -1]]) {
    const w = new THREE.Group();
    w.name = 'wheel';
    const part = (geo, k, z, rx = 0, rz = 0, px = 0, py = 0) => {
      const m = new THREE.Mesh(geo, M[k]); m.position.set(px, py, z); m.rotation.set(rx, 0, rz); w.add(m);
    };
    part(tireGeo, 'tire', 0, Math.PI / 2);
    part(barrelGeo, 'grille', 0, Math.PI / 2);
    part(lipGeo, 'rim', .092);
    for (let n = 0; n < 5; n++) { const a = n * Math.PI * 2 / 5 + Math.PI / 2; part(spokeGeo, 'rim', .094, 0, a, Math.cos(a) * .105, Math.sin(a) * .105); }
    part(hubGeo, 'rim', .1, Math.PI / 2);
    w.position.set(x, .326, s * .755);
    if (s < 0) w.rotation.y = Math.PI;
    car.add(w);
  }

  // bake buckets into meshes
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
