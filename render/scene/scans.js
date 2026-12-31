import * as THREE from 'three';
import { MIR } from './mirror.js';
import { TUNE } from './tune.js';

/*
 * Real scanned surfaces (CC0, polyhaven.com) laid over the materials.
 * Each scan is stored divided by its own mean colour, so it adds wear, grain and
 * relief without changing the colour a material was given.
 */
const urls = import.meta.glob('../assets/scan/*', { eager: true, query: '?url', import: 'default' });
const url = (f) => urls[`../assets/scan/${f}`];

const P = TUNE.paint;
const painted = { wear: P.wear, dust: P.dust };
/*
 * material name -> [scan, tiles per metre, colour, roughness, relief in metres, large-scale variation, extras]
 * extras: wear   width in metres of bare metal along edges
 *         dust   0..1 dry dust on upward faces
 *         rust   0..1 streaks and spots, heavier low down (rustH: height over which they fade)
 *         ground 0..1 baked darkening close to the ground
 *         fibre  coir colour variation
 *         roll   the surface runs past under the truck (metres driven, see ROLL)
 *         floor / puddle: polished concrete, standing water (both read the planar mirror)
 */
const USE = {
  floor: ['floor', 0.3, 0.9, 0.7, 0.004, 1, { floor: 1 }],
  floorHall: ['floor', 0.3, 0.7, 0.7, 0.003, 1, { floor: 1 }],
  quay: ['floor', 0.16, 0.95, 0.5, 0.01, 1, { puddle: 0.5, slabs: 5 }],
  ground: ['floor', 0.16, 0.95, 0.5, 0.01, 1, { puddle: 0.8, slabs: 6 }],
  verge: ['grass', 0.16, 0.9, 0.3, 0.05, 1, { roll: 1 }],
  road: ['asphalt', 0.4, 0.9, 0.5, 0.012, 1, { roll: 1 }],
  line: ['asphalt', 0.4, 0.9, 0.3, 0.008, 1],
  lineY: ['asphalt', 0.4, 0.9, 0.3, 0.008, 1],
  lineRoad: ['asphalt', 0.4, 0.9, 0.3, 0.008, 1, { roll: 1 }],
  housing: ['grime', 0.9, 0.3, 0.6, 0.0012, 0, { wear: 0.012, dust: 0.22 }],
  wall: ['sheet', 0.5, 0.3, 0.6, 0.03, 1, { ground: 0.3 }],
  wallHall: ['sheet', 0.35, 0.18, 0.5, 0.015, 1, { ground: 0.2 }],
  forklift: ['grime', 0.55, 0.26, 0.5, 0.001, 0, painted],
  wood: ['wood', 0.7, 1, 0.6, 0.008, 0],
  coir: ['coir', 1.9, 0.75, 0, 0.022, 0, { fibre: 1 }],
  paint: ['grime', 0.55, 0.24, 0.5, 0.001, 0, { ...painted, ground: 0.3 }],
  trailer: ['grime', 0.55, 0.26, 0.5, 0.001, 0, { ...painted, mud: 1 }],
  paintDark: ['grime', 0.55, 0.26, 0.5, 0.001, 0, { ...painted, ground: 0.3 }],
  frame: ['grime', 0.55, 0.22, 0.5, 0.001, 0, { ...painted, ground: 0.3 }],
  boat: ['grime', 0.2, 0.2, 0.4, 0, 0],
  green: ['grime', 0.55, 0.26, 0.5, 0.001, 0, painted],
  safety: ['grime', 0.55, 0.26, 0.5, 0.001, 0, painted],
  red: ['grime', 0.55, 0.2, 0.4, 0, 0],
  hazard: ['grime', 0.55, 0.3, 0.4, 0, 0, { dust: 0.2 }],
  column: ['grime', 0.4, 0.3, 0.6, 0.002, 0, { wear: 0.012, dust: 0.3, ground: 0.3 }],
  belt: ['grime', 0.9, 0.7, 0.4, 0.002, 1],
  steel: ['grime', 0.8, 0.2, 0.9, 0.0004, 1, { dust: 0.12 }],
  steel2: ['grime', 0.8, 0.22, 0.9, 0.0004, 1, { rust: 0.12, rustH: 1.5 }],
  dark: ['grime', 0.7, 0.5, 0.5, 0.001, 0, { wear: 0.006, dust: 0.3 }],
  rubber: ['grime', 0.9, 0.5, 0.2, 0.001, 0, { dust: 0.35, mud: 1 }],
  stacker: ['grime', 0.35, 0.25, 0.6, 0.001, 0, { wear: 0.02, dust: 0.4, rust: 0.2, rustH: 1 }],
  cab: ['grime', 0.3, 0.12, 0.5, 0, 0, { dust: 0.2, mud: 1 }],
  crane: ['grime', 0.14, 0.22, 0.6, 0.002, 0, { wear: 0.04, rust: 0.35, rustH: 14 }],
  hull: ['grime', 0.07, 0.3, 0.5, 0.012, 0, { rust: TUNE.hullRust, rustH: 7, tall: 1 }],
  hullLow: ['grime', 0.07, 0.6, 0.5, 0.012, 1, { rust: 0.55, rustH: 4, tall: 1 }],
  deck: ['grime', 0.1, 0.6, 0.5, 0, 1],
  white: ['grime', 0.12, 0.2, 0.5, 0, 0, { wear: 0.02, rust: 0.25, rustH: 12 }],
  container: ['grime', 0.3, 0.3, 0.6, 0.002, 0, { inside: 1, wear: 0.012, rust: TUNE.containerRust, rustH: 1.4 }],
  containerDark: ['grime', 0.3, 0.35, 0.6, 0.002, 0, { wear: 0.012, rust: TUNE.containerRust, rustH: 1.4 }],
  boxPaint: ['grime', 0.3, 0.42, 0.6, 0.002, 0, { vary: 1, wear: 0.012, rust: 0.42, rustH: 2.4, foot: -1.45 }],
  boxSide: ['grime', 0.2, 0.4, 0.5, 0, 1, { vary: 1 }],
  boxDoor: ['grime', 0.2, 0.4, 0.5, 0, 1, { vary: 1 }],
};
const f = (x) => x.toFixed(5);
export const ROLL = { uRoll: { value: 0 }, uRollS: { value: 0 } }; // way driven, and metres per frame

function applyScan(m, [name, scale, col, rough, relief, macro, x = {}], maps) {
  const before = m.onBeforeCompile;
  const key = `scan:${m.name}`;
  const mir = x.floor || x.puddle;
  m.customProgramCacheKey = () => key;
  m.onBeforeCompile = (s, r) => {
    before.call(m, s, r);
    s.uniforms.uScan = { value: maps[name][0] };
    s.uniforms.uScanHr = { value: maps[name][1] };
    s.uniforms.uGrime = { value: maps.grime[0] };
    if (mir) Object.assign(s.uniforms, MIR);
    if (x.roll) Object.assign(s.uniforms, ROLL);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 aE; ${x.roll ? 'uniform float uRoll;' : ''} varying vec4 vE; varying vec3 vScanP, vScanN, vWP, vWN; varying float vFoot;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vScanP = position; vScanN = normal; vE = aE; vFoot = position.y;
        ${x.roll ? 'vScanP.x += uRoll;' : ''}
        { mat4 im = modelMatrix;
        #ifdef USE_INSTANCING
          im = modelMatrix * instanceMatrix; ${x.vary ? 'vScanP.xz += instanceMatrix[3].xz * .37 + instanceMatrix[3].y * 1.7; vScanP.y += fract(instanceMatrix[3].x * .173 + instanceMatrix[3].z * .391) * 7.;' : ''}
        #endif
        vWP = (im * vec4(position, 1.)).xyz; vWN = normalize(mat3(im) * normal); }`);
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec4 vE; varying vec3 vScanP, vScanN, vWP, vWN; varying float vFoot;
        uniform sampler2D uScan, uScanHr, uGrime;
        ${mir ? 'uniform sampler2D uMir; uniform mat4 uMirM; uniform float uMirK, uMirG;' : ''}
        vec2 scanUv, scanDx, scanDy; vec3 scanHr; float xWear = 0., xMatte = 0., xWet = 0.;
        ${x.roll ? 'uniform float uRollS;' : ''}
        float gL = 0.;
        // Soft noise. s: how much finer than the surface p runs. The level follows the pixel size, so it never glitters far away
        float grime(vec2 p, float s){ return textureLod(uGrime, p, clamp(gL + log2(s), 2., 5.)).g * 2.318; }
        vec2 scanPick(vec3 p, vec3 n){ return n.y > n.x && n.y > n.z ? p.xz : n.x > n.z ? p.zy : p.xy; }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 sp = vScanP * ${f(scale)}, sn = abs(vScanN);
        scanUv = scanPick(sp, sn); scanDx = scanPick(dFdx(sp), sn); scanDy = scanPick(dFdy(sp), sn);
        ${x.roll ? `scanDx.x += (scanDx.x < 0. ? -.5 : .5) * uRollS * ${f(scale)};` : ''}
        scanHr = textureGrad(uScanHr, scanUv, scanDx, scanDy).rgb;
        diffuseColor.rgb *= mix(vec3(1.), pow(textureGrad(uScan, scanUv, scanDx, scanDy).rgb * 2.318, vec3(1.7)), ${f(col)});
        ${macro ? `diffuseColor.rgb *= mix(1., texture2D(uScan, scanUv * .137 + .31).g * 2.318, ${f(Math.min(0.8, col))});` : ''}
        vec2 mp = scanPick(vScanP, sn);
        gL = log2(max(max(length(dFdx(vScanP)), length(dFdy(vScanP)))${x.roll ? ', uRollS * .12' : ', 1e-5'}) * 1024.);
        ${x.wear ? 'vec2 eW = fwidth(vE.xy);' : ''}
        ${x.fibre ? `{ float a = grime(mp * .9, .9), b = grime(mp * .33 + .4, .33);
          diffuseColor.rgb *= mix(vec3(.62,.55,.5), vec3(1.3,1.2,1.05), smoothstep(.75, 1.3, a)) * mix(vec3(1.12,.92,.82), vec3(.85,.9,.92), smoothstep(.8, 1.2, b)); }` : ''}
        ${x.rust ? `{ float st = grime(vec2(mp.x * .53, mp.y * .035), .53) * .6 + grime(mp * vec2(.21, .12) + .7, .21) * .5;
          float low = 1. - smoothstep(${f(x.foot || 0)}, ${f((x.foot || 0) + x.rustH)}, ${x.vary ? 'vFoot' : 'vScanP.y'}); float side = 1. - smoothstep(.7, .95, sn.y);
          float ru = smoothstep(1.14 - low * .2, 1.4 - low * .16, st) * ${f(x.rust)} * mix(.5, 1., side);
          float sp2 = smoothstep(1.2, 1.4, grime(mp * .8 + .2, .8)) * low * ${f(x.rust)};
          ru = clamp(max(ru, sp2), 0., 1.);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.17,.062,.022) * (.6 + scanHr.r), ru); xMatte = ru; }` : ''}
        ${x.tall ? 'diffuseColor.rgb *= 1. - .25 * smoothstep(.94, 1., abs(fract(vScanP.x / 6.) - .5) * 2.) ;' : ''}
        ${x.wear ? `if (vE.z > 0.) { float ed = min(vE.z - abs(vE.x), vE.w - abs(vE.y));
          float wn = grime(mp * 1.7, 1.7) * .7 + scanHr.r * .6;
          float ww = min(${f(x.wear)}, min(vE.z, vE.w) * .16) * smoothstep(1.02, 1.5, wn);
          float ep = max(eW.x, eW.y); // edge wear thinner than a pixel fades instead of breaking up
          xWear = (1. - smoothstep(ww * .5, ww + .0004 + ep, ed)) * step(.0004, ww) * .8 * min(1., (ww + .0004) / max(ep, 1e-5));
          float sc = smoothstep(1.62, 1.75, grime(vec2(mp.x * .31 + mp.y * .2, mp.y * 3.1), 3.1)) * .6;
          xWear = max(xWear, sc);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.36,.36,.36), xWear * .8); }` : ''}
        ${x.dust ? `if (vWN.y > .55) { float du = smoothstep(.55, .98, vWN.y) * smoothstep(.55, 1.25, grime(vWP.xz * .7, .7)) * ${f(x.dust)};
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.33,.29,.24), du); xMatte = max(xMatte, du); }` : ''}
        ${x.mud ? `if (vWP.y < 1.3) { float mu = (1. - smoothstep(.1, 1.3, vWP.y)) * smoothstep(.7, 1.2, grime(mp * .8, .8)) * .6;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.22,.19,.155), mu); xMatte = max(xMatte, mu); }` : ''}
        ${x.ground ? `diffuseColor.rgb *= 1. - ${f(x.ground)} * exp(-max(vWP.y, 0.) * 3.5);` : ''}
        ${x.floor ? `{ vec2 q = vWP.xz; float J = ${f(TUNE.floor.jointEvery)};
          vec2 jd = (.5 - abs(fract(q / J) - .5)) * J; float aa = max(length(fwidth(q)), .001);
          float jn = (1. - smoothstep(.004, .006 + aa, min(jd.x, jd.y))) * min(1., .012 / aa + .25);
          float st = smoothstep(1.12, 1.55, grime(q * .09 + .13, .09)), oil = smoothstep(1.4, 1.62, grime(q * .21 + .6, .21));
          float tone = grime(floor(q / J) * .173 + .05, .0001);
          diffuseColor.rgb *= mix(.9, 1.08, clamp(tone - .5, 0., 1.)) * mix(vec3(1.), vec3(.82,.81,.8), st) * mix(1., .6, oil);
          diffuseColor.rgb *= 1. - .5 * jn; xMatte = jn; xWet = oil * .5; }` : ''}
        ${x.slabs ? `{ // poured slabs: sealed joints, every slab a little different, tyre marks along x
          vec2 q = vWP.xz; float J = ${f(x.slabs)}; vec2 jd = (.5 - abs(fract(q / J) - .5)) * J; float aa = max(length(fwidth(q)), .002);
          float jn = (1. - smoothstep(.01, .016 + aa, min(jd.x, jd.y))) * min(1., .02 / aa + .12);
          float tone = grime(floor(q / J) * .173 + .05, .0001), st = smoothstep(1.02, 1.5, grime(q * .06 + .2, .06));
          float ty = smoothstep(1.05, 1.5, grime(vec2(q.x * .012, q.y * .55), .5)) * smoothstep(.8, 1.2, grime(q * .03 + .6, .03));
          diffuseColor.rgb *= mix(.8, 1.12, clamp(tone - .5, 0., 1.)) * mix(1., .72, st) * mix(1., .6, ty) * (1. - .6 * jn); xMatte = max(xMatte, jn); }` : ''}
        ${x.puddle ? `{ float lv = grime(vWP.xz * .021 + .37, .021) * .65 + grime(vWP.xz * .067, .067) * .35;
          xWet = smoothstep(1.13, 1.2, lv) * ${f(x.puddle * TUNE.puddles)};
          diffuseColor.rgb *= 1. - .22 * smoothstep(1.0, 1.15, lv); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * .45, xWet); }` : ''}`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor * mix(1., scanHr.g * 2., ${f(rough)}), .05, 1.);
        roughnessFactor = mix(mix(roughnessFactor, .45, xWear), .96, xMatte);
        roughnessFactor = mix(roughnessFactor, ${x.floor ? '.22' : '.04'}, xWet);`
      );
    // A wall without thickness cannot shade its own inner face: the sun would leak in as flickering stripes
    if (x.inside) s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nif (!gl_FrontFacing) { reflectedLight.directDiffuse *= .0; reflectedLight.directSpecular *= .0; }');
    if (x.wear) s.fragmentShader = s.fragmentShader.replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, .85, xWear);');
    if (relief)
      s.fragmentShader = s.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        float reach = 1. - smoothstep(6e-6, 2.5e-5, max(dot(scanDx, scanDx), dot(scanDy, scanDy))); // too fine to see further away
        if (reach > 0.) {
          float h0 = scanHr.r;
          float hx = textureGrad(uScanHr, scanUv + scanDx, scanDx, scanDy).r - h0;
          float hy = textureGrad(uScanHr, scanUv + scanDy, scanDx, scanDy).r - h0;
          vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition);
          vec3 r1 = cross(py, normal), r2 = cross(normal, px);
          float det = dot(px, r1);
          normal = normalize(abs(det) * normal - sign(det) * ${f(relief)} * reach * (1. - xWet) * (hx * r1 + hy * r2));
        }`
      );
    if (mir)
      s.fragmentShader = s.fragmentShader.replace(
        '#include <opaque_fragment>',
        `if (uMirK * uMirG > .001) {
          vec4 mc = uMirM * vec4(vWP, 1.); vec2 mu = mc.xy / mc.w;
          vec3 V = normalize(cameraPosition - vWP);
          vec3 wn = normalize((vec4(normal, 0.) * viewMatrix).xyz);
          float fr = pow(1. - max(V.y, 0.), ${x.floor ? '2.2' : '3.'});
          float k = ${x.floor ? `(.1 + .75 * fr) * ${f(TUNE.floor.reflect)} * (1. - .6 * smoothstep(.35, .85, roughnessFactor)) * (1. - xMatte)` : '(.12 + .8 * fr) * xWet'} * uMirK;
          vec3 mr = textureLod(uMir, mu + wn.xz * ${x.floor ? '.05' : '.012'}, ${x.floor ? '1.2 + roughnessFactor * 4.' : '.4'}).rgb;
          outgoingLight = mix(outgoingLight, min(mr, vec3(4.)), clamp(k, 0., 1.));
        }
        #include <opaque_fragment>`
      );
  };
  m.needsUpdate = true;
}

/* Scans that only ever lie in the background: half size on phones */
const BACKDROP = /^(sheet|coir)/;

/** One file, tried twice. */
async function get(file) {
  for (let left = 1; ; left--) {
    try {
      const r = await fetch(url(file));
      if (!r.ok) throw new Error(`${file}: ${r.status}`);
      return r;
    } catch (e) {
      if (!left) throw e;
      await new Promise((ok) => setTimeout(ok, 400));
    }
  }
}
/** Decoded away from the page where the browser can. Returns [picture, whether three has to flip it]. */
async function picture(file, width) {
  const blob = await (await get(file)).blob();
  const how = { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
  if (width) Object.assign(how, { resizeWidth: width, resizeHeight: width, resizeQuality: 'high' });
  try {
    return [await createImageBitmap(blob, how), false];
  } catch {
    const i = new Image();
    i.src = URL.createObjectURL(blob);
    await i.decode();
    URL.revokeObjectURL(i.src);
    return [i, true];
  }
}
const names = [...new Set(Object.values(USE).map((u) => u[0]))];
export const FILE_COUNT = names.length * 2 + 3;

/** onFile is called as each file is on the graphics card. */
export async function loadScans(renderer, { phone, anisotropy, onFile }) {
  const maps = {};
  const one = async (file) => {
    const [image, flip] = await picture(file, phone && BACKDROP.test(file) ? 512 : 0);
    const t = new THREE.Texture(image);
    t.flipY = flip;
    if (file.startsWith('trees')) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = file.startsWith('coir') ? THREE.MirroredRepeatWrapping : THREE.RepeatWrapping;
    t.anisotropy = anisotropy;
    t.needsUpdate = true;
    renderer.initTexture(t);
    onFile();
    return t;
  };
  const env = async (file) => {
    const b = new Uint8Array(await (await get(file)).arrayBuffer());
    const d = new Float32Array(b.length);
    for (let i = 0; i < b.length; i += 4) {
      const k = 2 ** (b[i + 3] - 128) / 255;
      d[i] = b[i] * k;
      d[i + 1] = b[i + 1] * k;
      d[i + 2] = b[i + 2] * k;
      d[i + 3] = 1;
    }
    const t = new THREE.DataTexture(d, 256, 128, THREE.RGBAFormat, THREE.FloatType);
    t.mapping = THREE.EquirectangularReflectionMapping;
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.flipY = true;
    t.needsUpdate = true;
    const g = new THREE.PMREMGenerator(renderer);
    const out = g.fromEquirectangular(t).texture;
    g.dispose();
    t.dispose();
    onFile();
    return out;
  };
  const [trees, indoor, outdoor] = await Promise.all([
    one('trees.webp'),
    env('indoor.bin'),
    env('outdoor.bin'),
    ...names.map(async (n) => (maps[n] = await Promise.all([one(`${n}.webp`), one(`${n}-hr.webp`)]))),
  ]);
  return { maps, trees, indoor, outdoor };
}

/** Lay the scans on every material found in the scene, clones included. */
export function dressScene(scene, { maps }) {
  const done = new Set();
  scene.traverse((o) => {
    for (const m of [].concat(o.material || [])) {
      if (done.has(m) || !USE[m.name]) continue;
      done.add(m);
      // Big backdrops go last, so whatever stands in front of them has already hidden most of the pixels
      if (['floor', 'ground', 'verge', 'road', 'wall'].includes(m.name)) o.renderOrder = 0.5;
      applyScan(m, USE[m.name], maps);
    }
  });
}
