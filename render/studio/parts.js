import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng, lerp } from '../scene/utils.js';
import { canvas } from '../scene/paint.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const std = (o) => new THREE.MeshStandardMaterial(o);

/** Paints every vertex of a geometry in one colour, so parts can share a material. */
export function dye(g, hex, vary) {
  const c = new THREE.Color(hex);
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const k = vary ? vary(g.attributes.position, i) : 1;
    a.set([c.r * k, c.g * k, c.b * k], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

/* One leaf: a folded blade with a midrib, along +x, `droop` bends the tip down. */
export function leafGeometry({ length = 1, width = 0.3, droop = 0.3, fold = 0.25, seg = 10, pinch = 0.62, colour = '#5d8f2d', rib = '#9dbf5a' } = {}) {
  const pos = [], idx = [], col = [], uv = [];
  const c0 = new THREE.Color(colour), c1 = new THREE.Color(rib), c = new THREE.Color();
  for (let i = 0; i <= seg; i++) {
    const u = i / seg;
    const w = (width / 2) * Math.pow(Math.sin(Math.PI * Math.pow(u, pinch)), 0.85);
    const y = Math.sin(u * Math.PI * 0.5) * 0.12 * length - droop * length * u * u;
    for (const s of [-1, -0.5, 0, 0.5, 1]) {
      pos.push(u * length * (1 - 0.12 * droop * u), y + Math.abs(s) * w * fold, s * w);
      c.copy(c0).lerp(c1, s === 0 ? 0.8 : 0).multiplyScalar(0.82 + 0.3 * u + 0.08 * Math.sin(i * 2.4 + s));
      col.push(c.r, c.g, c.b);
      uv.push(u, s / 2 + 0.5);
    }
  }
  for (let i = 0; i < seg; i++) for (let j = 0; j < 4; j++) { const a = i * 5 + j; idx.push(a, a + 1, a + 5, a + 1, a + 6, a + 5); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
export const leafMaterial = (o) => std({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.48, ...o });

/** A young plant: stem and pairs of leaves. Returns a group whose leaves can sway. */
export function sprout({ height = 0.34, leaves = [[1, 0.2, 0], [1, 0.2, Math.PI]], scale = 0.26, stem = '#7da63f' } = {}) {
  const g = new THREE.Group();
  const curve = new THREE.CatmullRomCurve3([V(0, -0.04, 0), V(0.012, height * 0.4, 0.006), V(-0.006, height * 0.75, 0), V(0, height, 0)]);
  const t = new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.0105, 10), std({ color: stem, roughness: 0.5 }));
  t.castShadow = t.receiveShadow = true;
  g.add(t);
  const mat = leafMaterial({ roughness: 0.4 });
  g.userData.leaves = leaves.map(([at, lift, turn, size = 1, colour], i) => {
    const m = new THREE.Mesh(leafGeometry({ length: scale * size, width: scale * size * 0.52, droop: 0.32, colour: colour || '#5f9a2c' }), mat);
    m.position.copy(curve.getPoint(at));
    m.rotation.order = 'YZX';
    m.rotation.set(0, turn, 0.55 - lift);
    m.userData = { turn, tilt: 0.75 - lift, i };
    m.castShadow = m.receiveShadow = true;
    g.add(m);
    return m;
  });
  g.userData.sway = (t2, k = 1) => g.userData.leaves.forEach((m) => { m.rotation.z = m.userData.tilt + Math.sin(t2 * 2.2 + m.userData.i * 1.7) * 0.07 * k; });
  g.userData.sway(0);
  return g;
}

/* ------------------------------------------------------------------ Coconut palm */
function frondGeometry(seed, dry = 0) {
  const r = rng(seed);
  const L = 4.1;
  const at = (u) => V(L * (u - 0.13 * u * u * u), 0.95 * Math.sin(u * 1.9) - 2.05 * u * u, 0.12 * Math.sin(u * 3 + seed)); // the midrib bends over
  const parts = [];
  const rib = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 12 }, (_, i) => at(i / 11))), 40, 1, 6);
  // thick at the stem, thin at the tip
  const p = rib.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const ring = Math.floor(i / 7) / 40;
    const c = at(ring);
    const w = lerp(0.045, 0.006, Math.pow(ring, 0.7));
    p.setXYZ(i, c.x + (p.getX(i) - c.x) * w, c.y + (p.getY(i) - c.y) * w, c.z + (p.getZ(i) - c.z) * w);
  }
  parts.push(dye(rib.toNonIndexed(), dry ? '#8a6a3a' : '#93a04a'));
  const N = 84;
  const X = V(0, 0, 0), up = V(0, 0, 0), side = V(0, 0, 0), dir = V(0, 0, 0), m = new THREE.Matrix4();
  for (let i = 5; i < N; i++) for (const s of [-1, 1]) {
    const u = (i + r() * 0.5) / N;
    const c = at(u);
    X.copy(at(Math.min(1, u + 0.01))).sub(at(u - 0.01)).normalize();
    side.set(0, 0, s);
    up.crossVectors(side, X).normalize().multiplyScalar(s < 0 ? 1 : -1);
    if (up.y < 0) up.negate();
    const len = (0.98 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.13 + u * 0.83)), 0.62) + 0.06) * (0.86 + r() * 0.26);
    const sweep = lerp(0.35, 1.25, u);
    const hang = lerp(0.12, 0.55, r()) + 0.12 * (1 - u);
    dir.copy(side).addScaledVector(X, sweep).addScaledVector(up, 0.32 - hang).normalize();
    const col = dry ? ['#9a7440', '#b08a50', '#7d5b30'][i % 3] : ['#4f7a26', '#5f8a2e', '#416a22', '#73963a'][(i * 7 + (s > 0 ? 1 : 0)) % 4];
    const g = leafGeometry({ length: len, width: 0.062 + 0.012 * r(), droop: 0.3 + r() * 0.42, fold: 0.7, seg: 6, pinch: 0.5, colour: col, rib: dry ? '#c09b62' : '#a4b95e' });
    const zed = V(0, 0, 0).crossVectors(dir, up).normalize();
    m.makeBasis(dir, V(0, 0, 0).crossVectors(zed, dir), zed).setPosition(c);
    g.applyMatrix4(m);
    g.deleteAttribute('uv');
    parts.push(g.toNonIndexed());
  }
  parts[0].deleteAttribute('uv');
  return mergeGeometries(parts);
}

function trunkMap() {
  const [c, g] = canvas(256, 2048);
  const r = rng(12);
  g.fillStyle = '#8d7f6b';
  g.fillRect(0, 0, 256, 2048);
  for (let y = 0; y < 2048; y += 30 + r() * 16) {
    const q = g.createLinearGradient(0, y, 0, y + 26);
    q.addColorStop(0, 'rgba(44,34,26,.85)');
    q.addColorStop(0.3, 'rgba(78,64,50,.4)');
    q.addColorStop(1, 'rgba(190,176,152,.28)');
    g.fillStyle = q;
    g.fillRect(0, y, 256, 26);
  }
  for (let i = 0; i < 5200; i++) {
    g.fillStyle = r() > 0.5 ? `rgba(40,31,24,${r() * 0.4})` : `rgba(214,200,176,${r() * 0.28})`;
    g.fillRect(r() * 256, r() * 2048, 1 + r() * 2, 4 + r() * 34);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** palms: [x, z, height, leanX, leanZ, turn, scale] */
export function createPalms(palms) {
  const group = new THREE.Group();
  const kinds = [frondGeometry(3), frondGeometry(9), frondGeometry(21), frondGeometry(5, 1)];
  const mat = leafMaterial({ roughness: 0.42, emissive: '#6f9a2a', emissiveIntensity: 0.05 });
  const bark = std({ map: trunkMap(), roughness: 0.95 });
  bark.bumpMap = bark.map;
  bark.bumpScale = 2;
  const r = rng(31);
  const slots = kinds.map(() => []);
  const nuts = [];
  palms.forEach(([x, z, h, lx, lz, turn, k = 1], n) => {
    const top = V(x + lx, h, z + lz);
    const curve = new THREE.CatmullRomCurve3([V(x, -0.1, z), V(x + lx * 0.12, h * 0.32, z + lz * 0.12), V(x + lx * 0.48, h * 0.68, z + lz * 0.48), top]);
    const g = new THREE.TubeGeometry(curve, 60, 0.17 * k, 18);
    const q = g.attributes.position;
    for (let i = 0; i < q.count; i++) {
      const u = Math.floor(i / 19) / 60;
      const c = curve.getPointAt(Math.min(1, u));
      const w = 1.0 + 0.9 * Math.pow(1 - u, 7) - 0.22 * u + 0.025 * Math.sin(u * h * 21);
      q.setXYZ(i, c.x + (q.getX(i) - c.x) * w, q.getY(i), c.z + (q.getZ(i) - c.z) * w);
    }
    for (let i = 0; i < g.attributes.uv.count; i++) g.attributes.uv.setXY(i, g.attributes.uv.getY(i), g.attributes.uv.getX(i) * h * 0.22);
    const t = new THREE.Mesh(g, bark);
    t.castShadow = t.receiveShadow = true;
    group.add(t);
    const F = 27;
    for (let i = 0; i < F; i++) {
      const age = i / (F - 1); // young ones stand up in the middle, old ones hang
      const dry = i > F - 3;
      slots[dry ? 3 : (i + n) % 3].push({ p: top, a: turn + i * 2.39996, e: lerp(1.12, -0.72, Math.pow(age, 0.85)) + (r() - 0.5) * 0.16, k: k * lerp(0.72, 1.04, Math.min(1, age * 1.7)), ph: r() * 6, roll: (r() - 0.5) * 0.7 });
    }
    for (let i = 0; i < 13; i++) {
      const a = turn + i * 2.4 + r();
      const d = 0.24 + r() * 0.2;
      nuts.push([top.x + Math.cos(a) * d * k, top.y - (0.16 + r() * 0.4) * k, top.z + Math.sin(a) * d * k, (0.145 + r() * 0.035) * k, r()]);
    }
  });
  const meshes = kinds.map((g, i) => {
    const m = new THREE.InstancedMesh(g, mat, Math.max(1, slots[i].length));
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false;
    group.add(m);
    return m;
  });
  const ng = new THREE.SphereGeometry(1, 28, 20);
  const np = ng.attributes.position;
  for (let i = 0; i < np.count; i++) { // three soft ridges, pointed below
    const a = Math.atan2(np.getZ(i), np.getX(i)), y = np.getY(i);
    const w = (1 + 0.055 * Math.cos(a * 3)) * (1 - 0.1 * y);
    np.setXYZ(i, np.getX(i) * w, y * 1.22, np.getZ(i) * w);
  }
  ng.computeVertexNormals();
  const nm = new THREE.InstancedMesh(ng, std({ color: '#ffffff', roughness: 0.42 }), nuts.length);
  const c = new THREE.Color();
  const e = new THREE.Euler(), qn = new THREE.Quaternion(), mm = new THREE.Matrix4();
  nuts.forEach(([x, y, z, s, k], i) => {
    mm.compose(V(x, y, z), qn.setFromEuler(e.set((k - 0.5) * 0.8, k * 6, (0.5 - k) * 0.7)), V(s, s, s));
    nm.setMatrixAt(i, mm);
    nm.setColorAt(i, c.set(['#7d8a2c', '#97953a', '#6d7f2a', '#a88a3c'][Math.floor(k * 4)]));
  });
  nm.castShadow = nm.receiveShadow = true;
  nm.frustumCulled = false;
  group.add(nm);
  const q1 = new THREE.Quaternion(), s1 = V(1, 1, 1);
  group.userData.update = (time) => slots.forEach((list, k) => {
    list.forEach((f, i) => {
      const sway = Math.sin(time * 0.9 + f.ph) * 0.035 + Math.sin(time * 0.53 + f.p.x) * 0.02;
      e.set(f.roll + sway, -f.a + sway * 0.6, f.e + sway, 'YZX');
      mm.compose(f.p, q1.setFromEuler(e), s1.setScalar(f.k));
      meshes[k].setMatrixAt(i, mm);
    });
    meshes[k].instanceMatrix.needsUpdate = true;
  });
  return group;
}

/* ------------------------------------------------------------------ Coconut husk */
/** Coir painted strand by strand. `long`: strands run along v. */
export function coirMaps({ size = 1024, base = '#7a4d28', tones = ['#a06a38', '#c08a50', '#8a5529', '#5a3417', '#d3a468', '#432510'], count = 15000, wave = 14 } = {}) {
  const r = rng(8);
  const [c, g] = canvas(size, size);
  const [b, h] = canvas(size, size);
  g.fillStyle = base;
  g.fillRect(0, 0, size, size);
  h.fillStyle = '#555';
  h.fillRect(0, 0, size, size);
  for (let i = 0; i < count; i++) {
    const x = r() * size, y = r() * size - size * 0.1, l = size * (0.05 + r() * 0.3), k = (r() - 0.5) * wave * 2;
    const w = 0.7 + r() * r() * 3.4;
    const v = Math.floor(90 + (i / count) * 120 + r() * 45);
    for (const [q, s] of [[g, tones[Math.floor(r() * tones.length)]], [h, `rgb(${v},${v},${v})`]]) {
      q.strokeStyle = s;
      q.globalAlpha = q === g ? 0.35 + (i / count) * 0.5 : 0.8;
      q.lineWidth = w;
      q.beginPath();
      q.moveTo(x, y);
      q.quadraticCurveTo(x + k, y + l * 0.5, x + k * 0.3, y + l);
      q.stroke();
    }
  }
  const tex = (cv, srgb) => {
    const t = new THREE.CanvasTexture(cv);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
  };
  return { map: tex(c, true), bump: tex(b) };
}

const husk = (lat, lon, k) => { // lat 0 (bottom) .. pi (top); the nut is longer than wide, with three ridges
  const w = Math.sin(lat) * (1 + 0.07 * Math.cos(lon * 3 + 0.4)) * k;
  const y = -Math.cos(lat) * (1.28 - 0.08 * Math.cos(lat)) * (k * 0.96 + 0.04);
  return V(Math.cos(lon) * w, y, Math.sin(lon) * w);
};
/** Part of a husk: outer skin and thick fibrous inside, between two longitudes. */
export function huskPiece(from, to, seed = 1, thick = 0.33) {
  const r = rng(seed * 97 + 5);
  const A = 36, B = 40;
  const ph = r() * 9;
  const jag = (u) => 0.05 * Math.sin(u * 23 + ph) + 0.035 * Math.sin(u * 51 + ph * 2); // torn edges
  const grid = (fn, su, sv) => {
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= A; i++) for (let j = 0; j <= B; j++) {
      const p = fn(i / A, j / B);
      pos.push(p.x, p.y, p.z);
      uv.push((j / B) * su, (i / A) * sv);
    }
    for (let i = 0; i < A; i++) for (let j = 0; j < B; j++) { const a = i * (B + 1) + j; idx.push(a, a + B + 1, a + 1, a + 1, a + B + 1, a + B + 2); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };
  const lon = (u, v) => { const s = Math.sin(u * Math.PI); return lerp(from + jag(u) * s, to - jag(u + 0.37) * s, v); };
  const lat = (u) => 0.03 + u * (Math.PI - 0.06);
  const n1 = (u, v) => 0.012 * Math.sin(u * 17 + v * 9 + ph) + 0.008 * Math.sin(u * 39 - v * 21);
  const outer = grid((u, v) => husk(lat(u), lon(u, v), 1 + n1(u, v)), 1.4, 1.2);
  const inner = grid((u, v) => husk(lat(u), lon(u, v), 1 - thick + n1(u, v) * 3 + 0.03 * Math.sin(v * 44 + u * 5) * Math.sin(u * 3.1)), 1.6, 1.2);
  const cuts = [0, 1].map((e) => grid((u, v) => husk(lat(u), lon(u, e) + (e ? -1 : 1) * 0.02 * Math.sin(v * 31 + u * 40), lerp(1 + n1(u, e), 1 - thick, v)), 0.5, 1.2));
  return { outer, inside: mergeGeometries([inner, ...cuts]) };
}
export const huskPoint = husk;

/** A bent hair, one unit long, along y. */
export const hairGeometry = (bend = 0.16, sides = 4) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0, -0.5, 0), V(bend, -0.18, bend * 0.4), V(bend * 0.7, 0.2, -bend * 0.5), V(-bend * 0.3, 0.5, 0)]), 9, 0.5, sides);
/** An angular crumb of pith. */
export function crumbGeometry(seed = 3) {
  const r = rng(seed);
  const g = new THREE.IcosahedronGeometry(0.5, 1);
  const p = g.attributes.position;
  const seen = new Map();
  for (let i = 0; i < p.count; i++) {
    const k = [p.getX(i), p.getY(i), p.getZ(i)].map((q) => q.toFixed(3)).join();
    if (!seen.has(k)) seen.set(k, 0.62 + r() * 0.6);
    const s = seen.get(k);
    p.setXYZ(i, p.getX(i) * s, p.getY(i) * s * 0.8, p.getZ(i) * s);
  }
  g.computeVertexNormals();
  return g;
}
export const PITH = ['#5a3a22', '#6e492c', '#463020', '#7f5836', '#3a2416', '#8d6540'];
export const FIBRE = ['#b98a50', '#a06d38', '#cfa468', '#8b5a2c', '#d9b67c', '#754821'];
/** Instanced things with a colour each. place(i) fills a matrix through set(i, pos, euler, scaleXYZ). */
export function swarm(geometry, count, tones, { roughness = 1, seed = 5, bright = 1 } = {}) {
  const m = new THREE.InstancedMesh(geometry, std({ color: '#ffffff', roughness }), count);
  const c = new THREE.Color();
  const r = rng(seed);
  for (let i = 0; i < count; i++) m.setColorAt(i, c.set(tones[Math.floor(r() * tones.length)]).multiplyScalar((0.75 + r() * 0.5) * bright));
  m.castShadow = m.receiveShadow = true;
  m.frustumCulled = false;
  const M4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = V(0, 0, 0), s = V(1, 1, 1);
  m.userData.set = (i, x, y, z, rx, ry, rz, sx, sy = sx, sz = sx) => m.setMatrixAt(i, M4.compose(p.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), s.set(sx, sy, sz)));
  return m;
}
