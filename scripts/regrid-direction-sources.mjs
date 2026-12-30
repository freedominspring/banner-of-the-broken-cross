// Native, lossless component segmentation + integer translation, NOT artwork.
// node scripts/regrid-direction-sources.mjs [--id christian-locomotion,gray_hound-locomotion,lothen-locomotion]
// node scripts/regrid-direction-sources.mjs --self-test
// --analyze-only runs the same source/packing checks without publishing files.
// Selected locomotion sources + explicitly authorized failing combat sources.
// Prefer native sourceCellRects when all authored core/soft ink can be copied
// exactly once. Otherwise publish a lossless masked translation fallback.
// Writes only art-source/directional-sprites/regridded/{job.png,job.json,index.json}.
// Originals, cleanup, plans, receipts, runtime manifests and other packers stay read-only.
// No painting, resizing, rotations, mirrors, new poses, anatomy repair or alpha cleanup.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { decodePNG, encodePNG } from './pack-modular-weapons.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUTPUT = 'art-source/directional-sprites/regridded';
const PLAN = 'art-source/directional-sprites/generation-plan.json';
const RECEIPTS = 'art-source/directional-sprites/generated-files.json';
const PACKER = 'scripts/pack-directional-sprites.ps1';
const SCHEMA = 'direction-source-regrid-v1';
const DIRS = ['S', 'SW', 'W', 'NW', 'N', 'NE', 'E', 'SE'];
const DEFAULT_IDS = ['christian-locomotion', 'gray_hound-locomotion', 'lothen-locomotion'];
const COMBAT_IDS = ['borrowed_courier', 'kayfa', 'masked_eight_boar', 'masked_eight_ram', 'masked_eight_raven', 'masked_servant', 'thorn_bound'].map(id => id + '-combat');
const CORE_ALPHA = 32, PADDING = 8;
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const parseJSON = bytes => JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''));
const median = values => { const sorted = [...values].sort((a, b) => a - b), m = sorted.length >> 1; return sorted.length % 2 ? sorted[m] : (sorted[m - 1] + sorted[m]) / 2; };
function inside(relative) {
  assert.ok(typeof relative === 'string' && relative && !relative.includes('\\') && !path.isAbsolute(relative) && !path.win32.isAbsolute(relative), 'Need canonical project-relative path');
  assert.equal(path.posix.normalize(relative), relative, 'Noncanonical path');
  const absolute = path.resolve(ROOT, relative), delta = path.relative(ROOT, absolute);
  assert.ok(delta && delta !== '..' && !delta.startsWith('..' + path.sep) && !path.isAbsolute(delta), 'Path escapes repository');
  return absolute;
}
async function noLinks(full) {
  for (let at = full; ; at = path.dirname(at)) {
    try { assert.ok(!(await fs.lstat(at)).isSymbolicLink(), 'Symlink/junction input/output: ' + at); }
    catch (e) { if (e.code !== 'ENOENT') throw e; }
    if (at === ROOT) break;
    assert.notEqual(path.dirname(at), at, 'Outside repository');
  }
}
async function write(relative, bytes) {
  assert.ok(relative.startsWith(OUTPUT + '/'), 'Output outside regrid scope');
  const full = inside(relative); await noLinks(full); await fs.mkdir(path.dirname(full), { recursive: true });
  const incoming = path.join(path.dirname(full), '.regrid-' + randomUUID() + '.tmp');
  try { await fs.writeFile(incoming, bytes, { flag: 'wx' }); await fs.rename(incoming, full); }
  finally { await fs.rm(incoming, { force: true }); }
}
function eachNeighbor(pixel, width, height, visit) {
  const x = pixel % width, y = Math.floor(pixel / width);
  for (let yy = Math.max(0, y - 1); yy <= Math.min(height - 1, y + 1); yy++)
    for (let xx = Math.max(0, x - 1); xx <= Math.min(width - 1, x + 1); xx++) {
      const q = yy * width + xx; if (q !== pixel) visit(q);
    }
}
export function componentsOf(image) {
  const { width, height, rgba } = image, labels = new Int32Array(width * height), queue = new Int32Array(labels.length), components = [];
  for (let seed = 0; seed < labels.length; seed++) {
    if (labels[seed] || rgba[seed * 4 + 3] <= CORE_ALPHA) continue;
    const label = components.length + 1; labels[seed] = label; queue[0] = seed;
    let at = 0, end = 1, pixels = 0, sx = 0, sy = 0, x0 = width, y0 = height, x1 = 0, y1 = 0;
    while (at < end) {
      const pixel = queue[at++], x = pixel % width, y = Math.floor(pixel / width);
      pixels++; sx += x; sy += y; x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + 1); y1 = Math.max(y1, y + 1);
      eachNeighbor(pixel, width, height, q => {
        if (!labels[q] && rgba[q * 4 + 3] > CORE_ALPHA) { labels[q] = label; queue[end++] = q; }
      });
    }
    components.push({ label, pixels, bounds: [x0, y0, x1, y1], center: [sx / pixels, sy / pixels] });
  }
  return { labels, components };
}
function groupSubjects(components, rows, expectedColumns) {
  assert.ok(components.length, 'No visible core ink');
  // A disconnected buckle, glow fleck or fingertip is not a second subject.
  // Never select a fixed number of largest components to make a desired grid.
  const largest = Math.max(...components.map(c => c.pixels)), minSubjectArea = Math.max(128, Math.floor(largest * .08));
  const subjects = components.filter(c => c.pixels >= minSubjectArea).sort((a, b) => a.center[1] - b.center[1]);
  assert.ok(subjects.length >= rows * 2, 'Too few separate body components; touching subjects need manual review');
  const gaps = subjects.slice(1).map((c, i) => ({ index: i + 1, distance: c.center[1] - subjects[i].center[1] })).sort((a, b) => b.distance - a.distance);
  const boundaries = gaps.slice(0, rows - 1).map(g => g.index).sort((a, b) => a - b), groups = []; let start = 0;
  for (const end of [...boundaries, subjects.length]) { groups.push(subjects.slice(start, end).sort((a, b) => a.center[0] - b.center[0])); start = end; }
  const counts = groups.map(g => g.length);
  assert.equal(new Set(counts).size, 1, `Actual subject counts differ by row: ${counts.join(',')}; no missing/invented cell`);
  const columns = counts[0];
  assert.ok(columns >= 2 && columns <= 32, 'Unreasonable actual column count');
  if (expectedColumns !== undefined) assert.equal(columns, expectedColumns, 'Actual columns differ from explicit source count');
  for (let row = 0; row < rows; row++) {
    const centers = groups[row].map(c => c.center[1]), spread = Math.max(...centers) - Math.min(...centers);
    const neighboring = [row ? median(groups[row - 1].map(c => c.center[1])) : -Infinity,
      row + 1 < rows ? median(groups[row + 1].map(c => c.center[1])) : Infinity];
    const center = median(centers), separation = Math.min(center - neighboring[0], neighboring[1] - center);
    assert.ok(spread < separation * .65, 'Ambiguous body rows; do not force an eight-row grouping');
    for (let c = 1; c < columns; c++) assert.ok(groups[row][c - 1].bounds[2] < groups[row][c].bounds[0],
      `No actual horizontal subject gutter at row ${row}, columns ${c - 1}/${c}; inspect touching/fragmented bodies`);
  }
  // Check that the eighth group was separated by a real centroid gap, not by
  // arbitrarily splitting a seven-row sheet or the anatomy of one subject.
  assert.ok(gaps[rows - 2].distance > (gaps[rows - 1]?.distance ?? 0) * 2, 'No unambiguous eight-direction body grouping');
  return { groups, rows, columns, minSubjectArea, largestComponent: largest, actualBodyComponents: subjects.length };
}
function nearestSubjects(image, labels, componentOwners) {
  const n = image.width * image.height, owner = new Int32Array(n).fill(-1), distance = new Int32Array(n).fill(-1), tied = new Uint8Array(n), queue = new Int32Array(n);
  let at = 0, end = 0;
  for (let p = 0; p < n; p++) if (componentOwners.has(labels[p])) { owner[p] = componentOwners.get(labels[p]); distance[p] = 0; queue[end++] = p; }
  // Native integer Chebyshev-distance Voronoi assignment. It moves NO pixels.
  // Primary body masks are immutable seeds. Ties are explicitly counted rather
  // than pretending overlapping alpha edges have an automatic semantic answer.
  while (at < end) {
    const p = queue[at++];
    eachNeighbor(p, image.width, image.height, q => {
      const d = distance[p] + 1;
      if (distance[q] < 0) { distance[q] = d; owner[q] = owner[p]; queue[end++] = q; }
      else if (distance[q] === d && owner[q] !== owner[p]) tied[q] = 1;
    });
  }
  return { owner, distance, tied };
}
function fingerprints(image, rect, owned, id, mirror = false) {
  const [x0, y0, x1, y1] = rect, width = x1 - x0, height = y1 - y0, bytes = Buffer.alloc(width * height * 4);
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const p = y * image.width + x;
    if (owned[p] !== id || image.rgba[p * 4 + 3] <= CORE_ALPHA) continue;
    const to = ((y - y0) * width + (mirror ? x1 - 1 - x : x - x0)) * 4;
    image.rgba.copy(bytes, to, p * 4, p * 4 + 4);
  }
  return sha(Buffer.concat([Buffer.from(`${width}:${height}:`), bytes]));
}
export function regrid(image, { rows = 8, columns: expectedColumns, padding = PADDING, groundColumns = [0, 1] } = {}) {
  assert.ok(rows >= 2 && rows <= 16 && Number.isInteger(rows));
  const { labels, components } = componentsOf(image), subjects = groupSubjects(components, rows, expectedColumns), columns = subjects.columns;
  const subjectOwners = new Map(), cells = subjects.groups.flatMap((group, row) => group.map((component, column) => {
    const id = row * columns + column; subjectOwners.set(component.label, id);
    return { id, row, column, direction: DIRS[row] ?? String(row), primaryCoreComponent: component,
      alphaPixels: 0, corePixels: 0, alphaSum: 0, partialAlphaPixels: 0, bounds: [image.width, image.height, 0, 0],
      coreBounds: [image.width, image.height, 0, 0], sourceOwnedPixelRuns: [], sourceEdgeCorePixels: 0, softAlphaTies: 0 };
  }));
  const nearest = nearestSubjects(image, labels, subjectOwners), fragments = [], fragmentVotes = new Map();
  for (const c of components) if (!subjectOwners.has(c.label)) fragmentVotes.set(c.label, new Map());
  for (let p = 0; p < labels.length; p++) if (fragmentVotes.has(labels[p])) {
    const votes = fragmentVotes.get(labels[p]), id = nearest.owner[p]; votes.set(id, (votes.get(id) ?? 0) + 1);
  }
  const componentOwners = new Map(subjectOwners);
  for (const c of components) if (!subjectOwners.has(c.label)) {
    const votes = [...fragmentVotes.get(c.label)].sort((a, b) => b[1] - a[1] || a[0] - b[0]), [id, winning] = votes[0];
    assert.ok(id >= 0);
    assert.ok(c.pixels < subjects.minSubjectArea * .25 || winning === c.pixels,
      'A substantial disconnected core fragment has ambiguous body ownership; manual segmentation needed');
    componentOwners.set(c.label, id); fragments.push({ ...c, assignedCell: id, votes, unanimousNearestBody: winning === c.pixels });
  }
  const owned = new Int32Array(labels.length).fill(-1); let sourceCorePixels = 0, sourceAlphaPixels = 0, sourceAlphaSum = 0, softAlphaTies = 0;
  let runOwner = -1, runStart = 0;
  function endRun(end) { if (runOwner >= 0) cells[runOwner].sourceOwnedPixelRuns.push([runStart, end]); }
  for (let p = 0; p < owned.length; p++) {
    const alpha = image.rgba[p * 4 + 3], id = alpha ? (labels[p] ? componentOwners.get(labels[p]) : nearest.owner[p]) : -1;
    if (id !== runOwner || p % image.width === 0) { endRun(p); runOwner = id; runStart = p; }
    if (!alpha) continue;
    assert.ok(Number.isInteger(id) && id >= 0 && id < cells.length, 'Unassigned source ink'); owned[p] = id;
    const cell = cells[id], x = p % image.width, y = Math.floor(p / image.width);
    cell.alphaPixels++; cell.alphaSum += alpha; if (alpha < 255) cell.partialAlphaPixels++;
    sourceAlphaPixels++; sourceAlphaSum += alpha;
    cell.bounds[0] = Math.min(cell.bounds[0], x); cell.bounds[1] = Math.min(cell.bounds[1], y);
    cell.bounds[2] = Math.max(cell.bounds[2], x + 1); cell.bounds[3] = Math.max(cell.bounds[3], y + 1);
    if (alpha > CORE_ALPHA) {
      cell.corePixels++; sourceCorePixels++;
      cell.coreBounds[0] = Math.min(cell.coreBounds[0], x); cell.coreBounds[1] = Math.min(cell.coreBounds[1], y);
      cell.coreBounds[2] = Math.max(cell.coreBounds[2], x + 1); cell.coreBounds[3] = Math.max(cell.coreBounds[3], y + 1);
      if (x === 0 || y === 0 || x === image.width - 1 || y === image.height - 1) cell.sourceEdgeCorePixels++;
    } else if (nearest.tied[p]) { cell.softAlphaTies++; softAlphaTies++; }
  }
  endRun(owned.length);
  // Preserve authored gait displacement relative to fixed per-column references
  // and one idle ground baseline per direction. Never re-center/ground each pose
  // by its own foot/hand/weapon bounding box, which would erase gait motion.
  const sourceColumnReferences = Array.from({ length: columns }, (_, c) => Math.round(median(subjects.groups.map(g => (g[c].bounds[0] + g[c].bounds[2]) / 2))));
  assert.ok(groundColumns.length && groundColumns.every(c => Number.isInteger(c) && c >= 0 && c < columns), 'Ground calibration columns outside actual source');
  const sourceRowGround = subjects.groups.map(g => Math.round(median(groundColumns.map(c => g[c].bounds[3]))));
  for (const cell of cells) cell.sourceGeometricReference = [sourceColumnReferences[cell.column], sourceRowGround[cell.row]];
  const left = Math.max(...cells.map(c => c.sourceGeometricReference[0] - c.bounds[0]));
  const right = Math.max(...cells.map(c => c.bounds[2] - c.sourceGeometricReference[0]));
  const above = Math.max(...cells.map(c => c.sourceGeometricReference[1] - c.bounds[1]));
  const below = Math.max(0, ...cells.map(c => c.bounds[3] - c.sourceGeometricReference[1]));
  const fw = left + right + padding * 2, fh = above + below + padding * 2, anchor = [left + padding, above + padding];
  assert.ok([fw, fh].every(n => Number.isInteger(n) && n > 0));
  const output = { width: fw * columns, height: fh * rows, rgba: Buffer.alloc(fw * columns * fh * rows * 4) };
  assert.ok(output.width <= 16384 && output.height <= 16384 && output.width * output.height <= 16 * 1024 * 1024, 'Regrid too large; inspect faint outliers instead of rescaling bodies');
  for (const cell of cells) {
    cell.destinationFrame = [cell.column * fw, cell.row * fh, fw, fh];
    cell.translation = [cell.column * fw + anchor[0] - cell.sourceGeometricReference[0], cell.row * fh + anchor[1] - cell.sourceGeometricReference[1]];
    cell.sourcePixelScale = 1;
    cell.destinationOwnedBounds = cell.bounds.map((n, i) => n + cell.translation[i % 2]);
    cell.sourceCoreSha256 = fingerprints(image, cell.coreBounds, owned, cell.id);
    cell.mirroredSourceCoreSha256 = fingerprints(image, cell.coreBounds, owned, cell.id, true);
    const [x0, y0, x1, y1] = cell.destinationOwnedBounds, [fx, fy] = cell.destinationFrame;
    assert.ok(x0 >= fx + padding && y0 >= fy + padding && x1 <= fx + fw - padding && y1 <= fy + fh - padding, 'Pose touches destination frame padding');
  }
  for (let p = 0; p < owned.length; p++) if (owned[p] >= 0) {
    const cell = cells[owned[p]], x = p % image.width + cell.translation[0], y = Math.floor(p / image.width) + cell.translation[1];
    const to = (y * output.width + x) * 4;
    assert.equal(output.rgba[to + 3], 0, 'Source poses overlap in destination'); image.rgba.copy(output.rgba, to, p * 4, p * 4 + 4);
  }
  const duplicateFrames = [], duplicateRows = [];
  for (let r = 0; r < rows; r++) {
    const row = cells.filter(c => c.row === r);
    for (let a = 0; a < columns; a++) for (let b = a + 1; b < columns; b++)
      if (row[a].sourceCoreSha256 === row[b].sourceCoreSha256) duplicateFrames.push([r, a, b]);
    for (let p = 0; p < r; p++) {
      const prior = cells.filter(c => c.row === p);
      if (row.every((c, i) => c.sourceCoreSha256 === prior[i].sourceCoreSha256)
        || row.every((c, i) => c.sourceCoreSha256 === prior[i].mirroredSourceCoreSha256)) duplicateRows.push([p, r]);
    }
  }
  assert.equal(duplicateFrames.length, 0, 'Exact translated duplicate animation poses: ' + JSON.stringify(duplicateFrames));
  assert.equal(duplicateRows.length, 0, 'Exact duplicate/mirrored direction rows: ' + JSON.stringify(duplicateRows));
  const png = encodePNG(output), decoded = decodePNG(png);
  assert.ok(decoded.rgba.equals(output.rgba), 'Regrid PNG changed RGBA');
  const proof = verifyRegrid(image, decoded, cells);
  return { png, output, cells, rows, columns, frameWidth: fw, frameHeight: fh, anchor, sourceColumnReferences, sourceRowGround,
    segmentation: { coreAlphaThreshold: CORE_ALPHA, connectivity: 8, minimumSubjectArea: subjects.minSubjectArea,
      coreComponents: components.length, primaryBodyComponents: subjects.actualBodyComponents, actualBodiesPerRow: subjects.groups.map(g => g.length),
      secondaryCoreComponents: fragments, softAlphaAssignment: 'Nearest original primary core (integer 8-neighbor/Chebyshev distance); alpha/RGB unchanged; core fragments remain whole',
      ambiguousSoftAlphaPixels: softAlphaTies, noAnatomyOrHandGuesses: true },
    proof: { ...proof, sourceCorePixels, sourceAlphaPixels, sourceAlphaSum, completePrimarySubjects: cells.length,
      exactDuplicatePosePairs: duplicateFrames, exactDuplicateOrMirroredRows: duplicateRows,
      sourcePixelScale: 1, sourcePixelsRescaled: 0, newPaintedPixels: 0, sourceEdgeContacts: cells.filter(c => c.sourceEdgeCorePixels).map(c => ({ row: c.row, column: c.column, pixels: c.sourceEdgeCorePixels })),
      semanticFacingApproval: false, anatomicalCompletenessCertified: false } };
}
export function verifyRegrid(source, output, cells) {
  const accounted = new Uint8Array(source.width * source.height), outputAccounted = new Uint8Array(output.width * output.height);
  let corePixels = 0, alphaPixels = 0, alphaSum = 0;
  for (const cell of cells) for (const [start, end] of cell.sourceOwnedPixelRuns) for (let p = start; p < end; p++) {
    assert.equal(accounted[p], 0, 'Source pixel assigned twice'); accounted[p] = 1;
    const x = p % source.width + cell.translation[0], y = Math.floor(p / source.width) + cell.translation[1];
    const q = y * output.width + x;
    assert.equal(outputAccounted[q], 0, 'Destination pixel assigned twice'); outputAccounted[q] = 1;
    assert.ok(source.rgba.subarray(p * 4, p * 4 + 4).equals(output.rgba.subarray(q * 4, q * 4 + 4)), 'Moved source pixel changed RGBA');
    const a = source.rgba[p * 4 + 3]; assert.ok(a > 0); alphaPixels++; alphaSum += a; if (a > CORE_ALPHA) corePixels++;
  }
  for (let p = 0; p < accounted.length; p++) assert.equal(accounted[p], source.rgba[p * 4 + 3] ? 1 : 0, 'Unaccounted visible source pixel');
  for (let p = 0; p < outputAccounted.length; p++) assert.equal(outputAccounted[p], output.rgba[p * 4 + 3] ? 1 : 0, 'Unmapped/new output pixel');
  return { copiedCorePixels: corePixels, copiedNonzeroAlphaPixels: alphaPixels, copiedAlphaSum: alphaSum,
    everyCorePixelAccountedExactlyOnce: true, everyNonzeroAlphaPixelAccountedExactlyOnce: true, copiedRgbaExact: true,
    sourceOrDestinationOverlaps: 0, discardedSourceAlphaPixels: 0, onlyTranslationAndTransparentPadding: true };
}

export function directSourceCells(image, result) {
  const ownership = new Int32Array(image.width * image.height).fill(-1);
  for (const cell of result.cells) for (const [start, end] of cell.sourceOwnedPixelRuns) ownership.fill(cell.id, start, end);
  const coverage = new Uint16Array(ownership.length), examples = [], sourceCellRects = Array.from({ length: result.rows }, () => []);
  let duplicateAlphaPixels = 0, duplicateCorePixels = 0, foreignAlphaPixels = 0, missingAlphaPixels = 0, missingCorePixels = 0;
  const unsafeEdgeCells = [];
  for (const cell of result.cells) {
    const b = cell.bounds, core = cell.coreBounds;
    // Minimal envelope containing every owned partial-alpha pixel, plus only
    // the extra margin required by the native strict core-edge rule. A blanket
    // padding would unnecessarily import neighboring antialiasing pixels.
    const bounds = [Math.max(0, Math.min(b[0], core[0] - 1)), Math.max(0, Math.min(b[1], core[1] - 1)),
      Math.min(image.width, Math.max(b[2], core[2] + 1)), Math.min(image.height, Math.max(b[3], core[3] + 1))];
    const rect = [bounds[0], bounds[1], bounds[2] - bounds[0], bounds[3] - bounds[1]];
    sourceCellRects[cell.row][cell.column] = rect;
    if (core[0] <= bounds[0] || core[1] <= bounds[1] || core[2] >= bounds[2] || core[3] >= bounds[3])
      unsafeEdgeCells.push({ row: cell.row, column: cell.column, sourceRect: rect, coreBounds: core });
    for (let y = bounds[1]; y < bounds[3]; y++) for (let x = bounds[0]; x < bounds[2]; x++) {
      const p = y * image.width + x, alpha = image.rgba[p * 4 + 3]; if (!alpha) continue;
      if (coverage[p]++) { duplicateAlphaPixels++; if (alpha > CORE_ALPHA) duplicateCorePixels++; }
      if (ownership[p] !== cell.id) {
        foreignAlphaPixels++;
        if (examples.length < 16) examples.push({ x, y, alpha, expectedCell: ownership[p], rectangleCell: cell.id });
      }
    }
  }
  for (let p = 0; p < coverage.length; p++) if (image.rgba[p * 4 + 3] && !coverage[p]) {
    missingAlphaPixels++; if (image.rgba[p * 4 + 3] > CORE_ALPHA) missingCorePixels++;
  }
  const safe = !duplicateAlphaPixels && !foreignAlphaPixels && !missingAlphaPixels && !unsafeEdgeCells.length;
  return { safe, status: safe ? 'exact-original-source-cell-rectangles' : 'rectangle-envelope-conflict-use-masked-regrid',
    sourceCellRects: safe ? sourceCellRects : null, diagnosticRectangles: safe ? undefined : sourceCellRects,
    proof: { sourceCorePixels: result.proof.sourceCorePixels, sourceAlphaPixels: result.proof.sourceAlphaPixels,
      everyCorePixelExactlyOnce: !duplicateCorePixels && !missingCorePixels,
      everyNonzeroAlphaPixelExactlyOnce: !duplicateAlphaPixels && !missingAlphaPixels,
      noForeignSubjectInk: !foreignAlphaPixels, duplicateAlphaPixels, duplicateCorePixels, foreignAlphaPixels,
      missingAlphaPixels, missingCorePixels, unsafeEdgeCells, conflictExamples: examples,
      imageModified: false, translation: [0, 0], sourcePixelScale: 1,
      hiddenTransparentRgbNote: 'Rectangles may overlap fully transparent RGBA only; no visible pixels overlap. Hidden RGB is not visible authored ink.' },
    registration: 'Coordinates remain original selected-source pixels. Existing source grip coordinates and crop/scale registration matrix remain unchanged; no hand/body sockets are inferred.' };
}

async function nativePackingCheck(items) {
  if (process.platform !== 'win32') return { checked: false, reason: 'Native Windows/System.Drawing packer unavailable; no release approval' };
  const packerBytes = await fs.readFile(inside(PACKER));
  const command = String.raw`
$ErrorActionPreference='Stop';$ProgressPreference='SilentlyContinue'
$payload=[Console]::In.ReadToEnd() | ConvertFrom-Json
$ast=[Management.Automation.Language.Parser]::ParseInput($payload.packer,[ref]$null,[ref]$null)
$definition=$ast.FindAll({param($n) $n -is [Management.Automation.Language.StringConstantExpressionAst] -and $n.Value.Contains('namespace DirectionalSpritePacking {')},$true)[0].Value
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition $definition
Add-Type -TypeDefinition 'public static class DirectionalAlphaProof { public static int Compare(byte[] rgba, byte[] bgra) { int mismatch=0; for(int p=3;p<rgba.Length;p+=4) if(rgba[p]!=bgra[p]) mismatch++; return mismatch; } }'
# Validate from in-memory PNG bytes. No temporary source, plan, report or image.
$results=@(foreach($item in $payload.items){
  $stream=[IO.MemoryStream]::new([Convert]::FromBase64String($item.png));$bitmap=$null;$ink=$null
  try {
    $bitmap=[Drawing.Bitmap]::new($stream)
    # Existing Ink accepts a path, not bytes. Use its exact byte-array core via
    # reflection in memory, avoiding a second interpretation of the analyzer.
    $type=[DirectionalSpritePacking.Ink]
    $ink=[Runtime.Serialization.FormatterServices]::GetUninitializedObject($type)
    $flags=[Reflection.BindingFlags]'Instance,Public,NonPublic'
    $type.GetField('Width',$flags).SetValue($ink,$bitmap.Width)
    $type.GetField('Height',$flags).SetValue($ink,$bitmap.Height)
    $type.GetField('bitmap',$flags).SetValue($ink,$bitmap)
    $rgba=[Convert]::FromBase64String($item.rgba);$bgra=[byte[]]::new($rgba.Length)
    # Verify native decode's alpha independently. Pixel RGB is checked exactly
    # against source mappings by the strict PNG codec, including partial alpha.
    $data=$bitmap.LockBits([Drawing.Rectangle]::new(0,0,$bitmap.Width,$bitmap.Height),[Drawing.Imaging.ImageLockMode]::ReadOnly,[Drawing.Imaging.PixelFormat]::Format32bppArgb)
    try {for($y=0;$y -lt $bitmap.Height;$y++){[Runtime.InteropServices.Marshal]::Copy([IntPtr]::Add($data.Scan0,$y*$data.Stride),$bgra,$y*$bitmap.Width*4,$bitmap.Width*4)}} finally {$bitmap.UnlockBits($data)}
    $nativeMismatch=[DirectionalAlphaProof]::Compare($rgba,$bgra)
    if($nativeMismatch){throw 'Native PNG alpha mismatch'}
    $type.GetField('pixels',$flags).SetValue($ink,$bgra)
    $rowCuts=$null;$colCuts=$null;$pivots=$null;$cellRects=$null
    if($null -ne $item.rowCuts){$rowCuts=[int[]]$item.rowCuts}
    if($null -ne $item.columnCuts){$colCuts=[int[][]]@($item.columnCuts)}
    if($null -ne $item.pivots){$pivots=[double[][]]@($item.pivots)}
    if($null -ne $item.cellRects){$cellRects=[int[][]]@($item.cellRects)}
    # Main's source-layout API is evolving. Bind the inspected actual signature
    # by parameter name, retaining ALL source cells (never hide extra columns).
    $method=$type.GetMethod('Analyze');$parameters=$method.GetParameters()
    $arguments=[object[]]::new($parameters.Length)
    for($i=0;$i -lt $parameters.Length;$i++) {
      switch($parameters[$i].Name) {
        'columns' {$arguments[$i]=[int]$item.columns}
        'rows' {$arguments[$i]=[int]$item.rows}
        'bands' {$arguments[$i]=$null}
        'rowCuts' {$arguments[$i]=$rowCuts}
        'colCuts' {$arguments[$i]=$colCuts}
        'pivots' {$arguments[$i]=$pivots}
        'standingColumns' {$arguments[$i]=[int[]]$item.standingColumns}
        'explicitBodyHeight' {$arguments[$i]=[double]::NaN}
        'retainedCells' {$arguments[$i]=[bool[]]@(1..([int]$item.columns*[int]$item.rows) | ForEach-Object {$true})}
        'cellRects' {$arguments[$i]=$cellRects}
        default {throw ('Unknown current Analyze parameter: '+$parameters[$i].Name)}
      }
    }
    $sheet=$method.Invoke($ink,$arguments)
    [DirectionalSpritePacking.Ink]::ValidateDirections($sheet,[int]$item.columns,[int]$item.rows)
    [pscustomobject]@{id=$item.id;pass=$true;nativeAlphaMismatches=$nativeMismatch;cells=$sheet.Cells.Length;bodyHeight=$sheet.BodyHeight;rowDetection=$sheet.RowDetection;columnDetection=$sheet.ColumnDetection}
  } catch {[pscustomobject]@{id=$item.id;pass=$false;error=$_.Exception.GetBaseException().Message}}
  finally {if($ink){$ink.Dispose();$bitmap=$null};if($bitmap){$bitmap.Dispose()};$stream.Dispose()}
})
ConvertTo-Json -InputObject $results -Depth 8 -Compress
`;
  const payload = { packer: packerBytes.toString('utf8'), items: items.flatMap(({ id, result: r, image, sourceBytes, direct, kind }) => {
    const normal = { id: id + '/regrid', png: r.png.toString('base64'), rgba: r.output.rgba.toString('base64'), rows: r.rows, columns: r.columns,
      standingColumns: kind === 'combat' ? [8] : [0, 1],
      rowCuts: Array.from({ length: r.rows + 1 }, (_, i) => i * r.frameHeight),
      columnCuts: Array.from({ length: r.rows }, () => Array.from({ length: r.columns + 1 }, (_, i) => i * r.frameWidth)),
      pivots: r.cells.map(c => [c.column * r.frameWidth + r.anchor[0], c.row * r.frameHeight + r.anchor[1]]) };
    return [normal, ...(direct?.safe ? [{ id: id + '/direct', png: sourceBytes.toString('base64'), rgba: image.rgba.toString('base64'),
      rows: r.rows, columns: r.columns, standingColumns: normal.standingColumns, cellRects: direct.sourceCellRects.flat(),
      rowCuts: null, columnCuts: null, pivots: null }] : [])];
  }) };
  const executable = path.join(process.env.WINDIR ?? 'C:\\Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe');
  const native = spawnSync(executable, ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(command, 'utf16le').toString('base64')],
    { cwd: ROOT, input: JSON.stringify(payload), encoding: 'utf8', timeout: 120000, maxBuffer: 8 * 1024 * 1024 });
  assert.equal(native.status, 0, native.error?.message ?? native.stderr);
  assert.ok((await fs.readFile(inside(PACKER))).equals(packerBytes), 'Packer changed during native checks; rerun');
  const results = JSON.parse(native.stdout.trim());
  assert.ok(results.every(r => r.pass), 'Existing native packer rejected regridded input: ' + JSON.stringify(results));
  return { checked: true, packer: PACKER, packerSha256: sha(packerBytes), results,
    scope: 'Native PNG alpha decode + existing unmodified C# Analyze/ValidateDirections on unit-scale regrid and safe original sourceCellRects, in memory. All source cells retained. No combat/family scale, grips, runtime fit or publication checks.' };
}

export async function selfTest() {
  function fixture(rows = 8, columns = 6, duplicate = false) {
    const width = columns * 42, height = rows * 24 + 28, image = { width, height, rgba: Buffer.alloc(width * height * 4) };
    for (let row = 0; row < rows; row++) for (let col = 0; col < columns; col++) {
      const x0 = col * 42 + (row % 2 ? 27 : 7), y0 = row * 24 + 8;
      for (let y = y0 - 1; y <= y0 + 28; y++) for (let x = x0 - 1; x <= x0 + 8; x++) {
        const core = x >= x0 && x < x0 + 8 && y >= y0 && y < y0 + 28;
        image.rgba.set([duplicate ? 50 : 20 + row * 23, duplicate ? 90 : 20 + col * 29, 113, core ? 201 : 17], (y * width + x) * 4);
      }
    }
    return image;
  }
  const image = fixture(), result = regrid(image);
  assert.equal(result.cells.length, 48); assert.equal(result.columns, 6);
  assert.ok(result.proof.everyCorePixelAccountedExactlyOnce && result.proof.everyNonzeroAlphaPixelAccountedExactlyOnce);
  assert.ok(result.cells.every(c => c.sourcePixelScale === 1));
  assert.ok(result.cells.every(c => c.sourceGeometricReference[1] === result.sourceRowGround[c.row]));
  assert.ok(directSourceCells(image, result).safe, 'Staggered overlapping row envelopes must permit independently safe whole-subject rectangles');
  const unsafe = { ...result, cells: result.cells.map(c => ({ ...c, bounds: [...c.bounds] })) };
  unsafe.cells[0].bounds = [0, 0, image.width, image.height];
  assert.equal(directSourceCells(image, unsafe).safe, false, 'Must never certify rectangles importing neighboring ink');
  assert.throws(() => regrid(fixture(7)), /Actual subject counts differ|grouping|Too few/);
  assert.equal(regrid(fixture(8, 9)).columns, 9, 'Must preserve actual ninth column, never coerce to eight');
  assert.throws(() => regrid(fixture(8, 9), { columns: 8 }), /Actual columns differ/);
  assert.throws(() => regrid(fixture(8, 6, true)), /duplicate animation poses/);
  const corrupt = { ...result.output, rgba: Buffer.from(result.output.rgba) }, cell = result.cells[0], p = cell.sourceOwnedPixelRuns[0][0];
  const q = (Math.floor(p / image.width) + cell.translation[1]) * corrupt.width + p % image.width + cell.translation[0]; corrupt.rgba[q * 4 + 3] ^= 1;
  assert.throws(() => verifyRegrid(image, corrupt, result.cells), /changed RGBA/);
  const duplicateCell = [...result.cells, result.cells[0]];
  assert.throws(() => verifyRegrid(image, result.output, duplicateCell), /assigned twice/);
  const extra = { ...result.output, rgba: Buffer.from(result.output.rgba) }; extra.rgba[3] = 99;
  assert.throws(() => verifyRegrid(image, extra, result.cells), /new output pixel/);
  assert.throws(() => inside('../manifest.json'), /escapes/);
  console.log('PASS regrid fixtures: overlapping row extents, independent full-body masks, exact core+soft RGBA conservation, integer translation/shared unit scale/fixed idle baselines; actual 9-column retention; missing row, wrong count, duplicate poses, duplicate ownership, new/corrupted pixels, unsafe path rejection. No files written.');
}

async function run({ ids, analyzeOnly }) {
  const inputs = new Map();
  const read = async asset => {
    const full = inside(asset); await noLinks(full); const bytes = await fs.readFile(full);
    if (inputs.has(asset)) assert.equal(inputs.get(asset), sha(bytes), 'Input changed: ' + asset); inputs.set(asset, sha(bytes)); return bytes;
  };
  const plan = parseJSON(await read(PLAN)), receipts = parseJSON(await read(RECEIPTS)), prepared = [];
  for (const id of ids) {
    assert.ok(/^[a-z0-9_]+-locomotion$/.test(id) || COMBAT_IDS.includes(id), 'Combat helper scope is the seven explicitly authorized failed sources only');
    const job = plan.jobs.find(j => j.id === id); assert.ok(job && ['locomotion', 'combat'].includes(job.kind), 'Missing source job ' + id);
    const choices = receipts.files.filter(r => r.id === id && r.selected === true);
    assert.equal(choices.length, 1, 'Need one selected source receipt: ' + id);
    const receipt = choices[0], source = receipt.asset;
    assert.ok(source.startsWith('art-source/directional-sprites/') && /\.png$/i.test(source), 'Not an original directional source');
    assert.ok(!source.startsWith(OUTPUT + '/'), 'Already regridded source; original component provenance needed');
    const groundColumns = job.kind === 'combat' ? [8] : [0, 1];
    const bytes = await read(source), image = decodePNG(bytes), result = regrid(image, { rows: 8, groundColumns });
    const direct = directSourceCells(image, result);
    const asset = OUTPUT + '/' + id + '.png', sidecar = OUTPUT + '/' + id + '.json';
    const pivots = Array.from({ length: 8 }, (_, row) => result.cells.filter(c => c.row === row).map(c => [c.column * result.frameWidth + result.anchor[0], row * result.frameHeight + result.anchor[1]]));
    const proposal = { receiptAsset: asset, planPatch: { sourceColumns: result.columns, baseSourceRows: 8,
      gridCuts: { rows: Array.from({ length: 9 }, (_, i) => i * result.frameHeight), columns: Array.from({ length: result.columns + 1 }, (_, i) => i * result.frameWidth) }, sourcePivots: pivots },
      selection: 'Main-owned; proposal only, not applied. Preserve actual authored columns; explicit sourceColumns on each clip when counts differ.',
      existingRuntimeColumns: job.columns, existingSourceColumns: job.sourceColumns ?? job.columns,
      clipSelectionReviewRequired: result.columns !== (job.sourceColumns ?? job.columns),
      existingClips: job.clips, existingRowOverrides: job.rowOverrides ?? [],
      direction: 'Geometry cannot repair wrong semantic facing. Keep main-approved replacement strips, including Christian E row.' };
    let rawProvenance = null;
    if (receipt.originalAsset && receipt.originalAsset !== source) {
      const raw = await read(receipt.originalAsset); rawProvenance = { source: receipt.originalAsset, sha256: sha(raw) };
    }
    let gripProvenance = null;
    if (receipt.gripRegistration) gripProvenance = { asset: receipt.gripRegistration, sha256: sha(await read(receipt.gripRegistration)),
      coordinates: 'Original source registration remains main-owned; direct rectangles require no offset. Masked regrid fallback requires cell.translation before crop/scale matrix.' };
    const directProposal = direct.safe ? { receiptAsset: source,
      planPatch: { sourceColumns: result.columns, baseSourceRows: 8, sourceCellRects: direct.sourceCellRects },
      clearFields: ['gridCuts', 'sourceBands'], sourceGripOffset: [0, 0], sourceGripScale: 1,
      selection: proposal.selection, existingClips: job.clips, existingRowOverrides: job.rowOverrides ?? [],
      clipSelectionReviewRequired: proposal.clipSelectionReviewRequired } : null;
    const metadata = { schema: SCHEMA, version: 1, id, character: job.character, kind: job.kind, selected: false,
      reviewStatus: result.proof.sourceEdgeContacts.length ? 'candidate-source-edge-contact-review-required' : 'candidate-mechanical-regrid',
      source, sourceSha256: sha(bytes), rawProvenance, asset, sha256: sha(result.png), sourceDimensions: [image.width, image.height],
      dimensions: [result.output.width, result.output.height], sourcePixelScale: 1, rows: 8, sourceColumns: result.columns,
      frameWidth: result.frameWidth, frameHeight: result.frameHeight, transparentPadding: PADDING, directionOrder: DIRS,
      sourceColumnReferences: result.sourceColumnReferences, sourceRowGround: result.sourceRowGround, sourceGroundColumns: groundColumns, destinationGeometricReferenceInFrame: result.anchor,
      anchorMethod: `Per-column median original primary bounding-center X; fixed per-direction ${job.kind === 'combat' ? 'block column 8' : 'first-two-idle'} core bottom Y; integer translation. Geometric registration only, NOT body joints/hands or anatomical certification.`,
      segmentation: result.segmentation, pixelProof: result.proof, cells: result.cells, proposal,
      directSourceCells: direct, directProposal, preferredProposal: directProposal ?? proposal, gripProvenance,
      limitations: ['Every existing nonzero-alpha pixel is assigned once; zero-alpha hidden RGB is not artwork and is not copied.',
        'No rescaling, reflections, painting, invented poses, alpha cleanup, anatomy repair or crop-away of core ink.',
        'Source-edge contacts remain explicit: padding does not prove missing anatomy was restored.',
        'Soft-alpha equidistance ties and secondary-fragment ownership are reported for human review.',
        'Semantic eight views, identity, gait cadence and original anatomical completeness require main review.',
        'Main owns all plan/receipt changes and action mappings. Orc Grunt original-art exception is untouched; all-90 modular metadata still required.'] };
    prepared.push({ id, result, metadata, asset, sidecar, direct, sourceBytes: bytes, image, kind: job.kind });
    console.log(`${id}: ${result.columns} actual columns x8; ${result.cells.length} separate primary subjects, ${result.proof.sourceCorePixels} core / ${result.proof.sourceAlphaPixels} alpha pixels retained; no scaling. Source-edge contacts: ${result.proof.sourceEdgeContacts.length} cells.`);
  }
  const native = await nativePackingCheck(prepared);
  for (const [asset, digest] of inputs) assert.equal(sha(await fs.readFile(inside(asset))), digest, 'Input changed before publication: ' + asset);
  const generatedAt = new Date().toISOString();
  for (const item of prepared) { item.metadata.generatedAt = generatedAt; item.metadata.nativePackingCheck = native.results?.filter(r => r.id.startsWith(item.id + '/')) ?? native; }
  const index = { schema: SCHEMA, version: 1, generatedAt, analyzeOnly, proposalOnly: true, inputHashes: Object.fromEntries(inputs), nativePackingCheck: native,
    sources: prepared.map(item => ({ id: item.id, source: item.metadata.source, sourceSha256: item.metadata.sourceSha256,
      asset: item.asset, sidecar: item.sidecar, sha256: item.metadata.sha256, actualColumns: item.result.columns, rows: 8,
      dimensions: item.metadata.dimensions, sourcePixelScale: 1, reviewStatus: item.metadata.reviewStatus,
      sourceEdgeContacts: item.result.proof.sourceEdgeContacts, ambiguousSoftAlphaPixels: item.result.segmentation.ambiguousSoftAlphaPixels,
      directSourceCells: item.direct, directProposal: item.metadata.directProposal,
      preferredProposal: item.metadata.preferredProposal, proposal: item.metadata.proposal })), planModified: false, receiptsModified: false, runtimeAssetsModified: false };
  if (!analyzeOnly) {
    for (const item of prepared) { await write(item.asset, item.result.png); await write(item.sidecar, JSON.stringify(item.metadata, null, 2) + '\n'); }
    await write(OUTPUT + '/index.json', JSON.stringify(index, null, 2) + '\n');
    for (const item of prepared) assert.equal(sha(await fs.readFile(inside(item.asset))), item.metadata.sha256, 'Written regrid PNG differs');
  }
  console.log(JSON.stringify({ pass: true, published: !analyzeOnly, sources: prepared.length, nativeChecks: native.results?.length ?? 0,
    index: analyzeOnly ? null : OUTPUT + '/index.json', actualColumns: Object.fromEntries(prepared.map(i => [i.id, i.result.columns])),
    mainPlanOrReceiptsModified: false, artApproved: false }, null, 2));
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2); let ids = DEFAULT_IDS, self = false, analyzeOnly = false;
    for (let i = 0; i < args.length; i++) {
      if (args[i] === '--self-test') self = true;
      else if (args[i] === '--analyze-only') analyzeOnly = true;
      else if (args[i] === '--id') { assert.ok(args[i + 1] && !args[i + 1].startsWith('--'), '--id requires a value'); ids = [...new Set(args[++i].split(',').filter(Boolean))]; }
      else throw Error('Unknown option ' + args[i]);
    }
    if (self) await selfTest();
    if (!self || analyzeOnly || args.includes('--id')) await run({ ids, analyzeOnly });
  } catch (error) { console.error(error.stack ?? error.message); process.exitCode = 1; }
}
