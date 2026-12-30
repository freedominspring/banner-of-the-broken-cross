import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'node:fs';
const url = process.argv[2] ?? 'http://127.0.0.1:5175/';
const out = process.argv[3] ?? `screenshots/v${JSON.parse(readFileSync('package.json','utf8')).version}`; mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined, args: ['--use-angle=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.setDefaultTimeout(180000); const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', r => { if (r.status() >= 400 && !r.url().endsWith('favicon.ico')) errors.push(`HTTP ${r.status()}: ${r.url()}`); });
  await page.goto(`${url}?nointro&rs=0.5&autoplay&god&hero=christian&companions=natalie,wayward`);
  await page.waitForFunction(() => window.__game?.models.ready);
  await page.evaluate(() => {
    const g = window.__game, s = g.sim, grid = s.arena.grid;
    let at = null;
    for (let z = -20; z < 20 && !at; z += 2) for (let x = -10; x < 10 && !at; x += 2) {
      let clear = true; for (let dx = -4; dx <= 4; dx++) for (let dz = -6; dz <= 3; dz++) if (grid.solidAt(x + dx, z + dz) > 0) clear = false;
      if (clear) at = { x, z };
    }
    if (!at) throw new Error('No test staging space');
    Object.assign(s.playerTf, { x: at.x, px: at.x, z: at.z, pz: at.z, yaw: 0 });
    s.companions.forEach((c, i) => Object.assign(s.world.get(c.e, 'tf'), { x: at.x + (i ? 1.7 : -1.7), px: at.x + (i ? 1.7 : -1.7), z: at.z, pz: at.z, yaw: Math.PI }));
    g.cam.snap(at.x, 0, at.z, 0); g.cam.pitch = .3;
  });
  await page.waitForTimeout(1200);
  const state = await page.evaluate(() => {
    const g = window.__game, m = g.models;
    return { loaded: m.assets.size, libraries: m.clips.size, drawn: m.draws.length, sprites: g.renderer.spriteBatches?.size ?? 0, glError: g.renderer.gl.getError(), renderMs: g.perf.render, meshes: m.draws.map(d => d.mesh.meta.id) };
  });
  console.log('ROSTER', JSON.stringify(state));
  if (state.loaded !== 104 || state.libraries !== 11 || state.drawn < 3 || state.glError) throw new Error('3D roster failed to render');
  const textured=await page.evaluate(()=>({atlas:!!window.__game.models.texture,valid:[...window.__game.models.assets.values()].every(a=>a.meta.vertexStride===56&&a.meta.artRevision==='grounded-retro-1')}));
  if(!textured.atlas||!textured.valid)throw new Error('Textured roster is incomplete');
  await page.screenshot({ path: `${out}/horde-models.png` });
  await page.evaluate(() => {
    const s = window.__game.sim, t = s.playerTf; s.phase = 'combat'; s.spawned = s.toSpawn = 999;
    ['orc_brute','orc_archer','cultist_invoker','masked_eight','gray_hound','bead_thrower','hook_blade','orc_shieldbearer'].forEach((id,i) => {
      const e = s.spawnEnemy(id, t.x + (i%4-1.5)*1.9, t.z + 4 + Math.floor(i/4)*2);
      const en = s.world.get(e,'enemy'); en.state = 'windup'; en.t = en.def.windup;
    });
    s.world.flush();
  });
  await page.waitForFunction(() => window.__game.models.draws.length >= 8, null, { timeout: 30000 });
  const combat = await page.evaluate(() => ({ models: window.__game.models.draws.length, glError: window.__game.renderer.gl.getError(), renderMs: window.__game.perf.render }));
  if (combat.models < 8 || combat.glError) throw new Error(`Enemy combat models failed: ${JSON.stringify(combat)}`);
  console.log('COMBAT', JSON.stringify(combat));
  await page.screenshot({ path: `${out}/horde-combat3d.png` });
  // Pause simulation then explicitly sample the real rig actions for visual QA.
  await page.evaluate(() => { window.__game.pause(); document.getElementById('pause-menu')?.style.setProperty('display', 'none'); });
  const paused = await page.evaluate(() => Array.from(window.__game.models.draws[0].palette)); await page.waitForTimeout(200);
  if (!await page.evaluate(a => a.every((v,i) => v === window.__game.models.draws[0].palette[i]), paused)) throw new Error('Skeletal animation continued behind pause');
  const poses = await page.evaluate(() => {
    const g = window.__game, m = g.models, s = g.sim, p = s.player, t = s.playerTf;
    const results = [];
    for (let i = 1; i <= 5; i++) {
      m.begin(s.time + i); m.actor(800000 + i, p.hero, `light${i}`, t.yaw, t.x, t.y, t.z, [1, 1, 1, 1], 0, 1, 0, { phase: .4 });
      const d = m.draws[0]; results.push(Array.from(d.palette));
    }
    return results.map(a => a.every(Number.isFinite)) .every(Boolean) && new Set(results.map(a => a.join(','))).size >= 4;
  });
  if (!poses) throw new Error('Five combo actions do not have distinct valid skeleton poses');
  await page.evaluate(() => { const g = window.__game; g.stop(); });
  if (errors.length) throw new Error(errors.join('\n'));
  console.log('PASS native skeletal roster, distinct combo actions, clean WebGL and teardown');
} finally { await browser.close(); }
