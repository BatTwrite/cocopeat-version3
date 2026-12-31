import * as THREE from 'three';
import { TUNE } from './tune.js';
import { Kit, rng, softBox, setInstance } from './utils.js';

/* ------------------------------------------------------------------ The block */
const hash = (x, y, z) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
function noise3(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  const f = (t) => t * t * (3 - 2 * t);
  const u = f(x - i), v = f(y - j), w = f(z - k);
  const l = (a, b, t) => a + (b - a) * t;
  const q = (dx, dy, dz) => hash(i + dx, j + dy, k + dz);
  return l(
    l(l(q(0, 0, 0), q(1, 0, 0), u), l(q(0, 1, 0), q(1, 1, 0), u), v),
    l(l(q(0, 0, 1), q(1, 0, 1), u), l(q(0, 1, 1), q(1, 1, 1), u), v),
    w
  );
}

/**
 * Pressed-block shape: rounded edges with small chips, faces that are not quite flat.
 * UVs match the sheet in textures.js (upper half sides, lower half top and bottom).
 */
export function blockGeometry({ w, h, d }, { n = 26, r = 0.02, uneven = 0.0045, chips = 1, bulge = 0, layers = 0 } = {}) {
  const g = new THREE.BoxGeometry(2, 2, 2, n, Math.max(4, Math.round(n * 0.6)), n);
  const p = g.attributes.position;
  const uv = g.attributes.uv;
  const nn = g.attributes.normal;
  const v = new THREE.Vector3();
  const inn = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const half = [w / 2, h / 2, d / 2];
  const ease = (x) => Math.sin((x * Math.PI) / 2); // packs vertices towards the edges
  for (let i = 0; i < p.count; i++) {
    v.set(ease(p.getX(i)) * half[0], ease(p.getY(i)) * half[1], ease(p.getZ(i)) * half[2]);
    const nx = nn.getX(i);
    const ny = nn.getY(i);
    const nz = nn.getZ(i);
    if (ny) uv.setXY(i, v.x / w + 0.5, (0.5 - (v.z * ny) / d) * 0.5);
    else uv.setXY(i, nz ? (v.x * nz) / w + 0.5 : 0.5 - (v.z * nx) / d, 0.5 + (v.y / h + 0.5) * 0.5);
    inn.set(...['x', 'y', 'z'].map((a, k) => Math.max(-half[k] + r, Math.min(half[k] - r, v[a]))));
    dir.copy(v).sub(inn);
    const edge = [v.x, v.y, v.z].filter((q, k) => Math.abs(q) > half[k] - r * 1.05).length > 1;
    dir.normalize();
    let out = r + (noise3(v.x * 7 + 3, v.y * 9, v.z * 7) - 0.5) * 2 * uneven + (noise3(v.x * 31, v.y * 44 + 9, v.z * 31) - 0.5) * uneven * 0.9;
    if (edge && chips) out -= Math.max(0, noise3(v.x * 17 + 5, v.y * 17, v.z * 17 + 2) - 0.56) * 0.05 * chips;
    if (bulge) { // swollen in the middle of each face, most on the sides
      const m = (1 - (2 * v.x / w) ** 2) * (1 - (2 * v.z / d) ** 2);
      const s = (1 - (2 * v.y / h) ** 2) * (Math.abs(dir.x) > 0.7 ? 1 - (2 * v.z / d) ** 2 : 1 - (2 * v.x / w) ** 2);
      out += bulge * (Math.abs(dir.y) > 0.7 ? m * 0.5 : Math.max(0, s));
    }
    if (layers && Math.abs(dir.y) < 0.75) { // pressed in layers: ledges that come and go along the side
      const q = v.y / layers + noise3(v.x * 5, v.y * 3, v.z * 5) * 1.6;
      out -= Math.pow(1 - Math.abs((q - Math.floor(q)) * 2 - 1), 5) * layers * 0.22 * noise3(v.x * 9 + 4, Math.floor(q) * 3.1, v.z * 9);
    }
    v.copy(inn).addScaledVector(dir, out);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  // Smooth normals across the face seams
  g.computeVertexNormals();
  const sum = new Map();
  const key = (i) => `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`;
  for (let i = 0; i < p.count; i++) {
    const k = key(i);
    if (!sum.has(k)) sum.set(k, new THREE.Vector3());
    sum.get(k).add(v.fromBufferAttribute(nn, i));
  }
  for (let i = 0; i < p.count; i++) {
    v.copy(sum.get(key(i))).normalize();
    nn.setXYZ(i, v.x, v.y, v.z);
  }
  g.clearGroups();
  return g;
}

/* ------------------------------------------------------------------ Contact shadows */
/** Bakes soft occlusion under everything that stands on the ground, from Kit footprints. */
export function bakeContact(prints, [x0, z0, x1, z1], { res = 512, y = 0.02, reach = 0.7, strength = 0.3, blurs = [0.1, 0.55] } = {}) {
  const w = x1 - x0;
  const d = z1 - z0;
  const W = w >= d ? res : Math.round((res * w) / d);
  const H = w >= d ? Math.round((res * d) / w) : res;
  const base = new Float32Array(W * H);
  for (const [a, b, c, e, lo, hi] of prints) {
    if (lo > reach || hi < 0.03 || (c - a) * (e - b) > w * d * 0.3) continue;
    const k = (1 - Math.max(0, lo) / reach) * Math.min(1, (hi - Math.max(0, lo)) / 0.12);
    const ix0 = Math.max(0, Math.floor(((a - x0) / w) * W));
    const ix1 = Math.min(W - 1, Math.ceil(((c - x0) / w) * W));
    const iz0 = Math.max(0, Math.floor(((b - z0) / d) * H));
    const iz1 = Math.min(H - 1, Math.ceil(((e - z0) / d) * H));
    for (let j = iz0; j <= iz1; j++) for (let i = ix0; i <= ix1; i++) base[j * W + i] = Math.max(base[j * W + i], k);
  }
  // Running sums, along the rows and then down the columns
  const rows = (src, r) => {
    const out = new Float32Array(src.length);
    const n = 1 / (2 * r + 1);
    for (let j = 0; j < H; j++) {
      const o = j * W;
      let s = 0;
      for (let i = 0; i < Math.min(r, W); i++) s += src[o + i];
      for (let i = 0; i < W; i++) {
        if (i + r < W) s += src[o + i + r];
        if (i - r - 1 >= 0) s -= src[o + i - r - 1];
        out[o + i] = s * n;
      }
    }
    return out;
  };
  const columns = (src, r) => {
    const out = new Float32Array(src.length);
    const sum = new Float32Array(W);
    const n = 1 / (2 * r + 1);
    for (let j = -r; j < H; j++) {
      const add = (j + r) * W;
      const sub = (j - r - 1) * W;
      if (j + r < H) for (let i = 0; i < W; i++) sum[i] += src[add + i];
      if (sub >= 0) for (let i = 0; i < W; i++) sum[i] -= src[sub + i];
      if (j >= 0) for (let i = 0, o = j * W; i < W; i++) out[o + i] = sum[i] * n;
    }
    return out;
  };
  const soft = blurs.map((m) => {
    const r = Math.max(1, Math.round((m / w) * W));
    let a = base;
    for (let i = 0; i < 2; i++) a = columns(rows(a, r), r);
    return a;
  });
  const px = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) px[i * 4 + 3] = 255 * Math.min(1, strength * (soft[0][i] * 0.55 + soft[1][i] * 0.6));
  const t = new THREE.DataTexture(px, W, H);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: t, color: '#000', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
  );
  // Plane v runs against z
  const uv = m.geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
  m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
  m.renderOrder = 1;
  m.layers.set(1);
  return m;
}

/** Soft dark patch that travels under a moving object. */
export function contactBlob(w, d, strength = 0.7, soft = 0.35) {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      uniforms: { uS: { value: new THREE.Vector2(w, d) }, uK: { value: strength * 0.45 }, uE: { value: soft } },
      vertexShader: 'varying vec2 vP; uniform vec2 uS; void main(){ vP=(uv-.5)*uS; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'varying vec2 vP; uniform vec2 uS; uniform float uK,uE; void main(){ vec2 e=(uS*.5-abs(vP))/uE; e=smoothstep(0.,1.,e); gl_FragColor=vec4(0.,0.,0.,e.x*e.y*uK); }',
    })
  );
  m.renderOrder = 1;
  m.layers.set(1);
  return m;
}

/* ------------------------------------------------------------------ Dust puffs */
/** Soft sprites. `body` sets `vec3 q` (centre), `float sz` and `float a` from aS (4 randoms) and k (0..1 age). */
export function puffs(count, uniforms, colour, rate, body) {
  const g = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(1, 1);
  g.index = quad.index;
  g.setAttribute('position', quad.attributes.position);
  const r = rng(count + 11);
  g.setAttribute('aS', new THREE.InstancedBufferAttribute(new Float32Array(count * 4).map(() => r()), 4));
  g.instanceCount = count;
  const m = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { ...uniforms, uCol: { value: new THREE.Color(colour) } },
      vertexShader: `attribute vec4 aS; varying vec2 vQ; varying float vA; uniform float uTime, uA, uB, uC;
        void main(){ float k = fract(aS.w + uTime * ${rate.toFixed(3)} * (.7 + aS.z * .6)); vec3 q = vec3(0.); float sz = 1., a = 0.;
        ${body}
        vQ = position.xy * 2.; vA = a; vec4 mv = viewMatrix * modelMatrix * vec4(q, 1.); mv.xy += position.xy * sz; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec2 vQ; varying float vA; uniform vec3 uCol;
        void main(){ float d = max(0., 1. - dot(vQ, vQ)); gl_FragColor = vec4(uCol, d * d * vA);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }`,
    })
  );
  m.frustumCulled = false;
  m.renderOrder = 3;
  m.layers.set(1);
  return m;
}

/* ------------------------------------------------------------------ Pallets */
/** Four-way pallet: spaced top planks, stringer blocks, nail heads. y = ground. */
export function pallet(k, M, x, y, z, w = 1.6, d = 1.6) {
  const r = rng(Math.round(x * 13 + z * 7 + 900));
  const n = 7;
  const pw = w / n;
  for (let i = 0; i < n; i++) {
    const px = x - w / 2 + pw * (i + 0.5);
    k.add(softBox(pw * 0.8, 0.034, d - r() * 0.03, 0.004), M.wood, [px, y + 0.183, z], [0, (r() - 0.5) * 0.012, 0]);
    for (const s of [-1, 0, 1]) k.cyl(M.steel, 0.009, 0.004, [px + (r() - 0.5) * 0.05, y + 0.201, z + s * (d / 2 - 0.08)], undefined, 6);
  }
  for (const s of [-1, 0, 1]) {
    k.add(softBox(w, 0.03, 0.13, 0.004), M.wood, [x, y + 0.15, z + s * (d / 2 - 0.08)]);
    k.add(softBox(w, 0.026, 0.13, 0.004), M.wood, [x, y + 0.014, z + s * (d / 2 - 0.08)]);
    for (const q of [-1, 0, 1]) k.add(softBox(0.15, 0.108, 0.13, 0.005), M.wood, [x + q * (w / 2 - 0.08), y + 0.081, z + s * (d / 2 - 0.08)]);
  }
}

/** Branded cartons on a pallet under stretch film. Returns meshes to add. */
export function cartonLoad(M, spots) {
  const group = new THREE.Group();
  const cell = 0.51;
  const total = spots.reduce((s, q) => s + q[3] * 9, 0);
  const boxes = new THREE.InstancedMesh(softBox(0.5, 0.46, 0.5, 0.008), M.carton, total);
  boxes.castShadow = boxes.receiveShadow = true;
  const r = rng(61);
  const tint = new THREE.Color();
  const film = new Kit();
  let i = 0;
  for (const [x, y, z, rows, rot = 0] of spots) {
    for (let h = 0; h < rows; h++)
      for (let a = -1; a < 2; a++)
        for (let b = -1; b < 2; b++) {
          setInstance(boxes, i, x + a * cell + (r() - 0.5) * 0.012, y + 0.2 + 0.23 + h * 0.463, z + b * cell + (r() - 0.5) * 0.012, rot + (r() - 0.5) * 0.02);
          boxes.setColorAt(i++, tint.setScalar(0.82 + r() * 0.3));
        }
    const H = rows * 0.463;
    film.add(softBox(1.57, H - 0.02, 1.57, 0.03), M.stretch, [x, y + 0.2 + H / 2, z], [0, rot, 0]);
  }
  group.add(boxes, film.build({ cast: false }));
  return group;
}

/** Centre of pack n (0..19, bottom row first) on a loaded pallet. */
export function loadSlot(n, { w, h, d }) {
  return [(n % 4 < 2 ? 1 : -1) * (w / 2 + 0.012), 0.2 + h / 2 + Math.floor(n / 4) * (h + 0.01), (n % 2 ? -1 : 1) * (d / 2 + 0.012)];
}

/** Labelled blocks on a pallet under stretch film: 2 x 2 x 5. Origin on the ground, clone to repeat. */
export function realLoad(M) {
  const [w, h, d] = [0.29, 0.148, 0.29];
  const group = new THREE.Group();
  const k = new Kit();
  pallet(k, M, 0, 0, 0, 1.54, 1.24);
  const [NX, NZ, NY] = [5, 4, 10]; // 200 blocks, about a ton
  k.add(softBox(1.53, NY * (h + 0.003), 1.23, 0.02), M.stretch, [0, 0.2 + (NY * (h + 0.003)) / 2, 0]);
  const blocks = new THREE.InstancedMesh(blockGeometry({ w, h, d }, { n: 5, r: 0.014, uneven: 0.003, chips: 0 }), M.wrap, NX * NY * NZ);
  blocks.castShadow = blocks.receiveShadow = true;
  const r = rng(77);
  let i = 0;
  for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) for (let z = 0; z < NZ; z++)
    setInstance(blocks, i++, (x - 2) * 0.3 + (r() - 0.5) * 0.006, 0.2 + h / 2 + y * (h + 0.003), (z - 1.5) * 0.3 + (r() - 0.5) * 0.006, x === 0 || x === 4 ? 0 : (r() - 0.5) * 0.02);
  group.add(k.build(), blocks);
  return group;
}
export function blockLoad(M, { w, h, d }) {
  const group = new THREE.Group();
  const k = new Kit();
  pallet(k, M, 0, 0, 0);
  const ROWS = 5;
  k.add(softBox(1.5, ROWS * (h + 0.012), 1.5, 0.03), M.stretch, [0, 0.2 + (ROWS * (h + 0.012)) / 2, 0]);
  const blocks = new THREE.InstancedMesh(blockGeometry({ w, h, d }, { n: 5, r: 0.03, uneven: 0.006, chips: 0 }), M.wrap, ROWS * 4);
  blocks.castShadow = blocks.receiveShadow = true;
  for (let i = 0; i < ROWS * 4; i++) setInstance(blocks, i, ...loadSlot(i, { w, h, d }));
  group.add(k.build(), blocks);
  return group;
}

/* ------------------------------------------------------------------ Forklift */
/** Counterbalance truck, 3.4 m long, facing +x. */
export function forklift(M) {
  const k = new Kit();
  k.add(softBox(1.75, 0.55, 1.12, 0.08), M.forklift, [-0.15, 0.62, 0]);
  // Counterweight: cast block with a painted hood, radiator grille, tow pin, lamps and bolts
  k.add(softBox(0.62, 0.62, 1.14, 0.13), M.dark, [-1.02, 0.66, 0]);
  k.add(softBox(0.56, 0.36, 1.08, 0.1), M.forklift, [-1.0, 1.12, 0]);
  k.add(softBox(0.02, 0.24, 0.62, 0.008), M.rubber, [-1.33, 0.74, 0]);
  for (let i = 0; i < 6; i++) k.add(softBox(0.03, 0.014, 0.58, 0.004), M.housing, [-1.342, 0.65 + i * 0.037, 0], [0, 0, 0.5]);
  k.cyl(M.steel, 0.03, 0.14, [-1.34, 0.5, 0], undefined, 14);
  for (const s of [-1, 1]) {
    k.add(softBox(0.03, 0.09, 0.15, 0.01), M.lampRed, [-1.3, 1.12, s * 0.38]);
    k.box(M.hazard, 0.012, 0.09, 0.2, [-1.333, 0.52, s * 0.3]);
    for (const y of [0.62, 0.86]) k.cyl(M.steel, 0.016, 0.02, [-1.332, y, s * 0.4], [0, 0, Math.PI / 2], 6);
  }
  k.add(softBox(0.75, 0.34, 0.86, 0.06), M.forklift, [-0.62, 1.05, 0]);
  k.add(softBox(0.46, 0.12, 0.48, 0.04), M.rubber, [-0.42, 1.27, 0]);
  k.add(softBox(0.12, 0.5, 0.46, 0.04), M.rubber, [-0.66, 1.5, 0], [0, 0, 0.14]);
  k.bar(M.dark, [0.35, 0.95, 0.1], [0.12, 1.42, 0.1], 0.025);
  k.add(new THREE.TorusGeometry(0.15, 0.018, 8, 22), M.rubber, [0.1, 1.44, 0.1], [Math.PI / 2, -0.4, 0]);
  for (const s of [-1, 1]) {
    k.beam(M.dark, [0.52, 0.85, s * 0.5], [0.22, 2.12, s * 0.48], 0.06);
    k.beam(M.dark, [-0.95, 1.2, s * 0.5], [-0.75, 2.12, s * 0.48], 0.06);
    k.box(M.dark, 0.1, 2.5, 0.09, [0.86, 1.38, s * 0.33]);
    k.box(M.steel, 0.05, 2.4, 0.05, [0.93, 1.38, s * 0.26]);
    k.box(M.steel, 1.1, 0.045, 0.12, [1.55, 0.1, s * 0.27]);
    k.box(M.steel, 0.05, 0.55, 0.12, [1.0, 0.35, s * 0.27]);
    k.cyl(M.rubber, 0.34, 0.24, [0.5, 0.34, s * 0.5], [Math.PI / 2, 0, 0], 28);
    k.cyl(M.forklift, 0.18, 0.26, [0.5, 0.34, s * 0.5], [Math.PI / 2, 0, 0], 20);
    k.cyl(M.rubber, 0.27, 0.2, [-0.95, 0.27, s * 0.48], [Math.PI / 2, 0, 0], 28);
    k.cyl(M.steel, 0.12, 0.22, [-0.95, 0.27, s * 0.48], [Math.PI / 2, 0, 0], 16);
    k.box(M.white, 0.05, 0.1, 0.12, [0.5, 1.95, s * 0.4]);
  }
  for (let i = 0; i < 6; i++) k.box(M.dark, 0.03, 0.03, 1, [-0.72 + i * 0.18, 2.13, 0]);
  for (const y of [0.3, 1.3, 2.55]) k.box(M.dark, 0.08, 0.1, 0.72, [0.86, y, 0]);
  k.box(M.dark, 0.05, 0.08, 0.9, [0.98, 0.55, 0]);
  k.cyl(M.steel, 0.04, 2, [0.82, 1.3, 0], undefined, 12);
  k.cyl(M.lampBlink, 0.05, 0.1, [-0.7, 2.2, 0.3], undefined, 14);
  for (const s of [-1, 1]) {
    // Lift chains over their rollers, hoses, load backrest, hub nuts, mudguards, steps
    k.bar(M.dark, [0.9, 0.5, s * 0.12], [0.9, 2.56, s * 0.12], 0.014, 6);
    k.cyl(M.steel, 0.05, 0.03, [0.9, 2.58, s * 0.12], [Math.PI / 2, 0, 0], 18);
    k.tube(M.rubber, [[0.84, 2.5, s * 0.2], [0.8, 1.6, s * 0.22], [0.72, 0.9, s * 0.24], [0.5, 0.72, s * 0.26]], 0.012);
    k.bar(M.dark, [1.0, 0.6, s * 0.43], [1.0, 1.28, s * 0.43], 0.016, 8);
    for (let i = 0; i < 6; i++) { const a = i * 1.047; k.cyl(M.steel, 0.016, 0.02, [0.5 + Math.cos(a) * 0.1, 0.34 + Math.sin(a) * 0.1, s * 0.636], [Math.PI / 2, 0, 0], 6); }
    k.add(new THREE.TorusGeometry(0.39, 0.02, 6, 24, Math.PI).scale(1, 1, 5), M.dark, [0.5, 0.34, s * 0.5]);
    k.add(softBox(0.3, 0.03, 0.12, 0.006), M.dark, [-0.12, 0.34, s * 0.58]);
    k.cyl(M.dark, 0.05, 0.05, [0.42, 2.0, s * 0.42], [0, 0, Math.PI / 2], 16);
  }
  for (let i = 0; i < 5; i++) k.bar(M.dark, [1.0, 0.62, -0.3 + i * 0.15], [1.0, 1.28, -0.3 + i * 0.15], 0.009, 6);
  k.bar(M.dark, [1.0, 1.28, -0.43], [1.0, 1.28, 0.43], 0.016, 8);
  k.cyl(M.steel, 0.09, 0.7, [-0.9, 1.42, 0], [Math.PI / 2, 0, 0], 20); // gas bottle
  return k;
}

/* ------------------------------------------------------------------ Drives, guards */
/** Open safety guard: a thin yellow tube frame with wire mesh, round a moving part. */
export function cage(k, M, [x, y, z], [w, h, d], pitch = 0.05) {
  const X = [x - w / 2, x + w / 2];
  const Y = [y - h / 2, y + h / 2];
  const Z = [z - d / 2, z + d / 2];
  const R = 0.011;
  for (const a of Y) for (const b of Z) k.bar(M.safety, [X[0], a, b], [X[1], a, b], R, 8);
  for (const a of X) for (const b of Z) k.bar(M.safety, [a, Y[0], b], [a, Y[1], b], R, 8);
  for (const a of X) for (const b of Y) k.bar(M.safety, [a, b, Z[0]], [a, b, Z[1]], R, 8);
  const wire = (p, q) => k.bar(M.safety, p, q, 0.0028, 4);
  for (const b of Z) {
    for (let q = X[0] + pitch; q < X[1] - 0.01; q += pitch) wire([q, Y[0], b], [q, Y[1], b]);
    for (let q = Y[0] + pitch; q < Y[1] - 0.01; q += pitch) wire([X[0], q, b], [X[1], q, b]);
  }
  for (let q = X[0] + pitch; q < X[1] - 0.01; q += pitch) wire([q, Y[1], Z[0]], [q, Y[1], Z[1]]);
}

/**
 * Drive of an inclined conveyor: dark gearbox housing with louvres, bolts and lid seam, a
 * finned motor with fan cowl and terminal box, its cable, and a mesh guard over the open
 * coupling. Origin on the head shaft; +z points out along the shaft, x along the belt.
 */
export function driveUnit(M) {
  const k = new Kit();
  const Z = 0.98; // middle of the gearbox
  // Shaft, flanges and coupling between the conveyor and the gearbox: the moving part
  k.cyl(M.steel, 0.045, 0.62, [0, 0, 0.66], [Math.PI / 2, 0, 0], 18);
  for (const z of [0.6, 0.65]) k.cyl(M.steel, 0.12, 0.035, [0, 0, z], [Math.PI / 2, 0, 0], 28);
  for (let i = 0; i < 6; i++) k.cyl(M.dark, 0.012, 0.11, [Math.cos(i * 1.047) * 0.09, Math.sin(i * 1.047) * 0.09, 0.625], [Math.PI / 2, 0, 0], 6);
  cage(k, M, [0, 0, 0.63], [0.34, 0.34, 0.22]);
  // Gearbox housing
  const w = 0.5;
  const h = 0.52;
  const d = 0.36;
  k.add(softBox(w, h, d, 0.05), M.housing, [0, 0.02, Z]);
  k.add(softBox(w + 0.035, 0.035, d + 0.035, 0.01), M.housing, [0, 0.15, Z]); // lid flange
  k.box(M.rubber, w + 0.012, 0.006, d + 0.012, [0, 0.129, Z]);
  k.cyl(M.steel, 0.09, 0.03, [0, 0, Z - d / 2 - 0.01], [Math.PI / 2, 0, 0], 24); // seal
  const F = Z + d / 2;
  const bolt = (x, y, z, rx = Math.PI / 2, rz = 0) => {
    k.cyl(M.steel, 0.02, 0.006, [x, y, z], [rx, 0, rz], 14);
    k.cyl(M.steel, 0.013, 0.026, [x, y, z], [rx, 0, rz], 6);
  };
  k.add(softBox(0.36, 0.25, 0.014, 0.005), M.paintDark, [0, -0.045, F + 0.005]); // service cover with louvres
  for (let i = 0; i < 6; i++) {
    k.box(M.rubber, 0.25, 0.013, 0.012, [0, -0.13 + i * 0.034, F + 0.01]);
    k.add(softBox(0.26, 0.005, 0.022, 0.002), M.housing, [0, -0.12 + i * 0.034, F + 0.018], [0.5, 0, 0]);
  }
  for (const x of [-0.155, 0.155]) for (const y of [-0.145, 0.055]) bolt(x, y, F + 0.014);
  for (const x of [-0.21, 0, 0.21]) bolt(x, 0.15, F + 0.02);
  for (const x of [-0.19, 0.19]) for (const z of [-0.12, 0.12]) bolt(x, 0.285, Z + z, 0, 0);
  k.box(M.steel, 0.11, 0.05, 0.004, [0.12, 0.215, F + 0.001]); // rating plate
  k.add(new THREE.TorusGeometry(0.035, 0.009, 8, 20), M.steel, [0, 0.315, Z]); // lifting eye
  // Finned motor alongside, axis along the belt
  const mx = -0.52;
  const my = -0.06;
  const ax = [0, 0, Math.PI / 2];
  k.cyl(M.housing, 0.135, 0.42, [mx, my, Z], ax, 30);
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    k.box(M.housing, 0.34, 0.036, 0.007, [mx, my + Math.sin(a) * 0.147, Z + Math.cos(a) * 0.147], [Math.PI / 2 - a, 0, 0]);
  }
  k.cyl(M.steel, 0.17, 0.028, [mx + 0.23, my, Z], ax, 30);
  k.cyl(M.paintDark, 0.165, 0.11, [mx - 0.24, my, Z], ax, 30); // fan cowl
  for (const r of [0.05, 0.09, 0.13]) k.add(new THREE.TorusGeometry(r, 0.004, 6, 28), M.rubber, [mx - 0.298, my, Z], [0, Math.PI / 2, 0]);
  k.add(softBox(0.15, 0.08, 0.13, 0.012), M.paintDark, [mx, my + 0.185, Z]); // terminal box
  for (const x of [-0.055, 0.055]) for (const z of [-0.045, 0.045]) k.cyl(M.steel, 0.007, 0.008, [mx + x, my + 0.227, Z + z], undefined, 6);
  // Bracket back to the conveyor frame
  for (const x of [-0.17, 0.17]) k.beam(M.paintDark, [x, -0.23, 0.44], [x, -0.23, Z + 0.1], 0.05, 0.07);
  k.add(softBox(0.46, 0.02, 0.4, 0.006), M.paintDark, [0, -0.255, Z]);
  // Cable: gland, loop, then clipped down along the frame
  k.cyl(M.steel, 0.018, 0.04, [mx - 0.09, my + 0.185, Z], ax, 12);
  k.tube(M.rubber, [[mx - 0.1, my + 0.185, Z], [mx - 0.34, my + 0.1, Z - 0.02], [mx - 0.42, my - 0.3, Z - 0.25], [mx - 0.62, my - 0.5, 0.6], [mx - 1.5, my - 1.02, 0.52]], 0.014);
  return k;
}

/* ------------------------------------------------------------------ Flags */
export const WIND = { uWind: { value: 0 } };
/** Cloth on a pole, moved on the GPU. Origin at the foot of the pole. */
export function flag(M, colour, height, w = 2.4) {
  const g = new THREE.Group();
  g.add(new Kit().cyl(M.steel, 0.05, height, [0, height / 2, 0], undefined, 12, 0.08).cyl(M.steel, 0.09, 0.09, [0, height, 0], undefined, 14).build());
  const m = new THREE.MeshStandardMaterial({ color: colour, roughness: 0.85, side: THREE.DoubleSide });
  m.name = 'cloth';
  m.customProgramCacheKey = () => 'cloth';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, WIND);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWind;')
      .replace('#include <beginnormal_vertex>', `float fk = uv.x, fp = position.x * 2.6 - uWind * 5.2 + position.y * .7;
        vec3 objectNormal = normalize(vec3(-cos(fp) * .5 * fk, 0., 1.));`)
      .replace('#include <begin_vertex>', 'vec3 transformed = position + vec3(0., -.12 * fk * fk, (sin(fp) * .17 + sin(fp * 1.9 + 1.) * .05) * fk);');
  };
  const cloth = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.62, 22, 6).translate(w / 2 + 0.05, 0, 0), m);
  cloth.position.y = height - w * 0.34;
  g.add(cloth);
  return g;
}
