// Brand ink for printed labels inside the rendered scenes (same six colours as src/styles/global.css).
export const P = { cream: '#F1F3E0', white: '#FFFFFF', sand: '#CCBEA8', clay: '#996A4A', cocoa: '#7A4A29', ink: '#2D1309' };
const rgb = (hex) => [0, 2, 4].map((i) => parseInt(hex.slice(1 + i, 3 + i), 16));
export const alpha = (hex, a) => `rgba(${rgb(hex).join(',')},${a})`;
