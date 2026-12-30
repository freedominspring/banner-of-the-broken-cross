// Self-contained browser rendering check: node tests/perfect-ui-smoke.mjs
import { chromium } from 'playwright';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build } from 'vite';

const imports = [
  ['Hud', 'src/game/ui/hud.ts'], ['HordeTowerSim', 'src/game/horde-tower.ts'], ['CampaignSim', 'src/game/campaign-sim.ts'],
  ['emptyCommand', 'src/game/types.ts'], ['spawnCompanions', 'src/game/companions.ts'], ['openResults', 'src/game/ui/results.ts'],
];
const source = imports.map(([name, path]) => `import { ${name} } from ${JSON.stringify(resolve(path).replaceAll('\\', '/'))};`).join('\n')
  + `\nwindow.__perfectSmokeModules = { ${imports.map(([name]) => name).join(', ')} };`;
// Bundle the actual browser modules in memory. This avoids unrelated dev-server startup and assets.
const bundle = await build({ configFile: false, publicDir: false, logLevel: 'error', plugins: [{
  name: 'perfect-ui-fixture', resolveId(id) { if (id.endsWith('virtual:perfect')) return '\0perfect'; }, load(id) { if (id === '\0perfect') return source; },
}], build: { write: false, minify: false, lib: { entry: 'virtual:perfect', formats: ['iife'], name: 'PerfectFixture' } } });
const chunks = Array.isArray(bundle) ? bundle.flatMap(result => result.output) : bundle.output;
const code = chunks.find(entry => entry.type === 'chunk' && entry.isEntry).code;
const output = mkdtempSync(join(tmpdir(), 'barbelo-perfect-'));
const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined });
try {
  for (const setup of [{ width: 1280, height: 720, scale: 1, dpr: 1 }, { width: 1024, height: 600, scale: 1.5, dpr: 1 }, { width: 1280, height: 720, scale: 1, dpr: 2 }]) {
    const context = await browser.newContext({ viewport: { width: setup.width, height: setup.height }, deviceScaleFactor: setup.dpr });
    const page = await context.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.setContent('<style>html,body{margin:0;height:100%;overflow:hidden}</style>');
    await page.addScriptTag({ content: code });
    for (const mode of ['horde', 'campaign']) {
      const record = await page.evaluate(async ({ mode, scale }) => {
        const { Hud, HordeTowerSim, CampaignSim, emptyCommand, spawnCompanions } = window.__perfectSmokeModules;
        const root = document.createElement('div'); root.style.cssText = 'position:fixed;inset:0;background:#191b20';
        document.body.replaceChildren(root);
        const sim = mode === 'horde' ? new HordeTowerSim({ hero: 'christian', seed: 73 }) : new CampaignSim({ hero: 'christian', seed: 73 });
        if (mode === 'horde') sim.startRound();
        const hud = new Hud(root); hud.settings.scale = scale; hud.portrait = () => null;
        spawnCompanions(sim, [{ hero: 'natalie', level: 1, human: true }]); sim.world.flush();
        sim.addMeter(450); const c = sim.companions[0]; sim.addMeter(450, c.hero, c.slot);
        sim.time = 7; sim.player.meter = 0; sim.player.tier = 0;
        const seen = [], drawText = hud.g.fillText.bind(hud.g);
        hud.g.fillText = (text, ...args) => { seen.push(String(text)); drawText(text, ...args); };
        const vp = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
        await document.fonts.ready; hud.draw(sim, vp, emptyCommand());
        window.__perfectFixture = { root, hud, sim, vp, emptyCommand };
        return { data: { ...hud.cv.dataset }, labels: [...new Set(seen)] };
      }, { mode, scale: setup.scale });
      const label = 'PERFECT 23s · +50% kill Valor';
      if (record.data.perfectMode !== label || !record.labels.includes(label) || !record.labels.includes(`P2 · ${label}`)) throw new Error(`${mode} timer missing: ${JSON.stringify(record)}`);
      await page.screenshot({ path: join(output, `${mode}-${setup.width}-${setup.dpr}x.png`) });
      await page.evaluate(() => { const { hud, sim, vp, emptyCommand } = window.__perfectFixture; sim.time = 30; hud.draw(sim, vp, emptyCommand()); });
      if (await page.locator('#hud').getAttribute('data-perfect-mode')) throw new Error(`${mode} expiry still visible`);
    }
    const results = await page.evaluate(async () => {
      const { openResults } = window.__perfectSmokeModules;
      const { root } = window.__perfectFixture; root.replaceChildren();
      const panel = openResults(root, { reason: 'extracted', hero: 'christian', rounds: 5, kills: 20, meleeKills: 10, gunKills: 5, magicKills: 5, finishers: 2, perfectParries: 3, perfectKills: 7, perfectBonusValor: 230, bestCombo: 12, accuracy: 75, valor: 1800, dmgDealt: 3000, dmgTaken: 30, tierTime: [0, 0, 0, 30] }, [{ label: 'Continue', action() {} }]);
      window.__perfectResults = panel;
      const stats = document.querySelector('#results-stats');
      return { text: stats.textContent, rect: stats.getBoundingClientRect().toJSON() };
    });
    if (!results.text.includes('Perfect kills · bonus Valor7 · +230') || results.rect.top < 0 || results.rect.bottom > setup.height) throw new Error(`Results stats missing or clipped: ${JSON.stringify(results)}`);
    await page.screenshot({ path: join(output, `results-${setup.width}-${setup.dpr}x.png`), animations: 'disabled' });
    await page.evaluate(() => window.__perfectResults.close());
    if (errors.length) throw new Error(errors.join('\n'));
    await context.close();
  }
  console.log(`PASS: Horde, Campaign, co-op, expiry and results at 3 display settings. Screenshots: ${output}`);
} finally { await browser.close(); }
