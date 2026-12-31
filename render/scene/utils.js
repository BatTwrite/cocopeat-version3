import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
export { track, rng } from './curve.js';

export const clamp01 = (x) => Math.min(1, Math.max(0, x));
export const lerp = (a, b, k) => a + (b - a) * k;
/** Linear 0→1 between a and b. */
export const seg = (a, b, x) => clamp01((x - a) / (b - a));
/** Smooth 0→1 between a and b (zero velocity at both ends). */
export const ss = (a, b, x) => {
  const k = seg(a, b, x);
  return k * k * k * (k * (k * 6 - 15) + 10);
};

/**
 * A box with softened edges. Bevel faces reuse the corner points, so the light rolls
 * round the edge. `aE` carries the distance to the face border in metres, which the
 * paint shader uses for edge wear.
 */
export function softBox(w, h, d, bevel) {
  const min = Math.min(w, h, d);
  const b = bevel ?? Math.min(Math.max(min * 0.09, 0.003), 0.05, min * 0.3);
  const H = [w / 2, h / 2, d / 2];
  const pos = [];
  const nor = [];
  const uv = [];
  const aE = [];
  const idx = [];
  const id = (ax, sx, sy, sz) => ax * 8 + (sx > 0 ? 4 : 0) + (sy > 0 ? 2 : 0) + (sz > 0 ? 1 : 0);
  for (let ax = 0; ax < 3; ax++)
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      const s = [sx, sy, sz];
      const p = s.map((q, i) => q * (H[i] - (i === ax ? 0 : b)));
      const n = [0, 0, 0];
      n[ax] = s[ax];
      const [u, v] = [[2, 1], [0, 2], [0, 1]][ax];
      pos.push(...p);
      nor.push(...n);
      const [fu, fv] = [[-s[ax], 1], [1, -s[ax]], [s[ax], 1]][ax]; // print reads the right way round on every face
      uv.push(s[u] * fu * 0.5 + 0.5, s[v] * fv * 0.5 + 0.5);
      aE.push(s[u] * H[u], s[v] * H[v], H[u], H[v]);
    }
  const P = (i) => new THREE.Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
  const tri = (a, c, e) => {
    const A = P(a);
    const n = P(c).sub(A).cross(P(e).sub(A));
    if (n.dot(A.add(P(c)).add(P(e))) < 0) idx.push(a, e, c);
    else idx.push(a, c, e);
  };
  const quad = (a, c, e, f) => (tri(a, c, e), tri(a, e, f));
  for (const s of [-1, 1]) {
    quad(id(0, s, -1, -1), id(0, s, 1, -1), id(0, s, 1, 1), id(0, s, -1, 1));
    quad(id(1, -1, s, -1), id(1, 1, s, -1), id(1, 1, s, 1), id(1, -1, s, 1));
    quad(id(2, -1, -1, s), id(2, 1, -1, s), id(2, 1, 1, s), id(2, -1, 1, s));
    for (const q of [-1, 1]) {
      quad(id(0, s, q, -1), id(0, s, q, 1), id(1, s, q, 1), id(1, s, q, -1));
      quad(id(0, s, -1, q), id(0, s, 1, q), id(2, s, 1, q), id(2, s, -1, q));
      quad(id(1, -1, s, q), id(1, 1, s, q), id(2, 1, s, q), id(2, -1, s, q));
      for (const z of [-1, 1]) tri(id(0, s, q, z), id(1, s, q, z), id(2, s, q, z));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aE', new THREE.Float32BufferAttribute(aE, 4));
  g.setIndex(idx);
  return g;
}
function softCyl(r, r2, h, seg) {
  const g = new THREE.CylinderGeometry(r, r2, h, seg);
  const { position: p, normal: n } = g.attributes;
  const e = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) {
    const cap = Math.abs(n.getY(i)) > 0.99;
    e.set(cap ? [0, 0, 9, 9] : [0, p.getY(i), 9, h / 2], i * 4);
  }
  g.setAttribute('aE', new THREE.BufferAttribute(e, 4));
  return g;
}

/**
 * Collects many small static parts and merges them into one mesh per material,
 * so a detailed machine costs a handful of draw calls instead of hundreds.
 */
export class Kit {
  constructor() {
    this.parts = new Map();
    this.prints = []; // footprints, for the baked contact shadows
  }
  add(geo, mat, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1]) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const name of Object.keys(g.attributes)) {
      if (!['position', 'normal', 'uv', 'aE'].includes(name)) g.deleteAttribute(name);
    }
    if (!g.attributes.aE) g.setAttribute('aE', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 4), 4));
    g.applyMatrix4(
      new THREE.Matrix4().compose(
        new THREE.Vector3(...pos),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)),
        new THREE.Vector3(...scale)
      )
    );
    g.computeBoundingBox();
    const { min, max } = g.boundingBox;
    this.prints.push([min.x, min.z, max.x, max.z, min.y, max.y]);
    if (!this.parts.has(mat)) this.parts.set(mat, []);
    this.parts.get(mat).push(g);
    return this;
  }
  box(mat, w, h, d, pos, rot) {
    const g = softBox(w, h, d);
    if (mat.name === 'hazard') {
      // Stripes keep their real size whatever the plate
      const { uv, aE } = g.attributes;
      const tile = Math.max(0.2, [w, h, d].sort((p, q) => p - q)[1] * 0.9);
      for (let i = 0; i < uv.count; i++) uv.setXY(i, aE.getX(i) / tile, aE.getY(i) / tile);
    }
    return this.add(g, mat, pos, rot);
  }
  cyl(mat, r, h, pos, rot, seg = 20, r2 = r) {
    return this.add(softCyl(r, r2, h, seg), mat, pos, rot);
  }
  /** A round bar between two points. */
  bar(mat, a, b, r, seg = 10) {
    const A = new THREE.Vector3(...a);
    const B = new THREE.Vector3(...b);
    const g = softCyl(r, r, A.distanceTo(B), seg);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()));
    const m = A.add(B).multiplyScalar(0.5);
    return this.add(g, mat, m.toArray());
  }
  /** A square beam between two points. */
  beam(mat, a, b, w, h = w) {
    const A = new THREE.Vector3(...a);
    const B = new THREE.Vector3(...b);
    const g = softBox(w, h, A.distanceTo(B));
    const m = new THREE.Matrix4().lookAt(B, A, Math.abs(B.y - A.y) > 0.98 * A.distanceTo(B) ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0));
    g.applyMatrix4(m);
    return this.add(g, mat, A.add(B).multiplyScalar(0.5).toArray());
  }
  tube(mat, pts, r) {
    const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    return this.add(new THREE.TubeGeometry(c, 28, r, 8), mat);
  }
  build({ cast = true, receive = true } = {}) {
    const group = new THREE.Group();
    for (const [mat, geos] of this.parts) {
      const mesh = new THREE.Mesh(mergeGeometries(geos), mat);
      mesh.castShadow = cast && !mat.transparent;
      mesh.receiveShadow = receive;
      group.add(mesh);
      geos.forEach((g) => g.dispose());
    }
    return group;
  }
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
export function setInstance(mesh, i, x, y, z, ry = 0, sx = 1, sy = sx, sz = sx, rx = 0, rz = 0) {
  _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz));
  mesh.setMatrixAt(i, _m);
}
