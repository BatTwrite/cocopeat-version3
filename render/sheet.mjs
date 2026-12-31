// Contact sheet:  node render/sheet.mjs out.jpg cols width file...
import sharp from 'sharp';
const [, , out, cols, width, ...files] = process.argv;
const W = +width; const m = await sharp(files[0]).metadata(); const H = Math.round((W * m.height) / m.width);
const tiles = await Promise.all(files.map(async (f, i) => ({ input: await sharp(f).resize(W, H, { fit: 'contain', background: '#444' }).toBuffer(), left: (i % cols) * W, top: Math.floor(i / cols) * H })));
await sharp({ create: { width: W * cols, height: H * Math.ceil(files.length / cols), channels: 3, background: '#444' } }).composite(tiles).jpeg({ quality: 85 }).toFile(out);
