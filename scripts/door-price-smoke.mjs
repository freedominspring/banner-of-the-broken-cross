// Exercise the actual client/HUD with disposable browser storage, never saves.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
const base = process.argv[2] ?? 'http://127.0.0.1:5178/';
const out = 'screenshots/wip/door-prices';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', args: ['--use-angle=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.setDefaultTimeout(240000); page.on('pageerror', e => errors.push(e.message));
  await page.goto(base + '?autoplay&god&nointro&rs=.25');
  await page.waitForFunction(() => window.__game?.sprites.ready && window.__game.sprites.draws.length);
  const door = await page.evaluate(() => {
    const s = window.__game.sim, door = s.arena.doors.find(d => !d.auto && !d.open && d.cost > 0);
    const x = door.rect[2] + s.playerActor.radius + .12, z = (door.rect[1] + door.rect[3]) / 2;
    Object.assign(s.playerTf, { x, px: x, z, pz: z, vx: 0, vz: 0 });
    s.phase = 'intermission'; s.phaseT = 3600; s.player.aiming = false; s.player.state = 'free'; s.valor = 0;
    return { name: door.name, cost: door.cost };
  });
  await page.waitForFunction(() => window.__game.hud.prompt?.cost > 0);
  assert.equal(await page.evaluate(() => window.__game.hud.prompt.cost), door.cost);
  assert.ok(await page.evaluate(() => window.__game.hud.prompt.text.includes(`${window.__game.hud.prompt.cost} Valor`)));
  // Force the old prose-only input at the HUD boundary. The production drawing
  // path must still print the authoritative numeric cost, not just pass it on.
  const printed = await page.evaluate(() => {
    const g = window.__game, ctx = g.hud.g, original = ctx.fillText, calls = [];
    const saved = g.hud.prompt;
    try {
      ctx.fillText = function(text, ...args) { calls.push(String(text)); return original.call(this, text, ...args); };
      g.hud.prompt = { ...saved, text: 'Open ' + g.sim.arena.doors.find(d => !d.auto && !d.open && d.cost === saved.cost).name };
      g.hud.draw(g.sim, g.cam.vp, 1 / 60);
    } finally { ctx.fillText = original; g.hud.prompt = saved; }
    return calls;
  });
  assert.ok(printed.some(text => text.includes(`Open ${door.name}`) && text.includes(`${door.cost} Valor`)), JSON.stringify(printed));
  assert.equal(await page.evaluate(() => window.__game.hud.prompt.afford), false);
  await page.screenshot({ path: out + '/unaffordable-door.png' });
  await page.evaluate(cost => { window.__game.sim.valor = cost; }, door.cost);
  await page.waitForFunction(() => window.__game.hud.prompt?.afford === true);
  await page.screenshot({ path: out + '/affordable-door.png' });
  assert.deepEqual(errors, []);
  writeFileSync(out + '/smoke.json', JSON.stringify({ passed: true, door, printed, errors }, null, 2));
  console.log(`Door-price GPU smoke passed: ${door.cost} Valor visible in real HUD, with both affordability states.`);
} finally { await browser.close(); }
