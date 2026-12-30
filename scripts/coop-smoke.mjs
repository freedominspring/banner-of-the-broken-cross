import { chromium } from 'playwright';

const url = process.argv[2] ?? 'http://127.0.0.1:5174/';
let browser;
const check = (name, pass) => { if (!pass) throw new Error(name); console.log(`PASS ${name}`); };
let activePage;
const diagnostics = [];
try {
  for (const companions of process.argv[3] !== undefined ? [process.argv[3]] : ['', 'natalie', 'natalie,wayward']) {
    // Release software-WebGL resources between parties instead of accumulating
    // large sprite textures in the same graphics process across twelve joins.
    browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined,
      args: ['--use-angle=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
    const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
    activePage = page;
    page.setDefaultTimeout(60000);
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') diagnostics.push(message.text()); });
    await page.addInitScript(() => {
      const makePad = index => ({ id: 'Xbox Wireless Controller (STANDARD GAMEPAD)', index, connected: true,
        mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) });
      const first = makePad(0), second = makePad(1);
      window.__coopPads = { second: true, set(button, value) { second.buttons[button] = { pressed: value > .5, touched: value > 0, value }; } };
      navigator.getGamepads = () => [first, window.__coopPads.second ? second : null, null, null];
    });
    const frames = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const release = async () => { await page.evaluate(() => { window.__coopPads.set(0, 0); window.__coopPads.set(1, 0); }); await frames(); };
    const pressA = () => page.evaluate(() => window.__coopPads.set(0, 1));
    const openPicker = async () => { await release(); await pressA(); await page.waitForSelector('.coop-picker'); await release(); };
    await page.goto(`${url}?autoplay&god&rs=.5&companions=${companions}`);
    await page.waitForFunction(() => !!window.__game?.sim?.floors);
    await page.evaluate(() => { window.__game.sim.phaseT = 3600; });
    const initial = await page.evaluate(() => window.__game.sim.companions.map(c => ({ e: c.e, slot: c.slot })));
    const partySize = Math.max(1, initial.length);
    await openPicker(); await page.evaluate(() => window.__coopPads.set(1, 1));
    await page.waitForSelector('.coop-picker', { state: 'detached' }); await release();
    check(`${initial.length} AI: cancelling join leaves party unchanged`, await page.evaluate(n => window.__game.sim.companions.length === n && !window.__game.coop, initial.length));
    await openPicker(); await page.evaluate(() => { window.__coopPads.second = false; });
    await page.waitForFunction(() => !document.querySelector('.coop-picker') && !window.__game.paused);
    check(`${initial.length} AI: disconnect during picker cancels safely`, await page.evaluate(n => window.__game.sim.companions.length === n, initial.length));
    await page.evaluate(() => { window.__coopPads.second = true; });
    let reservedSlot;
    for (let cycle = 0; cycle < 4; cycle++) {
      await openPicker(); await pressA();
      await page.waitForFunction(() => document.querySelector('.coop-picker h2')?.textContent.includes('CHARACTER'));
      await release(); await pressA();
      const firstHorde = page.locator('.coop-picker h2').filter({ hasText: 'FIRST HORDE RUN' });
      await page.waitForFunction(() => window.__game.coop || document.querySelector('.coop-picker h2')?.textContent.includes('FIRST HORDE RUN'));
      if (await firstHorde.isVisible()) {
        await release(); await pressA(); await page.getByRole('heading', { name: 'CONFIRM STANDARD HORDE' }).waitFor();
        await release(); await page.evaluate(() => window.__coopPads.set(13, 1));
        await page.getByText('▶ Confirm Standard Horde and join').waitFor();
        await page.evaluate(() => window.__coopPads.set(13, 0)); await pressA();
      }
      await page.waitForFunction(() => !!window.__game.coop); await release();
      const state = await page.evaluate(() => { const s = window.__game.sim; return {
        slot: window.__game.coop.slot, companions: s.companions.map(c => ({ e: c.e, slot: c.slot, human: c.human })),
        actors: s.world.query('actor').filter(e => s.world.get(e, 'actor').team === 0).length,
      }; });
      reservedSlot ??= state.slot;
      check(`${initial.length} AI: split-screen Horde has no Campaign objective guidance`, await page.evaluate(() => { const h = window.__game.hud; return !h.objectiveGuidance && !h.objectiveViews && h.cv.dataset.objective === '' && h.cv.dataset.routePoints === '0'; }));
      check(`${initial.length} AI: join ${cycle + 1} occupies one stable companion slot`, state.slot === reservedSlot
        && state.companions.length === partySize && state.companions.filter(c => c.human).length === 1
        && state.actors === partySize + 1 && state.companions.every((c, i) => c.slot === i)
        && (initial.length < 2 || state.companions[1].e === initial[1].e));
      await page.evaluate(() => { window.__coopPads.second = false; });
      await page.waitForFunction(() => !window.__game.coop);
      check(`${initial.length} AI: disconnect ${cycle + 1} returns same body to AI without spawning`, await page.evaluate(n =>
        window.__game.sim.companions.length === n && window.__game.sim.companions.every(c => !c.human), partySize));
      await page.evaluate(() => { window.__coopPads.second = true; });
    }
    check(`${initial.length} AI: no runtime errors`, errors.length === 0);
    await browser.close(); browser = undefined;
  }
} catch (error) {
  console.log('DIAGNOSTIC', diagnostics, await activePage?.evaluate(() => ({
    url: location.href, game: !!window.__game, body: document.body.textContent.slice(-1500),
    companions: window.__game?.sim.companions.map(c => ({ hero: c.hero, slot: c.slot, human: c.human })),
  })).catch(() => null));
  throw error;
} finally { await browser?.close(); }
