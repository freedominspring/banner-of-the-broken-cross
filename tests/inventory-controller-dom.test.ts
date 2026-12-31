import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type Page } from 'playwright';
import { rolldown } from 'rolldown';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

const A = 0, B = 1, LB = 4, RB = 5, LT = 6, RT = 7;
const UP = 12, DOWN = 13, LEFT = 14, RIGHT = 15;
const desktop = { width: 1280, height: 720, touch: false };
const landscapeTouch = { width: 580, height: 360, touch: true };
const fixtureUrl = 'https://inventory-controller.test/';

declare global {
  interface Window {
    inventoryControllerFixture: {
      open(count: number): void;
      sample(buttons: number[], axes?: [number, number]): void;
      actions: string[];
    };
  }
}

let browser: Browser;
let page: Page;
let fixtureHtml: string;

beforeAll(async () => {
  const sourcePath = (path: string) => fileURLToPath(new URL(path, import.meta.url)).replaceAll('\\', '/');
  const entry = 'inventory-controller-fixture';
  const stylesheet = '\0inventory-controller-stylesheet';
  const bundle = await rolldown({
    input: entry,
    platform: 'browser',
    plugins: [{
      name: entry,
      resolveId(id) {
        if (id === entry) return '\0' + entry;
        // The fixture loads the real CSS in the page head.
        if (id === './inventory-browser.css') return stylesheet;
      },
      load(id) {
        if (id === stylesheet) return 'export {};';
        if (id !== '\0' + entry) return;
        return [
          `export { MenuPanel } from ${JSON.stringify(sourcePath('../src/game/ui/menu.ts'))};`,
          `export { BrowserDevices } from ${JSON.stringify(sourcePath('../src/engine/input/devices.ts'))};`,
          `export { newProfile } from ${JSON.stringify(sourcePath('../src/game/meta/save.ts'))};`,
          `export { openProfileMenu } from ${JSON.stringify(sourcePath('../src/game/ui/profile-menu.ts'))};`,
          `export { InventoryBrowser } from ${JSON.stringify(sourcePath('../src/game/ui/inventory-browser.ts'))};`,
        ].join('\n');
      },
    }],
  });
  try {
    const { output } = await bundle.generate({ format: 'iife', name: 'InventoryFixture' });
    const script = output.find(file => file.type === 'chunk')?.code;
    if (!script) throw new Error('Inventory fixture could not bundle');
    const css = await readFile(sourcePath('../src/game/ui/inventory-browser.css'), 'utf8')
      + await readFile(sourcePath('../src/engine/input/touch-controls.css'), 'utf8');
    fixtureHtml = `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
      <style>${css}</style><main></main><script>${script}</script><script>
      const pad = { index: 0, id: 'Xbox Controller', connected: true, axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false, touched: false })) };
      const pads = [pad];
      Object.defineProperty(navigator, 'getGamepads', { value: () => pads });
      new InventoryFixture.BrowserDevices(document.createElement('canvas'));
      let now = performance.now(), nextFrame = 0, queue = new Map();
      window.requestAnimationFrame = callback => { queue.set(++nextFrame, callback); return nextFrame; };
      window.cancelAnimationFrame = id => queue.delete(id);
      const fixture = {
        actions: [],
        sample(buttons, axes = [0, 0]) {
          for (let i = 0; i < pad.buttons.length; i++) {
            const pressed = buttons.includes(i);
            Object.assign(pad.buttons[i], { pressed, value: pressed ? 1 : 0, touched: pressed });
          }
          pad.axes.splice(0, 2, ...axes);
          const frame = [...queue.values()];
          queue.clear();
          now += 1000 / 60;
          for (const callback of frame) callback(now);
        },
        open(count) {
          const list = n => new InventoryFixture.InventoryBrowser({
            entries: () => Array.from({ length: n }, (_, i) => ({
              item: { uid: 'gear-' + i, name: 'Item ' + i, slot: 'hands', rarity: 'common', ilvl: 1, level: 0, rerolls: 0, affixes: [] },
              equipped: false,
            })),
            summary: () => ({ title: 'Gear', text: '', actions: [] }),
            detail: ({ item }) => ({ text: item.name, actions: [
              { kind: 'button', id: 'disabled', label: 'Unavailable', disabled: true, action() { fixture.actions.push('disabled'); } },
              { kind: 'button', id: 'equip', label: 'Equip', action() { fixture.actions.push(item.uid); } },
            ] }),
            sound() {},
          });
          fixture.actions.length = 0;
          document.body.classList.toggle('barbelo-android', matchMedia('(pointer: coarse)').matches);
          const panel = new InventoryFixture.MenuPanel(document.querySelector('main'), {
            title: 'Controller inventory', wide: true,
            tabs: [
              { name: 'Inventory', items: () => [], content: list(count) },
              { name: 'Empty', items: () => [], content: list(0) },
            ],
            onBack() { panel.close(); },
          });
        },
      };
      window.inventoryControllerFixture = fixture;
      </script>`;
  } finally {
    await bundle.close();
  }
  browser = await chromium.launch({ headless: true, channel: process.platform === 'win32' ? 'msedge' : undefined });
}, 30000);

afterAll(async () => { await browser?.close(); }, 30000);
afterEach(async () => { await page?.close(); });

async function openInventory(count: number, viewport = desktop) {
  const { width, height, touch } = viewport;
  page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, reducedMotion: 'reduce' });
  await page.route(fixtureUrl + '**', route => route.request().url() === fixtureUrl
    ? route.fulfill({ contentType: 'text/html', body: fixtureHtml })
    : route.fulfill({ status: 404, body: '' }));
  await page.goto(fixtureUrl);
  await page.evaluate(n => window.inventoryControllerFixture.open(n), count);
}

const focused = () => page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.nav);
const selected = () => page.locator('.inventory-tile[aria-pressed="true"]').getAttribute('data-nav');
const tiles = () => page.locator('.inventory-tile').evaluateAll(elements => elements.map(element => (element as HTMLElement).dataset.nav));
const columns = () => page.locator('.inventory-tile').evaluateAll(elements => {
  const firstRow = elements[0].getBoundingClientRect().top;
  return elements.filter(tile => Math.abs(tile.getBoundingClientRect().top - firstRow) < 1).length;
});

async function press(button: number) {
  await page.evaluate(index => {
    window.inventoryControllerFixture.sample([index]);
    window.inventoryControllerFixture.sample([]);
  }, button);
}

describe('inventory controller navigation in the shared browser UI', () => {
  it('allows native keyboard editing and a return to the grid with gameplay listeners mounted', async () => {
    await openInventory(3);
    await page.keyboard.press('ArrowUp');
    expect(await focused()).toBe('category');
    await page.keyboard.press('ArrowDown');
    expect(await page.locator('select[data-nav=category]').inputValue()).toBe('equipped');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Shift+Tab');
    expect(await focused()).toBe('search');
    await page.keyboard.type('Item 1');
    expect(await page.locator('input').inputValue()).toBe('Item 1');
    expect(await tiles()).toEqual(['item-gear-1']);
    await page.keyboard.press('Enter');
    expect(await focused()).toBe('item-gear-1');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('e');
    expect(await page.locator('.bh-tab.on').textContent()).toBe('Empty');
  });

  it('keeps a guest profile on the guest pad and scrolls through informational and locked rows', async () => {
    await openInventory(2, landscapeTouch);
    await page.evaluate(() => {
      const ui = (window as any).InventoryFixture;
      const profile = ui.newProfile(1);
      profile.stash = Array.from({ length: 12 }, (_, i) => ({
        uid: 'test-' + i, name: 'Shared gloves ' + i, slot: 'hands', rarity: 'common', ilvl: 1, level: 0, rerolls: 0, affixes: [],
      }));
      const pads = navigator.getGamepads() as Gamepad[], pad = pads[0];
      const host = { ...pad, index: 0, buttons: pad.buttons.map(b => ({ ...b })) };
      Object.assign(pad, { index: 1 });
      pads.unshift(host);
      ui.openProfileMenu(document.querySelector('main'), profile, () => {}, () => {}, () => {}, 'christian', undefined,
        { padIndex: () => 1, ownerLabel: 'P2 · Slot 2' });
      host.buttons[5].pressed = true;
      window.inventoryControllerFixture.sample([]);
      host.buttons[5].pressed = false;
      window.inventoryControllerFixture.sample([]);
    });
    expect(await page.locator('.bh-title').textContent()).toContain('P2 · Slot 2');
    expect(await page.locator('.bh-tab.on').textContent()).toBe('Profile Level');
    const tabVisible = () => page.locator('.bh-tab.on').evaluate(tab => {
      const bounds = tab.getBoundingClientRect(), strip = tab.parentElement!.getBoundingClientRect();
      return bounds.left >= strip.left - 1 && bounds.right <= strip.right + 1;
    });
    expect(await tabVisible()).toBe(true);
    await press(LB);
    expect(await page.locator('.bh-tab.on').textContent()).toBe('Ownership & Currency');
    expect(await tabVisible()).toBe(true);
    await press(RB);
    expect(await tabVisible()).toBe(true);
    await press(RB);
    expect(await page.locator('.bh-tab.on').textContent()).toBe('Shared Inventory');
    expect(await page.locator('.bh-foot').textContent()).toContain('Scroll');
    await press(RT);
    expect(await page.locator('.bh-body').evaluate(e => e.scrollTop)).toBeGreaterThan(0);
    await press(LT);
    for (let i = 0; i < 12; i++) await press(DOWN);
    expect(await page.locator('.bh-body').evaluate(e => e.scrollTop)).toBeGreaterThan(0);
    await press(RB);
    await press(DOWN);
    await press(DOWN);
    expect(await page.locator('.bh-row.sel').getAttribute('aria-disabled')).toBe('true');
  });

  it.each([
    { label: 'Windows-sized', viewport: desktop },
    { label: 'touch landscape', viewport: landscapeTouch },
  ])('moves once per poll and reaches the short final row at $label size', async ({ viewport }) => {
    await openInventory(24, viewport);
    const firstRow = await columns();
    expect(firstRow).toBeGreaterThan(2);
    await page.evaluate(count => window.inventoryControllerFixture.open(count), firstRow + 2);
    const all = await tiles();
    expect(await focused()).toBe(all[0]);
    expect(await selected()).toBe(all[0]);

    await page.evaluate(right => {
      window.inventoryControllerFixture.sample([right], [0, .9]);
      window.inventoryControllerFixture.sample([]);
    }, RIGHT);
    expect([all[1], all[firstRow]]).toContain(await focused());

    await page.evaluate(count => window.inventoryControllerFixture.open(count), firstRow + 2);
    for (let i = 1; i < firstRow; i++) await press(RIGHT);
    expect(await focused()).toBe(all[firstRow - 1]);
    await press(DOWN);
    expect(await focused()).toBe(all[firstRow + 1]);
    expect(await selected()).toBe(all[firstRow + 1]);
    expect(await page.locator('.inventory-tile:focus').evaluate(tile => {
      const bounds = tile.getBoundingClientRect(), scroll = tile.closest('.bh-body')!.getBoundingClientRect();
      return bounds.top < scroll.bottom && bounds.bottom > scroll.top;
    })).toBe(true);
  });

  it('enters enabled item actions, returns to the item with Back, and confirms once per press', async () => {
    await openInventory(3);
    const item = await selected();
    expect(await focused()).toBe(item);
    await press(A);
    expect(await focused()).toBe('action-equip');
    expect(await page.evaluate(() => window.inventoryControllerFixture.actions)).toEqual([]);
    await press(B);
    expect(await focused()).toBe(item);

    await press(A);
    await page.evaluate(confirm => {
      for (let i = 0; i < 5; i++) window.inventoryControllerFixture.sample([confirm]);
      window.inventoryControllerFixture.sample([]);
    }, A);
    expect(await page.evaluate(() => window.inventoryControllerFixture.actions)).toEqual([item?.replace(/^item-/, '')]);
    await press(B);
    expect(await focused()).toBe(item);
    await press(B);
    expect(await page.locator('.inventory-browser').count()).toBe(0);
  });

  it('uses triggers for pages and shoulders for tabs with a reachable empty-inventory focus', async () => {
    await openInventory(30, landscapeTouch);
    await press(RT);
    expect(await page.locator('.inventory-pages').innerText()).toContain('Page 2 of 2');
    const pageTwoTile = await selected();
    expect(await focused()).toBe(pageTwoTile);

    await press(RB);
    expect(await page.locator('.bh-tab.on').textContent()).toBe('Empty');
    expect(await page.locator('.inventory-tile').count()).toBe(0);
    expect(await page.evaluate(() => !!document.activeElement?.closest('.inventory-browser'))).toBe(true);
    await press(RT);
    expect(await page.locator('.bh-tab.on').textContent()).toBe('Empty');
    await press(LB);
    expect(await page.locator('.bh-tab.on').textContent()).toBe('Inventory');
    expect(await selected()).toBe(pageTwoTile);
    await press(LT);
    expect(await page.locator('.inventory-pages').innerText()).toContain('Page 1 of 2');
  });

  it('changes a focused filter in either direction and lets A or B leave adjustment', async () => {
    await openInventory(4, landscapeTouch);
    const category = page.locator('select[data-nav="category"]');
    await category.focus();
    const original = await category.inputValue();
    await press(A);
    expect(await category.inputValue()).toBe(original);
    await press(RIGHT);
    expect(await category.inputValue()).not.toBe(original);
    expect(await page.locator('.inventory-tile').count()).toBe(0);
    await press(LEFT);
    expect(await category.inputValue()).toBe(original);
    await press(DOWN);
    const changed = await category.inputValue();
    expect(changed).not.toBe(original);
    await press(B);
    expect(await category.inputValue()).toBe(changed);
    expect(await page.locator('.inventory-browser').count()).toBe(1);

    await category.focus();
    await press(A);
    await press(UP);
    expect(await category.inputValue()).toBe(original);
    await press(A);
    await press(RIGHT);
    expect(await category.inputValue()).toBe(original);
  });
});
