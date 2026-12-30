// Independent mechanical diagnostics; never approves or ingests artwork.
//
// node scripts/preflight-direction-batch.mjs
// node scripts/preflight-direction-batch.mjs --selected --concurrency 2
// node scripts/preflight-direction-batch.mjs --job king_charles-locomotion,bard-locomotion
//
// Default: identities with a selected, visually approved receipt. --selected also
// includes pending-review candidates. All selected sibling jobs of each chosen
// identity participate, matching the packer's shared locomotion/combat scale.
// --job accepts repeated/comma-separated job IDs and restricts that selection.
// --root changes the input project (useful for isolated mechanical fixtures).
// --timeout-ms defaults to 120000 per identity; --concurrency defaults to 2 (max 4).
//
// Only the report under screenshots/directional-review/preflight.json is written
// in the project. Source PNGs and actual row-override strips are HARDLINKED into
// per-identity OS-temp projects. The real plan, receipts, manifest, and packer are
// read-only. No source copies, runtime atlases, approvals, or packing reports are
// created. Cross-volume hardlink failures are reported, never replaced by copies.
// Temporary links/projects are removed after every run, including failed cases.
// Exit 0: all selected cases passed; 1: diagnostics failed/stale; 2: helper error.

import { createHash, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const packerPath = path.join(scriptDirectory, 'pack-directional-sprites.ps1');
const planRelative = 'art-source/directional-sprites/generation-plan.json';
const receiptsRelative = 'art-source/directional-sprites/generated-files.json';
const reportRelative = 'screenshots/directional-review/preflight.json';
const reportMarker = 'DIRECTIONAL_PREFLIGHT_REPORT_V1 ';
const errorMarker = 'DIRECTIONAL_PREFLIGHT_ERROR_V1 ';

// Use a saved, constant wrapper instead of interpolating paths/IDs into shell
// code. Host logs remain readable; the final object/error has a framed JSON line.
const wrapper = String.raw`param([string]$Packer,[string]$Root)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
try {
    # Node may inherit PowerShell 7's module search path. Resolve native 5.1
    # built-ins first rather than accidentally loading incompatible Core modules.
    $nativeModules = [IO.Path]::Combine($PSHOME, 'Modules')
    $env:PSModulePath = $nativeModules + ';' + $env:PSModulePath
    Import-Module ([IO.Path]::Combine($nativeModules, 'Microsoft.PowerShell.Utility', 'Microsoft.PowerShell.Utility.psd1')) -ErrorAction Stop
    $result = & $Packer -Root $Root -AnalyzeOnly
    if ($null -eq $result -or $result.schema -ne 'directional-sprite-packing-v1') { throw 'Packer returned no recognized analysis report.' }
    [Console]::Out.WriteLine('DIRECTIONAL_PREFLIGHT_REPORT_V1 ' + ($result | ConvertTo-Json -Depth 40 -Compress))
    exit 0
} catch {
    $detail = [ordered]@{message=$_.Exception.Message;errorType=$_.Exception.GetType().FullName;fullyQualifiedErrorId=$_.FullyQualifiedErrorId;category=[string]$_.CategoryInfo.Category;position=$_.InvocationInfo.PositionMessage;scriptStackTrace=$_.ScriptStackTrace}
    [Console]::Out.WriteLine('DIRECTIONAL_PREFLIGHT_ERROR_V1 ' + ($detail | ConvertTo-Json -Depth 10 -Compress))
    exit 1
}
`;

function optionsFrom(argv) {
  const options = { root: path.resolve(scriptDirectory, '..'), selected: false, jobs: [], concurrency: 2, timeoutMs: 120000 };
  const value = (i, name) => {
    if (!argv[i + 1] || argv[i + 1].startsWith('--')) throw Error(`Missing value for ${name}`);
    return argv[i + 1];
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--selected') options.selected = true;
    else if (arg === '--approved') options.selected = false;
    else if (arg === '--root') options.root = path.resolve(value(i++, arg));
    else if (arg === '--job') options.jobs.push(...value(i++, arg).split(',').filter(Boolean));
    else if (arg === '--concurrency') options.concurrency = Number(value(i++, arg));
    else if (arg === '--timeout-ms') options.timeoutMs = Number(value(i++, arg));
    else if (arg === '--help') options.help = true;
    else throw Error(`Unknown option: ${arg}`);
  }
  if (!Number.isInteger(options.concurrency) || options.concurrency < 1 || options.concurrency > 4) throw Error('--concurrency must be 1..4');
  if (!Number.isInteger(options.timeoutMs) || options.timeoutMs < 1000 || options.timeoutMs > 600000) throw Error('--timeout-ms must be 1000..600000');
  return options;
}

function under(root, relative) {
  if (typeof relative !== 'string' || !relative || path.isAbsolute(relative) || path.win32.isAbsolute(relative)) throw Error(`Expected repository-relative asset path: ${relative}`);
  const full = path.resolve(root, relative.replaceAll('\\', '/'));
  const delta = path.relative(root, full);
  if (!delta || delta === '..' || delta.startsWith(`..${path.sep}`) || path.isAbsolute(delta)) throw Error(`Path escapes project: ${relative}`);
  return full;
}

async function rejectSymlinks(root, full) {
  for (let cursor = full; ; cursor = path.dirname(cursor)) {
    try {
      if ((await fs.lstat(cursor)).isSymbolicLink()) throw Error(`Symlink/junction is not a packer input/output: ${cursor}`);
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (cursor === root) return;
    if (path.dirname(cursor) === cursor) throw Error('Path is not under the expected root');
  }
}

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
async function fileHash(file) { return hash(await fs.readFile(file)); }
async function readJSON(file) {
  const bytes = await fs.readFile(file);
  return { value: JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, '')), sha256: hash(bytes) };
}

function category(message) {
  if (/source body sizes|body scale|shrink the body|extreme pose|bodyHeight|downsampling|vanished/i.test(message)) return 'scale-or-anchor';
  if (/two substantial|sourceColumns|column map|columnMap|Columns in|clip lengths|clip count|overlapping clip|runtime layout/i.test(message)) return 'column-layout';
  if (/Direction rows|sourceBands|rowMap|missing direction|source row|rowOverrides|declared.*rows/i.test(message)) return 'row-layout';
  if (/repeats|mirrors|duplicate|selected more than once|flip|fabricated/i.test(message)) return 'duplicate-or-mirrored-art';
  if (/clipped|touches.*edge|crop\/image edge|unsafe cut/i.test(message)) return 'clipped-ink';
  if (/empty|opaque|transparent.*background|no visible ink|tiny authored/i.test(message)) return 'empty-or-opaque';
  if (/ENOENT|existing PNG|no such file|cannot find|missing.*source/i.test(message)) return 'missing-source';
  if (/EXDEV|hardlink|cross.*volume/i.test(message)) return 'hardlink-unavailable';
  return 'packer-or-input-error';
}

function invokePacker(executable, wrapperPath, project, timeoutMs) {
  return new Promise(resolve => {
    const started = Date.now();
    const child = spawn(executable, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'RemoteSigned',
      '-File', wrapperPath, '-Packer', packerPath, '-Root', project], { windowsHide: true, shell: false, cwd: project });
    let stdout = '', stderr = '', outputBytes = 0, timedOut = false, outputLimit = false;
    const capture = stream => chunk => {
      outputBytes += chunk.length;
      if (outputBytes > 8 * 1024 * 1024) { outputLimit = true; child.kill(); return; }
      if (stream === 'stdout') stdout += chunk; else stderr += chunk;
    };
    child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
    child.stdout.on('data', capture('stdout')); child.stderr.on('data', capture('stderr'));
    const timer = setTimeout(() => { timedOut = true; child.kill(); }, timeoutMs);
    child.once('error', error => { clearTimeout(timer); resolve({ exitCode: null, durationMs: Date.now() - started, stdout, stderr, spawnError: error.message }); });
    child.once('close', (exitCode, signal) => { clearTimeout(timer); resolve({ exitCode, signal, durationMs: Date.now() - started, stdout, stderr, timedOut, outputLimit }); });
  });
}

function unpackOutput(output) {
  let report, error;
  const logs = [];
  for (const line of output.stdout.split(/\r?\n/)) {
    if (line.startsWith(reportMarker)) report = JSON.parse(line.slice(reportMarker.length));
    else if (line.startsWith(errorMarker)) error = JSON.parse(line.slice(errorMarker.length));
    else logs.push(line);
  }
  return { report, error, stdout: logs.join('\n').trim() };
}

function imageSummary(image) {
  const cells = image.cells ?? [];
  return {
    id: image.id, kind: image.kind, source: image.source, sourceSha256: image.sourceSha256,
    reviewStatus: image.reviewStatus, framePixels: image.framePixels, scale: image.scale,
    sourceBodyHeight: image.sourceBodyHeight, normalizedIdleBodyHeight: image.normalizedIdleBodyHeight,
    calibratedBodyHeight: image.calibratedBodyHeight, calibrationVersion: image.calibrationVersion, coordinateSpace: image.coordinateSpace,
    pivot: image.pivot, deathGroundAlignment: image.deathGroundAlignment, fitConstraint: image.fitConstraint, discardedLowAlphaPixels: image.discardedLowAlphaPixels,
    layout: image.layout, cells: cells.map(cell => ({ row: cell.row, column: cell.column,
      sourceAsset: cell.sourceAsset, sourceRow: cell.sourceRow, sourceColumn: cell.sourceColumn,
      sourceRect: cell.sourceRect, gridRect: cell.gridRect, inkRect: cell.inkRect, sourcePivot: cell.sourcePivot,
      sourcePivotBeforeGroundAlignment: cell.sourcePivotBeforeGroundAlignment, groundMethod: cell.groundMethod,
      sourceIndex: cell.sourceIndex, sourceSha256: cell.sourceSha256, sourceScale: cell.sourceScale, effectiveScale: cell.effectiveScale,
      sourceToFrame: cell.sourceToFrame, sourceToPacked: cell.sourceToPacked,
      sourceCoreInkPixels: cell.sourceCoreInkPixels, coreInkPixels: cell.coreInkPixels })),
    sources: (image.sources ?? []).map(source => ({ asset: source.asset, sha256: source.sha256,
      actualRowBandCount: source.actualRowBandCount, actualColumnBandCounts: source.actualColumnBandCounts,
      sourceBands: source.sourceBands, columnCutsByRow: source.columnCutsByRow, sourceCellRects: source.sourceCellRects, excludedRows: source.excludedRows,
      excludedCellCount: source.excludedCellCount, calibration: source.calibration })),
  };
}

async function analyzeIdentity(group, index, context) {
  const started = Date.now();
  const activeIds = new Set(group.receipts.map(receipt => receipt.id));
  const result = { character: group.character, jobIds: group.jobs.filter(job => activeIds.has(job.id)).map(job => job.id),
    plannedJobIds: group.jobs.map(job => job.id),
    receipts: group.receipts.map(receipt => ({ id: receipt.id, asset: receipt.asset, selected: receipt.selected,
      reviewStatus: receipt.reviewStatus ?? null })), status: 'failed', mechanicalPass: false,
    diagnostics: [], inputAssets: [], images: [] };
  const project = path.join(context.temp, `${String(index).padStart(4, '0')}-${group.character.replace(/[^a-z0-9_-]/gi, '_').slice(0, 64)}`);
  try {
    const dataDirectory = path.join(project, 'art-source', 'directional-sprites');
    await fs.mkdir(dataDirectory, { recursive: true });
    // BOM is intentional: native Windows PowerShell 5.1 must decode UTF-8 names.
    await fs.writeFile(path.join(project, planRelative), '\uFEFF' + JSON.stringify({ ...context.plan, jobs: group.jobs }) + '\n');
    await fs.writeFile(path.join(project, receiptsRelative), '\uFEFF' + JSON.stringify({ files: group.receipts }) + '\n');
    const assets = new Set(group.receipts.map(receipt => receipt.asset));
    for (const job of group.jobs.filter(job => activeIds.has(job.id))) for (const row of job.rowOverrides ?? []) {
      const asset = row.sourceAsset ?? row.overrideAsset;
      if (asset != null) assets.add(asset);
    }
    for (const asset of assets) {
      const source = under(context.root, asset), destination = under(project, asset);
      await rejectSymlinks(context.root, source);
      const stat = await fs.stat(source);
      if (!stat.isFile()) throw Error(`Source is not a regular file: ${asset}`);
      const sha256 = await fileHash(source);
      await fs.mkdir(path.dirname(destination), { recursive: true });
      try { await fs.link(source, destination); }
      catch (error) { throw Error(`Hardlink failed for ${asset} (${error.code}); OS temp and source must share a volume. No source was copied.`, { cause: error }); }
      result.inputAssets.push({ asset, sha256, bytes: stat.size, hardlinked: true });
    }
    const execution = await invokePacker(context.executable, context.wrapperPath, project, context.timeoutMs);
    result.durationMs = execution.durationMs;
    if (execution.spawnError) throw Error(`Cannot start native powershell.exe: ${execution.spawnError}`);
    if (execution.timedOut || execution.outputLimit) {
      result.status = execution.timedOut ? 'timeout' : 'failed';
      result.diagnostics.push({ category: execution.timedOut ? 'timeout' : 'output-limit', message: execution.timedOut
        ? `Identity exceeded ${context.timeoutMs} ms; its PowerShell process was stopped.` : 'Packer output exceeded 8 MiB.' });
      result.process = { exitCode: execution.exitCode, signal: execution.signal, stderr: execution.stderr };
    } else {
      const parsed = unpackOutput(execution);
      result.process = { exitCode: execution.exitCode, signal: execution.signal, stdout: parsed.stdout, stderr: execution.stderr };
      if (execution.exitCode === 0 && parsed.report?.schema === 'directional-sprite-packing-v1') {
        result.images = parsed.report.images.map(imageSummary);
        result.identities = parsed.report.identities;
        result.status = 'passed'; result.mechanicalPass = true;
      } else {
        const message = parsed.error?.message ?? execution.stderr.trim() ?? `Packer exited ${execution.exitCode}`;
        result.diagnostics.push({ ...parsed.error, category: category(message), message: message || `Packer exited ${execution.exitCode} without a report` });
      }
    }
    for (const source of result.inputAssets) {
      try { if (await fileHash(under(context.root, source.asset)) === source.sha256) continue; } catch { /* Changed/deleted input is stale. */ }
      result.status = 'stale'; result.mechanicalPass = false;
      result.diagnostics.push({ category: 'input-changed', message: `Source changed during preflight: ${source.asset}` });
    }
  } catch (error) {
    result.diagnostics.push({ category: category(error.message), message: error.message });
  }
  result.totalDurationMs = Date.now() - started;
  return result;
}

async function removeTemp(temp, tempParent) {
  if (path.dirname(temp) !== tempParent || !/^directional-preflight-[a-zA-Z0-9]+$/.test(path.basename(temp))) throw Error(`Unsafe temporary cleanup target: ${temp}`);
  const stat = await fs.lstat(temp);
  if (!stat.isDirectory() || stat.isSymbolicLink() || path.dirname(await fs.realpath(temp)) !== await fs.realpath(tempParent)) throw Error(`Unexpected temporary directory: ${temp}`);
  // Removing file hardlinks only decrements link counts; original art is retained.
  await fs.rm(temp, { recursive: true, force: false, maxRetries: 3, retryDelay: 100 });
}

export async function runPreflight(options) {
  const root = path.resolve(options.root);
  const reportPath = under(root, reportRelative);
  await rejectSymlinks(root, reportPath);
  const report = { schema: 'directional-batch-preflight-v1', version: 1, generatedAt: new Date().toISOString(),
    root, selection: options.selected ? 'selected-identities' : 'approved-selected-identities',
    siblingContext: 'All selected jobs of each chosen identity; shared scale is tested together.',
    approval: 'Diagnostic only. No review decisions or runtime assets are changed.',
    inputs: {}, inputIssues: [], excludedReceipts: [], cases: [], cleanup: { completed: true } };
  let temp;
  const tempParent = path.resolve(os.tmpdir());
  try {
    const [planInput, receiptInput, packerSha256] = await Promise.all([
      readJSON(under(root, planRelative)), readJSON(under(root, receiptsRelative)), fileHash(packerPath),
    ]);
    const plan = planInput.value, receipts = receiptInput.value.files;
    report.inputs = { plan: { path: planRelative, sha256: planInput.sha256 },
      receipts: { path: receiptsRelative, sha256: receiptInput.sha256 }, packer: { path: packerPath, sha256: packerSha256 } };
    if (!Array.isArray(plan.jobs) || !Array.isArray(receipts)) throw Error('Plan jobs and receipt files must be arrays');
    const jobs = new Map();
    for (const job of plan.jobs) {
      if (typeof job.id !== 'string' || typeof job.character !== 'string' || !job.character || jobs.has(job.id)) {
        report.inputIssues.push({ category: 'invalid-plan', message: `Invalid/duplicate job identity: ${job.id}` }); continue;
      }
      jobs.set(job.id, job);
    }
    const selected = receipts.filter(receipt => receipt.selected === true);
    for (const receipt of selected) if (!jobs.has(receipt.id)) report.inputIssues.push({ category: 'invalid-receipt', message: `Selected receipt has unknown job ID: ${receipt.id}`, id: receipt.id, asset: receipt.asset });
    const eligible = selected.filter(receipt => jobs.has(receipt.id) && (options.selected || receipt.reviewStatus === 'approved'));
    const requestedCharacters = new Set();
    for (const id of options.jobs) {
      if (!eligible.some(receipt => receipt.id === id)) report.inputIssues.push({ category: 'selection', message: `Requested job has no eligible selected receipt: ${id}` });
      else requestedCharacters.add(jobs.get(id).character);
    }
    const characters = [...new Set(eligible.map(receipt => jobs.get(receipt.id).character))]
      .filter(character => options.jobs.length === 0 || requestedCharacters.has(character)).sort();
    const chosen = new Set(characters);
    for (const receipt of receipts) if (!receipt.selected || !jobs.has(receipt.id) || !chosen.has(jobs.get(receipt.id).character)) {
      report.excludedReceipts.push({ id: receipt.id, asset: receipt.asset, reviewStatus: receipt.reviewStatus ?? null,
        reason: !receipt.selected ? 'not-selected' : !jobs.has(receipt.id) ? 'unknown-job' : 'outside-selection' });
    }
    const groups = characters.map(character => ({ character,
      jobs: plan.jobs.filter(job => job.character === character),
      receipts: selected.filter(receipt => jobs.get(receipt.id)?.character === character),
    }));
    if (groups.length) {
      if (process.platform !== 'win32') throw Error('This helper requires Windows and native powershell.exe/System.Drawing');
      temp = await fs.mkdtemp(path.join(tempParent, 'directional-preflight-'));
      const wrapperPath = path.join(temp, 'analyze.ps1');
      await fs.writeFile(wrapperPath, wrapper, 'utf8');
      const executable = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
      const context = { root, temp, plan, wrapperPath, executable, timeoutMs: options.timeoutMs };
      let cursor = 0, completed = 0;
      const workers = Array.from({ length: Math.min(options.concurrency, groups.length) }, async () => {
        while (cursor < groups.length) {
          const index = cursor++;
          const result = await analyzeIdentity(groups[index], index, context);
          report.cases[index] = result;
          console.log(`[${++completed}/${groups.length}] ${result.status.toUpperCase()} ${result.character}${result.diagnostics[0] ? ': ' + result.diagnostics[0].message : ''}`);
        }
      });
      const outcomes = await Promise.allSettled(workers);
      for (const outcome of outcomes) if (outcome.status === 'rejected') report.inputIssues.push({ category: 'worker-error', message: String(outcome.reason) });
    }
    const checks = await Promise.allSettled([fileHash(under(root, planRelative)), fileHash(under(root, receiptsRelative)), fileHash(packerPath)]);
    report.inputChanges = Object.fromEntries(['plan', 'receipts', 'packer'].map((key, i) => [key, checks[i].status !== 'fulfilled' || checks[i].value !== report.inputs[key].sha256]));
  } catch (error) {
    report.inputIssues.push({ category: 'helper-error', message: error.message });
  } finally {
    if (temp) try { await removeTemp(temp, tempParent); }
    catch (error) { report.cleanup = { completed: false, directory: temp, error: error.message }; }
  }
  report.cases = report.cases.filter(Boolean);
  report.summary = { identities: report.cases.length, passed: report.cases.filter(result => result.status === 'passed').length,
    failed: report.cases.filter(result => result.status === 'failed').length,
    timedOut: report.cases.filter(result => result.status === 'timeout').length,
    stale: report.cases.filter(result => result.status === 'stale').length, inputIssues: report.inputIssues.length,
    snapshotChanged: Object.values(report.inputChanges ?? {}).some(Boolean) };
  report.completedAt = new Date().toISOString();
  await fs.mkdir(path.dirname(reportPath), { recursive: true });
  const incoming = path.join(path.dirname(reportPath), `.preflight-${randomUUID()}.tmp`);
  try { await fs.writeFile(incoming, JSON.stringify(report, null, 2) + '\n', 'utf8'); await fs.rename(incoming, reportPath); }
  finally { await fs.rm(incoming, { force: true }); }
  const s = report.summary;
  const passed = s.failed === 0 && s.timedOut === 0 && s.stale === 0 && s.inputIssues === 0 && !s.snapshotChanged && report.cleanup.completed;
  console.log(`Preflight: ${s.passed}/${s.identities} passed; ${s.failed} failed, ${s.timedOut} timed out, ${s.stale} stale. Report: ${reportPath}`);
  if (!s.identities) console.log('No identities matched; use --selected for pending-review selected candidates or rerun after review updates.');
  return { report, reportPath, exitCode: passed ? 0 : 1 };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const options = optionsFrom(process.argv.slice(2));
    if (options.help) console.log('Usage: node scripts/preflight-direction-batch.mjs [--approved|--selected] [--job id,id] [--concurrency 1..4] [--timeout-ms 120000] [--root project]\nWrites screenshots/directional-review/preflight.json; never approves or packs runtime art.');
    else process.exitCode = (await runPreflight(options)).exitCode;
  } catch (error) { console.error(error.stack ?? error.message); process.exitCode = 2; }
}
