import * as THREE from 'three';
import { rng } from './utils.js';
import { TUNE } from './tune.js';
import { HEAD, canvas, tinted, drawBarcode } from './paint.js';
import { tex } from './textures.js';

const INK = TUNE.surface.print;

function liveryCanvas(logo) {
  const [c, g] = canvas(1400, 300);
  g.drawImage(logo, 10, 10, 280, 280);
  g.fillStyle = INK;
  g.textBaseline = 'middle';
  g.font = `800 132px ${HEAD}`;
  g.fillText(TUNE.brand, 320, 122);
  g.font = `700 50px ${HEAD}`;
  g.letterSpacing = '14px';
  g.fillText('NATURAL COCOPEAT', 326, 230);
  // Sun-faded, chipped print
  const r = rng(4);
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 900; i++) {
    g.globalAlpha = 0.2 + r() * 0.7;
    g.fillRect(r() * 1400, r() * 300, 1 + r() * (r() > 0.9 ? 26 : 4), 1 + r() * 3);
  }
  for (let x = 0; x < 1400; x += 56) {
    g.globalAlpha = 0.1;
    g.fillRect(x, 0, 14, 300); // paint thins where the steel folds
  }
  return c;
}

/* Container number, weights and door labels. Upper strip: sides. Lower: door panel. */
function marksCanvas() {
  const [c, g] = canvas(512, 512);
  g.fillStyle = INK;
  g.font = `700 58px ${HEAD}`;
  g.fillText('GHWU 402618', 8, 62);
  g.strokeStyle = g.fillStyle;
  g.lineWidth = 5;
  g.strokeRect(424, 12, 56, 62);
  g.fillText('7', 436, 62);
  g.font = `700 46px ${HEAD}`;
  g.fillText('45G1', 8, 118);
  g.font = `700 50px ${HEAD}`;
  g.fillText('GHWU', 8, 200);
  g.fillText('402618 7', 8, 252);
  g.fillText('45G1', 8, 304);
  g.font = `600 24px ${HEAD}`;
  [['MAX. GROSS', '32,500 KG'], ['TARE', '3,870 KG'], ['PAYLOAD', '28,630 KG'], ['CU. CAP.', '76.4 CU.M']].forEach(([a, b], i) => {
    g.fillText(a, 8, 350 + i * 36);
    g.fillText(b, 190, 350 + i * 36);
  });
  g.fillStyle = '#e9c21c';
  g.fillRect(390, 330, 90, 70);
  g.fillStyle = '#17181a';
  g.font = `800 30px ${HEAD}`;
  g.fillText('HC', 414, 376);
  g.fillStyle = '#e4e6e6';
  g.fillRect(390, 420, 90, 64);
  g.fillStyle = '#222426';
  drawBarcode(g, 396, 428, 78, 20);
  g.fillRect(396, 456, 78, 3);
  g.fillRect(396, 466, 60, 3);
  return c;
}

/* Tiles seamlessly: one yellow and one black band per repeat */
function hazardCanvas() {
  const [c, g] = canvas(128, 128);
  g.fillStyle = TUNE.surface.safety;
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#1b1c1e';
  for (const x of [-128, 0, 128]) {
    g.beginPath();
    g.moveTo(x, 128);
    g.lineTo(x + 64, 128);
    g.lineTo(x + 192, 0);
    g.lineTo(x + 128, 0);
    g.fill();
  }
  const r = rng(2);
  for (let i = 0; i < 260; i++) {
    g.fillStyle = `rgba(60,58,54,${r() * 0.45})`;
    g.fillRect(r() * 128, r() * 128, 1 + r() * 7, 1 + r() * 2);
  }
  return c;
}

function stencilCanvas() {
  const [c, g] = canvas(1024, 128);
  g.fillStyle = TUNE.surface.marking;
  g.font = `800 104px ${HEAD}`;
  g.textAlign = 'center';
  g.fillText('KEEP CLEAR', 512, 102);
  const r = rng(14);
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 900; i++) g.fillRect(r() * 1024, r() * 128, 1 + r() * 16, 1 + r() * 5);
  return c;
}

function shipNameCanvas() {
  const [c, g] = canvas(2048, 256);
  g.fillStyle = INK;
  g.font = `800 200px ${HEAD}`;
  g.fillText(TUNE.brand.toUpperCase(), 20, 200);
  return c;
}

export function createMaterials(artwork, sheets) {
  const T = TUNE;
  const S = T.surface;
  const logo = tinted(artwork, INK); // white on steel
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const phys = (o) => new THREE.MeshPhysicalMaterial(o);
  const paint = (color, o) => std({ color, roughness: T.paint.roughness, metalness: T.paint.metal, ...o });
  const lamp = (color, emissive, k) => std({ color, emissive, emissiveIntensity: k, roughness: 0.4 });
  const L = T.lamps;
  const decal = (c) => std({ map: tex(c), transparent: true, roughness: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  // Clear plastic and glass add their highlights to what is behind them and never cloud it
  const clear = (o, shine) => phys({ color: '#000', transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, envMapIntensity: shine, ...o });
  const flat = new THREE.Vector2(1, 1);
  // Light from the surroundings reaches every corner, whatever stands in the way. The sky lamp in world.js does that
  // job with shadows, so only a little of it is left; reflections stay as they are
  const G = 'iblIrradiance += getIBLIrradiance( geometryNormal );';
  THREE.ShaderChunk.lights_fragment_maps = THREE.ShaderChunk.lights_fragment_maps.replace(G, G.replace(' );', ' ) * .3;'));
  const n = (k) => flat.clone().multiplyScalar(k);

  const M = {
    paint: paint(S.machine),
    paintDark: paint(S.machineDark),
    housing: paint(S.housing), // drive housings
    frame: paint(S.conveyor),
    green: paint(S.elevator),
    stripe: paint(S.cabStripe),
    trailer: paint(S.trailer),
    safety: paint(S.safety),
    steel: std({ color: S.steel, roughness: 0.3, metalness: 0.9 }),
    steel2: std({ color: S.steel, roughness: 0.32, metalness: 0.9, side: THREE.DoubleSide }),
    dark: std({ color: S.fittings, roughness: 0.62, metalness: 0.2 }),
    rubber: std({ color: S.tyre, roughness: 0.95 }),
    belt: std({ color: S.belt, roughness: 0.95 }),
    beltTop: std({ map: sheets.beltMap, normalMap: sheets.beltNormal, roughness: 0.95 }),
    copper: std({ color: '#a8683a', roughness: 0.42, metalness: 0.85 }),
    red: paint('#c4201a', { roughness: 0.35 }),
    lampGreen: lamp('#8fe08a', '#2fd44a', L.green),
    lampAmber: lamp('#ffc46b', '#ff9a24', L.amber),
    lampBlink: lamp('#ffb04d', '#ff8c1a', L.amber),
    lampWhite: lamp('#fff3dc', '#ffdca0', L.white),
    lampRed: lamp('#a3231a', '#ff2a18', L.red),
    screen: lamp('#0f1a18', '#5fd6a8', L.screen),
    wood: std({ color: '#a37f55', roughness: 0.88 }),
    wall: std({ color: S.wall, roughness: 0.85, metalness: 0 }),
    column: paint(S.column),
    window: new THREE.MeshBasicMaterial({ color: S.window }),
    hazard: std({ name: 'hazard', map: tex(hazardCanvas(), { repeat: [1, 1] }), roughness: 0.6 }),
    floor: std({ color: S.floor, roughness: 0.52 }),
    ground: std({ color: S.ground, roughness: 0.92 }),
    verge: std({ color: S.verge, roughness: 1 }),
    road: std({ color: S.road, roughness: 0.9 }),
    line: std({ color: S.line, roughness: 0.8 }),
    lineY: std({ color: S.marking, roughness: 0.8 }),
    lineRoad: std({ color: S.marking, roughness: 0.8 }),
    stencil: decal(stencilCanvas()),
    coir: std({ color: '#4d3b2d', roughness: 1 }),
    block: std({
      map: sheets.blockMap, normalMap: sheets.blockNormal, normalScale: n(T.block.normal),
      roughnessMap: sheets.blockOrm, aoMap: sheets.blockOrm, roughness: T.block.roughness, metalness: 0,
    }),
    wrap: phys({
      map: sheets.wrapMap, normalMap: sheets.wrapNormal, normalScale: n(T.wrap.wrinkle),
      roughnessMap: sheets.wrapRough, roughness: 1, metalness: 0,
      clearcoat: T.wrap.clearcoat, clearcoatMap: sheets.wrapRough, clearcoatRoughness: 0.24,
      clearcoatNormalMap: sheets.wrapNormal, clearcoatNormalScale: n(T.wrap.wrinkle),
    }),
    carton: std({ map: sheets.cartonMap, normalMap: sheets.cartonNormal, roughness: 0.9 }),
    stretch: clear({ normalMap: sheets.stretch, normalScale: n(1.1), roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.12 }, 0.85),
    grain: std({ color: '#ffffff', roughness: 1 }),
    acrylic: clear({ roughness: 0.08, specularIntensity: 0.35 }, 0.5),
    film: phys({
      color: '#d5ddd2', roughness: 0.15, normalMap: sheets.stretch, normalScale: n(0.8), transparent: true, opacity: 0.3,
      side: THREE.DoubleSide, depthWrite: false, clearcoat: 1, clearcoatRoughness: 0.08,
    }),
    shell: clear({ normalMap: sheets.stretch, normalScale: n(0.7), roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.16 }, 1.1), // stretch film, tight round a block
    container: paint(S.container, { roughness: 0.55, side: THREE.DoubleSide }),
    containerDark: paint(S.containerFrame, { roughness: 0.55 }),
    boxPaint: paint('#ffffff', { roughness: 0.55, side: THREE.DoubleSide }),
    boxSide: std({ map: sheets.sideMap, normalMap: sheets.sideNormal, roughness: 0.62, metalness: 0.1 }),
    boxDoor: std({ map: sheets.doorMap, normalMap: sheets.doorNormal, roughness: 0.62, metalness: 0.1 }),
    boat: paint(S.lifeboat),
    livery: decal(liveryCanvas(logo)),
    marks: decal(marksCanvas()),
    shipName: decal(shipNameCanvas()),
    stacker: paint(S.stacker),
    forklift: paint(S.forklift),
    wallHall: std({ color: S.wallHall, roughness: 0.8 }),
    floorHall: std({ color: S.floorHall, roughness: 0.46 }),
    quay: std({ color: S.quay, roughness: 0.92 }),
    cab: phys({ color: S.cab, roughness: 0.42, clearcoat: 0.8, clearcoatRoughness: 0.12 }),
    glass: std({ color: S.glazing, roughness: 0.08, metalness: 0.6 }),
    cabin: std({ color: S.glazing, roughness: 0.1, metalness: 0.5, emissive: '#ffcf8f', emissiveIntensity: 0 }), // ship windows, lit at dusk
    hull: paint(S.hull, { side: THREE.DoubleSide }),
    hullLow: paint(S.hullLow, { side: THREE.DoubleSide }),
    deck: paint(S.deck, { roughness: 0.8 }),
    white: paint(S.superstructure),
    crane: paint(S.crane),
  };
  M.boxes = [M.boxDoor, M.boxDoor, M.boxSide, M.boxSide, M.boxSide, M.boxSide];
  for (const [k, m] of Object.entries(M)) if (m.isMaterial) m.name = k;
  return M;
}
