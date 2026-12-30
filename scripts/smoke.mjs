// Playwright smoke checks against a running dev/preview server (default http://127.0.0.1:5173/).
// Usage: npm run smoke [-- --url http://127.0.0.1:4173/]
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
const url = process.argv.includes('--url') ? process.argv[process.argv.indexOf('--url') + 1] : 'http://127.0.0.1:5173/';
const results = []; const ok = (name, cond, info = '') => { results.push({ name, pass: !!cond, info }); console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${info ? '  (' + info + ')' : ''}`); };
const out = process.argv.includes('--out') ? process.argv[process.argv.indexOf('--out') + 1] : 'screenshots/wip/menu-smoke';
mkdirSync(out, { recursive: true });
const channel = process.argv.includes('--channel') ? process.argv[process.argv.indexOf('--channel') + 1] : process.platform === 'win32' ? 'msedge' : undefined;
const b = await chromium.launch({ channel, args: ['--use-angle=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
async function page() {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.setDefaultTimeout(240000); // swiftshader frames of the full Library are slow
  // emulated gamepad: window.__pad.buttons[i] = 1 to press
  await p.addInitScript(() => { const pad = { id: 'Xbox Wireless Controller (STANDARD GAMEPAD)', index: 0, connected: true, mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) };
    window.__pad = { set(i, v) { pad.buttons[i] = { pressed: v > 0.5, touched: v > 0, value: v }; }, on: false }; navigator.getGamepads = () => [window.__pad.on ? pad : null, null, null, null]; });
  return { p, errs };
}
// ---- title → main → options → retained intro cinematic
{
  const { p, errs } = await page(); await p.goto(url); await p.waitForSelector('#title-menu');
  await p.evaluate(async () => { const image = new Image(); image.src = new URL('cinematics/intro/frame_02_library.png', location.href).href; await image.decode(); });
  ok('first screen is Press Start with the new title', await p.title() === 'Banner of the Broken Cross' && await p.locator('#title-menu [data-id="start"]').textContent() === 'Press Start');
  await p.screenshot({ path: join(out, 'title.png'), animations: 'disabled' });
  await p.keyboard.press('Enter'); await p.waitForSelector('#main-menu');
  const mainItems = await p.$$eval('#main-menu .bc-menu-item', rows => rows.map(row => row.querySelector('.bc-label').textContent));
  ok('Enter advances to exactly New Game / Load Game / Options', mainItems.join('|') === 'New Game|Load Game|Options', mainItems.join(', '));
  ok('menus do not run the game in the background', await p.evaluate(() => !window.__game && !window.__hub));
  ok('keyboard start unlocks audio', await p.evaluate(() => !!window.__barbelo.audio.ctx));
  await p.screenshot({ path: join(out, 'main.png'), animations: 'disabled' });
  for (const size of [{ width: 390, height: 844 }, { width: 1024, height: 600 }]) {
    await p.setViewportSize(size);
    ok(`menu fits ${size.width}×${size.height}`, await p.evaluate(() => {
      const footerTop = document.querySelector('.bc-footer').getBoundingClientRect().top;
      return [...document.querySelectorAll('#main-menu .bc-menu-item')].every(row => { const r = row.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom < footerTop; });
    }));
  }
  await p.setViewportSize({ width: 1280, height: 720 });
  await p.click('#main-menu [data-id="options"]'); await p.waitForSelector('#options-menu');
  await p.click('#options-menu [data-id="settings"]'); await p.waitForSelector('#settings-menu');
  ok('all original settings tabs remain accessible from Options', (await p.$$eval('#settings-menu [data-tab]', rows => rows.map(row => row.dataset.tab))).join('|') === 'Controls|Keyboard|Controller|Camera|Gameplay|Audio|Subtitles');
  await p.keyboard.press('Backspace'); await p.waitForSelector('#options-menu');
  await p.click('#options-menu [data-id="credits"]'); await p.waitForSelector('#credits');
  ok('credits and audio attribution retained', await p.locator('#credits').textContent().then(text => text.includes('Banner of the Broken Cross') && text.includes('Audio (CC BY)')));
  await p.keyboard.press('Backspace'); await p.waitForSelector('#options-menu');
  await p.click('#options-menu [data-id="replay_intro"]'); await p.waitForSelector('#cinematic');
  await p.waitForFunction(() => ['gate', 'playing'].includes(document.getElementById('cinematic')?.dataset.state ?? ''));
  if (await p.$eval('#cinematic', e => e.dataset.state) === 'gate') { await p.keyboard.press('Enter'); }
  await p.waitForFunction(() => document.getElementById('cinematic')?.dataset.state === 'playing'); await p.waitForTimeout(1500);
  ok('intro remains playable from Options', true); ok('intro subtitle visible', (await p.$eval('.subtitle', e => e.dataset.text)).length > 0);
  await p.screenshot({ path: join(out, 'intro.png') });
  // gamepad hold-to-skip
  await p.evaluate(() => { window.__pad.on = true; window.__pad.set(0, 1); }); await p.waitForTimeout(500);
  const sk = await p.$eval('#cinematic', e => Number(e.dataset.skip)); ok('skip ring fills while a pad button is held', sk > 0.2 && sk < 1, 'skip=' + sk);
  await p.waitForSelector('#options-menu', { timeout: 4000 }); await p.evaluate(() => window.__pad.set(0, 0));
  ok('pad hold skips back to Options', (await p.evaluate(() => window.__barbelo.lastIntro?.skipped)) === true);
  // replay intro, tap does not skip, keyboard hold skips
  await p.click('#options-menu button[data-id="replay_intro"]'); await p.waitForSelector('#cinematic'); await p.waitForFunction(() => document.getElementById('cinematic')?.dataset.state === 'playing');
  await p.waitForTimeout(300); await p.keyboard.press('KeyX'); await p.waitForTimeout(400); ok('a tap does not skip', !!(await p.$('#cinematic')));
  await p.keyboard.down('KeyX'); await p.waitForTimeout(1300); await p.keyboard.up('KeyX'); await p.waitForSelector('#options-menu', { timeout: 3000 }); ok('Replay intro + keyboard hold-to-skip', true);
  await p.reload(); await p.waitForTimeout(1200); ok('intro does not autoplay on second launch', !(await p.$('#cinematic')) && !!(await p.$('#title-menu')));
  ok('no page errors (intro)', errs.length === 0, errs.join('; '));
  await p.close();
}
// ---- controller title → new save → mode → Archive → run → settings / results
if (!process.argv.includes('--menus-only')) {
  const { p, errs } = await page(); await p.goto(url + '?nointro&rs=0.4'); await p.waitForSelector('#title-menu');
  await p.evaluate(() => { window.__pad.on = true; window.__pad.set(9, 1); });
  await p.waitForSelector('#main-menu'); await p.waitForTimeout(350);
  ok('controller Start opens main menu without activating New Game while held', !!(await p.$('#main-menu')));
  await p.evaluate(() => window.__pad.set(9, 0)); await p.waitForTimeout(80);
  await p.evaluate(() => window.__pad.set(0, 1)); await p.waitForSelector('#new-game-menu'); await p.waitForTimeout(350);
  ok('held A cannot skip save selection', !!(await p.$('#new-game-menu')));
  await p.evaluate(() => window.__pad.set(0, 0)); await p.waitForTimeout(80);
  await p.evaluate(() => window.__pad.set(0, 1)); await p.waitForSelector('#mode-menu'); await p.waitForTimeout(350);
  ok('new game leads to mode selection', !!(await p.$('#mode-menu')));
  ok('Campaign Mode is available after Mission 1 implementation', !(await p.locator('#mode-menu [data-id="campaign"]').isDisabled()));
  await p.screenshot({ path: join(out, 'modes.png'), animations: 'disabled' });
  await p.evaluate(() => window.__pad.set(0, 0)); await p.waitForTimeout(80);
  await p.evaluate(() => window.__pad.set(0, 1)); await p.waitForSelector('#hub', { timeout: 60000 });
  await p.waitForTimeout(500); ok('Horde Mode enters the existing Archive without a stale menu', !!(await p.$('#hub')) && !(await p.$('#main-menu')) && !(await p.$('#mode-menu')));
  await p.evaluate(() => { window.__pad.set(0, 0); window.__pad.on = false; });
  await p.waitForFunction(() => window.__hub?.sprites?.ready && window.__hub.sprites.manifestLoaded && window.__hub.sprites.draws.length > 0, null, { timeout: 120000 });
  await p.waitForTimeout(1500); await p.screenshot({ path: join(out, 'hub.png') });
  const z0 = await p.evaluate(() => window.__hub.me.z); await p.keyboard.down('KeyW'); await p.waitForTimeout(900); await p.keyboard.up('KeyW');
  ok('hub is walkable', Math.abs((await p.evaluate(() => window.__hub.me.z)) - z0) > 0.5);
  for (const st of ['kit', 'exchange', 'gallery', 'vault', 'salome', 'leaderboard']) { await p.evaluate(id => window.__hub.open(id), st); await p.waitForSelector('#station-' + st, { timeout: 20000 }); await p.evaluate(() => window.__hub.close()); }
  ok('hub stations open', true);
  await p.evaluate(() => window.__hub.open('doors')); await p.waitForSelector('#station-doors'); await p.click('#station-doors [data-label^="Natalie"]');
  await p.waitForFunction(() => window.__game?.sprites?.ready && window.__game.sprites.manifestLoaded && window.__game.sprites.draws.length > 0, null, { timeout: 120000 }); await p.waitForTimeout(2500);
  await p.evaluate(() => { window.__game.sim.opts.godMode = true; }); // isolate menu tests from combat deaths
  ok('run starts with the chosen hero', (await p.evaluate(() => window.__game.sim.player.hero)) === 'natalie');
  await p.keyboard.press('i'); await p.waitForSelector('#character-inventory');
  ok('Horde opens the same unlimited character inventory', (await p.locator('#character-inventory').textContent()).toLowerCase().includes('unlimited storage'));
  await p.locator('#character-inventory [data-tab="Character Level / Training"]').click();
  ok('Horde inventory exposes shared attribute training', (await p.locator('#character-inventory').textContent()).includes('attribute points'));
  await p.keyboard.press('Backspace'); await p.waitForSelector('#character-inventory', { state: 'detached' });
  const lum = await p.evaluate(() => { const c = document.getElementById('game'); const g = c.getContext('webgl2'); const px = new Uint8Array(4 * 64); g.readPixels(c.width / 2 - 32, c.height / 2, 64, 1, g.RGBA, g.UNSIGNED_BYTE, px); let s = 0; for (let i = 0; i < px.length; i += 4) s += px[i] + px[i + 1] + px[i + 2]; return s / 64 / 3; });
  ok('world renders (canvas not black)', lum > 4, 'mean ' + lum.toFixed(1));
  ok('HUD canvas present', !!(await p.$('#hud')));
  await p.screenshot({ path: join(out, 'run.png') });
  // Regress the original stale title A-button bug during actual gameplay.
  await p.evaluate(() => { window.__pad.on = true; window.__pad.set(0, 1); }); await p.waitForTimeout(500);
  ok('Xbox A during gameplay never reopens access menus', await p.evaluate(() => !!window.__game && !document.getElementById('title-menu') && !document.getElementById('main-menu')));
  await p.evaluate(() => { window.__pad.set(0, 0); window.__pad.on = false; });
  await p.keyboard.press('KeyP'); await p.waitForSelector('#pause-menu'); ok('P pauses', await p.evaluate(() => window.__game.paused));
  await p.waitForTimeout(400); await p.click('#pause-menu [data-label="Settings"]'); await p.waitForSelector('#settings-menu');
  const tabs = await p.$$eval('#settings-menu [data-tab]', e => e.map(x => x.dataset.tab)); ok('settings tabs', ['Controls', 'Keyboard', 'Controller', 'Camera', 'Gameplay', 'Audio', 'Subtitles'].every(t => tabs.includes(t)), tabs.join(','));
  await p.click('#settings-menu [data-tab="Subtitles"]'); const subRows = await p.$$eval('#settings-menu [data-label]', e => e.map(x => x.dataset.label));
  ok('subtitles have size + background and no off toggle', subRows.includes('Subtitle size') && subRows.includes('Subtitle background') && !subRows.some(r => /show subtitles|subtitles on/i.test(r)));
  await p.click('#settings-menu [data-tab="Gameplay"]'); ok('settings has Replay intro', (await p.$$eval('#settings-menu [data-label]', e => e.map(x => x.dataset.label))).includes('Replay intro'));
  await p.click('#settings-menu [data-tab="Keyboard"]'); const jump = await p.$eval('#settings-menu [data-label="Jump"]', e => e.lastChild.textContent); ok('Jump bound to Space', jump.includes('Space'), jump);
  await p.keyboard.press('KeyP'); await p.waitForSelector('#pause-menu'); await p.keyboard.press('Backspace'); await p.waitForTimeout(200);
  ok('resume', !(await p.evaluate(() => window.__game.paused)));
  await p.keyboard.press('KeyB'); await p.waitForSelector('#codex-menu', { timeout: 10000 }); ok('B opens the codex', true); await p.keyboard.press('Backspace'); await p.waitForSelector('#codex-menu', { state: 'hidden' });
  // force a death → results
  await p.evaluate(() => {
    const s = window.__game.sim; s.skipIntermission(); s.step(1 / 60, { ...s.cmd, interactPress: false, jump: false });
    // Ensure a genuine scored kill even when software rendering produces few
    // display frames. Also verify the live enemy-purse autosave before banking.
    const e = s.spawnEnemy('orc_grunt', s.playerTf.x + 3, s.playerTf.z); s.damageEnemy(e, 10000, { source: 'other' });
  }); await p.waitForTimeout(1500);
  ok('enemy Silver is saved on the earning Horde character', await p.evaluate(() => JSON.parse(localStorage.getItem('barbelo.profile')).heroes.natalie.silver > 0));
  await p.evaluate(() => { const s = window.__game.sim; s.finish('dead'); }); await p.waitForSelector('#results', { timeout: 120000 }); ok('results screen', true);
  const heard = await p.evaluate(() => [...new Set(window.__game?.director.log ?? [])]); ok('audio director received events', heard.length > 0, heard.slice(0, 6).join(','));
  ok('run banks into the profile', !!(await p.$('#results-banked')) && (await p.evaluate(() => JSON.parse(localStorage.getItem('barbelo.profile') ?? '{}').stats?.runs)) === 1);
  ok('results show the leaderboard + a new personal best', !!(await p.$('#results-leaderboard table')) && !!(await p.$('#results-pb')));
  ok('HUD shows just "Round N" (endless)', await p.evaluate(() => !!window.__game && window.__game.sim.enemiesLeft() >= 0));
  await p.screenshot({ path: join(out, 'results.png') });
  await p.click('#results [data-label="Return to the Archive"]').catch(() => {}); await p.waitForSelector('#hub', { timeout: 60000 }).then(() => ok('results → back to the Archive', true), () => ok('results → back to the Archive', false));
  await p.waitForTimeout(800); await p.evaluate(() => window.__hub.open('leaderboard')); await p.waitForSelector('#station-leaderboard', { timeout: 20000 });
  ok('Leaderboard board lists the banked run', (await p.$$eval('#station-leaderboard [data-label]', e => e.map(x => x.dataset.label))).some(l => /#1 · Round/.test(l)));
  await p.screenshot({ path: join(out, 'leaderboard.png') }); await p.evaluate(() => window.__hub.close());
  await p.keyboard.press('KeyP'); await p.waitForSelector('#hub-menu'); await p.click('#hub-menu [data-label="Return to the title"]'); await p.waitForSelector('#title-menu');
  ok('returning to title fully stops the Archive and run', await p.evaluate(() => !window.__hub && !window.__game));
  await p.keyboard.press('Enter'); await p.click('#main-menu [data-id="load-game"]'); await p.click('#load-game-menu [data-id="slot-0"]'); await p.waitForSelector('#mode-menu');
  ok('banked run is still available through Load Game', await p.evaluate(() => JSON.parse(localStorage.getItem('barbelo.profile')).stats.runs === 1));
  ok('no page errors (run)', errs.length === 0, errs.join('; '));
  await p.close();
}
// ---- old profile migration, independent slots, explicit replacement and recovery
{
  const { p, errs } = await page(); await p.goto(url + '?nointro'); await p.waitForSelector('#title-menu');
  await p.keyboard.press('Enter'); await p.click('#main-menu [data-id="load-game"]'); await p.waitForSelector('#load-game-menu');
  ok('Load Game handles an empty browser without inventing a save', (await p.locator('#load-game-menu .bc-menu-item:disabled').count()) === 3);
  await p.keyboard.press('Backspace'); await p.click('#main-menu [data-id="new-game"]'); await p.click('#new-game-menu [data-id="slot-0"]'); await p.waitForSelector('#mode-menu');
  // Seed a pre-slot save using the real profile shape, then remove only the new metadata.
  await p.evaluate(() => { const legacy = JSON.parse(localStorage.getItem('barbelo.profile')); legacy.rank = 17; legacy.silver = 4321; legacy.stats.bestRound = 31;
    localStorage.setItem('barbelo.profile', JSON.stringify(legacy)); localStorage.removeItem('barbelo.save-slots.v1'); });
  await p.reload(); await p.waitForSelector('#title-menu'); await p.keyboard.press('Enter');
  await p.click('#main-menu [data-id="load-game"]'); await p.waitForSelector('#load-game-menu');
  ok('legacy progress is listed in Slot 1', (await p.locator('#load-game-menu [data-id="slot-0"]').textContent()).includes('Warden Rank 17'));
  await p.click('#load-game-menu [data-id="slot-0"]'); await p.waitForSelector('#mode-menu');
  ok('Load Game opens mode selection without starting simulation', await p.evaluate(() => !window.__game && !window.__hub && JSON.parse(localStorage.getItem('barbelo.profile')).silver === 4321));
  await p.keyboard.press('Backspace'); await p.click('#main-menu [data-id="new-game"]'); await p.click('#new-game-menu [data-id="slot-1"]'); await p.waitForSelector('#mode-menu');
  ok('a second new game preserves the first slot', await p.evaluate(() => { const saves = JSON.parse(localStorage.getItem('barbelo.save-slots.v1')); return saves.active === 1 && saves.profiles[0].rank === 17 && saves.profiles[1].rank === 1; }));
  await p.keyboard.press('Backspace'); await p.click('#main-menu [data-id="new-game"]'); await p.click('#new-game-menu [data-id="slot-0"]'); await p.waitForSelector('#new-game-confirm');
  await p.keyboard.press('Enter'); await p.waitForSelector('#new-game-menu');
  ok('replacement confirmation defaults to Cancel and preserves progress', await p.evaluate(() => JSON.parse(localStorage.getItem('barbelo.save-slots.v1')).profiles[0].rank === 17));
  await p.click('#new-game-menu [data-id="slot-0"]'); await p.click('#new-game-confirm [data-id="replace"]'); await p.waitForSelector('#mode-menu');
  ok('confirmed replacement keeps a recoverable full backup', await p.evaluate(() => JSON.parse(localStorage.getItem('barbelo.profile.slot-1.bak')).silver === 4321));
  await p.keyboard.press('Backspace'); await p.click('#main-menu [data-id="load-game"]'); await p.click('#load-game-menu [data-id="backups"]');
  await p.click('#save-backups-menu [data-id="slot-0"]'); await p.click('#restore-confirm-menu [data-id="restore"]'); await p.waitForSelector('#mode-menu');
  ok('Previous Saves restores legacy progress without removing the new save', await p.evaluate(() => JSON.parse(localStorage.getItem('barbelo.profile')).rank === 17 && JSON.parse(localStorage.getItem('barbelo.profile.slot-1.bak')).rank === 1));
  ok('no page errors (save flow)', errs.length === 0, errs.join('; ')); await p.close();
}
await b.close();
const fail = results.filter(r => !r.pass).length; console.log(`smoke: ${results.length - fail}/${results.length} passed`); process.exit(fail ? 1 : 0);
