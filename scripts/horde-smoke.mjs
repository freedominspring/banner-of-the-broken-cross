import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const url = process.argv[2] ?? 'http://127.0.0.1:5174/';
const out = process.argv[3] ?? 'screenshots/wip/horde-automatic-rounds'; mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', args: ['--use-angle=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } }); page.setDefaultTimeout(240000);
const errors = []; page.on('pageerror', e => { errors.push(e.message); console.error('BROWSER ERROR', e.message); });
const check = (name, pass) => { console.log(`${pass ? 'PASS' : 'FAIL'} ${name}`); if (!pass) throw new Error(name); };
const walk = async (key, reached) => { await page.keyboard.down(key); try { await page.waitForFunction(reached); } finally { await page.keyboard.up(key); } };
try {
  // Keep real fixed-step timing, but reduce software-GL pixel cost so a full
  // unshortened intermission is practical even on a busy build machine.
  await page.goto(url + '?hub&nointro&rs=.25'); await page.waitForFunction(() => !!window.__hub, null, { timeout: 60000 });
  await page.evaluate(() => window.__hub.open('doors')); await page.waitForSelector('#station-doors');
  await page.locator('#station-doors [data-label^="Christian"]').first().click();
  await page.waitForFunction(() => !!window.__game?.sim?.floors && (window.__game.sprites ?? window.__game.models)?.ready, null, { timeout: 60000 });
  await page.evaluate(() => { window.__game.sim.opts.godMode = true; });
  check('real Horde launcher instantiates tower, not Campaign/practice', await page.evaluate(() => window.__game.sim.floor === 0 && window.__game.sim.zones.length === 12 && !window.__game.sim.arena.campaignCell));
  check('Horde has no objective guidance, route, split-screen objective views or wave bell', await page.evaluate(() => { const g = window.__game; return !g.hud.objectiveGuidance && !g.hud.objectiveViews && g.hud.cv.dataset.objective === '' && g.hud.cv.dataset.routePoints === '0' && !g.sim.interactables.some(i => i.ref === 'wave'); }));
  // No held Interact, button click, skipIntermission or startRound shortcut.
  await page.waitForFunction(() => window.__game.sim.round === 1 && window.__game.sim.phase === 'combat');
  check('first round starts automatically without input', await page.evaluate(() => window.__game.sim.round === 1));
  await page.evaluate(() => { const s = window.__game.sim; for (const e of s.aliveEnemies()) s.damageEnemy(e, 100000, { source: 'other' }); s.spawned = s.toSpawn; s.hitstop = 0; });
  await page.waitForFunction(() => window.__game.sim.phase === 'intermission');
  check('surviving a round restores the original 22-second automatic break', await page.evaluate(() => window.__game.sim.phaseT > 20 && window.__game.sim.phaseT <= 22 && window.__game.hud.cv.dataset.roundStatus.includes('automatic')));
  check('no between-round match summary', await page.locator('#results').count() === 0);
  await page.screenshot({ path: `${out}/automatic-countdown.png` });
  await page.waitForFunction(() => window.__game.sim.round === 2 && window.__game.sim.phase === 'combat');
  check('second round begins automatically without visiting a bell or completing a task', await page.evaluate(() => !window.__game.hud.objectiveGuidance && !window.__game.sim.floorState.claimed.size));
  // Isolate the existing stair/treasure tour from the pacing assertions above.
  await page.evaluate(() => { const s = window.__game.sim; for (const e of s.aliveEnemies()) s.damageEnemy(e, 100000, { source: 'other' }); s.endRound(); s.phaseT = 3600; s.hitstop = 0; });
  await page.waitForTimeout(1200); await page.screenshot({ path: `${out}/threshold.png` });
  await page.keyboard.press('KeyP'); await page.waitForSelector('#pause-menu');
  await page.locator('#pause-menu [data-label^="Horde Field Guide"]').click(); await page.waitForSelector('#horde-guide');
  check('field guide explains progression, currencies and double-edged danger', await page.locator('#horde-guide').textContent().then(t => t.includes('Double-edged danger') && t.includes('Pilgrim Marks') && t.includes('Silver')));
  check('field guide describes automatic rounds without pinned objectives', await page.locator('#horde-guide').textContent().then(t => t.includes('Automatic rounds') && !t.includes('Guide me:') && !t.includes('90 seconds')));
  await page.locator('#horde-guide [data-label="Return to game"]').click();
  await page.evaluate(() => { const s = window.__game.sim; s.valor = 99999; Object.assign(s.playerTf, { x: 8, px: 8, z: -22, pz: -22 }); window.__game.cam.snap(8, 0, -22, 0); });
  await page.evaluate(() => {
    const s = window.__game.sim, step = s.step.bind(s);
    window.__stairTrace = { maxXZ: 0, maxY: 0, samples: 0, entry: { x: s.playerTf.x, z: s.playerTf.z } };
    s.step = (...args) => { const before = { ...s.playerTf }; step(...args); const trace = window.__stairTrace; trace.maxXZ = Math.max(trace.maxXZ, Math.hypot(s.playerTf.x - before.x, s.playerTf.z - before.z)); trace.maxY = Math.max(trace.maxY, Math.abs(s.playerTf.y - before.y)); trace.samples++; };
  });
  await page.waitForFunction(() => window.__game.sim.promptId === 'stairs-up');
  check('stair prompt discloses both damage and reward before purchase', await page.evaluate(() => window.__game.sim.promptText.includes('BOTH damage x1.5') && window.__game.sim.promptCost === 1250));
  await page.keyboard.down('KeyE'); await page.waitForFunction(() => !!window.__game.sim.stair); await page.keyboard.up('KeyE');
  check('gate purchase keeps the player at the real library entrance', await page.evaluate(() => { const t = window.__game.sim.playerTf, e = window.__stairTrace.entry; return Math.hypot(t.x - e.x, t.z - e.z) < .01 && t.y === 0 && window.__game.sim.zones.length === 12; }));
  await walk('KeyS', () => window.__game.sim.playerTf.y > 4);
  check('actual keyboard movement climbs visible attached steps vertically', await page.evaluate(() => window.__game.sim.playerTf.y > 2 && !!window.__game.sim.arena.hordeStair && window.__game.sim.playerTf.z < -40));
  const remaining = await page.evaluate(() => window.__game.sim.phaseT);
  await walk('KeyW', () => window.__game.sim.playerTf.y < 3);
  check('reversing halfway down the first flight keeps the floor and countdown', await page.evaluate(left => window.__game.sim.floor === 0 && window.__game.sim.phaseT === left, remaining));
  await walk('KeyS', () => window.__game.sim.playerTf.z <= -54);
  await page.screenshot({ path: `${out}/ascending-stairs.png` });
  // Camera yaw zero: D moves toward world -X, A toward +X.
  await walk('KeyD', () => window.__game.sim.playerTf.x <= -7.8);
  await walk('KeyW', () => window.__game.sim.floor === 1 && !window.__game.sim.stair);
  await page.waitForFunction(() => window.__game.renderedCell === 'library:1');
  check('walking into the upper library preserves global elevation and changes danger', await page.evaluate(() => window.__game.sim.incomingDamageMultiplier() === 1.5 && window.__game.sim.outgoingDamageMultiplier() === 1.5 && window.__game.sim.playerTf.y === 12 && window.__game.sim.playerTf.z >= -24));
  check('entry, both flights, reversal and arrival contain no coordinate jump', await page.evaluate(() => window.__stairTrace.maxXZ < .16 && window.__stairTrace.maxY < .24 && window.__stairTrace.samples > 100));
  await page.waitForTimeout(600); await page.screenshot({ path: `${out}/upper-gallery.png` });
  await page.keyboard.press('KeyM'); await page.waitForSelector('#horde-floor-map');
  check('map displays all nine floors, unlock milestones and exact danger', await page.locator('#horde-floor-map p').count() === 10);
  check('Horde map has landmarks but no Campaign objective card or gold-route legend', await page.locator('#map-objective').count() === 0 && await page.locator('#map-overlay').textContent().then(t => !t.includes('Gold diamond') && !t.includes('Pin a route')));
  check('all floor advantages and named equipment are disclosed', await page.locator('#horde-floor-map').textContent().then(t => t.includes('Crown Brass Guards') && t.includes('Drowned Warden Cloak') && t.includes('+8% earned Valor when equipped')));
  await page.screenshot({ path: `${out}/floor-map.png` }); await page.keyboard.press('KeyM');
  await page.keyboard.press('KeyI'); await page.waitForSelector('#character-inventory');
  await page.locator('#character-inventory [data-tab="Character Level / Training"]').click();
  check('training explains XP, Mastery cap and attribute points', await page.locator('#character-inventory').textContent().then(t => t.includes('Mastery cap') && t.includes('attribute points')));
  await page.locator('#character-inventory [data-tab="Skills"]').click();
  check('same gated hero skill tree is accessible in play', await page.locator('#character-inventory').textContent().then(t => t.includes('Pilgrim Marks') && t.includes('Tier 1')));
  await page.keyboard.press('Backspace');
  await page.evaluate(() => { const s = window.__game.sim; s.floorState.clears = 1; const it = s.interactables.find(i => i.ref === 'cache'); s.towerPrompt(it).run(); });
  check('upper-floor treasure awards gear and pending XP', await page.evaluate(() => window.__game.sim.pack.length > 0 && window.__game.sim.bonusXp > 300));
  await page.waitForFunction(() => window.__game.sim.promptId === 'stairs-down');
  await page.keyboard.down('KeyE'); await page.waitForFunction(() => !!window.__game.sim.stair); await page.keyboard.up('KeyE');
  await walk('KeyS', () => window.__game.sim.playerTf.z <= -54);
  await walk('KeyA', () => window.__game.sim.playerTf.x >= 7.8);
  await walk('KeyW', () => window.__game.sim.floor === 0 && !window.__game.sim.stair);
  check('descending returns through the same real landing without teleport or elevation reset', await page.evaluate(() => window.__game.sim.playerTf.y === 0 && window.__game.sim.playerTf.x > 5 && window.__stairTrace.maxXZ < .16 && window.__stairTrace.maxY < .24));
  await page.evaluate(() => { const s = window.__game.sim; s.finish('dead'); }); await page.waitForSelector('#results');
  check('end-of-match banks tower XP and permanent items in the real profile', await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('barbelo.profile')); return p.lastRun.xp > 300 && p.stash.length > 0; }));
  check('no browser runtime errors', errors.length === 0);
} catch (error) {
  console.log('DIAGNOSTIC', await page.evaluate(() => { const g = window.__game, s = g?.sim; return { hub: !!window.__hub, loadError: document.querySelector('#sprite-load-error')?.textContent, visibleText: document.body.innerText.slice(-2000), paused: g?.paused, stair: s?.stair, phase: s?.phase, phaseT: s?.phaseT, round: s?.round, simTime: s?.time, fps: g?.hud.fps, prompt: s?.promptText, confirm: s?.player.interactT, player: s?.playerTf, command: g?.cmd }; }).catch(() => null), errors);
  await page.screenshot({ path: `${out}/failure.png` }).catch(() => {}); throw error;
} finally { await browser.close(); }
