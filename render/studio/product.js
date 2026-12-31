import * as THREE from 'three';
import { blockGeometry, contactBlob } from '../scene/props.js';
import { TUNE } from '../scene/tune.js';
import { rng, ss, lerp } from '../scene/utils.js';
import { sprout, swarm, crumbGeometry, hairGeometry, PITH, FIBRE } from './parts.js';

/* The hero product shot: one labelled 5 kg block, a seedling in loose cocopeat beside it, cream studio. */
export function createProduct({ scene, camera, M, lamp, aspect, w, h }) {
  const tall = aspect < 0.95;
  const B = TUNE.block.size;
  const sun = lamp(3072, 1.7);
  sun.color.set('#fff0d8');
  sun.intensity = 2.7;
  const dome = lamp(1024, 1.9);
  dome.color.set('#eef4ff');
  dome.intensity = 1.8;
  scene.environmentIntensity = 0.6;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(20, 20).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ color: '#4a2c14', opacity: 0.46 }));
  ground.receiveShadow = true;
  scene.add(ground);
  const rig = new THREE.Group();
  scene.add(rig);
  const raw = new THREE.Mesh(blockGeometry(B, { n: 40, r: TUNE.block.bevel, uneven: TUNE.block.uneven }), M.block);
  const pack = new THREE.Mesh(blockGeometry({ w: B.w + 0.02, h: B.h + 0.016, d: B.d + 0.02 }, { n: 40, r: 0.028, uneven: 0.005, chips: 0 }), M.wrap);
  M.wrap.color.setRGB(1.12, 1.1, 1.08);
  pack.castShadow = pack.receiveShadow = true;
  raw.visible = false;
  for (const m of [raw, pack]) m.position.y = B.h / 2 + 0.004;
  const under = contactBlob(B.w + 0.2, B.d + 0.2, 0.85, 0.13);
  under.position.y = 0.003;
  rig.add(under);
  rig.add(raw, pack);

  // Loose cocopeat with a seedling in it
  const r = rng(41);
  const bed = new THREE.Vector3(0.68, 0, 0.26);
  const N = 5200;
  const crumbs = swarm(crumbGeometry(), N, PITH, { seed: 6, bright: 1.15 });
  for (let i = 0; i < N; i++) {
    const a = r() * Math.PI * 2, far = r() > 0.94;
    const q = far ? 0.22 + r() * r() * 0.35 : 0.235 * Math.sqrt(r());
    const top = far ? 0 : 0.105 * Math.pow(Math.cos((q / 0.235) * Math.PI * 0.5), 1.15);
    const s = (far ? 0.005 : 0.008) + r() * r() * 0.017;
    crumbs.userData.set(i, bed.x + Math.cos(a) * q, top * (r() > 0.35 ? 1 : r()) + s * 0.3, bed.z + Math.sin(a) * q * 0.92, r() * 6, r() * 6, r() * 6, s);
  }
  const F = 260;
  const fib = swarm(hairGeometry(0.22), F, FIBRE, { seed: 9 });
  for (let i = 0; i < F; i++) {
    const a = r() * 6.283, q = 0.27 * Math.sqrt(r());
    fib.userData.set(i, bed.x + Math.cos(a) * q, 0.105 * Math.pow(Math.cos(Math.min(1, q / 0.235) * Math.PI * 0.5), 1.15) + 0.008, bed.z + Math.sin(a) * q * 0.92, 1.3 + r() * 0.5, r() * 6, r() * 6, 0.0028, 0.05 + r() * 0.1, 0.0028);
  }
  rig.add(crumbs, fib);
  const plant = sprout({ height: 0.36, scale: 0.21, leaves: [[0.52, 0.05, 0.4, 0.8, '#578f28'], [0.58, 0.05, 3.5, 0.85, '#5f9a2c'], [0.8, 0.15, 1.9, 0.9, '#66a032'], [0.84, 0.15, 5.0, 0.9, '#5c962c'], [1, 0.0, 0.9, 0.72, '#7ab53f'], [1, 0.0, 3.9, 0.7, '#7ab53f']] });
  plant.position.copy(bed).setY(0.09);
  rig.add(plant);

  const look = new THREE.Vector3(tall ? 0.24 : 0.2, tall ? 0.4 : 0.24, tall ? 0.08 : 0);
  function update(u, clock) {
    plant.userData.sway(clock, 0.8);
    const e = ss(0, 1, u);
    const a = lerp(-0.62, 0.42, e);
    const dist = (tall ? 6.7 : 4.15) * lerp(1.1, 1, ss(0, 0.6, u));
    const lift = lerp(0.5, 0.33, e);
    camera.fov = 27;
    camera.position.set(look.x + Math.sin(a) * Math.cos(lift) * dist, look.y + Math.sin(lift) * dist, Math.cos(a) * Math.cos(lift) * dist);
    return { camera, look, shift: tall ? [0, h * 0.2] : [0, -h * 0.02], aperture: 0.022, focus: dist - 0.33, sun, sunD: new THREE.Vector3(-0.75, 1, 0.55).normalize(), sunSize: 0.11, dome, centre: new THREE.Vector3(0.2, 0.2, 0) };
  }
  return { update, samples: 96 };
}
