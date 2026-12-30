// Crop neutral pose/layout guides only. No character artwork is rendered here.
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
const base = 'art-source/directional-sprites/guides';
const browser = await chromium.launch({ channel: 'msedge' });
try {
  const page = await browser.newPage();
  for (const [name, row] of [['east',6],['northeast',5]]) {
    const png = await page.evaluate(async ({ source, row }) => {
      const image = new Image(); image.src = 'data:image/png;base64,' + source; await image.decode();
      const c = document.createElement('canvas'); c.width = image.width; c.height = image.height / 8;
      c.getContext('2d').drawImage(image, 0, row * c.height, c.width, c.height, 0, 0, c.width, c.height);
      return c.toDataURL('image/png').split(',')[1];
    }, { source: readFileSync(base + '/locomotion.png').toString('base64'), row });
    writeFileSync(base + '/' + name + '-strip.png', Buffer.from(png, 'base64'));
  }
} finally { await browser.close(); }
