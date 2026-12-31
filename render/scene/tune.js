/*
 * Every look value worth tweaking, in one place.
 * Colours are sRGB hex. Lengths are metres. Film time `t`: 0 pour, 1 press, 2 pack,
 * 3 load, 4 lift, 5 road, 6 port, 7 ocean, 8+ quote form.
 * Camera moves and fog density per stage are in SHOTS (camera.js), light and sky in looks.js;
 * scroll length per stage stays in data/content.js.
 */
import { P } from '../palette.js'; // used by `label` below, the only brand colours in the scene

export const TUNE = {
  /* Text printed on the label, cartons, container and ship */
  brand: "GAIA'S HAW",
  product: '5 kg Cocopeat Block',

  block: {
    size: { w: 0.7, h: 0.35, d: 0.7 }, // 30 x 30 x 15 cm block, enlarged for the camera
    bevel: 0.026,
    bulge: 0.012, // the sides swell a little when the press lets go
    uneven: 0.008, // surface waviness from the press
    base: '#38271b',
    grains: ['#23160e', '#2e1d13', '#432c1d', '#5b3d28', '#6b3c24', '#7d5a3a'],
    fibres: ['#8f6a43', '#a98357', '#7c4428', '#69361f', '#c09a6b', '#3a2416'],
    roughness: 1, // multiplies the map, which runs 0.88 (damp) to 1.0
    normal: 1.5,
  },
  wrap: { filmRoughness: 0.42, paperRoughness: 0.8, clearcoat: 0.42, wrinkle: 0.8 },
  /* Ink and paper of the printed pack label and carton print */
  label: { paper: P.cream, tile: P.white, print: P.cocoa, band: P.sand, small: P.ink },
  loose: { pour: 21000, fibres: 2600, dust: 90, phone: 0.3 }, // phone: share of the particles kept on phones

  paint: { roughness: 0.52, metal: 0.35, wear: 0.02, dust: 0.38 },
  /* Every painted or built surface in the scene: ordinary industrial colours */
  surface: {
    machine: '#3d5768', // press, tank, cabinet, wrapper: grey-blue machine paint
    machineDark: '#333c43', // platen, yoke feet, beams
    housing: '#3c4043', // gearbox and motor of the conveyor drive
    elevator: '#4c6371', // pith elevator and motors
    safety: '#d9a21a', // guards
    forklift: '#cc5f20',
    conveyor: '#868c8f',
    belt: '#1d1f21',
    wall: '#a4a8a6',
    wallHall: '#aab1b0', // packing hall
    floorHall: '#707d79', // sealed grey-green epoxy
    quay: '#686762',
    column: '#7f8a91',
    window: '#dcebf5',
    floor: '#7f7e79',
    ground: '#74736d', // yard and quay concrete
    road: '#3a3c3f',
    verge: '#55602f',
    line: '#cfd0ca',
    marking: '#c9971f',
    steel: '#b6bbbe',
    fittings: '#2b2f32', // brackets, chassis, hinges
    tyre: '#17181a',
    glazing: '#1b2830', // cab and bridge glass
    container: '#1d477c',
    containerFrame: '#183c69',
    cab: '#dfe1e1',
    cabStripe: '#1c5fa8',
    trailer: '#6e777d',
    stacker: '#d99a1e',
    crane: '#c25a28',
    hull: '#1c2733',
    hullLow: '#8a2f27', // below the waterline stripe
    deck: '#8a4335', // red oxide primer
    superstructure: '#dcddd8',
    lifeboat: '#d9641f',
    print: '#eff2f3', // lettering on the container and ship
  },
  floor: { reflect: 0.9, jointEvery: 3.2 },
  containerRust: 0.6,
  hullRust: 0.5,
  // Other lines' containers
  cargo: ['#2b557d', '#86332a', '#3f6a50', '#a85f33', '#74797a', '#672d36', '#336a6e', '#a98438', '#b4b5ae', '#33465e', '#7c3a2c', '#5d6d74'],
  trees: 1.35, // brightness

  light: {
    // Sun, sky, fog and fill light are set per stage: LOOKS in looks.js
    shadowSoftness: 3.5,
  },
  lamps: { white: 5, amber: 3.4, green: 2.8, red: 2.8, screen: 1.2 },

  post: {
    exposure: 1.0,
    bloomThreshold: 2.6, bloomStrength: 0.16,
    ao: 0.95, aoRadius: 0.05, // radius as a share of camera distance
    blur: 0.55, blurFrom: 0.005, // shutter, and the screen speed at which blur starts
    lens: 0.011, lensSoft: 2.2, // rack focus: widest blur as a share of picture height, and how fast it builds up
    contrast: 0.26, vignette: 0.12, grain: 0, // noise is what costs most bytes in a compressed frame
   
    saturation: 1.02, // ACES takes a little colour out; this puts it back. No tint is applied
  },
  water: { deep: '#0f3f55', shallow: '#2c7480', reflect: 0.7, glint: 2.4, foam: 0.9 },
  puddles: 0.6,
  roadSpeed: 15, // metres per second the truck drives while you read
  suspension: 0, // truck bounce in metres. Any bounce reads as a shaking picture when scrolled

  quality: { dprDesktop: 1.5, dprFloor: 0.75, mirror: 0.4, dprPhone: 2, widestPhone: 1440, dprFloorPhone: 1 },
};
