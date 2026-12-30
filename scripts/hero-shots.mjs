// Per-hero sprite check: node scripts/hero-shots.mjs <outdir> [url]. Loads each hero via ?autoplay&hero=…, shoots idle and a light attack.
import { chromium } from 'playwright';
const out = process.argv[2] ?? 'screenshots/after'; const url = process.argv[3] ?? 'http://127.0.0.1:4173/';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] }); const errs = [];
for (const hero of (process.argv[4] ?? 'christian,wayward,natalie,edmund,bard,aseel,kayfa,stone,amara,walter').split(',')) {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.on('pageerror', e => errs.push(`${hero}: ${e.message}`)); p.setDefaultTimeout(240000);
  await p.goto(`${url}?nointro&rs=0.6&autoplay&hero=${hero}`); await p.waitForFunction(() => window.__game?.sim, null, { timeout: 60000 }); await p.waitForTimeout(2500);
  const info = await p.evaluate(() => { const g = window.__game; const t = g.sim.playerTf; t.x = t.px = 0; t.z = t.pz = -20; g.cam.pitch = 0.15; return g.sim.player.hero; });
  await p.waitForTimeout(1500); await p.screenshot({ path: `${out}/hero_${hero}_idle.png` });
  await p.evaluate(() => { const g = window.__game; g.cam.yaw += Math.PI * 0.75; }); await p.waitForTimeout(1200); await p.screenshot({ path: `${out}/hero_${hero}_side.png` });
  console.log(hero, 'ok', info); await p.close();
}
console.log('errors:', errs.join('; ') || 'none'); await b.close();
