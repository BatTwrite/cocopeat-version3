import * as THREE from 'three';
import { blockGeometry, contactBlob } from '../scene/props.js';
import { ss, seg, lerp } from '../scene/utils.js';
import { sprout, std, swarm, hairGeometry, FIBRE } from './parts.js';
import { rng } from '../scene/utils.js';

/* The intro: a small cocopeat block drops in, hops, spins, looks at the visitor and dives into the lens. */
export function createMascot({ scene, camera, M, lamp, aspect }) {
  const tall = aspect < 0.95;
  const W = 0.86, H = 0.7, D = 0.7;
  const sun = lamp(2048, 3.2);
  sun.color.set('#fff1dc');
  sun.intensity = 2.5;
  const dome = lamp(1024, 3.2);
  dome.color.set('#eaf2ff');
  dome.intensity = 1.7;
  scene.environmentIntensity = 0.55;

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(30, 30).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ color: '#4a2c14', opacity: 0.42 }));
  ground.receiveShadow = true;
  scene.add(ground);

  const body = new THREE.Group(); // origin at the feet
  scene.add(body);
  const mat = M.block.clone();
  mat.color.setRGB(2.15, 1.95, 1.75); // the same coir as the product, in brighter light
  const box = new THREE.Mesh(blockGeometry({ w: W, h: H, d: D }, { n: 46, r: 0.085, uneven: 0.01, chips: 0.5 }), mat);
  box.position.y = H / 2;
  box.castShadow = box.receiveShadow = true;
  body.add(box);
  // Loose hairs on every face
  const r = rng(15);
  const hairs = swarm(hairGeometry(0.3), 620, FIBRE, { seed: 4 });
  for (let i = 0; i < 620; i++) {
    const f = Math.floor(r() * 5), a = (r() - 0.5) * 0.9, b = (r() - 0.5) * 0.9, s = f % 2 ? 1 : -1;
    const at = f === 0 ? [a * W, H + 0.002, b * D] : f < 3 ? [a * W, H / 2 + b * H, s * (D / 2 + 0.004)] : [s * (W / 2 + 0.004), H / 2 + b * H, a * D];
    const l = 0.03 + r() * 0.085;
    // Mostly lying flat on the face they grow from
    const lie = f === 0 ? [Math.PI / 2 + (r() - 0.5) * 0.7, r() * 6, 0] : f < 3 ? [(r() - 0.5) * 0.7, 0, r() * 6] : [r() * 6, 0, (r() - 0.5) * 0.7];
    hairs.userData.set(i, ...at, ...lie, 0.0036, l, 0.0036);
  }
  body.add(hairs);

  const under = contactBlob(W + 0.24, D + 0.24, 0.85, 0.16); // where it touches the floor
  under.position.y = 0.004;
  scene.add(under);

  /* Face: two shiny eyes with lids, and a small smile */
  const eyes = [-1, 1].map((s) => {
    const g = new THREE.Group();
    g.position.set(s * 0.165, 0.4, D / 2 + 0.012);
    const white = new THREE.Mesh(new THREE.SphereGeometry(0.105, 40, 28).scale(1, 1.14, 0.42), std({ color: '#fbfaf4', roughness: 0.22 }));
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.066, 36, 24).scale(1, 1.12, 0.4), std({ color: '#1c0d06', roughness: 0.12 }));
    pupil.position.set(-s * 0.012, 0.004, 0.028);
    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.02, 16, 12), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
    glint.position.set(0.022, 0.034, 0.052);
    const glint2 = glint.clone();
    glint2.scale.setScalar(0.5);
    glint2.position.set(-0.02, -0.03, 0.052);
    pupil.add(glint, glint2);
    white.castShadow = true;
    g.add(white, pupil);
    body.add(g);
    g.userData = { pupil, x: pupil.position.x };
    return g;
  });
  const smile = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(-0.062, 0.232, D / 2 + 0.008), new THREE.Vector3(0, 0.178, D / 2 + 0.018), new THREE.Vector3(0.062, 0.232, D / 2 + 0.008)), 24, 0.0115, 10), std({ color: '#1c0d06', roughness: 0.4 }));
  body.add(smile);
  const plant = sprout({ height: 0.2, scale: 0.3, leaves: [[1, 0.1, 0.25, 1], [1, 0.22, Math.PI + 0.2, 0.86, '#6fab35']] });
  plant.position.set(0.02, H - 0.01, 0);
  body.add(plant);

  const look = new THREE.Vector3(0, 0.56, 0);
  const back = tall ? 1.85 : 1;
  const side = tall ? 0.5 : 1;
  const hop = (u, a, b, h) => { const k = seg(a, b, u); return k > 0 && k < 1 ? 4 * h * k * (1 - k) : 0; };
  // A landing: quick squash, then a damped wobble
  const land = (u, at, k = 1) => (u < at ? 0 : k * Math.exp(-(u - at) * 26) * Math.cos((u - at) * 62));
  function update(u, clock) {
    const x = lerp(-1.15, 0, ss(0.2, 0.4, u)) * side;
    const fall = u < 0.13 ? 3.1 * (1 - (u / 0.13) ** 2) : 0;
    const dive = Math.pow(seg(0.76, 0.93, u), 1.7);
    const y = fall + hop(u, 0.2, 0.4, 0.5) + hop(u, 0.55, 0.655, 0.34) + 0.62 * Math.sin(Math.min(1, dive * 1.25) * Math.PI * 0.5);
    const crouch = ss(0.665, 0.73, u) * (1 - ss(0.745, 0.775, u));
    const stretch = -0.24 * land(u, 0.13) - 0.2 * land(u, 0.4) - 0.13 * land(u, 0.655) - 0.27 * crouch
      + 0.13 * (hop(u, 0.2, 0.4, 1) > 0 ? Math.abs(1 - 2 * seg(0.2, 0.4, u)) : 0) + (u < 0.13 ? 0.14 : 0) + 0.16 * ss(0.76, 0.8, u);
    const pre = ss(0.165, 0.19, u) * (1 - ss(0.195, 0.215, u));
    const sy = 1 + stretch - 0.16 * pre;
    const sx = 1 / Math.sqrt(sy);
    body.scale.set(sx, sy, sx);
    body.position.set(x, y, dive * (tall ? 7.6 : 3.75));
    under.position.set(x, 0.004, body.position.z);
    under.scale.setScalar(Math.max(0.01, 1 + y * 0.25) * sx);
    under.material.uniforms.uK.value = 0.85 * Math.max(0, 1 - y * 3) ** 2;
    const wiggle = Math.sin(seg(0.55, 0.655, u) * Math.PI * 2) * 0.13;
    body.rotation.set(-0.12 * crouch + 0.55 * dive, 0.42 * (1 - ss(0.2, 0.4, u)) + ss(0.205, 0.395, u) * Math.PI * 2 - 0.0 + wiggle * 0.6, wiggle + (u > 0.44 && u < 0.56 ? Math.sin(seg(0.44, 0.56, u) * Math.PI) * 0.09 : 0));
    const blink = (at) => Math.max(0, 1 - Math.abs(u - at) / 0.014);
    const shut = Math.max(blink(0.47), blink(0.7), 0.35 * crouch);
    eyes.forEach((e) => {
      e.scale.set(1 + 0.12 * dive, 1 - 0.93 * shut, 1);
      e.userData.pupil.position.x = e.userData.x + 0.03 * Math.sin(seg(0.46, 0.55, u) * Math.PI * 2);
      e.userData.pupil.position.y = 0.004 + 0.02 * ss(0.68, 0.76, u);
    });
    // Leaves lag behind the body
    const lag = land(u - 0.012, 0.13) + land(u - 0.012, 0.4) + 0.6 * land(u - 0.012, 0.655);
    plant.userData.leaves.forEach((m, i) => { m.rotation.z = m.userData.tilt + Math.sin(clock * 5 + i * 2) * 0.05 - 0.75 * lag + (u < 0.13 ? 0.55 : 0) + 0.3 * dive; });
    camera.fov = 30;
    camera.near = 0.02;
    camera.position.set(0, 1.02, 4.5 * back);
    return { camera, look, aperture: 0.03, focus: Math.max(0.6, camera.position.z - body.position.z - D / 2), sun, sunD: new THREE.Vector3(0.5, 1, 0.62).normalize(), sunSize: 0.13, dome, centre: new THREE.Vector3(0, 0.6, body.position.z * 0.6) };
  }
  return { update, samples: 72 };
}
