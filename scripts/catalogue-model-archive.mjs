#!/usr/bin/env node
// Offline catalogue of retained assets. The default/--check path never writes.
import { createHash } from 'node:crypto';
import { createReadStream, closeSync, fstatSync, openSync, readSync } from 'node:fs';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

export const BASELINE = 'd8452a96a154909cf931163e2ea879153922da49';
export const CATALOGUE = 'art/characters/model-archive.json';
const ROOT = fileURLToPath(new URL('../', import.meta.url));
const LIBRARY = 'art/characters/banner-character-library.blend';
const MANIFEST = 'assets/models/manifest.json';
const ART_MANIFEST = 'assets/models/art-manifest.json';
const sorted = values => [...values].sort();
const entries = object => Object.entries(object).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const json = async path => JSON.parse(await readFile(path, 'utf8'));

async function walk(root, directory) {
  const paths = [];
  for (const item of await readdir(resolve(root, directory), { withFileTypes: true })) {
    if (item.name === '__pycache__') continue;
    const path = `${directory}/${item.name}`;
    if (item.isDirectory()) paths.push(...await walk(root, path));
    else if (item.isFile()) paths.push(path);
    else throw new Error(`Archive must contain ordinary files: ${path}`);
  }
  return sorted(paths);
}

async function fingerprint(root, path) {
  const hash = createHash('sha256');
  let bytes = 0;
  for await (const chunk of createReadStream(resolve(root, path))) {
    bytes += chunk.length;
    hash.update(chunk);
  }
  return { path, bytes, sha256: hash.digest('hex') };
}

// Inspect the actual uncompressed Blender 4.5 library without loading Blender,
// evaluating Python, allocating the whole 758 MB file, or saving the source.
// This intentionally accepts only its verified v405, 64-bit little-endian layout.
export function inspectBlenderLibrary(path) {
  const fd = openSync(path, 'r');
  try {
    const size = fstatSync(fd).size;
    const window = Buffer.alloc(1024 * 1024);
    let start = -1, used = 0;
    const take = (position, length) => {
      assert(length <= window.length && position + length <= size, 'Truncated Blender block');
      if (position < start || position + length > start + used) {
        start = position;
        used = readSync(fd, window, 0, window.length, position);
      }
      assert(position + length <= start + used, 'Truncated Blender read');
      return window.subarray(position - start, position - start + length);
    };
    assert(take(0, 12).toString('ascii') === 'BLENDER-v405', 'Expected uncompressed 64-bit little-endian Blender v405 library');
    const names = { AC: [], AR: [], GR: [] };
    const counts = { meshDatablocks: 0, materialDatablocks: 0, imageDatablocks: 0 };
    let position = 12, ended = false;
    while (position < size) {
      const header = take(position, 24);
      const code = header.toString('ascii', 0, 4).replace(/\0/g, '');
      const length = header.readUInt32LE(4);
      assert(position + 24 + length <= size, 'Truncated Blender payload');
      if (code in names) {
        // v405 ID has five pointers before its 66-byte name (including ID code).
        assert(length >= 106 && header.readUInt32LE(20) === 1, `Invalid Blender ${code} block`);
        const field = take(position + 24 + 40, 66);
        const end = field.indexOf(0);
        assert(end > 2 && field.toString('ascii', 0, 2) === code, `Invalid Blender ${code} ID name`);
        names[code].push(field.toString('utf8', 2, end));
      }
      if (code === 'ME') counts.meshDatablocks++;
      if (code === 'MA') counts.materialDatablocks++;
      if (code === 'IM') counts.imageDatablocks++;
      position += 24 + length;
      if (code === 'ENDB') { ended = true; break; }
    }
    assert(ended && position === size, 'Missing Blender end block or trailing data');
    for (const [code, values] of Object.entries(names)) assert(new Set(values).size === values.length, `Duplicate Blender ${code} names`);
    return { blenderFileVersion: 405, armatures: sorted(names.AR), collections: sorted(names.GR), actions: sorted(names.AC), ...counts };
  } finally { closeSync(fd); }
}

async function meshMetadata(root, path, entry, id) {
  // Meshes are small; the large editable library alone uses bounded window reads.
  const bytes = await readFile(resolve(root, path));
  assert(bytes.length >= 16 && bytes.toString('ascii', 0, 4) === 'B3D1', `${path}: invalid B3D header`);
  const version = bytes.readUInt32LE(4), length = bytes.readUInt32LE(8);
  assert(version === 2 && length <= bytes.length - 16, `${path}: invalid B3D layout`);
  const meta = JSON.parse(bytes.toString('utf8', 16, 16 + length));
  assert(meta.vertexStride === 56 && bytes.length === 16 + length + meta.vertices * 56, `${path}: invalid vertex payload`);
  for (const key of ['rig', 'clips', 'height', 'vertices']) assert(meta[key] === entry[key], `${id}: manifest/binary ${key} mismatch`);
  assert(meta.id === id && meta.vertices === bytes.readUInt32LE(12), `${id}: binary identity/count mismatch`);
  return { version, ...meta, bones: meta.bones.map(({ name, parent }) => ({ name, parent })) };
}

export async function buildCatalogue(root = ROOT) {
  const manifest = await json(resolve(root, MANIFEST));
  const art = await json(resolve(root, ART_MANIFEST));
  assert(Object.keys(manifest.characters).length === 90, 'Archive requires all 90 character identities');
  assert(Object.keys(manifest.attachments).length === 14, 'Archive requires all 14 equipment attachments');
  assert(Object.keys(manifest.clips).length === 11, 'Archive requires all 11 clip libraries');
  const roster = [...Object.keys(manifest.characters), ...Object.keys(manifest.attachments)];
  assert(new Set(roster).size === 104, 'Character/attachment identities must be distinct');
  assert(art.characters === 90 && art.attachments === 14, 'Art manifest roster count mismatch');
  assert(JSON.stringify(sorted(Object.keys(art.models))) === JSON.stringify(sorted(roster)), 'Art manifest roster mismatch');

  const filesByPath = new Map();
  const include = (path, role) => {
    assert(!path.includes('..') && !path.includes('\\') && !path.startsWith('/') && !path.includes(':'), `Unsafe archive path: ${path}`);
    if (!filesByPath.has(path)) filesByPath.set(path, new Set());
    filesByPath.get(path).add(role);
  };
  const modelFiles = await walk(root, 'assets/models');
  for (const path of modelFiles) include(path, path.endsWith('.b3d') ? 'runtime-mesh' : path.includes('/portraits/') ? 'model-portrait-reference' : path.includes('/clips-') ? 'shared-animation' : 'runtime-material-or-manifest');
  const expectedMeshes = sorted(roster.map(id => `assets/models/${({ ...manifest.characters, ...manifest.attachments })[id].mesh}`));
  assert(new Set(expectedMeshes).size === 104, 'Each identity must have a distinct mesh');
  assert(JSON.stringify(modelFiles.filter(path => path.endsWith('.b3d'))) === JSON.stringify(expectedMeshes), 'Disk mesh roster differs from manifest (missing or unlisted .b3d)');
  for (const path of await walk(root, 'art/characters')) {
    if (path === CATALOGUE) continue;
    assert(!/\.blend\d+$/.test(path), `Redundant Blender backup in archive: ${path}`);
    include(path, path === LIBRARY ? 'editable-library' : path.includes('/source/') ? 'authoring-source' : 'authoring-material-or-reference');
  }
  for (const path of await walk(root, 'scripts/blender')) if (path.endsWith('.py')) include(path, 'blender-generator-or-editor');
  // Hash the dedicated archival inspectors and license tooling. Production QA
  // follows the live renderer; pin its historical version below instead.
  for (const path of ['scripts/model-gallery.mjs', 'scripts/model-smoke.mjs', 'scripts/licenses.mjs']) include(path, 'inspection-or-license-script');
  for (const path of ['LICENSE-CONTENT', 'LICENSE-MIT', 'LICENSE-APACHE', 'THIRD_PARTY_LICENSES.txt', 'TRADEMARKS.md']) include(path, 'license-or-attribution');
  for (const path of await walk(root, 'screenshots/v0.14.0')) include(path, 'v0.14.0-visual-reference');

  const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
  assert(git(['rev-parse', 'v0.14.0^{commit}']).trim() === BASELINE, 'v0.14.0 must resolve to the recorded archive revision');
  const tree = new Map(git(['ls-tree', '-r', '-z', BASELINE]).split('\0').filter(Boolean).map(line => {
    const [record, path] = line.split('\t');
    return [path, record.split(' ')[2]];
  }));
  const files = [];
  // Sequential streaming bounds memory and disk concurrency even for the .blend.
  for (const [path, roles] of entries(Object.fromEntries(filesByPath))) {
    const file = await fingerprint(root, path);
    files.push({ ...file, roles: sorted(roles), baselineGitBlob: tree.get(path) ?? null });
  }
  const fileMap = new Map(files.map(file => [file.path, file]));
  const ref = path => {
    assert(fileMap.has(path), `Reference outside catalogue: ${path}`);
    const { bytes, sha256 } = fileMap.get(path);
    return { path, bytes, sha256 };
  };
  for (const input of [...art.sources, art.generatedMaterial]) assert(ref(input.path).sha256 === input.sha256, `${input.path}: source provenance SHA-256 mismatch`);

  const source = inspectBlenderLibrary(resolve(root, LIBRARY));
  assert(source.armatures.length === 104, 'Editable library requires 104 armatures');
  const clips = [];
  const exportedActions = new Set();
  for (const [id, filename] of entries(manifest.clips)) {
    const path = `assets/models/${filename}`, library = await json(resolve(root, path));
    const actions = {};
    for (const [name, clip] of entries(library.clips)) {
      const editableAction = `${id} / ${name}`;
      assert(source.actions.includes(editableAction), `Missing editable action: ${editableAction}`);
      assert(clip.frames === Math.max(3, Math.round(clip.duration * 60) + 1), `${id}/${name}: invalid 60 Hz frame count`);
      assert(clip.samples.length === clip.frames * library.bones.length * 10, `${id}/${name}: invalid TRS sample count`);
      exportedActions.add(editableAction);
      actions[name] = { duration: clip.duration, loop: clip.loop, frames: clip.frames, sampleCount: clip.samples.length, editableAction };
    }
    clips.push({ id, ...ref(path), bones: library.bones, actionCount: Object.keys(actions).length, actions });
  }
  assert(exportedActions.size === 522, 'Archive requires all 522 exported rig/clip actions');
  const clipMap = new Map(clips.map(library => [library.id, library]));
  const models = [];
  for (const [kind, rows] of [['character', manifest.characters], ['attachment', manifest.attachments]]) {
    for (const [id, entry] of entries(rows)) {
      const mesh = `assets/models/${entry.mesh}`, clip = clipMap.get(entry.clips);
      assert(clip, `${id}: missing clip library`);
      const metadata = await meshMetadata(root, mesh, entry, id);
      assert(JSON.stringify(metadata.bones.map(bone => bone.name)) === JSON.stringify(clip.bones), `${id}: mesh/clip skeleton mismatch`);
      assert(art.models[id].triangles === metadata.vertices / 3 && art.models[id].rig === metadata.rig, `${id}: art metadata mismatch`);
      const collection = `${id} ${kind === 'character' ? 'character' : 'attachment'}`;
      const armatures = source.armatures.filter(name => name === `${id} Skeleton` || name.startsWith(`${id} Skeleton.`));
      assert(source.collections.includes(collection) && armatures.length === 1, `${id}: missing/ambiguous editable collection or rig`);
      models.push({ id, kind, manifest: entry, mesh: ref(mesh), metadata, authoring: art.models[id], clips: { id: entry.clips, path: clip.path, sha256: clip.sha256 }, texture: `assets/models/${manifest.texture}`, editable: { library: LIBRARY, collection, armature: armatures[0] } });
    }
  }
  const texture = await readFile(resolve(root, `assets/models/${manifest.texture}`));
  assert(texture.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), 'Shared material must be PNG');
  const dimensions = [texture.readUInt32BE(16), texture.readUInt32BE(20)];
  assert(JSON.stringify(dimensions) === JSON.stringify(art.textureSize), 'Shared material dimensions mismatch');

  // Actively edited engine/docs and production QA are recorded by historical
  // Git blob only, so current runtime maintenance cannot invalidate the art.
  const historicalDependencies = ['docs/3d-characters.md', 'src/engine/render/sprites.ts', 'src/engine/render/models.ts', 'src/game/render/model-motion.ts', 'tests/models.test.ts', 'tests/model-textures.test.ts', 'package.json', 'scripts/combat-feel-smoke.mjs'].map(path => ({ path, baselineGitBlob: tree.get(path) }));
  for (const dependency of historicalDependencies) assert(dependency.baselineGitBlob, `Missing baseline dependency: ${dependency.path}`);
  return {
    schemaVersion: 1,
    purpose: 'Retained 3D authoring and runtime archive; current world actors use sprites.',
    baseline: { tag: 'v0.14.0', revision: BASELINE },
    hashPolicy: 'SHA-256 of actual working-tree bytes, including text line endings; baselineGitBlob identifies the separate historical Git blob.',
    counts: { characters: 90, attachments: 14, clipLibraries: clips.length, exportedActions: exportedActions.size, editableActions: source.actions.length, additionalEditableActions: source.actions.length - exportedActions.size, files: files.length, bytes: files.reduce((sum, file) => sum + file.bytes, 0) },
    manifests: { runtime: ref(MANIFEST), art: ref(ART_MANIFEST), generator: manifest.generator, artRevision: manifest.artRevision },
    editableLibrary: { ...ref(LIBRARY), ...source, exportedActions: sorted(exportedActions), additionalActions: source.actions.filter(name => !exportedActions.has(name)) },
    materials: { runtime: { ...ref(`assets/models/${manifest.texture}`), dimensions }, originalGenerated: ref(art.generatedMaterial.path), specification: ref(art.generatedMaterial.specification), sources: art.sources.map(input => ref(input.path)) },
    provenance: { description: 'Retained local provenance and license texts are authoritative for this record.', sourceReadme: 'art/characters/source/README.md', credits: 'assets/models/CREDITS-MODELS.md', makehumanLicense: 'art/characters/source/makehuman/LICENSE.ASSETS.md', shippedMakehumanLicense: 'assets/models/MAKEHUMAN-CC0.md', originalContentLicense: 'LICENSE-CONTENT', codeLicenses: ['LICENSE-MIT', 'LICENSE-APACHE'], makehumanRevision: 'a8bc2d54ff0ac92e78ff71431b1023eda42bf482', makehumanPackSha256: 'b542127a8e25547c7c29c19f2d1d2adb9a664c80396ecd694095dbc8028a0107' },
    historicalDependencies,
    models,
    clipLibraries: clips,
    files,
  };
}

export function compareCatalogues(recorded, actual) {
  const differences = [];
  const visit = (before, after, path) => {
    if (Object.is(before, after)) return;
    if (before === null || after === null || typeof before !== 'object' || typeof after !== 'object' || Array.isArray(before) !== Array.isArray(after)) {
      differences.push(`${path}: recorded ${JSON.stringify(before)}, actual ${JSON.stringify(after)}`);
      return;
    }
    for (const key of sorted(new Set([...Object.keys(before), ...Object.keys(after)]))) {
      const label = Array.isArray(after) ? `[${after[key]?.path ?? after[key]?.id ?? before[key]?.path ?? before[key]?.id ?? key}]` : `.${key}`;
      visit(before[key], after[key], `${path}${label}`);
    }
  };
  visit(recorded, actual, 'archive');
  return differences;
}

async function main() {
  const args = process.argv.slice(2);
  assert(args.length <= 1 && ['--check', '--json', '--write', undefined].includes(args[0]), 'Usage: node scripts/catalogue-model-archive.mjs [--check|--json|--write]');
  const catalogue = await buildCatalogue();
  if (args[0] === '--json') { process.stdout.write(JSON.stringify(catalogue, null, 2) + '\n'); return; }
  if (args[0] === '--write') {
    await writeFile(resolve(ROOT, CATALOGUE), JSON.stringify(catalogue, null, 2) + '\n');
    console.log(`Wrote only ${CATALOGUE}`);
    return;
  }
  const recorded = await json(resolve(ROOT, CATALOGUE));
  const differences = compareCatalogues(recorded, catalogue);
  if (differences.length) throw new Error(`Archive differs (${differences.length} fields):\n${differences.slice(0, 20).join('\n')}\nReview changes before explicitly regenerating the catalogue.`);
  console.log(`Archive verified (read-only): ${catalogue.counts.characters} characters, ${catalogue.counts.attachments} attachments, ${catalogue.counts.clipLibraries} clip libraries, ${catalogue.counts.exportedActions} exported / ${catalogue.counts.editableActions} editable actions, ${catalogue.counts.files} SHA-256 file records.`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
