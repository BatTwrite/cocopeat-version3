import * as THREE from 'three';
import { createMaterials } from './materials.js';
import { createFactory, PRESS } from './factory.js';
import { TREES, createLogistics } from './logistics.js';
import { createPort, SEA_Y } from './port.js';
import { loadScans, dressScene, ROLL, FILE_COUNT } from './scans.js';
import { createSheets, setAnisotropy, SHEET_COUNT } from './textures.js';
import { isPhone, readTier, remember } from '../tier.js';
import { clamp01, ss } from './utils.js';
import { TUNE } from './tune.js';
import { createPost } from './post.js';
import { createLooks, lookEnvironment } from './looks.js';
import { createWipes } from './wipes.js';
import { WIND } from './props.js';
import { createMirror, MIR } from './mirror.js';
import { createCamera, createPose, SHOT_OF } from './camera.js';

/* How long, either side of a stage boundary, something passes the lens and the set changes behind it */
const FADE = { 2: 0.1, 3: 0.09, 4: 0.1, 5: 0.1, 6: 0.11, 7: 0.1 };

async function loadImage(src) {
  for (let left = 1; ; left--) {
    const i = new Image();
    i.src = src;
    try {
      await i.decode();
      return i;
    } catch (e) {
      if (!left) throw e;
    }
  }
}
const APERTURE = 0.011; // metres at 4 m: only the press and packing shots use it
const pause = () => new Promise((ok) => setTimeout(ok, 0)); // lets the page draw the loader

/* Phones draw straight to the screen, so tone mapping and the grade of post.js happen in every material */
function gradeInMaterials() {
  const { contrast, saturation } = TUNE.post;
  THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
    'vec3 CustomToneMapping( vec3 color ) { return color; }',
    `vec3 CustomToneMapping( vec3 color ) {
      vec3 c = ACESFilmicToneMapping( color );
      c = mix( c, c * c * ( 3. - 2. * c ), ${contrast.toFixed(3)} );
      return clamp( mix( vec3( dot( c, vec3( .2126, .7152, .0722 ) ) ), c, ${saturation.toFixed(3)} ), 0., 1. );
    }`
  );
}

/**
 * Builds everything and resolves when the first frame of the film has been drawn.
 *   progress(task, share)  called when work has really finished. Tasks and their weights: loader.js
 *   alive()                false once the visitor has chosen to go on without the film
 */
export async function createWorld(canvas, { logoUrl, onQuality, progress, alive, size }) {
  const check = async () => {
    await pause();
    if (!alive()) throw new Error('stopped');
  };
  const gl = canvas.getContext('webgl2', { antialias: isPhone(), alpha: false, depth: true, stencil: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('no-webgl');
  const plan = readTier(gl);
  const { phone } = plan;
  const low = phone || plan.tier === 'low'; // fewer particles, lighter hidden detail
  const renderer = new THREE.WebGLRenderer({ canvas, context: gl });
  if (phone) gradeInMaterials();
  renderer.toneMapping = phone ? THREE.CustomToneMapping : THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = TUNE.post.exposure;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.localClippingEnabled = true;

  const scene = new THREE.Scene();
  const anisotropy = Math.min(phone && plan.tier === 'low' ? 4 : 8, renderer.capabilities.getMaxAnisotropy());
  setAnisotropy(anisotropy);
  // Downloads and painting run at the same time as the building below
  let files = 0;
  const scansReady = loadScans(renderer, { phone, anisotropy, onFile: () => progress('files', ++files / FILE_COUNT) });
  scansReady.catch(() => {}); // reported where it is awaited
  const [logo] = await Promise.all([
    loadImage(logoUrl),
    ...['800 40px "Plus Jakarta Sans Variable"', '700 40px "Bricolage Grotesque Variable"', '400 16px "Figtree Variable"'].map((f) => document.fonts?.load(f)),
  ]);
  await document.fonts?.ready;
  progress('fonts', 1);
  let painted = 0;
  const painting = createSheets(renderer, logo, phone ? 1024 : 2048, () => progress('sheets', ++painted / SHEET_COUNT));
  const M = createMaterials(logo, painting.sheets);
  // Without an HDR picture to add to, highlights on clear film would burn out
  if (phone) for (const m of [M.stretch, M.shell, M.acrylic]) m.opacity = 0.3;
  await check();
  const factory = createFactory(M, { low });
  progress('factory', 1);
  await check();
  const port = createPort(M, { low });
  progress('port', 1);
  await check();
  const scans = await scansReady;
  await check();
  const logistics = createLogistics(M, { low, trees: scans.trees });
  progress('truck', 1);
  await check();
  scene.environment = scans.indoor;
  // Reflections per stage: scanned ones by day, painted from the stage's own sky later on
  const ENVS = [scans.indoor, scans.indoor, scans.indoor, scans.outdoor, scans.outdoor, lookEnvironment(renderer, 5, '#4d4a30'), lookEnvironment(renderer, 6, '#23283a'), lookEnvironment(renderer, 7, '#3c6280')];
  scene.fog = new THREE.FogExp2(0xffffff, 0.02) /* colour set every frame, see looks.js */;

  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 2600);
  camera.layers.enable(1); // particles and decals: drawn, but not mirrored
  const lookAt = createLooks();
  let L = lookAt(0);
  const hemi = new THREE.HemisphereLight();
  const sun = new THREE.DirectionalLight();
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(4096);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = TUNE.light.shadowSoftness;
  const rim = new THREE.DirectionalLight();
  // The sky as a light with shadows: another point of it for each picture of an exposure, so corners and undersides go dark
  const dome = new THREE.DirectionalLight();
  for (const [l, size] of [[dome, 2048], [rim, 2048]]) {
    l.castShadow = true;
    l.shadow.mapSize.setScalar(size);
    l.shadow.bias = -0.0005;
  }
  scene.add(camera, hemi, sun, sun.target, rim, rim.target, dome, dome.target);

  // Gradient sky dome
  const skyU = { uH: { value: new THREE.Color() }, uZ: { value: new THREE.Color() }, uT: { value: 0 }, uSunD: { value: L.glowD }, uGlow: { value: new THREE.Color() }, uCl: { value: 0 }, uCloud: { value: L.cloudC } };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(2200, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: skyU,
      vertexShader: 'varying vec3 vP; void main(){ vP=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position.z=gl_Position.w*.999999; }',
      fragmentShader: `varying vec3 vP; uniform vec3 uH,uZ,uSunD,uGlow,uCloud; uniform float uT,uCl;
        float h(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
        float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
        void main(){ vec3 d=normalize(vP); float k=smoothstep(0.,.36,d.y); vec3 c=mix(uH,uZ,k);
        if(uCl>0. && d.y>.01){ // thin broken cloud, fading into the haze at the horizon
          vec2 q=d.xz/(d.y+.16)*1.1+uT*.003; q+=vec2(n(q*1.7),n(q*1.7+9.))*.55;
          float v=0.,a=.5; vec2 p=q; for(int i=0;i<7;i++){ v+=n(p)*a; p=mat2(.8,.6,-.6,.8)*p*2.07+3.1; a*=.52; }
          float w=0.; a=.5; p=q+normalize(uSunD.xz+.001)*.14; for(int i=0;i<4;i++){ w+=n(p)*a; p=mat2(.8,.6,-.6,.8)*p*2.07+3.1; a*=.52; }
          float m=smoothstep(.5,.8,v)*smoothstep(.02,.2,d.y)*uCl; float lit=clamp(.82+(v-w)*2.2,.55,1.15);
          c=mix(c,uCloud*lit*1.15,m*.85); }
        float sd=max(dot(d,uSunD),0.); c+=uGlow*(smoothstep(.99985,.99993,sd)*7. + pow(sd,2600.)*.8 + pow(sd,60.)*.4 + exp(-max(d.y,0.)*9.)*(.06+.3*pow(sd,2.))); // sun, its halo, and a warm band low in the sky
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }`,
    })
  );
  sky.renderOrder = 0.9; // last of the solid things: only the visible sky is shaded
  sky.frustumCulled = false;
  scene.add(sky);

  /*
   * Sets. Each stage draws exactly what is listed here and nothing else, so nothing can
   * be left over from another stage. What carries on from set to set is the block (in
   * `line`), then the container, then the ship.
   */
  const { yard, lifting, route, slab, vehicle, container } = logistics;
  const SETS = [
    [factory.press, factory.line], // 1 pour
    [factory.press, factory.line], // 2 press
    [factory.hall, factory.line], // 3 pack
    [yard, slab, container.root], // 4 load
    [lifting, slab, container.root, vehicle], // 5 lift
    [route, container.root, vehicle], // 6 road
    [port.port, port.ship, port.ocean.mesh, container.root, vehicle], // 7 port
    [port.ship, port.ocean.mesh, container.root], // 8 sea
  ];
  Object.entries({ press: factory.press, packing: factory.hall, line: factory.line, yard, slab, lifting, vehicle, road: route, port: port.port, ship: port.ship, ocean: port.ocean.mesh, container: container.root }).forEach(([n, p]) => (p.name = n));
  const pieces = [...new Set(SETS.flat())];
  scene.add(...pieces);
  const now = { a: 0, b: 0, mix: 0, shown: -1 };
  function show(n) {
    now.shown = n;
    pieces.forEach((p) => (p.visible = SETS[n].includes(p)));
    const inside = n < 3;
    scene.environment = ENVS[n];
    M.glass.envMap = M.cabin.envMap = inside ? scans.outdoor : ENVS[n]; // glass mirrors the open sky, brighter than the general fill
    skyU.uCl.value = inside ? 0 : L.cloudK;
  }
  const wipes = createWipes(M, camera);

  /* What a shot can travel with (see `on` in camera.js) */
  const box = new THREE.Vector3();
  const shipFocus = new THREE.Vector3();
  const still = new THREE.Vector3();
  const rig = new THREE.Vector3();
  const sail = new THREE.Vector3();
  const bases = [still, still, still, still, rig, still, sail];

  let W = 1;
  let H = 1;
  let portrait = false;
  const Q = TUNE.quality;
  const maxDpr = size ? size.ss : phone ? Math.max(1, Math.min(window.devicePixelRatio || 1, Q.dprPhone, Q.widestPhone / window.innerWidth)) : Math.min(window.devicePixelRatio || 1, Q.dprDesktop);
  let dpr = maxDpr;
  const post = phone ? null : createPost(renderer);
  const mirror = phone ? null : createMirror(renderer, Q.mirror);
  // 0 everything, 1 no motion blur + lighter edge smoothing, 2 also no contact AO, 3 also no planar mirror
  // Phones have none of these: they draw straight to the screen with the browser's own MSAA
  let level = phone ? 3 : 0;
  let dof = !phone;
  let bloom = !phone;
  // What to give up when frames run late, cheapest loss first. dpr is taken off the starting value
  const STEPS = [{}, { dof: false }, { bloom: false }, { level: 1 }, { dpr: 0.15 }, { level: 2 }, { dpr: 0.3 }, { level: 3 }, { dpr: 0.45 }];
  // Computers aim for close to 60
  const LATE = 1 / 48;
  const EARLY = 1 / 57;
  let step = 0;
  let retries = 2;
  // Dev only: ?quality=0..3 pins the level, for screenshots and tuning
  const pin = '0';
  if (pin !== null) {
    level = +pin;
    dof = !phone && level < 1;
    bloom = !phone && level < 3;
    if (phone) level = 3;
  }
  post?.samples(level);
  const subject = { x: 0, y: 0, z: 0, r: 1, floor: 0 };
  const setSubject = (x, y, z, r, floor) => {
    subject.x = x;
    subject.y = y;
    subject.z = z;
    subject.r = r;
    subject.floor = floor;
  };
  const count = { calls: 0, tris: 0 };
  renderer.info.autoReset = false;
  M.glass.envMapIntensity = M.cabin.envMapIntensity = 1.3;
  const shots = createCamera();
  const lens = { fov: 0, near: 0, x: 0, y: 0 };
  function resize() {
    W = size.w;
    H = size.h;
    portrait = W / H < 0.95;
    camera.aspect = W / H;
    shots.fit(W / H);
    lens.fov = 0; // set the lens again
    // Phones report a resize whenever the address bar slides away; the picture stays the same size then
    if (canvas.width === Math.floor(W * dpr) && canvas.height === Math.floor(H * dpr) && renderer.getPixelRatio() === dpr) return;
    renderer.setPixelRatio(dpr);
    renderer.setSize(W, H, false);
    post?.resize(canvas.width, canvas.height);
    mirror?.resize(canvas.width, canvas.height);
  }
  resize();

  /* ---------- Camera. Two poses while sets change: each set is filmed by its own shot ---------- */
  const poseA = createPose();
  const poseB = createPose();
  const cA = new THREE.Color();
  const axX = new THREE.Vector3();
  const axY = new THREE.Vector3();
  const jd = new THREE.Vector3();
  const lensX = new THREE.Vector3();
  const lensY = new THREE.Vector3();
  const lensZ = new THREE.Vector3();
  let sub = null; // the point on the pixel, the lens, the sun and the sky that this picture of the exposure stands for
  /**
   * The shadow box has one size per shot and moves in whole texels of the shadow map, measured along the map's
   * own axes, so shadow edges stand still while the camera moves.
   */
  function shine(light, d, p) {
    const cam = light.shadow.camera;
    const map = light.shadow.mapSize.x;
    if (cam.right !== p.sh) {
      cam.left = cam.bottom = -p.sh;
      cam.right = cam.top = p.sh;
      cam.near = 1;
      cam.far = 420;
      cam.updateProjectionMatrix();
      light.shadow.normalBias = 0.012 + 0.9 * ((p.sh * 2) / map); // about a texel
    }
    const texel = (p.sh * 2) / map;
    axX.set(0, 1, 0).cross(d).normalize();
    axY.crossVectors(d, axX);
    const sx = Math.round(p.look.dot(axX) / texel) * texel;
    const sy = Math.round(p.look.dot(axY) / texel) * texel;
    const sz = Math.round(p.look.dot(d));
    light.target.position.set(0, 0, 0).addScaledVector(axX, sx).addScaledVector(axY, sy).addScaledVector(d, sz);
    light.position.copy(light.target.position).addScaledVector(d, 200);
  }
  /** A direction near d, for a light that is `size` wide. */
  function near(d, size, x, y) {
    axX.set(0, 1, 0).cross(d).normalize();
    axY.crossVectors(d, axX);
    const r = Math.sqrt(x) * size;
    return jd.copy(d).addScaledVector(axX, Math.cos(y * 6.2832) * r).addScaledVector(axY, Math.sin(y * 6.2832) * r).normalize();
  }
  let rise = 0; // portrait: how far the picture moves up, clear of the card
  let focusNow = 5;
  let focusShot = -1;
  /** Points the camera, and everything that belongs to its position, at one of the two poses. */
  function aim(p, n) {
    // Each set keeps its own sun. The change happens behind the wipe, so shadows never swing
    L.from(n);
    port.ocean.uniforms.uSun.value.copy(L.glowD);
    camera.position.copy(p.pos);
    camera.up.set(0, 1, 0);
    camera.lookAt(p.look);
    // Slide the picture sideways (wide) or up (portrait) so the card never hides the subject
    const x = portrait ? 0 : -p.s * W * 0.225;
    if (sub) {
      camera.fov = p.fov;
      camera.near = p.near;
      const r = Math.sqrt(sub[2]) * APERTURE * p.a * (p.fd / 4);
      const lx = Math.cos(sub[3] * 6.2832) * r;
      const ly = Math.sin(sub[3] * 6.2832) * r;
      const k = H / (2 * Math.tan((p.fov * Math.PI) / 360)) / p.fd;
      camera.updateMatrixWorld();
      camera.matrixWorld.extractBasis(lensX, lensY, lensZ);
      camera.position.addScaledVector(lensX, lx).addScaledVector(lensY, ly);
      camera.setViewOffset(W, H, x + sub[0] - 0.5 - lx * k, rise + sub[1] - 0.5 + ly * k, W, H);
      lens.fov = 0;
    } else if (lens.fov !== p.fov || lens.near !== p.near || lens.x !== x || lens.y !== rise) {
      lens.fov = camera.fov = p.fov;
      lens.near = camera.near = p.near;
      lens.x = x;
      lens.y = rise;
      camera.setViewOffset(W, H, x, rise, W, H); // also updates the projection matrix
    }
    camera.updateMatrixWorld();
    if (now.mix) now.wipe = wipes.place(now.b, now.mix, W / H);
    scene.fog.density = port.ocean.uniforms.uDensity.value = p.d;
    sky.position.copy(p.pos);

    const s = sub || [0.5, 0.5, 0, 0, 0, 0, 0.7, 0.2];
    const inside = n < 3;
    shine(sun, near(L.sunD, inside ? 0.12 : 0.014, s[4], s[5]), p); // indoors light comes through wide panes
    shine(rim, near(L.rimD, 0.12, s[5], s[4]), p);
    const up = 0.14 + 0.86 * s[6]; // every part of the sky counts the same
    const flat = Math.sqrt(1 - up * up);
    shine(dome, jd.set(Math.cos(s[7] * 6.2832) * flat, up, Math.sin(s[7] * 6.2832) * flat), p);
  }

  function update(t, time) {
    L = lookAt(t);
    WIND.uWind.value = time;
    // Which set is on, and how far the next one has taken over
    const edge = Math.round(t);
    const w = FADE[edge];
    const changing = w && Math.abs(t - edge) < w;
    now.a = changing ? edge - 1 : Math.min(7, Math.floor(t));
    now.b = edge;
    now.mix = changing ? ss(edge - w, edge + w, t) : 0;
    if (now.mix <= 0.0005) now.mix = 0;
    if (!now.mix) now.wipe = wipes.place(0, 0, 1);
    if (now.a < 3) factory.update(t, time);
    const pose = logistics.update(t, time);
    ROLL.uRoll.value = logistics.rolled();
    port.update(t, time, pose, logistics.container.root, L);
    box.copy(logistics.container.root.position);
    shipFocus.copy(port.ship.position);

    rig.set(box.x, 0, box.z);
    sail.set(shipFocus.x, 0, shipFocus.z);
    rise = portrait ? H * 0.19 * (t > 8 ? 1 - clamp01((t - 8) / 0.6) : 1) : 0;
    const sa = SHOT_OF[now.a];
    shots.sample(sa, t, bases[sa], poseA);
    if (now.mix) {
      const sb = SHOT_OF[now.b];
      shots.sample(sb, t, bases[sb], poseB);
    }

    cA.copy(L.h);
    hemi.color.copy(L.fillS);
    hemi.groundColor.copy(L.fillG);
    hemi.intensity = L.fillK * 0.3; // light thrown back by the ground
    dome.color.copy(L.fillS);
    dome.intensity = L.domeK;
    sun.color.copy(L.sunC);
    sun.intensity = L.sunK;
    rim.color.copy(L.rimC);
    rim.intensity = L.rimK;
    scene.environmentIntensity = L.env;
    skyU.uGlow.value.copy(L.glowC).multiplyScalar(L.glowK);
    M.window.color.copy(L.panes);
    M.cabin.emissiveIntensity = L.night * 1.5;
    scene.fog.color.copy(cA);
    skyU.uH.value.copy(cA);
    skyU.uZ.value.copy(L.z);
    const oU = port.ocean.uniforms;
    oU.uFog.value.copy(cA);
    oU.uSky.value.copy(cA);
    oU.uZen.value.copy(skyU.uZ.value);
    oU.uLit.value.copy(L.water);
    oU.uGlow.value.copy(skyU.uGlow.value);
    oU.uGlint.value.copy(L.glowC).multiplyScalar(Math.min(1.3, L.glowK));

    skyU.uT.value = time;
    // What the camera follows keeps still in the picture, so it is left out of motion blur
    if (t < 3) setSubject(factory.hero.position.x, PRESS.y, 0, 0.7, PRESS.y + 0.01);
    else if (t < 6.95) setSubject(box.x, box.y, box.z, 9, 0.12);
    else setSubject(shipFocus.x, shipFocus.y, shipFocus.z, 62, shipFocus.y + 0.4);
    aim(poseA, now.a);
  }

  /* ---------- Quality governor ----------
     Decided from the frame times, but only carried out while nobody scrolls, at most once a second, and
     always before a picture is drawn: resizing a canvas wipes it, so doing it afterwards shows a blank frame */
  let due = null; // the change that is waiting
  let resting = 0; // seconds without scrolling
  let since = 9; // seconds since the last change
  let slow = 0;
  let fast = 0;
  let measuring = false;
  const sea = [port.ocean.mesh];
  let lead = 0; // the set that fills more of the picture
  let clear = 0; // 0..1, how much it does
  function reflect(n) {
    show(n);
    MIR.uMirK.value = mirror && n === lead && level < 3 ? clear : 0;
    MIR.uMirG.value = n === 7 ? 0 : 1;
    port.ocean.uniforms.uSeaK.value = n === 7 ? 1 : 0;
  }
  const job = {
    wipe: null, road: 0, mix: 0, useAO: false, useBlur: false, useBloom: false, dof: 0, focus: 5, shotA: 0, shotB: 0,
    swap() {
      reflect(now.b);
      aim(poseB, now.b);
      renderer.shadowMap.needsUpdate = true;
    },
  };
  /** moving: the visitor is scrolling. swap(draw, change): shows the old picture fading over the new one. */
  function render(dt, moving = false, swap = null) {
    resting = moving ? 0 : resting + dt;
    since += dt;
    if (due && resting > 0.35 && since > 1) {
      const change = due;
      due = null;
      since = 0;
      if (swap) swap(() => picture(0), change);
      else change();
    }
    picture(dt);
    if (dt === 0 || pin !== null || measuring) return;
    if (phone) balance(dt);
    else govern(dt);
  }
  function picture(dt) {
    // Shadows and mirror belong to exactly this frame. During a change-over both sets need their own shadows
    const { a, b, mix } = now;
    renderer.shadowMap.needsUpdate = true;
    // One mirror, used by the stronger set: factory floor, wet concrete, or the sea
    lead = mix > 0.5 ? b : a;
    clear = Math.abs(2 * mix - 1);
    const k = mirror && level < 3 ? clear : 0;
    if (k > 0.001) {
      reflect(lead);
      if (lead !== a) aim(poseB, b);
      mirror.render(scene, camera, lead === 7 ? SEA_Y : lead < 3 ? 0.012 : 0.03, sea);
      if (lead !== a) {
        aim(poseA, a);
        renderer.shadowMap.needsUpdate = true;
      }
    }
    reflect(a);
    renderer.info.reset();
    // Focus drifts to its mark like a hand on the ring; a new shot starts on its own mark
    const p = lead === a ? poseA : poseB;
    if (size || dt === 0 || focusShot !== p.shot) focusNow = p.fd; // offline: every frame stands on its own
    else focusNow += (p.fd - focusNow) * (1 - Math.exp(-dt * 5));
    focusShot = p.shot;
    job.dof = dof ? p.a * clear : 0;
    job.focus = focusNow;
    job.shotA = poseA.shot;
    job.shotB = poseB.shot;
    job.wipe = now.wipe;
    job.mix = mix;
    job.road = (mix ? 0 : a) === 5 ? logistics.pace() : 0;
    job.useAO = level < 2;
    job.useBlur = false; // frames may be looked at standing still
    job.useBloom = bloom && level < 3;
    if (sub) post.expose(scene, camera, job, sub.i === 0, sub.n);
    else if (phone) draw();
    else post.render(scene, camera, subject, job);
    globalThis.shownScene = scene;
    count.calls = renderer.info.render.calls;
    count.tris = renderer.info.render.triangles;
  }
  /**
   * One finished frame, offline: the average of n pictures spread over the time the shutter is open, each with its
   * own point on the pixel, the lens, the sun and the sky. That is where the soft shadows, the occlusion, the clean
   * edges, the depth of field and the motion blur come from. Every frame uses the same points, so nothing boils.
   *   at(u) -> [film time, clock]
   */
  function expose(at, u, open, n) {
    for (let i = 0; i < n; i++) {
      const pair = (m) => { const q = (i * m + 3) % n; return [(q + 0.5) / n, (q * 0.6180339887 + 0.21) % 1]; };
      sub = [...pair(5), ...pair(7), ...pair(11), ...pair(13)];
      sub.i = i;
      sub.n = n;
      const [t, time] = at(clamp01(u + ((i + 0.5) / n - 0.5) * open));
      update(t, time);
      picture(0);
    }
    sub = null;
    post.develop();
  }
  function govern(dt) {
    if (due) return;
    if (dt > LATE) (slow++, (fast = 0));
    else if (dt < EARLY) (fast++, (slow = Math.max(0, slow - 1)));
    if (slow > 14 && step < STEPS.length - 1) due = () => go(step + 1);
    // Climb back after a long smooth stretch, but do not see-saw
    else if (fast > 900 && step > 0 && retries > 0) {
      retries--;
      due = () => go(step - 1);
    }
  }
  function go(n) {
    step = n;
    slow = fast = 0;
    const seen = STEPS.slice(0, n + 1);
    const l = Math.max(...seen.map((q) => q.level ?? 0));
    const d = Math.max(Math.min(Q.dprFloor, maxDpr), maxDpr - Math.max(...seen.map((q) => q.dpr ?? 0)));
    dof = !seen.some((q) => q.dof === false);
    bloom = !seen.some((q) => q.bloom === false);
    const changed = l !== level || d !== dpr;
    if (l !== level) post.samples(l);
    TREES.uCut.value = l > 1 ? 0.5 : 0.05; // without MSAA leaves need a hard edge
    level = l;
    dpr = d;
    if (changed) resize();
    onQuality?.(n / (STEPS.length - 1)); // the cards simplify their glass too
    keep(n);
  }
  const keep = (start) => {
    plan.start = start;
    remember(plan);
  };

  /* Phones: one picture, or two side by side with the seam behind whatever is passing the lens */
  function draw() {
    renderer.setRenderTarget(null);
    if (!now.mix) return renderer.render(scene, camera);
    const cut = Math.round(clamp01(now.wipe.at) * W);
    const left = now.wipe.dir > 0; // the new set comes in from the left
    renderer.setScissorTest(true);
    renderer.setScissor(left ? cut : 0, 0, left ? W - cut : cut, H);
    renderer.render(scene, camera);
    job.swap();
    renderer.setScissor(left ? 0 : cut, 0, left ? cut : W - cut, H);
    renderer.render(scene, camera);
    renderer.setScissorTest(false);
    return undefined;
  }

  /* Phones: only sharpness gives way. Looked at once a second: under 30 fps a step down, a few
     seconds over 50 a step up. If going up did not hold, the next try waits twice as long */
  const floor = Math.min(maxDpr, Q.dprFloorPhone);
  let frames = 0;
  let spent = 0;
  let good = 0;
  let wait = 3;
  let rose = false;
  function balance(dt) {
    if (dt > 0.25) return; // the tab was away
    frames++;
    spent += dt;
    if (spent < 1 || due) return;
    const fps = frames / spent;
    frames = spent = 0;
    let next = dpr;
    good = fps > 50 ? good + 1 : 0;
    if (fps < 29.5 && dpr > floor) { // a screen held at 30 by the battery saver reads as 29.9
      next = Math.max(floor, dpr - 0.15);
      if (rose) wait = Math.min(60, wait * 2);
      rose = false;
    } else if (good >= wait && dpr < maxDpr) {
      next = Math.min(maxDpr, dpr + 0.15);
      rose = true;
      good = 0;
    }
    if (next === dpr) return;
    due = () => {
      dpr = next;
      resize();
      keep(dpr);
    };
  }

  /* ---------- Behind the loader ---------- */
  dressScene(scene, scans);
  // See-through things are drawn in a fixed order, not by distance: that can change from frame to frame
  const ORDER = { livery: 0.95, marks: 0.95, shipName: 0.95, stencil: 0.95, acrylic: 2, stretch: 2.1, shell: 2.2, film: 2.3 };
  scene.traverse((o) => {
    if (ORDER[o.material?.name]) o.renderOrder = ORDER[o.material.name];
  });
  await check();

  // 1. Every shader. All sets and lights are on, so the programs are the ones the film uses
  const target = post ? post.main : null;
  update(0, 0);
  const hidden = [];
  scene.traverse((o) => {
    if (!o.visible) {
      hidden.push(o);
      o.visible = true;
    }
  });
  renderer.setRenderTarget(target);
  renderer.compile(scene, camera);
  renderer.setRenderTarget(null);
  post?.compile(camera);
  hidden.forEach((o) => (o.visible = false));
  for (;;) {
    const all = renderer.info.programs;
    const done = all.filter((p) => p.isReady()).length;
    progress('shaders', done / all.length);
    if (done === all.length) break;
    await new Promise((ok) => setTimeout(ok, 30));
    if (!alive()) throw new Error('stopped');
  }
  const compiled = renderer.info.programs.length;

  // 2. The painted sheets, already on the graphics card one by one
  await painting.ready;
  await check();

  // 3. One small hidden frame of every stage and every change of set: uploads geometry, shadows and the rest
  renderer.setPixelRatio(1);
  renderer.setSize(320, 180, false);
  post?.resize(320, 180);
  mirror?.resize(320, 180);
  const px = new Uint8Array(4);
  const finish = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); // waits for the graphics card
  const TIMES = [0, 0.3, 1.4, 1.8, 2, 2.4, 3, 3.45, 4, 4.3, 4.8, 5, 5.5, 6, 6.3, 6.6, 7, 7.55, 8.5];
  for (let i = 0; i < TIMES.length; i++) {
    update(TIMES[i], 0);
    render(0);
    finish();
    progress(`stage${Math.min(8, Math.floor(TIMES[i]) + 1)}`, 1);
    progress('frames', (i + 1) / TIMES.length);
    await check();
  }

  // 4. How fast is this device really? Under a second of true frames; a refresh already knows
  if (pin === null) {
    if (plan.known && plan.start !== null) {
      if (phone) dpr = Math.min(maxDpr, Math.max(floor, plan.start));
      else go(Math.min(STEPS.length - 1, plan.start));
    } else {
      if (!phone && plan.tier !== 'high') go(plan.tier === 'low' ? 5 : 1);
      if (phone && plan.tier === 'low') dpr = Math.max(floor, maxDpr - 0.45);
      resize();
      const ms = await probe();
      if (phone) {
        if (ms > 1000 / 32) dpr = Math.max(floor, dpr * Math.sqrt(1000 / 38 / ms));
        keep(dpr);
        if (ms > 1000 / 24) plan.tier = 'low';
      } else {
        if (ms > 1000 / 20) go(5);
        else if (ms > 1000 / 30) go(4);
        else if (ms > 1000 / 48) go(Math.max(step, 3));
        else keep(step);
        if (ms > 1000 / 20) plan.tier = 'low';
        else if (ms > 1000 / 48) plan.tier = 'medium';
      }
      remember(plan);
    }
  }
  progress('probe', 1);
  /* Typical time of a frame in ms: the slower of the two heaviest pictures. Each frame is waited for,
     so nothing piles up on the graphics card and the first real frame comes at once */
  async function probe() {
    measuring = true;
    let worst = 0;
    for (const at of [0.3, 2.47]) {
      const times = [];
      const end = performance.now() + 400;
      for (let i = 0; i < 12 && (i < 4 || performance.now() < end); i++) {
        const t0 = performance.now();
        update(at, i / 60);
        render(1 / 60);
        finish();
        if (i > 1) times.push(performance.now() - t0); // the first two still fill new buffers
      }
      times.sort((x, y) => x - y);
      worst = Math.max(worst, times[times.length >> 1]);
      await check();
    }
    measuring = false;
    return worst;
  }

  // 5. The first real frame, full size
  resize();
  update(0, 0);
  render(0);
  finish();
  await check();
  progress('first', 1);

  function dispose() {
    scene.traverse((o) => {
      o.geometry?.dispose();
      (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m && m.dispose());
    });
    new Set(ENVS).forEach((e) => e.dispose());
    post?.dispose();
    mirror?.dispose();
    renderer.dispose();
  }

  return { expose, update, render, resize, dispose, finish, renderer, scene, stats: () => ({ tier: plan.tier, start: plan.start, phone, maxDpr, compiled, programs: renderer.info.programs.length, textures: renderer.info.memory.textures, dpr, level, ...count, set: now.a, next: now.mix ? now.b : null, dof: job.dof, bloom: job.useBloom, fov: camera.fov, focus: job.focus, on: pieces.filter((p) => p.visible).map((p) => p.name) }), camera, truckOut: () => !vehicle.children.some((c) => c.visible) };
}
