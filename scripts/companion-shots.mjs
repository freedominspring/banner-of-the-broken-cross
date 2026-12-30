// §7 companions in-game: node scripts/companion-shots.mjs <outdir> [url]. Christian with Natalie + the Wayward Prince, mid-fight,
// then Natalie downed with the revive prompt.
import { chromium } from 'playwright';
const out = process.argv[2] ?? 'screenshots/after'; const url = process.argv[3] ?? 'http://127.0.0.1:4173/';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] }); const errs = [];
const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.on('pageerror', e => errs.push(e.message)); p.setDefaultTimeout(240000);
await p.goto(`${url}?nointro&rs=0.5&autoplay&hero=christian&companions=natalie,wayward&god`); await p.waitForFunction(() => window.__game?.sim && window.__game.sprites?.ready && window.__game.sprites.manifestLoaded && window.__game.sprites.draws.length > 0, null, { timeout: 120000 });
await p.evaluate(() => { const s = window.__game.sim; s.phaseT = 0.01; });
await p.waitForTimeout(22000);
const info = await p.evaluate(() => { const s = window.__game.sim; return { round: s.round, comps: s.companions.map(c => ({ hero: c.hero, state: c.state, hp: Math.round(s.world.get(c.e, 'actor').hp), order: c.order })), kills: s.kills }; });
await p.screenshot({ path: `${out}/companions_fight.png` });
await p.evaluate(() => { const s = window.__game.sim; const c = s.companions[0]; const ct = s.world.get(c.e, 'tf'); const pt = s.playerTf; ct.x = pt.x + 1.2; ct.z = pt.z + 1.5; s.opts.godMode = false; s.world.get(c.e, 'actor').hp = 1; c.state = 'downed'; c.downT = 30; s.world.get(c.e, 'actor').hp = 0; s.opts.godMode = true; });
await p.waitForTimeout(2500);
await p.screenshot({ path: `${out}/companions_revive.png` });
console.log(JSON.stringify(info)); console.log('errors:', errs.join('; ') || 'none'); await b.close();
