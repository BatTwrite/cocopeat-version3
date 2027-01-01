/*
 * All copy lives here.
 * `todo: true` marks a figure that has NOT been verified by GAIA'S HAW. It is shown as "To be confirmed"
 * until a value is filled in. TODO(verify) marks figures from the brief that nobody has verified yet.
 * Contact details are in src/config.js.
 */
export const BRAND = "GAIA'S HAW";
export const TBC = 'To be confirmed';

/*
 * The film: stages (one clip of frames each, made by scripts/frames.mjs), and the cards that lie over them.
 * Lengths are in % of the screen height.
 */
export const PACE = {
  wide: { single: 210, hero: 180, product: 190 },
  tall: { single: 196, hero: 185, product: 190 },
  // Place in the scroll -> place in the clip: ENTER, a calmer HOLD, EXIT
  scene: [[0, 0], [0.25, 0.34], [0.65, 0.76], [1, 1]],
  cut: 12, // the last picture of a stage fades into the first of the next from this much before the change to this much after it
  word: [-26, 6], // giant word, around the change of stage
};
/* When a card comes and goes, and where Next, Previous and the dots stop: shares of its stage */
const WHEN = { in: 0.064, out: 0.86, rest: 0.45 };
/** word: giant word on the way to the next stage */
export const clips = [
  { id: 'hero', nav: 'Start', size: 'hero' },
  { id: 'machine', nav: 'Machine', size: 'single', word: 'Pressed', scene: PACE.scene },
  { id: 'package', nav: 'Package', size: 'single', word: 'Packed', scene: PACE.scene },
  { id: 'container', nav: 'Container', size: 'single', word: 'Loaded', scene: PACE.scene },
  { id: 'export', nav: 'Export', size: 'single', word: 'Exported', scene: PACE.scene },
  { id: 'ship', nav: 'Ship', size: 'single', scene: PACE.scene },
  { id: 'product', nav: 'Product passport', size: 'product' },
];
export const lengths = (tall) => clips.map((c) => PACE[tall ? 'tall' : 'wide'][c.size]);
/*
 *   side  where the card sits; the subject has the other half
 *   steps place in the clip (0..1) from which each step of `rail` is marked
 */
export const cards = [
  {
    id: 'press', clip: 'machine', ...WHEN, nav: 'Press', side: 'right',
    title: ['Loose pith becomes', 'one 5 kg block'],
    text: 'The mould closes, the hydraulic ram presses behind shut doors, and one firm block comes out standing upright.',
    rail: ['Weigh', 'Fill mould', 'Hydraulic press', 'Block out'],
    steps: [0, 0.34, 0.42, 0.52],
    // TODO(verify): 5 : 1 and 70–75 L are from the brief. Check them against a test before launch
    chips: [{ k: 'Block', v: '5 kg' }, { k: 'Compression', v: '5 : 1' }, { k: 'Expands to', v: '70–75 L' }],
    alt: 'One finished cocopeat block on the tray of the green press',
  },
  {
    id: 'pack', clip: 'package', ...WHEN, nav: 'Pack', side: 'left',
    title: ['Wrapped, labelled,', 'sealed, stacked'],
    text: "Clear film goes round the block, the GAIA'S HAW label goes on, the sealing bar comes down and the pack is set on its pallet.",
    rail: ['Wrap', 'Label', 'Seal', 'Stack'],
    steps: [0, 0.4, 0.55, 0.78],
    chips: [{ k: 'Pallet', v: '200 blocks' }, { k: 'Pallet weight', v: '≈ 1 ton' }],
    alt: 'A cocopeat block in clear film on a packing conveyor, wrapped pallets behind it',
  },
  {
    id: 'load', clip: 'container', ...WHEN, nav: 'Load', side: 'right',
    title: ['Pallets fill', 'the container'],
    text: 'A forklift carries the pallets through the rear doors, deepest first, until the container is full.',
    rail: ['Lift pallet', 'Drive in', 'Stack', 'Close doors'],
    steps: [0, 0.3, 0.5, 0.78],
    chips: [{ k: 'Container', v: '40 ft HC' }, { k: 'Pallets', v: '24' }, { k: 'Blocks', v: '4,800' }],
    alt: 'An orange forklift carrying a pallet through the open rear doors of a blue container',
  },
  {
    id: 'port', clip: 'export', ...WHEN, nav: 'Port', side: 'left',
    title: ['Off the truck,', 'on to the ship'],
    text: 'The quay crane picks the container off the trailer and sets it in its place on deck.',
    rail: ['Hook on', 'Hoist', 'Lower on deck'],
    steps: [0, 0.3, 0.72],
    chips: [{ k: 'Container', v: '40 ft HC' }, { k: 'Discharge port', v: 'You name it' }],
    alt: 'The crane holding a blue container beside a loaded container ship',
  },
  {
    id: 'sea', clip: 'ship', ...WHEN, nav: 'Sea', side: 'right',
    title: ['Out to sea,', 'on its way to you'],
    text: 'One container of compressed coconut pith, on its way to become growing medium at the other end.',
    rail: ['Cast off', 'Sail', 'Arrive'],
    steps: [0, 0.3, 0.8],
    chips: [{ k: 'On board', v: '4,800 blocks' }, { k: 'Minimum order', v: '1 container' }],
    alt: 'A loaded container ship sailing at sunrise, its wake behind it',
  },
];

export const hero = {
  title: ['From', 'block', 'to', 'bloom'],
  left: ['5 kg block.', '70+ litres of life.'], // TODO(verify): 70+ litres
  right: ['Nilakottai,', 'Tamil Nadu, India'],
};
export const product = {
  title: ['Cocopeat', 'compressed', 'block'],
  text: 'Pressed coconut pith. Add water and it opens up into loose, airy growing medium.',
  cta: 'Start with one container',
  alt: 'A cocopeat block sealed in clear film on the packing conveyor',
};
export const passport = [
  ['Product', 'Cocopeat compressed block'],
  ['Origin', 'Nilakottai, Tamil Nadu, India'],
  ['Block', '5 kg'],
  ['Pallet', '200 blocks ≈ 1 ton'],
  ['Container', '40 ft HC, 24 pallets, 4,800 blocks'],
  ['Minimum order', '1 container'],
  ['Sample', 'Paid, available'],
];
export const enquiry = {
  title: 'Start with one container. Grow from there.',
  text: 'Verify first: request a paid sample, test it in your own conditions, then order your first container.',
  // a: short answer shown under the questions. step: what "First step" is set to
  asks: [
    { q: "What's in one container?", a: '40 ft HC: 24 pallets, 4,800 blocks of 5 kg.', step: 'First container' },
    { q: 'Minimum order?', a: '1 container (40 ft HC). Before that you can order a paid sample.', step: 'First container' },
    { q: 'Can I test it first?', a: 'Yes. Paid samples are available: test one in your own conditions first.', step: 'Paid sample' },
    { q: 'How heavy is a pallet?', a: 'About 1 ton: 200 blocks of 5 kg.', step: 'First container' },
    { q: 'Where is it from?', a: 'Nilakottai, Tamil Nadu, India.', step: 'Paid sample' },
    { q: 'Lab reports or certificates?', a: 'Moisture, EC and sieve values are still to be confirmed. Send the enquiry and we will answer this in writing.', step: 'Lab reports' },
    { q: 'Price and delivery time?', a: 'Both depend on quantity and port of discharge. Fill in those two fields and we can quote.', step: 'Price and delivery' },
  ],
  steps: ['Paid sample', 'First container', 'Price and delivery', 'Lab reports'],
};
/** Everything Next, Previous, the dots and the menu can go to, in order. */
export const spots = [
  { id: 'hero', clip: 'hero', nav: 'Start', rest: 0 },
  ...cards.map(({ id, clip, nav, rest }) => ({ id, clip, nav, rest })),
  { id: 'product', clip: 'product', nav: 'Product', rest: 0.8 },
];
