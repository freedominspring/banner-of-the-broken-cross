// Finite, coordinator-slot-only unit test group; no npm lifecycle/prebuild.
// Never use the game, release paths, phone, caches or temp directories on C:.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync, realpathSync } from 'node:fs';
import { resolve, join, relative, isAbsolute, dirname } from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { acquireHeavyJob } from './heavy-job-lock.mjs';

const root = resolve(import.meta.dirname, '..');
assert.equal(process.env.BBC_WALLBUY_TEST_SLOT, 'released', 'Wait for explicit CEO safe-slot release');
const phase = process.env.BBC_UNIT_PHASE;
assert.ok(phase === 'icons' || phase === 'policy', 'Explicit separately admitted icons/policy phase required');
const scratch = resolve(process.env.BBC_TEST_SCRATCH ?? '');
assert.match(scratch, /^D:\\BBC-Wallbuy-v0271-LightQA\\run-[a-z0-9-]+$/i, 'Explicit owned D scratch leaf required');
assert.ok(!existsSync(scratch), 'Never overwrite an earlier QA run');
assert.ok(existsSync('D:\\'), 'No C fallback when D is unavailable');
const samePath = (a, b) => resolve(a).toLowerCase() === resolve(b).toLowerCase();
for (const key of ['TEMP', 'TMP', 'TMPDIR']) assert.ok(samePath(process.env[key] ?? '', scratch), key + ' must be the owned D leaf');
assert.ok(samePath(process.env.LOCALAPPDATA ?? '', join(scratch, 'user-data')), 'Test-private LOCALAPPDATA must be under the owned D leaf');
assert.equal(process.env.NODE_DISABLE_COMPILE_CACHE, '1', 'Disable implicit Node compile-cache writes');
assert.ok(!process.env.NODE_V8_COVERAGE, 'No inherited coverage-output path');

if (!process.argv.includes('--worker')) {
  // One owned process tree, one overall deadline including initialization/close.
  // No app-wide process names, unrelated PIDs, service or persistent watchdog.
  const started = Date.now(), child = spawn(process.execPath, ['--max-old-space-size=128', fileURLToPath(import.meta.url), '--worker'],
    { cwd: root, env: process.env, windowsHide: true, stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
  let timedOut = false, treeKillSucceeded = null, directKillFallbackUsed = false, workerRSS = 0, supervisorRSS = process.memoryUsage().rss;
  child.on('message', message => { if (message?.type === 'rss' && Number.isFinite(message.bytes)) workerRSS = Math.max(workerRSS, message.bytes); });
  const sample = setInterval(() => { supervisorRSS = Math.max(supervisorRSS, process.memoryUsage().rss); }, 1000);
  const deadline = setTimeout(() => {
    timedOut = true;
    console.error('Focused unit phase exceeded 180 seconds; cancelling only its owned process tree.');
    if (child.pid) {
      try { execFileSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, timeout: 10000, stdio: 'ignore' }); treeKillSucceeded = true; }
      catch { treeKillSucceeded = false; directKillFallbackUsed = true; child.kill(); }
    }
  }, 180000);
  let code;
  try {
    code = await new Promise((done, reject) => { child.once('error', reject); child.once('close', done); });
  } finally { clearTimeout(deadline); clearInterval(sample); }
  if (existsSync(scratch)) writeFileSync(join(scratch, 'phase.json'), JSON.stringify({
    phase, elapsedMs: Date.now() - started, overallDeadlineMs: 180000, timedOut, exitCode: code, ownedWorkerPID: child.pid,
    treeKillSucceeded, directKillFallbackUsed, independentOwnedTreeHandbackStillRequired: true,
    supervisorObservedPeakRSSBytes: supervisorRSS, runnerWorkerObservedPeakRSSBytes: workerRSS,
    memoryObservationLimit: 'Node supervisor/runner samples only; excludes Vitest test fork/native helper. Not a total process-tree memory cap or pass.',
  }, null, 2) + '\n');
  process.exitCode = timedOut || code !== 0 ? 1 : 0;
} else await runFocusedWorker();

async function runFocusedWorker() {
const parent = dirname(scratch);
if (existsSync(parent)) {
  const parentRel = relative(realpathSync('D:\\'), realpathSync(parent));
  assert.ok(!isAbsolute(parentRel) && !parentRel.startsWith('..'), 'Do not follow an existing scratch parent onto C');
} else mkdirSync(parent);
mkdirSync(scratch);
const testRoot = join(scratch, 'context'); mkdirSync(testRoot);
// Own workspace boundary keeps BOTH Vitest token paths on D even if its first
// token write fails. No shared dependencies are copied or modified.
writeFileSync(join(testRoot, 'package.json'), JSON.stringify({ private: true, type: 'module', workspaces: [] }) + '\n', { flag: 'wx' });
process.chdir(testRoot);
// Volume identity/health/space are independently rechecked by the caller before
// setting this per-process slot; this flag is not itself evidence of a check.
const release = await acquireHeavyJob({ minFreeMB: 768 });
let ctx;
const sample = setInterval(() => process.send?.({ type: 'rss', bytes: process.memoryUsage().rss }), 1000);
try {
  const actual = realpathSync(scratch), rel = relative(realpathSync('D:\\'), actual);
  assert.ok(!isAbsolute(rel) && !rel.startsWith('..'), 'Scratch must remain on the verified D volume');
  const files = phase === 'icons'
    ? ['tests/horde-wall-signs.test.ts', 'tests/horde-floor-content.test.ts', 'tests/client-weapon-integration.test.ts']
    : ['tests/touch-visibility.test.ts', 'tests/native-android-input.test.ts', 'tests/android-signing-policy.test.ts', 'tests/android-build-isolation.test.ts', 'tests/native-test-storage.test.ts'];
  const sources = phase === 'icons'
    ? [...files, 'src/game/horde-wall-signs.ts', 'src/game/render/horde-wall-signs.ts', 'src/game/render/horde-tower.ts', 'src/game/horde-prices.ts']
    : [...files, 'src/engine/input/touch-visibility.ts', 'src/engine/native-android.ts', 'src/engine/android-storage.ts', 'scripts/android-signing-policy.mjs', 'scripts/android-build-isolation.mjs',
      'scripts/android-build.mjs', 'android/app/build.gradle', 'desktop-native/instance.cjs', 'desktop-native/main.cjs', 'scripts/native-desktop-smoke.mjs'];
  const sha = bytes => createHash('sha256').update(bytes).digest('hex');
  const evidence = { phase, startedAt: new Date().toISOString(), sourceCommit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', windowsHide: true }).trim(),
    sources: sources.map(path => ({ path, sha256: sha(readFileSync(join(root, path))) })),
    cacheAndTemp: scratch, testRoot, testDiscoveryDir: root, dotenvDisabled: true,
    tokenPrimaryDirectory: join(scratch, 'user-data', 'vitest'), tokenFallbackDirectory: join(testRoot, 'node_modules', '.vitest'),
    localAppData: process.env.LOCALAPPDATA, singleWorker: true, noLifecycleOrBuild: true, tests: files };
  writeFileSync(join(scratch, 'inputs.json'), JSON.stringify(evidence, null, 2) + '\n');
  // Programmatic inline config prevents config bundling into node_modules/.vite-temp.
  // No package script is invoked; the normal Vite build plugins are not loaded.
  const { startVitest } = await import('vitest/node');
  ctx = await startVitest(files, { config: false, root: testRoot, dir: root, run: true, watch: false, include: files,
    api: false, ui: false, open: false,
    environment: 'node', pool: 'forks', maxWorkers: 1, fileParallelism: false,
    execArgv: ['--max-old-space-size=256'], testTimeout: 120000, cache: false,
    coverage: { enabled: false }, reporters: ['default', 'json'], outputFile: { json: join(scratch, 'tests.json') },
  }, { configFile: false, root: testRoot, envDir: false, cacheDir: join(scratch, 'vite-cache'), publicDir: false,
    server: { watch: null, open: false, fs: { allow: [root, scratch] } },
    optimizeDeps: { noDiscovery: true, include: [] } });
  await ctx?.close(); ctx = undefined;
  const results = JSON.parse(readFileSync(join(scratch, 'tests.json'), 'utf8'));
  assert.equal(results.success, true, 'The actual focused test group failed; retain its JSON result');
  assert.ok(results.numTotalTests > 0, 'No tests executed');
  console.log('Finite wallbuy unit group finished; actual results are in ' + join(scratch, 'tests.json'));
} finally {
  clearInterval(sample); await ctx?.close(); await release();
}
}
