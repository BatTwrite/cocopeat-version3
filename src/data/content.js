/*
 * All copy lives here.
 * `todo: true` marks a figure that has NOT been verified by GAIA'S HAW. It is shown as "To be confirmed"
 * until a value is filled in. `check: true` marks a figure from the brief to be verified before launch.
 */
export const BRAND = "GAIA'S HAW";
export const TBC = 'To be confirmed';

/*
 * One entry per clip of the film, in order (see render/shots.js).
 *   word  giant word between two stages
 *   side  where the card sits; the subject has the other half
 */
export const PACE = {
  // Scroll length of a stage in % of the screen height. A swipe travels less than a wheel, so phones get more
  wide: { stage: 220, hero: 120, product: 200 },
  tall: { stage: 240, hero: 130, product: 210 },
  // ENTER up to 0.25, HOLD up to 0.65, EXIT after that. The scene reaches its reading pause at 0.25 and leaves it at 0.65
  scene: [[0, 0], [0.25, 0.34], [0.65, 0.76], [1, 1]],
  card: [0.04, 0.71], // the card comes in, and starts to leave
  word: [-0.22, 0.015], // giant word: over the change from the stage before
};
export const lengths = (tall) => clips.map((c) => PACE[tall ? 'tall' : 'wide'][c.id] || PACE[tall ? 'tall' : 'wide'].stage);
export const clips = [
  { id: 'hero', rest: 0, nav: 'Start' },
  { id: 'origin', rest: 0.45, nav: 'Origin' },
  {
    id: 'pour', rest: 0.45, nav: 'Pour', word: 'Poured', side: 'left',
    title: ['Loose pith', 'fills the hopper'],
    text: 'Washed, dried and sieved coconut pith rides the conveyor and streams into the steel hopper of the press.',
    rail: ['Wash', 'Dry', 'Sieve', 'Fill'],
    // TODO(client): fill in from a current lab report, then remove `todo`
    chips: [{ k: 'Moisture', todo: true }, { k: 'EC', todo: true }, { k: 'Sieve', todo: true }],
    alt: 'Loose brown cocopeat falling from a conveyor into the steel hopper of a grey-blue press',
  },
  {
    id: 'press', rest: 0.45, nav: 'Press', word: 'Pressed', side: 'right',
    title: ['Loose pith becomes', 'one 5 kg block'],
    text: 'The mould closes, the hydraulic ram presses behind shut doors, and one firm block comes out standing upright.',
    rail: ['Weigh', 'Fill mould', 'Hydraulic press', 'Block out'],
    chips: [{ k: 'Block', v: '5 kg' }, { k: 'Compression', v: '5 : 1', check: true }, { k: 'Expands to', v: '70–75 L', check: true }],
    alt: 'A finished cocopeat block standing upright on the conveyor beside the hydraulic press',
  },
  {
    id: 'pack', rest: 0.45, nav: 'Pack', word: 'Packed', side: 'left',
    title: ['Wrapped, labelled,', 'sealed, stacked'],
    text: "Clear film goes round the block, the GAIA'S HAW label goes on, the sealing bar comes down and the pack is set on its pallet.",
    rail: ['Wrap', 'Label', 'Seal', 'Stack'],
    chips: [{ k: 'Pallet', v: '200 blocks' }, { k: 'Pallet weight', v: '≈ 1 ton' }],
    alt: "A block with the GAIA'S HAW label under the sealing bar, stacked pallets in front",
  },
  {
    id: 'load', rest: 0.45, nav: 'Load', word: 'Loaded', side: 'right',
    title: ['Pallets fill', 'the container'],
    text: 'A forklift carries the pallets through the rear doors, deepest first, until the container is full.',
    rail: ['Lift pallet', 'Drive in', 'Stack', 'Close doors'],
    chips: [{ k: 'Container', v: '40 ft HC' }, { k: 'Pallets', v: '24' }, { k: 'Blocks', v: '4,800' }],
    alt: "An orange forklift at the open rear doors of a blue GAIA'S HAW container",
  },
  {
    id: 'lift', rest: 0.45, nav: 'Lift', word: 'Lifted', side: 'left',
    title: ['Up, across,', 'down on the truck'],
    text: 'The reach stacker locks on to the container, lifts it clear of the yard and lowers it on to the waiting trailer.',
    rail: ['Lock on', 'Lift', 'Align', 'Set down'],
    chips: [{ k: 'Container', v: '40 ft HC' }, { k: 'Minimum order', v: '1 container' }],
    alt: 'A reach stacker lowering the container on to a truck in a wide container yard',
  },
  {
    id: 'road', rest: 0.45, nav: 'Road', word: 'On the road', side: 'right',
    title: ['From Nilakottai', 'to the port'],
    text: 'The loaded container leaves Tamil Nadu by road and heads straight for the coast.',
    rail: ['Leave yard', 'Drive', 'Reach port'],
    chips: [{ k: 'Origin', v: 'Nilakottai' }, { k: 'State', v: 'Tamil Nadu' }],
    alt: 'The truck with the container on a tree-lined road in golden evening light',
  },
  {
    id: 'port', rest: 0.45, nav: 'Port', word: 'To port', side: 'left',
    title: ['Off the truck,', 'on to the ship'],
    text: 'The quay crane picks the container off the trailer and sets it in its place on deck.',
    rail: ['Hook on', 'Hoist', 'Lower on deck'],
    chips: [{ k: 'Container', v: '40 ft HC' }, { k: 'Discharge port', v: 'You name it' }],
    alt: 'A port crane lifting the container over a container ship at blue hour',
  },
  {
    id: 'sea', rest: 0.45, nav: 'Sea', word: 'At sea', side: 'right',
    title: ['Out to sea,', 'on its way to you'],
    text: 'One container of compressed coconut pith, on its way to become growing medium at the other end.',
    rail: ['Cast off', 'Sail', 'Arrive'],
    chips: [{ k: 'On board', v: '4,800 blocks' }, { k: 'Grows from', v: '1 container' }],
    alt: "A container ship named GAIA'S HAW sailing into a pale sunrise",
  },
  { id: 'product', rest: 0.8, nav: 'Product' },
];

export const hero = {
  title: ['From', 'block', 'to', 'bloom'],
  left: ['5 kg block.', '70+ litres of life.'], // check before launch
  right: ['Nilakottai,', 'Tamil Nadu, India'],
};
export const origin = {
  lines: ['Sun-dried.', 'Washed.', 'Sieved.'],
  text: 'Inside every coconut husk, long fibres hold a soft brown pith. Part the fibres and the pith falls free. That pith is cocopeat.',
  chip: 'Factory, Nilakottai',
  alt: 'A coconut husk opening above a heap of husks, fibres parting and loose pith falling out',
};
export const product = {
  title: ['Cocopeat', 'compressed', 'block'],
  text: 'Pressed coconut pith. Add water and it opens up into loose, airy growing medium.',
  cta: 'Start with one container',
  alt: "A single 5 kg cocopeat block with the GAIA'S HAW label, a seedling in loose cocopeat beside it",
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
  asks: ["What's in one container?", 'Minimum order?', 'Can I test it first?', 'How heavy is a pallet?', 'Where is it from?', 'Lab reports or certificates?', 'Price and delivery time?'],
  steps: ['Paid sample', 'First container', 'Price and delivery', 'Lab reports'],
};
// TODO(client): add the real profile addresses. An icon without an address is shown but is not a link.
export const socials = [{ name: 'Instagram', url: '' }, { name: 'LinkedIn', url: '' }, { name: 'YouTube', url: '' }, { name: 'Facebook', url: '' }];
