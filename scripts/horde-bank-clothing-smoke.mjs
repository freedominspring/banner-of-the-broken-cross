// Real shared build, paused-game UI and actual GPU sprites; disposable browser
// storage only. Never open the production game or touch the user's profiles.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
const base = process.argv[2] ?? 'http://127.0.0.1:5178/';
const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
const out = `screenshots/horde-bank/v${version}`; mkdirSync(out, { recursive: true });
const report = { version, checks: [], errors: [], passed: false };
const pass = s => { report.checks.push(s); console.log('PASS ' + s); };
const browser = await chromium.launch({ channel: 'msedge', headless: true,
  args: ['--use-angle=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }); page.setDefaultTimeout(180000);
  page.on('pageerror', e => report.errors.push(e.message));
  await page.goto(new URL('?hub&nointro', base).href);
  await page.waitForFunction(() => window.__hub?.sprites.ready && window.__hub.sprites.draws.length);
  await page.evaluate(() => {
    const p = window.__barbelo.profile;
    for (const [uid, name] of [['qa-leather', 'Warden Leathers'], ['qa-cloak', 'Pilgrim Cloak'], ['qa-robe', 'Copyist Robe']]) p.stash.push({ uid, name, owner: 'christian', slot: 'body', rarity: 'common', ilvl: 1, affixes: [{ id: 'hpMul', v: .1 }], level: 0, rerolls: 0 });
    p.stash.push({ uid: 'qa-natalie', name: 'Natalie Private Robe', owner: 'natalie', slot: 'body', rarity: 'common', ilvl: 1, affixes: [], level: 0, rerolls: 0 });
  });
  await page.keyboard.press('KeyI'); await page.waitForSelector('#character-inventory');
  const selectItem = uid => page.locator(`#character-inventory .inventory-tile[data-uid="${uid}"]`).click();
  await selectItem('qa-leather');
  await page.locator('[data-label="Equip Warden Leathers"]').click();
  await page.keyboard.press('Backspace');
  await page.waitForFunction(() => window.__hub.sprites.draws.some(d => d.entity === 0 && d.id.includes(':outfit:leather')));
  assert.ok(await page.evaluate(() => !window.__hub.sprites.draws.some(d => d.entity === 0 && ['accessory_pauldron', 'accessory_satchel', 'accessory_scarf', 'accessory_collar'].includes(d.id))));
  await page.screenshot({ path: out + '/archive-fitted-leathers.png' });
  pass('Archive equipment changes the actual masked body sprite, not a floating clothing icon');
  await page.evaluate(() => window.__hub.open('doors'));
  await page.locator('[data-id="go-christian"]').click();
  if (await page.locator('[data-id="horde-rule-enabled"]').isVisible()) {
    await page.locator('[data-id="horde-rule-enabled"]').click();
    await page.locator('[data-id="horde-rule-confirm-enabled"]').click();
  }
  await page.waitForFunction(() => window.__game?.sprites.ready && window.__game.sprites.draws.length);
  await page.evaluate(() => { window.__game.sim.opts.godMode = true; });
  await page.keyboard.press('KeyP');
  await page.locator('[data-label="Archive Bank · deposit / withdraw"]').click();
  await page.waitForSelector('#character-inventory');
  assert.equal(await page.locator('.bh-tab.on').textContent(), 'Archive Bank');
  assert.ok(!(await page.locator('#character-inventory').innerText()).includes('Natalie Private Robe'));
  const pausedTime = await page.evaluate(() => window.__game.sim.time);
  await page.waitForTimeout(200); assert.equal(await page.evaluate(() => window.__game.sim.time), pausedTime);
  pass('Horde pause opens the owning character’s Archive Bank and holds the match clock');
  await selectItem('qa-leather'); await page.locator('[data-id="bank-transfer-qa-leather"]').click();
  assert.ok(await page.evaluate(() => {
    const p = window.__barbelo.profile; return p.stash.filter(i => i.uid === 'qa-leather').length === 1 && !p.inventory.horde.christian.items.some(i => i.uid === 'qa-leather') && !p.equipped.christian.body;
  }));
  await selectItem('qa-cloak'); await page.locator('[data-id="bank-transfer-qa-cloak"]').click();
  await page.locator('[data-label="Inventory · equip carried gear"]').click();
  await selectItem('qa-cloak');
  await page.locator('[data-label="Equip Pilgrim Cloak"]').click();
  assert.equal(await page.evaluate(() => window.__barbelo.profile.equipped.christian.body), 'qa-cloak');
  await page.keyboard.press('Backspace'); await page.waitForSelector('#character-inventory', { state: 'detached' });
  await page.waitForFunction(() => window.__game.sprites.draws.some(d => d.id.includes(':outfit:cloak')));
  assert.ok(await page.evaluate(() => {
    const g = window.__game, body = g.sprites.draws.find(d => d.entity === g.sim.player.e && !d.jointTo);
    return body && body.sheet.tex !== g.sprites.get('christian').anims.get(body.anim).tex && g.sprites.resolution === 'lowest'
      && !g.sprites.draws.some(d => d.entity === g.sim.player.e && ['accessory_pauldron', 'accessory_satchel', 'accessory_scarf', 'accessory_collar'].includes(d.id));
  }));
  await page.screenshot({ path: out + '/horde-fitted-cloak.png' });
  pass('Deposit unequips without duplicating; withdraw then equip updates the actual Lowest-resolution animated garment');
  await page.keyboard.press('KeyI'); await page.locator('[data-tab="Archive Bank"]').click();
  await selectItem('qa-cloak'); await page.locator('[data-id="bank-transfer-qa-cloak"]').click();
  await page.evaluate(() => {
    const s = window.__game.sim;
    for (let i = s.pack.length; i < s.packMax; i++) s.pack.push({ uid: 'qa-full-' + i, name: 'Carry test ' + i, owner: 'christian', slot: 'relic', rarity: 'common', ilvl: 1, affixes: [], level: 0, rerolls: 0 });
  });
  // Reopen so the UI's authoritative live item builders rerender.
  await page.keyboard.press('Backspace'); await page.keyboard.press('KeyI'); await page.locator('[data-tab="Archive Bank"]').click();
  await page.getByRole('searchbox', { name: 'Search' }).fill('Copyist Robe');
  await selectItem('qa-robe');
  assert.match(await page.locator('[data-id="bank-transfer-qa-robe"]').getAttribute('class'), /disabled/);
  const before = await page.evaluate(() => JSON.stringify({ bank: window.__barbelo.profile.stash, carry: window.__game.sim.pack }));
  await page.locator('[data-id="bank-transfer-qa-robe"]').evaluate(el => el.click());
  assert.equal(await page.evaluate(() => JSON.stringify({ bank: window.__barbelo.profile.stash, carry: window.__game.sim.pack })), before);
  await page.setViewportSize({ width: 844, height: 390 });
  assert.ok(await page.locator('.bh-panel').evaluate(el => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; }));
  await page.screenshot({ path: out + '/bank-short-viewport.png' });
  pass('A full carry disables/rejects withdrawals without spending or destroying gear; bank fits short touch viewports');
  assert.deepEqual(report.errors, []); report.passed = true;
} finally {
  await browser.close(); writeFileSync(out + '/smoke.json', JSON.stringify(report, null, 2) + '\n');
}
