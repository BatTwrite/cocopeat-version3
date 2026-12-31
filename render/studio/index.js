import * as THREE from 'three';
import { createSheets, setAnisotropy } from '../scene/textures.js';
import { createMaterials } from '../scene/materials.js';
import { createAccumulator } from './accum.js';
import { createMascot } from './mascot.js';
import { createGrove } from './grove.js';
import { createProduct } from './product.js';

/** Surroundings for reflections: a soft daylight studio with one big window. */
function daylight(renderer) {
  const scene = new THREE.Scene();
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying vec3 v; void main(){ v = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 v; void main(){ vec3 n = normalize(v);
      vec3 c = mix(vec3(.86,.83,.74), vec3(.82,.9,1.), smoothstep(-.1, .8, n.y)); c = mix(c, vec3(.55,.45,.34), smoothstep(.0, -.4, n.y));
      vec2 w = vec2(atan(n.x, n.z) + .9, n.y - .5); float k = smoothstep(.62, .5, abs(w.x)) * smoothstep(.34, .27, abs(w.y));
      gl_FragColor = vec4(c + k * vec3(5.2, 5., 4.6), 1.); }`,
  })));
  const g = new THREE.PMREMGenerator(renderer);
  const t = g.fromScene(scene, 0.01).texture;
  g.dispose();
  return t;
}

export async function createStudio(canvas, { w, h, logoUrl, name }) {
  canvas.width = w;
  canvas.height = h;
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  const renderer = new THREE.WebGLRenderer({ canvas, context: gl });
  renderer.setPixelRatio(1);
  renderer.setSize(w, h, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NoToneMapping;
  setAnisotropy(8);
  const logo = new Image();
  logo.src = logoUrl;
  await logo.decode();
  await Promise.all(['800 40px "Plus Jakarta Sans Variable"', '700 40px "Plus Jakarta Sans Variable"'].map((f) => document.fonts.load(f)));
  const scene = new THREE.Scene();
  globalThis.shownScene = scene;
  scene.environment = daylight(renderer);
  let M = null;
  if (name !== 'grove') {
    const painting = createSheets(renderer, logo, 2048, () => {});
    M = createMaterials(logo, painting.sheets);
    await painting.ready;
  }
  const lamp = (size, range) => {
    const l = new THREE.DirectionalLight();
    l.castShadow = true;
    l.shadow.mapSize.setScalar(size);
    Object.assign(l.shadow.camera, { left: -range, right: range, top: range, bottom: -range, near: 1, far: 90 });
    l.shadow.bias = -0.0002;
    l.shadow.normalBias = 0.0012 * range;
    scene.add(l, l.target);
    return l;
  };
  const make = { mascot: createMascot, grove: createGrove, product: createProduct }[name];
  const camera = new THREE.PerspectiveCamera(35, w / h, 0.05, 200);
  camera.layers.enable(1); // contact shadows
  const S = make({ scene, camera, M, lamp, aspect: w / h, w, h, renderer });
  const snap = createAccumulator(renderer, w, h, S.samples);
  const px = new Uint8Array(4);
  return (t, clock) => {
    snap(scene, S.update(t, clock));
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  };
}
