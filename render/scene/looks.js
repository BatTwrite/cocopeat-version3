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
export const LOOKS = [
  { // 1 Pour: cool daylight through the roof
    sky: ['#d9e6ef', '#aec6d8'], sun: ['#eaf3ff', 2.7, HIGH], fill: ['#cfe4f8', '#66707a', 0.5], rim: ['#d6e9ff', 0.6, [0.5, 0.4, -0.76]],
    env: 0.62, glow: NONE, cloud: [0, '#ffffff'], water: '#ffffff', night: 0, panes: '#d3e8f7',
  },
  { // 2 Press: warm evening light, dimmer hall, so the lamps on the machine read. Same direction as
    // stage 1: they share a set with no wipe between them, so the shadows have to stay where they are
    sky: ['#cfc4b8', '#a3a2a4'], sun: ['#ffd2a0', 2.5, HIGH], fill: ['#d5dcea', '#4a4644', 0.3], rim: ['#ffb163', 0.7, [-0.7, 0.35, -0.6]],
    env: 0.34, glow: NONE, cloud: [0, '#ffffff'], water: '#ffffff', night: 0, panes: '#f3cf9e',
  },
  { // 3 Pack: bright, even hall light
    sky: ['#e6eef0', '#cfdde2'], sun: ['#ffffff', 2.9, [-0.2, 0.86, -0.47]], fill: ['#f4fbff', '#9aa6a4', 0.75], rim: ['#ffffff', 0.5, [-0.4, 0.5, 0.76]],
    env: 0.8, glow: NONE, cloud: [0, '#ffffff'], water: '#ffffff', night: 0, panes: '#eef6fb',
  },
  { // 4 Load: strong high sun, hard shadows
    sky: ['#cfe2ee', '#4a96cc'], sun: ['#fff3dc', 4.3, [-0.55, 0.72, 0.42]], fill: ['#d6eaff', '#77736b', 0.4], rim: ['#e3eefa', 0.3, [0.4, 0.4, -0.8]],
    env: 0.55, glow: ['#fff0d4', 0.7, [-0.55, 0.72, 0.42]], cloud: [0.35, '#ffffff'], water: '#ffffff', night: 0, panes: '#dcebf5',
  },
  { // 5 Lift: the sky fills the picture
    sky: ['#bfdcef', '#4d92c4'], sun: ['#fff6ea', 3.6, [-0.62, 0.42, 0.66]], fill: ['#cfe6ff', '#8b8880', 0.6], rim: ['#dcecff', 0.6, [0.6, 0.3, -0.74]],
    env: 0.6, glow: ['#fff4e2', 0.5, [0.5, 0.5, -0.7]], cloud: [1, '#ffffff'], water: '#ffffff', night: 0, panes: '#dcebf5',
  },
  { // 6 Road: golden afternoon
    sky: ['#efd2a6', '#5f97c8'], sun: ['#ffd09a', 4.4, [0.66, 0.34, 0.69]], fill: ['#d3e2f5', '#5c5a40', 0.75], rim: ['#ffc27a', 1.1, [-0.8, 0.3, -0.5]],
    env: 0.7, glow: ['#ffb765', 0.9, [-0.62, 0.17, -0.77]], cloud: [0.7, '#ffeed8'], water: '#ffe9c9', night: 0.35, panes: '#dcebf5',
  },
  { // 7 Port: blue hour. The sun is just under the horizon, flood lights are on
    sky: ['#7fa3c4', '#1c426e'], sun: ['#9cc0ff', 1.0, [-0.5, 0.6, 0.62]], fill: ['#86a6ea', '#2b3142', 0.6], rim: ['#ffd09a', 2.0, [-0.45, 0.62, 0.64]],
    env: 0.6, glow: ['#ffa878', 0.36, [0.35, -0.05, -0.94]], cloud: [0.5, '#7f8fbe'], water: '#5878ad', night: 1, panes: '#dcebf5',
  },
  { // 8 Sea: sunrise
    sky: ['#eccfbb', '#4a90cf'], sun: ['#ffd9b0', 3.7, [0.62, 0.36, 0.7]], fill: ['#d6e6fa', '#5a6a78', 0.6], rim: ['#ff9f66', 1.3, [-0.4, 0.24, -0.88]],
    env: 0.8, glow: ['#ffab66', 1.5, [0.74, 0.045, -0.67]], cloud: [0.8, '#ffe6d6'], water: '#ffffff', night: 0.25, panes: '#dcebf5',
  },
];

const col = (c) => new THREE.Color(c);
const dir = (d) => new THREE.Vector3(...d).normalize();
const ready = () => LOOKS.map((l) => ({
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
