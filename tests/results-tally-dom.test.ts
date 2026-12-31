import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type Page } from 'playwright';
import { rolldown } from 'rolldown';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

declare global {
  interface Window {
    ResultsFixture: typeof import('../src/game/ui/results') & typeof import('../src/game/ui/level-up-audio');
    tallyTest: {
      actions: string[]; sounds: string[]; announcements: number;
      button(index: number, pressed: boolean): void;
      close(): void;
    };
  }
}

let browser: Browser;
let page: Page;
let html: string;
const path = (relative: string) => fileURLToPath(new URL('../' + relative, import.meta.url)).replaceAll('\\', '/');

beforeAll(async () => {
  const bundle = await rolldown({
    input: 'results-fixture', platform: 'browser',
    plugins: [{
      name: 'results-fixture',
      resolveId(id) {
        if (id === 'results-fixture') return '\0' + id;
        if (id === './horde-debrief.css') return '\0debrief-styles';
      },
      load(id) {
        if (id === '\0debrief-styles') return 'export {};';
        if (id === '\0results-fixture') return [
          'export { openResults } from ' + JSON.stringify(path('src/game/ui/results.ts')) + ';',
          'export { announceLevelUps } from ' + JSON.stringify(path('src/game/ui/level-up-audio.ts')) + ';',
        ].join('\n');
      },
    }],
  });
  try {
    const { output } = await bundle.generate({ format: 'iife', name: 'ResultsFixture' });
    const script = output.find(file => file.type === 'chunk')?.code;
    if (!script) throw new Error('Could not bundle results fixture');
    const css = await readFile(path('src/game/ui/horde-debrief.css'), 'utf8')
      + await readFile(path('src/engine/input/touch-controls.css'), 'utf8');
    html = (await readFile(path('index.html'), 'utf8')).replace(/<script type="module".*?<\/script>/,
      () => '<style>' + css + '</style><script>' + script + '</script>');
  } finally {
    await bundle.close();
  }
  browser = await chromium.launch({ headless: true, channel: process.platform === 'win32' ? 'msedge' : undefined });
}, 30000);

afterAll(async () => { await browser?.close(); });
afterEach(async () => { await page?.close(); });

// Drive the actual poller, tally and level announcement timers on the same
// clock, so a slow test machine cannot finish the tally ahead of a skip.
async function show(campaign: boolean, { reduced = false, pad = false, narrow = false } = {}) {
  page = await browser.newPage({
    viewport: narrow ? { width: 580, height: 360 } : { width: 1280, height: 720 },
    hasTouch: narrow, reducedMotion: reduced ? 'reduce' : 'no-preference',
  });
  await page.clock.install({ time: new Date('2025-01-01T00:00:00Z') });
  await page.clock.pauseAt(new Date('2025-01-01T00:01:00Z'));
  await page.route('**/*', route => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: html });
    if (pathname.startsWith('/fonts/')) return route.fulfill({ path: path('assets' + pathname) });
    return route.fulfill({ status: 404, body: '' });
  });
  await page.goto('https://battle-tally.test/' + (narrow ? '?touch' : ''));
  await page.evaluate(({ campaign, pad, narrow }) => {
    if (narrow) document.documentElement.classList.add('barbelo-android');
    const gamepad = { id: 'Xbox controller', index: 0, connected: true, axes: [0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false })) };
    Object.defineProperty(navigator, 'getGamepads', { value: () => pad ? [gamepad] : [] });
    const actions: string[] = [], sounds: string[] = [];
    const levels = {
      characters: [{ profileId: 'host', player: 'Player 1', hero: 'christian' as const, from: 1, level: 3, gained: 2, remaining: 2 }],
      profiles: [{ player: 'Player 1', from: 1, level: 2, gained: 1 }],
    };
    const sound = (id: string) => sounds.push(id);
    const labels = campaign ? ['Assign attributes · Required'] : ['Assign attributes', 'Continue', 'Again', 'Return to the Archive', 'Title'];
    let announcements = 0;
    const results = window.ResultsFixture.openResults(document.querySelector('#ui')!, {
      campaign, reason: 'abandoned', hero: 'christian', rounds: 1, scenes: 3, kills: 6, meleeKills: 2, gunKills: 1,
      magicKills: 3, finishers: 1, perfectParries: 1, bestCombo: 5, accuracy: 35, valor: 1850, dmgDealt: 5000,
      dmgTaken: 450, tierTime: [0, 1, 0, 0],
    }, labels.map(label => ({ label, action: () => actions.push(label) })), sound, {
      xp: 480, silver: 115, gold: 80, rank: 2, rankUps: 1, mastery: 3, masteryUps: 2, items: [], skins: [], levels,
      heroXp: campaign ? { christian: 480 } : undefined,
    }, {
      animate: true,
      onFinish() { announcements++; window.ResultsFixture.announceLevelUps(levels, sound); },
      data: {
        campaign,
        heroes: [
          { role: 'P1', hero: 'christian', melee: 2, ranged: 1, magic: 3, other: 0 },
          { role: 'P2', hero: 'natalie', melee: 3, ranged: 5, magic: 4, other: 1 },
        ],
        kills: campaign ? [] : [{ id: 'orc_archer', name: 'Orc Archer', total: 19, p1: 6, p2: 13, other: 0 }],
        waves: campaign ? [] : [{ wave: 1, cleared: true, earnings: [{ label: 'Valor', amount: 1850 }] }],
        banked: [],
      },
    });
    window.tallyTest = { actions, sounds, get announcements() { return announcements; },
      button(index, pressed) { gamepad.buttons[index].pressed = pressed; }, close: results.close };
    return document.fonts.ready.then(() => {});
  }, { campaign, pad, narrow });
}

const read = () => page.evaluate(() => {
  const { announcements, actions, sounds } = window.tallyTest;
  return { announcements, actions, sounds };
});
async function button(index: number, pressed: boolean) {
  await page.evaluate(([index, pressed]) => window.tallyTest.button(index, pressed), [index, pressed] as const);
  await page.clock.runFor(34);
}
async function expectRevealed() {
  expect(await page.locator('.horde-debrief').getAttribute('aria-busy')).toBe('false');
  expect(await page.locator('.horde-debrief__skip').isVisible()).toBe(false);
  expect(await page.locator('#results-training-status').isVisible()).toBe(true);
  expect(await page.locator('#results-banked').isVisible()).toBe(true);
  expect(await page.locator('#results button.bh-row:focus').textContent()).toContain('Assign attributes');
  const largest = page.locator('.horde-debrief__heroes tbody tr:last-child td:last-child .kill-meter > span');
  expect(await largest.evaluate(fill => (fill as HTMLElement).style.transform)).toBe('scaleX(1)');
  expect(await read()).toMatchObject({ announcements: 1, actions: [] });
}
async function expectLevelCues() {
  await page.clock.fastForward(5000);
  const { announcements, sounds } = await read();
  expect(announcements).toBe(1);
  expect(sounds.filter(id => id === 'ui.levelUp' || id === 'ui.profileLevelUp'))
    .toEqual(['ui.levelUp', 'ui.levelUp', 'ui.profileLevelUp']);
}

describe('Campaign and Horde results', () => {
  it.each([true, false])('finishes counters before revealing levels and plays each level cue once (campaign=%s)', async campaign => {
    await show(campaign);
    const panel = page.getByRole('region', { name: campaign ? 'Campaign battle tally' : 'Horde battle tally' });
    expect(await panel.getAttribute('aria-busy')).toBe('true');
    expect(await page.locator('#results-level-ups').isVisible()).toBe(false);
    expect(await page.locator('#results-banked').isVisible()).toBe(false);
    expect(await page.locator('#results button.bh-row').first().isVisible()).toBe(false);
    await page.clock.fastForward(780);
    const progress = await panel.locator('.kill-meter > span').first().evaluate(fill => new DOMMatrix(getComputedStyle(fill).transform).a);
    expect(progress).toBeGreaterThan(0);
    expect(progress).toBeLessThan(1);
    expect((await read()).sounds.some(id => id.startsWith('ui.tally.tick'))).toBe(true);
    expect(await read()).toMatchObject({ announcements: 0, actions: [] });
    await page.clock.fastForward(4000);
    await expectRevealed();
    expect(await page.locator('.horde-debrief__heroes tbody tr:first-child td').allTextContents()).toEqual(['2', '1', '3', '0', '6']);
    expect(await page.locator('.horde-debrief__total').allTextContents()).toEqual(['6', '19']);
    if (!campaign) {
      const enemy = panel.locator('.horde-debrief__roster td:last-child .kill-meter > span');
      expect(await enemy.evaluate(fill => (fill as HTMLElement).style.transform)).toBe('scaleX(1)');
    }
    expect(await page.locator('#results-banked').textContent()).toContain(campaign ? 'Campaign Silver' : 'Horde Silver');
    expect(await page.locator('#results-training-status').textContent()).toContain(campaign ? 'required' : 'Archive');
    expect((await read()).sounds.filter(id => id === 'ui.tally.complete')).toHaveLength(1);
    await expectLevelCues();
  });

  it('honors reduced motion immediately without a tally sound', async () => {
    await show(true, { reduced: true });
    await expectRevealed();
    await expectLevelCues();
    expect((await read()).sounds.some(id => id.startsWith('ui.tally.'))).toBe(false);
  });

  it.each(['Enter', 'Backspace'])('consumes a held %s skip before required Campaign training', async key => {
    await show(true);
    await page.keyboard.down(key);
    await page.keyboard.down(key); // auto-repeat on the newly revealed training button
    await page.keyboard.up(key);
    await expectRevealed();
    await expectLevelCues();
    await page.keyboard.press('Enter');
    expect((await read()).actions).toEqual(['Assign attributes · Required']);
  });

  it.each([0, 1, 9])('consumes controller button %i for skip until a new confirm edge', async index => {
    await show(false, { pad: true });
    await button(index, true);
    await expectRevealed();
    await expectLevelCues();
    await button(index, false);
    expect((await read()).actions).toEqual([]);
    await button(0, true);
    expect((await read()).actions).toEqual(['Assign attributes']);
  });

  it('fits five actions on a short screen and consumes the pointer skip before a fresh tap', async () => {
    await show(false, { narrow: true });
    const skip = page.getByRole('button', { name: 'Finish tally and show earned rewards' });
    expect(await skip.isVisible()).toBe(true);
    await skip.click();
    await expectRevealed();
    await expectLevelCues();
    const fits = await page.locator('#results button.bh-row').evaluateAll(buttons => buttons.map(button => {
      const rect = button.getBoundingClientRect();
      return rect.left >= 0 && rect.top >= 0 && rect.bottom <= innerHeight && rect.right <= innerWidth
        && rect.height >= 44 && button.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
    }));
    expect(fits).toEqual([true, true, true, true, true]);
    await page.getByRole('button', { name: 'Assign attributes' }).tap();
    expect((await read()).actions).toEqual(['Assign attributes']);
  });

  it('cancels pending work when closed mid-tally', async () => {
    await show(false);
    await page.evaluate(() => window.tallyTest.close());
    await page.clock.fastForward(5000);
    expect(await read()).toEqual({ announcements: 0, actions: [], sounds: [] });
  });
});
