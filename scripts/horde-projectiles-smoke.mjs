// Live production tower/camera/WebGL, with isolated test inputs and profiles.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { build } from 'vite';
const base = process.argv[2] ?? 'http://127.0.0.1:4180/';
const out = resolve('screenshots/wip/horde-projectiles'), fixture = join(out, 'fixture');
mkdirSync(out, { recursive: true });
await build({ configFile: false, publicDir: false, logLevel: 'error', build: {
  outDir: fixture, emptyOutDir: false, copyPublicDir: false,
  rollupOptions: { preserveEntrySignatures: 'strict', input: { player: resolve('src/game/player.ts'), types: resolve('src/game/types.ts') },
    output: { entryFileNames: '[name].js', chunkFileNames: 'shared-[hash].js' } },
} });
const browser = await chromium.launch({ channel: 'msedge', args: ['--use-angle=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }), errors = [];
page.setDefaultTimeout(120000); page.on('pageerror', e => errors.push(e.message));
await page.route('**/__projectile-fixture/*.js', route => {
  const name = new URL(route.request().url()).pathname.split('/').at(-1);
  if (!/^[a-zA-Z0-9_-]+\.js$/.test(name)) return route.fulfill({ status: 404 });
  return route.fulfill({ path: join(fixture, name), contentType: 'text/javascript' });
});
try {
  await page.goto(base + '?hub&nointro&rs=.25'); await page.waitForFunction(() => !!window.__hub);
  await page.evaluate(() => window.__hub.open('doors'));
  // Select Natalie through the owning inventory flow; changing only hero ids
  // afterward would rightly reject a different character's weapon insertion.
  await page.locator('#station-doors [data-label^="Natalie"]').first().click();
  await page.waitForFunction(() => window.__game?.sim.floors && window.__game.sprites.ready);
  await page.evaluate(async () => {
    window.__projectileHelpers = { ...(await import('/__projectile-fixture/types.js')), ...(await import('/__projectile-fixture/player.js')) };
    window.__game.pause(); document.querySelector('#pause-menu').style.visibility = 'hidden';
    const s = window.__game.sim; s.opts.godMode = true;
    for (const c of s.companions) s.world.destroy(c.e); s.companions = [];
    for (const e of s.aliveEnemies()) s.world.destroy(e); s.world.flush();
    s.phase = 'intermission'; s.phaseT = 3600; s.stats.roundsSurvived = 12; s.round = 2; s.valor = 100000;
  });
  for (const floor of [0, 1, 2, 3, 4, 3, 2, 1, 0, -1, -2, -3, -4]) {
    const travel = await page.evaluate(floor => {
      const s = window.__game.sim, empty = window.__projectileHelpers.emptyCommand;
      const before = s.floor;
      if (floor !== before) {
        for (const e of s.aliveEnemies()) s.world.destroy(e); s.world.flush(); s.hitstop = 0;
        const gate = s.interactables.find(i => i.ref === (floor > before ? 'up' : 'down'));
        Object.assign(s.playerTf, { x: gate.x, px: gate.x, z: gate.z, pz: gate.z, y: before * 12, py: before * 12 });
        if (!s.beginStair(floor)) throw new Error('Cannot enter adjacent stair');
        const side = floor > before ? 1 : -1;
        for (const [x, z] of [[side * 8, -54], [-side * 8, -54], [-side * 8, -23.8]]) {
          for (let i = 0; i < 1500 && s.stair && Math.hypot(s.playerTf.x - x, s.playerTf.z - z) > .03; i++) {
            const t = s.playerTf, n = Math.hypot(x - t.x, z - t.z);
            s.step(1 / 60, { ...empty(), moveX: -(x - t.x) / n * Math.min(1, n / (4 / 60)), moveY: (z - t.z) / n * Math.min(1, n / (4 / 60)) });
          }
        }
        if (s.stair || s.floor !== floor) throw new Error('Stair traversal failed');
      }
      const g = window.__game;
      Object.assign(s.playerTf, { x: 0, px: 0, y: floor * 12, py: floor * 12, z: -20, pz: -20 });
      g.cam.snap(0, floor * 12, -20, 0); g.cam.pitch = .07; g.fx.kick.pitch = g.fx.kick.yaw = 0;
      return { from: before, floor: s.floor, height: s.playerTf.y };
    }, floor);
    await page.waitForFunction(floor => window.__game.renderedCell === `library:${floor}`, floor);
    // Paused presentation still updates the actual public world camera.
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const result = await page.evaluate(floor => {
      const g = window.__game, s = g.sim, h = window.__projectileHelpers, cam = g.cam;
      const command = { ...h.emptyCommand(), eyeX: cam.eye[0], eyeY: cam.eye[1], eyeZ: cam.eye[2], camYaw: cam.aimYaw, camPitch: cam.aimPitch };
      const d = cam.fwd, range = 10, x = cam.eye[0] + d[0] * range, z = cam.eye[2] + d[2] * range;
      const enemy = s.spawnEnemy('orc_grunt', x, z), a = s.world.get(enemy, 'actor'); a.hp = a.maxHp = 10000; a.bound = 100;
      s.player.mode = s.player.lastRanged = 'magic';
      s.player.focus = s.player.radiance = s.player.focusMax = s.player.radianceMax = 1000; s.player.fireCd = s.player.castCharge = s.hitstop = 0;
      s.step(1 / 120, { ...command, fireHeld: true }); s.step(1 / 120, command);
      const projectile = s.world.query('proj').find(e => s.world.get(e, 'proj').kind === 'thread');
      if (projectile === undefined) throw new Error('Thread did not launch');
      const launch = { ...s.world.get(projectile, 'tf') };
      for (let i = 0; i < 45; i++) s.step(1 / 120, command);
      const spellDamage = 10000 - a.hp, impact = s.drain().filter(e => e.t === 'spellFx' && e.phase === 'impact');
      s.world.destroy(enemy); s.world.flush();
      for (const e of s.world.query('proj')) s.world.destroy(e); s.world.flush();
      const gunEnemy = s.spawnEnemy('orc_grunt', x, z), ga = s.world.get(gunEnemy, 'actor'); ga.hp = ga.maxHp = 10000; ga.bound = 100;
      if (!s.player.spoils.some(w => w?.def.id === 'service_pistol') && !h.giveWeapon(s, s.player, 'service_pistol')) throw new Error('Owning character could not receive test pistol');
      s.player.gunSlot = s.player.spoils.findIndex(w => w?.def.id === 'service_pistol');
      const pistol = s.player.spoils[s.player.gunSlot];
      // Each floor is an independent aiming fixture, not an ammo-attrition test.
      pistol.gun.mag = pistol.def.gun.mag;
      s.player.mode = s.player.lastRanged = 'gun'; s.player.swapT = s.hitstop = 0; s.player.adsT = 1;
      s.step(1 / 120, { ...command, aim: true, firePress: true });
      const gunDamage = 10000 - ga.hp, shot = s.drain().find(e => e.t === 'shot' && e.gun === 'service_pistol');
      s.world.destroy(gunEnemy); s.world.flush();
      const gl = g.renderer.gl; return { floor, eyeY: command.eyeY, launch, spellDamage, gunDamage, shot,
        impact: impact.map(e => e.y), commandRestored: s.cmd.eyeY === command.eyeY, glError: gl.getError() };
    }, floor);
    assert.ok(result.spellDamage > 0 && result.gunDamage > 0, `floor ${floor}: crosshair shots hit: ${JSON.stringify(result)}`);
    assert.ok(result.commandRestored && result.glError === 0, 'world commands restored, clean GPU');
    assert.ok(result.launch.y > floor * 12 && result.launch.y < floor * 12 + 2, 'projectile remains above this floor');
    assert.ok(result.impact.length && result.impact.every(y => y > floor * 12 && y < floor * 12 + 2), 'impact FX at correct elevation');
    assert.ok(Math.abs(result.shot.oy - (floor * 12 + 1.45)) < .0001, 'gun muzzle at correct elevation');
    console.log('PASS production camera/spell/firearm/impact/stairs ' + JSON.stringify({ travel, ...result }));
    if ([1, -1, 4, -4].includes(floor)) await page.screenshot({ path: join(out, `floor-${floor}.png`) });
  }
  assert.deepEqual(errors, [], 'no browser runtime errors');
  console.log('PASS all nine actual Horde floor cells reached through physical stairs; world-camera aim, damage and effects verified.');
} finally { await browser.close(); }
