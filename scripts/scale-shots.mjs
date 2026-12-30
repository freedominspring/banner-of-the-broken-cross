// Library-scale review from the normal gameplay camera: node scripts/scale-shots.mjs <outdir> [url]
import { chromium } from 'playwright';
const out = process.argv[2] ?? 'screenshots/wip'; const url = process.argv[3] ?? 'http://127.0.0.1:4173/';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.setDefaultTimeout(240000);
await p.goto(`${url}?nointro&autoplay&hero=christian`); await p.waitForFunction(() => window.__game?.sim, null, { timeout: 60000 }); await p.waitForTimeout(2000);
// [name, x, z, yaw, pitch]
const views = [['ts_west_rim', -42, 0, -Math.PI / 2, 0.12], ['pl_east_rim', 42, 0, Math.PI / 2, 0.12], ['ch_across', 0, 8, 0, 0.1], ['ek_north', -41, 53, 0, 0.12], ['bq_corner', 40, 52, Math.PI * 0.25, 0.1], ['ts_up', -32, 0, -Math.PI / 2, -0.5]];
for (const [name, x, z, yaw, pitch] of views) {
  await p.evaluate(([x, z, yaw, pitch]) => { const g = window.__game; const t = g.sim.playerTf; t.x = t.px = x; t.z = t.pz = z; t.yaw = yaw; g.cam.yaw = yaw; g.cam.pitch = pitch; }, [x, z, yaw, pitch]);
  await p.waitForTimeout(1500); await p.screenshot({ path: `${out}/scale_${name}.png` }); console.log(name);
}
console.log('errors:', errs.join('; ') || 'none'); await b.close();
