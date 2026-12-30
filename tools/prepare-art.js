'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { launchBrowser } = require('./lib/browser-test');
const folder = path.resolve(__dirname, '../source/images');

// Keep the same point of interest as the CSS object-position on narrow screens.
async function render(src, width, crop, focus, quality) {
  const image = new Image();
  image.src = src;
  await image.decode();
  const sourceWidth = Math.min(crop || image.width, image.width);
  const x = Math.round((image.width - sourceWidth) * focus);
  const canvas = document.createElement('canvas');
  canvas.width = Math.min(sourceWidth, width);
  canvas.height = Math.round(canvas.width * image.height / sourceWidth);
  const context = canvas.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, x, 0, sourceWidth, image.height, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/webp', quality);
}

async function prepareArt() {
  const jobs = [
    ['../../themes/next/source/images/avatar.gif', 'branding/aikeko.webp', 160, 0, .5, .9],
    ['Z.A.T.O_02_ca04.jpg', 'city-820.webp', 820, 1024, .76, .81],
    ['Z.A.T.O_02_ca04.jpg', 'city-1440.webp', 1440, 0, .76, .81],
    // Frames retain the same 16:9 proportions and points of interest as the masters.
    ['zato/menu.webp', 'zato/menu-960.webp', 960, 0, .5, .82],
    ['zato/yard.webp', 'zato/yard-960.webp', 960, 0, .5, .67],
    ['zato/yard.webp', 'zato/yard-phone.webp', 336, 448, .5, .70]
  ];
  const browser = await launchBrowser();
  try {
    for (const [input, name, ...options] of jobs) {
      const type = path.extname(input).slice(1).replace('jpg', 'jpeg');
      const src = 'data:image/' + type + ';base64,' + fs.readFileSync(path.join(folder, input), 'base64');
      const data = await browser.evaluate('(' + render + ')(...' + JSON.stringify([src, ...options]) + ')');
      if (!data.startsWith('data:image/webp;base64,')) throw new Error('WebP encoding unavailable');
      const bytes = Buffer.from(data.split(',')[1], 'base64');
      const file = path.join(folder, name);
      if (!fs.existsSync(file) || !fs.readFileSync(file).equals(bytes)) fs.writeFileSync(file, bytes);
      console.log(name, bytes.length);
    }
  } finally {
    await browser.close();
  }
}
prepareArt().catch(error => { console.error(error); process.exitCode = 1; });
