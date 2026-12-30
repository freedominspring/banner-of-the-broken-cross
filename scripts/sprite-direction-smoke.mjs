// Run against Vite or a production preview. Diagnostic helpers are compiled
// from the real source into ignored QA output, never shipped or substituted
// for the live game's renderer, controls or movement.
// node scripts/sprite-direction-smoke.mjs [url] [--require-eight-way] [--require-modular] [--live-fit]
// Final repaired-body gate: [url] --require-eight-way --require-modular --live-fit --combat-full-cycle
// After this browser closes, run existing campaign-smoke.mjs and horde-smoke.mjs sequentially; never overlap a build/CPU suite.
// Bounded default-prop review only: [url] --npc-idle-only OR --npc-run-only OR --npc-heavy-only --require-modular
// Scoped anatomy repair review: [url] --christian-heavy-only --live-fit --require-eight-way --require-modular
// The strict flag checks all 91 sprite identities and the frozen 90-model archive.
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, resolve as resolvePath } from 'node:path';
import { chromium } from 'playwright';
import { build } from 'vite';

const args = process.argv.slice(2);
const base = args.find(a => !a.startsWith('--')) ?? 'http://127.0.0.1:5178/';
const version = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
const fixtureDir = resolvePath('screenshots/wip/direction-fixture');
await build({ configFile: false, publicDir: false, logLevel: 'error', build: {
  outDir: fixtureDir, emptyOutDir: false, copyPublicDir: false, minify: false,
  rollupOptions: { preserveEntrySignatures: 'strict', input: {
    camera: resolvePath('src/game/render/camera.ts'), grid: resolvePath('src/engine/grid.ts'), sprites: resolvePath('src/engine/render/sprites.ts'),
  }, output: { entryFileNames: '[name].js', chunkFileNames: 'shared-[hash].js' } },
} });
const manifest = JSON.parse(readFileSync(new URL('../assets/sprites/manifest.json', import.meta.url), 'utf8').replace(/^\uFEFF/, ''));
const preserved = JSON.parse(readFileSync(new URL('../assets/models/manifest.json', import.meta.url), 'utf8').replace(/^\uFEFF/, ''));
const ids = Object.keys(manifest.characters).sort();
const npcIdleOnly = args.includes('--npc-idle-only');
const npcRunOnly = args.includes('--npc-run-only');
const npcHeavyOnly = args.includes('--npc-heavy-only');
const christianHeavyOnly = args.includes('--christian-heavy-only');
const combatFullCycle = args.includes('--combat-full-cycle');
assert.ok([npcIdleOnly, npcRunOnly, npcHeavyOnly, christianHeavyOnly].filter(Boolean).length <= 1, 'Choose only one bounded action flag');
const liveFit = args.includes('--live-fit'), galleriesOnly = args.includes('--galleries-only') || npcIdleOnly || npcRunOnly || npcHeavyOnly || christianHeavyOnly;
const manifestHash = createHash('sha256').update(readFileSync(new URL('../assets/sprites/manifest.json', import.meta.url))).digest('hex');
function runtimeFingerprint() {
  const bytes = readFileSync(new URL('../assets/sprites/manifest.json', import.meta.url));
  const snapshot = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''));
  const images = new Set();
  for (const c of [...Object.values(snapshot.characters), ...Object.values(snapshot.attachments ?? {})])
    for (const clip of Object.values(c.animations)) { images.add(clip.image); if (clip.recolorMask) images.add(clip.recolorMask); }
  const files = [...images].sort().map(path => ({ path,
    sha256: createHash('sha256').update(readFileSync(new URL('../assets/sprites/' + path, import.meta.url))).digest('hex') }));
  const manifestSha256 = createHash('sha256').update(bytes).digest('hex');
  return { manifestSha256, files, fingerprint: createHash('sha256').update(JSON.stringify({ manifestSha256, files })).digest('hex') };
}
const frozenAssets = combatFullCycle ? runtimeFingerprint() : undefined;
const output = resolvePath('screenshots/directional-review/live-fit', frozenAssets ? 'frozen-' + frozenAssets.fingerprint.slice(0, 16) : '');
const strictModular = args.includes('--require-modular') || process.env.SPRITE_REQUIRE_MODULAR === '1';
if (strictModular) for (const id of ids) assert.ok(Object.keys(manifest.characters[id].equipmentSlots ?? {}).length, id + ': missing modular capability');
const strictEightWay = args.includes('--require-eight-way') || process.env.SPRITE_REQUIRE_EIGHT_WAY === '1'
  || ids.every(id => { const c = manifest.characters[id]; return !c.mirror && ['idle', 'run'].every(name => {
    const a = c.animations[name]; return a && (a.rows ?? a.directions ?? 8) === 8;
  }); });
assert.equal(ids.length, 91, 'Expected the original 90 identities plus Ship-wrecked Soul');
assert.deepEqual(ids.filter(id => id !== 'shipwrecked_soul'), Object.keys(preserved.characters).sort(), 'Missing or substituted preserved identities');
if (combatFullCycle) {
  assert.ok(strictEightWay && strictModular && liveFit && !galleriesOnly, 'Full-cycle final gate requires strict eight-way/modular --live-fit, not galleries-only');
  assert.equal(frozenAssets.manifestSha256, manifestHash, 'Manifest changed while preparing the frozen snapshot');
}
const runReport = { schema: 'sprite-direction-gpu-v2', manifestSha256: manifestHash, frozenAssets,
  startedAt: new Date().toISOString(), strictEightWay, strictModular, combatFullCycle, galleriesOnly, checks: [], humanApprovalRequired: true };
const runReportName = !galleriesOnly ? 'strict-gpu-report.json'
  : npcIdleOnly ? 'npc-default-idle-mechanical.json' : npcRunOnly ? 'npc-default-run-mechanical.json'
    : npcHeavyOnly ? 'npc-default-heavy-mechanical.json' : christianHeavyOnly ? 'christian-heavy-mechanical.json' : 'live-fit-mechanical.json';
const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined,
  args: ['--use-angle=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = [], consoleErrors = [], assetFailures = [], archiveRequests = [];
let activePage;
const check = (name, value, detail) => { assert.ok(value, name + (detail ? ': ' + JSON.stringify(detail) : '')); runReport.checks.push(name); console.log('PASS ' + name); };
const frames = (page, count = 2) => page.evaluate(async count => {
  for (let i = 0; i < count; i++) await new Promise(resolve => (window.__directionNativeRAF ?? requestAnimationFrame)(resolve));
}, count);
const gameURL = () => {
  const url = new URL(base); url.search = new URLSearchParams({ nointro: '', autoplay: '', god: '', rs: '.3', hero: 'christian', companions: 'natalie,wayward' });
  return url.href;
};
async function makePage() {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } }); activePage = page;
  await page.route('**/__direction-fixture/*.js', route => {
    const name = new URL(route.request().url()).pathname.split('/').at(-1);
    if (!/^[a-zA-Z0-9_-]+\.js$/.test(name ?? '')) return route.fulfill({ status: 404, body: 'Unknown QA fixture' });
    return route.fulfill({ path: join(fixtureDir, name), contentType: 'text/javascript' });
  });
  page.setDefaultTimeout(120000);
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') consoleErrors.push({ text: message.text(), url: message.location().url }); });
  page.on('response', response => { if (response.status() >= 400 && /\/sprites\//.test(response.url())) assetFailures.push([response.status(), response.url()]); });
  page.on('requestfailed', request => { if (/\/sprites\//.test(request.url())) assetFailures.push([request.failure()?.errorText, request.url()]); });
  page.on('request', request => {
    if (/\.b3d(?:\?|$)|\/models\/(?:(?:art-)?manifest\.json|clips[^/]*\.json|character-materials\.[^/]+)$/i.test(request.url())) archiveRequests.push(request.url());
  });
  await page.addInitScript(() => {
    // Suspend only callbacks in this disposable diagnostic page, after real
    // input/co-op/pause checks. Production code and persistent profiles stay untouched.
    window.__directionNativeRAF = requestAnimationFrame.bind(window);
    window.__directionSuspend = false;
    window.requestAnimationFrame = callback => window.__directionNativeRAF(time => { if (!window.__directionSuspend) callback(time); });
    const pad = index => ({ id: 'Xbox Wireless Controller (STANDARD GAMEPAD)', index, connected: true,
      mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })) });
    const first = pad(0), second = pad(1);
    window.__directionPads = { set(button, value) { second.buttons[button] = { pressed: value > .5, touched: value > 0, value }; } };
    navigator.getGamepads = () => [first, second, null, null];
  });
  await page.goto(gameURL());
  assert.equal(await page.evaluate(() => window.__barbelo?.version), version, 'QA helpers and running game must have the same release version');
  await page.waitForFunction(() => window.__game?.sprites.ready || document.querySelector('#sprite-load-error[role="alert"]'));
  const errorBox = page.locator('#sprite-load-error[role="alert"]');
  const loadError = await errorBox.count() ? await errorBox.textContent() : null;
  if (loadError) throw new Error(loadError);
  await page.waitForFunction(() => window.__game?.sprites.draws.length > 0);
  await page.evaluate(() => { window.__game.sim.phaseT = 3600; });
  return page;
}
async function healthy(page) {
  const state = await page.evaluate(ids => {
    const g = window.__game, lib = g.sprites;
    return { missing: ids.filter(id => !lib.has(id)), generated: [...lib.chars.values()].filter(c => c.procedural || !c.anims.size).map(c => c.id),
      errors: lib.errors, glError: g.renderer.gl.getError(), contextLost: g.renderer.gl.isContextLost(), models: !!g.models || !!g.renderer.models,
      visibleError: document.querySelector('#sprite-load-error[role="alert"]')?.textContent };
  }, ids);
  assert.deepEqual(state.missing, []); assert.deepEqual(state.generated, []); assert.deepEqual(state.errors, []);
  assert.equal(state.glError, 0); assert.equal(state.contextLost, false); assert.equal(state.models, false); assert.ok(!state.visibleError);
  return state;
}
async function samplePlayer(page, count) {
  return page.evaluate(async count => {
    const result = [];
    for (let i = 0; i < count; i++) {
      await new Promise(resolve => requestAnimationFrame(resolve));
      const g = window.__game, t = g.sim.playerTf, d = g.sprites.draws.find(d => d.entity === g.sim.player.e);
      result.push({ x: t.x, z: t.z, dx: t.x - t.px, dz: t.z - t.pz, anim: d?.anim, frame: d?.frame, time: g.sim.time });
    }
    return result;
  }, count);
}

async function modularGPUChoices(page) {
  const report = await page.evaluate(() => {
    const g = window.__game, lib = g.sprites, r = g.renderer, f = window.__directionFixture;
    const saved = [r.worldCount, r.dynCount, r.decals.count, r.particles.count, r.particlesAlpha.count, r.spellSprites.count];
    r.worldCount = r.dynCount = r.decals.count = r.particles.count = r.particlesAlpha.count = r.spellSprites.count = 0;
    const cameras = Array.from({ length: 8 }, (_, view) => {
      const c = new f.OrbitCamera(); c.settings.shoulder = 0; c.settings.distance = 7; c.snap(0, 0, 0, view * Math.PI / 4);
      c.update(.1, 0, 0, 0, f.grid, { ads: 0, shoulderSide: 1, kick: { pitch: 0, yaw: 0 }, shake: [0, 0, 0], fovPunch: 0, aspect: r.w / r.h }); return c;
    });
    let samples = 0; const styles = ['short', 'sword', 'maul', 'staff', 'spear', 'bow', 'knives', 'oil', 'pistol', 'smg', 'rifle', 'shotgun', 'lmg', 'energy'];
    try {
      for (const id of ['christian', 'wayward', 'natalie', 'edmund', 'kayfa', 'bard', 'aseel', 'stone', 'amara', 'walter'])
        for (const style of styles) for (const action of ['idle', 'heavy', 'ranged', 'dodge']) {
          const attachment = 'weapon_' + style; lib.clear(); lib.begin(0, 0);
          lib.actor(910000, id, action, 0, 0, 0, 0, undefined, 0, 1, 0, { attachment, phase: action === 'idle' ? 0 : .42, groundY: 0 });
          const body = lib.draws[0];
          if (body.id !== id || /(?:_equipped|_weapon_.+)$/.test(body.anim)) throw Error(id + '/' + style + ': body substitution');
          let emitted = false;
          for (const c of cameras) {
            r.render(c.vp, c.eye, c.right, c.up, c.fwd, g.scene);
            const batch = r.spriteBatches.find(b => b.tex === body.sheet.tex);
            if (batch?.count !== 1 || r.gl.getError() || r.gl.isContextLost()) throw Error(id + '/' + style + '/' + action + ': GPU body/context failure');
            for (const child of lib.draws.filter(d => d.jointTo)) {
              if (!child.character.jointLayer || child.character.fullFrame) throw Error('Legacy full-frame layer selected');
              if (r.spriteBatches.some(b => b.tex === child.sheet.tex)) emitted = true;
            }
            if (!Array.from(r.sprites.data.subarray(0, r.sprites.count * r.sprites.stride)).every(Number.isFinite)) throw Error('Nonfinite GPU joint transform');
            samples++;
          }
          if (!emitted) throw Error(id + '/' + attachment + '/' + action + ': no weapon visible in any authored view');
        }
    } finally { [r.worldCount, r.dynCount, r.decals.count, r.particles.count, r.particlesAlpha.count, r.spellSprites.count] = saved; }
    return { heroes: 10, styles: styles.length, actions: 4, cameras: 8, GPUsubmissions: samples };
  });
  console.log('MODULAR_GPU_CHOICES ' + JSON.stringify(report));
  return report;
}

async function combatCycleGPU(page) {
  const selected = ids.filter(id => manifest.characters[id].jointAttachment);
  assert.equal(selected.length, 32, 'Final repaired combat gate expects exactly 32 signature actors');
  const result = await page.evaluate(({ selected, models }) => {
    const g = window.__game, lib = g.sprites, r = g.renderer, f = window.__directionFixture, gl = r.gl;
    const expect = (value, message) => { if (!value) throw Error(message); };
    const saved = [r.worldCount, r.dynCount, r.decals.count, r.particles.count, r.particlesAlpha.count, r.spellSprites.count, r.w, r.h];
    const originalSprite = r.sprite; let captured = [];
    r.sprite = function (...args) { captured.push(args); return originalSprite.apply(this, args); };
    r.worldCount = r.dynCount = r.decals.count = r.particles.count = r.particlesAlpha.count = r.spellSprites.count = 0;
    r.canvas.width = r.w = 256; r.canvas.height = r.h = 300; window.__directionSuspend = true;
    const directionNames = ['S','SW','W','NW','N','NE','E','SE'], actions = ['light1','heavy','ranged','block','hit','death'];
    const plan = [], samples = []; let submissions = 0, maximumJointError = 0;
    const phasesFor = (sheet, action) => {
      const contact = /^(light1|heavy|ranged)$/.test(action), phases = [];
      for (let frame = 0; frame < sheet.frames; frame++) {
        const values = [];
        for (let n = 0; n <= 2048; n++) if (f.spriteFrame(sheet, 0, n / 2048, contact) === frame) values.push(n / 2048);
        expect(values.length, action + ': authored frame ' + frame + ' unreachable through native phase sampling');
        phases.push(values[Math.floor(values.length / 2)]);
      }
      return phases;
    };
    const uvFor = (draw, direction) => {
      const s = draw.sheet, row = s.rows === 1 ? 0 : draw.character.order.indexOf(directionNames[direction]);
      const rect = s.frameRects?.[row]?.[draw.frame] ?? [((s.sourceColumn ?? 0) + draw.frame) * s.fw, ((s.sourceRow ?? 0) + row) * s.fh, s.fw, s.fh];
      return { row, rect, uv: [rect[0] / s.w, rect[1] / s.h, (rect[0] + rect[2]) / s.w, (rect[1] + rect[3]) / s.h] };
    };
    const near = (actual, expected, message) => {
      const error = Math.abs(actual - expected); maximumJointError = Math.max(maximumJointError, error);
      expect(Number.isFinite(actual) && Number.isFinite(expected) && error < 2e-5, message + ': ' + actual + ' vs ' + expected);
    };
    const emissionFloats = (args, joint) => {
      // Renderer.sprite stores 20 floats. SpriteLibrary.emit supplies args
      // 1..17 for bodies; only joints append arg 18 (rotation). The renderer's
      // omitted body rotation defaults to zero, not undefined. Required fields
      // and joint rotation must never receive that defaulting exception.
      expect(joint ? args.length === 19 : args.length === 18 || args.length === 19, 'Unexpected sprite emission argument layout');
      expect(args.slice(1, 18).every(Number.isFinite), 'Undefined/nonfinite required sprite emission field');
      const rotation = !joint && args.length === 18 ? 0 : args[18];
      expect(Number.isFinite(rotation), 'Undefined/nonfinite joint or explicit body rotation');
      return [args[1],args[2],args[3],args[4],args[6],args[7],args[8],args[9],args[10],args[11],args[12],args[13],
        args[5],args[14],args[15],args[16],args[17],rotation,0,0];
    };
    // Regression controls for the original false failure and every required
    // undefined float: validate the real API layout, never discard comparisons.
    const control = [null, ...Array.from({ length: 17 }, (_, n) => (n + 1) / 10)];
    const bodyControl = emissionFloats(control, false);
    expect(bodyControl.length === 20 && bodyControl[12] === control[5] && bodyControl[14] === control[15]
      && bodyControl[15] === control[16] && bodyControl[16] === control[17] && bodyControl[17] === 0, 'Body emission/default-layout regression');
    expect(emissionFloats([...control, .7], true)[17] === .7, 'Joint rotation layout regression');
    const rejects = callback => { try { callback(); } catch { return true; } return false; };
    for (let field = 1; field <= 17; field++) {
      const bad = [...control]; bad[field] = undefined;
      expect(rejects(() => emissionFloats(bad, false)), 'Missing undefined-float guard for argument ' + field);
    }
    expect(rejects(() => emissionFloats(control, true)) && rejects(() => emissionFloats([...control, undefined], true))
      && rejects(() => emissionFloats([...control, NaN], false)), 'Missing joint/explicit-rotation finite guard');
    expect(r.sprites.stride === 20, 'Production GPU sprite stride changed; update the explicit layout audit');
    try {
      for (const id of selected) {
        const c = lib.get(id); expect(!c.mirror, id + ': combat views must not be mirrored');
        for (const action of actions) {
          const clip = lib.animation(c, action), sheet = c.anims.get(clip);
          expect(sheet?.rows === 8 && !/(?:_equipped|_weapon_.+)$/.test(clip), id + '/' + action + ': missing canonical eight-view combat clip');
          const phases = phasesFor(sheet, action); plan.push({ id, action, clip, phases, frames: sheet.frames });
          for (const [frame, phase] of phases.entries()) for (const heading of [0, Math.PI / 2]) for (let direction = 0; direction < 8; direction++) {
            lib.clear(); lib.begin(0, 0); lib.actor(930000, id, action, heading + Math.PI - direction * Math.PI / 4, 0, 0, 0, undefined, 0, 1, 0, { phase, groundY: 0 });
            const body = lib.draws[0]; expect(body.id === id && body.anim === clip && body.frame === frame, id + '/' + action + ': native pose/frame substitution');
            const camera = new f.OrbitCamera(), physicalHeight = models[id].height;
            camera.settings.shoulder = 0; camera.settings.fov = 38;
            camera.settings.distance = Math.max(physicalHeight * 2.1 + 1, (body.sheet.worldHeight ?? c.worldHeight) * Math.max(1, c.aspect) * 1.45);
            camera.pitch = .08; const centerY = physicalHeight / 2 - 1.55;
            camera.snap(0, centerY, 0, heading); camera.update(.1, 0, centerY, 0, f.grid,
              { ads: 0, shoulderSide: 1, kick: { pitch: 0, yaw: 0 }, shake: [0,0,0], fovPunch: 0, aspect: r.w / r.h });
            const children = lib.draws.filter(draw => draw.jointTo), anchors = children.map((draw, index) => ({ draw, index, ...f.anchorAt(body, draw.layer.slot, direction) }));
            const visible = anchors.filter(info => info.anchor), primary = visible.find(info => info.draw.layer.slot === 'weapon'), offhand = visible.find(info => info.draw.layer.slot === 'offhand');
            if (primary && offhand) expect(Math.hypot(primary.anchor.x - offhand.anchor.x, primary.anchor.y - offhand.anchor.y) > 1e-5, id + ': primary/offhand share a fake grip');
            const jobs = [...visible.filter(info => info.anchor.behind), { draw: body }, ...visible.filter(info => !info.anchor.behind)];
            captured = []; r.render(camera.vp, camera.eye, camera.right, camera.up, camera.fwd, g.scene);
            expect(!gl.getError() && !gl.isContextLost(), id + ': WebGL failure');
            expect(captured.length === jobs.length && r.sprites.count === jobs.length, id + ': missing/extra actual GPU body or joint');
            expect(body.directions.get('0:0') === direction, id + ': wrong camera-relative view');
            for (const [index, job] of jobs.entries()) {
              const draw = job.draw, emitted = captured[index], source = uvFor(draw, direction);
              expect(emitted[0] === draw.sheet.tex && gl.isTexture(emitted[0]), id + ': GPU texture/body identity mismatch');
              expect(!draw.character.mirror && draw.sheet.rows === 8, id + '/' + draw.id + ': fake/one-view equipment');
              for (let channel = 0; channel < 4; channel++) near(emitted[6 + channel], source.uv[channel], id + ': wrong per-frame GPU UV');
              const data = r.sprites.data.subarray(index * r.sprites.stride, (index + 1) * r.sprites.stride);
              expect(Array.from(data).every(Number.isFinite), id + ': nonfinite GPU instance');
              const expectedFloats = emissionFloats(emitted, !!draw.jointTo);
              for (let field = 0; field < 20; field++) near(data[field], expectedFloats[field], id + ': GPU upload differs from emission at float ' + field);
              if (!job.anchor) continue;
              expect(draw.character.jointLayer && !draw.character.fullFrame, id + ': legacy full-frame equipment selected');
              const bodySource = uvFor(body, direction), metrics = { pivot: body.sheet.pivot ?? c.pivot, height: (body.sheet.worldHeight ?? c.worldHeight) * body.scale };
              const width = c.worldWidth === undefined ? metrics.height * bodySource.rect[2] / bodySource.rect[3] : c.worldWidth * body.scale;
              const side = (job.anchor.x - metrics.pivot[0]) * width, depth = (job.anchor.behind ? 1 : -1) * (.025 + job.index * .002);
              const camYaw = Math.atan2(camera.fwd[0], camera.fwd[2]);
              near(emitted[1], body.x + camera.right[0] * side + Math.sin(camYaw) * depth, id + ': joint X misses actual authored palm');
              near(emitted[2], body.y + (metrics.pivot[1] - job.anchor.y) * metrics.height, id + ': joint Y misses actual authored palm');
              near(emitted[3], body.z + camera.right[2] * side + Math.cos(camYaw) * depth, id + ': joint Z misses actual authored palm');
              const grip = draw.sheet.grips?.[source.row]?.[draw.frame] ?? draw.sheet.grip ?? draw.character.grip;
              expect(grip, id + '/' + draw.id + ': no actual equipment grip');
              const height = (draw.sheet.worldHeight ?? draw.character.worldHeight) * draw.scale * (job.anchor.scale ?? 1);
              const aspect = draw.character.worldWidth === undefined ? source.rect[2] / source.rect[3]
                : draw.character.worldWidth / (draw.sheet.worldHeight ?? draw.character.worldHeight);
              near(emitted[5], height, id + ': wrong actual layer height'); near(emitted[4], height * aspect, id + ': wrong actual layer width');
              near(emitted[17], grip.x, id + ': wrong weapon grip pivot X'); near(emitted[15], grip.y, id + ': wrong weapon grip pivot Y');
              near(emitted[18], (job.anchor.rotation ?? 0) - (grip.rotation ?? 0), id + ': wrong weapon/grip rotation');
            }
            samples.push({ id, action, clip, frame, phase, direction: directionNames[direction], headingDegrees: heading * 180 / Math.PI,
              primary: !!primary, offhand: !!offhand, GPUinstances: jobs.length,
              anchors: anchors.map(info => ({ id: info.draw.id, slot: info.draw.layer.slot, source: info.source, anchor: info.anchor })) });
            submissions++;
          }
        }
      }
    } finally {
      r.sprite = originalSprite; [r.worldCount, r.dynCount, r.decals.count, r.particles.count, r.particlesAlpha.count, r.spellSprites.count, r.w, r.h] = saved;
      r.canvas.width = r.w; r.canvas.height = r.h;
    }
    const coverage = selected.flatMap(id => actions.map(action => {
      const rows = samples.filter(sample => sample.id === id && sample.action === action);
      return { id, action, authoredFrames: new Set(rows.map(row => row.frame)).size, GPUsubmissions: rows.length,
        primaryVisible: rows.filter(row => row.primary).length, offhandVisible: rows.filter(row => row.offhand).length,
        explicitNullAnchors: rows.reduce((n, row) => n + row.anchors.filter(info => !info.anchor && info.source === 'pose-track').length, 0) };
    }));
    return { actors: selected.length, actions, headings: 2, views: 8, GPUsubmissions: submissions, maximumJointError,
      emissionLayoutRegression: { stride: 20, uploadedFieldsChecked: 20, bodyDefaultRotation: 0, requiredUndefinedGuards: 17, jointRotationGuard: true }, coverage, plan, samples };
  }, { selected, models: preserved.characters });
  mkdirSync(output, { recursive: true });
  writeFileSync(join(output, 'combat-full-cycle-report.json'), JSON.stringify({ schema: 'combat-full-cycle-gpu-v1', manifestSha256: manifestHash,
    assetFingerprint: frozenAssets.fingerprint, ...result, humanApprovalRequired: true,
    scope: 'Every native-sampled authored frame of six combat actions, original default signature layers, eight views and two headings. Geometry equality cannot certify anatomical palm choice or absence of annotation contours.' }, null, 2) + '\n');
  console.log('COMBAT_FULL_CYCLE_GPU ' + JSON.stringify({ actors: result.actors, actions: result.actions, views: 8, headings: 2,
    GPUsubmissions: result.GPUsubmissions, maximumJointError: result.maximumJointError }));
  return result;
}

async function liveFitGalleries(page, cycle) {
  mkdirSync(output, { recursive: true });
  // One existing WebGL context and its real loaded textures. No drawImage of
  // source bodies: each tile is a production Renderer.render viewport, then a
  // browser screenshot of that framebuffer with DOM-only annotation labels.
  await page.evaluate(() => { window.__directionSuspend = true; });
  const sheets = [], heroes = ['christian', 'wayward', 'natalie', 'edmund', 'kayfa', 'bard', 'aseel', 'stone', 'amara', 'walter'];
  const categories = [
    { category: 'weapon', id: 'weapon_sword', slots: ['weapon'], action: 'heavy', kind: 'weapon' },
    { category: 'waist', id: 'accessory_pouch', slots: ['waist'] },
    { category: 'back', id: 'accessory_satchel', slots: ['back'] },
    { category: 'head', slots: ['head'], unavailable: 'no face-safe head prop/anchor' },
    { category: 'chest', id: 'accessory_scarf', slots: ['chest'] },
    { category: 'shoulder', id: 'accessory_pauldron', slots: ['shoulder'] },
    { category: 'hands', id: 'accessory_bracer', slots: ['hands_left', 'hands_right'], pair: true },
    { category: 'feet', id: 'accessory_boot', slots: ['feet_left', 'feet_right'], pair: true },
    { category: 'neck', id: 'accessory_collar', slots: ['neck'] },
  ];
  async function sheet(name, title, rows, includeInReport = true) {
    const tileW = 256, tileH = 300, labelH = 30, headerH = 76, width = tileW * 8, height = headerH + rows.length * (tileH + labelH);
    const result = await page.evaluate(({ title, rows, tileW, tileH, labelH, headerH, width, height, models }) => {
      const g = window.__game, r = g.renderer, lib = g.sprites, f = window.__directionFixture, gl = r.gl;
      const assert = (value, message) => { if (!value) throw Error(message); };
      r.worldCount = r.dynCount = r.decals.count = r.particles.count = r.particlesAlpha.count = r.spellSprites.count = 0;
      r.lights = []; r.canvas.width = r.w = width; r.canvas.height = r.h = height;
      document.body.append(r.canvas);
      for (const child of [...document.body.children]) if (child !== r.canvas) child.remove();
      document.documentElement.style.cssText = 'margin:0;overflow:visible';
      document.body.style.cssText = `margin:0;width:${width}px;height:${height}px;background:#121820;color:#e9edf4;font:14px monospace;overflow:visible`;
      r.canvas.style.cssText = `display:block;position:absolute;left:0;top:0;width:${width}px;height:${height}px`;
      const header = document.createElement('div'); header.style.cssText = 'position:absolute;left:12px;top:8px;z-index:2;white-space:pre';
      header.textContent = title + '\nACTUAL WEBGL2 | production renderer + original textures | neutral diagnostic lighting\nCandidate live-fit proof; source approval is not automatic live-fit approval.'; document.body.append(header);
      gl.disable(gl.SCISSOR_TEST); gl.clearColor(.055, .075, .10, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const scene = { ...g.scene, fogCol: [.055, .075, .10], fogDensity: 0, sunDir: [.25, .8, -.35], sunCol: [.65, .65, .65], skyCol: [.70, .70, .75], groundCol: [.20, .20, .22] };
      const cells = [];
      const directionNames = ['S','SW','W','NW','N','NE','E','SE'];
      // Match production emit(): a present pose track is authoritative, even
      // when its current cell is null. Identity sockets only fill absent tracks.
      const anchorAt = f.anchorAt;
      for (const [ri, row] of rows.entries()) for (let direction = 0; direction < 8; direction++) {
        const c = lib.get(row.id), heading = row.heading ?? 0, yaw = heading + Math.PI - direction * Math.PI / 4;
        const requestedAction = row.action ?? 'idle', requestedPhase = row.phase ?? (requestedAction === 'idle' ? 0 : requestedAction === 'heavy' ? .42 : .55);
        let reason = row.unavailable;
        const layers = row.category && !reason ? row.slots.map(slot => ({ id: row.prop, slot, kind: row.kind ?? 'accessory' })) : undefined;
        if (row.category && !reason) {
          try { lib.animation(c, requestedAction, { layers }); }
          catch (error) {
            // Peaceful actors such as Copyist genuinely have no combat clip.
            // Do not turn unrelated family, attachment or validation errors
            // into an unavailable label, and never borrow another body/action.
            if (error.message !== 'Missing painted joint-layer body animation: ' + row.id + '/' + requestedAction) throw error;
            reason = 'no authored ' + requestedAction + ' clip';
          }
        }
        const pose = (action, phase, layers) => {
          lib.clear(); lib.begin(0, 0); lib.actor(920000, row.id, action, yaw, 0, 0, 0, undefined, 0, 1, 0,
            { phase, groundY: 0, layers });
          return lib.draws[0];
        };
        // Resolve/sample the real candidate body before deciding slot support;
        // this also honours attachment-family animation choices and hitFrame.
        let body = pose(reason ? 'idle' : requestedAction, reason ? 0 : requestedPhase, layers);
        const availabilityPose = { clip: body.anim, frame: body.frame, phase: reason ? 0 : requestedPhase };
        const availabilityBySlot = Object.fromEntries((row.slots ?? []).map(slot => [slot,
          directionNames.map((_, view) => anchorAt(body, slot, view))]));
        const supported = slot => availabilityBySlot[slot].some(info => !!info.anchor);
        if (row.category) {
          if (!reason && !row.slots.every(supported)) reason = 'missing authored ' + row.slots.filter(s => !supported(s)).join('/');
          if (!reason && row.pair) {
            const distinct = Array.from({ length: 8 }, (_, view) => view).some(view => {
              const a = availabilityBySlot[row.slots[0]][view].anchor, b = availabilityBySlot[row.slots[1]][view].anchor;
              return a && b && Math.hypot(a.x - b.x, a.y - b.y) > 1e-5;
            });
            if (!lib.attachments.get(row.prop)?.pairable || !distinct) reason = 'pair requires approved prop + two actual distinct limb anchors';
          }
        }
        const action = reason ? 'idle' : requestedAction, phase = reason ? 0 : requestedPhase;
        if (reason) body = pose(action, phase, undefined);
        assert(body.id === row.id && !/(?:_equipped|_weapon_.+)$/.test(body.anim), row.id + ': canonical body was replaced');
        if (row.expectedFrame !== undefined) assert(body.frame === row.expectedFrame && body.anim === row.expectedClip,
          row.id + ': full-cycle gallery must sample its actual native clip/frame');
        const camera = new f.OrbitCamera(), physicalHeight = models[row.id].height;
        camera.settings.shoulder = 0; camera.settings.fov = 38;
        const viewportHeight=row.compareScale?Math.max(...['idle','dodge'].map(action=>c.anims.get(action)?.worldHeight??c.worldHeight)):(body.sheet.worldHeight??c.worldHeight);
        camera.settings.distance = Math.max(physicalHeight * 2.1 + 1, viewportHeight * Math.max(1, c.aspect) * 1.45) * (row.distanceScale ?? 1);
        camera.pitch = .08; const centerY = physicalHeight / 2 - 1.55;
        camera.snap(0, centerY, 0, heading); camera.update(.1, 0, centerY, 0, f.grid,
          { ads: 0, shoulderSide: 1, kick: { pitch: 0, yaw: 0 }, shake: [0, 0, 0], fovPunch: 0, aspect: tileW / tileH });
        const top = headerH + ri * (tileH + labelH) + labelH, viewport = { x: direction * tileW, y: height - top - tileH, w: tileW, h: tileH };
        r.render(camera.vp, camera.eye, camera.right, camera.up, camera.fwd, scene, viewport);
        assert(gl.getError() === 0 && !gl.isContextLost(), row.id + ': GPU context/error');
        assert(body.directions.get(`${viewport.x}:${viewport.y}`) === direction, row.id + ': incorrect actual GPU direction');
        assert(r.spriteBatches.find(b => b.tex === body.sheet.tex)?.count === 1, row.id + ': body must render exactly once');
        assert(Array.from(r.sprites.data.subarray(0, r.sprites.count * r.sprites.stride)).every(Number.isFinite), row.id + ': nonfinite GPU joint payload');
        const bytes = new Uint8Array(tileW * tileH * 4); gl.readPixels(viewport.x, viewport.y, tileW, tileH, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
        const background = [...bytes.subarray(0, 3)]; let ink = 0, edgeInk = 0;
        for (let y = 0; y < tileH; y++) for (let x = 0; x < tileW; x++) {
          const at = (y * tileW + x) * 4;
          if (bytes[at] !== background[0] || bytes[at + 1] !== background[1] || bytes[at + 2] !== background[2]) { ink++; if (x < 2 || y < 2 || x >= tileW - 2 || y >= tileH - 2) edgeInk++; }
        }
        assert(ink > 20, row.id + ': blank GPU framebuffer tile');
        const resolvedAnchors = lib.draws.filter(d => d.jointTo).map(d => ({ id: d.id, slot: d.layer.slot, ...anchorAt(body, d.layer.slot, direction) }));
        const emitted = lib.draws.filter(d => d.jointTo && anchorAt(body, d.layer.slot, direction).anchor
          && r.spriteBatches.some(b => b.tex === d.sheet.tex && b.count > 0)).map(d => ({ id: d.id, slot: d.layer.slot, frame: d.frame }));
        const label = document.createElement('div'); label.style.cssText = `position:absolute;left:${direction * tileW + 4}px;top:${top - labelH + 2}px;width:${tileW - 8}px;height:${labelH}px;font-size:11px;z-index:2;overflow:hidden;color:${reason ? '#ffc98c' : '#e9edf4'}`;
        label.textContent = `${row.id} ${['S','SW','W','NW','N','NE','E','SE'][direction]} | ${row.category ?? action} f${body.frame} | cam${Math.round(heading * 180 / Math.PI)}°${reason ? ' | UNAVAILABLE' : ''}`;
        if (row.showGrips) {
          const state = slot => { const info = resolvedAnchors.find(info => info.slot === slot); return !info ? 'not-submitted' : info.anchor ? 'grip' : 'occluded'; };
          label.style.whiteSpace = 'pre';
          label.textContent = `${row.id} ${directionNames[direction]} | ${action} f${body.frame}\ncam${Math.round(heading * 180 / Math.PI)}° P:${state('weapon')} O:${state('offhand')}`;
        }
        label.title = reason ?? row.id; document.body.append(label);
        cells.push({ id: row.id, category: row.category, action, requestedAction, clip: body.anim, frame: body.frame, phase, direction: directionNames[direction], cameraHeadingDegrees: heading * 180 / Math.PI,
          worldYawDegrees: yaw * 180 / Math.PI, unavailable: reason ?? null, availabilityPose,
          availabilityBySlot: row.category ? availabilityBySlot : undefined, resolvedAnchors, emitted, GPUinstances: r.sprites.count,
          framebufferInk: ink, framebufferEdgeInk: edgeInk, distance: camera.settings.distance });
      }
      gl.finish(); return { width, height, cells, renderer: gl.getParameter(gl.RENDERER), vendor: gl.getParameter(gl.VENDOR) };
    }, { title, rows, tileW, tileH, labelH, headerH, width, height, models: preserved.characters });
    const path = join(output, name + '.png'); await page.screenshot({ path, fullPage: true });
    writeFileSync(join(output, name + '.json'), JSON.stringify(result, null, 2) + '\n');
    const entry = { name, image: path, ...result }; if (includeInReport) sheets.push(entry);
    console.log('LIVE_FIT_SHEET ' + JSON.stringify({ name, cells: result.cells.length, unavailable: result.cells.filter(c => c.unavailable).length, edgeContacts: result.cells.filter(c => c.framebufferEdgeInk).length }));
    return entry;
  }
  if (christianHeavyOnly) {
    for (const [frame, phase] of [[0, 0], [1, .38], [2, 1]]) {
      const proof = await sheet('christian-heavy-f' + frame,
        `Christian heavy frame ${frame} | actual painted body and independent flaming sword | all eight authored camera-relative views`,
        [{ id: 'christian', action: 'heavy', phase, showGrips: true, distanceScale: 1.4 }]);
      assert.ok(proof.cells.every(c => c.frame === frame && c.clip === 'heavy'), 'Requested heavy pose was not rendered');
      assert.ok(proof.cells.every(c => c.framebufferEdgeInk === 0), 'Scoped heavy review must include the complete body and blade, not crop the pose');
    }
    writeFileSync(join(output, 'christian-heavy-report.json'), JSON.stringify({
      schema: 'christian-heavy-live-fit-v1', manifestSha256: manifestHash, actors: 1, views: 8, frames: 3,
      tiles: sheets.reduce((n, s) => n + s.cells.length, 0), humanApprovalRequired: true,
      purpose: 'Scoped anatomy/weapon fit review only. Does not replace the separate strict all-roster movement/co-op GPU gate.',
      cells: sheets.flatMap(s => s.cells.map(c => ({ sheet: s.name, ...c }))),
    }, null, 2) + '\n');
    return;
  }
  if (npcIdleOnly || npcRunOnly || npcHeavyOnly) {
    const action = npcHeavyOnly ? 'heavy' : npcRunOnly ? 'run' : 'idle', sampledPhase = npcHeavyOnly ? .42 : npcRunOnly ? .5 : 0;
    const stem = 'npc-default-' + action;
    const signatureRoster = Object.keys(manifest.characters).filter(id => manifest.characters[id].jointAttachment).sort();
    const selected = Object.keys(manifest.characters).filter(id => !heroes.includes(id) && manifest.characters[id].jointAttachment).sort();
    assert.equal(selected.length, 22, 'Expected exactly the 22 current non-hero default-joint actors');
    if (npcHeavyOnly) assert.equal(signatureRoster.length, 32, 'Expected the actual 32-actor default-signature roster');
    const actual = await page.evaluate(selected => selected.map(id => {
      const c = window.__game.sprites.get(id);
      return { id, jointAttachment: c.jointAttachment, equipmentLayers: c.equipmentLayers ?? [] };
    }), selected);
    for (const c of actual) {
      assert.equal(c.jointAttachment, manifest.characters[c.id].jointAttachment, c.id + ': runtime/default snapshot changed');
      assert.deepEqual(c.equipmentLayers, manifest.characters[c.id].equipmentLayers ?? [], c.id + ': runtime/default layers differ from report snapshot');
    }
    for (let offset = 0; offset < selected.length; offset += 8) {
      const number = String(Math.floor(offset / 8) + 1).padStart(3, '0');
      await sheet(stem + '-' + number,
        `Non-hero default signature ${action} review ${number} | original body + ACTUAL manifest defaults, no extra gear | eight views`,
        selected.slice(offset, offset + 8).map(id => ({ id, action, heading: 0, phase: sampledPhase })));
    }
    if (npcRunOnly) for (const cell of sheets.flatMap(s => s.cells)) {
      assert.match(cell.clip, /^run(?:_unarmed)?$/, cell.id + ': run gallery must not resolve to idle/combat');
      assert.equal(cell.phase, .5, cell.id + ': deterministic authored mid-stride snapshot');
    }
    if (npcHeavyOnly) for (const cell of sheets.flatMap(s => s.cells)) {
      assert.match(cell.clip, /^heavy(?:_unarmed)?$/, cell.id + ': heavy gallery must resolve to the actual authored heavy clip');
      assert.equal(cell.phase, .42, cell.id + ': deterministic authored contact pose');
      for (const info of cell.resolvedAnchors) if (info.anchor) {
        assert.equal(info.source, 'pose-track', cell.id + '/' + info.slot + ': combat grip must use its actual pose track');
      }
    }
    let categoryWeaponCheck;
    if (npcHeavyOnly) {
      const weapon = categories.find(category => category.category === 'weapon');
      const proof = await sheet('npc-category-weapon-availability',
        'Category resolver proof | actual heavy pose + sword; Copyist has no authored heavy clip | eight views',
        ['councilor', 'copyist'].map(id => ({ ...weapon, prop: weapon.id, id, phase: .42 })), false);
      for (const cell of proof.cells.filter(cell => cell.id === 'councilor')) {
        assert.equal(cell.unavailable, null, 'Councilor heavy weapon must not use its null idle socket as the availability gate');
        assert.equal(cell.clip, 'heavy'); assert.equal(cell.phase, .42);
        assert.ok(cell.emitted.some(layer => layer.id === 'weapon_sword' && layer.slot === 'weapon'), 'Councilor category sword must actually reach the GPU');
        assert.equal(cell.availabilityBySlot.weapon[ ['S','SW','W','NW','N','NE','E','SE'].indexOf(cell.direction) ].source, 'pose-track');
      }
      for (const cell of proof.cells.filter(cell => cell.id === 'copyist')) {
        assert.equal(cell.unavailable, 'no authored heavy clip', 'Do not invent combat artwork or grips for Copyist');
        assert.equal(cell.emitted.length, 0, 'Unavailable Copyist combat must not receive a fake weapon');
      }
      categoryWeaponCheck = { schema: 'npc-category-weapon-availability-v1', manifestSha256: manifestHash,
        image: proof.image, cells: proof.cells, humanApprovalRequired: true };
      writeFileSync(join(output, 'npc-category-weapon-availability-report.json'), JSON.stringify(categoryWeaponCheck, null, 2) + '\n');
      console.log('NPC_CATEGORY_WEAPON_CHECK ' + JSON.stringify({ councilorHeavySwordViews: 8, copyistUnavailableViews: 8, reason: 'no authored heavy clip' }));
    }
    const report = { schema: stem + '-live-fit-v1', manifestSha256: manifestHash, url: base,
      actors: selected.length, views: 8, tiles: sheets.reduce((n, s) => n + s.cells.length, 0),
      action, sampledPhase, signatureRosterActors: signatureRoster.length,
      purpose: `Human review for props already painted into ${action} bodies plus default signature layers. No policy/art/grip edits; this is not automatic visual approval.`,
      sampling: npcHeavyOnly ? 'One actual authored contact pose per direction, phase 0.42; actual default signature layers, including independently anchored offhands. Not certification of every combat frame.'
        : npcRunOnly ? 'One actual authored mid-stride pose per direction, phase 0.5; not certification of every run-cycle frame.' : 'First idle pose per direction.',
      method: 'Single isolated browser/page and original production WebGL2 context; real viewport/framebuffer screenshots, DOM annotation only.',
      humanApprovalRequired: true, defaultLayers: actual, categoryWeaponCheck: categoryWeaponCheck ? join(output, 'npc-category-weapon-availability-report.json') : undefined,
      sheets: sheets.map(s => ({ name: s.name, image: s.image, width: s.width, height: s.height, cells: s.cells.length })),
      cells: sheets.flatMap(s => s.cells.map(c => ({ sheet: s.name, ...c }))) };
    const reportPath = join(output, stem + '-report.json');
    writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n');
    console.log('NPC_DEFAULT_' + action.toUpperCase() + '_REPORT ' + JSON.stringify({ path: reportPath, actors: report.actors, tiles: report.tiles, sheets: sheets.length }));
    return;
  }
  if (cycle) {
    const rowsFor = (id, heading) => cycle.plan.filter(p => p.id === id && ['heavy','ranged'].includes(p.action))
      .flatMap(p => p.phases.map((phase, frame) => ({ id, heading, action: p.action, phase, expectedFrame: frame, expectedClip: p.clip, showGrips: true })));
    for (const id of heroes) {
      const rows = [0, Math.PI / 2].flatMap(heading => [{ id, heading, action: 'idle', phase: 0, showGrips: true }, ...rowsFor(id, heading)]);
      for (let offset = 0; offset < rows.length; offset += 12) await sheet('hero-' + id + '-cycle-' + String(offset / 12 + 1).padStart(2, '0'),
        id + ' | EVERY heavy/ranged frame + idle | actual default gear | cameras 0° + 90° | P/O are authored grip states', rows.slice(offset, offset + 12));
    }
    const npcIds = cycle.plan.map(p => p.id).filter((id, index, all) => !heroes.includes(id) && all.indexOf(id) === index);
    assert.equal(npcIds.length, 22, 'Expected all 22 signature NPCs in full-cycle approval galleries');
    let pageNumber = 0;
    for (let index = 0; index < npcIds.length; index += 2) {
      const rows = npcIds.slice(index, index + 2).flatMap(id => rowsFor(id, 0));
      for (let offset = 0; offset < rows.length; offset += 12) await sheet('npc-combat-cycle-' + String(++pageNumber).padStart(3, '0'),
        'Signature NPCs | EVERY heavy/ranged frame | actual default primary/offhand gear | P/O are authored grip states', rows.slice(offset, offset + 12));
    }
  } else for (const id of heroes) await sheet('hero-' + id, id + ' | canonical default/signature gear | idle/heavy/ranged | camera 0° + 90°',
    [0, Math.PI / 2].flatMap(heading => ['idle', 'heavy', 'ranged'].map(action => ({ id, heading, action }))));
  if(args.includes('--dodge-cycle'))for(const id of [...heroes,'masked_eight','masked_eight_hare'])await sheet('dodge-'+id,
    id+' | idle vs ALL SIX roll poses | canonical stowed gear | all eight views',
    [{id,action:'idle',phase:0,compareScale:true},...Array.from({length:6},(_,frame)=>({id,action:'dodge',phase:(frame+.25)/6,expectedFrame:frame,expectedClip:'dodge',compareScale:true}))]);
  for (const id of ['councilor', 'copyist']) await sheet('npc-' + id + '-nine-categories', id + ' | nine requested slot categories; unsupported fits explicitly labelled',
    categories.map(category => ({ ...category, prop: category.id, id })));
  const creatureRows = ['gray_hound', 'leviathan', 'sparrow', 'lothen'].flatMap(id =>
    ['core', ...(Object.hasOwn(manifest.characters[id].equipmentSlots, 'neck') ? ['neck'] : [])].map(category =>
      ({ id, category, prop: category === 'neck' ? 'accessory_collar' : 'accessory_pendant', slots: [category] })));
  await sheet('creatures-species-slots', 'Creature/instrument fits | authored core/neck only, no invented humanoid joints', creatureRows);
  const report = { schema: 'directional-live-fit-v1', manifestSha256: manifestHash, url: base,
    assetFingerprint: frozenAssets?.fingerprint, combatCycleReport: cycle ? join(output, 'combat-full-cycle-report.json') : undefined,
    method: 'One isolated browser/page/context; original loaded production WebGL2 renderer and joint textures; real framebuffer screenshots with DOM-only labels, never source body Canvas composites.',
    humanApprovalRequired: true, headsAndPairedLimbsNotInvented: true,
    sheets: sheets.map(s => ({ name: s.name, image: s.image, width: s.width, height: s.height, cells: s.cells.length })),
    unavailable: sheets.flatMap(s => s.cells.filter(c => c.unavailable).map(c => ({ sheet: s.name, id: c.id, category: c.category, reason: c.unavailable }))),
    framebufferEdgeContacts: sheets.flatMap(s => s.cells.filter(c => c.framebufferEdgeInk).map(c => ({ sheet: s.name, ...c }))) };
  writeFileSync(join(output, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log('LIVE_FIT_REPORT ' + join(output, 'report.json'));
}

try {
  const page = await makePage();
  await healthy(page);
  if (!galleriesOnly) {
  // Real keyboard -> fixed simulation -> collision -> interpolated sprite path.
  const start = await page.evaluate(() => {
    const g = window.__game, s = g.sim, grid = s.arena.grid, t = s.playerTf, candidates = [];
    for (let z = 2; z < grid.h - 6; z++) for (let x = 2; x < grid.w - 2; x++) {
      let open = true;
      for (let dz = -1; dz <= 5; dz++) for (let dx = -1; dx <= 1; dx++) if (grid.solid[grid.idx(x + dx, z + dz)] > .05) open = false;
      if (open) candidates.push({ x: grid.x0 + x + .5, z: grid.z0 + z + .5 });
    }
    candidates.sort((a, b) => Math.hypot(a.x - t.x, a.z - t.z) - Math.hypot(b.x - t.x, b.z - t.z));
    if (!candidates.length) throw new Error('No walkable corridor for real movement smoke');
    const spot = candidates[0]; Object.assign(t, { x: spot.x, px: spot.x, z: spot.z, pz: spot.z, vx: 0, vz: 0, yaw: 0 });
    g.cam.yaw = 0; g.cam.snap(t.x, t.y, t.z, 0); g.sprites.forget(s.player.e);
    return spot;
  });
  await frames(page, 4); await page.keyboard.down('KeyW');
  const walking = await samplePlayer(page, 28); await page.keyboard.up('KeyW');
  check('natural world movement selects run and advances visible gait',
    walking.some(s => Math.hypot(s.x - start.x, s.z - start.z) > .15) && walking.some(s => /^run(?:_|$)/.test(s.anim))
    && new Set(walking.filter(s => /^run(?:_|$)/.test(s.anim)).map(s => s.frame)).size > 1, walking);
  await frames(page, 8); const resting = await samplePlayer(page, 8);
  check('stopped displacement returns to idle/ready', resting.every(s => /^(idle|ready)(?:_|$)/.test(s.anim)), resting);

  const wall = await page.evaluate(() => {
    const g = window.__game, s = g.sim, grid = s.arena.grid, t = s.playerTf, radius = s.playerActor.radius;
    for (let z = 1; z < grid.h - 1; z++) for (let x = 1; x < grid.w - 1; x++) {
      if (grid.solid[grid.idx(x, z)] > .05 || grid.solid[grid.idx(x, z - 1)] > .05 || grid.solid[grid.idx(x, z + 1)] < 1.5) continue;
      const wx = grid.x0 + x + .5, wz = grid.z0 + z + 1 - radius;
      Object.assign(t, { x: wx, px: wx, z: wz, pz: wz, vx: 0, vz: 0, yaw: 0 });
      g.cam.yaw = 0; g.cam.snap(wx, t.y, wz, 0); g.sprites.forget(s.player.e);
      return { x: wx, z: wz };
    }
    throw new Error('No physical collision wall for blocked movement smoke');
  });
  await page.keyboard.down('KeyW'); await frames(page, 12);
  const blocked = await samplePlayer(page, 12); await page.keyboard.up('KeyW');
  const firstBlocked = blocked[0];
  check('held movement into a real wall does not run in place', blocked.every(s =>
    Math.hypot(s.x - firstBlocked.x, s.z - firstBlocked.z) < 1e-4 && /^(idle|ready)(?:_|$)/.test(s.anim)), { wall, blocked });

  // Join through the real controller picker, then give both real co-op cameras
  // different headings. Observe renderer output for each viewport separately.
  const releasePad = async () => { await page.evaluate(() => window.__directionPads.set(0, 0)); await frames(page, 3); };
  const pressA = () => page.evaluate(() => window.__directionPads.set(0, 1));
  await releasePad(); await pressA(); await page.waitForSelector('.coop-picker'); await releasePad(); await pressA();
  await page.waitForFunction(() => document.querySelector('.coop-picker h2')?.textContent.includes('CHARACTER'));
  await releasePad(); await pressA();
  await page.waitForFunction(() => window.__game.coop || document.querySelector('.coop-picker h2')?.textContent.includes('FIRST HORDE RUN'));
  if (await page.locator('.coop-picker h2').filter({ hasText: 'FIRST HORDE RUN' }).isVisible()) {
    await releasePad(); await pressA(); await page.getByRole('heading', { name: 'CONFIRM STANDARD HORDE' }).waitFor();
    await releasePad(); await page.evaluate(() => window.__directionPads.set(13, 1));
    await page.getByText('▶ Confirm Standard Horde and join').waitFor();
    await page.evaluate(() => window.__directionPads.set(13, 0)); await pressA();
  }
  await page.waitForFunction(() => !!window.__game.coop); await releasePad();
  await page.evaluate(() => {
    const g = window.__game, renderer = g.renderer, original = renderer.render;
    window.__directionViews = [];
    renderer.render = function (...args) {
      const result = original.apply(this, args), vp = args[6], d = g.sprites.draws.find(d => d.entity === g.sim.player.e);
      const batch = d && this.spriteBatches.find(batch => batch.tex === d.sheet.tex);
      const offset = batch ? batch.start * this.sprites.stride : -1;
      window.__directionViews.push({ x: vp?.x ?? 0, yaw: Math.atan2(args[4][0], args[4][2]), time: g.sim.time,
        anim: d?.anim, frame: d?.frame, dir: d?.directions.get(vp?.id ?? `${vp?.x ?? 0}:${vp?.y ?? 0}`),
        uv: offset < 0 ? [] : Array.from(this.sprites.data.slice(offset + 4, offset + 8)) });
      if (window.__directionViews.length > 12) window.__directionViews.shift();
      return result;
    };
    window.__restoreDirectionRender = () => { renderer.render = original; };
    g.cam.yaw = 0; g.coop.cam.yaw = Math.PI / 2;
  });
  await frames(page, 4);
  const coopViews = await page.evaluate(() => window.__directionViews.slice(-2));
  check('real co-op viewports select independent directions without advancing animation twice', coopViews.length === 2
    && coopViews[0].x !== coopViews[1].x && Number.isInteger(coopViews[0].dir) && Number.isInteger(coopViews[1].dir) && coopViews[0].dir !== coopViews[1].dir
    && coopViews[0].frame === coopViews[1].frame && coopViews[0].time === coopViews[1].time, coopViews);
  console.log('COOP_CAMERA_SAMPLES ' + JSON.stringify(coopViews));
  await page.evaluate(() => { window.__restoreDirectionRender(); window.__game.pause(); }); await frames(page, 3);
  const beforePause = await samplePlayer(page, 1); await frames(page, 5); const afterPause = await samplePlayer(page, 1);
  check('pause freezes simulation and sprite frame', beforePause[0].time === afterPause[0].time && beforePause[0].frame === afterPause[0].frame, { beforePause, afterPause });
  } else await page.evaluate(() => window.__game.pause());

  // Each roster entry is submitted to the production WebGL renderer. Suppress
  // unrelated world/FX geometry only for this isolated, paused actor fixture.
  await page.evaluate(async () => {
    const root = new URL('.', location.href);
    const { OrbitCamera } = await import(new URL('__direction-fixture/camera.js', root).href);
    const { Grid } = await import(new URL('__direction-fixture/grid.js', root).href);
    const { spriteFrame } = await import(new URL('__direction-fixture/sprites.js', root).href);
    const grid = new Grid(-32, -32, 64, 64); grid.solid.fill(0); grid.navCost.fill(1);
    const g = window.__game, r = g.renderer;
    const anchorAt = (body, slot, view) => {
      const c = body.character, track = body.sheet.anchors?.[slot], fallback = c.equipmentSlots?.[slot];
      const rowFor = count => {
        if (count === 1) return 0;
        const name = ['S','SW','W','NW','N','NE','E','SE'][view], mapped = c.mirror ? ({ NE:'NW', E:'W', SE:'SW' }[name] ?? name) : name;
        return c.order.indexOf(mapped);
      };
      const row = track ? rowFor(body.sheet.rows) : Array.isArray(fallback) ? rowFor(fallback.length) : 0;
      return { source: track ? 'pose-track' : fallback ? 'identity-socket' : 'none', row, frame: body.frame,
        anchor: (track ? track[row]?.[body.frame] : Array.isArray(fallback) ? fallback[row] : fallback) ?? null };
    };
    window.__directionFixture = { grid, OrbitCamera, spriteFrame, anchorAt, worldCount: r.worldCount, dynCount: r.dynCount };
    window.__directionSuspend = true;
  });
  if (!galleriesOnly) {
  const coverage = {}, pixelGaps = [], results = [];
  for (let i = 0; i < ids.length; i++) {
    const result = await page.evaluate(({ id, definition, strictEightWay }) => {
      const g = window.__game, lib = g.sprites, r = g.renderer, gl = r.gl, fixture = window.__directionFixture;
      const expect = (ok, message) => { if (!ok) throw new Error(id + ': ' + message); };
      const camera = yaw => {
        const c = new fixture.OrbitCamera(); c.settings.shoulder = 0; c.settings.distance = 7; c.snap(0, 0, 0, yaw);
        c.update(.1, 0, 0, 0, fixture.grid, { ads: 0, shoulderSide: 1, kick: { pitch: 0, yaw: 0 }, shake: [0, 0, 0], fovPunch: 0, aspect: r.w / r.h });
        return c;
      };
      const cameras = Array.from({ length: 8 }, (_, n) => camera(n * Math.PI / 4));
      const names = ['idle', 'run'];
      if (definition.animations.idle_unarmed || definition.animationAliases?.idle_unarmed) names.push('idle_unarmed', 'run_unarmed');
    const samples = [], gaps = [], actionPixels = new Map();
      const saved = { worldCount: r.worldCount, dynCount: r.dynCount, decals: r.decals.count, particles: r.particles.count,
        particlesAlpha: r.particlesAlpha.count, spells: r.spellSprites.count };
      r.worldCount = r.dynCount = r.decals.count = r.particles.count = r.particlesAlpha.count = r.spellSprites.count = 0;
      try {
        for (const requested of names) {
          const unarmed = requested.endsWith('_unarmed'), action = requested.replace(/_unarmed$/, ''), c = lib.get(id);
          lib.clear(); lib.begin(0, 1 / 60); lib.actor(900000, id, action, 0, 0, 0, 0, undefined, 0, 1, 0, { unarmed, groundY: 0 });
          const d = lib.draws[0], s = d.sheet;
          expect(d.id === id && !d.character.procedural, requested + ': identity substitution');
          expect(d.anim === lib.animation(c, action, { unarmed }), requested + ': missing same-id action');
          expect(s.img?.complete && s.img.naturalWidth > 0, requested + ': image not decoded');
          const kind = s.rows === 1 ? s.mirrorFacing ? 'singleViewMirrored' : 'singleViewFixed' : c.mirror ? 'mirroredDirectional' : 'eightAuthoredRows';
          if (strictEightWay) expect(s.rows === 8 && !c.mirror && (definition.directionOrder?.length === 8
            || id === 'orc_grunt' && definition.animations[d.anim]?.image.startsWith('orc_grunt/')), requested + ': release requires eight authored directions (only approved retained Grunt may use implicit DIRS)');
          const uvSamples = [], rows = new Set(), selectedDirections = new Set();
          for (let view = 0; view < 8; view++) {
            const cam = cameras[view], frame = d.frame;
            r.render(cam.vp, cam.eye, cam.right, cam.up, cam.fwd, g.scene);
            expect(r.sprites.count >= 1 && r.sprites.count <= lib.draws.length, requested + ': GPU body/layer submission mismatch');
            expect(gl.getError() === gl.NO_ERROR && !gl.isContextLost(), requested + ': WebGL error');
            expect(d.frame === frame, requested + ': camera advanced gait');
            const bodyBatch = r.spriteBatches.find(batch => batch.tex === s.tex);
            expect(bodyBatch?.count === 1, requested + ': canonical body must be submitted exactly once');
            const data = r.sprites.data, offset = bodyBatch.start * r.sprites.stride, uv = Array.from(data.slice(offset + 4, offset + 8)), dir = d.directions.get('0:0');
            expect(dir === (4 + view) % 8, requested + ': incorrect camera-relative sector ' + view);
            selectedDirections.add(dir);
            let direction = ['S', 'SW', 'W', 'NW', 'N', 'NE', 'E', 'SE'][dir];
            if (c.mirror) direction = ({ NE: 'NW', E: 'W', SE: 'SW' })[direction] ?? direction;
            const row = s.rows === 1 ? 0 : c.order.indexOf(direction); rows.add(row);
            const rect = s.frameRects?.[row]?.[d.frame] ?? [((s.sourceColumn ?? 0) + d.frame) * s.fw, ((s.sourceRow ?? 0) + row) * s.fh, s.fw, s.fh];
            const expectedUV = [rect[0] / s.w, rect[1] / s.h, (rect[0] + rect[2]) / s.w, (rect[1] + rect[3]) / s.h];
            const flip = c.mirror && [5, 6, 7].includes(dir) || s.rows === 1 && s.mirrorFacing && [5, 6, 7].includes(dir);
            if (flip) [expectedUV[0], expectedUV[2]] = [expectedUV[2], expectedUV[0]];
            expect(uv.every((v, k) => Number.isFinite(v) && Math.abs(v - expectedUV[k]) < 1e-6), requested + ': wrong GPU UVs');
            uvSamples.push(uv);
          }
          expect(selectedDirections.size === 8, requested + ': missing camera sectors');
          expect(rows.size === (s.rows === 1 ? 1 : c.mirror ? 5 : 8), requested + ': incomplete actual row coverage');
          const half = Math.floor(r.w / 2), frame = d.frame;
          for (const [n, cam] of [cameras[0], cameras[2]].entries()) r.render(cam.vp, cam.eye, cam.right, cam.up, cam.fwd, g.scene, { x: n * half, y: 0, w: n ? r.w - half : half, h: r.h });
          expect(d.frame === frame && d.directions.get('0:0') !== d.directions.get(`${half}:0`), requested + ': co-op direction state leaked');

          const canvas = document.createElement('canvas'); canvas.width = s.w; canvas.height = s.h;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          // Atlas coordinates stay in original logical pixels when a smaller texture is loaded.
          // Expand with nearest sampling for coverage checks, rather than inspecting blank canvas.
          ctx.imageSmoothingEnabled = false; ctx.drawImage(s.img, 0, 0, s.w, s.h);
          const pixels = ctx.getImageData(0, 0, s.w, s.h).data, rowHashes = [];
          for (let row = 0; row < s.rows; row++) {
            const hashes = [];
            for (let f = 0; f < s.frames; f++) {
              const [x, y, w, h] = s.frameRects?.[row]?.[f] ?? [((s.sourceColumn ?? 0) + f) * s.fw, ((s.sourceRow ?? 0) + row) * s.fh, s.fw, s.fh];
              let hash = 2166136261, ink = 0, minX = x + w, maxX = x - 1, minY = y + h, maxY = y - 1;
              for (let py = y; py < y + h; py++) for (let px = x; px < x + w; px++) {
                if (pixels[(py * s.w + px) * 4 + 3] > 8) {
                  ink++; minX = Math.min(minX, px); maxX = Math.max(maxX, px); minY = Math.min(minY, py); maxY = Math.max(maxY, py);
                }
              }
              hash = Math.imul(hash ^ (maxX - minX + 1), 16777619); hash = Math.imul(hash ^ (maxY - minY + 1), 16777619);
              for (let py = minY; py <= maxY; py++) for (let px = minX; px <= maxX; px++) {
                const at = (py * s.w + px) * 4, alpha = pixels[at + 3];
                for (let channel = 0; channel < 4; channel++) hash = Math.imul(hash ^ (channel === 3 || alpha ? pixels[at + channel] : 0), 16777619);
              }
              expect(ink > 0, requested + ': empty direction/frame ' + row + '/' + f); hashes.push(hash >>> 0);
            }
            if (new Set(hashes).size < 2) gaps.push(requested + ': static/translation-only direction ' + row);
            rowHashes.push([...new Set(hashes)].sort((a, b) => a - b).join(','));
          }
          if (s.rows > 1 && new Set(rowHashes).size !== s.rows) gaps.push(requested + ': repeated direction rows');
          actionPixels.set(requested, rowHashes.join('|'));

          if (action === 'run') {
            const stride = s.strideLength ?? c.anims.get('run')?.strideLength ?? c.strideLength ?? c.worldHeight * 1.25;
            const gaitFrames = new Set(); let z = 0, time = 0;
            const pose = (freeze = false, dy = 0, motionDt = 1 / 60) => {
              time += 1 / 60; lib.begin(time, motionDt); lib.actor(900000, id, 'run', 0, 0, dy, z, undefined, 0, 1, 0, { unarmed, freeze, groundY: 0 });
              const draw = lib.draws[0]; gaitFrames.add(draw.frame); return draw.frame;
            };
            for (let step = 0; step < 48; step++) {
              z += stride / 48; pose();
              if (step % 8 === 0) { const cam = cameras[0]; r.render(cam.vp, cam.eye, cam.right, cam.up, cam.fwd, g.scene); }
            }
            expect(gaitFrames.size > 1, requested + ': gait failed to advance with world displacement');
            pose(); pose(); // Settle before testing frozen position consumption.
            const held = pose(true); for (let step = 0; step < 6; step++) { z += stride / 16; expect(pose(true) === held, requested + ': hitstop advanced gait'); }
            expect(pose(false, 0, .1) === held, requested + ': resume caught up frozen displacement');
            pose(); const planted = pose(); for (let step = 0; step < 6; step++) expect(pose() === planted, requested + ': blocked displacement kept walking');
            const bob = pose(false, .4); expect(pose(false, .8) === bob, requested + ': vertical bob advanced ground gait');
            const paused = pose(false, .8, 0); z += .05; expect(pose(false, .8, 0) === paused, requested + ': zero motionDt advanced gait');
          }
          samples.push({ action: requested, clip: d.anim, rows: s.rows, kind, cameras: uvSamples.length });
          canvas.width = canvas.height = 0;
        }
        for (const suffix of ['', '_unarmed']) if (actionPixels.has('idle' + suffix) && actionPixels.has('run' + suffix)
          && actionPixels.get('idle' + suffix) === actionPixels.get('run' + suffix)) gaps.push(id + suffix + ': identical idle/run poses');
      } finally {
        r.worldCount = saved.worldCount; r.dynCount = saved.dynCount; r.decals.count = saved.decals;
        r.particles.count = saved.particles; r.particlesAlpha.count = saved.particlesAlpha; r.spellSprites.count = saved.spells;
      }
      return { id, samples, pixelGaps: gaps };
    }, { id: ids[i], definition: manifest.characters[ids[i]], strictEightWay });
    results.push(result); pixelGaps.push(...result.pixelGaps.map(gap => result.id + '/' + gap));
    for (const sample of result.samples) coverage[sample.kind] = (coverage[sample.kind] ?? 0) + 1;
    if ((i + 1) % 15 === 0) console.log('ROSTER_PROGRESS ' + JSON.stringify({ checked: i + 1, total: ids.length }));
  }
  runReport.rosterCoverage = { roster: results.length, strictEightWay, byAction: coverage,
    clips: results.reduce((n, r) => n + r.samples.length, 0), pixelGaps,
    note: 'Pixel uniqueness detects exact duplicates; semantic facing and identity still require artwork review.' };
  console.log('SPRITE_DIRECTION_RUNTIME_COVERAGE ' + JSON.stringify(runReport.rosterCoverage));
  assert.deepEqual(pixelGaps, [], 'Repeated direction rows or static animation poses');
  runReport.equipment = await modularGPUChoices(page);
  }
  const cycle = combatFullCycle ? await combatCycleGPU(page) : undefined;
  if (cycle) runReport.combatCycle = { actors: cycle.actors, actions: cycle.actions, views: cycle.views, headings: cycle.headings,
    GPUsubmissions: cycle.GPUsubmissions, maximumJointError: cycle.maximumJointError, report: join(output, 'combat-full-cycle-report.json') };
  if (liveFit || galleriesOnly) await liveFitGalleries(page, cycle);
  await frames(page, 3); await healthy(page);
  assert.deepEqual(errors, [], 'Browser runtime exceptions'); assert.deepEqual(assetFailures, [], 'Sprite request failures');
  assert.deepEqual(archiveRequests, [], 'Archived model resources loaded');
  const favicon404 = consoleErrors.filter(e => /\/favicon\.ico(?:\?|$)/.test(e.url) && /404/.test(e.text));
  if (favicon404.length) console.log('NON_SPRITE_RESOURCE_GAPS ' + JSON.stringify(favicon404));
  assert.deepEqual(consoleErrors.filter(e => !favicon404.includes(e)), [], 'Browser console errors');
  if (frozenAssets) assert.deepEqual(runtimeFingerprint(), frozenAssets, 'Runtime manifest/atlas/mask bytes changed during final GPU QA');
  Object.assign(runReport, { mechanicalPass: true, completedAt: new Date().toISOString(), errors, assetFailures, archiveRequests, nonSpriteResourceGaps: favicon404 });
  mkdirSync(output, { recursive: true }); writeFileSync(join(output, runReportName), JSON.stringify(runReport, null, 2) + '\n');
  console.log('GPU_MECHANICAL_REPORT ' + join(output, runReportName));
  console.log('PASS ' + (galleriesOnly ? 'actual WebGL live-fit galleries' : 'all 91 identities, idle/run/unarmed, 8 camera sectors, equipment choices, independent real co-op cameras, physical movement/wall, pause/hitstop and displacement gait') + '; clean WebGL; mechanical QA only, runtime art approval requires main visual review');
} catch (error) {
  Object.assign(runReport, { mechanicalPass: false, completedAt: new Date().toISOString(), failure: error.message, errors, consoleErrors, assetFailures, archiveRequests });
  try { mkdirSync(output, { recursive: true }); writeFileSync(join(output, runReportName), JSON.stringify(runReport, null, 2) + '\n'); }
  catch (reportError) { console.error('GPU_REPORT_WRITE_FAILED ' + reportError.message); }
  console.error('DIRECTION_SMOKE_DIAGNOSTIC ' + JSON.stringify({ errors, consoleErrors, assetFailures, archiveRequests,
    page: await activePage?.evaluate(() => ({ url: location.href, game: !!window.__game, paused: window.__game?.paused,
      spriteErrors: window.__game?.sprites.errors, visibleError: document.querySelector('#sprite-load-error')?.textContent })).catch(() => null) }));
  throw error;
} finally { await browser.close(); }
