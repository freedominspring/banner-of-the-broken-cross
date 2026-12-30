// Endless HUD shot: node scripts/feature-shots.mjs <outdir> [url]. Jumps a run to round 23 and shoots the HUD mid-combat.
import { chromium } from 'playwright';
const out = process.argv[2] ?? 'screenshots/after'; const url = process.argv[3] ?? 'http://127.0.0.1:4173/';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] }); const errs = [];
const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.on('pageerror', e => errs.push(e.message)); p.setDefaultTimeout(240000);
await p.goto(`${url}?nointro&rs=0.5&autoplay&hero=wayward`); await p.waitForFunction(() => window.__game?.sim && window.__game.sprites?.ready && window.__game.sprites.manifestLoaded && window.__game.sprites.draws.length > 0, null, { timeout: 120000 });
await p.evaluate(() => { const s = window.__game.sim; s.opts.godMode = true; for (const e of s.aliveEnemies()) s.world.destroy(e); s.round = 22; s.phase = 'intermission'; s.phaseT = 0.01; });
await p.waitForTimeout(14000);
const info = await p.evaluate(() => { const s = window.__game.sim; return { round: s.round, left: s.enemiesLeft(), kills: s.kills, alive: s.aliveEnemies().length }; });
await p.screenshot({ path: `${out}/endless_hud_round23.png` }); console.log(JSON.stringify(info)); console.log('errors:', errs.join('; ') || 'none'); await b.close();
