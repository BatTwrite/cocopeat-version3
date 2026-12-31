// Paints the sheets away from the page, so the loader keeps moving and the 3D is built meanwhile
import { paintSheets, tinted } from './paint.js';
import { TUNE } from './tune.js';

self.onmessage = async ({ data }) => {
  try {
    Object.assign(TUNE.label, data.label); // brand colours come from the page's CSS
    const font = new FontFace('Plus Jakarta Sans Variable', `url(${data.font})`, { weight: '200 800' });
    self.fonts.add(await font.load());
    const jobs = [];
    paintSheets(tinted(data.logo, TUNE.label.print), data.size, (name, c) => {
      jobs.push(createImageBitmap(c, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }).then((image) => self.postMessage({ name, image }, [image])));
    });
    await Promise.all(jobs);
    self.postMessage({ done: true });
  } catch (e) {
    self.postMessage({ error: String(e) });
  }
};
