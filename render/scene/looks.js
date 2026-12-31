import * as THREE from 'three';
import { onScreen } from './post.js';
import { clamp01, lerp, ss } from './utils.js';

/*
 * Light and air of each stage. Neighbours blend into each other round a stage boundary.
 *   sky    [horizon and fog, zenith], as they should look on screen
 *   sun    [colour, power, direction towards it]   the only light that casts shadows
 *   fill   [sky colour, ground colour, power]
 *   rim    [colour, power, direction towards it]   edge light; flood lights at the port
 *   env    strength of the reflections and soft light from the surroundings
 *   glow   [colour, power, direction] of the sun as seen in the sky and on the water
 *   cloud  [cover 0..1, colour]
 *   water  light on the sea; night 0..1 cabin windows and pools of lamp light
 *   panes  colour of the factory windows
 */
const HIGH = [-0.42, 0.78, 0.55];
const NONE = ['#fff0dc', 0, HIGH];
// Neutral daylight throughout: white sun, blue sky light. `dome`: strength of the sky, which casts soft shadows
export const LOOKS = [
  { // 1 Pour: daylight through the roof
    sky: ['#d5dfe6', '#a9c0d0'], sun: ['#fff7ec', 2.5, HIGH], dome: 1.75, fill: ['#dbe8f4', '#8a857c', 0.8], rim: ['#e6f0fb', 0.35, [0.5, 0.4, -0.76]],
    env: 0.55, glow: NONE, cloud: [0, '#ffffff'], water: '#ffffff', night: 0, panes: '#d8e6f0',
  },
  { // 2 Press: the same hall, a little later. Same direction as stage 1: there is no wipe between them
    sky: ['#d2dce3', '#a9bccb'], sun: ['#fff3e2', 2.6, HIGH], dome: 1.5, fill: ['#dbe6f2', '#857f76', 0.8], rim: ['#fff0dc', 0.4, [-0.7, 0.35, -0.6]],
    env: 0.5, glow: NONE, cloud: [0, '#ffffff'], water: '#ffffff', night: 0, panes: '#d8e4ee',
  },
  { // 3 Pack: even hall light
    sky: ['#dfe7ea', '#cbd8de'], sun: ['#fffaf2', 2.0, [-0.34, 0.8, -0.5]], dome: 1.6, fill: ['#eaf2f8', '#8d8a82', 0.8], rim: ['#ffffff', 0.35, [-0.4, 0.5, 0.76]],
    env: 0.5, glow: NONE, cloud: [0, '#ffffff'], water: '#ffffff', night: 0, panes: '#e6eff5',
  },
  { // 4 Load: morning sun from the side, long clear shadows
    sky: ['#c4d6e2', '#5688b0'], sun: ['#fff2e0', 4.3, [-0.74, 0.5, 0.44]], dome: 1.25, fill: ['#b9d2ee', '#7d776c', 0.9], rim: ['#dfeaf5', 0.25, [0.4, 0.4, -0.8]],
    env: 0.55, glow: ['#fff3e0', 0.4, [-0.74, 0.5, 0.44]], cloud: [0.75, '#ffffff'], water: '#ffffff', night: 0, panes: '#dcebf5',
  },
  { // 5 Lift
    sky: ['#c4d6e2', '#5688b0'], sun: ['#fff3e2', 4.1, [-0.7, 0.52, 0.48]], dome: 1.25, fill: ['#b9d2ee', '#7d776c', 0.9], rim: ['#dcecff', 0.3, [0.6, 0.3, -0.74]],
    env: 0.55, glow: ['#fff4e2', 0.4, [0.5, 0.5, -0.7]], cloud: [0.85, '#ffffff'], water: '#ffffff', night: 0, panes: '#dcebf5',
  },
  { // 6 Road: clear late morning
    sky: ['#ccdbe3', '#5f92bb'], sun: ['#fff0da', 4.2, [0.62, 0.5, 0.6]], dome: 1.15, fill: ['#b9d3ee', '#67683f', 0.9], rim: ['#fff0dc', 0.35, [-0.8, 0.3, -0.5]],
    env: 0.55, glow: ['#fff0d8', 0.3, [-0.62, 0.45, -0.6]], cloud: [0.9, '#ffffff'], water: '#ffffff', night: 0, panes: '#dcebf5',
  },
  { // 7 Port: daylight on the quay
    sky: ['#c8d8e2', '#5586ae'], sun: ['#fff1de', 4.2, [-0.6, 0.52, 0.6]], dome: 1.2, fill: ['#b7d0ec', '#716d65', 0.9], rim: ['#fff2e2', 0.4, [0.55, 0.5, 0.66]],
    env: 0.55, glow: ['#fff2de', 0.3, [0.35, 0.4, -0.8]], cloud: [0.9, '#ffffff'], water: '#ffffff', night: 0, panes: '#dcebf5',
  },
  { // 8 Sea: fair weather
    sky: ['#c2d5e1', '#4d85b3'], sun: ['#fff1de', 4.2, [0.55, 0.48, 0.68]], dome: 1.2, fill: ['#bad3ec', '#4d6670', 0.9], rim: ['#fff2e0', 0.5, [-0.4, 0.34, -0.85]],
    env: 0.6, glow: ['#fff2da', 0.24, [0.8, 0.36, -0.48]], cloud: [0.95, '#ffffff'], water: '#ffffff', night: 0, panes: '#dcebf5',
  },
];

const col = (c) => new THREE.Color(c);
const dir = (d) => new THREE.Vector3(...d).normalize();
const ready = () => LOOKS.map((l) => ({
  domeK: l.dome ?? 1,
  h: onScreen(l.sky[0]), z: onScreen(l.sky[1]), sunC: col(l.sun[0]), sunK: l.sun[1], sunD: dir(l.sun[2]),
  fillS: col(l.fill[0]), fillG: col(l.fill[1]), fillK: l.fill[2], rimC: col(l.rim[0]), rimK: l.rim[1], rimD: dir(l.rim[2]),
  env: l.env, glowC: col(l.glow[0]), glowK: l.glow[1], glowD: dir(l.glow[2]), cloudK: l.cloud[0], cloudC: col(l.cloud[1]),
  water: col(l.water), night: l.night, panes: col(l.panes),
}));

/**
 * Returns look(t): the light at a film time. The object is reused from call to call.
 * Colours and strengths blend; look.from(set) gives the directions of one set.
 */
export function createLooks(width = 0.16) {
  const all = ready();
  const now = Object.fromEntries(Object.entries(all[0]).map(([k, v]) => [k, v.clone ? v.clone() : v]));
  const names = Object.keys(now);
  const DIRS = ['sunD', 'rimD', 'glowD'];
  let edge = 1;
  now.from = (n) => {
    if (edge > 1) for (const d of DIRS) now[d].copy(all[n][d]);
  };
  return (t) => {
    edge = Math.min(7, Math.max(1, Math.round(t)));
    const k = clamp01(ss(edge - width, edge + width, t));
    const a = all[edge - 1];
    const b = all[edge];
    for (const n of names) {
      if (now[n].isColor) now[n].copy(a[n]).lerp(b[n], k);
      else if (now[n].isVector3) now[n].copy(a[n]).lerp(b[n], k).normalize();
      else now[n] = lerp(a[n], b[n], k);
    }
    return now;
  };
}

/** Soft surroundings for reflections, painted from a look: ground, horizon, sky and the glow of the sun. */
export function lookEnvironment(renderer, i, ground) {
  const l = LOOKS[i];
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { h: { value: col(l.sky[0]) }, z: { value: col(l.sky[1]) }, g: { value: col(ground) }, c: { value: col(l.glow[0]).multiplyScalar(l.glow[1]) }, d: { value: dir(l.glow[2]) } },
    vertexShader: 'varying vec3 v; void main(){ v = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 v; uniform vec3 h, z, g, c, d;
      void main(){ vec3 n = normalize(v); vec3 q = mix(h, z, smoothstep(0., .6, n.y)); q = mix(q, g, smoothstep(.02, -.12, n.y));
      float s = max(dot(n, d), 0.); gl_FragColor = vec4(q + c * (pow(s, 6.) * .6 + pow(s, 60.) * 5.), 1.); }`,
  });
  const scene = new THREE.Scene();
  const ball = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 20), mat);
  scene.add(ball);
  const g = new THREE.PMREMGenerator(renderer);
  const out = g.fromScene(scene, 0, 0.1, 100, { size: 64 }).texture;
  g.dispose();
  ball.geometry.dispose();
  mat.dispose();
  return out;
}
