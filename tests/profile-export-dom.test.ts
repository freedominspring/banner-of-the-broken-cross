import { expect, it } from 'vitest';
import { chromium } from 'playwright';
import { rolldown } from 'rolldown';
import { fileURLToPath } from 'node:url';
import { exportProfile, newProfile } from '../src/game/meta/save';

it('retains a complete refused export, checks Android file status, retries, then previews a file import before replacing', async () => {
  const input = fileURLToPath(new URL('../src/game/ui/transfer-fixture.ts', import.meta.url)).replaceAll('\\\\','/');
  const bundle = await rolldown({ input, platform: 'browser', plugins: [{ name: 'profile-test',
    resolveId(id) { if (id === input) return input; },
    load(id) { if (id === input) return "export * from './profile-export'; export * from './profile-import';"; } }] });
  let content = '';
  try {
    const { output } = await bundle.generate({ format: 'iife', name: 'Transfer' });
    for (const part of output) if (part.type === 'chunk') content += part.code;
  } finally { await bundle.close(); }
  const browser = await chromium.launch({ headless: true, channel: process.platform === 'win32' ? 'msedge' : undefined });
  try {
    const page = await browser.newPage({ viewport: { width: 800, height: 420 }, hasTouch: true });
    await page.route('https://transfer.test/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><main></main>' }));
    await page.goto('https://transfer.test/');
    await page.addScriptTag({ content });
    const profile = newProfile();
    profile.codex = Array.from({ length: 24000 }, (_, i) => 'codex_feature_' + i);
    const code = exportProfile(profile);
    expect(code.length).toBeGreaterThan(400000);
    await page.evaluate(p => {
      const w = window as any;
      w.BrokenCrossAndroid = { saveProfileText(value: string) { w.sentLength = value.length; return true; } };
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => { throw Error('size'); } } });
      w.tries = 0; w.resumed = 0;
      w.Transfer.saveRecovery(document.querySelector('main'), [p], () => ++w.tries === 2, () => w.resumed++, () => {}, () => {});
    }, profile);
    await page.locator('[data-label="Export profile"]').click();
    const field = page.locator('#profile-export-code');
    expect((await field.inputValue()) === code).toBe(true);
    const status = page.locator('#profile-export-dialog [role=status]');
    expect(await status.innerText()).toContain('Could not copy');
    await page.getByText('Save text file', { exact: true }).click();
    expect(await page.evaluate(() => (window as any).sentLength)).toBe(code.length);
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('barbelo-profile-export', { detail: 'saved' })));
    expect(await status.innerText()).toContain('saved to a text file');
    await page.getByText('Back', { exact: true }).first().click();
    const retry = page.locator('[data-id=retry-save]');
    await retry.click();
    expect(await page.evaluate(() => (window as any).resumed)).toBe(0);
    await retry.click();
    expect(await page.evaluate(() => (window as any).resumed)).toBe(1);
    await page.evaluate(() => {
      const w = window as any;
      w.Transfer.openProfileImport(document.querySelector('main'), 1, (p: any) => w.replaced = p.profileId, () => {}, () => {});
    });
    await page.locator('input[type=file]').setInputFiles({ name: 'profile.txt', mimeType: 'text/plain', buffer: Buffer.from(code) });
    await page.getByText(/Code loaded/).waitFor();
    await page.getByText('Review import', { exact: true }).click();
    expect(await page.evaluate(() => (window as any).replaced)).toBeUndefined();
    await page.getByText('Replace Save Slot 2', { exact: true }).click();
    expect(await page.evaluate(() => (window as any).replaced)).toBe(profile.profileId);
  } finally { await browser.close(); }
}, 90000);
