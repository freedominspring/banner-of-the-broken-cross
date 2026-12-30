// Reproducible alpha-only cleanup of AI output, explicitly approved by the user.
// Does not repaint, rescale, mirror, synthesize poses, or replace source images.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2), at = args.indexOf('--file');
const modular=args.includes('--modular');
const dodge=args.includes('--dodge');
assert.ok(!(modular&&dodge),'Select one source collection');
const input = join(root, dodge?'art-source/dodge-sprites/generated':modular?'art-source/directional-sprites/modular-bodies':'art-source/directional-sprites/generated');
const output = join(root, dodge?'art-source/dodge-sprites/cleaned':modular?'art-source/directional-sprites/modular-bodies/cleaned':'art-source/directional-sprites/cleaned');
const targets = at >= 0 ? [resolve(root, args[at + 1])] : readdirSync(input).filter(n => n.endsWith('.png')&&!n.endsWith('-missing-grips.png')).map(n => join(input, n));
assert.ok(args.includes('--all') || at >= 0 || args.includes('--self-test'), 'Use --file <source> or --all (or --self-test)');
for (const target of targets) assert.equal(dirname(target), input, 'Only immutable generated inputs are accepted');
const hash = data => createHash('sha256').update(data).digest('hex');
const slash = path => relative(root, path).replaceAll('\\', '/');
const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined });
const page = await browser.newPage();
page.setDefaultTimeout(120000);
try {
  await page.evaluate(() => {
    window.cleanAlpha = (rgba, width, height, removeSyntheticChroma = false) => {
      const pixels = width * height, seen = new Uint8Array(pixels), keep = new Uint8Array(pixels);
      const queue = new Int32Array(pixels), components = [];
      const a = i => rgba[i * 4 + 3];
      const neighbors = (p, visit) => {
        const x = p % width, y = Math.floor(p / width);
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++)
          if ((dx || dy) && x + dx >= 0 && x + dx < width && y + dy >= 0 && y + dy < height) visit(p + dy * width + dx);
      };
      for (let p = 0; p < pixels; p++) {
        if (seen[p] || a(p) <= 16) continue;
        let head = 0, tail = 1; queue[0] = p; seen[p] = 1;
        while (head < tail) neighbors(queue[head++], q => { if (!seen[q] && a(q) > 16) { seen[q] = 1; queue[tail++] = q; } });
        components.push(Int32Array.from(queue.subarray(0, tail)));
      }
      const largest = Math.max(0, ...components.map(c => c.length));
      const minimumArea = Math.max(12, Math.floor(largest * .002));
      let discardedComponents = 0;
      for (const component of components) {
        if (component.length < minimumArea) { discardedComponents++; continue; }
        for (const p of component) keep[p] = 1;
      }
      // Retain the original antialias halo within two pixels of a substantial
      // painted component. Small isolated flecks elsewhere are not subjects.
      let fringe = keep.slice();
      for (let pass = 0; pass < 2; pass++) {
        const next = fringe.slice();
        for (let p = 0; p < pixels; p++) if (fringe[p]) neighbors(p, q => { if (a(q)) next[q] = 1; });
        fringe = next;
      }
      let removedPixels = 0, removedChroma = 0, retainedPixels = 0;
      for (let p = 0; p < pixels; p++) {
        const i = p * 4, alpha = rgba[i + 3];
        if (!alpha) continue;
        let synthetic = false;
        if (removeSyntheticChroma && rgba[i] > 235 && rgba[i + 2] < 20 && (rgba[i + 1] < 20 || rgba[i + 1] > 235)) {
          // Opt-in only for a visually reviewed source with synthetic pure-RGB
          // red/yellow matte contamination, not a character wearing red or fire.
          // These extreme matte colors are absent from the painted costume.
          synthetic = true;
        }
        if (!fringe[p] || synthetic) {
          rgba[i + 3] = 0; removedPixels++; if (synthetic) removedChroma++;
        } else retainedPixels++;
      }
      return { rgba, largestComponent: largest, minimumArea, components: components.length, discardedComponents, removedPixels, removedChroma, retainedPixels };
    };
    window.cleanImage = async ({ source, synthetic, pad }) => {
      const image = new Image(); image.src = 'data:image/png;base64,' + source; await image.decode();
      const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
      const context = canvas.getContext('2d', { willReadFrequently: true }); context.drawImage(image, 0, 0);
      const data = context.getImageData(0, 0, canvas.width, canvas.height);
      const { rgba, ...stats } = window.cleanAlpha(data.data, canvas.width, canvas.height, synthetic);
      context.putImageData(data, 0, 0);
      if(pad) {
        const padded=document.createElement('canvas');padded.width=canvas.width+4;padded.height=canvas.height+4;
        padded.getContext('2d').drawImage(canvas,2,2);
        return {png:padded.toDataURL('image/png').split(',')[1],width:padded.width,height:padded.height,stats};
      }
      return { png: canvas.toDataURL('image/png').split(',')[1], width: canvas.width, height: canvas.height, stats };
    };
  });
  if (args.includes('--self-test')) {
    const result = await page.evaluate(() => {
      const rgba = new Uint8ClampedArray(32 * 32 * 4);
      for (let y = 8; y < 24; y++) for (let x = 8; x < 24; x++) rgba.set([80, 90, 100, 255], (y * 32 + x) * 4);
      rgba.set([80, 90, 100, 8], (16 * 32 + 7) * 4); // valid antialias
      rgba.set([255, 0, 0, 180], 0); // isolated stray
      const before = rgba.slice(), report = window.cleanAlpha(rgba, 32, 32);
      return { report: { ...report, rgba: undefined }, bodyUnchanged: [...rgba.slice((16 * 32 + 8) * 4, (16 * 32 + 24) * 4)].every((v, i) => v === before[(16 * 32 + 8) * 4 + i]), fringeAlpha: rgba[(16 * 32 + 7) * 4 + 3], strayAlpha: rgba[3] };
    });
    assert.equal(result.bodyUnchanged, true); assert.equal(result.fringeAlpha, 8); assert.equal(result.strayAlpha, 0);
    console.log('Alpha cleanup self-test passed (body RGB/alpha and antialias preserved; stray removed)');
    if (!args.includes('--all') && at < 0) process.exitCode = 0;
  }
  if (args.includes('--all') || at >= 0) {
    mkdirSync(output, { recursive: true });
    const logPath = join(output, 'cleanup-report.json');
    const previous = existsSync(logPath) ? JSON.parse(readFileSync(logPath, 'utf8')).files ?? [] : [];
    const records = new Map(previous.map(r => [r.source, r]));
    for (const target of targets) {
      const source = readFileSync(target), synthetic = args.includes('--remove-synthetic-chroma') || records.get(slash(target))?.recipe.removeSyntheticChroma === true;
      const pad=args.includes('--pad-reviewed-complete-contours')||records.get(slash(target))?.recipe.transparentPadding===2;
      if(pad) assert.ok(/^(recovered-exec-c4d0614a|crowned_child-locomotion-|medieval_child-locomotion-|hooded_servant-modular-body-0d178ce9|masked_eight_owl-modular-body-c87c6059)/.test(basename(target)),'Padding is restricted to visually reviewed complete anatomy, never the clipped barista/guard/driver sources');
      const result = await page.evaluate(options => window.cleanImage(options), { source: source.toString('base64'), synthetic, pad });
      const png = Buffer.from(result.png, 'base64'), destination = join(output, basename(target));
      writeFileSync(destination, png);
      const record = { source: slash(target), sourceSha256: hash(source), asset: slash(destination), sha256: hash(png), width: result.width, height: result.height,
        recipe: { version: 1, connectivity: 8, coreAlphaThreshold: 16, minimumComponentArea: 'max(12, floor(largest * 0.002))', antialiasReach: 2, removeSyntheticChroma: synthetic, transparentPadding:pad?2:0, paddingReview:pad?'Main enlarged edge-inspection sheets show complete boot/body contours (including floor-rest cloak). Surrounding edge alpha reaches canvas edge. Two transparent pixels added without repainting/resizing anatomy.':undefined, operation: 'alpha removal only; original RGB retained by browser canvas within nonzero-alpha pixels; no painting or pose synthesis' }, ...result.stats };
      records.set(record.source, record); console.log(JSON.stringify(record));
    }
    writeFileSync(logPath, JSON.stringify({ version: 1, approval: 'User explicitly approved standard edge cleanup and packing on 2026-10-08', files: [...records.values()] }, null, 2) + '\n');
  }
} finally { await browser.close(); }
