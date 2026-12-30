// Enemy sprite check: node scripts/enemy-shots.mjs <outdir> [url] [ids]. Spawns each enemy beside the hero in a quiet
// corner (godMode, AI frozen by pausing spawns) and shoots it from the gameplay camera; lists which ids use real sheets.
import { chromium } from 'playwright';
const out = process.argv[2] ?? 'screenshots/after'; const url = process.argv[3] ?? 'http://127.0.0.1:4173/';
const ids = (process.argv[4] ?? 'orc_grunt').split(',');
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] }); const errs = [];
const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.on('pageerror', e => errs.push(e.message)); p.setDefaultTimeout(240000);
await p.goto(`${url}?nointro&rs=0.6&autoplay&hero=christian`); await p.waitForFunction(() => window.__game?.sim && window.__game.sprites?.ready && window.__game.sprites.manifestLoaded && window.__game.sprites.draws.length > 0, null, { timeout: 120000 }); await p.waitForTimeout(1500);
for (const id of ids) {
  const info = await p.evaluate(spec => { const [id, mask] = spec.split(':'); const g = window.__game; const s = g.sim; s.opts.godMode = true; for (const e of s.aliveEnemies()) s.world.destroy(e);
    const t = s.playerTf; t.x = t.px = 0; t.z = t.pz = -20; t.yaw = 0; const e = s.spawnEnemy(id, 1.6, -18.5, mask ? { mask } : {}); const en = s.world.get(e, 'enemy'); en.state = 'idle'; s.world.get(e, 'tf').yaw = Math.PI;
    g.cam.pitch = 0.12; const sid = mask ? id + '_' + mask : id, sprite = g.sprites.get(sid);
    if (sprite.procedural !== false || !sprite.anims.size) throw Error(`Missing custom enemy sprite sheets: ${sid}`);
    return { sprite: sid, procedural: sprite.procedural, animations: Object.fromEntries([...sprite.anims].map(([name, sheet]) => [name, { frames: sheet.frames, directions: sheet.rows, width: sheet.w, height: sheet.h }])) }; }, id);
  await p.waitForTimeout(2000); await p.screenshot({ path: `${out}/enemy_${id.replace(':', '_')}.png` }); console.log(id, JSON.stringify(info));
}
console.log('errors:', errs.join('; ') || 'none'); await b.close();
