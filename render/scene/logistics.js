import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Kit, rng, ss, seg, lerp, setInstance, clamp01, softBox } from './utils.js';
import { TUNE } from './tune.js';
import { ROLL } from './scans.js';
import { bakeContact, contactBlob, pallet, cartonLoad, realLoad, forklift, flag } from './props.js';
import { PALLET } from './factory.js';

export const BOX = { L: 12.19, W: 2.44, H: 2.9 }; // 40 ft high cube, true size
/** Where the container stands in the yard while it is loaded. Its doors face -x. */
export const SKID = new THREE.Vector3(23, 0.02, 0);
const LANE_Z = -4.2;
const DECK_Y = 1.18;
export const CRANE_X = 276.4;

/* ------------------------------------------------------------------ Container */
function corrugated(len, h, pitch = 0.28, depth = 0.045) {
  const n = Math.round(len / pitch);
  const prof = [];
  for (let i = 0; i < n; i++) {
    const x = -len / 2 + (i / n) * len;
    const p = len / n;
    prof.push([x, 0], [x + p * 0.3, 0], [x + p * 0.5, -depth], [x + p * 0.8, -depth]);
  }
  prof.push([len / 2, 0]);
  const v = [];
  const uv = [];
  for (let i = 0; i < prof.length - 1; i++) {
    const [x0, z0] = prof[i];
    const [x1, z1] = prof[i + 1];
    v.push(x0, 0, z0, x1, 0, z1, x1, h, z1, x0, 0, z0, x1, h, z1, x0, h, z0);
    const a = i / prof.length;
    const b = (i + 1) / prof.length;
    uv.push(a, 0, b, 0, b, 1, a, 0, b, 1, a, 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

export function createContainer(M) {
  const { L, W, H } = BOX;
  const root = new THREE.Group();
  const k = new Kit();
  const side = corrugated(L - 0.3, H - 0.3);
  k.add(side, M.container, [0, 0.15, -W / 2 + 0.02], [0, Math.PI, 0]);
  k.add(corrugated(W - 0.3, H - 0.3), M.container, [L / 2 - 0.04, 0.15, 0], [0, Math.PI / 2, 0]);
  k.add(corrugated(L - 0.3, W - 0.2, 0.5, 0.03), M.container, [0, H - 0.05, W / 2 - 0.1], [-Math.PI / 2, 0, 0]);
  k.box(M.wood, L - 0.1, 0.05, W - 0.1, [0, 0.14, 0]);
  for (const y of [0.075, H - 0.06]) for (const s of [-1, 1]) k.box(M.containerDark, L, 0.14, 0.12, [0, y, s * (W / 2 - 0.06)]);
  for (const x of [-1, 1]) {
    for (const s of [-1, 1]) {
      k.box(M.containerDark, 0.14, H, 0.14, [x * (L / 2 - 0.07), H / 2, s * (W / 2 - 0.07)]);
      for (const y of [0.07, H - 0.07]) {
        // Corner casting with its oval lock holes
        k.box(M.containerDark, 0.2, 0.15, 0.19, [x * (L / 2 - 0.09), y, s * (W / 2 - 0.08)]);
        k.add(new THREE.CylinderGeometry(0.036, 0.036, 0.004, 14).scale(1.5, 1, 1).rotateX(Math.PI / 2), M.rubber, [x * (L / 2 - 0.09), y, s * (W / 2 + 0.0165)]);
        k.add(new THREE.CylinderGeometry(0.036, 0.036, 0.004, 14).scale(1, 1, 1.5).rotateZ(Math.PI / 2), M.rubber, [x * (L / 2 + 0.0115), y, s * (W / 2 - 0.08)]);
      }
    }
    for (const y of [0.075, H - 0.06]) k.box(M.containerDark, 0.12, 0.14, W, [x * (L / 2 - 0.06), y, 0]);
  }
  // Fork pockets and floor cross-members
  for (const x of [-1, 1]) for (const s of [-1, 1]) k.box(M.rubber, 0.36, 0.09, 0.02, [x * 1.02, 0.072, s * (W / 2 + 0.001)]);
  for (let x = -L / 2 + 0.5; x < L / 2 - 0.3; x += 0.6) k.box(M.containerDark, 0.06, 0.08, W - 0.26, [x, 0.07, 0]);
  root.add(k.build());
  const livery = new THREE.PlaneGeometry(7, 1.5);
  const back = new THREE.Mesh(livery, M.livery);
  back.position.set(0, 1.5, -W / 2 - 0.005);
  back.rotation.y = Math.PI;
  root.add(back);

  const wall = new THREE.Mesh(side, M.container);
  wall.position.set(0, 0.15, W / 2 - 0.02);
  wall.castShadow = wall.receiveShadow = true;
  const logo = new THREE.Mesh(livery, M.livery);
  logo.position.set(0, 1.5, W / 2 + 0.005);
  root.add(wall, logo);
  // Number, type code: top right of both sides
  const sheet = (w, h, u0, v0, u1, v1) => {
    const g = new THREE.PlaneGeometry(w, h);
    g.attributes.uv.array.set([u0, v1, u1, v1, u0, v0, u1, v0]);
    return g;
  };
  const num = new THREE.Mesh(sheet(1.45, 0.36, 0, 0.75, 1, 1), M.marks);
  num.position.set(L / 2 - 1.15, H - 0.42, W / 2 + 0.005);
  const num2 = new THREE.Mesh(num.geometry, M.marks);
  num2.position.set(-L / 2 + 1.15, H - 0.42, -W / 2 - 0.005);
  num2.rotation.y = Math.PI;
  root.add(num, num2);

  // Two hinged doors with lock rods
  const doors = [-1, 1].map((s) => {
    const d = new Kit();
    const w = W / 2 - 0.02;
    d.box(M.container, 0.05, H - 0.3, w, [0, H / 2, (-s * w) / 2]);
    for (let i = 0; i < 6; i++) d.box(M.containerDark, 0.03, 0.05, w - 0.12, [-0.035, 0.4 + i * 0.42, (-s * w) / 2]);
    // Locking bars with cams, keepers, guides and handles
    for (const q of [0.3, 0.74]) {
      const z = -s * w * q;
      d.bar(M.steel, [-0.085, 0.1, z], [-0.085, H - 0.12, z], 0.02);
      for (const y of [0.19, H - 0.2]) {
        d.box(M.steel, 0.05, 0.07, 0.11, [-0.07, y, z]);
        d.box(M.dark, 0.045, 0.045, 0.16, [-0.05, y - 0.02, z]);
      }
      for (const y of [0.62, 1.5, 2.05]) d.box(M.dark, 0.05, 0.05, 0.09, [-0.06, y, z]);
      d.bar(M.steel, [-0.115, 1.05, z], [-0.115, 1.02, z + s * 0.34], 0.013);
      d.box(M.dark, 0.05, 0.1, 0.07, [-0.07, 1.02, z + s * 0.3]);
    }
    for (const y of [0.4, 1.0, 1.65, 2.25]) {
      d.cyl(M.dark, 0.026, 0.13, [-0.03, y, -s * 0.01], undefined, 10);
      d.box(M.containerDark, 0.018, 0.09, 0.2, [-0.034, y, -s * 0.11]);
    }
    // Rubber gasket between the leaves
    d.box(M.rubber, 0.03, H - 0.32, 0.03, [-0.03, H / 2, -s * (w - 0.012)]);
    const g = d.build();
    g.position.set(-L / 2 - 0.01, 0, s * (W / 2 - 0.02));
    if (s < 0) {
      const lab = new THREE.Mesh(sheet(0.7, 0.93, 0, 0, 1, 0.69), M.marks);
      lab.position.set(-0.032, 1.95, w * 0.5);
      lab.rotation.y = -Math.PI / 2;
      lab.scale.setScalar(0.72);
      g.add(lab);
    }
    root.add(g);
    return { g, s };
  });

  return {
    root,
    setOpen(k) {
      doors.forEach(({ g, s }) => (g.rotation.y = s * k * 2.35));
    },
  };
}

/* ------------------------------------------------------------------ Spreader */
export function createSpreader(M, colour) {
  const { L, W } = BOX;
  const k = new Kit();
  for (const s of [-1, 1]) {
    k.box(colour, L - 0.3, 0.26, 0.2, [0, 0.36, s * 0.42]);
    k.box(M.dark, 0.26, 0.28, W, [s * (L / 2 - 0.12), 0.32, 0]);
    for (const z of [-1, 1]) {
      k.box(M.dark, 0.24, 0.3, 0.22, [s * (L / 2 - 0.12), 0.15, z * (W / 2 - 0.1)]);
      k.box(M.lampAmber, 0.07, 0.07, 0.03, [s * (L / 2 - 0.12), 0.4, z * (W / 2 + 0.01)]);
    }
  }
  k.box(colour, 1.7, 0.46, 1.5, [0, 0.52, 0]);
  k.cyl(M.steel, 0.34, 0.2, [0, 0.82, 0], undefined, 26);
  return k.build();
}

/* ------------------------------------------------------------------ Wheels */
/* Lathed tyre with rounded shoulders, tread blocks, dished rim, hub and nuts */
function wheelGeo(M, r, w) {
  const k = new Kit();
  const h = w / 2;
  const prof = [[0.6, -0.86], [0.68, -0.98], [0.86, -1], [0.945, -0.86], [0.965, -0.6], [0.965, 0.6], [0.945, 0.86], [0.86, 1], [0.68, 0.98], [0.6, 0.86]];
  k.add(new THREE.LatheGeometry(prof.map(([a, b]) => new THREE.Vector2(a * r, b * h)), 36).rotateX(Math.PI / 2), M.rubber);
  const lug = new THREE.BoxGeometry(r * 0.062, r * 0.13, w * 0.27);
  const N = 34;
  for (let i = 0; i < N; i++)
    for (const [z, o, tilt] of [[-0.31, 0, 0.28], [0, 0.5, 0], [0.31, 0, -0.28]]) {
      const a = ((i + o) / N) * Math.PI * 2;
      k.add(lug, M.rubber, [Math.cos(a) * r * 0.969, Math.sin(a) * r * 0.969, z * w], [0, 0, a]);
    }
  for (const s of [-1, 1]) {
    const rim = [[0.62, 0.9], [0.585, 0.94], [0.56, 0.8], [0.5, 0.52], [0.27, 0.42], [0.25, 0.72], [0.17, 0.86], [0.001, 0.88]];
    const g = new THREE.LatheGeometry(rim.map(([a, b]) => new THREE.Vector2(a * r, b * h)), 28).rotateX((s * Math.PI) / 2);
    k.add(g, M.steel2);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      k.cyl(M.steel, r * 0.03, 0.035, [Math.cos(a) * r * 0.36, Math.sin(a) * r * 0.36, s * h * 0.5], [Math.PI / 2, 0, 0], 6);
    }
    for (let i = 0; i < 6; i++) {
      const a = ((i + 0.5) / 6) * Math.PI * 2;
      k.cyl(M.rubber, r * 0.05, 0.012, [Math.cos(a) * r * 0.455, Math.sin(a) * r * 0.455, s * h * 0.515], [Math.PI / 2, 0, 0], 10);
    }
  }
  return k;
}

/* ------------------------------------------------------------------ Truck */
function createTruck(M) {
  const trailer = new THREE.Group();
  const cab = new THREE.Group();
  const wheels = [];
  const made = {};
  const addWheel = (parent, x, z, r = 0.5, w = 0.32) => {
    const g = (made[`${r},${w}`] ??= wheelGeo(M, r, w).build()).clone(); // clones share geometry
    g.position.set(x, r, z);
    parent.add(g);
    wheels.push({ g, r });
  };

  const k = new Kit();
  for (const s of [-1, 1]) k.box(M.trailer, 12.2, 0.26, 0.16, [0, 0.98, s * 0.5]);
  for (let x = -5.9; x <= 6; x += 1.96) k.box(M.trailer, 0.16, 0.14, 2.4, [x, DECK_Y - 0.09, 0]);
  for (const s of [-1, 1]) {
    k.box(M.trailer, 12.2, 0.12, 0.07, [0, DECK_Y - 0.08, s * 1.18]);
    k.box(M.trailer, 3.6, 0.5, 0.04, [0.9, 0.78, s * 1.16]);
    k.box(M.dark, 0.14, 0.75, 0.14, [3.1, 0.55, s * 0.72]);
    k.box(M.trailer, 3.9, 0.05, 0.42, [-3.7, 1.04, s * 0.98]);
    k.box(M.lampRed, 0.05, 0.14, 0.42, [-6.13, 0.9, s * 0.85]);
    k.box(M.lampAmber, 0.05, 0.14, 0.14, [-6.13, 0.9, s * 0.52]);
    for (let i = 0; i < 4; i++) k.box(M.lampAmber, 0.1, 0.05, 0.03, [-2 + i * 1.8, 1.0, s * 1.22]);
  }
  k.box(M.dark, 0.1, 0.16, 2.3, [-6.1, 0.55, 0]);
  for (const s of [-1, 1]) {
    for (const y of [0.52, 0.78]) k.box(M.steel, 3.2, 0.1, 0.035, [-0.35, y, s * 1.2]); // side guard
    for (const x of [-1.7, -0.35, 1]) k.box(M.dark, 0.06, 0.5, 0.05, [x, 0.75, s * 1.16]);
    for (const x of [-4.9, -3.65, -2.4]) k.add(new THREE.TorusGeometry(0.58, 0.012, 6, 22, Math.PI).scale(1, 1, 16), M.rubber, [x, 0.5, s * 0.98]); // mudguards
    k.box(M.dark, 0.03, 0.42, 0.46, [-5.75, 0.55, s * 0.98]);
    for (const x of [-5.9, 5.9]) k.box(M.steel, 0.16, 0.08, 0.16, [x, DECK_Y - 0.02, s * 1.08]); // twist locks
    k.tube(M.dark, [[-4.9, 0.75, s * 0.3], [-2, 0.8, s * 0.34], [2, 0.82, s * 0.32], [4.2, 0.9, s * 0.2]], 0.016);
  }
  k.cyl(M.steel, 0.16, 0.9, [-1.6, 0.72, 0], [0, 0, Math.PI / 2], 22);
  trailer.add(k.build());
  for (const x of [-4.9, -3.65, -2.4]) for (const s of [-1, 1]) addWheel(trailer, x, s * 0.98);

  // Cab-over tractor. Local x = distance ahead of the container centre
  const c = new Kit();
  for (const s of [-1, 1]) c.box(M.dark, 5.2, 0.24, 0.14, [6.1, 0.86, s * 0.42]);
  c.cyl(M.steel, 0.5, 0.1, [4.5, 1.05, 0], undefined, 28);
  const slab = (pts, depth, bevel, z = 0) => {
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))), { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 5, curveSegments: 12 });
    g.translate(0, 0, z - depth / 2);
    return g;
  };
  const arch = Array.from({ length: 15 }, (_, i) => {
    const a = (i / 14) * Math.PI;
    return [7.75 + Math.cos(a) * 0.68, 0.62 + Math.sin(a) * 0.62];
  });
  // Cab shell: one swept side profile, softly rounded
  c.add(slab([[6.62, 1.12], [6.62, 3.5], [6.78, 3.78], [7.5, 3.84], [8.12, 3.62], [8.36, 3.36], [8.62, 2.2], [8.68, 1.7], [8.7, 0.95], [8.5, 0.62], ...arch, [6.95, 0.8]], 2.26, 0.09), M.cab);
  c.add(slab([[8.4, 0.95], [8.74, 0.98], [8.8, 0.7], [8.72, 0.4], [8.44, 0.36]], 2.36, 0.05), M.dark); // bumper
  // Windscreen, wipers, sun visor
  c.add(new RoundedBoxGeometry(0.05, 1.1, 2.12, 4, 0.024), M.glass, [8.6, 2.78, 0], [0, 0, 0.22]);
  c.add(new RoundedBoxGeometry(0.03, 0.07, 2.2, 2, 0.012), M.dark, [8.73, 2.2, 0], [0, 0, 0.1]);
  for (const s of [-0.55, 0.35]) c.bar(M.dark, [8.76, 2.24, s], [8.64, 2.72, s + 0.5], 0.012);
  c.add(slab([[8.28, 3.42], [8.66, 3.24], [8.68, 3.3], [8.3, 3.56]], 2.2, 0.015), M.dark);
  // Grille: recessed dark panel with chrome slats and badge
  c.add(new RoundedBoxGeometry(0.08, 0.92, 1.66, 3, 0.035), M.rubber, [8.74, 1.55, 0]);
  for (let i = 0; i < 6; i++) c.add(new RoundedBoxGeometry(0.05, 0.05, 1.56, 2, 0.02), M.paintDark, [8.79, 1.18 + i * 0.145, 0]);
  c.box(M.steel, 0.03, 0.05, 1.7, [8.8, 2.04, 0]);
  c.box(M.white, 0.02, 0.13, 0.52, [8.83, 0.62, 0]);
  for (const s of [-1, 1]) {
    // Door seams, handle, side glass, steps, fairing
    const zz = s * 1.222;
    for (const [a, b] of [[[7.05, 1.35], [7.05, 3.32]], [[7.05, 3.32], [8.22, 3.32]], [[8.42, 1.4], [8.44, 2.2]], [[7.05, 1.35], [8.42, 1.4]]]) c.beam(M.rubber, [...a, zz], [...b, zz], 0.014);
    c.add(slab([[7.16, 2.24], [7.16, 3.2], [8.12, 3.2], [8.36, 2.34], [8.2, 2.24]], 0.016, 0.006, s * 1.226), M.glass);
    c.add(new RoundedBoxGeometry(0.2, 0.045, 0.04, 2, 0.015), M.dark, [7.25, 1.98, s * 1.24]);
    for (const y of [0.62, 0.95]) c.box(M.dark, 0.5, 0.05, 0.1, [8.42 - 0.12, y, s * 1.18]);
    c.add(new RoundedBoxGeometry(1.2, 2.5, 0.05, 2, 0.02), M.cab, [6.05, 2.35, s * 1.12], [0, s * 0.04, 0]);
    c.bar(M.dark, [8.4, 3.3, s * 1.2], [8.58, 3.14, s * 1.5], 0.025);
    c.bar(M.dark, [8.44, 2.3, s * 1.2], [8.58, 2.34, s * 1.5], 0.02);
  }
  // Mud flaps, air tanks, catwalk
  for (const s of [-1, 1]) c.box(M.rubber, 0.03, 0.5, 0.5, [3.95, 0.5, s * 0.95]);
  c.box(M.steel, 1.1, 0.03, 0.9, [5.6, 1.02, 0]);
  c.tube(M.red, [[6.5, 2.4, 0.2], [6.1, 1.7, 0.3], [5.7, 2.0, 0.25], [5.5, 1.5, 0.2]], 0.018);
  c.tube(M.rubber, [[6.5, 2.4, -0.2], [6.1, 1.6, -0.3], [5.7, 1.9, -0.25], [5.5, 1.5, -0.2]], 0.018);
  for (const s of [-1, 1]) {
    c.add(new RoundedBoxGeometry(0.12, 0.2, 0.46, 3, 0.05), M.lampWhite, [8.84, 0.82, s * 0.9]);
    c.box(M.lampAmber, 0.06, 0.06, 0.2, [8.52, 3.78, s * 0.8]);
    c.add(new RoundedBoxGeometry(0.12, 0.62, 0.28, 3, 0.05), M.dark, [8.55, 2.55, s * 1.46]);
    c.box(M.dark, 0.05, 0.05, 0.3, [8.5, 2.85, s * 1.3]);
    c.cyl(M.steel, 0.3, 1.1, [5.85, 0.72, s * 0.92], [0, 0, Math.PI / 2], 24);
    c.box(M.paintDark, 1.25, 0.06, 0.4, [4.55, 1.06, s * 0.98]);
    c.cyl(M.steel, 0.07, 2.4, [6.42, 2.3, s * 1.05], undefined, 14);
    c.box(M.steel, 0.5, 0.05, 0.12, [7.5, 0.78, s * 1.22]);
  }
  for (const s of [-1, 1]) {
    addWheel(cab, 7.75, s * 1.0, 0.52, 0.32);
    addWheel(cab, 4.55, s * 0.94, 0.52, 0.46);
  }

  // Paint stripe, badge, door name, wing covers
  for (const s of [-1, 1]) {
    c.box(M.stripe, 1.32, 0.09, 0.006, [7.72, 1.62, s * 1.2215]);
    c.box(M.stripe, 1.32, 0.3, 0.004, [7.72, 1.85, s * 1.221]);
    c.add(new THREE.PlaneGeometry(1.2, 0.257), M.livery, [7.72, 1.85, s * 1.2255], [0, s > 0 ? 0 : Math.PI, 0]);
    c.add(new RoundedBoxGeometry(0.14, 0.26, 0.5, 3, 0.05), M.dark, [8.8, 0.82, s * 0.9]); // lamp housing
    c.box(M.lampAmber, 0.05, 0.06, 0.16, [8.83, 1.0, s * 0.98]);
    for (const [x0, w] of [[4.55, 0.56]]) {
      const pts = Array.from({ length: 13 }, (_, i) => {
        const a = (i / 12) * Math.PI;
        return [x0 + Math.cos(a) * 0.62, 0.56 + Math.sin(a) * 0.62, s * 0.94];
      });
      for (let i = 0; i < 12; i++) c.beam(M.rubber, pts[i], pts[i + 1], w, 0.02);
    }
  }
  // Roof deflector, door skin, exhaust stack, marker lamps, tow eyes, fog lamps, wing mirrors' second glass
  c.add(slab([[6.72, 3.8], [7.86, 3.86], [7.5, 4.12], [6.72, 4.34]], 1.9, 0.05), M.cab);
  for (const s of [-1, 1]) {
    c.add(slab([[6.72, 3.7], [7.3, 3.8], [6.95, 4.05], [6.72, 4.2]], 0.05, 0.02, s * 1.06), M.cab);
    c.add(new RoundedBoxGeometry(1.3, 0.42, 0.05, 3, 0.02), M.cab, [5.95, 0.72, s * 1.2]);
    c.add(new RoundedBoxGeometry(0.14, 0.12, 0.26, 3, 0.03), M.lampWhite, [8.79, 0.5, s * 0.86]);
    c.cyl(M.steel, 0.03, 0.05, [8.84, 0.46, s * 0.4], [0, 0, Math.PI / 2], 16);
    c.add(new RoundedBoxGeometry(0.03, 0.5, 0.22, 2, 0.01), M.glass, [8.485, 2.6, s * 1.46]);
    c.add(new RoundedBoxGeometry(0.03, 0.18, 0.22, 2, 0.01), M.glass, [8.485, 2.28, s * 1.46]);
    c.box(M.rubber, 0.5, 0.02, 0.012, [7.9, 1.32, s * 1.222]);
    c.bar(M.steel, [7.02, 1.5, s * 1.27], [7.02, 2.9, s * 1.27], 0.016); // grab rail
    c.add(new THREE.TorusGeometry(0.66, 0.03, 8, 28, Math.PI).scale(1, 1, 3), M.rubber, [7.75, 0.6, s * 1.17]);
  }
  for (let i = 0; i < 5; i++) c.box(M.lampAmber, 0.05, 0.05, 0.11, [7.92, 3.9, -0.8 + i * 0.4]);
  cab.add(c.build());

  const under = contactBlob(11.6, 2.9, 0.72, 0.7);
  under.position.y = 0.066;
  trailer.add(under);
  const under2 = contactBlob(5.8, 2.9, 0.72, 0.7);
  under2.position.set(6.3, 0.064, 0);
  cab.add(under2);

  // Soft headlight pools
  const beamMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uK: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader:
      'varying vec2 vUv; uniform float uK; void main(){ float x=vUv.x; float w=mix(.12,.48,x); float d=abs(vUv.y-.5); float a=smoothstep(w,0.,d)*pow(max(0.,1.-x),1.6)*smoothstep(0.,.06,x); gl_FragColor=vec4(vec3(1.,.86,.62)*a*.2*uK,1.); }',
  });
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(15, 7), beamMat);
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(16.3, 0.07, 0);
  pool.layers.set(1);
  cab.add(pool);

  return { trailer, cab, wheels, under: [under, under2, pool], beam: beamMat.uniforms.uK };
}

/* ------------------------------------------------------------------ Road */
// Straight from the yard to the quay. The scenery that rolls past is built round the truck (see `route`)
const curve = new THREE.CatmullRomCurve3(
  [[-30, LANE_Z], [40, LANE_Z], [100, LANE_Z * 0.8], [180, LANE_Z * 0.2], [240, 0], [330, 0]].map(([x, z]) => new THREE.Vector3(x, 0, z)),
  false,
  'centripetal'
);
curve.arcLengthDivisions = 1200;
const ROAD_LEN = curve.getLength();
const sAtX = (x) => {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 30; i++) {
    const m = (lo + hi) / 2;
    if (curve.getPointAt(m).x < x) lo = m;
    else hi = m;
  }
  return lo * ROAD_LEN;
};
const S0 = sAtX(SKID.x);
const S1 = sAtX(CRANE_X);
const at = (s, out = new THREE.Vector3()) => curve.getPointAt(clamp01(s / ROAD_LEN), out);

/** Containers of the other lines: real folded sheet, rails, corner castings, doors with lock rods. One colour each. */
let stackGeo = null;
export function boxesMesh(M, count) {
  const { L, W, H } = BOX;
  if (!stackGeo) {
    const k = new Kit();
    const c = -H / 2; // instances are placed by their middle
    const P = M.boxPaint;
    const side = corrugated(L - 0.3, H - 0.3);
    k.add(side, P, [0, c + 0.15, W / 2 - 0.02]);
    k.add(side, P, [0, c + 0.15, -W / 2 + 0.02], [0, Math.PI, 0]);
    k.add(corrugated(W - 0.3, H - 0.3), P, [L / 2 - 0.04, c + 0.15, 0], [0, Math.PI / 2, 0]);
    k.add(corrugated(L - 0.3, W - 0.2, 0.5, 0.03), P, [0, c + H - 0.05, W / 2 - 0.1], [-Math.PI / 2, 0, 0]);
    for (const y of [0.075, H - 0.06]) {
      for (const s of [-1, 1]) k.box(P, L, 0.14, 0.12, [0, c + y, s * (W / 2 - 0.06)]);
      for (const x of [-1, 1]) k.box(P, 0.12, 0.14, W, [x * (L / 2 - 0.06), c + y, 0]);
    }
    for (const x of [-1, 1]) for (const s of [-1, 1]) {
      k.box(P, 0.16, H, 0.16, [x * (L / 2 - 0.08), 0, s * (W / 2 - 0.08)]);
      for (const y of [0.07, H - 0.07]) k.box(P, 0.2, 0.15, 0.19, [x * (L / 2 - 0.09), c + y, s * (W / 2 - 0.08)]);
    }
    const w = W / 2 - 0.1;
    for (const s of [-1, 1]) {
      k.box(P, 0.05, H - 0.3, w - 0.02, [-L / 2 + 0.05, 0, (s * w) / 2]);
      for (let i = 0; i < 5; i++) k.box(P, 0.03, 0.05, w - 0.14, [-L / 2 + 0.015, c + 0.5 + i * 0.48, (s * w) / 2]);
      for (const q of [0.28, 0.72]) {
        k.bar(P, [-L / 2 - 0.02, c + 0.1, s * w * q], [-L / 2 - 0.02, c + H - 0.1, s * w * q], 0.02, 8);
        k.bar(P, [-L / 2 - 0.045, c + 1.1, s * w * q], [-L / 2 - 0.045, c + 1.07, s * (w * q - 0.26)], 0.012, 6);
        for (const y of [0.2, 1.4, H - 0.2]) k.box(P, 0.05, 0.06, 0.12, [-L / 2 - 0.005, c + y, s * w * q]);
      }
    }
    stackGeo = k.build().children[0].geometry;
  }
  const m = new THREE.InstancedMesh(stackGeo, M.boxPaint, count);
  m.castShadow = m.receiveShadow = true;
  // Number and type code, top right of both sides
  const plate = new THREE.PlaneGeometry(1.45, 0.36);
  plate.attributes.uv.array.set([0, 1, 1, 1, 0, 0.75, 1, 0.75]);
  for (const s of [-1, 1]) {
    const g = plate.clone().rotateY(s > 0 ? 0 : Math.PI).translate(s * (L / 2 - 1.15), H / 2 - 0.42, s * (W / 2 + 0.004));
    const t = new THREE.InstancedMesh(g, M.marks, count);
    t.instanceMatrix = m.instanceMatrix;
    t.frustumCulled = false;
    Object.defineProperty(t, 'count', { get: () => m.count, set: () => {} });
    m.add(t);
  }
  m.frustumCulled = false;
  return m;
}
export const CARGO = TUNE.cargo;

/** Ease-in, cruise, ease-out. Keeps road speed steady like real driving. */
function cruise(k, a = 0.18) {
  const v = 1 / (1 - a);
  if (k < a) return (v * k * k) / (2 * a);
  if (k > 1 - a) return 1 - (v * (1 - k) * (1 - k)) / (2 * a);
  return v * (k - a / 2);
}

/* Pictures of one scanned tree, always turned to the camera, with a soft shadow on the ground. */
export const TREES = { uCut: { value: 0.05 } }; // alpha below which a leaf is not drawn
function forest(spots, map) {
  const g = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  g.index = quad.index;
  g.setAttribute('position', quad.attributes.position);
  g.setAttribute('uv', quad.attributes.uv);
  g.setAttribute('aPos', new THREE.InstancedBufferAttribute(new Float32Array(spots.flatMap(([x, z, s, k]) => [x, z, s, k])), 4));
  g.setAttribute('aLook', new THREE.InstancedBufferAttribute(new Float32Array(spots.flatMap((q) => [q[4], q[5]])), 2));
  g.instanceCount = spots.length;
  const mat = new THREE.ShaderMaterial({
    fog: true,
    alphaToCoverage: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uMap: { value: null } }]),
    vertexShader: `attribute vec4 aPos; attribute vec2 aLook; varying vec2 vUv; varying float vL;
      #include <fog_pars_vertex>
      void main(){
        vL = aLook.x;
        vUv = vec2((aLook.y > 0. ? uv.x : 1. - uv.x) * .5 + aPos.w * .5, uv.y);
        vec3 base = (modelMatrix * vec4(aPos.x, 0., aPos.y, 1.)).xyz;
        vec3 d = normalize(cameraPosition - base);
        vec3 rt = normalize(vec3(d.z, 0., -d.x));
        vec3 up = normalize(mix(vec3(0.,1.,0.), cross(d, rt), .55));
        vec3 w = base + (rt * position.x + up * (position.y - .17)) * aPos.z;
        vec4 mvPosition = viewMatrix * vec4(w, 1.);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform sampler2D uMap; uniform float uCut; varying vec2 vUv; varying float vL;
      #include <fog_pars_fragment>
      void main(){
        vec4 c = texture2D(uMap, vUv);
        float a = clamp((c.a - .42) / max(fwidth(c.a), .0001) + .5, 0., 1.);
        if (a < uCut) discard;
        gl_FragColor = vec4(c.rgb * ${TUNE.trees.toFixed(2)} * vL * mix(.62, 1.1, smoothstep(.2, .8, vUv.y)), a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  mat.uniforms.uMap.value = map;
  mat.uniforms.uCut = TREES.uCut;
  const group = new THREE.Group();
  const m = new THREE.Mesh(g, mat);
  m.frustumCulled = false;
  const shade = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }',
      fragmentShader: 'varying vec2 vUv; void main(){ float d=length(vUv-.5)*2.; gl_FragColor=vec4(.02,.025,.02,.5*smoothstep(1.,.25,d)); }',
    }),
    spots.length
  );
  shade.renderOrder = 1;
  shade.layers.set(1);
  spots.forEach(([x, z, s], i) => setInstance(shade, i, x + s * 0.12, 0.09, z - s * 0.14, 0, s * 0.85, 1, s * 0.7));
  group.add(shade, m);
  return group;
}

export function createLogistics(M, { low, trees }) {
  // One group per set, so a stage can be switched on and off as a whole (see `sets` in world.js)
  const yard = new THREE.Group(); // 4 loading
  const lifting = new THREE.Group(); // 5 lifting
  const route = new THREE.Group(); // 6 road
  const slab = new THREE.Group(); // concrete under both yards
  const vehicle = new THREE.Group();
  slab.add(new THREE.Mesh(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), M.ground));
  slab.children[0].receiveShadow = true;

  const container = createContainer(M);

  /* ---------- Loading yard ---------- */
  const y = new Kit();
  const LOADS = [[24.6, 0, 5.2, 3, 0.05], [27, 0, 5.4, 2, -0.04], [32.2, 0, 5.6, 3, 0.1]];
  for (const [px, py, pz] of LOADS) pallet(y, M, px, py, pz);
  yard.add(y.build(), cartonLoad(M, LOADS));
  for (const [i, c] of ['#1c5fa8', '#e9ecee', '#2c7f50'].entries()) {
    const f = flag(M, c, 11.5, 2.8);
    f.position.set(31.5 + i * 3.4, 0, -7.6);
    yard.add(f);
  }
  const stackUp = (home, prints, seed, rows, tall) => {
    const mesh = boxesMesh(M, rows.length * 4);
    const r = rng(seed);
    const col = new THREE.Color();
    let i = 0;
    for (const [x, z] of rows) {
      const n = tall + ((r() * 1.9) | 0);
      for (let h = 0; h < n && i < rows.length * 4; h++) {
        setInstance(mesh, i, x + r() * 0.12, BOX.H / 2 + h * BOX.H, z);
        mesh.setColorAt(i++, col.set(CARGO[(r() * CARGO.length) | 0]));
      }
      prints.push([x - BOX.L / 2, z - BOX.W / 2, x + BOX.L / 2, z + BOX.W / 2, 0, 3]);
    }
    mesh.count = i;
    home.add(mesh);
  };
  // A container street either side of the one being filled, running away from the camera
  stackUp(yard, y.prints, 17, [[13, -11], [25.5, -11], [38, -11], [50.5, -11], [63, -11], [13, -14], [25.5, -14], [38, -14], [50.5, -14], [40, 12], [52.5, 12], [65, 12], [40, 15], [52.5, 15], [78, -4], [78, 0], [78, 4]], 2);

  /* Loading through the rear doors: a forklift brings pallets of labelled blocks, deepest first.
     Half are already in; the rest go in while you watch. */
  const FLOOR = SKID.y + 0.165;
  const N = 6;
  const TRIPS = 2;
  const slotX = (i) => SKID.x + BOX.L / 2 - 1.0 - i * 1.62;
  const unit = realLoad(M);
  const loads = Array.from({ length: N }, () => { // (the first one in is the pallet just stacked in the packing hall)
    const g = unit.clone();
    yard.add(g);
    return g;
  });
  const FK = 0.86; // low-mast container truck
  const REACH = 1.68; // fork carriage to the middle of the pallet
  const lift = forklift(M).build();
  lift.scale.setScalar(FK);
  const truckBlob = contactBlob(3.1, 1.3, 0.7, 0.35);
  yard.add(lift, truckBlob);
  // Dock plate up to the container floor
  const plate = new Kit()
    .beam(M.steel2, [SKID.x - BOX.L / 2 - 1.5, 0.02, 0], [SKID.x - BOX.L / 2 + 0.02, FLOOR - 0.01, 0], 2.1, 0.03)
    .beam(M.hazard, [SKID.x - BOX.L / 2 - 1.5, 0.045, 1.02], [SKID.x - BOX.L / 2, FLOOR + 0.012, 1.02], 0.07, 0.02)
    .beam(M.hazard, [SKID.x - BOX.L / 2 - 1.5, 0.045, -1.02], [SKID.x - BOX.L / 2, FLOOR + 0.012, -1.02], 0.07, 0.02)
    .build();
  yard.add(plate);
  const RAMP0 = SKID.x - BOX.L / 2 - 1.5;
  const ground = (x) => lerp(0.012, FLOOR, seg(RAMP0, RAMP0 + 1.5, x));
  // From the loading bay (out of the picture) round to the doors, then straight in.
  // The first trip starts at the pallet that was stacked in the packing hall
  const bay = new THREE.CatmullRomCurve3([[7.6, -6.4], [9.4, -3.9], [10.6, -1.2], [11.8, -0.06], [13, 0], [20, 0], [28, 0]].map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
  bay.arcLengthDivisions = 400;
  const uAt = (x) => {
    let lo = 0.1;
    let hi = 1;
    for (let i = 0; i < 24; i++) {
      const m = (lo + hi) / 2;
      if (bay.getPointAt(m).x < x) lo = m;
      else hi = m;
    }
    return lo;
  };
  const ends = loads.map((_, i) => uAt(slotX(i) - REACH));
  const u0 = uAt(PALLET.x - REACH);
  const LOAD0 = 3.06;
  const TRIP = 0.3;
  const bp = new THREE.Vector3();
  const bt = new THREE.Vector3();
  function loading(t) {
    const j = Math.min(TRIPS - 1, Math.max(0, Math.floor((t - LOAD0) / TRIP)));
    const k = seg(LOAD0 + j * TRIP, LOAD0 + (j + 1) * TRIP, t);
    const n = N - TRIPS + j; // pallet on this trip
    const go = k < 0.56 ? ss(0, 0.52, k) : 1 - ss(0.6, 1, k);
    const u = clamp01(lerp(j === 0 && k < 0.56 ? u0 : 0, ends[n], go));
    bay.getPointAt(u, bp);
    bay.getTangentAt(u, bt);
    const yaw = -Math.atan2(bt.z, bt.x);
    const y0 = ground(bp.x - 0.8);
    const y1 = ground(bp.x + 0.45);
    const y = (y0 + y1) / 2;
    lift.position.set(bp.x, y, bp.z);
    lift.rotation.set(0, yaw, Math.atan2(y1 - y0, 1.25));
    lift.visible = t < LOAD0 + TRIPS * TRIP;
    truckBlob.visible = lift.visible;
    truckBlob.position.set(bp.x, y + 0.02, bp.z);
    truckBlob.rotation.y = yaw;
    loads.forEach((g, i) => {
      const placed = i < n || (i === n && k >= 0.56);
      g.visible = t < 3.97 && (placed || i === n);
      if (placed) {
        g.position.set(slotX(i), FLOOR, 0);
        g.rotation.y = 0;
      } else if (i === n) {
        const drop = ss(0.5, 0.56, k);
        g.position.set(bp.x + Math.cos(yaw) * REACH, Math.max(y1, ground(bp.x + REACH)) + 0.07 * (1 - drop) * (j ? 1 : ss(0, 0.08, k)), bp.z - Math.sin(yaw) * REACH);
        g.rotation.y = yaw;
      }
    });
    plate.position.x = -1.5 * ss(LOAD0 + TRIPS * TRIP, 3.76, t);
  }
  yard.add(bakeContact(y.prints, [-4, -20, 92, 22], { res: low ? 512 : 1024, blurs: [0.2, 0.9], y: 0.03 }));
  const boxBlob = contactBlob(BOX.L + 0.5, BOX.W + 0.5, 0.8, 0.45);
  slab.add(boxBlob);

  /* ---------- Lifting yard: reach stacker, deep rows of stacks, light masts, painted bays ---------- */
  const st = new Kit();
  const lp = [];
  stackUp(lifting, lp, 53, [[-2, -26], [10.5, -26], [23, -26], [35.5, -26], [48, -26], [60.5, -26], [-2, -29], [10.5, -29], [23, -29], [35.5, -29], [48, -29], [60.5, -29], [62, -9], [62, -12], [62, -15]], 3);
  const paint = (mat, x, z, w, d) => st.add(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), mat, [x, 0.022, z]);
  for (const z of [-1.9, 1.9]) paint(M.lineY, 23, z, 14.6, 0.14);
  for (const x of [15.7, 30.3]) paint(M.lineY, x, 0, 0.14, 3.94);
  for (let i = 0; i < 7; i++) paint(M.line, -4 + i * 12.5, -22.5, 0.14, 4);
  for (const x of [4, 46]) {
    st.cyl(M.steel, 0.16, 15, [x, 7.5, -21], undefined, 12, 0.28);
    st.cyl(M.dark, 0.55, 0.5, [x, 0.25, -21], undefined, 14);
    st.box(M.dark, 2.6, 0.12, 0.2, [x, 15, -21]);
    for (const q of [-1, 0, 1]) st.box(M.lampWhite, 0.6, 0.12, 0.4, [x + q * 0.9, 14.86, -20.9]);
  }
  const sx = SKID.x;
  const sz = -12;
  st.add(softBox(2.7, 0.85, 7.4, 0.08), M.stacker, [sx, 1.25, sz]);
  st.add(softBox(2.6, 0.9, 1.9, 0.13), M.stacker, [sx, 1.95, sz - 2.75]);
  for (const s of [-1, 1]) {
    st.beam(M.stacker, [sx + s * 0.72, 1.5, sz - 1], [sx + s * 0.62, 3.5, sz - 2.3], 0.22, 0.7);
    st.box(M.dark, 0.5, 0.1, 1.4, [sx + s * 1.5, 1.05, sz - 0.4]);
    st.box(M.lampWhite, 0.24, 0.12, 0.05, [sx + s * 1.1, 1.45, sz + 3.72]);
  }
  st.add(softBox(1.15, 1.6, 1.7, 0.07), M.glass, [sx - 1.0, 2.45, sz + 0.6]);
  st.box(M.stacker, 1.25, 0.1, 1.8, [sx - 1.0, 3.3, sz + 0.6]);
  st.cyl(M.lampBlink, 0.09, 0.2, [sx - 1.0, 3.45, sz + 0.6]);
  // Cab pillars, handrail, ladder, vents, hazard tail
  for (const q of [-1, 1]) for (const w of [-1, 1]) st.box(M.dark, 0.08, 1.62, 0.08, [sx - 1 + q * 0.55, 2.45, sz + 0.6 + w * 0.82]);
  for (const q of [-1, 1]) {
    st.bar(M.safety, [sx + q * 1.28, 2.55, sz - 1.9], [sx + q * 1.28, 2.55, sz + 3.4], 0.022);
    for (let i = 0; i < 6; i++) st.bar(M.safety, [sx + q * 1.28, 1.65, sz - 1.9 + i * 1.06], [sx + q * 1.28, 2.55, sz - 1.9 + i * 1.06], 0.018);
    for (let i = 0; i < 7; i++) st.box(M.dark, 0.012, 0.035, 1.2, [sx + q * 1.305, 1.72 + i * 0.075, sz - 2.75]);
    for (let i = 0; i < 4; i++) st.box(M.steel, 0.3, 0.03, 0.06, [sx + q * 1.45, 0.35 + i * 0.26, sz + 0.55]);
  }
  st.box(M.hazard, 2.3, 0.22, 0.02, [sx, 1.1, sz + 3.71]);
  lifting.add(st.build());
  lp.push([sx - 1.6, sz - 3.7, sx + 1.6, sz + 3.7, 0.05, 2]);
  lifting.add(bakeContact(lp, [-10, -32, 70, 4], { res: low ? 512 : 1024, blurs: [0.2, 0.9], y: 0.03 }));
  for (const [wz, r] of [[2.5, 0.82], [-2.6, 0.72]])
    for (const s of [-1, 1]) {
      const w = wheelGeo(M, r, 0.62).build();
      w.position.set(sx + s * 1.28, r, sz + wz);
      w.rotation.y = Math.PI / 2;
      lifting.add(w);
    }
  const pivot = new THREE.Vector3(sx, 3.35, sz - 2.3);
  const boom = new THREE.Group();
  boom.position.copy(pivot);
  boom.add(
    new Kit().add(softBox(0.72, 0.86, 8.6, 0.045), M.stacker, [0, 0, 4.1]).box(M.lampAmber, 0.02, 0.2, 1.4, [-0.37, 0, 5.8]).build()
  );
  const inner = new Kit().add(softBox(0.52, 0.64, 8, 0.035), M.dark, [0, 0, -4]).box(M.dark, 0.7, 0.8, 0.5, [0, -0.1, -0.1]).build();
  boom.add(inner);
  lifting.add(boom);
  const rods = [-1, 1].map((s) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1, 16), M.steel);
    const o = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 1, 16), M.stacker);
    m.castShadow = o.castShadow = true;
    lifting.add(m, o);
    return { m, o, s };
  });
  const spreader = createSpreader(M, M.stacker);
  const link = new Kit().box(M.dark, 0.4, 0.7, 0.5, [0, 1.15, 0]).build();
  spreader.add(link);
  lifting.add(spreader);

  /* ---------- Truck ---------- */
  const truck = createTruck(M);
  vehicle.add(truck.trailer, truck.cab);

  /* ---------- Road. The truck stays at the origin of this set; the ground slides past below it,
     and trees, lamps, posts and dashes repeat every LOOP metres. So it keeps driving when you stop to read ---------- */
  const LOOP = 140;
  const AXIS = 1.9; // middle of the road, seen from the truck's lane
  const flatTo = (mat, w, d, y, z) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), mat);
    m.position.set(0, y, z);
    m.receiveShadow = true;
    route.add(m);
  };
  flatTo(M.verge, 1800, 1800, 0.015, 0);
  flatTo(M.road, 900, 9.4, 0.04, AXIS);
  for (const o of [-4.4, 4.4]) flatTo(M.lineRoad, 900, 0.14, 0.055, AXIS + o);
  const passing = new THREE.Group();
  route.add(passing);
  {
    const r = rng(41);
    const REPS = [-2, -1, 0, 1, 2];
    const each = (n, x, fn) => { for (let i = 0; i < n; i++) for (const q of REPS) fn(i * REPS.length + q + 2, x(i) + q * LOOP); };
    const inst = (geo, mat, n) => {
      const m = new THREE.InstancedMesh(geo, mat, n * REPS.length);
      m.frustumCulled = false;
      m.castShadow = true;
      passing.add(m);
      return m;
    };
    const dash = inst(new THREE.BoxGeometry(2.8, 0.02, 0.14), M.line, 20);
    dash.castShadow = false;
    each(20, (i) => i * 7, (n, x) => setInstance(dash, n, x, 0.055, AXIS));

    // An avenue behind the truck, thinner trees on the camera's side further out, woods beyond
    const spots = [];
    const tree = (x, z, size, bright) => {
      const kind = r() > 0.5 ? 1 : 0;
      const turn = r() > 0.5 ? 1 : -1;
      for (const q of REPS) spots.push([x + q * LOOP, z, size, kind, bright, turn]);
    };
    for (let i = 0; i < 10; i++) tree(i * 14 + r() * 3, AXIS - 11.5 - r() * 1.5, 11.5 + r() * 2.5, 0.95 + r() * 0.25);
    for (let i = 0; i < (low ? 12 : 26); i++) tree(r() * LOOP, AXIS - 22 - r() * 46, 12 + r() * 6, 0.75 + r() * 0.3);
    for (let i = 0; i < 4; i++) tree(i * 35 + 12 + r() * 8, 52 + r() * 14, 12 + r() * 4, 0.9);
    passing.add(forest(spots, trees));

    // Street lamps, marker posts, wire fence
    const pole = inst(new THREE.CylinderGeometry(0.06, 0.1, 6.6, 10), M.steel, 5);
    const arm = inst(new THREE.CylinderGeometry(0.035, 0.045, 1.5, 8).rotateX(Math.PI / 2), M.steel, 5);
    const head = inst(softBox(0.24, 0.09, 0.7, 0.03), M.dark, 5);
    const lens = inst(new THREE.BoxGeometry(0.16, 0.02, 0.5), M.lampWhite, 5);
    each(5, (i) => i * 28 + 5, (n, x) => {
      const z = AXIS - 6.6;
      setInstance(pole, n, x, 3.3, z);
      setInstance(arm, n, x, 6.55, z + 0.7);
      setInstance(head, n, x, 6.55, z + 1.6);
      setInstance(lens, n, x, 6.5, z + 1.62);
    });
    const post = inst(softBox(0.12, 0.95, 0.06, 0.02), M.white, 20);
    const eye = inst(new THREE.BoxGeometry(0.07, 0.12, 0.075), M.red, 20);
    each(20, (i) => i * 7 + 3, (n, x) => {
      const z = AXIS + (n % 2 ? 5.7 : -5.5);
      setInstance(post, n, x, 0.48, z);
      setInstance(eye, n, x, 0.78, z);
    });
  }

  /* ---------- Per-frame ---------- */
  const pA = new THREE.Vector3();
  const pB = new THREE.Vector3();
  const tip = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const cPos = new THREE.Vector3();

  const truckAt = { pos: new THREE.Vector3(), cpos: new THREE.Vector3(), yaw: 0, cyaw: 0 }; // reused every frame
  function truckPose(s) {
    at(s - 4, pA);
    at(s + 4.5, pB);
    const yaw = -Math.atan2(pB.z - pA.z, pB.x - pA.x);
    truckAt.pos.set(pB.x - Math.cos(yaw) * 4.5, pB.y, pB.z + Math.sin(yaw) * 4.5);
    at(s + 4.55, pA);
    at(s + 7.75, pB);
    const cyaw = -Math.atan2(pB.z - pA.z, pB.x - pA.x);
    truckAt.cpos.set(pA.x - Math.cos(cyaw) * 4.55, pA.y, pA.z + Math.sin(cyaw) * 4.55);
    truckAt.yaw = yaw;
    truckAt.cyaw = cyaw;
    return truckAt;
  }

  const REST = truckPose(S0).pos.clone();
  const REST_YAW = truckAt.yaw;
  let clock = 0;
  let driven = 0; // metres added by the clock, on top of the way along the road
  let pace = 0; // the same, for this frame alone
  let rolled = 0;
  /* The whole way to the port is 270 m. Rolled past in two screens of scrolling, trees and posts would
     jump metres from frame to frame, which reads as flicker. On the open road scrolling adds only a
     little to the steady drive; in the yards the wheels still match the ground */
  const along = (t) => lerp(S0, S1, cruise(seg(4.98, 6.16, t)));
  const OUT = along(5.1);
  const IN = along(5.9);
  const wheeled = (s) => Math.min(s, OUT) + 0.08 * Math.min(Math.max(s - OUT, 0), IN - OUT) + Math.max(0, s - IN);
  let before = 0;
  const GONE = [6.36, 6.6]; // unloaded, the truck drives out of the port
  /** Returns the container pose until the port crane takes over. */
  function update(t, time) {
    // 4. Loading
    container.setOpen(1 - ss(3.7, 3.92, t));
    if (t < 4.2) loading(t);

    // 5. Hook, lift, set down on the trailer
    const raise = ss(4.32, 4.52, t);
    const across = ss(4.48, 4.68, t);
    const down = ss(4.66, 4.84, t);
    // Set down exactly where the trailer stands, or it would jump when it starts to belong to the truck
    cPos.set(lerp(SKID.x, REST.x, across), SKID.y + raise * 5.4, lerp(SKID.z, REST.z, across));
    cPos.y = lerp(cPos.y, DECK_Y, down);

    // 6. Drive
    const s = along(t);
    const pose = truckPose(s);
    // Between the yard gate and the port gate the wheels never stop
    const dt = Math.min(0.1, Math.max(0, time - clock));
    clock = time;
    pace = dt * TUNE.roadSpeed * ss(5.06, 5.24, t) * (1 - ss(5.84, 5.98, t));
    driven += pace;
    // Springs: small road ripple while moving, nose lifts pulling away and dips braking
    const way = wheeled(s) + driven;
    const going = ss(4.98, 5.12, t) * (1 - ss(6.0, 6.16, t));
    const bump = TUNE.suspension * going * (Math.sin(way * 1.35) * 0.6 + Math.sin(way * 3.1 + 1) * 0.4);
    const bumpCab = TUNE.suspension * going * (Math.sin(way * 1.35 - 1.9) * 0.6 + Math.sin(way * 3.1 - 2) * 0.5);
    const pitch = 0.012 * (ss(4.98, 5.06, t) * (1 - ss(5.1, 5.3, t)) - ss(5.95, 6.08, t) * (1 - ss(6.12, 6.2, t)));
    const leave = 120 * Math.pow(seg(...GONE, t), 1.7);
    route.position.set(pose.pos.x, 0, pose.pos.z);
    rolled = way;
    // Metres per frame: the ground texture is smeared by as much, like in a real photo
    const jump = Math.min(1.2, Math.abs(rolled - before));
    if (dt > 0) ROLL.uRollS.value += (jump - ROLL.uRollS.value) * 0.2;
    before = rolled;
    ROLL.uRollS.value = 0; // real motion blur now, see expose() in world.js
    passing.position.x = -(rolled % LOOP);
    truck.trailer.position.copy(pose.pos);
    truck.trailer.position.x += leave;
    truck.trailer.position.y = bump;
    truck.trailer.rotation.y = pose.yaw;
    truck.cab.position.copy(pose.cpos);
    truck.cab.position.x += leave + 0.62; // clear of the longer box
    truck.cab.position.y = bumpCab;
    truck.cab.rotation.set(0, pose.cyaw, pitch);
    truck.wheels.forEach(({ g, r }) => {
      g.rotation.z = -(way - S0 + leave) / r;
      g.position.y = r + 0.045 - (g.parent === truck.cab ? bumpCab + Math.sin(pitch) * g.position.x : bump); // tyres stay on the road
    });
    truck.trailer.visible = truck.cab.visible = t < GONE[1];
    truck.beam.value = ss(4.8, 5.05, t) * (1 - ss(6.1, 6.3, t));
    truck.under[2].visible = truck.beam.value > 0.002;

    let yaw = REST_YAW * across;
    if (t > 4.84) {
      cPos.copy(pose.pos);
      cPos.y = DECK_Y + bump;
      yaw = pose.yaw;
    }

    const above = Math.max(0, cPos.y - 0.02);
    boxBlob.visible = t < 4.84 && above < 1.4;
    boxBlob.position.set(cPos.x, 0.05, cPos.z);
    boxBlob.material.uniforms.uK.value = 0.8 * Math.max(0, 1 - above / 1.4) * (1 - ss(4.76, 4.84, t)); // gone before it is switched off

    // Stacker follows the container while hooked, then lets go
    if (t > 3.7 && t < 5.3) {
      const free = 1 - ss(4.02, 4.26, t);
      const away = ss(4.86, 5.06, t);
      const px = t < 4.84 ? cPos.x : REST.x;
      const py = (t < 4.84 ? cPos.y : DECK_Y) + BOX.H + free * 3.4 + away * 4;
      const pz = t < 4.84 ? cPos.z : REST.z;
      spreader.rotation.y = REST_YAW * across;
      spreader.position.set(px, py, pz);
      tip.set(px, py + 1.5, pz);
      boom.lookAt(tip);
      inner.position.z = tip.distanceTo(pivot);
      boom.updateMatrixWorld(true);
      rods.forEach(({ m, o, s: q }) => {
        pA.set(SKID.x + q * 0.62, 1.7, -9.2);
        pB.set(q * 0.42, -0.3, 5.6);
        boom.localToWorld(pB);
        tmp.subVectors(pB, pA);
        const len = tmp.length();
        tmp.normalize();
        m.quaternion.setFromUnitVectors(up, tmp);
        o.quaternion.copy(m.quaternion);
        m.scale.y = len;
        m.position.copy(pA).addScaledVector(tmp, len / 2);
        o.scale.y = 2.6;
        o.position.copy(pA).addScaledVector(tmp, 1.3);
      });
    }
    return { pos: cPos, yaw };
  }

  return { yard, lifting, route, slab, vehicle, container, update, rolled: () => rolled, pace: () => pace };
}
