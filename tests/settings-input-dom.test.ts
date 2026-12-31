import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright';
import { rolldown } from 'rolldown';
import { fileURLToPath } from 'node:url';

let browser: Browser;
let page: Page;
let settingsScript: string;

beforeAll(async () => {
  const input = fileURLToPath(new URL('../src/game/ui/settings.ts', import.meta.url));
  const bundle = await rolldown({ input, platform: 'browser' });
  try {
    const { output } = await bundle.generate({ format: 'iife', name: 'Settings' });
    const chunk = output.find(file => file.type === 'chunk');
    if (!chunk || chunk.type !== 'chunk') throw new Error('Settings fixture could not bundle');
    settingsScript = chunk.code;
  } finally {
    await bundle.close();
  }
  browser = await chromium.launch({ headless: true, channel: process.platform === 'win32' ? 'msedge' : undefined });
}, 30000);

afterAll(async () => { await browser?.close(); });

beforeEach(async () => {
  page = await browser.newPage({ viewport: { width: 700, height: 390 }, hasTouch: true });
  await page.route('**/settings-input-fixture', route => route.fulfill({ contentType: 'text/html', body: `<!doctype html>
    <main></main><script>${settingsScript}</script><script>
    const pad = { index: 0, id: 'Xbox controller', connected: true, axes: [0, 0], buttons: Array.from({length: 17}, () => ({pressed: false})) };
    let pads = [pad];
    Object.defineProperty(navigator, 'getGamepads', { value: () => pads });
    const devices = { capture: null };
    window.addEventListener('keydown', event => {
      if (devices.capture) { event.preventDefault(); devices.capture(event.code, null); }
      else if (event.code === 'Tab' || event.code === 'Space') event.preventDefault();
    });
    window.addEventListener('mousedown', event => {
      if (devices.capture) { event.preventDefault(); devices.capture(null, event.button); }
    });
    const opts = Settings.defaultOptions();
    Settings.openSettings(document.querySelector('main'), { opts, devices, audio: { play() {} }, onClose() {}, apply() {} });
    window.fixture = { opts, setButton(index, pressed) { pad.buttons[index].pressed = pressed; }, disconnect() { pads = []; } };
    </script>` }));
  await page.goto('https://settings-input.test/settings-input-fixture');
});

afterEach(async () => { await page?.close(); });

describe('Settings with touch, keyboard and a simulated controller', () => {
  it('lets the controller cancel a keyboard assignment and rejects reserved shortcuts', async () => {
    await page.getByRole('button', { name: 'Keyboard', exact: true }).tap();
    const binding = page.getByRole('button', { name: /^Rebind Dodge/ });
    const original = await binding.getAttribute('aria-label');
    await binding.tap();
    await page.evaluate(() => (window as any).fixture.setButton(1, true));
    await page.getByRole('button', { name: 'Cancel rebinding' }).waitFor({ state: 'detached', timeout: 3000 });
    await page.evaluate(() => (window as any).fixture.setButton(1, false));
    await binding.tap();
    await page.keyboard.press('i');
    expect(await binding.getAttribute('aria-label')).toBe(original);
    expect(await page.locator('.bh-foot').textContent()).toContain('reserved');
  });

  it('adjusts a labeled setting in both directions and preserves keyboard focus', async () => {
    await page.getByRole('button', { name: 'Controls', exact: true }).tap();
    const decrease = page.getByRole('button', { name: /^Decrease Mouse sensitivity/ });
    const increase = page.getByRole('button', { name: /^Increase Mouse sensitivity/ });
    const sensitivity = () => page.evaluate(() => (window as any).fixture.opts.input.mouseSens as number);
    const original = await sensitivity();
    await decrease.tap();
    expect(await sensitivity()).toBeCloseTo(original - .25);
    expect(await decrease.evaluate(button => button === document.activeElement)).toBe(true);
    await page.keyboard.press('Space');
    expect(await sensitivity()).toBeCloseTo(original - .5);
    await increase.tap();
    expect(await sensitivity()).toBeCloseTo(original - .25);
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement?.getAttribute('aria-label'))).toContain('Decrease Aim sensitivity multiplier');
    await page.evaluate(() => (window as any).fixture.setButton(15, true));
    await page.waitForFunction(() => (window as any).fixture.opts.input.aimSensMult === .65);
  });

  it('cancels a gamepad rebind on Start or disconnect without changing mappings', async () => {
    await page.getByRole('button', { name: 'Controller', exact: true }).tap();
    const binding = page.getByRole('button', { name: /^Rebind Light attack \(pad\)/ });
    const original = await binding.getAttribute('aria-label');
    await binding.tap();
    await page.getByRole('button', { name: 'Cancel rebinding' }).waitFor();
    await page.evaluate(() => (window as any).fixture.setButton(9, true));
    await page.getByRole('button', { name: 'Cancel rebinding' }).waitFor({ state: 'detached' });
    expect(await binding.getAttribute('aria-label')).toBe(original);
    await page.evaluate(() => (window as any).fixture.setButton(9, false));
    await binding.tap();
    await page.evaluate(() => (window as any).fixture.disconnect());
    await page.getByText('Controller disconnected. Rebinding canceled.', { exact: false }).waitFor();
    expect(await binding.getAttribute('aria-label')).toBe(original);
  });

  it('cancels keyboard rebinding with the on-screen button without binding its click', async () => {
    await page.getByRole('button', { name: 'Keyboard', exact: true }).tap();
    const binding = page.getByRole('button', { name: /^Rebind Jump \(/ });
    const original = await binding.getAttribute('aria-label');
    await binding.tap();
    await page.getByRole('button', { name: 'Cancel rebinding' }).tap();
    expect(await binding.getAttribute('aria-label')).toBe(original);
  });
});
