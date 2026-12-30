// Real end-of-match inputs and progression; disposable Playwright save slots.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
const base = process.argv[2] ?? 'http://127.0.0.1:5178/';
const output = 'screenshots/end-level'; mkdirSync(output, { recursive: true });
const browser = await chromium.launch({ headless: true, channel: process.platform === 'win32' ? 'msedge' : undefined,
  args: ['--use-angle=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let checks = 0; const pass = name => { checks++; console.log('PASS ' + name); };
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }); page.setDefaultTimeout(90000);
  const errors = []; page.on('pageerror', e => { errors.push(e.message); console.error(e.message); });
  await page.addInitScript(() => {
    const pads = [0, 1].map(index => ({ id: 'Xbox Wireless Controller', index, connected: true, mapping: 'standard', axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false, touched: false })) }));
    window.__endPads = { pads, active: [false, false] }; navigator.getGamepads = () => pads.map((p, i) => window.__endPads.active[i] ? p : null);
  });
  const frames = () => page.evaluate(() => new Promise(resolve => { let n = 0; const f = () => ++n === 4 ? resolve() : requestAnimationFrame(f); requestAnimationFrame(f); }));
  async function pad(index, button) {
    await page.evaluate(([i, b]) => { window.__endPads.active[i] = true; Object.assign(window.__endPads.pads[i].buttons[b], { value: 1, pressed: true }); }, [index, button]);
    await frames();
    await page.evaluate(([i, b]) => Object.assign(window.__endPads.pads[i].buttons[b], { value: 0, pressed: false }), [index, button]); await frames();
  }
  async function ready(key) {
    await page.waitForFunction(key => !!window[key], key);
    if (key === '__hub') await page.evaluate(() => { const g = window.__hub, render = g.renderer.render.bind(g.renderer); g.renderer.render = (...a) => { if (g.sprites.ready) return render(...a); }; });
    await page.waitForFunction(key => window[key]?.sprites.ready && window[key].sprites.draws.length > 0, key, { timeout: 240000 });
  }
  async function allocate() {
    await page.waitForSelector('#end-level-training');
    for (const key of ['Backspace', 'KeyP', 'Escape']) { await page.keyboard.press(key); assert.equal(await page.locator('#end-level-training').count(), 1); }
    await pad(0, 1); await pad(0, 9); assert.equal(await page.locator('#end-level-training').count(), 1);
    pass('Back/P/Escape and controller B/Start cannot bypass required attributes');
    let points = 0, heroes = 0;
    while (await page.locator('#end-level-training').count()) {
      while (!(await page.locator('[data-id="end-attribute-hp"]').getAttribute('class')).includes('disabled')) { await page.locator('[data-id="end-attribute-hp"]').click(); points++; }
      await page.locator('[data-id="training-continue"]').click(); heroes++;
      if (heroes > 20) throw Error('Training failed to finish');
    }
    assert.equal(await page.locator('.menu').count(), 1); await page.waitForSelector('#results'); return { points, heroes };
  }
  const url = new URL(base); url.search = 'nointro=&rs=.25'; await page.goto(url.href); await page.waitForSelector('#title-menu');
  await page.keyboard.press('Enter'); await page.locator('[data-id="new-game"]').click(); await page.locator('[data-id="slot-0"]').click(); await page.locator('[data-id="campaign"]').click();
  await page.locator('.campaign-map .bh-row').first().click(); await page.click('#campaign-mission-start [data-id="beginning"]'); await ready('__game'); console.log('Loaded real Campaign');
  await page.evaluate(() => {
    const audio = window.__barbelo.audio, play = audio.play.bind(audio); window.__levelSounds = [];
    audio.play = (id, opts) => { if (/^ui\.(levelUp|profileLevelUp)$/.test(id)) window.__levelSounds.push(id); return play(id, opts); };
    const sim = window.__game.sim; sim.reward('qa-bard', 'Bard journey', 1300, false, 'bard'); sim.reward('qa-christian', 'Christian journey', 600, false, 'christian'); sim.reward('qa-natalie', 'Natalie journey', 600, false, 'natalie');
  });
  const economyBefore = await page.evaluate(() => ({ gold: window.__barbelo.profile.silver, horde: Object.values(window.__barbelo.profile.heroes).map(h => h.silver), bank: window.__barbelo.profile.stash.map(i => i.uid) }));
  await page.keyboard.press('KeyP'); await page.waitForSelector('#pause-menu');
  await page.screenshot({ path: `${output}/pause-before-exit.png`, animations: 'disabled' });
  await page.locator('[data-label="Exit Match"]').click(); await page.waitForSelector('#results');
  assert.deepEqual(await page.evaluate(() => ({ gold: window.__barbelo.profile.silver, horde: Object.values(window.__barbelo.profile.heroes).map(h => h.silver), bank: window.__barbelo.profile.stash.map(i => i.uid) })), economyBefore);
  assert.ok(await page.evaluate(() => ['bard', 'christian', 'natalie'].every(h => window.__barbelo.profile.inventory.campaign[h].silver > 0)));
  pass('Story end rewards pay only campaign purses while XP and levels remain shared');
  assert.equal(await page.locator('#results .bh-row').count(), 1);
  assert.ok(await page.locator('#results .bh-row').evaluate(el => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }));
  const report = await page.evaluate(() => window.__game.progression.report()), count = report.characters.reduce((n, c) => n + c.gained, 0);
  assert.equal(count, 4); assert.ok((await page.locator('#results-level-ups').textContent()).includes('Bard')); pass('Campaign summary counts every story hero and has only required training as an exit');
  await page.screenshot({ path: `${output}/campaign-summary.png`, animations: 'disabled' });
  assert.ok(await page.locator('#results-level-ups').evaluate(el => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom < innerHeight; }));
  await page.keyboard.press('PageDown'); assert.ok(await page.locator('#results-level-ups').evaluate(el => el.parentElement.scrollTop > 0)); await page.keyboard.press('PageUp');
  await pad(0, 5); assert.ok(await page.locator('#results-level-ups').evaluate(el => el.parentElement.scrollTop > 0)); await pad(0, 4);
  pass('Level counts and required action are visible; keyboard/controller can scroll the full summary');
  await page.keyboard.press('Enter'); await page.waitForSelector('#end-level-training');
  await page.waitForFunction(total => window.__levelSounds.length === total, count + report.profiles.reduce((n, p) => n + p.gained, 0));
  assert.equal(await page.evaluate(() => window.__levelSounds.filter(id => id === 'ui.levelUp').length), 4); pass('All four level-up sounds play even after switching from summary to training');
  await page.screenshot({ path: `${output}/required-training.png`, animations: 'disabled' });
  const before = await page.evaluate(() => ({ xp: window.__barbelo.profile.xp, marks: Object.values(window.__barbelo.profile.heroes).map(h => h.marks), sounds: window.__levelSounds.length }));
  assert.deepEqual(await allocate(), { points: 4, heroes: 3 });
  assert.deepEqual(await page.evaluate(() => ({ xp: window.__barbelo.profile.xp, marks: Object.values(window.__barbelo.profile.heroes).map(h => h.marks), sounds: window.__levelSounds.length })), before);
  assert.ok((await page.locator('#results-training-status').textContent()).includes('All character attribute points assigned'));
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('barbelo.profile')).heroes.bard.attributes.hp), 2);
  pass('Mandatory allocation saves all three heroes, preserves Marks/XP, and does not replay chimes');
  await page.locator('#results [data-label="Title"]').click(); await page.waitForSelector('#title-menu'); await page.keyboard.press('Enter');
  await page.locator('[data-id="load-game"]').click(); await page.locator('[data-id="slot-0"]').click(); await page.locator('[data-id="horde"]').click(); await ready('__hub');
  await page.evaluate(() => window.__hub.open('doors')); await page.locator('[data-id="go-christian"]').click();
  if (await page.locator('[data-id="horde-rule-enabled"]').isVisible()) {
    await page.locator('[data-id="horde-rule-enabled"]').click();
    await page.locator('[data-id="horde-rule-confirm-enabled"]').click();
  }
  await ready('__game');
  await page.evaluate(() => { const sim = window.__game.sim; sim.opts.godMode = true; sim.phase = 'intermission'; sim.phaseT = .02; sim.stats.roundsSurvived = 5; sim.stats.kills = 100; });
  await page.waitForFunction(() => window.__game.sim.phase === 'combat'); assert.equal(await page.locator('#results, #end-level-training').count(), 0); pass('Horde still starts the next round automatically without end-level UI');
  await pad(1, 0); await page.waitForSelector('.coop-picker'); await pad(1, 0);
  const picker = page.locator('.coop-picker h2');
  await picker.filter({ hasText: 'CHARACTER' }).waitFor(); await pad(1, 0);
  await page.waitForFunction(() => window.__game.coop || document.querySelector('.coop-picker h2')?.textContent.includes('FIRST HORDE RUN'));
  if (await picker.filter({ hasText: 'FIRST HORDE RUN' }).isVisible()) {
    await pad(1, 0); await picker.filter({ hasText: 'CONFIRM STANDARD HORDE' }).waitFor();
    await pad(1, 13); await pad(1, 0);
  }
  await page.waitForFunction(() => !!window.__game.coop);
  // The new inventory owner ledger correctly excludes waves before P2 joined.
  // Seed subsequent survived rounds, not the host's earlier achievements, so
  // this fixture actually earns P2's levels before testing mandatory training.
  await page.evaluate(() => { window.__game.sim.stats.roundsSurvived += 3; });
  await page.evaluate(() => { window.__endPads.active[1] = false; }); await page.waitForFunction(() => !window.__game.coop);
  pass('Player 2 joins through the real picker; disconnected profile remains a reward/training recipient');
  await page.keyboard.press('KeyP'); await page.waitForSelector('#pause-menu');
  await page.screenshot({ path: `${output}/horde-pause.png`, animations: 'disabled' });
  await page.locator('[data-label="Quit to title"]').click(); await page.waitForSelector('#results');
  assert.equal(await page.evaluate(() => window.__game.sim.outcome), 'abandoned'); assert.equal(await page.evaluate(() => window.__game.sim.stats.extracted), false);
  assert.equal(await page.locator('#results [data-label="Assign attributes · Required"]').count(), 1); pass('Quit to title cannot skip Horde allocation and grants no extraction bonus');
  assert.ok(await page.evaluate(() => window.__game.progression.pending().some(c => c.player === 'Player 2')));
  await page.keyboard.press('Backspace'); await page.waitForSelector('#end-level-training');
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await page.locator('#end-level-training .bh-panel').evaluate(el => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; }));
  await page.screenshot({ path: `${output}/training-narrow.png`, animations: 'disabled' }); const hordeAllocation = await allocate();
  assert.equal(hordeAllocation.heroes, 2);
  assert.ok(await page.evaluate(() => { const p2 = JSON.parse(localStorage.getItem('barbelo.save-slots.v1')).profiles[1]; return p2.heroes.christian.attributes.hp > 0 && p2.heroes.christian.attributePoints === 0; }));
  pass('Both Horde players complete mandatory training and Player 2 choices save only to their own profile');
  await page.locator('#results [data-label="Continue"]').click(); await page.waitForSelector('#title-menu'); assert.equal(await page.locator('.menu').count(), 1); pass('Horde training finishes, fits a narrow screen and reaches the intended title without stacked menus');
  assert.deepEqual(errors, []); pass('No browser runtime errors'); console.log(`end-level smoke: ${checks} checks passed.`);
} finally { await browser.close(); }
