import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const url = process.argv[2] ?? 'http://127.0.0.1:5174/';
mkdirSync('screenshots/wip/storm', { recursive: true });
const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined, args: ['--use-angle=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(90000);
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(url, { waitUntil: 'domcontentloaded' }); await page.waitForSelector('#title-menu'); await page.keyboard.press('Enter');
  await page.click('#main-menu [data-id="new-game"]'); await page.click('#new-game-menu [data-id="slot-0"]');
  await page.click('#mode-menu [data-id="campaign"]'); await page.locator('.campaign-map .bh-row').first().click();
  await page.click('#campaign-mission-start [data-id="beginning"]');
  await page.waitForFunction(() => window.__game?.sim?.storyScene || document.querySelector('#sprite-load-error[role="alert"]'),
    null, { timeout: 240000 }).catch(async error => {
    const status = await page.locator('#sprite-load-error').allTextContents();
    throw new Error(`Campaign startup did not finish: ${status.join(' ')}. ${errors.join(' ')}`, { cause: error });
  });
  if (!await page.evaluate(() => !!window.__game?.sim?.storyScene))
    throw new Error(await page.locator('#sprite-load-error').innerText());
  await page.evaluate(() => { const s = window.__game.sim; s.setScene(2, false); s.storyBeatIndex = s.storyScene.beats.findIndex(b => b.vision); s.step(0.01, { ...s.cmd }); });
  const ready = async cell => {
    await page.waitForFunction(cell => window.__game.renderedCell === cell && [...document.querySelector('#hud-root').children].some(e => getComputedStyle(e).zIndex === '8' && getComputedStyle(e).opacity === '0'), cell);
    await page.waitForTimeout(500);
  };
  const checkLeviathans = async (kind, expected) => {
    const state = await page.evaluate(() => {
      const { renderer, sim, sprites } = window.__game;
      const { models, gl } = renderer;
      return { kind: sim.vision.kind, draws: models.draws.length, validDraws: models.draws.every(({ mesh, palette }) =>
        mesh.meta.id === 'leviathan' && mesh.meta.rig === 'serpent' && mesh.count === 33744
        && gl.isVertexArray(mesh.vao) && palette.length === 25 * 16 && palette.every(Number.isFinite)),
        loaded: [...models.assets.keys()], texture: gl.isTexture(models.texture), spriteLeviathan: sprites.draws.some(draw => draw.id === 'leviathan'),
        modelProgram: !!renderer.modelProg, glError: gl.getError() };
    });
    if (state.kind !== kind || state.draws !== expected || state.loaded.join() !== 'leviathan' || !state.texture
      || !state.validDraws || state.spriteLeviathan || (expected && !state.modelProgram) || state.glError)
      throw new Error('Unexpected Storm Leviathan render state: ' + JSON.stringify(state));
  };
  await ready('dream-room');
  await checkLeviathans('teacher', 0);
  await page.evaluate(() => { window.__game.sim.vision.elapsed = 3; });
  await page.waitForTimeout(350); await page.screenshot({ path: 'screenshots/wip/storm/01-window-seep.png' });
  await page.evaluate(() => { window.__game.sim.vision.elapsed = 12; });
  await page.waitForTimeout(350); await page.screenshot({ path: 'screenshots/wip/storm/02-room-flood.png' });
  await page.evaluate(() => { const s = window.__game.sim; s.vision.elapsed = 16; s.step(0.02, { ...s.cmd }); });
  await page.waitForFunction(() => window.__game.sim.vision.black);
  await page.waitForFunction(() => getComputedStyle(document.getElementById('vision-curtain')).opacity === '1');
  await page.screenshot({ path: 'screenshots/wip/storm/03-black-transition.png' });
  await page.evaluate(() => { const s = window.__game.sim; s.step(1.3, { ...s.cmd }); });
  await ready('storm');
  if (await page.evaluate(() => window.__game.scene.library !== false || window.__game.sim.player.hero !== 'christian')) throw new Error('Storm reused the Library or changed the dreamer.');
  await page.evaluate(() => { window.__game.cam.yaw = 0; window.__game.cam.pitch = -0.12; });
  const before = await page.evaluate(() => window.__game.sim.playerTf.z);
  await page.keyboard.down('w');
  await page.waitForFunction(before => window.__game.sim.playerTf.z > before + 1, before);
  await page.keyboard.up('w'); await page.screenshot({ path: 'screenshots/wip/storm/04-swimming.png' });
  await page.keyboard.press('KeyP'); await page.waitForSelector('#pause-menu');
  const pausedAt = await page.evaluate(() => window.__game.sim.vision.elapsed);
  await page.waitForTimeout(700);
  if (await page.evaluate(() => window.__game.sim.vision.elapsed) !== pausedAt) throw new Error('Paused vision continued advancing.');
  await page.keyboard.press('KeyP'); await page.waitForSelector('#pause-menu', { state: 'detached' });
  await page.evaluate(() => { const g = window.__game, s = g.sim; s.vision.stageIndex = 3; s.vision.elapsed = 4; s.vision.age = 24.35; s.playerTf.x = s.playerTf.px = 0; s.playerTf.z = s.playerTf.pz = 42; g.cam.yaw = -0.8; g.cam.pitch = -0.28; g.cam.snap(0, s.playerTf.y, 42, -0.8); });
  await page.waitForTimeout(500); await page.screenshot({ path: 'screenshots/wip/storm/05-sea-monsters.png' });
  await checkLeviathans('teacher', 3);
  const swim = async stopAtWoman => page.evaluate(stopAtWoman => {
    const s = window.__game.sim;
    for (let i = 0; i < 3000 && s.vision.active; i++) {
      if (stopAtWoman && s.vision.phase === 'woman') break;
      const target = s.vision.target, dx = target ? target.x - s.playerTf.x : 0, dz = target ? target.z - s.playerTf.z : 0, d = Math.hypot(dx, dz);
      s.step(0.1, { ...s.cmd, camYaw: 0, moveX: d > 0.2 ? -dx / d : 0, moveY: d > 0.2 ? dz / d : 0, interactPress: false, jump: false });
    }
  }, stopAtWoman);
  await swim(false); await ready('hillside');
  await checkLeviathans('teacher', 0);
  if (await page.evaluate(() => window.__game.sim.storyScene.zone !== 'hillside' || window.__game.sim.storyScene.beats.filter(b => b.speaker === 'Jesus').length !== 8)) throw new Error('Storm did not return to all eight Beatitudes.');
  await page.screenshot({ path: 'screenshots/wip/storm/06-hillside-arrival.png' });
  await page.evaluate(() => { const s = window.__game.sim; s.setScene(5, false); s.storyBeatIndex = s.storyScene.beats.findIndex(b => b.vision === 'natalie'); s.step(0.01, { ...s.cmd }); });
  await swim(true); await ready('storm');
  await page.evaluate(() => { const g = window.__game, s = g.sim; s.vision.elapsed = 7; s.playerTf.x = s.playerTf.px = 4; s.playerTf.z = s.playerTf.pz = 44; g.cam.snap(4, s.playerTf.y, 44, 0); g.cam.pitch = 0.05; });
  await page.waitForTimeout(450); await page.screenshot({ path: 'screenshots/wip/storm/07-natalie-encounter.png' });
  await checkLeviathans('natalie', 3);
  if (await page.evaluate(() => !window.__game.sim.vision.woman || window.__game.sim.vision.kind !== 'natalie')) throw new Error('Separate animated Natalie encounter is missing.');
  await page.evaluate(() => { const s = window.__game.sim; s.vision.stageIndex = 3; s.vision.elapsed = 0; s.playerTf.z = s.playerTf.pz = 46; });
  await page.waitForTimeout(400); await page.screenshot({ path: 'screenshots/wip/storm/08-dreamers-separated.png' });
  await swim(false); await ready('basement');
  await checkLeviathans('natalie', 0);
  if (await page.evaluate(() => window.__game.sim.player.hero !== 'natalie' || window.__game.sim.party.friends.length !== 4 || window.__game.sim.toSpawn !== 0)) throw new Error('Natalie vision damaged the subsequent Lothen story.');
  if (errors.length) throw new Error(errors.join('\n'));
  console.log('PASS sealed flooding room · black transition · actual WASD swimming · pause-safe vision · huge animated serpents · peaceful hillside return · separate swimming Natalie encounter · Lothen continuation · no browser errors');
} finally { await browser.close(); }
