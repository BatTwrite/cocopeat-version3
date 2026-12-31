import * as THREE from 'three';
import { Kit, rng, ss, seg, lerp, setInstance, softBox, track, clamp01 } from './utils.js';
import { canvas, HEAD } from './paint.js';
import { tex } from './textures.js';
import { TUNE } from './tune.js';
import { blockGeometry, bakeContact, contactBlob, puffs, pallet, cartonLoad, blockLoad, loadSlot, forklift, cage, driveUnit } from './props.js';

export const BLOCK = TUNE.block.size;
export const HOPPER = new THREE.Vector3(-2.2, 3.1, 0);
export const PRESS = new THREE.Vector3(3, 1, 0); // table top under the ram
export const FILM_X = 8.9; // film goes round the block here
export const LABEL_X = 10.5; // printed band goes on here
const BELT_END = 12.75;
const PICK = 12.2; // the gantry lifts a pack off the belt here
export const SEAL_X = 11.77; // the sealing bar comes down here
const PITCH = 1.62; // spacing of the blocks on the belt
export const PALLET = new THREE.Vector3(14.2, 0.012, 0); // and stacks it here. The forklift takes over from this spot
const GAP = 0.13; // half the break in the conveyor that lets the film pass under a block

/*
 * The press cycle, in film time. Everything up to `gate` happens behind closed panels:
 * feed, compress, hold, retract, open the outlet, push the block out upright, lay it flat.
 */
export const CYCLE = { fill: [1.02, 1.22], ram: [1.2, 1.46], hold: 1.56, up: 1.7, gate: [1.6, 1.69], eject: [1.69, 1.84], lay: [1.935, 1.992] };

/** Where the hero block sits along the line for a film time t. Past PICK it is on its way to the pallet. */
export const blockX = track([[CYCLE.eject[0], 3.2], [CYCLE.eject[1], 4.5], [1.97, 4.8], [2.1, 5.5], [2.25, 6.7], [2.4, 8.12], [2.44, 8.5], [2.5, 8.54], [2.56, 9.3], [2.7, 10.65], [2.8, 11.6], [2.88, 12.3], [2.97, 13.15], [3.1, 13.4]]);

/* Instanced grains whose motion is computed on the GPU from a few uniforms. */
function grainMaterial(base, uniforms, body) {
  const m = base.clone();
  // Same callback source for every variant, so the program cache needs the body as its key.
  m.customProgramCacheKey = () => body;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec4 aSeed; attribute vec3 aA; attribute vec3 aB; attribute float aSize;
        varying float vTint;
        uniform float uTime, uA, uB, uC;
        mat3 rotSeed(vec4 s, float spin){
          float a = s.x*6.283 + spin, b = s.y*6.283 + spin*.7;
          float ca=cos(a), sa=sin(a), cb=cos(b), sb=sin(b);
          return mat3(ca,0.,-sa, 0.,1.,0., sa,0.,ca) * mat3(1.,0.,0., 0.,cb,sb, 0.,-sb,cb);
        }`
      )
      .replace(
        '#include <beginnormal_vertex>',
        `vec3 gPos = vec3(0.); float gScale = 1.; float gSpin = 0.;
        ${body}
        mat3 gRot = rotSeed(aSeed, gSpin);
        vTint = aSeed.w;
        vec3 objectNormal = gRot * normal;`
      )
      .replace('#include <begin_vertex>', 'vec3 transformed = gRot * (position * aSize * gScale) + gPos;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vTint;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float tq = fract(vTint*7.3);
        diffuseColor.rgb *= mix(vec3(.022,.012,.007), vec3(.15,.085,.046), vTint) * (tq > .82 ? vec3(1.75,1.5,1.2) : tq > .62 ? vec3(1.3,.8,.62) : vec3(1.));`
      );
  };
  return m;
}

function grains(n, mat, fill, shape = [1.15, 0.6, 0.75]) {
  const count = Math.round(n);
  const src = new THREE.OctahedronGeometry(1, 0);
  src.scale(...shape);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', src.getAttribute('position'));
  g.setAttribute('normal', src.getAttribute('normal'));
  const seed = new Float32Array(count * 4);
  const a = new Float32Array(count * 3);
  const b = new Float32Array(count * 3);
  const size = new Float32Array(count);
  const r = rng(count + 3);
  for (let i = 0; i < count; i++) {
    seed.set([r(), r(), r(), r()], i * 4);
    const o = fill(r, i);
    a.set(o.a, i * 3);
    b.set(o.b || [0, 0, 0], i * 3);
    size[i] = o.size;
  }
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
  g.setAttribute('aA', new THREE.InstancedBufferAttribute(a, 3));
  g.setAttribute('aB', new THREE.InstancedBufferAttribute(b, 3));
  g.setAttribute('aSize', new THREE.InstancedBufferAttribute(size, 1));
  g.instanceCount = count;
  const mesh = new THREE.Mesh(g, mat);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.layers.set(1); // too fine to matter in the floor reflection
  return mesh;
}
const FIBRE = [7, 0.16, 0.2]; // long thin coir hairs

/* A lumpy dome, used for the hopper charge and the loose pile. */
function lumpyDome(mat, profile, seed) {
  const g = new THREE.SphereGeometry(1, 72, 34, 0, Math.PI * 2, 0, Math.PI / 2);
  const p = g.attributes.position;
  const r = rng(seed);
  const ph = Array.from({ length: 6 }, () => r() * 6);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const rad = Math.min(1, Math.hypot(x, z));
    const n = 0.05 * Math.sin(x * 9 + ph[0]) * Math.cos(z * 8 + ph[1]) + 0.03 * Math.sin(x * 19 + ph[2]) * Math.sin(z * 21 + ph[3]) + Math.sin(x * 61 + z * 47 + ph[4]) * Math.sin(z * 71 - x * 39 + ph[5]) * 0.011;
    p.setY(i, Math.max(0, profile(rad) + n * (1 - rad * 0.6)));
  }
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  m.castShadow = m.receiveShadow = true;
  return m;
}

export function createFactory(M, { low }) {
  // Three sets: the press hall, the packing hall, and the line that runs through both
  const press = new THREE.Group();
  const hall = new THREE.Group();
  const line = new THREE.Group();
  const group = press;

  /* ---------- Press hall ---------- */
  const b = new Kit();
  b.add(new THREE.PlaneGeometry(31, 38), M.floor, [-6.7, 0.012, 7], [-Math.PI / 2, 0, 0]);
  b.box(M.wall, 31, 4.6, 0.3, [-6.7, 2.3, -9]);
  b.box(M.wall, 31, 1.6, 0.3, [-6.7, 8.1, -9]);
  b.box(M.wall, 0.3, 9, 18, [-22, 4.5, 0]);
  b.box(M.window, 31, 2.7, 0.1, [-6.7, 5.95, -9.1]);
  // Partition to the packing hall, with a hatch for the conveyor
  const WALL = 8.4;
  b.box(M.wall, 0.22, 9, 8.2, [WALL, 4.5, -4.85]);
  b.box(M.wall, 0.22, 9, 3.4, [WALL, 4.5, 2.45]);
  b.box(M.wall, 0.22, 7.2, 1.5, [WALL, 5.4, 0]);
  for (const s of [-1, 1]) b.box(M.safety, 0.26, 1.9, 0.07, [WALL, 0.95, s * 0.74]);
  b.box(M.safety, 0.26, 0.07, 1.55, [WALL, 1.85, 0]);
  for (let i = 0; i < 9; i++) b.box(M.rubber, 0.02, 0.42, 0.13, [WALL - 0.02, 1.62, -0.56 + i * 0.14]);
  for (let x = -21; x <= 8; x += 1.5) b.box(M.column, 0.07, 2.7, 0.12, [x, 5.95, -8.95]);
  b.box(M.column, 31, 0.08, 0.14, [-6.7, 5.95, -8.93]);
  for (let x = -22; x <= 8; x += 0.75) b.box(M.column, 0.05, 4.4, 0.05, [x, 2.3, -8.83]);
  for (let x = -21; x < 8; x += 6) {
    b.box(M.column, 0.42, 9, 0.42, [x, 4.5, -8.4]);
    b.beam(M.column, [x, 8.7, -8.4], [x, 8.7, 9], 0.25, 0.4);
    b.beam(M.column, [x, 7.6, -8.4], [x, 7.6, 9], 0.14, 0.18);
    for (let z = -8; z < 9; z += 2) b.beam(M.column, [x, 7.6, z], [x, 8.7, z + 1], 0.09);
  }
  // What every works hall has along its wall: ducts, cable trays, pipes, cabinets, lamps, an extinguisher
  for (let x = -21; x < 7; x += 2.4) {
    b.cyl(M.steel2, 0.34, 2.36, [x + 1.2, 7.1, -8.1], [0, 0, Math.PI / 2], 30);
    b.cyl(M.steel, 0.37, 0.05, [x, 7.1, -8.1], [0, 0, Math.PI / 2], 30);
  }
  b.box(M.steel2, 29, 0.05, 0.36, [-6.7, 4.42, -8.55]);
  for (const z of [-8.37, -8.73]) b.box(M.steel2, 29, 0.1, 0.02, [-6.7, 4.45, z]);
  for (let i = 0; i < 5; i++) b.cyl(M.rubber, 0.028, 29, [-6.7, 4.47, -8.67 + i * 0.06], [0, 0, Math.PI / 2], 8);
  for (const [y, m] of [[3.7, M.green], [3.5, M.steel]]) b.cyl(m, 0.05, 29, [-6.7, y, -8.62], [0, 0, Math.PI / 2], 16);
  for (let x = -20; x < 8; x += 3) for (const y of [3.7, 3.5]) b.box(M.dark, 0.05, 0.13, 0.16, [x, y, -8.68]);
  for (const x of [-16.5, -4.8, 0.1]) {
    b.add(softBox(1.0, 2.1, 0.42, 0.02), M.column, [x, 1.1, -8.5]);
    b.box(M.dark, 0.012, 1.96, 0.012, [x, 1.1, -8.285]);
    for (const s of [-1, 1]) b.cyl(M.dark, 0.02, 0.12, [x + s * 0.09, 1.15, -8.27], undefined, 10);
    for (let i = 0; i < 6; i++) b.box(M.dark, 0.3, 0.015, 0.012, [x - 0.25, 1.75 + i * 0.03, -8.283]);
    b.cyl(M.steel, 0.045, 2.3, [x + 0.3, 3.28, -8.55], undefined, 12);
  }
  b.cyl(M.red, 0.09, 0.5, [-2.2, 1.0, -8.55], undefined, 20);
  b.cyl(M.dark, 0.03, 0.1, [-2.2, 1.3, -8.55], undefined, 10);
  for (let x = -18; x < 8; x += 6) for (const z of [-5, 1]) {
    b.cyl(M.steel2, 0.42, 0.32, [x, 7.0, z], undefined, 28, 0.16);
    b.cyl(M.lampWhite, 0.36, 0.03, [x, 6.85, z], undefined, 28);
    b.bar(M.dark, [x, 7.15, z], [x, 8.6, z], 0.012, 6);
  }
  for (const z of [-3.4, 3.2]) b.add(new THREE.PlaneGeometry(27, 0.1).rotateX(-Math.PI / 2), M.lineY, [-6, 0.02, z]);
  const building = b.build({ cast: false });
  group.add(building);

  /* ---------- Pallets of bare pressed blocks, in the background ---------- */
  const pk = new Kit();
  const RAW = [[-11, -6, 6], [1.2, -6.4, 6], [3.4, -6.2, 5], [5.7, -6.5, 6], [-13.4, -5.4, 6], [-8.8, -6.3, 4]];
  const stackGeo = blockGeometry({ w: 0.48, h: 0.24, d: 0.48 }, { n: 5, r: 0.018, uneven: 0.006, chips: 0 });
  const stack = new THREE.InstancedMesh(stackGeo, M.block, RAW.reduce((n, q) => n + q[2] * 9, 0));
  stack.castShadow = stack.receiveShadow = true;
  {
    const r = rng(23);
    const tint = new THREE.Color();
    let n = 0;
    for (const [px, pz, rows] of RAW) {
      pallet(pk, M, px, 0, pz);
      for (let y = 0; y < rows; y++)
        for (let i = -1; i < 2; i++)
          for (let j = -1; j < 2; j++) {
            setInstance(stack, n, px + i * 0.5 + (r() - 0.5) * 0.02, 0.325 + y * 0.243, pz + j * 0.5 + (r() - 0.5) * 0.02, ((r() * 4) | 0) * Math.PI / 2 + (r() - 0.5) * 0.03);
            const v = 0.78 + r() * 0.4;
            stack.setColorAt(n++, tint.setRGB(v * 1.04, v, v * 0.95));
          }
    }
  }
  group.add(pk.build(), stack);

  /* ---------- The block press ---------- */
  const k = new Kit();
  // Base channels
  for (const z of [-0.95, 0.95]) k.box(M.paint, 9.8, 0.2, 0.18, [-1.1, 0.12, z]);
  for (let x = -5.8; x < 4; x += 1.6) k.box(M.paint, 0.16, 0.16, 1.9, [x, 0.12, 0]);
  // Compression channel under the hopper, towards the ram
  k.box(M.paint, 4.9, 0.72, 0.86, [0, 1.35, 0]);
  k.box(M.steel, 4.9, 0.05, 0.94, [0, 1.73, 0]);
  k.box(M.paintDark, 5, 0.12, 0.98, [0, 0.94, 0]);
  // Hexagonal yokes with angled hydraulic cylinders
  const yoke = (() => {
    const hex = (R) => {
      const s = new THREE.Path();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * R, Math.sin(a) * R * 0.94);
      }
      s.closePath();
      return s;
    };
    const s = new THREE.Shape(hex(1.18).getPoints());
    s.holes.push(hex(0.86));
    return new THREE.ExtrudeGeometry(s, { depth: 0.13, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 1 });
  })();
  for (let i = 0; i < 4; i++) {
    const x = -0.75 + i * 0.72;
    k.add(yoke, M.paint, [x, 1.3, 0], [0, Math.PI / 2, 0]);
    for (const side of [-1, 1]) {
      const dir = [0, 0.72, 0.69 * side];
      const at = (d) => [x + 0.36, 1.45 + dir[1] * d, dir[2] * d];
      k.bar(M.paint, at(0.5), at(1.12), 0.17, 22);
      k.bar(M.steel, at(1.1), at(1.17), 0.21, 22);
      k.bar(M.steel, at(0.3), at(0.55), 0.09, 14);
      if (side > 0)
        k.tube(M.rubber, [at(1.17), [x + 0.42, 2.55, 0.95], [x + 0.6, 2.1, 1.3], [x + 0.62, 1.2, 1.12]], 0.028);
    }
  }
  // Hopper: tapered stainless funnel with a rolled rim, on legs
  const HX = HOPPER.x;
  const funnel = new THREE.CylinderGeometry(1.46, 0.6, 1.35, 4, 1, true);
  funnel.rotateY(Math.PI / 4);
  k.add(funnel, M.steel2, [HX, 2.52, 0]);
  for (const s of [-1, 1]) {
    k.bar(M.steel, [HX - 1.06, 3.23, s * 1.05], [HX + 1.06, 3.23, s * 1.05], 0.045, 18); // rolled rim
    k.bar(M.steel, [HX + s * 1.05, 3.23, -1.06], [HX + s * 1.05, 3.23, 1.06], 0.045, 18);
    k.box(M.steel, 2.12, 0.1, 0.02, [HX, 3.17, s * 1.065]);
    k.box(M.steel, 0.02, 0.1, 2.12, [HX + s * 1.065, 3.17, 0]);
    for (const q of [-0.66, 0, 0.66]) { // folded stiffeners down the plates, weld seams at the corners
      k.beam(M.steel, [HX + q, 3.12, s * 1.03], [HX + q * 0.45, 1.98, s * 0.46], 0.03, 0.045);
      k.beam(M.steel, [HX + s * 1.03, 3.12, q], [HX + s * 0.46, 1.98, q * 0.45], 0.045, 0.03);
    }
    for (const q of [-1, 1]) k.bar(M.steel, [HX + s * 1.035, 3.18, q * 1.035], [HX + s * 0.43, 1.86, q * 0.43], 0.014, 8);
    k.beam(M.steel, [HX - 0.78, 2.6, s * 0.79], [HX + 0.78, 2.6, s * 0.79], 0.05, 0.06);
  }
  k.box(M.steel, 0.92, 0.3, 0.92, [HX, 1.82, 0]);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    k.beam(M.paint, [HX + sx * 0.95, 0.1, sz * 0.95], [HX + sx * 0.8, 2.75, sz * 0.8], 0.1);
    k.box(M.paint, 0.26, 0.03, 0.26, [HX + sx * 0.95, 0.03, sz * 0.95]); // foot plate, bolted down
    for (const q of [-0.09, 0.09]) k.cyl(M.steel, 0.018, 0.05, [HX + sx * 0.95 + q, 0.06, sz * 0.95 + q], undefined, 6);
    if (sx > 0) k.beam(M.paint, [HX - 0.93, 0.45, sz * 0.93], [HX + 0.93, 0.45, sz * 0.93], 0.06);
  }
  // Power pack: tank, motor, pump and pipework
  k.add(softBox(1.9, 1.35, 1.5, 0.035), M.paint, [-5.3, 0.9, -0.1]);
  k.cyl(M.green, 0.34, 0.95, [-5.35, 1.95, -0.1], [0, 0, Math.PI / 2], 26);
  for (let i = 0; i < 9; i++) k.cyl(M.green, 0.37, 0.03, [-5.7 + i * 0.09, 1.95, -0.1], [0, 0, Math.PI / 2], 26);
  k.cyl(M.steel, 0.14, 0.5, [-4.7, 1.95, -0.1], [0, 0, Math.PI / 2]);
  k.cyl(M.paint, 0.19, 1.6, [-3.7, 1.32, 0], [0, 0, Math.PI / 2], 24);
  k.cyl(M.steel, 0.25, 0.08, [-4.5, 1.32, 0], [0, 0, Math.PI / 2], 24);
  k.cyl(M.steel, 0.25, 0.08, [-2.9, 1.32, 0], [0, 0, Math.PI / 2], 24);
  for (let i = 0; i < 3; i++)
    k.tube(M.rubber, [[-4.7, 1.75 + i * 0.1, 0.35], [-4.1, 2.35 + i * 0.1, 0.75], [-3.45, 1.9 + i * 0.05, 0.85], [-3.1, 1.2, 0.6]], 0.034);
  // Open mesh guard over the pump coupling
  k.cyl(M.steel, 0.06, 0.5, [-4.72, 1.32, 0], [0, 0, Math.PI / 2], 18);
  for (const x of [-4.68, -4.62]) k.cyl(M.steel, 0.15, 0.035, [x, 1.32, 0], [0, 0, Math.PI / 2], 28);
  for (let i = 0; i < 6; i++) k.cyl(M.dark, 0.014, 0.12, [-4.65, 1.32 + Math.sin(i * 1.047) * 0.11, Math.cos(i * 1.047) * 0.11], [0, 0, Math.PI / 2], 6);
  cage(k, M, [-4.66, 1.34, 0], [0.26, 0.44, 0.44]);
  // Control cabinet
  k.add(softBox(0.95, 1.25, 0.34, 0.025), M.paint, [-4.15, 2.15, 1.25]);
  k.box(M.dark, 0.1, 1.6, 0.1, [-4.15, 0.8, 1.2]);
  k.box(M.screen, 0.34, 0.2, 0.02, [-4.32, 2.52, 1.43]);
  k.cyl(M.white, 0.1, 0.03, [-3.88, 2.52, 1.43], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 12; i++)
    k.cyl([M.lampGreen, M.dark, M.lampAmber, M.red][(i * 7) % 4], 0.032, 0.05, [-4.42 + (i % 4) * 0.18, 2.2 - Math.floor(i / 4) * 0.16, 1.43], [Math.PI / 2, 0, 0], 14);

  // Fasteners: rows of hex bolts along the channel, hopper rim, tank and cabinet
  const bolt = (x, y, z, rx = Math.PI / 2, rz = 0, r = 0.026) => {
    k.cyl(M.steel, r * 1.5, 0.008, [x, y, z], [rx, 0, rz], 16);
    k.cyl(M.steel, r, 0.04, [x, y, z], [rx, 0, rz], 6);
  };
  for (let x = -2.3; x <= 2.4; x += 0.24) {
    bolt(x, 1.62, 0.435);
    bolt(x, 1.08, 0.435);
  }
  for (let q = -0.95; q <= 0.96; q += 0.19) {
    bolt(HX + q, 3.2, 1.085, Math.PI / 2, 0, 0.018);
    bolt(HX + 1.085, 3.2, q, 0, Math.PI / 2, 0.018);
  }
  for (let i = 0; i < 4; i++) {
    const x = -0.75 + i * 0.72 + 0.145;
    for (const [y, z] of [[0.5, 0.92], [2.12, 0.92], [1.3, 1.02]]) bolt(x, y, z, 0, Math.PI / 2, 0.03);
  }
  for (const x of [-6.15, -4.45]) for (const y of [0.35, 1.45]) bolt(x, y, 0.66);
  k.box(M.steel, 0.5, 0.3, 0.02, [-5.3, 0.95, 0.66]);
  k.cyl(M.white, 0.09, 0.06, [-5.75, 1.0, 0.68], [Math.PI / 2, 0, 0], 24);
  k.cyl(M.steel, 0.105, 0.04, [-5.75, 1.0, 0.67], [Math.PI / 2, 0, 0], 24);
  k.tube(M.rubber, [[-4.15, 1.5, 1.2], [-4.2, 0.7, 1.05], [-4.6, 0.3, 0.8], [-5, 0.3, 0.6]], 0.022);
  for (let i = 0; i < 4; i++) k.bar(M.steel, [-0.39 + i * 0.72, 1.85, 1.28], [0.33 + i * 0.72, 1.85, 1.28], 0.018);

  // Seams, weld plates and hazard markings
  for (let x = -1.9; x < 2.4; x += 1.05) k.box(M.dark, 0.012, 0.66, 0.012, [x, 1.35, 0.434]);
  for (const s of [-1, 1]) k.box(M.hazard, 0.09, 0.5, 0.02, [PRESS.x + s * 0.68, 0.62, 0.632]);
  k.box(M.white, 0.42, 0.2, 0.012, [1.55, 1.36, 0.437]);
  k.box(M.dark, 0.34, 0.025, 0.016, [1.55, 1.4, 0.437]);
  k.box(M.dark, 0.26, 0.025, 0.016, [1.51, 1.34, 0.437]);
  // Low guard rail, well behind the press and never across the view
  // Welded mesh panels between the posts
  for (let i = 0; i < 5; i++) {
    const x = -2.6 + i * 1.9;
    for (let q = 0.1; q < 1.85; q += 0.1) k.bar(M.dark, [x + q, 0.14, -2.3], [x + q, 1.0, -2.3], 0.0035, 5);
    for (let y = 0.14; y < 1.02; y += 0.1) k.bar(M.dark, [x + 0.05, y, -2.295], [x + 1.85, y, -2.295], 0.0035, 5);
  }
  for (let i = 0; i < 6; i++) {
    const x = -2.6 + i * 1.9;
    k.box(M.safety, 0.07, 1.05, 0.07, [x, 0.53, -2.3]);
    k.box(M.dark, 0.18, 0.015, 0.18, [x, 0.02, -2.3]);
    if (i < 5) for (const y of [0.55, 1.0]) k.bar(M.safety, [x, y, -2.3], [x + 1.9, y, -2.3], 0.028);
  }
  // Signal tower on the cabinet
  k.cyl(M.steel, 0.018, 0.22, [-3.8, 2.88, 1.25]);
  k.cyl(M.lampGreen, 0.042, 0.075, [-3.8, 3.02, 1.25]);
  k.cyl(M.lampBlink, 0.042, 0.075, [-3.8, 3.1, 1.25]);
  k.cyl(M.dark, 0.044, 0.02, [-3.8, 3.15, 1.25]);

  /* Press: table, four guide posts, crosshead beam and main cylinder */
  const P = PRESS;
  const TOP = 5.4;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    k.bar(M.steel, [P.x + sx * 0.66, 0.1, sz * 0.56], [P.x + sx * 0.66, TOP, sz * 0.56], 0.055, 18);
    k.cyl(M.steel, 0.1, 0.1, [P.x + sx * 0.66, TOP + 0.2, sz * 0.56], undefined, 6); // tie-rod nuts
  }
  k.add(softBox(1.7, 0.36, 1.5, 0.035), M.paint, [P.x, TOP, 0]);
  k.cyl(M.paint, 0.3, 1.8, [P.x, TOP + 1.05, 0], undefined, 30);
  k.cyl(M.steel, 0.35, 0.09, [P.x, TOP + 1.95, 0], undefined, 30);
  k.tube(M.rubber, [[P.x - 0.3, TOP + 1.7, 0.1], [P.x - 0.9, TOP + 1.2, 0.3], [P.x - 1.1, 3.2, -0.5], [P.x - 1.15, 1.6, -0.55]], 0.035);
  k.box(M.steel, 1.5, 0.07, 1.3, [P.x, 0.965, 0]);
  k.box(M.paint, 1.5, 0.75, 1.24, [P.x, 0.55, 0]);
  // Operator box: emergency stop on its yellow plate, lamps, start button
  k.add(softBox(0.42, 0.26, 0.07, 0.015), M.column, [P.x + 0.22, 0.68, 0.655]);
  k.cyl(M.safety, 0.078, 0.012, [P.x + 0.31, 0.68, 0.695], [Math.PI / 2, 0, 0], 28);
  k.cyl(M.dark, 0.035, 0.05, [P.x + 0.31, 0.68, 0.715], [Math.PI / 2, 0, 0], 18);
  k.cyl(M.red, 0.056, 0.035, [P.x + 0.31, 0.68, 0.75], [Math.PI / 2, 0, 0], 24);
  k.cyl(M.lampGreen, 0.022, 0.03, [P.x + 0.08, 0.73, 0.7], [Math.PI / 2, 0, 0], 14);
  k.cyl(M.lampAmber, 0.022, 0.03, [P.x + 0.15, 0.73, 0.7], [Math.PI / 2, 0, 0], 14);
  k.cyl(M.lampRed, 0.022, 0.03, [P.x + 0.08, 0.64, 0.7], [Math.PI / 2, 0, 0], 14);
  k.cyl(M.dark, 0.022, 0.03, [P.x + 0.15, 0.64, 0.7], [Math.PI / 2, 0, 0], 14);
  // Pressure gauge
  k.cyl(M.steel, 0.125, 0.05, [P.x - 0.66, 2.62, 0.66], [Math.PI / 2, 0, 0], 28);
  k.cyl(M.white, 0.108, 0.054, [P.x - 0.66, 2.62, 0.662], [Math.PI / 2, 0, 0], 28);
  for (let i = 0; i < 9; i++) {
    const a = -2.2 + i * 0.55;
    k.box(i > 6 ? M.red : M.dark, 0.008, 0.022, 0.004, [P.x - 0.66 + Math.sin(a) * 0.088, 2.62 + Math.cos(a) * 0.088, 0.691], [0, 0, -a]);
  }
  // Weigh hopper on its stand, filled by an inclined screw from the pith channel
  const WX = 1.42;
  const WY = 3.42;
  const weigh = new THREE.CylinderGeometry(0.66, 0.2, 0.75, 4, 1, true).rotateY(Math.PI / 4);
  k.add(weigh, M.steel2, [WX, WY + 0.3, 0]);
  for (const s of [-1, 1]) {
    k.box(M.steel, 0.98, 0.05, 0.05, [WX, WY + 0.68, s * 0.47]);
    k.box(M.steel, 0.05, 0.05, 0.98, [WX + s * 0.47, WY + 0.68, 0]);
    k.box(M.paint, 1.1, 0.09, 0.07, [WX, WY + 0.4, s * 0.52]);
    for (const q of [-1, 1]) {
      k.box(M.paint, 0.08, WY + 0.4, 0.08, [WX + q * 0.5, (WY + 0.4) / 2, s * 1.02]);
      k.cyl(M.steel, 0.045, 0.09, [WX + q * 0.44, WY + 0.48, s * 0.52], undefined, 14); // load cells
      k.beam(M.paint, [WX + q * 0.5, WY + 0.4, s * 1.02], [WX + q * 0.5, WY + 0.4, s * 0.5], 0.07);
    }
  }
  k.box(M.steel, 0.3, 0.16, 0.3, [WX, WY - 0.1, 0]);
  k.box(M.paint, 0.98, 0.05, 0.98, [WX, WY + 0.71, 0]); // lid
  k.beam(M.steel2, [WX, WY - 0.12, 0], [P.x - 0.56, 2.68, 0], 0.32, 0.28); // closed chute into the press
  k.box(M.dark, 0.05, 0.44, 0.42, [P.x - 0.6, 2.72, 0]);
  k.bar(M.paint, [0.5, 1.75, -0.95], [1.22, 4.55, -0.12], 0.13, 22);
  k.cyl(M.green, 0.15, 0.36, [1.27, 4.76, -0.06], [0.27, 0, -0.24], 22);
  k.bar(M.steel2, [1.3, 4.42, -0.1], [WX, WY + 0.85, 0], 0.09, 18);
  // Read-out of the scale
  k.add(softBox(0.52, 0.24, 0.1, 0.02), M.dark, [WX, WY + 0.12, 0.6]);

  // Feed elevator that carries the pith up to the hopper
  const E0 = [-8.6, 0.9, -4.4];
  const E1 = [-2.75, 5.05, -0.28];
  const off = (p, dy, s) => [p[0] - 0.46 * s * 0.57, p[1] + dy, p[2] + 0.46 * s * 0.82];
  for (const s of [-1, 1]) k.beam(M.green, off(E0, 0, s), off(E1, 0, s), 0.07, 0.3);
  k.beam(M.belt, E0, E1, 0.78, 0.06);
  k.beam(M.paintDark, [-6.8, 0, -3.15], [-6.3, 2.4, -2.8], 0.12);
  k.beam(M.paintDark, [-4.6, 0, -2.2], [-4.2, 3.9, -1.35], 0.12);
  k.bar(M.belt, off(E1, 0, -0.86), off(E1, 0, 0.86), 0.17, 28); // head drum
  k.bar(M.steel, off(E1, 0, -1.15), off(E1, 0, 1.15), 0.045, 18);
  for (const s of [-1.08, 1.08]) { // bearing blocks on the frame
    const p = off(E1, 0, s);
    k.add(softBox(0.24, 0.2, 0.07, 0.02), M.housing, p, [0, -0.607, 0]);
    k.cyl(M.steel, 0.07, 0.09, p, [Math.PI / 2, 0, 0.607], 20);
  }
  group.add(k.build());
  const drive = driveUnit(M).build();
  drive.position.set(...E1);
  drive.rotation.y = -0.607; // square to the elevator
  group.add(drive);

  /* Loose pith riding the elevator */
  const lumps = lumpyDome(M.coir, (r) => 0.9 * (1 - r * r), 3);
  const ride = new THREE.InstancedMesh(lumps.geometry, M.coir, 26);
  ride.castShadow = true;
  ride.frustumCulled = false;
  group.add(ride);

  /* ---------- Falling pith (loops with time, so it keeps pouring when you stop) ---------- */
  const uPour = { uTime: { value: 0 }, uA: { value: 1 }, uB: { value: 3 }, uC: { value: 0 } };
  const FALL = `
      float k = fract(aSeed.z + uTime * (.52 + aSeed.x*.16) + uC*2.);
      float top = 5.12; float bottom = uB - .05 + length(aA.xz) * -.35;
      float f = min(k / .9, 1.), b = max(0., (k - .9) / .1);
      gPos = vec3(-2.55 + .35*f + aA.x*(.55+f*.75), mix(top + aA.y, bottom, f*f*.82 + f*.18), aA.z*(.6+f*.7));
      // Landing: a small hop outwards, then it joins the heap
      gPos += vec3(aA.x * b * .9, sin(b * 3.14) * (.03 + aSeed.w * .13) - b * .05, aA.z * b * .9);
      gScale = step(aSeed.y, uA) * smoothstep(0.,.05,k) * (1. - smoothstep(.97,1.,k)*.7);
      gSpin = uTime*(2.+aSeed.w*5.);`;
  const stream = (r, spread) => {
    const a = r() * 6.283;
    const d = Math.pow(r(), 0.75) * spread;
    return [Math.cos(a) * d, r() * 0.1, Math.sin(a) * d];
  };
  const L = TUNE.loose;
  const pour = new THREE.Group();
  pour.add(
    grains(low ? L.pour * L.phone : L.pour, grainMaterial(M.grain, uPour, FALL), (r, i) => ({
      a: stream(r, i % 5 ? 0.32 : 0.46),
      size: (low ? 1.5 : 1) * (i % 60 === 0 ? 0.014 + r() * 0.014 : 0.0035 + r() * r() * 0.01),
    })),
    grains(low ? L.fibres * L.phone : L.fibres, grainMaterial(M.grain, uPour, FALL + '/*f*/'), (r) => ({ a: stream(r, 0.44), size: 0.003 + r() * 0.005 }), FIBRE)
  );
  group.add(pour);
  // Pith that missed: strewn round the hopper, under the conveyor and by the press
  const still = { uTime: { value: 0 }, uA: { value: 0 }, uB: { value: 0 }, uC: { value: 0 } };
  const strewn = (n, list) => grains(n, grainMaterial(M.grain, still, 'gPos = aA; gSpin = 0.; /*floor*/'), (r, i) => {
    const [x, z, w, d, y = 0.016] = list[i % list.length];
    const q = Math.pow(r(), 1.6);
    const an = r() * 6.283;
    return { a: [x + Math.cos(an) * q * w, y, z + Math.sin(an) * q * d], size: 0.003 + r() * r() * 0.011 };
  });
  group.add(strewn(9000, [[HX, 0, 1.7, 1.7], [HX + 0.4, 1.3, 1.6, 0.6], [4.1, 0.3, 1.0, 1.2], [-4.4, -1.4, 2.6, 1.2], [4.4, 0, 0.8, 0.42, 1.0]]));
  // Dust: thrown up where the stream lands, and hanging in the light around it
  const dust = new THREE.Group();
  dust.add(
    puffs(low ? L.dust * L.phone : L.dust, uPour, '#8d6b4c', 0.42, `
      float an = aS.x * 6.283; float rr = .12 + aS.y * .3 + k * .55;
      q = vec3(-2.2 + cos(an) * rr, uB - .45 + k * (.25 + aS.z * .5), sin(an) * rr);
      sz = .25 + k * .85; a = uA * .15 * smoothstep(0., .15, k) * (1. - k);`),
    puffs(low ? 10 : 26, uPour, '#a58a68', 0.09, `
      q = vec3(-2.3 + (aS.x - .5) * 2.4 + sin(uTime * .2 + aS.y * 6.) * .2, 3. + aS.y * 1.9 + k * .5, (aS.z - .5) * 1.8);
      sz = 1.1 + aS.x; a = uA * .05 * sin(k * 3.14);`)
  );
  group.add(dust);

  const charge = lumpyDome(M.coir, (r) => 0.66 * Math.pow(1 - r, 0.82) * (0.9 + 0.1 * r), 8);
  group.add(charge);
  const bed = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), M.coir);
  bed.receiveShadow = true;
  group.add(bed);

  /* ---------- Scale read-out ---------- */
  const [dC, dG] = canvas(256, 96);
  const dT = tex(dC);
  const readout = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.165), new THREE.MeshBasicMaterial({ map: dT, toneMapped: false }));
  readout.position.set(WX, WY + 0.12, 0.652);
  group.add(readout);
  let shownKg = '';
  const showWeight = (kg) => {
    const s = kg.toFixed(2);
    if (s === shownKg) return;
    shownKg = s;
    dG.fillStyle = '#0c1512';
    dG.fillRect(0, 0, 256, 96);
    dG.fillStyle = '#6cf0a4';
    dG.font = `700 66px ${HEAD}`;
    dG.textAlign = 'right';
    dG.fillText(s, 176, 72);
    dG.font = `700 34px ${HEAD}`;
    dG.fillText('kg', 240, 72);
    dT.needsUpdate = true;
  };

  // A little dust breathes out of the panel seams while the pith is squeezed
  const uPuff = { uTime: { value: 0 }, uA: { value: 0 }, uB: { value: 0 }, uC: { value: 0 } };
  const squeeze = puffs(low ? 16 : 48, uPuff, '#8d6b4c', 0.7, `
      float side = floor(aS.x * 3.); float e = aS.y - .5;
      vec3 from = side < 1. ? vec3(e * 1.1, 1.72 * aS.z + .1, .53) : side < 2. ? vec3(.6, 1.7 * aS.z + .1, e * .9) : vec3(e * 1.1, 1.95, .5 * sign(aS.z - .5));
      vec3 dir = side < 1. ? vec3(0., .1, 1.) : side < 2. ? vec3(1., .1, 0.) : vec3(0., 1., .4);
      q = vec3(${P.x.toFixed(2)}, 1., 0.) + from + dir * k * .34 + vec3(0., k * .1, 0.);
      sz = .07 + k * .36; a = uA * .2 * smoothstep(0., .12, k) * (1. - k);`);
  group.add(squeeze);

  /* Ram: platen and plunger go down inside the die, the crosshead stays above it on the posts */
  const REACH = 1.77;
  const HIGH = P.y + 1.75; // platen parked, still inside the housing
  // // platen face to underside of the crosshead
  const ramKit = new Kit();
  ramKit.box(M.steel, BLOCK.w - 0.012, 0.09, BLOCK.d - 0.012, [0, 0.045, 0]);
  ramKit.box(M.column, BLOCK.w - 0.1, REACH - 0.06, BLOCK.d - 0.1, [0, 0.06 + (REACH - 0.06) / 2, 0]);
  for (const x of [-0.18, 0.18]) ramKit.box(M.steel, 0.05, REACH - 0.1, 0.02, [x, REACH / 2 + 0.04, BLOCK.d / 2 - 0.045]);
  ramKit.box(M.paintDark, 1.56, 0.16, 1.3, [0, REACH + 0.08, 0]);
  ramKit.box(M.hazard, 1.3, 0.09, 0.012, [0, REACH + 0.08, 0.656]);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) ramKit.cyl(M.steel, 0.1, 0.26, [sx * 0.66, REACH + 0.08, sz * 0.56], undefined, 20);
  ramKit.cyl(M.steel, 0.2, 0.06, [0, REACH + 0.19, 0], undefined, 24);
  ramKit.cyl(M.steel, 0.13, 2.6, [0, REACH + 1.5, 0], undefined, 26);
  const ram = ramKit.build();
  group.add(ram);
  const needle = new THREE.Group();
  needle.add(new Kit().box(M.red, 0.008, 0.085, 0.006, [0, 0.034, 0]).cyl(M.dark, 0.012, 0.012, [0, 0, 0], [Math.PI / 2, 0, 0], 12).build());
  needle.position.set(P.x - 0.66, 2.62, 0.695);
  group.add(needle);

  /* Housing: closed on every side. Nothing of the pressing shows except the ram going down into it */
  const TOPH = 1.95;
  const HW = 0.57;
  const HD = 0.5;
  const DOOR = { h: BLOCK.w + 0.1, w: BLOCK.d + 0.1 }; // the block comes out standing up
  const mk = new Kit();
  mk.box(M.paint, HW * 2, TOPH, 0.05, [0, TOPH / 2, -HD]);
  mk.box(M.paint, 0.05, TOPH, HD * 2, [-HW, TOPH / 2, 0]);
  mk.box(M.paint, 0.05, TOPH - DOOR.h, HD * 2, [HW, DOOR.h + (TOPH - DOOR.h) / 2, 0]);
  for (const s of [-1, 1]) mk.box(M.paint, 0.05, DOOR.h, HD - DOOR.w / 2, [HW, DOOR.h / 2, s * (HD + DOOR.w / 2) / 2]);
  // Front: two bolted panels with a dark seam, yellow frame, hinges, handle and louvres
  mk.box(M.dark, HW * 2, TOPH, 0.03, [0, TOPH / 2, HD - 0.01]);
  mk.add(softBox(HW * 2 - 0.05, 0.86, 0.05, 0.02), M.paint, [0, 0.47, HD + 0.02]);
  mk.add(softBox(HW * 2 - 0.05, 0.98, 0.05, 0.02), M.paint, [0, 1.42, HD + 0.02]);
  for (const s of [-1, 1]) mk.box(M.safety, 0.05, TOPH, 0.06, [s * HW, TOPH / 2, HD + 0.02]);
  for (const y of [0.02, 0.935, TOPH - 0.02]) mk.box(M.safety, HW * 2, 0.04, 0.06, [0, y, HD + 0.022]);
  for (const y of [0.2, 0.74, 1.15, 1.7]) mk.cyl(M.steel, 0.022, 0.12, [-HW + 0.06, y, HD + 0.06], undefined, 12);
  mk.bar(M.steel, [HW - 0.13, 0.36, HD + 0.09], [HW - 0.13, 0.6, HD + 0.09], 0.014);
  for (let i = 0; i < 7; i++) mk.box(M.dark, 0.46, 0.014, 0.012, [-0.12, 0.3 + i * 0.05, HD + 0.047]);
  mk.box(M.hazard, 0.9, 0.07, 0.012, [0, 0.8, HD + 0.047]);
  for (const x of [-0.46, 0.46]) for (const y of [0.09, 0.86, 1.0, 1.84]) mk.cyl(M.steel, 0.016, 0.02, [x, y, HD + 0.05], [Math.PI / 2, 0, 0], 6);
  // Lid with the collar the ram slides through
  for (const s of [-1, 1]) {
    mk.box(M.paintDark, HW * 2 + 0.06, 0.07, 0.2, [0, TOPH + 0.03, s * 0.41]);
    mk.box(M.paintDark, 0.24, 0.07, 0.72, [s * 0.48, TOPH + 0.03, 0]);
    mk.box(M.steel, 0.78, 0.09, 0.05, [0, TOPH + 0.09, s * 0.335]);
    mk.box(M.steel, 0.05, 0.09, 0.62, [s * 0.365, TOPH + 0.09, 0]);
    mk.tube(M.rubber, [[-0.3, TOPH, s * 0.47], [-0.45, TOPH + 0.35, s * 0.6], [-0.72, TOPH + 0.2, s * 0.7], [-0.78, 0.9, s * 0.66]], 0.024);
  }
  // Doorway: guides for the sliding outlet door, and a dark inside
  for (const s of [-1, 1]) mk.box(M.steel, 0.05, DOOR.h * 2 + 0.05, 0.05, [HW + 0.05, DOOR.h + 0.02, s * (DOOR.w / 2 + 0.03)]);
  mk.box(M.dark, 0.02, TOPH - 0.1, HD * 2 - 0.12, [-HW + 0.05, TOPH / 2, 0]);
  mk.box(M.dark, HW * 2 - 0.12, TOPH - 0.1, 0.02, [0, TOPH / 2, -HD + 0.05]);
  // Display and lamps on the upper panel
  mk.add(softBox(0.56, 0.3, 0.05, 0.015), M.dark, [-0.16, 1.52, HD + 0.055]);
  mk.add(softBox(0.17, 0.5, 0.04, 0.015), M.dark, [0.33, 1.46, HD + 0.055]);
  const mould = mk.build({ receive: true });
  mould.position.copy(P);
  group.add(mould);
  const lamps = ['Green', 'Amber', 'Red'].map((c, i) => {
    const m = M[`lamp${c}`].clone();
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.056, 20, 12).scale(1, 1, 0.5), m);
    l.position.set(0.33, 1.3 + i * 0.16, HD + 0.075);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.1, 20), m); // the same light on the tower on top
    top.position.set(P.x + 0.62, TOP + 0.42 + i * 0.105, 0.6);
    mould.add(l);
    group.add(top);
    return { m, on: m.emissiveIntensity, lit: m.color.clone() };
  });
  const [pC, pG] = canvas(384, 192);
  const pT = tex(pC);
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.25), new THREE.MeshBasicMaterial({ map: pT, toneMapped: false }));
  panel.position.set(-0.16, 1.52, HD + 0.083);
  mould.add(panel);
  let shownP = '';
  const showPress = (word, load) => {
    const key = word + Math.round(load * 40);
    if (key === shownP) return;
    shownP = key;
    pG.fillStyle = '#0c1417';
    pG.fillRect(0, 0, 384, 192);
    pG.fillStyle = '#d9f3ff';
    pG.font = `700 58px ${HEAD}`;
    pG.fillText(word, 26, 78);
    for (let i = 0; i < 16; i++) {
      pG.fillStyle = i / 16 < load ? (i > 12 ? '#ff4b35' : i > 8 ? '#ffb23e' : '#47dc86') : '#24343b';
      pG.fillRect(26 + i * 21, 114, 15, 46);
    }
    pT.needsUpdate = true;
  };
  const gate = new Kit().box(M.steel, 0.035, DOOR.h + 0.03, DOOR.w + 0.04, [0, DOOR.h / 2, 0]).box(M.hazard, 0.012, 0.08, DOOR.w - 0.04, [0.022, 0.1, 0]).box(M.dark, 0.05, 0.03, 0.3, [0.03, DOOR.h * 0.6, 0]).build();
  const pusher = new Kit().box(M.steel, 0.05, BLOCK.w - 0.12, BLOCK.d - 0.06, [-0.03, BLOCK.w / 2, 0]).cyl(M.steel, 0.07, 1.7, [-0.9, BLOCK.h / 2, 0], [0, 0, Math.PI / 2], 22).build();
  group.add(gate, pusher);

  /* ---------- Conveyor + film wrapper ---------- */
  const F = FILM_X;
  const runs = [];
  const makeRun = (a, z, home) => {
    const c = new Kit();
    const len = z - a;
    const cx = (a + z) / 2;
    c.box(M.belt, len, 0.05, 0.92, [cx, 0.965, 0]);
    c.box(M.belt, len, 0.03, 0.86, [cx, 0.76, 0]); // return run
    const beltTop = new THREE.PlaneGeometry(len, 0.92, 1, 1).rotateX(-Math.PI / 2);
    for (let i = 0; i < 4; i++) beltTop.attributes.uv.setX(i, (beltTop.attributes.uv.getX(i) * len) / 0.92);
    const beltMesh = new THREE.Mesh(beltTop, M.beltTop);
    beltMesh.position.set(cx, 0.9965, 0);
    beltMesh.receiveShadow = true;
    home.add(beltMesh);
    for (const s of [-1, 1]) {
      c.box(M.frame, len, 0.2, 0.07, [cx, 0.9, s * 0.52]);
      c.box(M.steel, len, 0.025, 0.09, [cx, 1.01, s * 0.52]);
    }
    // Guide rails on brackets keep the blocks in the middle of the belt
    for (const s of [-1, 1]) {
      c.bar(M.steel, [a + 0.1, 1.1, s * 0.47], [z - 0.1, 1.1, s * 0.47], 0.013, 12);
      for (let x = a + 0.4; x < z; x += 0.95) {
        c.bar(M.steel, [x, 1.1, s * 0.47], [x, 1.1, s * 0.56], 0.009, 8);
        c.box(M.steel, 0.03, 0.2, 0.012, [x, 1.02, s * 0.562]);
        c.cyl(M.dark, 0.014, 0.02, [x, 1.1, s * 0.575], [Math.PI / 2, 0, 0], 6);
      }
      c.box(M.dark, len, 0.03, 0.03, [cx, 0.815, s * 0.56]); // cable duct
    }
    const legs = Math.max(2, Math.round(len / 1.7));
    for (let i = 0; i < legs; i++) {
      const x = lerp(a + 0.35, z - 0.35, i / (legs - 1));
      for (const s of [-1, 1]) {
        c.box(M.frame, 0.1, 0.84, 0.1, [x, 0.42, s * 0.48]);
        c.cyl(M.dark, 0.09, 0.04, [x, 0.02, s * 0.48]);
      }
      c.box(M.frame, 0.08, 0.08, 0.96, [x, 0.3, 0]);
    }
    for (let x = a + 0.3; x < z - 0.1; x += 0.5) for (const s of [-1, 1]) c.cyl(M.steel, 0.018, 0.02, [x, 0.9, s * 0.56], [Math.PI / 2, 0, 0], 10);
    // Rollers that turn with the belt: end drums and the idlers under the return run
    const rolls = [[a + 0.03, 0.905, 0.092, 0.98, 1], [z - 0.03, 0.905, 0.092, 0.98, 1]];
    for (let x = a + 0.8; x < z - 0.3; x += 0.8) {
      rolls.push([x, 0.705, 0.04, 1.1, -1]);
      for (const s of [-1, 1]) c.box(M.dark, 0.09, 0.2, 0.02, [x, 0.76, s * 0.565]);
    }
    const rk = new Kit().cyl(M.steel, 1, 1, [0, 0, 0], [Math.PI / 2, 0, 0], 22);
    for (let i = 0; i < 3; i++) rk.box(M.dark, 0.16, 0.3, 1.02, [Math.cos(i * 2.094) * 0.72, Math.sin(i * 2.094) * 0.72, 0], [0, 0, i * 2.094]);
    const meshes = rk.build().children.map((ch) => {
      const m = new THREE.InstancedMesh(ch.geometry, ch.material, rolls.length);
      m.castShadow = true;
      m.frustumCulled = false;
      home.add(m);
      return m;
    });
    home.add(c.build());
    runs.push({ rolls, meshes });
    return c.prints;
  };
  const prints1 = makeRun(3.85, F - GAP, line);
  const prints2 = makeRun(F + GAP, BELT_END, hall);
  group.add(bakeContact([...b.prints, ...pk.prints, ...k.prints, ...prints1], [-22, -9, 8.3, 4], { res: low ? 512 : 1024, y: 0.018 }));

  /* ---------- Packing hall. Seen from the other side of the belt, so its back wall is at +z ---------- */
  const h = new Kit();
  const X0 = 3.98;
  const X1 = 18.4;
  h.add(new THREE.PlaneGeometry(X1 - X0 + 0.3, 17), M.floorHall, [(X0 + X1) / 2, 0.012, 0.3], [-Math.PI / 2, 0, 0]);
  h.box(M.wallHall, X1 - X0, 7.6, 0.25, [(X0 + X1) / 2, 3.8, 8.4]);
  h.box(M.wallHall, X1 - X0, 7.6, 0.25, [(X0 + X1) / 2, 3.8, -8]);
  h.box(M.paint, X1 - X0, 0.5, 0.04, [(X0 + X1) / 2, 5.3, 8.25]);
  for (const [z, d] of [[-4.4, 7.4], [4.6, 7.6]]) h.box(M.wallHall, 0.2, 7.6, d, [X0, 3.8, z]); // the wall the block comes through
  h.box(M.wallHall, 0.2, 5.7, 1.5, [X0, 4.75, 0.05]);
  for (const s of [-1, 1]) h.box(M.safety, 0.26, 1.9, 0.07, [X0, 0.95, s * 0.72 + 0.03]);
  h.box(M.safety, 0.26, 0.07, 1.5, [X0, 1.88, 0.03]);
  h.box(M.column, 0.1, 2.2, 2.4, [X0 - 1.5, 1.1, 0]); // the passage behind the hatch
  for (const y of [-0.04, 2.05]) h.box(M.column, 1.7, 0.1, 2.4, [X0 - 0.8, y, 0]);
  for (const s of [-1, 1]) h.box(M.column, 1.5, 2.2, 0.1, [X0 - 0.8, 1.1, s * 1.1]);
  for (let i = 0; i < 9; i++) h.box(M.rubber, 0.02, 0.4, 0.13, [X0 - 0.06, 1.66, -0.56 + i * 0.14]);
  // Painted dado round the hall
  for (const [z, d] of [[-4.4, 7.4], [4.6, 7.6]]) h.box(M.paint, 0.03, 1.15, d, [X0 + 0.11, 0.58, z]);
  for (const z of [-7.86, 8.26]) h.box(M.paint, X1 - X0, 1.15, 0.03, [(X0 + X1) / 2, 0.58, z]);
  // Dock doors in the end wall: one open to the daylight, one rolled down
  for (const [z, d] of [[-6.2, 3.6], [5.9, 5.0]]) h.box(M.wallHall, 0.2, 7.6, d, [X1, 3.8, z]);
  h.box(M.wallHall, 0.2, 3.9, 7.8, [X1, 5.65, -0.5]);
  h.box(M.window, 0.05, 3.7, 7.8, [X1 + 0.12, 1.85, -0.5]);
  for (const z of [-4.35, 3.35]) h.box(M.safety, 0.24, 3.7, 0.12, [X1 - 0.02, 1.85, z]);
  h.box(M.dark, 0.3, 0.34, 7.8, [X1 - 0.1, 3.75, -0.5]);
  for (let x = X0 + 1.2; x < X1; x += 3.4) {
    h.box(M.column, 0.26, 7.6, 0.26, [x, 3.8, 8.1]);
    h.beam(M.column, [x, 7.3, 8.1], [x, 7.3, -8], 0.16, 0.34);
  }
  for (const z of [-2.6, 2.6]) for (let x = X0 + 1.6; x < X1 - 1; x += 3.4) {
    h.box(M.lampWhite, 1.9, 0.05, 0.16, [x, 6.6, z]);
    for (const q of [-0.8, 0.8]) h.bar(M.dark, [x + q, 6.6, z], [x + q, 7.3, z], 0.008, 6);
  }
  // Walkway lines
  for (const z of [2.15, 3.0]) h.add(new THREE.PlaneGeometry(X1 - X0 - 1, 0.09).rotateX(-Math.PI / 2), M.lineY, [(X0 + X1) / 2, 0.019, z]);
  // Racking along the wall, loaded with cartons
  const LOADS = [];
  for (let i = 0; i <= 4; i++) for (const z of [6.2, 7.7]) h.box(M.stripe, 0.1, 4.9, 0.1, [X0 + 0.9 + i * 2.2, 2.45, z]);
  for (let i = 0; i < 4; i++) {
    const x = X0 + 2 + i * 2.2;
    for (const y of [1.85, 3.7]) for (const z of [6.2, 7.7]) h.box(M.forklift, 2.1, 0.13, 0.07, [x, y, z]);
    for (const y of [1.85, 3.7]) for (let q = 0; q < 5; q++) h.box(M.wood, 0.36, 0.03, 1.6, [x - 0.8 + q * 0.4, y + 0.08, 6.95]);
    for (const [y, n] of [[0.012, 3], [1.95, 2 + (i % 2)], [3.8, 2]]) if ((i * 7 + n) % 5) LOADS.push([x, y, 6.95, n]);
  }
  for (const [x, y, z] of LOADS) pallet(h, M, x, y, z);
  hall.add(cartonLoad(M, LOADS));
  const doneLoad = blockLoad(M, BLOCK);
  for (const [x, z, ry] of [[6.4, 4.3, 0.04], [8.3, 4.4, -0.03], [16.6, 5.2, 0.05]]) { // wrapped blocks, stacked and ready
    const l = doneLoad.clone();
    l.position.set(x, 0.012, z);
    l.rotation.y = ry;
    hall.add(l);
    h.prints.push([x - 0.8, z - 0.8, x + 0.8, z + 0.8, 0, 2]);
  }
  const lift = forklift(M).build();
  lift.position.set(11.4, 0.012, 4.4);
  lift.rotation.y = 0.12;
  const onForks = doneLoad.clone();
  onForks.position.set(1.68, 0.07, 0);
  lift.add(onForks);
  hall.add(lift);
  h.prints.push([10.2, 3.8, 13.9, 5.1, 0.02, 1.2]);
  const c = new Kit();
  /* Orbital wrapper: a fixed housing, and inside it a ring that carries the film roll round the block */
  const RY = 1.2;
  const annulus = (R, r, depth) => {
    const s = new THREE.Shape().absarc(0, 0, R, 0, Math.PI * 2);
    s.holes.push(new THREE.Path().absarc(0, 0, r, 0, Math.PI * 2, true));
    return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2, curveSegments: 56 }).translate(0, 0, -depth / 2).rotateY(Math.PI / 2);
  };
  c.add(annulus(1.17, 1.04, 0.2), M.paint, [F, RY, 0]);
  for (const s of [-1, 1]) {
    c.box(M.paint, 0.5, 0.1, 0.34, [F, 0.06, s * 0.92]);
    c.beam(M.paint, [F, 0.1, s * 0.98], [F, 0.62, s * 1.02], 0.16);
    c.box(M.hazard, 0.22, 0.5, 0.012, [F, RY, s * 1.185]);
  }
  // Drive motor, lamps and a control desk that stands on the floor
  c.cyl(M.green, 0.15, 0.4, [F, RY + 1.24, 0.42], [0, 0, Math.PI / 2], 22);
  c.cyl(M.steel, 0.02, 0.24, [F, RY + 1.28, 0]);
  c.cyl(M.lampGreen, 0.05, 0.1, [F, RY + 1.42, 0]);
  c.cyl(M.lampBlink, 0.05, 0.1, [F, RY + 1.53, 0]);
  c.add(softBox(0.5, 1.02, 0.34, 0.025), M.column, [F + 0.75, 0.52, 1.45]);
  c.add(softBox(0.56, 0.05, 0.42, 0.015), M.paint, [F + 0.75, 1.07, 1.42], [-0.3, 0, 0]);
  c.box(M.screen, 0.24, 0.012, 0.16, [F + 0.68, 1.1, 1.42], [-0.3, 0, 0]);
  c.cyl(M.red, 0.04, 0.05, [F + 0.92, 1.11, 1.4], [-0.3, 0, 0], 20);

  /* Label applicator: a reel of printed bands on a post behind the belt, and the rollers that press them on */
  const LX = LABEL_X;
  c.box(M.paint, 0.16, 2.1, 0.16, [LX, 1.05, 0.8]);
  c.box(M.paint, 0.5, 0.08, 0.44, [LX, 0.05, 0.8]);
  c.box(M.paint, 0.14, 0.12, 1.75, [LX, 2.06, 0.02]);
  c.cyl(M.steel, 0.03, 0.62, [LX, 1.78, 0.42], [Math.PI / 2, 0, 0], 14);
  c.box(M.steel, 0.05, 0.3, 0.05, [LX, 1.92, 0]);
  c.cyl(M.rubber, 0.055, 0.66, [LX, 1.43, 0], [Math.PI / 2, 0, 0], 20); // top roller
  for (const s of [-1, 1]) {
    c.box(M.steel, 0.04, 0.6, 0.04, [LX, 1.74, s * 0.38]);
    c.cyl(M.rubber, 0.035, 0.3, [LX, 1.19, s * 0.42], undefined, 18); // side rollers
    c.bar(M.steel, [LX, 1.45, s * 0.38], [LX, 1.3, s * 0.42], 0.014);
  }
  c.cyl(M.dark, 0.034, 0.05, [LX, 2.145, -0.6], undefined, 18);
  c.add(new THREE.SphereGeometry(0.028, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), M.lampGreen, [LX, 2.17, -0.6]);

  /* Spare roll of film on a floor stand. The rack focus of the packing stage starts on it */
  const [SX, SZ] = [11.9, -2.45];
  c.cyl(M.paint, 0.24, 0.05, [SX, 0.04, SZ], undefined, 28);
  c.cyl(M.steel, 0.028, 1.75, [SX, 0.9, SZ], undefined, 16);
  c.cyl(M.paint, 0.17, 0.03, [SX, 1.235, SZ], undefined, 28);
  c.cyl(M.white, 0.12, 0.4, [SX, 1.45, SZ], undefined, 36);
  c.cyl(M.film, 0.13, 0.38, [SX, 1.45, SZ], undefined, 36);
  c.cyl(M.wood, 0.062, 0.45, [SX, 1.45, SZ], undefined, 20);
  c.prints.push([SX - 0.24, SZ - 0.24, SX + 0.24, SZ + 0.24, 0, 1]);

  /* Sealing station: a portal over the belt; the heated bar comes down on the film (see `seal` in update) */
  // A C-frame: everything stands behind the belt, so the pack stays in view
  c.box(M.paint, 0.2, 2.36, 0.16, [SEAL_X, 1.18, 0.78]);
  c.box(M.paint, 0.4, 0.06, 0.4, [SEAL_X, 0.04, 0.78]);
  c.box(M.paint, 0.2, 0.14, 1.5, [SEAL_X, 2.3, 0.12]);
  c.box(M.hazard, 0.012, 0.09, 1.2, [SEAL_X - 0.106, 2.3, 0]);
  c.cyl(M.steel, 0.05, 0.3, [SEAL_X, 2.42, 0], undefined, 20);
  c.cyl(M.lampAmber, 0.03, 0.05, [SEAL_X, 2.4, 0.6], undefined, 16);
  const seal = new Kit()
    .box(M.steel, 0.11, 0.09, 1.06, [0, 0.055, 0])
    .box(M.safety, 0.13, 0.05, 1.2, [0, 0.12, 0])
    .box(M.copper, 0.05, 0.02, 0.82, [0, 0.006, 0])
    .cyl(M.steel, 0.032, 0.62, [0, 0.44, 0], undefined, 18)
    .build();
  hall.add(seal);

  /* Gantry: a rail behind the belt, and a carriage whose suction plate sets each pack on the pallet */
  const RAIL = 3.45;
  for (const x of [11.75, 15.5]) {
    c.box(M.paint, 0.2, RAIL, 0.2, [x, RAIL / 2, 1.25]);
    c.box(M.paint, 0.5, 0.06, 0.5, [x, 0.04, 1.25]);
    c.box(M.hazard, 0.21, 0.4, 0.012, [x, 0.5, 1.145]);
  }
  c.box(M.paint, 4.1, 0.24, 0.2, [13.62, RAIL, 1.25]);
  c.box(M.steel, 4.0, 0.05, 0.05, [13.62, RAIL + 0.08, 1.13]);
  pallet(c, M, PALLET.x, PALLET.y, PALLET.z);
  hall.add(h.build(), c.build());
  hall.add(bakeContact([...h.prints, ...prints1, ...prints2, ...c.prints], [X0, -8, X1, 8.4], { res: low ? 512 : 1024, y: 0.018 }));
  const carriage = new Kit().box(M.paintDark, 0.42, 0.36, 0.2, [0, 0, 1.03]).box(M.paintDark, 0.16, 0.16, 1.2, [0, 0, 0.5]).box(M.steel, 0.2, 0.3, 0.2, [0, 0, 0]).build();
  const mast = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1, 0.09), M.steel);
  mast.castShadow = true;
  const cup = new Kit().box(M.dark, 0.46, 0.05, 0.46, [0, 0.055, 0]).box(M.steel, 0.16, 0.08, 0.16, [0, 0.11, 0]);
  for (const x of [-0.16, 0.16]) for (const z of [-0.16, 0.16]) cup.cyl(M.rubber, 0.055, 0.035, [x, 0.0175, z], undefined, 16);
  const grip = cup.build();
  hall.add(carriage, mast, grip);

  // Ring with its roll of film, and the web running from the roll to the block
  const ORBIT = 0.84;
  const ring = new THREE.Group();
  ring.add(
    new Kit()
      .add(annulus(1.02, 0.95, 0.1), M.steel)
      .cyl(M.film, 0.115, 0.3, [0, ORBIT, 0], [0, 0, Math.PI / 2], 30)
      .cyl(M.white, 0.1, 0.29, [0, ORBIT, 0], [0, 0, Math.PI / 2], 30)
      .cyl(M.dark, 0.035, 0.42, [0, ORBIT, 0], [0, 0, Math.PI / 2], 16)
      .box(M.steel, 0.02, 0.2, 0.07, [0.2, 0.9, 0])
      .box(M.steel, 0.02, 0.2, 0.07, [-0.2, 0.9, 0])
      .box(M.paintDark, 0.12, 0.12, 0.3, [0, -0.92, 0]) // counterweight
      .build()
  );
  ring.position.set(F, RY, 0);
  hall.add(ring);
  const webGeo = new THREE.PlaneGeometry(0.28, 1, 1, 1);
  const webMesh = new THREE.Mesh(webGeo, M.film);
  webMesh.frustumCulled = false;
  hall.add(webMesh);
  const cornersYZ = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => [P.y + BLOCK.h / 2 + a * (BLOCK.h / 2 + 0.008), b * (BLOCK.d / 2 + 0.008)]);
  // Reel of labels
  const reel = new Kit().cyl(M.white, 0.2, 0.34, [0, 0, 0], [Math.PI / 2, 0, 0], 40).cyl(M.wood, 0.05, 0.36, [0, 0, 0], [Math.PI / 2, 0, 0], 20);
  for (const s of [-1, 1]) reel.cyl(M.steel, 0.24, 0.012, [0, 0, s * 0.185], [Math.PI / 2, 0, 0], 40).box(M.dark, 0.03, 0.38, 0.014, [0, 0, s * 0.195]);
  const reelG = reel.build();
  reelG.position.set(LX, 1.78, 0.42);
  hall.add(reelG);

  /* ---------- Blocks on the line. Bare, then under clear film, then with the printed band ---------- */
  const rawMat = M.block.clone();
  rawMat.name = 'blockRaw';
  rawMat.clippingPlanes = [new THREE.Plane(new THREE.Vector3(-1, 0, 0), LABEL_X)];
  const packMat = M.wrap.clone();
  packMat.name = 'wrapClip';
  packMat.clippingPlanes = [new THREE.Plane(new THREE.Vector3(1, 0, 0), -LABEL_X)];
  const { bevel: r, uneven } = TUNE.block;
  const { bulge } = TUNE.block;
  const heroGeo = blockGeometry(BLOCK, { n: 110, r, uneven, bulge, layers: 0.028 });
  const rawGeo = blockGeometry(BLOCK, { n: 40, r, uneven, bulge, layers: 0.028 });
  const hero = new THREE.Mesh(heroGeo, rawMat);
  hero.castShadow = hero.receiveShadow = true;
  const packGeo = blockGeometry({ w: BLOCK.w + 0.02, h: BLOCK.h + 0.016, d: BLOCK.d + 0.02 }, { n: 16, r: 0.028, uneven: 0.006, chips: 0 });
  // Clear film over the bare block, between the ring and the label
  const shellMat = M.shell.clone();
  shellMat.name = 'shell';
  shellMat.clippingPlanes = [new THREE.Plane(new THREE.Vector3(1, 0, 0), -F), new THREE.Plane(new THREE.Vector3(-1, 0, 0), LABEL_X)];
  const shellGeo = blockGeometry({ w: BLOCK.w + 0.014, h: BLOCK.h + 0.012, d: BLOCK.d + 0.014 }, { n: 10, r: 0.026, uneven: 0.004, chips: 0 });
  // Loose hairs that stick out of the pressed faces
  const hairs = grains(5200, grainMaterial(M.grain, { uTime: { value: 0 }, uA: { value: 0 }, uB: { value: 0 }, uC: { value: 0 } }, 'gPos = aA; gSpin = 0.;'), (q) => {
    const f = q();
    const a = (q() - 0.5) * 0.97;
    const e = (q() - 0.5) * 0.97;
    const s = q() > 0.5 ? 0.5 : -0.5;
    const at = f < 0.4 ? [a * BLOCK.w, BLOCK.h / 2 + 0.001, e * BLOCK.d] : f < 0.75 ? [a * BLOCK.w, e * BLOCK.h, s * BLOCK.d] : [s * BLOCK.w, e * BLOCK.h, a * BLOCK.d];
    return { a: at, size: 0.0009 + q() * q() * 0.0032 };
  }, FIBRE);
  const heroPack = new THREE.Mesh(packGeo, packMat);
  heroPack.castShadow = true;
  hero.add(hairs, heroPack, new THREE.Mesh(shellGeo, shellMat));
  hairs.material.clippingPlanes = [new THREE.Plane(new THREE.Vector3(-1, 0, 0), F)]; // the film lays them flat
  const blob = contactBlob(BLOCK.w + 0.16, BLOCK.d + 0.16, 0.75, 0.13);
  line.add(blob);
  const LEAD = 6;
  const raws = new THREE.InstancedMesh(rawGeo, rawMat, LEAD);
  const packs = new THREE.InstancedMesh(packGeo, packMat, LEAD);
  const shells = new THREE.InstancedMesh(shellGeo, shellMat, LEAD);
  shells.frustumCulled = false;
  for (const m of [raws, packs]) {
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false;
  }
  line.add(hero);
  hall.add(raws, packs, shells);
  // Already on the pallet: everything but the last seven packs
  const LAST = 19;
  const stacked = new THREE.InstancedMesh(packGeo, M.wrap, LAST - LEAD);
  stacked.castShadow = stacked.receiveShadow = true;
  const slotAt = (n) => {
    const s = loadSlot(n, BLOCK);
    return [PALLET.x + s[0], PALLET.y + s[1], PALLET.z + s[2]];
  };
  for (let i = 0; i < stacked.count; i++) setInstance(stacked, i, ...slotAt(i));
  hall.add(stacked);

  /* A pack past PICK: lifted, carried over, set down. u: 0..1 through one gantry cycle */
  const CARRY = 0.55;
  const YB = PRESS.y + BLOCK.h / 2 + 0.005;
  const carried = (u, slot) => {
    const c = Math.min(1, u / CARRY);
    const over = ss(0.22, 0.8, c);
    return [lerp(PICK, slot[0], over), c < 0.5 ? lerp(YB, 2.45, ss(0, 0.38, c)) : lerp(2.45, slot[1], ss(0.62, 1, c)), lerp(0, slot[2], over)];
  };
  const poseOf = (X, n) => (X < PICK ? [X, YB, 0] : carried((X - PICK) / PITCH, slotAt(n)));

  /* ---------- Per-frame ---------- */
  const eA = new THREE.Vector3(...E0);
  const eB = new THREE.Vector3(...E1);
  const v = new THREE.Vector3();
  let run = 0; // metres the empty belt has run on its own
  let spin = 0; // turns of the wrapper while the line waits
  let was = 0;
  function update(t, time) {
    const dt = Math.min(0.1, Math.max(0, time - was));
    was = time;
    run += dt * 0.28 * (1 - ss(1.5, 1.64, t)); // stops to receive the block
    spin += dt * 2.6 * ss(2.4, 2.47, t) * (1 - ss(2.54, 2.62, t));
    // 1. Pour
    const flow = 1 - ss(0.84, 1.06, t);
    const level = 0.3 + 0.7 * ss(-0.15, 0.8, t) - ss(1.0, 1.4, t) * 0.85;
    uPour.uTime.value = time;
    uPour.uC.value = t;
    uPour.uA.value = flow;
    const surface = lerp(2.25, 3.06, level);
    uPour.uB.value = surface + 0.5;
    pour.visible = dust.visible = flow > 0.001;
    const half = lerp(0.424, 1.032, (surface - 1.845) / 1.35);
    charge.position.set(HX, surface, 0);
    charge.scale.set(half * 0.97, 1, half * 0.97);
    bed.position.set(HX, surface + 0.01, 0);
    bed.scale.set(half * 0.99, 1, half * 0.99);
    for (let i = 0; i < ride.count; i++) {
      const u = (i / ride.count + time * 0.045 + t * 0.3) % 1;
      v.lerpVectors(eA, eB, u);
      const s = 0.27 + 0.06 * Math.sin(i * 12.9);
      setInstance(ride, i, v.x, v.y + 0.02, v.z, i * 1.7, s * 1.25, s * 0.95, s);
    }
    ride.instanceMatrix.needsUpdate = true;

    // 2. Inside the closed press: feed, compress, hold, retract. Then the outlet opens
    const C = CYCLE;
    const fill = seg(...C.fill, t);
    showWeight(5 * seg(0.7, 0.96, t) * (1 - fill));
    const down = ss(...C.ram, t) * (1 - ss(C.hold, C.up, t));
    const load = t < C.ram[1] ? Math.pow(seg(C.ram[0], C.ram[1], t), 2.2) : 1 - ss(C.hold, C.hold + 0.05, t); // resistance climbs as the pith tightens
    const feeding = ss(1.02, 1.05, t) * (1 - ss(1.2, 1.24, t));
    // The machine stands still: a rattle faster than the frames only reads as a shaking picture
    mould.position.copy(P);
    ram.position.set(P.x, lerp(HIGH, P.y + BLOCK.h, down), 0);
    needle.rotation.z = 2.2 - 4.1 * load;
    const out = ss(...C.gate, t);
    showPress(t < 1.01 ? 'READY' : t < C.ram[0] ? 'FEED' : t < C.ram[1] ? 'PRESS' : t < C.hold ? 'HOLD' : out < 0.5 ? 'RELEASE' : 'OPEN', t < C.ram[0] ? 0 : load);
    const blink = 1; // steady: frames are too far apart for a blinking lamp
    const glow = [t < 1.02 || out > 0.02 ? 1 : 0.06, t > 1.02 && t < C.hold ? (load > 0.72 ? 0.2 : blink) : 0.06, load > 0.72 ? blink : 0.06];
    lamps.forEach((l, i) => {
      l.m.emissiveIntensity = l.on * glow[i];
      l.m.color.copy(l.lit).multiplyScalar(0.12 + 0.88 * glow[i]); // an unlit lamp is dark plastic
    });
    uPuff.uTime.value = time;
    uPuff.uA.value = Math.max(feeding * 0.35, ss(1.28, 1.36, t) * (1 - ss(1.5, 1.6, t)));
    squeeze.visible = uPuff.uA.value > 0.01;
    gate.position.set(P.x + HW + 0.05, P.y + out * (1 - ss(1.98, 2.1, t)) * (DOOR.h + 0.02), 0);

    // 3. Out of the press standing up, gently down on to the belt, through the film and label, on to the pallet
    const X = blockX(t);
    hero.visible = t > C.gate[0] && t < 3.2;
    const tilt = (Math.PI / 2) * (1 - ss(...C.lay, t));
    const foot = X - BLOCK.w / 2;
    const at = poseOf(X, LAST);
    if (X < PICK) {
      // It tips forward over its leading lower edge
      hero.position.set(foot + (Math.cos(tilt) * BLOCK.w - Math.sin(tilt) * BLOCK.h) / 2, PRESS.y + 0.005 + (Math.sin(tilt) * BLOCK.w + Math.cos(tilt) * BLOCK.h) / 2, 0);
      hero.rotation.z = tilt;
    } else {
      hero.position.set(...at);
      hero.rotation.z = 0;
    }
    blob.position.set(hero.position.x, 1.0, 0);
    blob.scale.x = 1 - 0.45 * Math.sin(tilt);
    blob.visible = hero.visible && X < PICK + 0.12;
    const stroke = t < C.eject[1] ? foot : lerp(4.15, 2.85, ss(C.eject[1], 1.93, t));
    pusher.position.set(stroke - BLOCK.h, PRESS.y + 0.004, 0);
    M.lampBlink.emissiveIntensity = TUNE.lamps.amber;
    // Sealing bar: down on the pack that dwells under it
    const press = ss(2.425, 2.455, t) * (1 - ss(2.485, 2.515, t));
    seal.position.set(SEAL_X, lerp(PRESS.y + 0.93, PRESS.y + BLOCK.h + 0.02, press), 0);
    const shift = X - PRESS.x;
    let busy = X >= PICK ? [X, LAST] : null;
    for (let i = 0; i < LEAD; i++) {
      const lx = X + (i + 1) * PITCH;
      const n = LAST - 1 - i;
      const p = poseOf(lx, n);
      if (lx >= PICK && lx < PICK + PITCH) busy = [lx, n];
      setInstance(raws, i, ...p);
      setInstance(packs, i, ...p);
      setInstance(shells, i, ...p);
    }
    raws.instanceMatrix.needsUpdate = packs.instanceMatrix.needsUpdate = shells.instanceMatrix.needsUpdate = true;
    // Gantry: out with the pack, back empty for the next one
    if (busy) {
      const u = (busy[0] - PICK) / PITCH;
      const slot = slotAt(busy[1]);
      const p = carried(u, slot);
      const back = ss(0, 1, (u - CARRY) / (1 - CARRY));
      if (u > CARRY) {
        p[0] = lerp(slot[0], PICK, ss(0.2, 0.85, back));
        p[1] = back < 0.5 ? lerp(slot[1], 2.45, ss(0, 0.4, back)) : lerp(2.45, YB, ss(0.7, 1, back));
        p[2] = lerp(slot[2], 0, ss(0.2, 0.85, back));
      }
      const gy = p[1] + BLOCK.h / 2 + 0.008;
      grip.position.set(p[0], gy, p[2]);
      carriage.position.set(p[0], RAIL, 0);
      mast.position.set(p[0], (gy + 0.12 + RAIL + 0.35) / 2, p[2]);
      mast.scale.y = RAIL + 0.35 - gy - 0.12;
    }
    M.beltTop.map.offset.x = M.beltTop.normalMap.offset.x = (-(shift + run) / 0.92) % 1;
    for (const { rolls, meshes } of runs) {
      rolls.forEach(([rx, ry, rr, rl, dir], i) => {
        for (const m of meshes) setInstance(m, i, rx, ry, 0, 0, rr, rr, rl, 0, (dir * (shift + run)) / rr);
      });
      meshes.forEach((m) => (m.instanceMatrix.needsUpdate = true));
    }
    // The roll circles the block; the web leaves it at the corner that is on the way round
    let under = false;
    for (let i = 0; i <= LEAD; i++) under = under || Math.abs(X + PITCH * i - F) < BLOCK.w / 2 + 0.05;
    const turn = shift * 4 + spin; // slow enough to be followed from frame to frame
    ring.rotation.x = turn;
    const ry = RY + Math.cos(turn) * ORBIT;
    const rz = Math.sin(turn) * ORBIT;
    webMesh.visible = under;
    if (under) {
      let best = cornersYZ[0];
      let far = -Infinity;
      for (const q of cornersYZ) {
        // corner furthest to the trailing side, seen from the roll
        const side = (q[0] - ry) * (0 - rz) - (q[1] - rz) * (RY - ry);
        if (side > far) (far = side), (best = q);
      }
      const p = webGeo.attributes.position;
      for (const [i, wx, yy, zz] of [[0, -0.14, ry, rz], [1, 0.14, ry, rz], [2, -0.14, ...best], [3, 0.14, ...best]]) p.setXYZ(i, F + wx, yy, zz);
      p.needsUpdate = true;
      webGeo.computeVertexNormals();
    }
    reelG.rotation.z = shift * 2.2;
  }

  return { press, hall, line, hero, update };
}
