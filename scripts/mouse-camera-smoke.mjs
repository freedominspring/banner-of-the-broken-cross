// Browser regression for automatic framing, controller orbit, deliberate aim and real pointer capture.
// npm run mouse:smoke -- --url http://127.0.0.1:4173/
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const value = (flag, fallback) => process.argv.includes(flag) ? process.argv[process.argv.indexOf(flag) + 1] : fallback;
const url = new URL(value('--url', 'http://127.0.0.1:4173/'));
const browser = await chromium.launch({ channel: value('--channel', process.platform === 'win32' ? 'msedge' : undefined),
  args: ['--use-angle=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let checks = 0;
const pass = label => { checks++; console.log(`PASS ${label}`); };
const aimTolerance = 0.003;
const yawDistance = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

try {
  const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    window.__cameraPads = [0, 1].map(index => ({
      on: false,
      pad: { id: 'Xbox Wireless Controller', index, connected: true, mapping: 'standard', timestamp: 0,
        axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) },
    }));
    navigator.getGamepads = () => window.__cameraPads.map(({ on, pad }) => on ? pad : null);
  });

  const goto = async params => {
    // End the previous scene's capture before Chromium replaces its document.
    await page.evaluate(() => {
      if (document.pointerLockElement) document.exitPointerLock();
    });
    await page.waitForFunction(() => document.pointerLockElement === null);
    const target = new URL(url);
    target.search = new URLSearchParams({ nointro: '', rs: '.25', ...params }).toString();
    await page.goto(target.href);
  };
  const ready = kind => page.waitForFunction(kind => {
    const game = window[kind];
    return game?.sprites.ready && game.sprites.draws.length > 0;
  }, kind, { timeout: 120000 });
  const camera = (player = 1, subjects = []) => page.evaluate(({ player, subjects }) => {
    const game = window.__hub ?? window.__game;
    const guest = player === 2 ? game.coop : null;
    const view = guest?.cam ?? game.cam;
    const position = guest ? game.sim.world.get(guest.companion.e, 'tf') : game.me ?? game.sim.playerTf;
    const project = ({ x, y = 0, z }) => {
      const vp = view.vp;
      const height = y + 1.2;
      const clipX = vp[0] * x + vp[4] * height + vp[8] * z + vp[12];
      const clipY = vp[1] * x + vp[5] * height + vp[9] * z + vp[13];
      const w = vp[3] * x + vp[7] * height + vp[11] * z + vp[15];
      return { x: 0.5 + 0.5 * clipX / w, y: 0.5 - 0.5 * clipY / w, front: w > 0.01 };
    };
    return { yaw: view.yaw, pitch: view.pitch, eye: [...view.eye], distance: view.dist, fov: view.fov,
      x: position.x, z: position.z, facing: position.yaw, hero: project(position),
      subjects: subjects.map(entity => project(game.sim.world.get(entity, 'tf'))) };
  }, { player, subjects });
  const drag = async () => {
    await page.mouse.move(450, 290);
    await page.mouse.move(610, 345, { steps: 6 });
    await page.waitForTimeout(200);
  };
  const unchanged = (actual, expected, label) => {
    assert.ok(yawDistance(actual.yaw, expected.yaw) < 0.005, `${label}: yaw changed from ${expected.yaw} to ${actual.yaw} outside aim`);
    assert.ok(Math.abs(actual.pitch - expected.pitch) < 0.005,
      `${label}: pitch changed from ${expected.pitch} to ${actual.pitch} outside aim`);
  };
  const changes = (actual, expected, label) => {
    assert.ok(yawDistance(actual.yaw, expected.yaw) > 0.05, `${label}: yaw did not turn`);
    assert.ok(Math.abs(actual.pitch - expected.pitch) > 0.02, `${label}: pitch did not turn`);
  };
  const settledCamera = async (label, player = 1) => {
    let before = await camera(player);
    let stable = 0;
    for (let attempt = 0; attempt < 20; attempt++) {
      await page.evaluate(() => new Promise(resolve => {
        let frames = 0;
        const frame = () => { if (++frames < 5) requestAnimationFrame(frame); else resolve(); };
        requestAnimationFrame(frame);
      }));
      const after = await camera(player);
      const still = yawDistance(after.yaw, before.yaw) < 0.0015 && Math.abs(after.pitch - before.pitch) < 0.0015
        && Math.abs(after.distance - before.distance) < 0.025;
      stable = still ? stable + 1 : 0;
      if (stable >= 3) return after;
      before = after;
    }
    throw Error(`${label}: camera did not settle`);
  };
  const freeLook = async label => {
    await page.mouse.move(450, 290);
    if (!await page.evaluate(() => document.pointerLockElement?.id === 'game')) {
      assert.equal(await page.evaluate(() => document.elementFromPoint(450, 290)?.id), 'game',
        `${label}: expected the scene canvas under the mouse`);
      await page.mouse.click(450, 290);
      await page.waitForFunction(() => document.pointerLockElement?.id === 'game');
    }
    const before = await settledCamera(label);
    await page.mouse.move(610, 345, { steps: 6 });
    await page.waitForTimeout(200);
    changes(await camera(), before, label);
    pass(`${label}: captured mouse turns the camera without holding Aim`);
  };
  const moveRight = async label => {
    const before = await settledCamera(label);
    let during;
    await page.keyboard.down('KeyD');
    try {
      await page.waitForFunction(({ x, z }) => {
        const game = window.__hub ?? window.__game;
        const position = game.me ?? game.sim.playerTf;
        return Math.hypot(position.x - x, position.z - z) > 2.1;
      }, before);
      during = await camera();
    } finally {
      await page.keyboard.up('KeyD');
    }
    const direction = Math.atan2(during.x - before.x, during.z - before.z);
    assert.ok(yawDistance(during.facing, direction) < 0.6,
      `${label}: character did not face the direction of travel`);
    assert.ok(yawDistance(direction, before.yaw - Math.PI / 2) < 0.15 && yawDistance(during.yaw, before.yaw) < 0.02,
      `${label}: open-floor movement unexpectedly changed heading`);
    assert.ok(Math.hypot(during.eye[0] - before.eye[0], during.eye[2] - before.eye[2]) > 0.2,
      `${label}: camera did not track character position`);
    const lead = before.hero.x - during.hero.x;
    assert.ok(during.hero.front && lead > 0.018, `${label}: camera did not leave more room in the direction of travel (${lead})`);
    const after = await settledCamera(label);
    assert.ok(Math.abs(after.hero.x - before.hero.x) < 0.035, `${label}: movement lead did not decay on stopping`);
    pass(`${label}: stable movement heading and automatic camera lead (${(lead * 100).toFixed(1)}% of frame)`);
  };
  const setPad = (on, look = 0, aim = false, index = 0) => page.evaluate(({ on, look, aim, index }) => {
    const state = window.__cameraPads[index];
    state.on = on;
    state.pad.axes[2] = look;
    state.pad.axes[3] = look * 0.4;
    Object.assign(state.pad.buttons[6], { pressed: aim, value: aim ? 1 : 0 });
  }, { on, look, aim, index });
  const padButton = (index, button, active) => page.evaluate(({ index, button, active }) => {
    Object.assign(window.__cameraPads[index].pad.buttons[button], { pressed: active, value: active ? 1 : 0 });
  }, { index, button, active });
  const guestConfirm = async observed => {
    await padButton(1, 0, true);
    try { await observed(); } finally { await padButton(1, 0, false); }
    // The profile picker and game render loop poll independently for a new edge.
    await page.waitForTimeout(150);
  };
  const menuReleased = async (selector, label) => {
    await page.waitForSelector(selector);
    await page.waitForFunction(() => document.pointerLockElement === null);
    const before = await camera();
    await drag();
    unchanged(await camera(), before, label);
    pass(`${label}: cursor is free and camera holds still`);
  };
  const aimReleasedAt = async (before, label, player = 1, retainedOrbit = false) => {
    await page.waitForFunction(({ yaw, pitch, tolerance, player }) => {
      const { cam: main, sim, coop } = window.__game;
      const cam = player === 2 ? coop?.cam : main;
      const caster = player === 2 ? coop?.companion.nativeCaster : sim.player;
      if (!cam || !caster) return false;
      const error = Math.atan2(Math.sin(cam.yaw - yaw), Math.cos(cam.yaw - yaw));
      return !caster.aiming && Math.abs(error) < tolerance && Math.abs(cam.pitch - pitch) < tolerance;
    }, { yaw: before.yaw, pitch: before.pitch, tolerance: aimTolerance, player });
    pass(`${label}: releasing aim ${retainedOrbit ? 'retains the selected view' : 'restores the follow view'}`);
  };
  const reticles = () => page.evaluate(() => {
    const { cv, g } = window.__game.hud;
    return [1 / 4, 1 / 2, 3 / 4].map(ratio => {
      const rgba = g.getImageData(Math.floor(cv.width * ratio), Math.floor(cv.height / 2), 1, 1).data;
      return rgba.every(channel => channel >= 245);
    });
  });

  await goto({});
  await page.waitForSelector('#title-menu');
  await page.keyboard.press('Enter');
  await page.click('#main-menu [data-id="new-game"]');
  await page.click('#new-game-menu [data-id="slot-0"]');
  await page.click('#mode-menu [data-id="horde"]');
  await ready('__hub');
  assert.equal(await page.evaluate(() => document.pointerLockElement), null);
  await moveRight('Archive walking');
  let before = await settledCamera('Archive automatic view');
  await freeLook('Archive walking');
  const beforeArchivePad = await camera();
  await setPad(true, 0.75);
  await page.waitForTimeout(350);
  await setPad(true);
  changes(await settledCamera('Archive right stick'), beforeArchivePad, 'Archive right stick');
  pass('Archive right stick selects a persistent view without needing Aim');
  await padButton(0, 11, true);
  try {
    await page.waitForFunction(({ yaw, pitch }) => {
      const { cam } = window.__hub;
      return Math.abs(Math.atan2(Math.sin(cam.yaw - yaw), Math.cos(cam.yaw - yaw))) < 0.02
        && Math.abs(cam.pitch - pitch) < 0.02;
    }, before);
  } finally { await padButton(0, 11, false); }
  await setPad(false);
  pass('Archive R3 returns to the automatic view');
  await page.keyboard.press('KeyP');
  await menuReleased('#hub-menu', 'Archive pause');
  await page.locator('#hub-menu [data-label="Resume"]').click();
  await freeLook('Archive resume');
  await page.keyboard.press('i');
  await menuReleased('#character-inventory', 'Archive inventory');
  await page.keyboard.press('Backspace');
  await page.evaluate(() => window.__hub.open('kit'));
  await menuReleased('#station-kit', 'Archive station');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('KeyP');
  await page.waitForSelector('#hub-menu');
  await page.locator('#hub-menu [data-label="Settings"]').click();
  await menuReleased('#settings-menu', 'Archive settings');
  await page.keyboard.press('KeyP');
  await page.waitForSelector('#hub-menu');
  await page.locator('#hub-menu [data-label="Return to the title"]').click();
  await page.waitForSelector('#title-menu');
  assert.equal(await page.evaluate(() => document.pointerLockElement), null);
  pass('Archive teardown releases the mouse');

  await page.keyboard.press('Enter');
  await page.click('#main-menu [data-id="load-game"]');
  await page.click('#load-game-menu [data-id="slot-0"]');
  await page.click('#mode-menu [data-id="campaign"]');
  await page.locator('.campaign-map .bh-row').first().click();
  await page.click('#campaign-mission-start [data-id="beginning"]');
  await ready('__game');
  await page.waitForFunction(() => {
    const { sim } = window.__game;
    return !sim.choreography.active && !sim.vision.active;
  });
  await freeLook('Campaign');
  await page.keyboard.press('KeyP');
  await menuReleased('#pause-menu', 'Campaign pause');
  await page.locator('#pause-menu [data-label="Resume"]').click();
  await freeLook('Campaign resume');

  await goto({ autoplay: '', hero: 'christian', god: '', seed: '73' });
  await ready('__game');
  // Keep the opening wave out of the input fixtures. Combat framing is tested separately below.
  await page.evaluate(() => { window.__game.sim.phaseT = 120; });
  await moveRight('Horde movement');
  await freeLook('Horde melee');
  await page.keyboard.press('KeyQ');
  await page.waitForFunction(() => window.__game.sim.player.mode === 'magic');
  await freeLook('Horde with magic equipped');
  await page.mouse.move(450, 290);
  before = await settledCamera('Horde view before mouse aim');
  await page.mouse.down({ button: 'right' });
  try {
    await page.waitForFunction(() => document.pointerLockElement?.id === 'game' && window.__game.sim.player.aiming);
    const aimed = await camera();
    await drag();
    changes(await camera(), aimed, 'Horde mouse aim');
    pass('Horde mouse rotates the camera in deliberately aimed magic');
  } finally {
    await page.mouse.up({ button: 'right' });
  }
  await aimReleasedAt(before, 'Horde mouse');
  await freeLook('Horde after mouse aim');

  await page.keyboard.press('KeyP');
  await menuReleased('#pause-menu', 'Horde pause');
  await page.locator('#pause-menu [data-label="Resume"]').click();
  before = await settledCamera('Horde right stick');
  await setPad(true, 0.7);
  await page.waitForTimeout(350);
  await setPad(true);
  changes(await settledCamera('Horde controller orbit'), before, 'Horde right stick');
  pass('Horde right stick selects a persistent view before Aim');
  await setPad(true, 0, true);
  await page.waitForFunction(() => window.__game.sim.player.aiming);
  const aimed = await camera();
  await setPad(true, 0.7, true);
  await page.waitForTimeout(350);
  changes(await camera(), aimed, 'Horde stick aim');
  pass('Horde right stick rotates the camera with the Aim trigger held');
  await setPad(true, 0, true);
  const selectedAim = await settledCamera('Horde controller aim');
  await setPad(false);
  await aimReleasedAt(selectedAim, 'Horde controller', 1, true);

  await page.mouse.click(450, 290);
  await page.keyboard.down('KeyQ');
  try {
    await page.waitForFunction(() => window.__game.hud.radials.some(radial => radial.kind === 'weapon' && radial.open));
    before = await camera();
    await drag();
    await page.waitForFunction(() => window.__game.hud.radials.some(radial => radial.kind === 'weapon' && radial.sel >= 0));
    unchanged(await camera(), before, 'Horde weapon radial');
    pass('Horde weapon radial still accepts mouse selection without turning the camera');
  } finally {
    await page.keyboard.up('KeyQ');
  }

  await setPad(true);
  await setPad(true, 0, false, 1);
  const picker = page.locator('.coop-picker h2');
  await guestConfirm(() => picker.filter({ hasText: 'PLAYER 2 · PROFILE' }).waitFor());
  await guestConfirm(() => picker.filter({ hasText: 'PLAYER 2 · CHARACTER' }).waitFor());
  const firstHordeRule = picker.filter({ hasText: 'FIRST HORDE RUN' });
  await guestConfirm(() => page.waitForFunction(() => window.__game.coop || document.querySelector('.coop-picker h2')?.textContent.includes('FIRST HORDE RUN')));
  if (await firstHordeRule.isVisible()) {
    await guestConfirm(() => picker.filter({ hasText: 'CONFIRM STANDARD HORDE' }).waitFor());
    await padButton(1, 13, true);
    try { await page.locator('.coop-picker').getByText('▶ Confirm Standard Horde and join').waitFor(); }
    finally { await padButton(1, 13, false); }
    await guestConfirm(() => page.waitForFunction(() => !!window.__game.coop));
  }
  const guestBefore = await settledCamera('Horde Player 2', 2);
  const hostBefore = await camera();
  assert.deepEqual(await reticles(), [false, false, false]);
  await setPad(true, 0.7, false, 1);
  await page.waitForTimeout(350);
  await setPad(true, 0, false, 1);
  changes(await settledCamera('Horde guest orbit', 2), guestBefore, 'Horde Player 2 right stick');
  unchanged(await camera(), hostBefore, 'Horde host during guest camera input');
  pass('Horde Player 2 right stick controls only the guest view before Aim');
  await setPad(true, 0, true, 1);
  await page.waitForFunction(() => window.__game.coop?.companion.nativeCaster?.aiming);
  const guestAimed = await camera(2);
  await setPad(true, 0.7, true, 1);
  await page.waitForTimeout(350);
  changes(await camera(2), guestAimed, 'Horde Player 2 stick aim');
  unchanged(await camera(), hostBefore, 'Horde host during guest aim');
  assert.deepEqual(await reticles(), [false, false, true]);
  pass('Horde Player 2 aims independently while holding the Aim trigger');
  await setPad(true, 0, true, 1);
  const guestSelectedAim = await settledCamera('Horde guest aim', 2);
  await setPad(true, 0, false, 1);
  await aimReleasedAt(guestSelectedAim, 'Horde Player 2', 2, true);
  assert.deepEqual(await reticles(), [false, false, false]);
  pass('Split-screen displays only the aiming guest’s reticle in their viewport');

  await setPad(false, 0, false, 1);
  await setPad(false);
  await page.evaluate(() => {
    const { sim } = window.__game;
    const { x, z } = sim.playerTf;
    sim.spawnPickup('weapon', x, z, 0, 'service_pistol');
  });
  await page.waitForFunction(() => {
    const player = window.__game.sim.player;
    return player.mode === 'gun' && player.spoils[player.gunSlot]?.def.id === 'service_pistol';
  });
  await page.waitForFunction(() => window.__game.cam.firstPerson);
  await freeLook('Horde with a firearm equipped');

  await goto({ autoplay: '', hero: 'christian', god: '', seed: '73' });
  await ready('__game');
  await page.evaluate(() => { window.__game.sim.phaseT = 120; });
  const calm = await settledCamera('Horde combat fixture');
  const threats = await page.evaluate(() => {
    const { sim } = window.__game;
    const actor = sim.playerTf;
    const grid = sim.arena.grid;
    const positions = [[3.5, 4.5], [4.4, 3.6], [4.8, 5.1]];
    if (!positions.every(([x, z]) => grid.solidAt(actor.x + x, actor.z + z) === 0
      && grid.los(actor.x, actor.z, actor.x + x, actor.z + z))) throw Error('The authored Burned Wing fixture is obstructed');
    sim.phase = 'combat';
    sim.round = 1;
    sim.toSpawn = sim.spawned = positions.length;
    // Spawn actual Orc Grunts and hold their speed at zero so both viewports see the same composition.
    const entities = positions.map(([x, z]) => {
      const entity = sim.spawnEnemy('orc_grunt', actor.x + x, actor.z + z);
      sim.world.get(entity, 'enemy').speed = 0;
      return entity;
    });
    sim.world.flush();
    sim.rebuildHash();
    return entities;
  });
  await page.waitForFunction(({ distance, fov }) => {
    const { cam } = window.__game;
    return cam.dist > distance + 0.15 || cam.fov > fov + 0.8;
  }, calm);
  await settledCamera('Horde nearby enemies');
  const busy = await camera(1, threats);
  const inFrame = ({ front, x, y }) => front && x > 0.04 && x < 0.96 && y > 0.04 && y < 0.96;
  assert.ok(inFrame(busy.hero) && busy.subjects.every(inFrame), JSON.stringify({calm, busy}));
  assert.ok(busy.hero.x > calm.hero.x + 0.018, JSON.stringify({calm, busy}));
  pass(`Horde widens and biases the view toward nearby enemies (boom ${calm.distance.toFixed(2)} m → ${busy.distance.toFixed(2)} m, FOV ${calm.fov.toFixed(1)}° → ${busy.fov.toFixed(1)}°)`);

  await page.setViewportSize({ width: 760, height: 600 });
  await page.waitForFunction(() => window.__game.hud.cv.clientWidth === 760);
  await settledCamera('Horde narrower viewport');
  const narrow = await camera(1, threats);
  assert.ok(inFrame(narrow.hero) && narrow.subjects.every(inFrame), JSON.stringify({narrow}));
  pass('Horde keeps the hero and nearby enemies in frame at both tested viewport aspects');

  await setPad(true, 0, true);
  let pressureAim;
  try {
    await page.waitForFunction(() => window.__game.sim.player.aiming);
    const crowdedAim = await camera();
    await setPad(true, -0.7, true);
    await page.waitForTimeout(350);
    changes(await camera(), crowdedAim, 'Horde crowded controller aim');
    await setPad(true, 0, true);
    pressureAim = await settledCamera('Horde aimed under pressure');
  } finally {
    await setPad(false);
  }
  await aimReleasedAt(pressureAim, 'Horde under pressure', 1, true);
  await settledCamera('Horde pressure framing recovery');
  const restored = await camera(1, threats);
  assert.ok(inFrame(restored.hero) && restored.distance > pressureAim.distance + 0.7
    && Math.abs(restored.fov - narrow.fov) < 0.8, JSON.stringify({narrow, restored, pressureAim}));
  pass('Horde restores the wider combat framing at the selected angle after releasing aim');

  assert.deepEqual(errors, []);
  pass('No browser runtime errors');
  console.log(`mouse-camera smoke: ${checks} checks passed.`);
} finally {
  await browser.close();
}
