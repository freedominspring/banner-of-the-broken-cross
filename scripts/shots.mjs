// Screenshot set for art/UI reviews: node scripts/shots.mjs <outdir>
import { chromium } from 'playwright';
const out = process.argv[2] ?? 'screenshots/after'; const url = process.argv[3] ?? 'http://127.0.0.1:5173/';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.setDefaultTimeout(240000);
await p.goto(url + '?nointro'); await p.waitForSelector('#title-menu'); await p.waitForTimeout(800); await p.screenshot({ path: `${out}/title.png` });
await p.keyboard.press('Enter'); await p.waitForSelector('#hero-select'); await p.waitForTimeout(600); await p.screenshot({ path: `${out}/hero_select.png` });
await p.keyboard.press('Enter'); await p.waitForFunction(() => window.__game, null, { timeout: 20000 }); await p.waitForTimeout(3000);
await p.screenshot({ path: `${out}/library_burned_wing.png` });
// views of each zone: teleport player, look around
const spots = [['ts', 'theological_stacks'], ['ch', 'central_hall'], ['os', 'open_stacks'], ['eh', 'ember_rain'], ['wr', 'wreck'], ['pl', 'paper_bird_loft'], ['ek', 'extinct_kingdoms']];
for (const [zid, name] of spots) {
  await p.evaluate(z => { const g = window.__game; const zone = g.zones?.find(q => q.id === z); if (!zone) return; const [x0, z0, x1, z1] = zone.rect; const t = g.sim.playerTf; t.x = t.px = (x0 + x1) / 2; t.z = t.pz = (z0 + z1) / 2; g.cam.pitch = 0.05; }, zid);
  await p.waitForTimeout(1800); await p.screenshot({ path: `${out}/library_${name}.png` });
}
await p.evaluate(() => { const g = window.__game; g.cam.pitch = -0.7; }); await p.waitForTimeout(1500); await p.screenshot({ path: `${out}/library_look_up.png` });
await p.evaluate(() => { const g = window.__game; g.cam.pitch = 1.0; }); await p.waitForTimeout(1500); await p.screenshot({ path: `${out}/library_look_down.png` });
// canyon vista from the Theological Stacks' west rim, looking out over the abyss
await p.evaluate(() => { const g = window.__game; const t = g.sim.playerTf; t.x = t.px = -44; t.z = t.pz = 0; g.cam.yaw = -Math.PI / 2; g.cam.pitch = 0.25; }); await p.waitForTimeout(1800); await p.screenshot({ path: `${out}/library_canyon_vista.png` });
// combat HUD
await p.evaluate(() => { const g = window.__game; const t = g.sim.playerTf; t.x = t.px = 0; t.z = t.pz = -20; g.cam.pitch = 0.2; g.sim.opts.godMode = true; g.sim.skipIntermission(); });
await p.waitForTimeout(9000);
await p.evaluate(() => { const g = window.__game; const s = g.sim; for (const e of s.aliveEnemies().slice(0, 3)) s.damageEnemy(e, 5, { source: 'melee', crit: true, heavy: true }); g.sim.player.meter = 300; g.sim.player.tier = 2; });
await p.waitForTimeout(300); await p.screenshot({ path: `${out}/hud_combat.png` });
await p.evaluate(() => { const s = window.__game.sim; s.stats.kills = 57; s.stats.roundsSurvived = 6; s.stats.bestCombo = 14; s.stats.perfectParries = 5; s.finish('dead'); }); await p.waitForSelector('#results', { timeout: 120000 }); await p.waitForTimeout(800); await p.screenshot({ path: `${out}/results.png` });
console.log('errors:', errs.join('; ') || 'none'); await b.close();
