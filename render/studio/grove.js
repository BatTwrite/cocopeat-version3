import * as THREE from 'three';
import { onScreen } from '../scene/post.js';
import { rng, ss, seg, lerp, track } from '../scene/utils.js';
import { createPalms, huskPiece, huskPoint, coirMaps, swarm, crumbGeometry, hairGeometry, std, PITH, FIBRE } from './parts.js';

/*
 * One shot: palm canopy over a cream sky, down through the grove to a heap of husks, and into the macro
 * where one husk opens, its fibres part and loose pith falls out. t: 0 canopy .. 0.22 .. 0.5 heap .. 1 pith
 */
export function createGrove({ scene, camera, lamp, aspect, w, h }) {
  const tall = aspect < 0.95;
  const cream = onScreen('#F1F3E0');
  scene.background = cream;
  scene.fog = new THREE.FogExp2(cream, 0.03);
  const sun = lamp(3072, 5);
  sun.color.set('#ffe3b8');
  const dome = lamp(1536, 6);
  dome.color.set('#e6f0ff');
  scene.environmentIntensity = 0.5;

  const X = tall ? 0.52 : 1;
  const palms = createPalms([
    [-8.4 * X, -8, 7.3, 1.9 * X, 0.6, 0.3, 1.12], [8.6 * X, -8.6, 7.7, -1.8 * X, 0.8, 1.7, 1.16],
    [-3.4 * X, -15.5, 9.3, 0.9, 0, 2.1, 1.05], [4.6 * X, -17, 9.9, -0.6, 0, 0.9, 1.05],
    [-13, -20, 10, 1, 0, 3.2, 1], [13.5, -21, 10.2, -1, 0, 4.1, 1], [0.6, -27, 11.4, 0.4, 0, 5.2, 1.05], [-8.5, -30, 12, 0.6, 0, 1.2, 1], [9, -31, 12, -0.6, 0, 2.7, 1], [-19, -31, 12, 1, 0, 0.2, 1], [19.5, -32, 12.4, -1, 0, 3.7, 1],
  ]);
  scene.add(palms);

  /* Ground: pale sandy soil with leaf litter, fading into the cream haze */
  const r = rng(77);
  const g0 = document.createElement('canvas');
  g0.width = g0.height = 1024;
  const g = g0.getContext('2d');
  g.fillStyle = '#b39a74';
  g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 26000; i++) {
    g.fillStyle = ['rgba(92,66,40,.35)', 'rgba(214,194,156,.35)', 'rgba(140,112,76,.4)', 'rgba(70,48,28,.3)'][i % 4];
    const s = 1 + r() * r() * 7;
    g.fillRect(r() * 1024, r() * 1024, s, s * (0.4 + r()));
  }
  const gt = new THREE.CanvasTexture(g0);
  gt.colorSpace = THREE.SRGBColorSpace;
  gt.wrapS = gt.wrapT = THREE.RepeatWrapping;
  gt.repeat.set(34, 34);
  gt.anisotropy = 8;
  const soil = new THREE.Mesh(new THREE.PlaneGeometry(120, 120).rotateX(-Math.PI / 2), std({ map: gt, bumpMap: gt, bumpScale: 1.5, roughness: 1 }));
  soil.receiveShadow = true;
  scene.add(soil);

  /* Heap of husks */
  const fibreTex = coirMaps();
  fibreTex.map.repeat.set(1, 1);
  const skinTex = coirMaps({ base: '#8a6a48', tones: ['#a08058', '#6f5236', '#b4946a', '#5a4028', '#94744e'], count: 5000, wave: 5 });
  const skin = std({ map: skinTex.map, bumpMap: skinTex.bump, bumpScale: 1.2, roughness: 0.72, side: THREE.DoubleSide });
  const flesh = std({ map: fibreTex.map, bumpMap: fibreTex.bump, bumpScale: 5, roughness: 1, side: THREE.DoubleSide });
  const HX = 0, HZ = -3.6; // middle of the heap
  const kinds = [huskPiece(0, Math.PI, 2), huskPiece(0, Math.PI * 0.72, 3), huskPiece(0, Math.PI * 1.05, 4), huskPiece(0, Math.PI * 0.55, 6)];
  const lists = kinds.map(() => []);
  const q = new THREE.Quaternion(), e = new THREE.Euler(), m4 = new THREE.Matrix4(), v = new THREE.Vector3(), s3 = new THREE.Vector3();
  const heapY = (x, z) => 0.78 * Math.exp(-((x - HX) ** 2 / 3.4 + (z - HZ + 0.7) ** 2 / 1.5));
  for (let i = 0; i < 210; i++) {
    const a = r() * 6.283, d = Math.pow(r(), 0.6);
    const x = HX + Math.cos(a) * d * 3.4, z = HZ - 0.75 + Math.sin(a) * d * 1.75;
    if (Math.hypot(x - HX, z - HZ) < 0.5) continue; // room for the one that opens
    const k = 0.2 + r() * 0.05;
    lists[i % 4].push(m4.compose(v.set(x, heapY(x, z) * (0.35 + 0.65 * r()) + 0.12, z), q.setFromEuler(e.set(r() * 6.3, r() * 6.3, r() * 6.3)), s3.setScalar(k)).clone());
  }
  // Other heaps between the trees
  for (let i = 0; i < 260; i++) {
    const far = i % 3, cx = [-6.2, 6.4, 1.5][far], cz = [-9.5, -10.5, -14][far];
    const a = r() * 6.283, d = Math.sqrt(r());
    lists[i % 4].push(m4.compose(v.set(cx + Math.cos(a) * d * 2.4, 0.1 + 0.9 * (1 - d) * r() + 0.15, cz + Math.sin(a) * d * 1.3), q.setFromEuler(e.set(r() * 6.3, r() * 6.3, r() * 6.3)), s3.setScalar(0.24)).clone());
  }
  kinds.forEach((k, i) => [[k.outer, skin], [k.inside, flesh]].forEach(([geo, mat]) => {
    const mesh = new THREE.InstancedMesh(geo, mat, lists[i].length);
    lists[i].forEach((mm, n) => mesh.setMatrixAt(n, mm));
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
  }));
  // A bed of loose coir under everything, so no bare soil shows in the heap
  const BN = 9000;
  const bed = swarm(crumbGeometry(5), BN, [...PITH, '#8a6238', '#a5773f'], { seed: 3, bright: 1.3 });
  for (let i = 0; i < BN; i++) {
    const a = r() * 6.283, d = Math.sqrt(r());
    const x = HX + Math.cos(a) * d * 3.1, z = HZ + 0.1 + Math.sin(a) * d * 2.1;
    bed.userData.set(i, x, 0.34 * Math.pow(1 - d, 0.6) * (0.8 + 0.3 * r()), z, r() * 6, r() * 6, r() * 6, 0.03 + r() * 0.05);
  }
  const under = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24).scale(3, 0.16, 2), std({ color: '#5c4026', roughness: 1 }));
  under.position.set(HX, 0, HZ + 0.1);
  under.receiveShadow = bed.castShadow = true;
  scene.add(bed, under);
  // Fuzz and litter lying about
  const LF = 5200;
  const litter = swarm(hairGeometry(0.24), LF, FIBRE, { seed: 12 });
  for (let i = 0; i < LF; i++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * 1.15;
    const x = HX + Math.cos(a) * d * 3.4, z = HZ - 0.4 + Math.sin(a) * d * 2;
    litter.userData.set(i, x, heapY(x, z) * (0.6 + 0.5 * r()) + 0.02 + r() * 0.1, z, 1.2 + r() * 0.8, r() * 6, r() * 6, 0.0045, 0.1 + r() * 0.26, 0.0045);
  }
  scene.add(litter);

  /* The husk that opens. K: its half width in metres */
  const K = 0.4;
  const hero = new THREE.Group();
  hero.position.set(HX, 1.12, HZ);
  hero.rotation.set(0.18, -0.5, 0.42);
  scene.add(hero);
  const halves = [[-Math.PI / 2, Math.PI / 2, 11], [Math.PI / 2, Math.PI * 1.5, 13]].map(([a, b, seed], n) => {
    const p = huskPiece(a, b, seed, 0.36);
    const grp = new THREE.Group();
    for (const [geo, mat] of [[p.outer, skin], [p.inside, flesh]]) {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = m.receiveShadow = true;
      grp.add(m);
    }
    // Hairs along the torn edges and the inside: they make it read as fibre, not clay
    const H = 3600;
    const hs = swarm(hairGeometry(0.2), H, FIBRE, { seed: 30 + n });
    for (let i = 0; i < H; i++) {
      const lat = 0.12 + r() * 2.9, edge = r() < 0.45, inside = r() < 0.75;
      const lon = edge ? (r() < 0.5 ? a : b) + (r() - 0.5) * 0.1 : lerp(a, b, r());
      const c = huskPoint(lat, lon, edge ? 1 - r() * 0.36 : inside ? 0.645 : 1.0);
      const up = huskPoint(lat + 0.05, lon, 1).sub(huskPoint(lat - 0.05, lon, 1)).normalize();
      v.set(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(edge ? 1.1 : 0.5).add(up).normalize();
      q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v);
      const l = (0.1 + r() * 0.34) * (inside || edge ? 1 : 0.5), t = 0.0065 + r() * 0.006;
      hs.setMatrixAt(i, m4.compose(c, q, s3.set(t, l, t)));
    }
    grp.add(hs);
    grp.scale.setScalar(K);
    hero.add(grp);
    return grp;
  });
  // Strands that hold the halves together, then part and drift off
  const SN = 3400;
  const strands = swarm(hairGeometry(0.34, 5), SN, FIBRE, { seed: 21, roughness: 0.85, bright: 1.1 });
  const S = Array.from({ length: SN }, () => {
    const lat = 0.3 + r() * 2.5, lon = r() * 6.283, k = 0.3 + 0.62 * Math.sqrt(r());
    const c = huskPoint(lat, lon, k).multiplyScalar(K);
    return { c, a: r(), b: r(), d: r(), l: (0.12 + r() * 0.34) * K * 1.25, t: 0.0019 + r() * 0.0026, out: new THREE.Vector3((r() - 0.5) * 2.1 + Math.cos(lon) * 0.5, (r() - 0.35) * 1.0, (r() - 0.5) * 1.5 + Math.sin(lon) * 0.5) };
  });
  scene.add(strands);
  // Pith: hidden in the husk, then a falling stream that builds a mound
  const PN = 26000;
  const pith = swarm(crumbGeometry(), PN, PITH, { seed: 17, bright: 1.25 });
  const C = Array.from({ length: PN }, () => ({ go: r(), x: (r() + r() + r() - 1.5) * 0.46, z: (r() + r() + r() - 1.5) * 0.3, sz: 0.005 + r() * r() * 0.017, a: r() * 6, q: Math.sqrt(r()), b: r() * 6.283, h: r() }));
  scene.add(pith);

  const cam = {
    px: track([[0, 0], [0.22, 0], [0.5, 0.5], [0.86, 0.1], [1, 0]]), py: track([[0, 2.7], [0.22, 2.5], [0.5, 1.5], [0.86, 1.16], [1, 0.98]]), pz: track([[0, 6.6], [0.22, 5.2], [0.5, 0.35], [0.86, -0.95], [1, -2.35]]),
    ly: track([[0, 4.9], [0.22, 4.1], [0.5, 1.02], [0.86, 0.96], [1, 0.72]]), lz: track([[0, -8], [0.22, -7], [0.5, HZ], [1, HZ]]),
    side: track([[0, 0], [0.24, 0], [0.5, 1], [0.88, 1], [1, 0]]),
  };
  const look = new THREE.Vector3();
  const wp = new THREE.Vector3();
  const q2 = new THREE.Quaternion();
  const UP = new THREE.Vector3(0, 1, 0);
  function update(t, clock) {
    palms.userData.update(clock);
    const open = ss(0.44, 0.84, t);
    const crack = ss(0.4, 0.5, t);
    hero.position.y = 1.12 + 0.1 * ss(0.36, 0.6, t);
    hero.rotation.y = -0.5 + 0.5 * ss(0.3, 0.7, t);
    hero.rotation.z = 0.42 - 0.34 * ss(0.36, 0.75, t);
    halves.forEach((p, n) => {
      const s = n ? -1 : 1;
      p.position.set(s * (0.04 * crack + 0.44 * open), 0.02 * open, -0.12 * open);
      p.rotation.set(0.12 * open, s * 1.12 * open, -s * 0.36 * open);
    });
    hero.updateMatrixWorld();
    // Strands
    hero.getWorldQuaternion(q2);
    for (let i = 0; i < SN; i++) {
      const f = S[i];
      const k = ss(0.42 + f.a * 0.2, 0.8 + f.a * 0.24, t);
      wp.copy(f.c).applyQuaternion(q2).add(hero.position);
      const w = clock * (0.35 + f.b * 0.4) * k;
      wp.addScaledVector(f.out, k * 0.62);
      wp.y += -0.12 * k * f.d + 0.02 * Math.sin(w * 3 + f.a * 9) * k;
      v.set(f.out.x * k * 0.9 + (f.a - 0.5) * 0.3, 1 - 0.75 * k * f.b, f.out.z * k * 0.8 + (f.b - 0.5) * 0.3).normalize();
      q.setFromUnitVectors(UP, v).multiply(e.set(0, f.d * 6 + w, 0) && new THREE.Quaternion().setFromEuler(e));
      if (k < 0.02) q.premultiply(q2);
      strands.setMatrixAt(i, m4.compose(wp, q, s3.set(f.t, f.l, f.t)));
    }
    strands.instanceMatrix.needsUpdate = true;
    // Pith. Each crumb starts at its own moment and lands on a growing mound
    const phase = seg(0.45, 1.12, t);
    const size = Math.pow(ss(0.46, 0.98, t), 0.5);
    for (let i = 0; i < PN; i++) {
      const c = C[i];
      const age = (phase - c.go * 0.86) * 5.2 + Math.max(0, clock * 0.0);
      if (age <= 0) { pith.userData.set(i, 0, -5, 0, 0, 0, 0, 0.0001); continue; }
      const R = 1.0 * size, top = 0.5 * size;
      const mx = c.q * R;
      const ground = 0.42 + top * Math.pow(Math.cos(c.q * Math.PI * 0.5), 1.1) * (0.55 + 0.45 * c.h);
      const start = hero.position.y - 0.02 + (c.h - 0.5) * 0.34;
      const y = start - 0.12 * age - 0.42 * age * age;
      const spread = Math.min(1, age * 0.4);
      const fx = HX + c.x * (0.8 + age * 0.3), fz = HZ + c.z * (0.8 + age * 0.3);
      if (y > ground) pith.userData.set(i, fx, y, fz, c.a + age * 4, c.a * 2 + age * 3, 0, c.sz * (0.6 + 0.4 * spread));
      else pith.userData.set(i, HX + Math.cos(c.b) * mx, ground, HZ + 0.12 + Math.sin(c.b) * mx * 0.72, c.a, c.a * 2, 0, c.sz * 1.35);
    }
    pith.instanceMatrix.needsUpdate = true;

    const back = tall ? 1.55 : 1;
    look.set(0, cam.ly(t), cam.lz(t));
    camera.fov = tall ? 44 : 35;
    camera.position.set(cam.px(t), cam.py(t), cam.pz(t));
    const near = ss(0.24, 0.5, t);
    if (tall) camera.position.sub(look).multiplyScalar(lerp(1, back * 0.86, near * (1 - 0.4 * ss(0.88, 1, t)))).add(look);
    camera.position.y = Math.max(0.5, camera.position.y);
    const s = cam.side(t);
    const wide = lerp(9.5, 2.6, near);
    for (const l of [sun, dome]) {
      Object.assign(l.shadow.camera, { left: -wide, right: wide, top: wide, bottom: -wide });
      l.shadow.camera.updateProjectionMatrix();
      l.shadow.normalBias = 0.0035 * wide;
    }
    sun.intensity = lerp(3.6, 3.4, near);
    dome.intensity = 1.9;
    scene.fog.density = lerp(0.021, 0.034, near);
    const dist = camera.position.distanceTo(look);
    return {
      camera, look, shift: tall ? [0, h * 0.16 * near * (1 - ss(0.9, 1, t))] : [-w * 0.2 * s, 0],
      aperture: lerp(0.02, 0.03, near), focus: lerp(13, dist, near), sun, sunD: new THREE.Vector3(-0.55, 0.95, 0.62).normalize(), sunSize: 0.07, dome,
      centre: new THREE.Vector3(0, lerp(6, 0.9, near), lerp(-9, HZ, near)),
    };
  }
  return { update, samples: 36 };
}
