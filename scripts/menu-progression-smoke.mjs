// Real keyboard/controller menu regression with disposable saves only.
// Run against Vite or a production preview: node scripts/menu-progression-smoke.mjs [url]
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
const base = process.argv[2] ?? 'http://127.0.0.1:5178/';
const out = 'screenshots/menu-progression'; mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, channel: process.platform === 'win32' ? 'msedge' : undefined,
  args: ['--use-angle=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let checks = 0; const errors = []; const pass = name => { checks++; console.log('PASS ' + name); };
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' }); page.setDefaultTimeout(60000);
  page.on('pageerror', e => { errors.push(e.message); console.error('BROWSER ERROR', e.message); });
  await page.addInitScript(() => {
    const pad = { id: 'Xbox Wireless Controller', connected: true, index: 0, axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false, touched: false })) };
    window.__menuPad = { pad, on: false }; navigator.getGamepads = () => [window.__menuPad.on ? pad : null];
  });
  const target = flags => { const u = new URL(base); u.search = new URLSearchParams({ nointro: '', rs: '.25', ...flags }); return u.href; };
  const count = () => page.locator('.menu, #map-overlay, .coop-picker').count();
  const one = async id => { await page.waitForSelector(id); assert.equal(await count(), 1); };
  const none = async () => { await page.waitForFunction(() => !document.querySelector('.menu, #map-overlay, .coop-picker')); };
  const equip = async name => {
    await page.locator('.inventory-tile').filter({ hasText: name }).click();
    await page.locator(`[data-label="Equip ${name}"]`).click();
    assert.equal(await page.locator('.inventory-tile[aria-pressed="true"] strong').textContent(), name);
  };
  const closeAfterEquip = async () => {
    // Back leaves the item actions first, then dismisses the inventory.
    await page.keyboard.press('Backspace'); await one('#character-inventory');
    assert.equal(await page.locator('.inventory-tile:focus').getAttribute('aria-pressed'), 'true');
    await page.keyboard.press('Backspace'); await none();
  };
  const ready = async key => {
    await page.waitForFunction(key => !!window[key], key);
    await page.evaluate(key => {
      // Software GL can monopolize the CPU. Draw the actual world once the
      // sprites are ready and reuse that frame behind a paused DOM menu.
      // Keep input, simulation, sprite loading and the UI frame loop live.
      const g = window[key], render = g.renderer.render.bind(g.renderer);
      let drawn = false;
      g.renderer.render = (...args) => {
        if (!g.sprites.ready || (drawn && (g.menuOpen || g.paused))) return;
        const result = render(...args);
        drawn = true;
        return result;
      };
    }, key);
    await page.waitForFunction(key => window[key]?.sprites.ready && window[key].sprites.draws.length > 0, key, { timeout: 240000 });
  };
  const tapPad = async (index, observed) => {
    await page.evaluate(i => { window.__menuPad.on = true; Object.assign(window.__menuPad.pad.buttons[i], { value: 1, pressed: true }); }, index);
    await observed();
    await page.evaluate(i => Object.assign(window.__menuPad.pad.buttons[i], { value: 0, pressed: false }), index);
    // Sample the release for several actual frames, not a wall-clock pulse
    // that a slow software-GPU frame might miss altogether.
    await page.evaluate(() => new Promise(resolve => { let n = 0; const frame = () => ++n === 4 ? resolve() : requestAnimationFrame(frame); requestAnimationFrame(frame); }));
  };
  await page.goto(target({})); await one('#title-menu'); await page.keyboard.press('Escape'); await one('#title-menu');
  pass('Escape does not navigate the title');
  await page.evaluate(() => {
    // Partial save fixtures go through the actual migration on the next load.
    // No source-only module import; the same checks cover the shipped build.
    const p = { version: 4, created: Date.now(), profileId: 'menu-qa-profile', rank: 8, silver: 1500, stash: [],
      heroes: { christian: { level: 5, marks: 8, attributePoints: 2, silver: 37 }, natalie: { silver: 90 } } };
    const item = (uid, name, owner) => ({ uid, name, owner, slot: 'hands', rarity: 'common', ilvl: 5, affixes: [], level: 0, rerolls: 0 });
    p.stash.push(item('c-item', 'Christian Test Gloves', 'christian'), item('n-item', 'Natalie Test Gloves', 'natalie'), item('shared-item', 'Shared Test Gloves'));
    localStorage.setItem('barbelo.profile', JSON.stringify(p));
  });
  await page.goto(target({ hub: '' })); await ready('__hub');
  for (let i = 0; i < 6; i++) { await page.keyboard.press('KeyP'); await one('#hub-menu'); await page.keyboard.press('KeyP'); await none(); }
  pass('Hub pause repeated open/close never stacks');
  await page.keyboard.press('KeyO'); await one('#character-inventory'); assert.equal(await page.locator('.bh-tab.on').textContent(), 'Spellbook');
  assert.ok((await page.locator('.character-summary').textContent()).includes('37 Horde Silver'));
  await page.screenshot({ path: `${out}/spellbook.png`, animations: 'disabled' }); await page.keyboard.press('Backspace'); await none();
  await page.keyboard.press('KeyL'); await one('#profile-menu'); assert.ok((await page.locator('.profile-summary').textContent()).includes('1,500 Gold'));
  await page.locator('[data-tab="Shared Inventory"]').click(); const shared = await page.locator('#profile-menu .bh-body').textContent();
  assert.ok(shared.includes('Shared Test Gloves')); assert.ok(!shared.includes('Christian Test Gloves') && !shared.includes('Natalie Test Gloves'));
  assert.ok(shared.includes('Owner: Player Profile'));
  await page.screenshot({ path: `${out}/profile-inventory.png`, animations: 'disabled' });
  await page.locator('[data-tab="Ownership & Currency"]').click();
  assert.ok((await page.locator('#profile-menu .bh-body').textContent()).includes('FROM Christian Ehrlichman · 37 Silver'));
  await page.locator('[data-label="Silver source character"]').click();
  await page.locator('[data-label="Silver source character"]').click();
  assert.ok((await page.locator('#profile-menu .bh-body').textContent()).includes('FROM Natalie Gabler · 90 Silver'));
  await page.locator('[data-id="silver-exchange-10"]').click();
  assert.deepEqual(await page.evaluate(() => ({ christian: window.__barbelo.profile.heroes.christian.silver, natalie: window.__barbelo.profile.heroes.natalie.silver, gold: window.__barbelo.profile.silver })), { christian: 37, natalie: 80, gold: 1510 });
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('barbelo.profile')).heroes.natalie.silver), 80);
  assert.ok((await page.locator('#profile-menu .bh-body').textContent()).includes('Saved: Natalie Gabler paid 10 Silver'));
  await page.screenshot({ path: `${out}/ownership-exchange.png`, animations: 'disabled' });
  await page.keyboard.press('Backspace'); await none();
  pass('Profile Gold and shared inventory are distinct from character Silver/gear');
  pass('Profile source selector exchanges only the named purse, with saved receipt and no character switch');
  await page.evaluate(() => window.__hub.open('kit')); await one('#station-kit'); await page.locator('[data-tab="Stash"]').click();
  const ledger = await page.locator('#station-kit .bh-body').textContent();
  assert.ok(ledger.includes('unlimited Archive bank') && ledger.includes('Owner: Christian Ehrlichman') && !ledger.includes('Natalie Test Gloves') && ledger.includes('Owner: Player Profile'));
  await page.locator('[data-id="withdraw-c-item"]').click(); await page.locator('[data-id="withdraw-shared-item"]').click();
  await page.locator('[data-tab="Horde carry"]').click();
  assert.ok((await page.locator('#station-kit .bh-body').textContent()).includes('2 / 1070 carried items'));
  assert.deepEqual(await page.evaluate(() => ({ bank: window.__barbelo.profile.stash.map(i => i.uid), carry: window.__barbelo.profile.inventory.horde.christian.items.map(i => ({ uid: i.uid, owner: i.owner })) })),
    { bank: ['n-item'], carry: [{ uid: 'c-item', owner: 'christian' }, { uid: 'shared-item', owner: 'christian' }] });
  await page.keyboard.press('Backspace'); await none();
  await page.evaluate(() => window.__hub.open('exchange')); await one('#station-exchange'); await page.locator('[data-tab="Sell"]').click();
  assert.ok((await page.locator('#station-exchange .bh-body').textContent()).includes('Archive sales pay this Player Profile in Gold'));
  await page.keyboard.press('Backspace'); await none(); pass('Unlimited per-hero bank moves legacy possessions into counted carry without cloning');
  await page.evaluate(() => window.__hub.open('doors')); await one('#station-doors'); await page.locator('[data-id="go-christian"]').click();
  if (await page.locator('[data-id="horde-rule-enabled"]').isVisible()) {
    await page.locator('[data-id="horde-rule-enabled"]').click();
    await page.locator('[data-id="horde-rule-confirm-enabled"]').click();
  }
  await ready('__game');
  await page.evaluate(() => { window.__game.sim.opts.godMode = true; });
  await page.keyboard.press('KeyP'); await one('#pause-menu'); await page.locator('[data-label="Horde Field Guide"]').click(); await one('#horde-guide');
  for (let i = 0; i < 6; i++) { await page.keyboard.press('Backspace'); await one('#pause-menu'); await page.locator('[data-label="Horde Field Guide"]').click(); await one('#horde-guide'); }
  await page.keyboard.press('Backspace'); await one('#pause-menu'); await page.keyboard.press('Backspace'); await none();
  assert.equal(await page.evaluate(() => window.__game.paused), false); pass('Guide → Pause → Resume disposes every former panel');
  await page.keyboard.press('KeyM'); await one('#map-overlay'); await page.keyboard.press('KeyI'); await one('#map-overlay');
  await page.keyboard.press('Escape'); await one('#map-overlay'); await page.keyboard.press('KeyP'); await none();
  assert.equal(await page.evaluate(() => window.__game.paused), false); pass('Map blocks extra menus; P closes it without reopening pause');
  await tapPad(9, () => one('#pause-menu')); await tapPad(9, none); await page.waitForTimeout(400); assert.equal(await count(), 0);
  pass('Fresh controller Start closes pause without an immediate reopen');
  await page.keyboard.press('KeyI'); await one('#character-inventory'); const body = await page.locator('#character-inventory .bh-body').textContent();
  assert.ok(body.includes('Christian Test Gloves') && body.includes('Shared Test Gloves') && !body.includes('Natalie Test Gloves'));
  assert.ok(body.includes('Owner: Christian Ehrlichman') && body.includes('2 / 1,070 carried items'));
  const time = await page.evaluate(() => window.__game.sim.time); await page.waitForTimeout(300); assert.equal(await page.evaluate(() => window.__game.sim.time), time);
  await equip('Christian Test Gloves');
  assert.equal(await page.evaluate(() => window.__barbelo.profile.equipped.christian.hands), 'c-item');
  pass('Gameplay inventory pauses simulation and respects character ownership');
  await page.locator('[data-tab="Spellbook"]').click(); await page.locator('[data-id="spell-main-christian:alternate"]').click();
  assert.equal(await page.evaluate(() => window.__game.sim.opts.combatLoadout.spells.main), 'christian:alternate');
  await page.locator('[data-tab="Combat Moves"]').click(); await page.locator('[data-id="move-buy-christian:heavy"]').click();
  await page.locator('[data-id="move-equip-christian:heavy"]').click();
  assert.deepEqual(await page.evaluate(() => ({ marks: window.__barbelo.profile.heroes.christian.marks, move: window.__game.sim.opts.combatLoadout.move })), { marks: 7, move: 'christian:heavy' });
  pass('Spell assignments and purchased combat techniques save and apply live');
  await page.locator('[data-tab="Character Level / Training"]').click(); await page.locator('[data-label^="Vitality"]').click();
  assert.deepEqual(await page.evaluate(() => ({ points: window.__barbelo.profile.heroes.christian.attributePoints, hp: window.__game.sim.opts.heroAttributes.hp })), { points: 1, hp: 1 });
  await page.screenshot({ path: `${out}/training.png`, animations: 'disabled' }); pass('Earned attribute spending saves and applies in the current match');
  await page.locator('[data-tab="Purse / Shop"]').click(); await page.locator('[data-id="silver-exchange-10"]').click();
  assert.deepEqual(await page.evaluate(() => ({ silver: window.__barbelo.profile.heroes.christian.silver, gold: window.__barbelo.profile.silver })), { silver: 27, gold: 1520 });
  assert.ok((await page.locator('#character-inventory .bh-body').textContent()).includes('Saved: Christian Ehrlichman paid 10 Silver'));
  pass('Silver-to-Gold exchange charges only this character');
  await page.keyboard.press('Backspace'); await none(); await page.keyboard.press('KeyL'); await one('#profile-menu');
  await page.locator('[data-tab="Wardens’ Arts"]').click(); await page.locator('[data-label="Learn · Parry Discipline I · 400 Gold"]').click();
  assert.deepEqual(await page.evaluate(() => ({ gold: window.__barbelo.profile.silver, silver: window.__barbelo.profile.heroes.christian.silver, learned: window.__barbelo.profile.arts.includes('art_parry1') })), { gold: 1120, silver: 27, learned: true });
  await page.keyboard.press('Backspace'); await none(); pass('Profile Arts purchase uses Gold and refreshes the live loadout');
  for (const size of [{ width: 960, height: 600 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(size); await page.keyboard.press('KeyO'); await one('#character-inventory');
    assert.ok(await page.locator('.bh-panel').evaluate(el => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; }));
    await page.screenshot({ path: `${out}/spellbook-${size.width}.png`, animations: 'disabled' }); await page.keyboard.press('Backspace'); await none();
    await page.keyboard.press('KeyL'); await one('#profile-menu'); await page.locator('[data-tab="Ownership & Currency"]').click();
    assert.ok(await page.locator('.bh-panel').evaluate(el => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; }));
    assert.ok(await page.locator('[data-id="silver-exchange-10"]').isVisible());
    assert.ok(await page.locator('[data-label="Silver source character"] .l').evaluate(el => el.getBoundingClientRect().width > 80 && el.getBoundingClientRect().height < 70));
    assert.ok(await page.locator('#profile-menu .bh-body').evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    await page.screenshot({ path: `${out}/ownership-${size.width}.png`, animations: 'disabled' }); await page.keyboard.press('Backspace'); await none();
  }
  pass('Character menus fit narrow and short viewports');
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.evaluate(() => { const s = window.__game.sim; s.phase = 'intermission'; s.phaseT = 10000; Object.assign(s.playerTf, { x: 10, px: 10, z: -8, pz: -8 }); });
  await page.keyboard.press('KeyI'); await one('#character-inventory'); await page.locator('[data-tab="Purse / Shop"]').click();
  await page.locator('[data-label="Buy Reinforced Work Wraps · 20 Silver"]').click();
  assert.equal(await page.evaluate(() => window.__barbelo.profile.heroes.christian.silver), 7);
  await page.locator('[data-tab="Inventory"]').click(); await equip('Reinforced Work Wraps');
  const purchased = await page.evaluate(() => window.__game.sim.pack.find(i => i.name === 'Reinforced Work Wraps').uid);
  assert.equal(await page.evaluate(() => window.__game.sim.pack.length), 3);
  assert.equal(await page.evaluate(() => window.__barbelo.profile.equipped.christian.hands), purchased);
  pass('Real Horde quartermaster pays the earning hero and equipped purchases remain counted in carry');
  await closeAfterEquip();
  await page.evaluate(() => { const s = window.__game.sim; window.__barbelo.profile.heroes.christian.silver = 100; for (let i = s.pack.length; i < s.packMax; i++) s.bankLoot({ uid: `smoke-found-${i}`, name: `Found ${i}`, owner: 'christian', slot: 'body', rarity: 'common', ilvl: 1, affixes: [], level: 0, rerolls: 0 }); s.bankLoot({ uid: 'smoke-overflow', name: 'Full carry drop', owner: 'christian', slot: 'body', rarity: 'common', ilvl: 1, affixes: [], level: 0, rerolls: 0 }); });
  await page.keyboard.press('KeyI'); await one('#character-inventory'); await page.locator('[data-tab="Purse / Shop"]').click();
  assert.ok((await page.locator('[data-label="Buy Reinforced Work Wraps · 20 Silver"]').getAttribute('class')).includes('disabled'));
  assert.equal(await page.evaluate(() => window.__barbelo.profile.heroes.christian.silver), 100);
  const bounded = await page.evaluate(() => { const s = window.__game.sim; return { count: s.pack.length, salvage: s.salvaged, ground: s.world.query('pickup').filter(e => s.world.get(e, 'pickup').item?.uid === 'smoke-overflow').length }; });
  assert.deepEqual(bounded, { count: 1070, salvage: 0, ground: 1 });
  await page.keyboard.press('Backspace'); await none();
  await page.evaluate(() => window.__game.sim.finish('dead')); await one('#results');
  const banked = await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('barbelo.profile')); return { bank: p.stash.map(i => i.uid).sort(), carry: p.inventory.horde, receipts: p.inventory.receipts, equipped: p.equipped.christian.hands }; });
  assert.equal(banked.bank.length, 1071); assert.equal(new Set(banked.bank).size, 1071); assert.deepEqual(banked.carry, {}); assert.equal(banked.equipped, purchased);
  await page.evaluate(() => window.__game.sim.finish('dead'));
  assert.deepEqual(await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('barbelo.profile')); return { bank: p.stash.map(i => i.uid).sort(), carry: p.inventory.horde, receipts: p.inventory.receipts, equipped: p.equipped.christian.hands }; }), banked);
  pass('Full carry leaves its owner’s drop in the world; death banks the full rank-eight carry and equipped gear exactly once');
  // Reload via real access menus; this script owns an isolated Playwright
  // context and its disposable slot zero, never the desktop user's saves.
  async function loadCampaign(start) {
    await page.goto(target({})); await one('#title-menu'); await page.keyboard.press('Enter');
    await page.locator('[data-id="load-game"]').click(); await page.locator('[data-id="slot-0"]').click(); await page.locator('[data-id="campaign"]').click();
    await page.locator('[data-id="mission-1"]').click(); await page.locator(`#campaign-mission-start [data-id="${start}"]`).click(); await ready('__game');
  }
  await loadCampaign('beginning');
  await page.evaluate(() => { const p = window.__game.sim.rewards.profile; p.inventory.campaign.bard.silver = 50; });
  const unrelated = await page.evaluate(() => ({ gold: window.__barbelo.profile.silver, horde: window.__barbelo.profile.heroes.bard.silver, bank: window.__barbelo.profile.stash.map(i => i.uid).sort() }));
  await page.keyboard.press('KeyI'); await one('#character-inventory'); await page.locator('[data-tab="Purse / Shop"]').click();
  assert.equal(await page.locator('[data-id="silver-exchange-10"]').count(), 0);
  await page.locator('[data-label="Buy Reinforced Work Wraps · 20 Silver"]').click(); await page.locator('[data-tab="Inventory"]').click();
  await equip('Reinforced Work Wraps');
  assert.equal(await page.locator('.inventory-tile').filter({ hasText: 'Christian Test Gloves' }).count(), 0);
  assert.deepEqual(await page.evaluate(() => ({ gold: window.__barbelo.profile.silver, horde: window.__barbelo.profile.heroes.bard.silver, bank: window.__barbelo.profile.stash.map(i => i.uid).sort() })), unrelated);
  await closeAfterEquip();
  const checkpoint = await page.evaluate(() => { const s = window.__game.sim; s.advanceStory(); s.saveCheckpoint(); const p = s.rewards.profile; return { scene: s.storySceneIndex, beat: s.storyBeatIndex, equipped: p.inventory.campaign.bard.equipped.hands, silver: p.inventory.campaign.bard.silver }; });
  await loadCampaign('continue');
  assert.deepEqual(await page.evaluate(() => { const s = window.__game.sim, p = s.rewards.profile; return { scene: s.storySceneIndex, beat: s.storyBeatIndex, equipped: p.inventory.campaign.bard.equipped.hands, silver: p.inventory.campaign.bard.silver }; }), checkpoint);
  assert.deepEqual(await page.evaluate(() => window.__barbelo.profile.stash.map(i => i.uid).sort()), unrelated.bank);
  pass('Real Campaign purchases isolate story Silver/gear and checkpoint Continue restores the authored loadout without importing the Horde bank');
  assert.deepEqual(errors, []); pass('No runtime errors'); console.log(`menu-progression smoke: ${checks} checks passed.`);
} finally { await browser.close(); }
