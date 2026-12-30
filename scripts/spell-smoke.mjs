// Actual WebGL2 spell renderer QA. No persistent browser profile or game saves.
// Run after `npm run build`: node scripts/spell-smoke.mjs
// Optional: --harness-only / --production-only / --url=http://127.0.0.1:4177/
import { chromium } from 'playwright';
import { build } from 'vite';
import { createServer } from 'node:http';
import { readFileSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { resolve, dirname, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, 'screenshots/spell-fx-v0.16.0');
const args = process.argv.slice(2);
const productionUrl = args.find(a => a.startsWith('--url='))?.slice(6) ?? 'http://127.0.0.1:4177/';
mkdirSync(output, { recursive: true });
const report = { generated: new Date().toISOString(), productionUrl, harness: null, production: [] };
const failures = [];
let server;
const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined,
  args: ['--use-angle=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

// This function is bundled with the real runtime classes, not a renderer mock.
async function runHarness(Renderer, SpellSprites, SpriteLibrary, HERO_IDS, SPELL_VISUALS, spellFrame, spellUV) {
  const failures = [], check = (ok, message) => { if (!ok) failures.push(message); };
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 128;
  canvas.style.cssText = 'width:128px;height:128px'; document.body.append(canvas);
  const r = new Renderer(canvas); r.resize();
  const gl = r.gl, spells = new SpellSprites(r);
  // Exercise the real per-view actor re-emission branch that previously cleared spells.
  r.characters = new SpriteLibrary(src => r.createTexture(src), tex => gl.deleteTexture(tex));
  const programs = ['worldProg', 'spriteProg', 'partProg', 'decalProg', 'spellProg'];
  const shaderPrograms = programs.map(name => ({ name, linked: gl.getProgramParameter(r[name], gl.LINK_STATUS), log: gl.getProgramInfoLog(r[name]) }));
  check(shaderPrograms.every(p => p.linked), 'A real renderer GLSL program did not link');
  await spells.load();
  const ids = Object.keys(SPELL_VISUALS);
  check(ids.length === 50 && spells.images.size === 10, 'Expected 50 spells / 10 decoded atlases');
  const identity = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  const scene = { sunDir: [0, 1, 0], sunCol: [1, 1, 1], skyCol: [0, 0, 0], groundCol: [0, 0, 0],
    fogCol: [16 / 255, 26 / 255, 44 / 255], fogDensity: 0, fogHeight: 0 };
  const pixels = new Uint8Array(128 * 128 * 4);
  let gpuDraws = 0, castCases = 0, loopCases = 0, impactCases = 0;
  const draw = gl.drawArraysInstanced.bind(gl);
  gl.drawArraysInstanced = (...a) => { if (gl.getParameter(gl.CURRENT_PROGRAM) === r.spellProg) gpuDraws += a[3]; return draw(...a); };
  const metrics = [], samples = new Map(), decoded = [];
  const raw = document.createElement('canvas'); raw.width = 768; raw.height = 640;
  const rawCtx = raw.getContext('2d', { willReadFrequently: true });
  for (const hero of HERO_IDS) {
    const img = spells.images.get(hero); rawCtx.clearRect(0, 0, 768, 640); rawCtx.drawImage(img, 0, 0);
    decoded.push({ hero, complete: img.complete, width: img.naturalWidth, height: img.naturalHeight });
    check(img.complete && img.naturalWidth === 768 && img.naturalHeight === 640, `${hero}: atlas was not really decoded`);
    for (let row = 0; row < 5; row++) for (let frame = 0; frame < 6; frame++) {
      const data = rawCtx.getImageData(frame * 128, row * 128, 128, 128).data;
      let transparent = 0, visible = 0, cornerAlpha = 0, corners = 0;
      for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
        const a = data[(y * 128 + x) * 4 + 3];
        if (a <= 8) transparent++; if (a > 16) visible++;
        if ((x < 6 || x >= 122) && (y < 6 || y >= 122)) { cornerAlpha += a; corners++; }
      }
      const m = { hero, row, frame, transparent: transparent / 16384, visible: visible / 16384, cornerAlpha: cornerAlpha / corners / 255 };
      metrics.push(m);
      check(m.transparent > .1 && m.visible > .001, `${hero} row${row} frame${frame}: empty or opaque atlas tile`);
      check(m.cornerAlpha < .15, `${hero} row${row} frame${frame}: opaque atlas corners (${m.cornerAlpha.toFixed(3)})`);
    }
  }
  const render = (id, age, phase, expected) => {
    r.beginSpells(); const before = gpuDraws;
    check(spells.draw(id, 0, 0, 0, age, 1, phase, 1.8), `${id}: draw rejected`);
    const uv = Array.from(r.spellSprites.data.slice(4, 8));
    const row = SPELL_VISUALS[id].row, inset = .5 / 128;
    const expectedUV = [(expected + inset) / 6, (row + inset) / 5, (expected + 1 - inset) / 6, (row + 1 - inset) / 5];
    check(uv.every((v, i) => Math.abs(v - expectedUV[i]) < 1e-6), `${id} ${phase} sampled wrong frame ${expected}`);
    r.render(identity, [0, 0, 5], [1, 0, 0], [0, 1, 0], [0, 0, -1], scene);
    check(r.spellSprites.count === 1 && gpuDraws - before === 1, `${id} ${phase}: no actual spell GPU draw after actor re-emission`);
    const error = gl.getError(); check(error === gl.NO_ERROR, `${id} ${phase}: WebGL error ${error}`);
    gl.readPixels(0, 0, 128, 128, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    let changed = 0, darkened = 0, hash = 2166136261;
    for (let p = 0; p < pixels.length; p += 4) {
      const difference = Math.max(Math.abs(pixels[p] - 16), Math.abs(pixels[p + 1] - 26), Math.abs(pixels[p + 2] - 44));
      if (difference > 6) changed++;
      if (pixels[p] < 4 && pixels[p + 1] < 14 && pixels[p + 2] < 32) darkened++;
      hash = Math.imul(hash ^ pixels[p], 16777619); hash = Math.imul(hash ^ pixels[p + 1], 16777619);
    }
    check(changed > 8, `${id} ${phase} frame${expected}: blank GPU framebuffer`);
    check(darkened / 16384 < .3, `${id} ${phase} frame${expected}: opaque dark quad`);
    // These sample points are INSIDE the billboard, near its four texture corners.
    for (const [x, y] of [[9, 9], [118, 9], [9, 118], [118, 118]]) {
      const p = (y * 128 + x) * 4;
      check(Math.max(Math.abs(pixels[p] - 16), Math.abs(pixels[p + 1] - 26), Math.abs(pixels[p + 2] - 44)) < 20,
        `${id} ${phase} frame${expected}: dark-background corner is not transparent`);
    }
    return hash >>> 0;
  };
  const frames = [];
  for (const id of ids) {
    const hashes = [];
    for (let frame = 0; frame < 6; frame++) {
      hashes.push(render(id, (frame + .1) / 6, 'cast', frame)); castCases++;
      if (frame === 3) { const tile = document.createElement('canvas'); tile.width = tile.height = 128; tile.getContext('2d').drawImage(canvas, 0, 0); samples.set(id, tile); }
    }
    check(new Set(hashes).size === 6, `${id}: cast frames are not six distinct rendered images`);
    for (const [age, expected] of [[0, 1], [1 / 12, 2], [2 / 12, 3], [3 / 12, 1]]) {
      const hash = render(id, age, 'loop', expected); loopCases++;
      check(hash === hashes[expected], `${id}: projectile loop differs from atlas frame ${expected}`);
    }
    for (const [age, expected] of [[0, 3], [.34, 4], [.67, 5]]) {
      const hash = render(id, age, 'impact', expected); impactCases++;
      check(hash === hashes[expected], `${id}: impact differs from atlas frame ${expected}`);
    }
    frames.push({ id, hashes });
  }
  // Cover actual emit() paths as well as individual draw(): burst, projectile, hazard.
  r.beginSpells();
  const fixture = { world: { query: () => [0], get: (_e, key) => key === 'proj' ? { spell: ids[1], radius: .5 } : { x: 0, y: 0, z: 0 } },
    arena: { terrainHeight: () => 0 }, hazards: [{ spell: ids[2], x: 0, z: 0, r: 2, life: 1 }] };
  spells.emit(fixture, [{ id: ids[0], x: 0, y: 0, z: 0, age: .2, duration: 1, scale: 1, phase: 'cast' }], 0, 0);
  check(r.spellSprites.count === 3, 'emit() did not retain burst / projectile / hazard with optional particles disabled');
  const emitUV = [0, 1, 2].map(i => Array.from(r.spellSprites.data.slice(i * 20 + 4, i * 20 + 8)));
  check(emitUV[1].every((v, i) => Math.abs(v - spellUV(SPELL_VISUALS[ids[1]].row, spellFrame(0, 1, 'loop'))[i]) < 1e-6), 'emit() projectile did not use loop frame');
  const emittedBefore = gpuDraws;
  r.render(identity, [0, 0, 5], [1, 0, 0], [0, 1, 0], [0, 0, -1], scene);
  check(gpuDraws - emittedBefore === 3 && r.spellSprites.count === 3 && gl.getError() === gl.NO_ERROR,
    'emit() burst / projectile / hazard did not reach the actual GPU with optional particles disabled');
  // Queue once, then retain the spell batch across BOTH real Renderer.render calls.
  canvas.style.width = '512px'; canvas.style.height = '256px'; r.resize(); r.beginSpells();
  spells.draw('natalie:ultimate', 0, 0, 0, .5, 1, 'cast', 1.8);
  const split = [];
  for (const x of [0, 256]) {
    const before = gpuDraws;
    r.render(identity, [0, 0, 5], [1, 0, 0], [0, 1, 0], [0, 0, -1], scene, { x, y: 0, w: 256, h: 256 });
    const area = new Uint8Array(256 * 256 * 4); gl.readPixels(x, 0, 256, 256, gl.RGBA, gl.UNSIGNED_BYTE, area);
    let visible = 0; for (let p = 0; p < area.length; p += 4) if (Math.abs(area[p] - 16) + Math.abs(area[p + 1] - 26) + Math.abs(area[p + 2] - 44) > 20) visible++;
    split.push({ x, countAfterRender: r.spellSprites.count, gpuDraws: gpuDraws - before, visiblePixels: visible, error: gl.getError() });
  }
  check(split.every(v => v.countAfterRender > 0 && v.gpuDraws > 0 && v.visiblePixels > 100 && v.error === gl.NO_ERROR), 'Spell batch lost or blank in split-screen view');
  window.__spellSplitPNG = canvas.toDataURL('image/png');
  const montage = document.createElement('canvas'); montage.id = 'spell-montage'; montage.width = 1640; montage.height = 1010;
  const c = montage.getContext('2d'); c.fillStyle = '#101a2c'; c.fillRect(0, 0, montage.width, montage.height);
  c.fillStyle = '#f5d99a'; c.font = 'bold 27px Georgia'; c.fillText('BARBELO HORDE · 50 authored spell FX', 26, 39);
  c.fillStyle = '#c5cfdf'; c.font = '16px sans-serif'; c.fillText('Actual WebGL2 Renderer + SpellSprites · cast frame 4/6 · transparent art over dark navy', 26, 67);
  c.fillText('300 cast frames + 200 projectile-loop samples + 150 impacts verified; all 10 atlases decoded at 768 × 640', 26, 91);
  const slots = ['Primary', 'Alternate', 'Ability 1', 'Ability 2', 'Ultimate'];
  HERO_IDS.forEach((hero, col) => {
    const x = 145 + col * 149; c.textAlign = 'center'; c.fillStyle = '#f5d99a'; c.font = 'bold 17px sans-serif'; c.fillText(hero[0].toUpperCase() + hero.slice(1), x + 68, 124);
    slots.forEach((_, row) => {
      const y = 140 + row * 171, id = `${hero}:${['primary', 'alternate', 'ability1', 'ability2', 'ultimate'][row]}`;
      c.strokeStyle = '#33445f'; c.strokeRect(x - 1, y - 1, 130, 130); c.drawImage(samples.get(id), x, y);
      const name = SPELL_VISUALS[id].name; c.fillStyle = '#c5cfdf'; c.font = '11px sans-serif';
      const words = name.split(' '); let line = '', lines = [];
      for (const word of words) { if (c.measureText(`${line} ${word}`).width > 140 && line) { lines.push(line); line = word; } else line = line ? `${line} ${word}` : word; } lines.push(line);
      lines.slice(0, 2).forEach((text, i) => c.fillText(text, x + 64, y + 145 + i * 13));
    });
  });
  c.textAlign = 'left'; slots.forEach((slot, row) => { c.fillStyle = '#f5d99a'; c.font = 'bold 18px sans-serif'; c.fillText(slot, 19, 210 + row * 171); });
  canvas.remove(); document.body.style.cssText = 'margin:0;background:#101a2c'; document.body.append(montage);
  const textures = [...spells.textures.values()]; check(textures.length === 10 && textures.every(t => gl.isTexture(t)), 'Missing real GPU atlas textures');
  const result = { failures, shaderPrograms, decoded, castCases, loopCases, impactCases, gpuDraws, emitDraws: gpuDraws - emittedBefore - 2, split, textures: textures.length,
    alpha: { tiles: metrics.length, minTransparent: Math.min(...metrics.map(m => m.transparent)), maxCornerAlpha: Math.max(...metrics.map(m => m.cornerAlpha)) }, frames, tileMetrics: metrics };
  spells.dispose(); return result;
}

async function harness() {
  console.log('Testing 50 real spell visuals / 650 GPU animation samples…');
  const imports = [['Renderer', 'src/engine/render/renderer.ts'], ['SpellSprites', 'src/game/render/spell-sprites.ts'],
    ['SpriteLibrary', 'src/engine/render/sprites.ts'], ['HERO_IDS', 'src/game/data/heroes.ts'],
    ['SPELL_VISUALS', 'src/game/data/spell-visuals.ts'], ['spellFrame', 'src/game/data/spell-visuals.ts'], ['spellUV', 'src/game/data/spell-visuals.ts']];
  const source = imports.map(([name, file]) => `import { ${name} } from ${JSON.stringify(resolve(root, file).replaceAll('\\', '/'))};`).join('\n')
    + `\nwindow.__runSpellSmoke = () => (${runHarness.toString()})(${imports.map(([name]) => name).join(',')});`;
  const bundle = await build({ root, configFile: false, publicDir: false, logLevel: 'error', plugins: [{ name: 'spell-smoke-virtual',
    resolveId(id) { if (id.endsWith('virtual:spell-smoke')) return '\0spell-smoke'; }, load(id) { if (id === '\0spell-smoke') return source; } }],
    build: { write: false, minify: false, lib: { entry: 'virtual:spell-smoke', formats: ['iife'], name: 'SpellSmoke' } } });
  const chunks = Array.isArray(bundle) ? bundle.flatMap(b => b.output) : bundle.output;
  const context = await browser.newContext({ viewport: { width: 1640, height: 1010 }, deviceScaleFactor: 1 });
  try {
    const page = await context.newPage(); const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('http://spell-smoke.test/sprites/spells/*.png', route => route.fulfill({ contentType: 'image/png',
      headers: { 'Access-Control-Allow-Origin': '*' }, body: readFileSync(resolve(root, 'assets/sprites/spells', new URL(route.request().url()).pathname.split('/').at(-1))) }));
    await page.route('http://spell-smoke.test/', route => route.fulfill({ contentType: 'text/html', body: '<style>html,body{margin:0}</style>' }));
    await page.goto('http://spell-smoke.test/');
    await page.addScriptTag({ content: chunks.find(c => c.type === 'chunk' && c.isEntry).code });
    report.harness = await page.evaluate(() => window.__runSpellSmoke());
    await page.locator('#spell-montage').screenshot({ path: resolve(output, 'spell-montage.png') });
    writeFileSync(resolve(output, 'spell-split-render.png'), Buffer.from((await page.evaluate(() => window.__spellSplitPNG)).split(',')[1], 'base64'));
    failures.push(...report.harness.failures, ...errors);
    console.log(`GPU harness: ${report.harness.castCases} casts, ${report.harness.loopCases} loops, ${report.harness.impactCases} impacts; ${report.harness.gpuDraws} spell draws; ${report.harness.failures.length} failures`);
  } finally { await context.close(); }
}

async function ensureProductionServer() {
  try { const response = await fetch(productionUrl, { signal: AbortSignal.timeout(3000) }); if (response.ok) return; } catch { /* Start an isolated static preview if none is listening. */ }
  const address = new URL(productionUrl);
  if (address.hostname !== '127.0.0.1') throw new Error('Auto-start is restricted to 127.0.0.1');
  const dist = resolve(root, 'dist'); statSync(resolve(dist, 'index.html'));
  const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };
  server = createServer((req, res) => {
    try {
      const pathname = decodeURIComponent(new URL(req.url, productionUrl).pathname);
      const file = resolve(dist, '.' + (pathname === '/' ? '/index.html' : pathname));
      if (!file.startsWith(dist + sep)) { res.writeHead(403).end(); return; }
      const data = readFileSync(file); res.writeHead(200, { 'Content-Type': mime[extname(file)] ?? 'application/octet-stream' }); res.end(data);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((accept, reject) => { server.once('error', reject); server.listen(Number(address.port || 80), address.hostname, accept); });
  console.log(`Temporary dist preview at ${productionUrl}`);
}

function initPads() {
  const pad = index => ({ id: 'Xbox Wireless Controller (STANDARD GAMEPAD)', index, connected: true, mapping: 'standard', timestamp: 0,
    axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) });
  const pads = [pad(0), pad(1)];
  window.__pad = { on: false, second: false, setSecond(i, value) { pads[1].buttons[i] = { pressed: value > .5, touched: value > 0, value }; } };
  navigator.getGamepads = () => [window.__pad.on ? pads[0] : null, window.__pad.second ? pads[1] : null, null, null];
}

async function production(mode) {
  console.log(`Testing production ${mode} startup and accepted cast…`);
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  let page;
  try {
    await context.addInitScript(initPads);
    page = await context.newPage(); const errors = [], atlases = new Set();
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && /shader|GLSL|INVALID_|WebGL/i.test(m.text())) errors.push(m.text()); });
    page.on('response', response => { if (/\/sprites\/spells\/.+\.png/.test(response.url()) && response.ok()) atlases.add(response.url().split('/').at(-1)); });
    const url = new URL(productionUrl); url.search = mode === 'Horde' ? '?autoplay&god&hero=natalie&seed=73&rs=0.5' : '?nointro&rs=0.5';
    // A concurrent release build may briefly replace dist/index.html. Retry
    // navigation only; never hide an in-game assertion or rendering failure.
    for (let attempt = 0; ; attempt++) {
      try { await page.goto(url.href, { waitUntil: 'domcontentloaded' }); break; }
      catch (error) { if (attempt >= 2) throw error; await new Promise(accept => setTimeout(accept, 1000)); }
    }
    if (mode === 'Campaign') {
      await page.waitForSelector('#title-menu'); await page.keyboard.press('Enter');
      await page.locator('#main-menu [data-id="new-game"]').click();
      await page.locator('#new-game-menu [data-id="slot-0"]').click();
      await page.locator('#mode-menu [data-id="campaign"]').click();
      await page.locator('.campaign-map .bh-row').first().click();
      await page.click('#campaign-mission-start [data-id="beginning"]');
    }
    await page.waitForFunction(() => window.__game?.sprites?.ready && window.__game.sprites.draws.length > 0, null, { timeout: 120000 });
    await page.bringToFront();
    if (await page.locator('#pause-menu').count()) await page.locator('#pause-menu [data-label="Resume"]').click();
    console.log(`${mode} loaded:`, await page.evaluate(() => ({ hero: window.__game.sim.player.hero, paused: window.__game.paused, phase: window.__game.sim.phase, time: window.__game.sim.time })));
    await page.evaluate(() => {
      const g = window.__game, r = g.renderer, gl = r.gl;
      window.__spellProbe = { events: [], frames: [], draws: 0, renderCalls: 0, keys: [] };
      window.addEventListener('keydown', ev => window.__spellProbe.keys.push({ key: ev.key, code: ev.code }));
      const draw = gl.drawArraysInstanced.bind(gl), render = r.render.bind(r), handle = g.fx.handle.bind(g.fx);
      gl.drawArraysInstanced = (...a) => { if (gl.getParameter(gl.CURRENT_PROGRAM) === r.spellProg) window.__spellProbe.draws += a[3]; return draw(...a); };
      r.render = (...a) => {
        window.__spellProbe.renderCalls++;
        const before = window.__spellProbe.draws, count = r.spellSprites.count; const result = render(...a);
        if (count || r.spellSprites.count) {
          window.__spellProbe.frames.push({ before: count, after: r.spellSprites.count, draws: window.__spellProbe.draws - before, viewport: a[6] ?? null, error: gl.getError() });
          if (window.__spellProbe.frames.length > 120) window.__spellProbe.frames.shift();
        }
        return result;
      };
      g.fx.handle = ev => { if (ev.t === 'spellFx') window.__spellProbe.events.push({ id: ev.id, phase: ev.phase ?? 'cast' }); return handle(ev); };
      g.sim.opts.godMode = true; g.sim.player.state = 'free'; g.sim.player.t = 0; g.sim.player.focus = g.sim.player.focusMax; g.sim.player.radiance = g.sim.player.radianceMax;
    });
    // Real keyboard action -> accepted simulation event -> production Fx -> GPU.
    const cast = async () => {
      for (let attempt = 0; attempt < 3; attempt++) {
        if (await page.locator('#pause-menu').count()) await page.locator('#pause-menu [data-label="Resume"]').click();
        await page.keyboard.down('1');
        try {
          await page.waitForFunction(() => window.__spellProbe.events.some(e => e.id.endsWith(':ability1')), null, { timeout: 15000 }); return;
        } catch { /* Retry a fresh edge if a display frame had no simulation tick. */ }
        finally { await page.keyboard.up('1'); }
      }
      throw new Error(`${mode}: no accepted ability after real input; ${JSON.stringify(await page.evaluate(() => ({ paused: window.__game.paused, player: { hero: window.__game.sim.player.hero, state: window.__game.sim.player.state, focus: window.__game.sim.player.focus, radiance: window.__game.sim.player.radiance }, cmd: window.__game.cmd, probe: window.__spellProbe, text: document.body.innerText.slice(-1800) })))}`);
    };
    await cast();
    await page.waitForFunction(() => window.__spellProbe.frames.some(f => f.after > 0 && f.draws > 0), null, { timeout: 15000 });
    await page.screenshot({ path: resolve(output, `${mode.toLowerCase()}-startup-spell.png`) });
    const startup = await page.evaluate(() => ({ hero: window.__game.sim.player.hero, scene: window.__game.sim.storyScene?.id ?? 'Horde',
      actorDraws: window.__game.sprites.draws.length, shaderLinked: window.__game.renderer.gl.getProgramParameter(window.__game.renderer.spellProg, window.__game.renderer.gl.LINK_STATUS), ...window.__spellProbe }));
    // Join through the actual controller profile / hero menus in this fresh context.
    await page.evaluate(() => { window.__pad.on = true; window.__pad.second = true; window.__pad.setSecond(0, 1); });
    await page.waitForSelector('.coop-picker', { timeout: 15000 });
    const tapA = async () => {
      await page.evaluate(() => window.__pad.setSecond(0, 0));
      await page.evaluate(() => new Promise(accept => requestAnimationFrame(() => requestAnimationFrame(accept))));
      await page.evaluate(() => window.__pad.setSecond(0, 1));
    };
    await tapA(); await page.waitForFunction(() => document.querySelector('.coop-picker h2')?.textContent.includes('CHARACTER'));
    await tapA();
    await page.waitForFunction(() => window.__game.coop || document.querySelector('.coop-picker h2')?.textContent.includes('FIRST HORDE RUN'));
    if (await page.locator('.coop-picker h2').filter({ hasText: 'FIRST HORDE RUN' }).isVisible()) {
      await tapA(); await page.getByRole('heading', { name: 'CONFIRM STANDARD HORDE' }).waitFor();
      await page.evaluate(() => { window.__pad.setSecond(0, 0); window.__pad.setSecond(13, 1); });
      await page.getByText('▶ Confirm Standard Horde and join').waitFor();
      await page.evaluate(() => window.__pad.setSecond(13, 0)); await tapA();
    }
    await page.waitForFunction(() => !!window.__game.coop); await page.evaluate(() => window.__pad.setSecond(0, 0));
    await page.evaluate(() => {
      window.__spellProbe.frames = []; window.__spellProbe.events = [];
      const p = window.__game.sim.player; p.state = 'free'; p.t = 0; p.focus = p.focusMax; p.radiance = p.radianceMax;
    });
    await cast();
    await page.waitForFunction(() => window.__spellProbe.frames.some(f => f.viewport?.x > 0 && f.after > 0 && f.draws > 0), null, { timeout: 15000 });
    await page.screenshot({ path: resolve(output, `${mode.toLowerCase()}-split-spell.png`) });
    const split = await page.evaluate(() => ({ p2: window.__game.coop.hero, ...window.__spellProbe }));
    const valid = f => f.before > 0 && f.after > 0 && f.draws >= f.after && f.error === 0;
    if (!startup.shaderLinked || !startup.frames.some(valid) || atlases.size !== 10) failures.push(`${mode}: production startup did not decode all atlases / draw accepted spell`);
    if (!split.frames.some(f => f.viewport?.x === 0 && valid(f)) || !split.frames.some(f => f.viewport?.x > 0 && valid(f))) failures.push(`${mode}: spell buffer not preserved across production split-screen renders`);
    if ([...startup.frames, ...split.frames].some(f => f.error !== 0)) failures.push(`${mode}: WebGL error in production spell render`);
    failures.push(...errors.map(e => `${mode}: ${e}`));
    report.production.push({ mode, atlases: [...atlases].sort(), errors, startup, split });
    console.log(`${mode}: accepted ${startup.events.map(e => e.id).join(', ')}; ${startup.draws} GPU spell draws; both split views retained spells`);
  } catch (error) {
    if (page) {
      await page.screenshot({ path: resolve(output, `${mode.toLowerCase()}-failure.png`) }).catch(() => {});
      const state = await page.evaluate(() => ({ url: location.href, paused: window.__game?.paused, hero: window.__game?.sim?.player.hero, phase: window.__game?.sim?.phase,
        probe: window.__spellProbe, text: document.body.innerText.slice(-2200) })).catch(() => null);
      report.production.push({ mode, failed: true, error: String(error), state });
      console.error(`${mode} state: ${JSON.stringify(state)}`);
    }
    throw error;
  } finally { await context.close(); }
}

try {
  if (!args.includes('--production-only')) await harness();
  if (!args.includes('--harness-only')) { await ensureProductionServer(); for (const mode of ['Horde', 'Campaign']) { try { await production(mode); } catch (error) { failures.push(error.stack ?? String(error)); } } }
} catch (error) { failures.push(error.stack ?? String(error)); }
finally {
  report.failures = failures; writeFileSync(resolve(output, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  await browser.close(); if (server) await new Promise(accept => server.close(accept));
}
if (failures.length) { console.error(`FAIL spell smoke: ${failures.length} findings\n${failures.slice(0, 30).join('\n')}`); process.exitCode = 1; }
else console.log(`PASS ${report.harness ? 'actual GLSL / decoded atlases / 650 animation samples / transparency / split-screen' : ''}${report.production.length ? ' / Horde and Campaign production startup + co-op FX' : ''}. Artifacts: ${output}`);
