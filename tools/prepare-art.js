'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { launchBrowser } = require('./lib/browser-test');
const folder = path.resolve(__dirname, '../source/images');

// Keep the same point of interest as the CSS object-position on narrow screens.
async function render(src, width, crop) {
  const image = new Image();
  image.src = src;
  await image.decode();
  const sourceWidth = Math.min(crop || image.width, image.width);
  const x = Math.round((image.width - sourceWidth) * .76);
  const canvas = document.createElement('canvas');
  canvas.width = Math.min(sourceWidth, width);
  canvas.height = Math.round(canvas.width * image.height / sourceWidth);
  const context = canvas.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, x, 0, sourceWidth, image.height, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/webp', .81);
}

async function prepareArt() {
  const src = 'data:image/jpeg;base64,' + fs.readFileSync(path.join(folder, 'Z.A.T.O_02_ca04.jpg'), 'base64');
  const browser = await launchBrowser();
  try {
    for (const [width, crop] of [[820, 1024], [1440, 0]]) {
      const data = await browser.evaluate('(' + render + ')(' + JSON.stringify(src) + ',' + width + ',' + crop + ')');
      if (!data.startsWith('data:image/webp;base64,')) throw new Error('WebP encoding unavailable');
      const bytes = Buffer.from(data.split(',')[1], 'base64');
      const name = 'city-' + width + '.webp';
      const file = path.join(folder, name);
      if (!fs.existsSync(file) || !fs.readFileSync(file).equals(bytes)) fs.writeFileSync(file, bytes);
      console.log(name, bytes.length);
    }
  } finally {
    await browser.close();
  }
}
prepareArt().catch(error => { console.error(error); process.exitCode = 1; });
