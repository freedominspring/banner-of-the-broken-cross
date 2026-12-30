// Native Playwright/canvas mechanical inspection only: never paints, mirrors,
// fills missing rows, changes runtime assets, or edits generation/packing plans.
// node scripts/review-direction-art.mjs [--self-test] [--fail-on-layout]
// Optional: --input <directory> --output <directory> --alpha <0..254>
// Gait pixel/pose evidence and fixed-scale previews are on by default (not gait
// approval); --no-gait skips them. --gait remains accepted for older commands.
// --recovered-only limits a finite run to recovered sources. --packing-qa reuses
// the existing packer's C# analysis/packing core in memory, without receipts or
// publications. It does NOT approve action mappings or a release.
// Defaults: art-source/directional-sprites/generated -> screenshots/directional-review
// --edge-contacts christian-locomotion makes ONLY original-pixel close-ups in
// edge-contacts/<job>/; it does not rerun or overwrite any whole-roster gallery.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { spawnSync } from 'node:child_process';
import { decodePNG, encodePNG } from './pack-modular-weapons.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2), option = (name, fallback) => {
  const at = args.indexOf(name); if (at < 0) return fallback;
  assert.ok(args[at + 1] && !args[at + 1].startsWith('--'), name + ' needs a value'); return args[at + 1];
};
const input = resolve(root, option('--input', 'art-source/directional-sprites/generated'));
const output = resolve(root, option('--output', 'screenshots/directional-review'));
const alphaThreshold = Number(option('--alpha', '16'));
assert.ok(Number.isInteger(alphaThreshold) && alphaThreshold >= 0 && alphaThreshold < 255, 'Invalid alpha threshold');
const outputRelative = relative(root, output).replaceAll('\\', '/');
assert.ok(outputRelative === 'screenshots/directional-review' || outputRelative.startsWith('screenshots/directional-review/'), 'Review output must stay under screenshots/directional-review');
const json = path => existsSync(path) ? JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, '')) : {};
const slash = path => path.replaceAll('\\', '/');
const gaitRequested = !args.includes('--no-gait');
// These UUID/identity associations were explicitly visually approved by main.
// QA labels only: never update the producer's receipts or infer identities from
// timestamps, including same-second ties.
const approvedRecoveries = Object.fromEntries([
  ['f31ee0b1-1ad4-4c12-a8a4-11afceb50e46', 'orc_grunt'], ['f2dbc63c-e8b8-4f45-8995-608fe7c109c0', 'orc_archer'],
  ['a0aeda29-4f5b-45fa-9fa0-93a48d1846a5', 'masked_eight_hare'], ['7b1c7c8e-05d5-4ebb-bb31-ec5b40a5d972', 'orc_brute'],
  ['6ed47ed0-86be-4750-81d1-5bbcab0c7fbb', 'hooded_servant'], ['a047c8d2-1fdd-4ba7-9a14-620008677bee', 'masked_eight'],
  ['e5f194d1-7ac7-49c5-9600-ab8b4bfe935f', 'hook_blade'], ['b345c678-adbf-46c7-9850-51e7ea64cc0c', 'kayfa'],
  ['7d55fdb5-054d-4c3d-b030-2bdab53f52bc', 'shadow_binder'], ['097b8ea2-9780-4785-a763-5a3361aca0de', 'stone'],
  ['6e307142-cf54-4f08-af2f-d5d7d000e517', 'aseel'], ['68a33014-5639-4b25-924c-fc4814832326', 'bead_thrower'],
  ['e96b4db2-c4bf-4597-b4a2-387296a33559', 'tavern_seamstress'], ['c4d0614a-1e57-4a86-b017-97a0b19184de', 'amara'],
  ['3761f859-01be-4c5d-8ed6-97226b4829a8', 'walter'], ['556f741e-93c5-48ff-9476-7521773b1498', 'tavern_watchman'],
].map(([uuid, id]) => ['recovered-exec-' + uuid + '.png', id]));
const receipts = json(join(root, 'art-source/directional-sprites/generated-files.json')).files ?? [];
const plan = json(join(root, 'art-source/directional-sprites/generation-plan.json')).jobs ?? [];
function finishGaitEvidence(gait) {
  if (!gait) return null;
  const hash = bytes => createHash('sha256').update(bytes).digest('hex');
  for (const cell of gait.cells) {
    if (cell.blank) continue;
    const prefix = `${cell.width}:${cell.height}:`;
    cell.pixelSha256 = hash(Buffer.concat([Buffer.from(prefix), Buffer.from(cell.rgbaBase64, 'base64')]));
    cell.mirroredPixelSha256 = hash(Buffer.concat([Buffer.from(prefix), Buffer.from(cell.mirroredRgbaBase64, 'base64')]));
    delete cell.rgbaBase64; delete cell.mirroredRgbaBase64;
  }
  const directions = [], duplicates = [];
  for (const row of [...new Set(gait.cells.map(c => c.row))]) {
    const cells = gait.cells.filter(c => c.row === row).sort((a, b) => a.column - b.column);
    const fingerprint = hash(cells.map(c => c.pixelSha256 ?? 'blank').join(':'));
    const mirroredFingerprint = hash(cells.map(c => c.mirroredPixelSha256 ?? 'blank').join(':'));
    for (const prior of directions) if (prior.fingerprint === fingerprint || prior.mirroredFingerprint === fingerprint) duplicates.push([prior.row, row]);
    directions.push({ row, fingerprint, mirroredFingerprint });
  }
  for (const window of gait.windows) for (const row of window.rows) {
    const cells = window.columns.map(column => gait.cells.find(c => c.row === row.row && c.column === column));
    row.distinctVisiblePoses = new Set(cells.filter(c => c?.pixelSha256).map(c => c.pixelSha256)).size;
    row.missingSourceColumns = window.columns.filter((_, i) => !cells[i]?.pixelSha256);
    row.exactDuplicatePosePairs = [];
    for (let a = 0; a < cells.length; a++) for (let b = a + 1; b < cells.length; b++)
      if (cells[a]?.pixelSha256 && cells[a].pixelSha256 === cells[b]?.pixelSha256) row.exactDuplicatePosePairs.push([window.columns[a], window.columns[b]]);
  }
  gait.directionPixelChecks = { directions, exactDuplicateOrMirroredRows: duplicates };
  return gait;
}

// Reuse Hegel's existing implementation, not a second packer. Source geometry
// and all actual columns are checked without selecting actions, running the
// packer's receipt/publication workflow, or writing a single PNG.
function packingPreflight(results) {
  assert.equal(process.platform, 'win32', '--packing-qa requires native Windows PowerShell/System.Drawing');
  const packer = join(root, 'scripts/pack-directional-sprites.ps1'), packerBytes = readFileSync(packer);
  const sources = [], skipped = [];
  for (const r of results) {
    if (r.kind === 'combat' || r.observedRows !== 8 || new Set(r.observedColumnsByRow).size !== 1) {
      skipped.push({ filename: r.filename, reason: r.kind === 'combat' ? 'Locomotion preflight only; combat needs its own action/body calibration' : 'Source layout is not an unambiguous complete eight-row sheet' }); continue;
    }
    for (const variant of ['generated', 'cleaned']) {
      const file = variant === 'generated' ? join(input, r.filename) : join(root, 'art-source/directional-sprites/cleaned', r.filename);
      if (!existsSync(file)) continue;
      sources.push({ path: file, filename: r.filename, variant, character: r.approvedRecoveryIdentity ?? r.receiptId?.replace(/-locomotion$/, '') ?? null,
        columns: r.observedColumnsByRow[0], sha256: createHash('sha256').update(readFileSync(file)).digest('hex') });
    }
  }
  const command = String.raw`
$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'
function SourceHash([string]$path) {
  $hash=[Security.Cryptography.SHA256]::Create();$stream=[IO.File]::OpenRead($path)
  try {return [BitConverter]::ToString($hash.ComputeHash($stream)).Replace('-','').ToLowerInvariant()}
  finally {$stream.Dispose();$hash.Dispose()}
}
$payload=[Console]::In.ReadToEnd() | ConvertFrom-Json
$ast=[System.Management.Automation.Language.Parser]::ParseInput($payload.packer,[ref]$null,[ref]$null)
$definition=$ast.FindAll({param($n) $n -is [System.Management.Automation.Language.StringConstantExpressionAst] -and $n.Value.Contains('namespace DirectionalSpritePacking {')},$true)[0].Value
if(-not $definition){throw 'Could not find existing packer C# implementation'}
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition $definition
$records=@(foreach($item in $payload.sources) {
  $ink=$null; $stage='analysis'
  try {
    if((SourceHash $item.path) -ne $item.sha256){throw 'Source changed before analysis; rerun'}
    $ink=[DirectionalSpritePacking.Ink]::new($item.path)
    $sheet=$ink.Analyze([int]$item.columns,8,$null,$null,$null,$null,[int[]]@(0,1),[double]::NaN)
    $stage='direction pixels'; [DirectionalSpritePacking.Ink]::ValidateDirections($sheet,[int]$item.columns,8)
    $stage='scale'; $size=128; $preferred=96.0/$sheet.BodyHeight; $fit=[DirectionalSpritePacking.Ink]::FitScale($sheet,$size)
    if($fit -lt $preferred*.8){$size=192;$fit=[DirectionalSpritePacking.Ink]::FitScale($sheet,$size)}
    $scale=[math]::Min($preferred,$fit)
    if($scale -lt $preferred*.8 -or $scale -le 0){throw 'Body would shrink over 20%'}
    $stage='packing'; $packed=[DirectionalSpritePacking.Ink]::Pack($sheet,[int]$item.columns,8,$size,$scale,[string[]]@($item.path),$null)
    if((SourceHash $item.path) -ne $item.sha256){throw 'Source changed during analysis; rerun'}
    [pscustomobject]@{filename=$item.filename;character=$item.character;variant=$item.variant;sha256=$item.sha256;pass=$true;actualColumns=$item.columns;framePixels=$size;sourceBodyHeight=$sheet.BodyHeight;scale=$scale;packedDistinctCells=@($packed.CellSha256 | Select-Object -Unique).Count;totalCells=([int]$item.columns*8);runtimeActionMappingApproved=$false}
  } catch {[pscustomobject]@{filename=$item.filename;character=$item.character;variant=$item.variant;sha256=$item.sha256;pass=$false;stage=$stage;error=$_.Exception.Message}}
  finally {if($ink){$ink.Dispose()}}
})
ConvertTo-Json -InputObject $records -Depth 8 -Compress
`;
  const run = spawnSync('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(command, 'utf16le').toString('base64')], {
    cwd: root, input: JSON.stringify({ packer: packerBytes.toString('utf8'), sources }), encoding: 'utf8', timeout: 120000, maxBuffer: 16 * 1024 * 1024,
  });
  assert.equal(run.status, 0, run.error?.message ?? run.stderr ?? 'Packer core preflight failed');
  assert.ok(readFileSync(packer).equals(packerBytes), 'Packer changed during preflight; rerun');
  return { packerSha256: createHash('sha256').update(packerBytes).digest('hex'),
    scope: 'Read-only existing packer core; all measured source columns, automatic cuts, idle columns 1/2 for body calibration. No action selection, receipt approval, source cleanup, shared combat-family calibration or runtime publication.',
    skipped, results: JSON.parse(run.stdout.trim()) };
}
async function reviewEdgeContacts(id) {
  assert.match(id, /^[a-z0-9_]+-(locomotion|combat)$/, 'Need an existing source-regrid job ID');
  assert.equal(id, 'christian-locomotion', 'This bounded SE edge-review mode currently covers Christian only');
  const digest = bytes => createHash('sha256').update(bytes).digest('hex');
  const proofPath = join(root, 'art-source/directional-sprites/regridded', id + '.json');
  const proofBytes = readFileSync(proofPath), proof = JSON.parse(proofBytes.toString('utf8'));
  const sourcePath = resolve(root, proof.source);
  assert.ok(relative(root, sourcePath) && !relative(root, sourcePath).startsWith('..'), 'Source outside repository');
  const sourceBytes = readFileSync(sourcePath); assert.equal(digest(sourceBytes), proof.sourceSha256, 'Source no longer matches ownership proof');
  const source = decodePNG(sourceBytes), job = plan.find(j => j.id === id); assert.ok(job, 'Missing plan job');
  const target = join(output, 'edge-contacts', id), contactCells = proof.cells.filter(c => c.sourceEdgeCorePixels);
  assert.ok(contactCells.length, 'No source-edge contacts in this proof');
  const images = [], files = [];
  const rectangleConflictRows = new Map();
  if (proof.directSourceCells?.diagnosticRectangles) {
    const owners = new Int32Array(source.width * source.height).fill(-1);
    for (const cell of proof.cells) for (const [start, end] of cell.sourceOwnedPixelRuns) owners.fill(cell.id, start, end);
    proof.directSourceCells.diagnosticRectangles.forEach((rects, row) => rects.forEach(([x, y, width, height], column) => {
      const id = row * proof.sourceColumns + column;
      for (let yy = y; yy < y + height; yy++) for (let xx = x; xx < x + width; xx++) {
        const p = yy * source.width + xx, alpha = source.rgba[p * 4 + 3];
        if (!alpha || owners[p] === id) continue;
        const sourceRows = [Math.floor(owners[p] / proof.sourceColumns), row].sort((a, b) => a - b), key = sourceRows.join('/');
        const record = rectangleConflictRows.get(key) ?? { sourceRowIndices: sourceRows, foreignAlphaEvents: 0, foreignCoreEvents: 0 };
        record.foreignAlphaEvents++; if (alpha > proof.segmentation.coreAlphaThreshold) record.foreignCoreEvents++;
        rectangleConflictRows.set(key, record);
      }
    }));
  }
  function crop(rect) {
    const [x, y, width, height] = rect, rgba = Buffer.alloc(width * height * 4);
    for (let row = 0; row < height; row++) {
      const from = ((y + row) * source.width + x) * 4;
      source.rgba.copy(rgba, row * width * 4, from, from + width * 4);
    }
    const png = encodePNG({ width, height, rgba });
    assert.ok(decodePNG(png).rgba.equals(rgba), 'Native crop PNG changed original RGBA');
    return { width, height, rgba, png };
  }
  for (const cell of contactCells) {
    const includedClips = [];
    for (const clip of job.clips) {
      const columns = clip.sourceColumns ?? Array.from({ length: clip.frames }, (_, f) => clip.startColumn + f);
      columns.forEach((column, frame) => { if (column === cell.column) includedClips.push({ action: clip.name, frame, frameNumber: frame + 1 }); });
    }
    const overridden = (job.rowOverrides ?? []).some(o => o.row === cell.row);
    const active = includedClips.length > 0 && !overridden;
    const [bx0, by0, bx1, by1] = cell.bounds;
    const fullRect = [Math.max(0, bx0 - 6), Math.max(0, by0 - 6), Math.min(source.width, bx1 + 6), Math.min(source.height, by1 + 6)];
    fullRect[2] -= fullRect[0]; fullRect[3] -= fullRect[1];
    const edgeRect = [fullRect[0], Math.max(fullRect[1], source.height - 40), fullRect[2], Math.min(40, fullRect[3])];
    const base = `${id}-${cell.direction}-r${String(cell.row + 1).padStart(2, '0')}-c${String(cell.column + 1).padStart(2, '0')}`;
    const full = crop(fullRect), edge = crop(edgeRect), edgePixels = [];
    for (const [start, end] of cell.sourceOwnedPixelRuns) for (let p = start; p < end; p++) {
      const x = p % source.width, y = Math.floor(p / source.width), a = source.rgba[p * 4 + 3];
      if (a > proof.segmentation.coreAlphaThreshold && (x === 0 || y === 0 || x === source.width - 1 || y === source.height - 1))
        edgePixels.push({ x, y, rgba: [...source.rgba.subarray(p * 4, p * 4 + 4)] });
    }
    assert.equal(edgePixels.length, cell.sourceEdgeCorePixels, 'Contact count changed');
    const record = { row: cell.row, rowNumber: cell.row + 1, direction: cell.direction,
      sourceColumn: cell.column, sourceColumnNumber: cell.column + 1, includedClips, overridden, active,
      selectionReason: active ? 'Selected authored SE source pose; E-row override does not replace it.' : overridden ? 'Fully replaced by explicit row override.' : 'Source column absent from all selected clip mappings.',
      coreEdgePixels: edgePixels.length, edgePixels, fullSourceRect: fullRect, enlargedBootSourceRect: edgeRect,
      edgeAlphaRange: [Math.min(...edgePixels.map(p => p.rgba[3])), Math.max(...edgePixels.map(p => p.rgba[3]))],
      fullCrop: base + '-full.png', bootCrop: base + '-boots.png', fullCropSha256: digest(full.png), bootCropSha256: digest(edge.png), originalRgbaExact: true };
    files.push(record); images.push({ record, full, edge });
  }
  const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined });
  let preview;
  try {
    const page = await browser.newPage();
    preview = await page.evaluate(async ({ images, sourceName }) => {
      const cards = [];
      for (const item of images) {
        const full = new Image(), edge = new Image();
        full.src = 'data:image/png;base64,' + item.full; edge.src = 'data:image/png;base64,' + item.edge;
        await Promise.all([full.decode(), edge.decode()]); cards.push({ ...item, full, edge });
      }
      const cardW = 660, cardH = 355, columns = 2, top = 112;
      const canvas = document.createElement('canvas'); canvas.width = columns * cardW + 24; canvas.height = top + Math.ceil(cards.length / columns) * cardH + 55;
      const g = canvas.getContext('2d'); g.fillStyle = '#10151d'; g.fillRect(0, 0, canvas.width, canvas.height);
      g.fillStyle = '#fff'; g.font = 'bold 22px sans-serif'; g.fillText('Christian SE source-edge review: authored pixels only', 18, 30);
      g.font = '14px monospace'; g.fillText(sourceName, 18, 54);
      g.font = '14px sans-serif'; g.fillText('Full pose 2x + bottom 40px boot strip 4x, nearest-neighbor. Orange line = original canvas bottom (no pixels added).', 18, 80);
      const paint = (image, x, y, scale) => {
        const w = image.width * scale, h = image.height * scale;
        for (let yy = 0; yy < h; yy += 12) for (let xx = 0; xx < w; xx += 12) {
          g.fillStyle = ((xx / 12 + yy / 12) & 1) ? '#35414b' : '#26313d'; g.fillRect(x + xx, y + yy, Math.min(12, w - xx), Math.min(12, h - yy));
        }
        g.imageSmoothingEnabled = false; g.drawImage(image, x, y, w, h);
        g.strokeStyle = '#ffad50'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y + h + 1); g.lineTo(x + w, y + h + 1); g.stroke();
      };
      cards.forEach(({ record: r, full, edge }, i) => {
        const x = 12 + (i % columns) * cardW, y = top + Math.floor(i / columns) * cardH;
        g.fillStyle = r.active ? '#f8deb0' : '#a5cbe7'; g.font = 'bold 17px sans-serif';
        g.fillText(`SE R8 C${r.sourceColumnNumber} (indices r7/c${r.sourceColumn}) - ${r.active ? 'SELECTED' : 'UNSELECTED'}`, x + 8, y + 22);
        g.font = '14px sans-serif'; g.fillText(`${r.includedClips.map(c => c.action + ' frame ' + c.frameNumber).join(', ') || 'Unused extra idle source column'} | ${r.coreEdgePixels} alpha>32 bottom pixels`, x + 8, y + 44);
        paint(full, x + 10, y + 60, 2); paint(edge, x + 205, y + 60, 4);
        g.fillStyle = '#d5e0eb'; g.font = '12px monospace'; g.fillText(`boot crop [${r.enlargedBootSourceRect.join(',')}] original pixels`, x + 205, y + 239);
        g.font = '13px sans-serif'; g.fillText('No sole/AA completeness approval inferred; main must inspect.', x + 10, y + cardH - 22);
      });
      g.fillStyle = '#ffdfae'; g.font = '14px sans-serif';
      g.fillText('Only spare C3 (index 2) is unselected. E override is R7/index6; these contacts are SE R8/index7.', 18, canvas.height - 25);
      return canvas.toDataURL('image/png').split(',')[1];
    }, { sourceName: proof.source, images: images.map(({ record, full, edge }) => ({ record, full: full.png.toString('base64'), edge: edge.png.toString('base64') })) });
  } finally { await browser.close(); }
  assert.equal(digest(readFileSync(sourcePath)), proof.sourceSha256, 'Source changed during close-ups');
  assert.equal(digest(readFileSync(proofPath)), digest(proofBytes), 'Ownership proof changed during close-ups');
  mkdirSync(target, { recursive: true });
  for (const item of images) {
    writeFileSync(join(target, item.record.fullCrop), item.full.png); writeFileSync(join(target, item.record.bootCrop), item.edge.png);
  }
  const report = { schema: 'source-edge-contact-review-v1', generatedAt: new Date().toISOString(), id,
    source: proof.source, sourceSha256: proof.sourceSha256, rawProvenance: proof.rawProvenance,
    sourceDimensions: [source.width, source.height], coreAlphaThreshold: proof.segmentation.coreAlphaThreshold,
    gallery: 'contact-sheet.png', selectionSnapshot: { clips: job.clips, rowOverrides: job.rowOverrides ?? [] },
    contactCells: files.length, selectedContactCells: files.filter(f => f.active).length,
    contactCorePixels: files.reduce((sum, f) => sum + f.coreEdgePixels, 0), files,
    scope: 'Byte-exact original-RGBA source crops, plus labelled nearest-neighbor review preview. No atlas padding, alpha cleanup, sole repair, artwork synthesis, runtime tests or main artifact approval.',
    geometryProposal: { directProposalAvailable: !!proof.directProposal, directDiagnosticsOnly: !proof.directProposal,
      directConflictProof: proof.directSourceCells?.proof,
      rectangleConflictRows: [...rectangleConflictRows.values()],
      note: 'Do not apply diagnosticRectangles as certified sourceCellRects. Geometry cannot certify missing anatomy or justify padding. Existing E override is not the SE row.' },
    cropContext: 'Full crops preserve the original rectangular source neighborhood, including any neighbor ink at the top; boot close-ups isolate the original bottom 40px. These are inspection crops, not new packed/segmented sprite assets.',
    runtimeOrSourceOrMainReceiptModified: false };
  writeFileSync(join(target, 'contact-sheet.png'), Buffer.from(preview, 'base64'));
  writeFileSync(join(target, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log('EDGE_CONTACT_REVIEW ' + JSON.stringify({ output: target, contactCells: report.contactCells, selectedContactCells: report.selectedContactCells,
    direction: 'SE', sourceRowIndex: 7, sourceColumns: files.map(f => f.sourceColumn), selectedColumns: files.filter(f => f.active).map(f => f.sourceColumn),
    unusedColumns: files.filter(f => !f.active).map(f => f.sourceColumn), gallery: join(target, report.gallery), sourcesModified: false }));
}

if (args.includes('--edge-contacts')) {
  await reviewEdgeContacts(option('--edge-contacts'));
} else {
const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
page.setDefaultTimeout(120000);

try {
  await page.evaluate(() => {
    const directions = ['S', 'SW', 'W', 'NW', 'N', 'NE', 'E', 'SE'];
    const median = list => { const a = [...list].sort((a, b) => a - b); return a.length % 2 ? a[a.length >> 1] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2; };
    const mode = values => {
      const counts = new Map(); for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
      return [...counts].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? 0;
    };
    const sum = a => a.reduce((n, v) => n + v, 0);
    function bands(counts, minExtent = 1) {
      const runs = [];
      for (let at = 0; at < counts.length;) {
        if (!counts[at]) { at++; continue; }
        const start = at; let ink = 0;
        while (at < counts.length && counts[at]) ink += counts[at++];
        runs.push({ start, end: at, extent: at - start, ink });
      }
      // Do not pad/merge bands until the requested row count appears. Small
      // disconnected flecks are retained separately as evidence, not directions.
      return { raw: runs, major: runs.filter(b => b.extent >= minExtent), small: runs.filter(b => b.extent < minExtent) };
    }
    const cuts = (runs, length) => runs.length ? [0, ...runs.slice(1).map((r, i) => Math.round((runs[i].end + r.start) / 2)), length] : [0, length];
    function missingInterior(runs) {
      if (runs.length < 3) return [];
      const centers = runs.map(b => (b.start + b.end) / 2), gaps = centers.slice(1).map((c, i) => c - centers[i]);
      const pitch = median(gaps), missing = [];
      for (let i = 0; i < gaps.length; i++) if (gaps[i] > pitch * 1.65)
        missing.push({ afterObservedBand: i + 1, estimatedMissingBands: Math.max(1, Math.round(gaps[i] / pitch) - 1),
          gap: [runs[i].end, runs[i + 1].start], pitch });
      return missing;
    }
    function analyze(image, expected, alphaThreshold) {
      const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
      const context = canvas.getContext('2d', { willReadFrequently: true }); context.drawImage(image, 0, 0);
      const { width, height } = canvas, rgba = context.getImageData(0, 0, width, height).data;
      const rowInk = Array(height).fill(0), columnInk = Array(width).fill(0);
      let nonzeroAlpha = 0, opaquePixels = 0;
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const alpha = rgba[(y * width + x) * 4 + 3]; if (alpha) nonzeroAlpha++; if (alpha === 255) opaquePixels++;
        if (alpha > alphaThreshold) { rowInk[y]++; columnInk[x]++; }
      }
      const project = (rect, axis) => {
        const [left, top, right, bottom] = rect, counts = Array(axis === 'rows' ? height : width).fill(0);
        for (let y = top; y < bottom; y++) for (let x = left; x < right; x++)
          if (rgba[(y * width + x) * 4 + 3] > alphaThreshold) counts[axis === 'rows' ? y : x]++;
        return counts;
      };
      const globalRows = bands(rowInk, Math.max(4, Math.round(height * .025)));
      const globalColumns = bands(columnInk, Math.max(4, Math.round(width * .012)));
      const columns = globalColumns.major.map((b, index) => {
        const projection = project([b.start, 0, b.end, height], 'rows'), found = bands(projection, Math.max(4, Math.round(height * .025)));
        return { column: index + 1, bounds: [b.start, b.end], rowInk: projection, rowBands: found.major,
          observedRows: found.major.length, smallBands: found.small };
      });
      const rowMode = mode(columns.map(c => c.observedRows).filter(Boolean));
      const voters = columns.filter(c => c.observedRows === rowMode);
      const agreement = columns.length ? voters.length / columns.length : 0;
      // Consensus is independent of expected.rows. This identifies eight
      // overlapping-y rows, without coercing an actual seven-row source to eight.
      const consensus = rowMode > 0 && agreement >= .6;
      const rowBands = consensus ? Array.from({ length: rowMode }, (_, n) => ({
        start: Math.floor(median(voters.map(c => c.rowBands[n].start))),
        end: Math.ceil(median(voters.map(c => c.rowBands[n].end))),
      })) : globalRows.major;
      const rowCuts = cuts(rowBands, height);
      const rows = rowBands.map((b, index) => {
        const projection = project([0, rowCuts[index], width, rowCuts[index + 1]], 'columns');
        const found = bands(projection, Math.max(4, Math.round(width * .012)));
        const columnCuts = cuts(found.major, width);
        const cells = found.major.map((col, c) => {
          const rect = [columnCuts[c], rowCuts[index], columnCuts[c + 1] - columnCuts[c], rowCuts[index + 1] - rowCuts[index]];
          let ink = 0, left = width, right = -1, top = height, bottom = -1;
          for (let y = rect[1]; y < rect[1] + rect[3]; y++) for (let x = rect[0]; x < rect[0] + rect[2]; x++)
            if (rgba[(y * width + x) * 4 + 3] > alphaThreshold) { ink++; left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y); }
          return { column: c + 1, rect, inkPixels: ink, inkBounds: ink ? [left, top, right + 1, bottom + 1] : null };
        });
        return { row: index + 1, requestedDirectionAtOrdinal: directions[index] ?? null, bounds: [rowCuts[index], rowCuts[index + 1]],
          medianInkBand: [b.start, b.end], columnInk: projection, columnBands: found.major, observedColumns: found.major.length,
          missingInteriorColumns: missingInterior(found.major), smallBands: found.small, cells };
      });
      // Nominal equal-grid occupancy is diagnostic only. Seven tall rows may
      // overlap all eight nominal slots; occupancy must not be called eight views.
      const nominal = Array.from({ length: expected.rows }, (_, row) => Array.from({ length: expected.columns }, (_, column) => {
        const x0 = Math.round(column * width / expected.columns), x1 = Math.round((column + 1) * width / expected.columns);
        const y0 = Math.round(row * height / expected.rows), y1 = Math.round((row + 1) * height / expected.rows);
        let ink = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (rgba[(y * width + x) * 4 + 3] > alphaThreshold) ink++;
        return ink;
      }));
      const zeroInkNominalRows = nominal.flatMap((r, i) => sum(r) === 0 ? [i + 1] : []);
      const zeroInkNominalColumns = Array.from({ length: expected.columns }, (_, c) => c + 1).filter(c => nominal.every(row => row[c - 1] === 0));
      const blankCells = nominal.flatMap((row, y) => row.flatMap((ink, x) => ink ? [] : [{ row: y + 1, column: x + 1 }]));
      const issues = [];
      if (!sum(rowInk)) issues.push('BLANK_SOURCE');
      if (rowBands.length !== expected.rows) issues.push(`OBSERVED_ROWS_${rowBands.length}_EXPECTED_${expected.rows}`);
      if (globalColumns.major.length !== expected.columns) issues.push(`GLOBAL_COLUMNS_${globalColumns.major.length}_EXPECTED_${expected.columns}`);
      if (rows.some(r => r.observedColumns !== expected.columns)) issues.push('PER_ROW_COLUMN_COUNT_MISMATCH');
      if (columns.some(c => c.observedRows !== rowBands.length)) issues.push('COLUMN_ROW_COUNTS_DISAGREE');
      if (!consensus && columns.length) issues.push('ROW_DETECTION_AMBIGUOUS');
      if (zeroInkNominalRows.length) issues.push('ZERO_INK_NOMINAL_ROWS');
      if (zeroInkNominalColumns.length) issues.push('ZERO_INK_NOMINAL_COLUMNS');
      if (blankCells.length) issues.push('ZERO_INK_NOMINAL_CELLS');
      const missingRows = missingInterior(rowBands);
      if (missingRows.length) issues.push('INTERIOR_ROW_GAPS');
      if (nonzeroAlpha === width * height) issues.push('NO_TRANSPARENT_BACKGROUND');
      if (rowInk[0] || rowInk.at(-1) || columnInk[0] || columnInk.at(-1)) issues.push('INK_TOUCHES_SOURCE_EDGE');
      return { width, height, alphaThreshold, inkPixels: sum(rowInk), nonzeroAlpha, opaquePixels,
        requestedLayout: expected, observedRows: rowBands.length, observedGlobalColumns: globalColumns.major.length,
        observedColumnsByRow: rows.map(r => r.observedColumns), observedRowsByColumn: columns.map(c => c.observedRows),
        rowDetection: consensus ? 'per-column-major-band-consensus' : 'global-major-bands-ambiguous', rowAgreement: agreement,
        globalRowInkBands: globalRows, globalColumnInkBands: globalColumns, rowInk, columnInk, rows, columns,
        missingInteriorRows: missingRows, zeroInkNominalRows, zeroInkNominalColumns, blankNominalCells: blankCells,
        nominalExpectedGridInkPixels: nominal, issues,
        interpretation: 'Counts measure separated alpha-ink subjects, not semantic facing. Nominal requested-grid occupancy cannot prove layout. A missing ordinal is never filled or assigned a direction automatically.' };
    }
    const create = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
    function checker(ctx, x, y, w, h) {
      ctx.fillStyle = '#303743'; ctx.fillRect(x, y, w, h); ctx.fillStyle = '#3b4452';
      for (let py = y; py < y + h; py += 12) for (let px = x; px < x + w; px += 12)
        if (((px - x) / 12 + (py - y) / 12) % 2 === 0) ctx.fillRect(px, py, Math.min(12, x + w - px), Math.min(12, y + h - py));
    }
    function text(ctx, value, x, y, width, font = 13, color = '#e5ebf4') {
      ctx.font = `${font}px sans-serif`; ctx.fillStyle = color;
      for (let line = 0, remaining = value; remaining && line < 3; line++) {
        let size = remaining.length;
        while (size > 1 && ctx.measureText(remaining.slice(0, size)).width > width) size--;
        ctx.fillText(remaining.slice(0, size), x, y + line * (font + 3)); remaining = remaining.slice(size);
      }
    }
    function drawCell(ctx, image, cell, x, y, w, h) {
      checker(ctx, x, y, w, h);
      if (!cell?.inkBounds) { text(ctx, 'MISSING / NO INK', x + 7, y + h / 2, w - 14, 13, '#ff8e8e'); return; }
      const [l, t, r, b] = cell.inkBounds, margin = 5, scale = Math.min((w - margin * 2) / (r - l), (h - margin * 2) / (b - t));
      ctx.imageSmoothingEnabled = false; ctx.drawImage(image, l, t, r - l, b - t, x + (w - (r - l) * scale) / 2, y + h - margin - (b - t) * scale, (r - l) * scale, (b - t) * scale);
    }
    function previews(image, audit, filename) {
      const nColumns = Math.max(audit.requestedLayout.columns, ...audit.observedColumnsByRow, 1), nRows = Math.max(audit.requestedLayout.rows, audit.observedRows, 1);
      const grid = create(84 + nColumns * 112, 102 + nRows * 148), g = grid.getContext('2d');
      g.fillStyle = '#141a23'; g.fillRect(0, 0, grid.width, grid.height);
      text(g, filename, 12, 21, grid.width - 24, 16);
      text(g, `Observed ${audit.observedRows} rows; per-row columns ${audit.observedColumnsByRow.join('/')}. Requested ${audit.requestedLayout.columns} x ${audit.requestedLayout.rows}.`, 12, 44, grid.width - 24);
      text(g, 'Crops are detected source regions; missing slots are labelled. Facing and action labels remain unverified.', 12, 64, grid.width - 24, 12);
      for (let c = 0; c < nColumns; c++) text(g, 'C' + (c + 1), 84 + c * 112 + 8, 90, 100, 12);
      for (let r = 0; r < nRows; r++) {
        text(g, 'R' + (r + 1), 8, 115 + r * 148, 68, 13);
        text(g, audit.rows[r] ? (directions[r] ?? '?') + ' requested' : 'MISSING', 5, 134 + r * 148, 74, 10);
        for (let c = 0; c < nColumns; c++) drawCell(g, image, audit.rows[r]?.cells[c], 84 + c * 112, 100 + r * 148, 108, 140);
      }
      const firstPose = create(1200, 64 + Math.ceil((2 + Math.max(8, audit.observedRows)) / 5) * 265), f = firstPose.getContext('2d'); f.fillStyle = '#141a23'; f.fillRect(0, 0, firstPose.width, firstPose.height);
      text(f, filename, 12, 23, 1176, 17);
      text(f, `Observed ${audit.observedRows} rows, ${audit.observedColumnsByRow.join('/')} columns. Requested directions/actions are visual QA prompts, not certifications.`, 12, 46, 1176, 12);
      const front = audit.rows[0], cards = [
        { label: 'Front idle candidate: R1 C1', cell: front?.cells[0] },
        { label: `R1 LAST C${front?.observedColumns ?? '?'} (${audit.requestedLayout.columns >= 10 ? 'talk candidate' : 'last pose; talk unspecified'})`, cell: front?.cells.at(-1) },
        ...Array.from({ length: Math.max(8, audit.observedRows) }, (_, i) => ({ label: `Observed R${i + 1} C1 (${directions[i] ?? '?'} requested)`, cell: audit.rows[i]?.cells[0] })),
      ];
      for (let i = 0; i < cards.length; i++) {
        const x = (i % 5) * 240 + 6, y = 66 + Math.floor(i / 5) * 265;
        drawCell(f, image, cards[i].cell, x, y, 228, 230); text(f, cards[i].label, x + 3, y + 246, 222, 11);
      }
      const scale = Math.min(1, 1500 / image.width), left = 88, top = 108;
      const source = create(Math.ceil(image.width * scale) + left + 12, Math.ceil(image.height * scale) + top + 70), s = source.getContext('2d');
      s.fillStyle = '#141a23'; s.fillRect(0, 0, source.width, source.height);
      text(s, filename, 12, 23, source.width - 24, 16);
      text(s, `${image.width}x${image.height}; observed ${audit.observedRows} rows / ${audit.observedGlobalColumns} global columns; global row bands ${audit.globalRowInkBands.major.length}; agreement ${(audit.rowAgreement * 100).toFixed(0)}%.`, 12, 44, source.width - 24, 12);
      checker(s, left, top, image.width * scale, image.height * scale); s.drawImage(image, left, top, image.width * scale, image.height * scale);
      const maxY = Math.max(1, ...audit.rowInk), maxX = Math.max(1, ...audit.columnInk); s.fillStyle = '#5ed7d0';
      for (let y = 0; y < audit.height; y++) s.fillRect(left - 5 - audit.rowInk[y] / maxY * 62, top + y * scale, audit.rowInk[y] / maxY * 62, Math.max(1, scale));
      for (let x = 0; x < audit.width; x++) s.fillRect(left + x * scale, top - 5 - audit.columnInk[x] / maxX * 45, Math.max(1, scale), audit.columnInk[x] / maxX * 45);
      s.strokeStyle = '#ffca6a'; s.lineWidth = 1;
      for (const row of audit.rows) {
        const y = top + row.bounds[0] * scale; s.beginPath(); s.moveTo(left, y); s.lineTo(left + image.width * scale, y); s.stroke();
        text(s, 'R' + row.row, 5, y + 15, 25, 11);
        for (const cell of row.cells) { const x = left + cell.rect[0] * scale; s.beginPath(); s.moveTo(x, y); s.lineTo(x, top + row.bounds[1] * scale); s.stroke(); }
      }
      text(s, audit.issues.length ? audit.issues.join(' | ') : 'Mechanical layout matches request; semantic facing, identity and pose quality require visual review.', 12, source.height - 46, source.width - 24, 12, audit.issues.length ? '#ffb5a3' : '#a6e9c5');
      const thumb = create(256, 220), t = thumb.getContext('2d'); t.fillStyle = '#141a23'; t.fillRect(0, 0, 256, 220);
      drawCell(t, image, front?.cells[0], 3, 3, 123, 184); drawCell(t, image, front?.cells.at(-1), 130, 3, 123, 184);
      text(t, 'R1 C1 idle?', 7, 207, 116, 11); text(t, 'R1 last talk?', 134, 207, 116, 11);
      const firstCell = create(256, 256); drawCell(firstCell.getContext('2d'), image, front?.cells[0], 0, 0, 256, 256);
      const eightViews = create(1152, 236), v = eightViews.getContext('2d'); v.fillStyle = '#141a23'; v.fillRect(0, 0, 1152, 236);
      for (let i = 0; i < 8; i++) {
        drawCell(v, image, audit.rows[i]?.cells[0], i * 144 + 2, 2, 140, 207);
        text(v, `R${i + 1} ${directions[i]} requested`, i * 144 + 6, 226, 134, 11);
      }
      return { grid: grid.toDataURL('image/png'), firstPose: firstPose.toDataURL('image/png'), source: source.toDataURL('image/png'),
        thumbnail: thumb.toDataURL('image/png'), firstCell: firstCell.toDataURL('image/png'), eightViews: eightViews.toDataURL('image/png') };
    }
    function gaitEvidence(image, audit, filename) {
      const source = create(image.width, image.height), s = source.getContext('2d', { willReadFrequently: true }); s.drawImage(image, 0, 0);
      const rgba = s.getImageData(0, 0, image.width, image.height).data;
      const base64 = bytes => { let value = ''; for (let i = 0; i < bytes.length; i += 8192) value += String.fromCharCode(...bytes.subarray(i, i + 8192)); return btoa(value); };
      const cells = audit.rows.flatMap(row => row.cells.map(cell => {
        if (!cell.inkBounds) return { row: row.row, column: cell.column, blank: true };
        const [l, t, r, b] = cell.inkBounds, w = r - l, h = b - t, pixels = new Uint8Array(w * h * 4), mirror = new Uint8Array(pixels.length);
        const lowerXs = [];
        for (let y = t; y < b; y++) for (let x = l; x < r; x++) {
          const at = (y * image.width + x) * 4; if (rgba[at + 3] <= audit.alphaThreshold) continue;
          const p = ((y - t) * w + x - l) * 4, m = ((y - t) * w + r - 1 - x) * 4;
          pixels.set(rgba.subarray(at, at + 4), p); mirror.set(rgba.subarray(at, at + 4), m);
          if (y >= t + h * .72) lowerXs.push(x);
        }
        const anchorX = lowerXs.length ? median(lowerXs) : (l + r) / 2;
        const normalized = create(64, 96), n = normalized.getContext('2d', { willReadFrequently: true }); n.imageSmoothingEnabled = false;
        const scale = 80 / h; n.drawImage(image, l, t, w, h, 32 + (l - anchorX) * scale, 92 - h * scale, w * scale, h * scale);
        const mask = n.getImageData(0, 60, 64, 36).data, lowerMask = [];
        // 2x2 majority cells suppress single-pixel paint noise. Similarity is a
        // review hint only: skirts/robes can hide real foot movement.
        for (let y = 0; y < 36; y += 2) for (let x = 0; x < 64; x += 2) {
          let count = 0; for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) if (mask[((y + dy) * 64 + x + dx) * 4 + 3] > 32) count++;
          lowerMask.push(count >= 2 ? 1 : 0);
        }
        return { row: row.row, column: cell.column, inkBounds: cell.inkBounds, anchorX, width: w, height: h,
          rgbaBase64: base64(pixels), mirroredRgbaBase64: base64(mirror), lowerMask };
      }));
      const count = audit.observedGlobalColumns;
      const windows = count === 11 ? [
        { name: 'three-idle candidate', columns: [4, 5, 6, 7, 8, 9], mappingApproved: false },
        { name: 'two-idle alternative', columns: [3, 4, 5, 6, 7, 8], mappingApproved: false },
      ] : [{ name: 'requested gait columns', columns: [3, 4, 5, 6, 7, 8], mappingApproved: false }];
      const idleHeights = cells.filter(c => c.column <= 2 && !c.blank).map(c => c.height), scale = 126 / (median(idleHeights) || 126);
      const poseGrid = create(86 + 6 * 160, 100 + windows.length * 8 * 205), g = poseGrid.getContext('2d');
      g.fillStyle = '#141a23'; g.fillRect(0, 0, poseGrid.width, poseGrid.height);
      text(g, filename, 10, 23, poseGrid.width - 20, 16);
      text(g, 'Fixed sheet scale, lower-body x alignment and idle-row foot baseline. Raw sources, not packed runtime output.', 10, 46, poseGrid.width - 20, 12);
      text(g, 'Candidate column selection only; no receipt/action mapping changed. Similar pixels cannot certify anatomical gait/contact.', 10, 68, poseGrid.width - 20, 12);
      for (let wi = 0; wi < windows.length; wi++) {
        const window = windows[wi]; window.rows = [];
        for (let r = 1; r <= 8; r++) {
          const chosen = window.columns.map(c => cells.find(cell => cell.row === r && cell.column === c));
          const nearRepeatedLowerBodyPairs = [];
          for (let a = 0; a < chosen.length; a++) for (let b = a + 1; b < chosen.length; b++) {
            if (!chosen[a]?.lowerMask || !chosen[b]?.lowerMask) continue;
            let union = 0, intersection = 0;
            for (let i = 0; i < chosen[a].lowerMask.length; i++) { union += chosen[a].lowerMask[i] | chosen[b].lowerMask[i]; intersection += chosen[a].lowerMask[i] & chosen[b].lowerMask[i]; }
            const iou = union ? intersection / union : 1;
            if (iou >= .94) nearRepeatedLowerBodyPairs.push({ sourceColumns: [chosen[a].column, chosen[b].column], silhouetteIoU: iou });
          }
          window.rows.push({ row: r, requestedDirection: directions[r - 1], nearRepeatedLowerBodyPairs });
          const y = 100 + (wi * 8 + r - 1) * 205;
          text(g, 'R' + r + ' ' + directions[r - 1], 6, y + 28, 78, 12);
          text(g, window.name, 6, y + 49, 78, 11);
          const grounds = cells.filter(c => c.row === r && c.column <= 2 && !c.blank).map(c => c.inkBounds[3]), ground = median(grounds) || 0;
          chosen.forEach((cell, c) => {
            const x = 86 + c * 160; checker(g, x, y, 156, 190);
            if (!cell || cell.blank) { text(g, 'MISSING', x + 8, y + 90, 140, 13, '#ff8e8e'); return; }
            const [l, t, right, bottom] = cell.inkBounds;
            g.save(); g.beginPath(); g.rect(x, y, 156, 190); g.clip(); g.imageSmoothingEnabled = false;
            g.drawImage(image, l, t, right - l, bottom - t, x + 78 + (l - cell.anchorX) * scale, y + 178 + (t - ground) * scale, (right - l) * scale, (bottom - t) * scale);
            g.strokeStyle = '#71b5c6'; g.beginPath(); g.moveTo(x, y + 178); g.lineTo(x + 156, y + 178); g.stroke(); g.restore();
            text(g, 'source C' + cell.column, x + 8, y + 202, 144, 11);
          });
        }
      }
      const walkStrip = create(1008, 236), walk = walkStrip.getContext('2d'); walk.fillStyle = '#141a23'; walk.fillRect(0, 0, 1008, 236);
      // User-requested compact visual proof: S C3/C5/C6; W/N C3/C6.
      // Eleven-column drafts shift these candidates one source column right.
      const cards = [[1, 0], [1, 2], [1, 3], [3, 0], [3, 3], [5, 0], [5, 3]];
      cards.forEach(([row, phase], i) => {
        walk.drawImage(poseGrid, 86 + phase * 160, 100 + (row - 1) * 205, 156, 190, i * 144 + 3, 2, 138, 196);
        text(walk, `${directions[row - 1]} source C${windows[0].columns[phase]}`, i * 144 + 5, 218, 134, 12);
        text(walk, 'candidate only', i * 144 + 5, 233, 134, 10);
      });
      for (const cell of cells) delete cell.lowerMask;
      return { cells, windows, preview: poseGrid.toDataURL('image/png'), walkStrip: walkStrip.toDataURL('image/png'),
        interpretation: 'Trimmed visible RGBA SHA-256 rejects exact duplicates/translation-only changes; lower-body silhouette IoU >=0.94 is a visual-review hint, not automatic rejection. No inferred contact timing or action-map approval.' };
    }
    window.__directionArtReview = async ({ source, filename, expected, alphaThreshold, gaitRequested }) => {
      const image = new Image(); image.src = 'data:image/png;base64,' + source; await image.decode();
      const audit = analyze(image, expected, alphaThreshold);
      return { audit, previews: previews(image, audit, filename), gait: gaitRequested ? gaitEvidence(image, audit, filename) : null };
    };
    window.__directionReviewSelfTest = () => {
      const fixtures = [
        { name: '10x8', columns: 10, rows: 8 }, { name: '11x8', columns: 11, rows: 8 }, { name: '10x7', columns: 10, rows: 7 },
        { name: 'blank interior direction', columns: 10, rows: 8, blankRow: 5 },
        { name: 'blank individual cell', columns: 10, rows: 8, blankCell: [3, 4] },
        { name: 'touching global row projections', columns: 10, rows: 8, overlap: true },
      ];
      return fixtures.map(f => {
        const image = create(f.columns * 40, 8 * 50), g = image.getContext('2d'); g.fillStyle = '#f0ab32';
        for (let r = 0; r < f.rows; r++) for (let c = 0; c < f.columns; c++) {
          if (r + 1 === f.blankRow || f.blankCell?.[0] === r + 1 && f.blankCell?.[1] === c + 1) continue;
          g.fillRect(c * 40 + 8, r * 50 + 10 + (f.overlap && c % 2 ? 15 : 0), 22, f.overlap ? 42 : 32);
        }
        const a = analyze(image, { columns: 10, rows: 8 }, 16);
        return { name: f.name, observedRows: a.observedRows, columns: a.observedGlobalColumns,
          blankRows: a.zeroInkNominalRows, blankCells: a.blankNominalCells, issues: a.issues };
      });
    };
    window.__directionGaitSelfTest = () => ['translated-static', 'distinct-legs'].map(name => {
      const c = create(8 * 40, 8 * 50), g = c.getContext('2d'); g.fillStyle = '#c58642';
      for (let r = 0; r < 8; r++) for (let col = 0; col < 8; col++) {
        const x = col * 40 + 8 + col % 2 * 3, y = r * 50 + 10;
        g.fillRect(x, y, 22, 20);
        g.fillRect(x, y + 20, 7, 12);
        g.fillRect(x + 15, y + 20, 7, name === 'distinct-legs' && col >= 2 ? 3 + col : 12);
      }
      const audit = analyze(c, { columns: 8, rows: 8 }, 16);
      return { name, evidence: gaitEvidence(c, audit, name) };
    });
  });

  if (args.includes('--self-test')) {
    const fixtures = await page.evaluate(() => window.__directionReviewSelfTest());
    for (const f of fixtures) {
      assert.equal(f.observedRows, f.name === '10x7' || f.name === 'blank interior direction' ? 7 : 8, f.name);
      assert.equal(f.columns, f.name === '11x8' ? 11 : 10, f.name);
      if (f.name === 'blank interior direction') assert.ok(f.blankRows.includes(5), 'Actual blank direction row not detected');
      if (f.name === 'blank individual cell') assert.ok(f.blankCells.some(c => c.row === 3 && c.column === 4), 'Actual blank cell not detected');
      if (f.name === '10x8') assert.deepEqual(f.issues, []);
      console.log('SELF_TEST_PASS ' + JSON.stringify(f));
    }
    for (const fixture of await page.evaluate(() => window.__directionGaitSelfTest())) {
      const gait = finishGaitEvidence(fixture.evidence);
      assert.equal(gait.windows[0].rows[0].distinctVisiblePoses, fixture.name === 'translated-static' ? 1 : 6, fixture.name);
      assert.ok(gait.directionPixelChecks.exactDuplicateOrMirroredRows.length > 0, 'Duplicated direction rows must be detected');
      if (fixture.name === 'translated-static') assert.equal(gait.windows[0].rows[0].nearRepeatedLowerBodyPairs.length, 15, 'Translation-only pose must remain static');
      console.log('SELF_TEST_PASS ' + fixture.name + ': normalized visible poses and duplicate directions detected');
    }
  } else {
    assert.ok(existsSync(input), 'Missing generated source directory: ' + input);
    for (const folder of ['sources', 'grids', 'firstpose', 'projections', 'gaits']) mkdirSync(join(output, folder), { recursive: true });
    const results = [], seen = new Set(), thumbnails = [], walkImages = [], allEightImages = [], recoveryImages = new Map();
    // Pick up arrivals during this run without scheduling or watching forever.
    for (let pass = 0; pass < 3; pass++) {
      const files = readdirSync(input, { withFileTypes: true }).filter(e => e.isFile() && /\.png$/i.test(e.name) && !seen.has(e.name)
        && (!args.includes('--recovered-only') || /^recovered-/i.test(e.name))).map(e => e.name).sort();
      if (!files.length) break;
      for (const filename of files) {
        seen.add(filename);
        const file = join(input, filename), before = statSync(file), data = readFileSync(file);
        const after = statSync(file); if (before.size !== after.size || before.mtimeMs !== after.mtimeMs) throw new Error(filename + ': source changed while being copied; rerun when copy finishes');
        // The producer may publish named files/receipts while this batch runs.
        const currentReceipts = json(join(root, 'art-source/directional-sprites/generated-files.json')).files ?? receipts;
        const currentPlan = json(join(root, 'art-source/directional-sprites/generation-plan.json')).jobs ?? plan;
        const receipt = currentReceipts.find(r => slash(r.asset ?? '').toLowerCase() === slash(relative(root, file)).toLowerCase());
        const job = currentPlan.find(j => j.id === receipt?.id) ?? currentPlan.find(j => filename.startsWith(j.id + '-'));
        const eightColumnProof = /(?:eight|8)[-_ ]?col|64[-_ ]?(?:cells|frames)/i.test(filename);
        // The user switched the new named UUID locomotion producer to 8x8.
        // Older guide/initial/recovered drafts retain their original 10-column
        // request; do not infer any expected count from the measured pixels.
        const namedEightColumnProducer = /-locomotion-[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}(?:[-_].*)?\.png$/i.test(filename);
        const expected = { columns: eightColumnProof || namedEightColumnProducer ? 8 : job?.columns ?? 10, rows: job?.rows ?? 8,
          basis: eightColumnProof ? 'eight-columns proof filename' : namedEightColumnProducer ? 'user-selected named UUID producer: 8 columns; older plan may still say 10'
            : job ? 'generation-plan request' : 'default locomotion request; identity unassigned', planColumns: job?.columns ?? null };
        const sourceGaitRequested = gaitRequested && job?.kind !== 'combat';
        const { audit, previews, gait } = await page.evaluate(payload => window.__directionArtReview(payload), {
          source: data.toString('base64'), filename, expected, alphaThreshold, gaitRequested: sourceGaitRequested });
        finishGaitEvidence(gait);
        const stem = basename(filename, extname(filename));
        const paths = { source: 'sources/' + stem + '.png', grid: 'grids/' + stem + '.png', firstPose: 'firstpose/' + stem + '.png',
          eightViews: 'firstpose/' + stem + '-eightviews.png', projection: 'projections/' + stem + '.json' };
        for (const [key, image] of [['source', previews.source], ['grid', previews.grid], ['firstPose', previews.firstPose], ['eightViews', previews.eightViews]]) writeFileSync(join(output, paths[key]), Buffer.from(image.split(',')[1], 'base64'));
        if (gait) {
          paths.gait = 'gaits/' + stem + '.png';
          writeFileSync(join(output, paths.gait), Buffer.from(gait.preview.split(',')[1], 'base64'));
          walkImages.push({ filename, character: approvedRecoveries[filename] ?? receipt?.id ?? 'identity unassigned', source: gait.walkStrip,
            columns: gait.windows[0].columns, gait: paths.gait });
          delete gait.preview; delete gait.walkStrip;
        }
        const record = { file: slash(relative(root, file)), filename, sha256: createHash('sha256').update(data).digest('hex'), bytes: data.length,
          sourceModifiedAt: before.mtime.toISOString(), sourceModifiedMs: before.mtimeMs,
          receiptId: receipt?.id ?? null, planId: job?.id ?? null, selected: receipt?.selected ?? null, receiptReview: receipt?.review ?? null,
          character: approvedRecoveries[filename] ?? job?.character ?? null,
          kind: job?.kind ?? 'locomotion-candidate', gaitSkippedReason: gaitRequested && !sourceGaitRequested ? 'Combat source; no locomotion candidate columns' : null,
          approvedRecoveryIdentity: approvedRecoveries[filename] ?? null, identityAssociationBasis: approvedRecoveries[filename] ? 'explicit user/main visual approval of UUID association' : 'receipt only',
          gait, previews: paths, ...audit };
        writeFileSync(join(output, paths.projection), JSON.stringify(record, null, 2) + '\n');
        const summary = { filename, receiptId: record.receiptId, planId: record.planId, selected: record.selected, width: audit.width, height: audit.height,
          sourceModifiedAt: record.sourceModifiedAt, sourceModifiedMs: record.sourceModifiedMs,
          expected, observedRows: audit.observedRows, observedGlobalColumns: audit.observedGlobalColumns, observedColumnsByRow: audit.observedColumnsByRow,
          observedRowsByColumn: audit.observedRowsByColumn, rowAgreement: audit.rowAgreement, zeroInkNominalRows: audit.zeroInkNominalRows,
          blankNominalCells: audit.blankNominalCells, issues: audit.issues, previews: paths, sha256: record.sha256,
          approvedRecoveryIdentity: record.approvedRecoveryIdentity, gait: gait ? { windows: gait.windows, directionPixelChecks: gait.directionPixelChecks, interpretation: gait.interpretation } : null };
        summary.character = record.character;
        summary.kind = record.kind; summary.gaitSkippedReason = record.gaitSkippedReason;
        results.push(summary); thumbnails.push({ filename, source: previews.thumbnail, label: `${audit.observedRows} rows; columns ${[...new Set(audit.observedColumnsByRow)].join('/')} | ${audit.issues.length ? 'REVIEW' : 'layout matches'}` });
        allEightImages.push({ filename, character: approvedRecoveries[filename] ?? receipt?.id ?? 'identity unassigned', source: previews.eightViews,
          observedRows: audit.observedRows, observedColumnsByRow: audit.observedColumnsByRow, issues: audit.issues });
        if (/^recovered-/i.test(filename)) recoveryImages.set(filename, { firstCell: previews.firstCell, eightViews: previews.eightViews });
        console.log('DIRECTION_SOURCE_REVIEW ' + JSON.stringify(summary));
      }
    }
    const walkGalleryPaths = [];
    for (let offset = 0; offset < walkImages.length; offset += 4) {
      const png = await page.evaluate(async batch => {
        const c = document.createElement('canvas'); c.width = 1008; c.height = 72 + batch.length * 290;
        const g = c.getContext('2d'); g.fillStyle = '#141a23'; g.fillRect(0, 0, c.width, c.height);
        g.fillStyle = '#e5ebf4'; g.font = '17px sans-serif'; g.fillText('Walk-cycle candidates: three front phases + W / N contact candidates', 10, 26);
        g.font = '12px sans-serif'; g.fillText('Actual source columns annotated. Fixed scale within each source. Inspect limbs / cloth / contact coherence; not automatic gait certification.', 10, 48);
        for (let i = 0; i < batch.length; i++) {
          const item = batch[i], y = 72 + i * 290, image = new Image(); image.src = item.source; await image.decode();
          g.fillStyle = '#e5ebf4'; g.font = '15px sans-serif'; g.fillText(item.character, 8, y + 17);
          g.font = '11px monospace'; g.fillText(item.filename, 8, y + 35); g.drawImage(image, 0, y + 48);
        }
        return c.toDataURL('image/png').split(',')[1];
      }, walkImages.slice(offset, offset + 4));
      const name = `all-gait-gallery-${String(offset / 4 + 1).padStart(3, '0')}.png`;
      walkGalleryPaths.push(name); writeFileSync(join(output, name), Buffer.from(png, 'base64'));
    }
    const allEightGalleryPaths = [];
    for (let offset = 0; offset < allEightImages.length; offset += 4) {
      const png = await page.evaluate(async batch => {
        const c = document.createElement('canvas'); c.width = 1152; c.height = 62 + batch.length * 298;
        const g = c.getContext('2d'); g.fillStyle = '#141a23'; g.fillRect(0, 0, c.width, c.height);
        g.fillStyle = '#e5ebf4'; g.font = '17px sans-serif'; g.fillText('All-source eight-view candidates: first authored pose in each detected row', 10, 26);
        g.font = '12px sans-serif'; g.fillText('Source filenames identify variants. Requested facing labels are not automatic approvals. Missing rows are never filled.', 10, 47);
        for (let i = 0; i < batch.length; i++) {
          const item = batch[i], y = 62 + i * 298, image = new Image(); image.src = item.source; await image.decode();
          g.fillStyle = '#e5ebf4'; g.font = '15px sans-serif'; g.fillText(item.character+' — '+item.filename, 8, y + 19);
          g.font = '11px sans-serif'; g.fillStyle = item.issues.length ? '#ffb5a3' : '#99ded5';
          g.fillText('Measured '+item.observedRows+' rows; columns '+item.observedColumnsByRow.join('/')+'; '+(item.issues.join(', ') || 'mechanical layout matches request'), 8, y + 38);
          g.drawImage(image, 0, y + 50);
        }
        return c.toDataURL('image/png').split(',')[1];
      }, allEightImages.slice(offset, offset + 4));
      const name = `all-eight-view-${String(offset / 4 + 1).padStart(3, '0')}.png`;
      allEightGalleryPaths.push(name); writeFileSync(join(output, name), Buffer.from(png, 'base64'));
    }
    const galleryPaths = [...allEightGalleryPaths];
    for (let offset = 0; offset < thumbnails.length; offset += 20) {
      const png = await page.evaluate(async batch => {
        const c = document.createElement('canvas'); c.width = 1280; c.height = 56 + Math.ceil(batch.length / 5) * 292;
        const g = c.getContext('2d'); g.fillStyle = '#141a23'; g.fillRect(0, 0, c.width, c.height);
        g.fillStyle = '#e5ebf4'; g.font = '18px sans-serif'; g.fillText('Generated-source review: first idle / last front column (talk candidate)', 12, 26);
        g.font = '12px sans-serif'; g.fillText('Filename labels preserve unassigned source identities. Row/direction semantics require visual QA.', 12, 46);
        for (let i = 0; i < batch.length; i++) {
          const item = batch[i], image = new Image(); image.src = item.source; await image.decode();
          const x = i % 5 * 256, y = 56 + Math.floor(i / 5) * 292; g.drawImage(image, x, y);
          g.fillStyle = '#e5ebf4'; g.font = '11px monospace';
          for (let line = 0; line < 3; line++) g.fillText(item.filename.slice(line * 33, (line + 1) * 33), x + 5, y + 232 + line * 13);
          g.fillStyle = '#ffcd8c'; g.fillText(item.label, x + 5, y + 281);
        }
        return c.toDataURL('image/png').split(',')[1];
      }, thumbnails.slice(offset, offset + 20));
      const name = `firstpose-gallery-${String(offset / 20 + 1).padStart(3, '0')}.png`; galleryPaths.push(name); writeFileSync(join(output, name), Buffer.from(png, 'base64'));
    }
    const report = { generatedAt: new Date().toISOString(), input: slash(relative(root, input)), alphaThreshold,
      files: results.length, flaggedFiles: results.filter(r => r.issues.length).length, galleries: galleryPaths, walkCycleGalleries: walkGalleryPaths,
      allEightViewGalleries: allEightGalleryPaths, allGaitGalleries: walkGalleryPaths,
      scope: 'Mechanical extraction only. Counts are measured from alpha, not requested layout. No source/runtime assets modified. Semantic direction/identity/action review remains necessary.', results };
    const requestedIdentities = [...new Set((json(join(root, 'art-source/directional-sprites/generation-plan.json')).jobs ?? plan).map(j => j.character))].sort();
    const representedIdentities = [...new Set(results.map(r => r.character).filter(Boolean))].sort();
    report.sourceCoverage = { requestedIdentities: requestedIdentities.length, representedIdentities: representedIdentities.length,
      missingIdentities: requestedIdentities.filter(id => !representedIdentities.includes(id)),
      note: 'Source presence only, including unselected/rejected variants; not eight-view, gait, packing or runtime approval.' };
    const recovery = results.filter(r => recoveryImages.has(r.filename)).sort((a, b) => a.sourceModifiedMs - b.sourceModifiedMs || a.filename.localeCompare(b.filename));
    const recoveryOrder = recovery.map((r, i) => ({ ordinal: i + 1, filename: r.filename, sourceModifiedAt: r.sourceModifiedAt,
      sameSecondTie: recovery.filter(other => Math.floor(other.sourceModifiedMs / 1000) === Math.floor(r.sourceModifiedMs / 1000)).map(other => other.filename),
      observedRows: r.observedRows, observedColumnsByRow: r.observedColumnsByRow, previews: r.previews }));
    const recoveryGalleryPaths = [];
    for (let offset = 0; offset < recoveryOrder.length; offset += 20) {
      const batch = recoveryOrder.slice(offset, offset + 20).map(r => ({ ...r, ...recoveryImages.get(r.filename) }));
      const png = await page.evaluate(async batch => {
        const c = document.createElement('canvas'); c.width = 1280; c.height = 62 + Math.ceil(batch.length / 5) * 338;
        const g = c.getContext('2d'); g.fillStyle = '#141a23'; g.fillRect(0, 0, c.width, c.height);
        g.fillStyle = '#e5ebf4'; g.font = '17px sans-serif'; g.fillText('Recovery first cells: 256 px, chronological source modification timestamps', 12, 25);
        g.font = '12px sans-serif'; g.fillText('Same-second ties require visual association. Ordinal is a timestamp hint, not a certified character identity.', 12, 47);
        for (let i = 0; i < batch.length; i++) {
          const r = batch[i], image = new Image(); image.src = r.firstCell; await image.decode();
          const x = i % 5 * 256, y = 62 + Math.floor(i / 5) * 338; g.drawImage(image, x, y);
          g.font = '11px monospace'; g.fillStyle = '#e5ebf4';
          const label = `#${r.ordinal} ${r.filename}`;
          for (let line = 0; line < 3; line++) g.fillText(label.slice(line * 33, (line + 1) * 33), x + 5, y + 270 + line * 13);
          g.fillStyle = r.sameSecondTie.length > 1 ? '#ffa69b' : '#99ded5';
          g.fillText(r.sourceModifiedAt + (r.sameSecondTie.length > 1 ? ' TIE' : ''), x + 5, y + 322);
        }
        return c.toDataURL('image/png').split(',')[1];
      }, batch);
      const name = `recovery-firstcell-gallery-${String(offset / 20 + 1).padStart(3, '0')}.png`;
      recoveryGalleryPaths.push(name); writeFileSync(join(output, name), Buffer.from(png, 'base64'));
    }
    for (let offset = 0; offset < recoveryOrder.length; offset += 4) {
      const png = await page.evaluate(async batch => {
        const c = document.createElement('canvas'); c.width = 1152; c.height = batch.length * 292;
        const g = c.getContext('2d'); g.fillStyle = '#141a23'; g.fillRect(0, 0, c.width, c.height);
        for (let i = 0; i < batch.length; i++) {
          const r = batch[i], y = i * 292, image = new Image(); image.src = r.eightViews; await image.decode();
          g.fillStyle = '#e5ebf4'; g.font = '15px sans-serif'; g.fillText(`#${r.ordinal} ${r.filename}`, 8, y + 20);
          g.font = '11px sans-serif'; g.fillText(`${r.sourceModifiedAt}${r.sameSecondTie.length > 1 ? ' SAME-SECOND TIE' : ''}; observed ${r.observedRows} rows; source column counts ${r.observedColumnsByRow.join('/')}. Facing labels are requested only.`, 8, y + 39);
          g.drawImage(image, 0, y + 50);
        }
        return c.toDataURL('image/png').split(',')[1];
      }, recoveryOrder.slice(offset, offset + 4).map(r => ({ ...r, ...recoveryImages.get(r.filename) })));
      const name = `recovery-eight-view-${String(offset / 4 + 1).padStart(3, '0')}.png`;
      recoveryGalleryPaths.push(name); writeFileSync(join(output, name), Buffer.from(png, 'base64'));
    }
    report.recovery = { count: recoveryOrder.length, order: recoveryOrder, galleries: recoveryGalleryPaths };
    if (args.includes('--packing-qa')) {
      report.packingPreflight = packingPreflight(results);
      writeFileSync(join(output, 'packing-preflight.json'), JSON.stringify(report.packingPreflight, null, 2) + '\n');
      console.log('PACKING_PREFLIGHT_SUMMARY ' + JSON.stringify({ checked: report.packingPreflight.results.length,
        passed: report.packingPreflight.results.filter(r => r.pass).length, failures: report.packingPreflight.results.filter(r => !r.pass) }));
    }
    writeFileSync(join(output, 'recovery-order.json'), JSON.stringify(report.recovery, null, 2) + '\n');
    writeFileSync(join(output, 'report.json'), JSON.stringify(report, null, 2) + '\n');
    const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
    const link = (path, label) => `<a href="${escape(path)}">${escape(label)}</a>`;
    const gaitData = results.filter(r => r.gait).map(r => ({ filename: r.filename, character: r.approvedRecoveryIdentity ?? r.receiptId ?? 'identity unassigned', image: r.previews.gait,
      windows: r.gait.windows.map(w => ({ name: w.name, columns: w.columns })) }));
    if (gaitData.length) writeFileSync(join(output, 'gait.html'), `<!doctype html><meta charset="utf-8"><title>Candidate gait animation</title>
<style>body{background:#141a23;color:#e5ebf4;font:14px system-ui;margin:24px}a{color:#8dded7}section{display:grid;grid-template-columns:repeat(8,156px);gap:8px;overflow:auto}canvas{image-rendering:pixelated}h2{overflow-wrap:anywhere}.controls{position:sticky;top:0;background:#141a23;padding:12px}p{max-width:1000px}</style>
<h1>Raw-source gait candidates</h1><p>No new painted art, inferred foot-contact approval, or runtime publication. All six candidate phases; shared scale and idle-row baseline within each source. Eleven-column drafts include both unapproved column windows. Inspect loop continuity, alternating limbs, and identity coherence.</p>
<div class="controls"><button id="toggle">Pause</button> <input id="phase" type="range" min="0" max="5" value="0"> <span id="label"></span> · <a href="index.html">Source review</a></div><main id="main"></main>
<script>const sources=${JSON.stringify(gaitData).replaceAll('<', '\\u003c')}, directions=['S','SW','W','NW','N','NE','E','SE'];let playing=true,current=0;const rows=[];
for(const source of sources){const h=document.createElement('h2');h.textContent=source.character+' — '+source.filename;main.append(h);const img=new Image();img.src=source.image;
source.windows.forEach((window,wi)=>{const p=document.createElement('p');p.textContent=window.name+'; source columns '+window.columns.join(', ')+' (candidate only)';main.append(p);const section=document.createElement('section');main.append(section);
for(let r=0;r<8;r++){const card=document.createElement('div'),label=document.createElement('div'),c=document.createElement('canvas');c.width=156;c.height=190;label.textContent='R'+(r+1)+' '+directions[r]+' requested';card.append(label,c);section.append(card);rows.push({img,c,wi,r,window});}});}
toggle.onclick=()=>{playing=!playing;toggle.textContent=playing?'Pause':'Play'};phase.oninput=()=>{playing=false;toggle.textContent='Play';current=Number(phase.value)};
function paint(ms){if(playing){current=Math.floor(ms/140)%6;phase.value=current}label.textContent='candidate phase '+(current+1)+' / 6';for(const row of rows){if(!row.img.complete||!row.img.naturalWidth)continue;const g=row.c.getContext('2d');g.imageSmoothingEnabled=false;g.clearRect(0,0,156,190);g.drawImage(row.img,86+current*160,100+(row.wi*8+row.r)*205,156,190,0,0,156,190);row.c.title='source C'+row.window.columns[current]}requestAnimationFrame(paint)}requestAnimationFrame(paint);</script>\n`);
    writeFileSync(join(output, 'index.html'), `<!doctype html><meta charset="utf-8"><title>Directional source review</title><style>body{background:#141a23;color:#e5ebf4;font:14px system-ui;margin:24px}a{color:#8dded7}table{border-collapse:collapse;width:100%}td,th{padding:9px;border:1px solid #46505f;text-align:left}img{max-width:100%;height:auto}.warning{color:#ffb5a3}</style><h1>Directional source review</h1><p>${escape(report.scope)}</p><p>${results.length} sources; ${report.flaggedFiles} need review. ${link('report.json', 'JSON summary')} · ${link('recovery-order.json', 'Recovery timestamp order')} ${gaitData.length ? ' · ' + link('gait.html', 'Animated gait candidates') : ''}</p>${[...walkGalleryPaths, ...recoveryGalleryPaths, ...galleryPaths].map(p => `<a href="${escape(p)}"><img src="${escape(p)}" alt="Labelled source review gallery"></a>`).join('')}<table><tr><th>Source</th><th>Requested</th><th>Measured rows / columns</th><th>Review</th><th>Previews and projection counts</th></tr>${results.map(r => `<tr><td>${escape(r.filename)}<br>${escape(r.approvedRecoveryIdentity ?? r.receiptId ?? 'identity unassigned')}</td><td>${r.expected.columns} × ${r.expected.rows}</td><td>${r.observedRows} rows; columns ${escape(r.observedColumnsByRow.join('/'))}</td><td class="warning">${escape(r.issues.join(', ') || 'Layout matches; inspect facing/identity')}</td><td>${link(r.previews.source, 'source + projections')} · ${link(r.previews.grid, 'all detected cells')} · ${link(r.previews.firstPose, 'first poses + last front column')} · ${link(r.previews.eightViews, 'eight view panel')} · ${link(r.previews.projection, 'ink JSON')} ${r.previews.gait ? ' · ' + link(r.previews.gait, 'all gait candidates') : ''}</td></tr>`).join('')}</table>\n`);
    console.log('DIRECTION_REVIEW_SUMMARY ' + JSON.stringify({ files: report.files, flaggedFiles: report.flaggedFiles, output, galleries: galleryPaths }));
    if (args.includes('--fail-on-layout') && report.flaggedFiles) process.exitCode = 1;
  }
} finally { await browser.close(); }
}
