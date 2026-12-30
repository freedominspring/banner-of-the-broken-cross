// Actual mission menus, save/reload, custom sprites and sloped combat in an
// isolated browser profile. No real user profile or installed save is opened.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const url = process.argv[2] ?? 'http://127.0.0.1:4180/';
const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined, args: ['--use-angle=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
mkdirSync('screenshots/wip', { recursive: true });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }), errors = [];
  page.on('pageerror', error => errors.push(error.message)); page.setDefaultTimeout(30000);
  const ready = () => page.waitForFunction(() => window.__game?.sprites.ready && window.__game.sprites.draws.length > 0, null, { timeout: 120000 });
  async function map(load = false) {
    await page.goto(url); await page.waitForSelector('#title-menu'); await page.keyboard.press('Enter');
    await page.click(`#main-menu [data-id="${load ? 'load-game' : 'new-game'}"]`);
    await page.click(`#${load ? 'load-game' : 'new-game'}-menu [data-id="slot-0"]`);
    await page.click('#mode-menu [data-id="campaign"]'); await page.waitForSelector('#campaign-map');
  }
  await map(); await page.click('#campaign-map [data-id="mission-1"]');
  assert.equal(await page.locator('#campaign-mission-start [data-id="continue"]').evaluate(el => el.classList.contains('disabled')), true);
  assert.equal(await page.locator('#campaign-map').count(), 0);
  await page.waitForTimeout(800); await page.screenshot({ path: 'screenshots/wip/campaign-start-beginning.png', animations: 'disabled' });
  await page.click('#campaign-mission-start [data-id="beginning"]'); await ready();
  assert.equal(await page.evaluate(() => window.__game.sim.storySceneIndex), 0);
  const saved = await page.evaluate(() => {
    const s = window.__game.sim; s.opts.godMode = true; s.setScene(6, false);
    s.storyBeatIndex = s.storyScene.beats.findIndex(b => b.choice); s.chooseStoryOption(1);
    const v = s.storyBeat.visit; Object.assign(s.playerTf, { x: v.x, z: v.z }); s.advanceStory();
    s.party.action('lothen-carry'); s.party.charge = 44; s.saveCheckpoint(); window.__game.stop();
    const p = JSON.parse(localStorage.getItem('barbelo.profile'));
    return { beat: s.storyBeat.id, checkpoint: p.campaign.checkpoints[1], xp: p.xp, silver: p.silver, stash: p.stash };
  });
  await map(true); await page.click('#campaign-map [data-id="mission-1"]');
  assert.equal(await page.locator('#campaign-mission-start [data-id="continue"]').evaluate(el => el.classList.contains('disabled')), false);
  await page.click('#campaign-mission-start [data-id="back"]');
  assert.equal(await page.locator('.menu').count(), 1);
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('barbelo.profile')).campaign.checkpoints[1]), saved.checkpoint);
  await page.click('#campaign-map [data-id="mission-1"]'); await page.waitForTimeout(800); await page.screenshot({ path: 'screenshots/wip/campaign-start-continue.png', animations: 'disabled' });
  await page.click('#campaign-mission-start [data-id="continue"]'); await ready();
  const resumed = await page.evaluate(() => {
    const s = window.__game.sim, p = s.rewards.profile; return { scene: s.storySceneIndex, hero: s.player.hero, beat: s.storyBeat.id, carrying: s.party.carrying, charge: s.party.charge, xp: p.xp, silver: p.silver, stash: p.stash };
  });
  assert.equal(resumed.scene, 6); assert.equal(resumed.hero, 'natalie'); assert.equal(resumed.beat, saved.beat);
  assert.equal(resumed.carrying, true); assert.ok(resumed.charge <= 44 && resumed.charge > 40);
  assert.equal(resumed.xp, saved.xp); assert.equal(resumed.silver, saved.silver); assert.deepEqual(resumed.stash, saved.stash);
  await page.evaluate(() => window.__game.stop()); await map(true); await page.click('#campaign-map [data-id="mission-1"]');
  await page.click('#campaign-mission-start [data-id="beginning"]'); await ready();
  assert.deepEqual(await page.evaluate(() => ({ scene: window.__game.sim.storySceneIndex, hero: window.__game.sim.player.hero, beat: window.__game.sim.storyBeatIndex })), { scene: 0, hero: 'bard', beat: 0 });
  await page.evaluate(() => { const s = window.__game.sim; s.rewards.profile.campaign.completed = [1]; s.saveCheckpoint(); window.__game.stop(); });
  await map(true); assert.equal(await page.locator('#campaign-map [data-id="mission-3"]').evaluate(el => el.classList.contains('disabled')), true);
  await page.click('#campaign-map [data-id="mission-2"]'); await page.click('#campaign-mission-start [data-id="beginning"]'); await ready();
  const fixture = await page.evaluate(() => {
    const s = window.__game.sim; s.opts.godMode = true; s.setScene(10, false); s.storyBeatIndex = s.storyScene.beats.findIndex(b => b.hunt);
    s.hunt.choice = 'scout'; s.hunt.actions.add('quarry-winch'); s.hunt.actions.add('bell-rope'); s.hunt.cleared.add('orchard'); s.hunt.checkpoint = [130, 337]; s.saveCheckpoint();
    const positions = [[30, 610], [45, 600], [-150, 160], [245, 225]], enemies = positions.map(([x, z], i) => s.hunt.spawn(i ? 'hooded_servant' : 'cultist_invoker', x, z, !i));
    Object.assign(s.playerTf, { x: 30, z: 602, y: s.arena.terrainHeight(30, 602), px: 30, pz: 602 });
    window.__game.cam.snap(30, s.playerTf.y, 602, 0); for (const e of enemies) s.world.get(e, 'actor').bound = 100;
    window.__terrainEnemies = enemies; return positions;
  });
  await page.waitForFunction(() => window.__game.renderedCell === 'm2-marches'); await page.waitForTimeout(1500);
  const grounded = await page.evaluate(() => {
    const g = window.__game, s = g.sim; return window.__terrainEnemies.map(e => {
      const t = s.world.get(e, 'tf'), en = s.world.get(e, 'enemy'), draw = g.sprites.draws.find(d => d.entity === e);
      return { e, model: en.model ?? en.def.id, y: t.y, terrain: s.arena.terrainHeight(t.x, t.z), drawY: draw?.y };
    });
  });
  for (const e of grounded) { assert.ok(Math.abs(e.y - e.terrain) < .00001, JSON.stringify(e)); assert.ok(Number.isFinite(e.drawY), JSON.stringify(e)); assert.ok(Math.abs(e.drawY - e.y) < .01, JSON.stringify(e)); }
  assert.ok(grounded.some(e => e.y < 0)); assert.ok(grounded.some(e => e.y > 2));
  await page.screenshot({ path: 'screenshots/wip/witch-hunt-grounded-boss.png' });
  await page.evaluate(() => window.__game.stop()); await map(true); await page.click('#campaign-map [data-id="mission-2"]');
  await page.click('#campaign-mission-start [data-id="continue"]'); await ready();
  const huntState = await page.evaluate(() => { const s = window.__game.sim; return { active: s.hunt.active, choice: s.hunt.choice, cleared: [...s.hunt.cleared], actions: [...s.hunt.actions], x: s.playerTf.x, z: s.playerTf.z }; });
  assert.equal(huntState.active, true); assert.equal(huntState.choice, 'scout'); assert.deepEqual(huntState.cleared, ['orchard']); assert.deepEqual(huntState.actions, ['quarry-winch', 'bell-rope']);
  assert.ok(Math.abs(huntState.x - 130) < .5 && Math.abs(huntState.z - 337) < .5); assert.deepEqual(errors, []);
  console.log(JSON.stringify({ result: 'PASS', missionOneContinue: resumed, witchHuntGrounded: grounded, missionTwoContinue: huntState, fixture, errors }, null, 2));
} finally { await browser.close(); }
