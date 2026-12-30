// Actual shared production build and GPU sprites, in disposable browser storage.
// Uses fixture commands only; never opens the installed game or user profiles.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
const base = process.argv[2] ?? 'http://127.0.0.1:5186/';
const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
const out = `screenshots/horde-stairs/v${version}`; mkdirSync(out, { recursive: true });
const report = { version, checks: [], errors: [], passed: false };
const pass = label => { report.checks.push(label); console.log('PASS ' + label); };
const browser = await chromium.launch({ channel: 'msedge', headless: true,
  args: ['--use-angle=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }); page.setDefaultTimeout(180000);
  page.on('pageerror', error => report.errors.push(error.message));
  await page.goto(new URL('?autoplay&god&nointro&companions=natalie', base).href);
  await page.waitForFunction(() => window.__game?.sprites.ready && window.__game.sprites.draws.length);
  await page.evaluate(() => {
    const g = window.__game, s = g.sim; g.pause();
    document.getElementById('pause-menu').style.visibility = 'hidden';
    s.phase = 'intermission'; s.phaseT = 10000; s.stats.roundsSurvived = 12; s.valor = 100000;
    Object.assign(s.playerTf, { x: 8, px: 8, z: -22, pz: -22, y: 0, py: 0 });
    s.player.state = 'free'; s.canReceiveWeapon = () => false;
    Object.assign(s.catalogue, { state: 'ready', weapon: 'service_pistol', t: Infinity, paid: 0 });
    if (!s.beginStair(1)) throw Error('Full-carry Catalogue offer incorrectly denies stair purchase');
    s.finishStair(true);
    const c = s.companions[0]; if (!c) throw Error('Missing isolated companion fixture');
    c.state = 'downed'; c.downT = 10000;
    Object.assign(s.playerTf, { x: 8, px: 8, z: -24.9, pz: -24.9 });
    const cmd = { ...s.cmd, moveX: 0, moveY: -1, sprint: true, interactPress: false, interactHeld: false };
    for (let i = 0; i < 120; i++) {
      s.step(1 / 60, cmd);
      if (s.stair || s.playerTf.z - s.playerActor.radius < -26 - 1e-6 || s.playerTf.y !== 0)
        throw Error('Denied entrance permits walking in air');
    }
    c.state = 'active'; c.downT = 0;
    s.step(1 / 60, cmd);
    if (s.stair?.to !== 1) throw Error('Reviving companion fails to restore free walk-in travel');
    window.__stairWalk = (x, z) => {
      for (let i = 0; i < 1800 && s.stair && Math.hypot(s.playerTf.x - x, s.playerTf.z - z) > .03; i++) {
        const dx = x - s.playerTf.x, dz = z - s.playerTf.z, n = Math.hypot(dx, dz), k = Math.min(1, n / (4 / 60));
        s.step(1 / 60, { ...cmd, sprint: false, moveX: -dx / n * k, moveY: dz / n * k });
      }
    };
    window.__stairWalk(8, -40); g.cam.snap(s.playerTf.x, s.playerTf.y, s.playerTf.z);
  });
  pass('Full-carry Catalogue does not deny travel; a genuine downed-companion denial stops on the supported landing');
  await page.waitForFunction(() => window.__game.renderedCell === 'stairs:0:1');
  await page.waitForFunction(() => window.__game.sprites.draws.some(d => d.entity === window.__game.sim.player.e));
  assert.ok(await page.evaluate(() => { const s = window.__game.sim; return s.stair?.to === 1 && s.playerTf.y > 3 && s.playerTf.y < 4; }));
  await page.screenshot({ path: out + '/ascending-supported.png' });
  pass('Actual GPU scene and consistent character sprites render while ascending the physical flight');
  await page.evaluate(() => {
    const s = window.__game.sim;
    window.__stairWalk(8, -54); window.__stairWalk(-8, -54); window.__stairWalk(-8, -23.8);
    for (let i = 0; i < 1800 && s.stair; i++) s.step(1 / 60);
    if (s.floor !== 1 || s.stair || s.playerTf.y !== 12) throw Error('Physical upper landing failed');
    if (s.floors.get(0).runtime.catalogue.t !== Infinity) throw Error('Original ready offer was lost');
    Object.assign(s.playerTf, { x: -8, px: -8, z: -22, pz: -22 });
    if (!s.beginStair(0)) throw Error('Descending a purchased mouth was blocked');
    window.__stairWalk(-8, -40); window.__game.cam.snap(s.playerTf.x, s.playerTf.y, s.playerTf.z);
  });
  await page.waitForFunction(() => window.__game.renderedCell === 'stairs:1:0');
  assert.ok(await page.evaluate(() => { const s = window.__game.sim; return s.playerTf.y > 8 && s.playerTf.y < 9; }));
  await page.screenshot({ path: out + '/descending-supported.png' });
  pass('Return flight physically descends rather than keeping the hero on the upper deck');
  await page.evaluate(() => {
    const s = window.__game.sim;
    window.__stairWalk(-8, -54); window.__stairWalk(8, -54); window.__stairWalk(8, -23.8);
    for (let i = 0; i < 1800 && s.stair; i++) s.step(1 / 60);
    if (s.floor !== 0 || s.stair || s.playerTf.y !== 0 || s.catalogue.state !== 'ready' || s.catalogue.t !== Infinity)
      throw Error('Return changed the original floor or retained offer');
  });
  await page.waitForFunction(() => window.__game.renderedCell === 'library:0');
  pass('Both landings return to their correct world height; original Catalogue stock survives without a second payment');
  assert.deepEqual(report.errors, []); report.passed = true;
} finally {
  await browser.close(); writeFileSync(out + '/smoke.json', JSON.stringify(report, null, 2) + '\n');
}
