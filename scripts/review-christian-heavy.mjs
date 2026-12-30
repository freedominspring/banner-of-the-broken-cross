// QA contact sheet only; does not alter production artwork.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { decodePNG, encodePNG } from './pack-modular-weapons.mjs';
const label = process.argv.includes('--before') ? 'before' : 'after';
const asset = 'assets/sprites/directional/christian-combat.png';
const body = decodePNG(label === 'before' ? execFileSync('git', ['show', 'v0.25.0:' + asset], { maxBuffer: 4 * 1024 * 1024 }) : readFileSync(asset));
const sheet = { width: 768, height: 2048, rgba: Buffer.alloc(768 * 2048 * 4) };
for (let row = 0; row < 8; row++) for (let col = 0; col < 3; col++) {
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const from = ((row * 128 + (y >> 1)) * body.width + (col + 3) * 128 + (x >> 1)) * 4;
    body.rgba.copy(sheet.rgba, ((row * 256 + y) * sheet.width + col * 256 + x) * 4, from, from + 4);
  }
}
mkdirSync('screenshots/wip/christian-heavy', { recursive: true });
writeFileSync(`screenshots/wip/christian-heavy/body-${label}.png`, encodePNG(sheet, [0, 1, 2, 3, 4]));
const pose = { width: 128, height: 128, rgba: Buffer.alloc(128 * 128 * 4) };
for (let y = 0; y < 128; y++) body.rgba.copy(pose.rgba, y * 128 * 4, (y * body.width + 384) * 4, (y * body.width + 512) * 4);
writeFileSync(`screenshots/wip/christian-heavy/south-windup-${label}.png`, encodePNG(pose, [0, 1, 2, 3, 4]));
