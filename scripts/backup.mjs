// Compact immutable release trees by content-addressing each file. Unchanged
// files across releases become hard links to one stored blob; Git tags retain
// the source needed to rebuild any version.
import { chmodSync, closeSync, copyFileSync, existsSync, linkSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync, readSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const releases = join(root, 'releases');
const blobs = join(releases, '.objects', 'sha256');
const backups = join(root, 'backups');
const manifestName = 'backup-manifest.json';
const command = process.argv[2] ?? 'help';
const versionPattern = /^v(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/;
let tempSequence = 0;
const verifiedObjects = new Set();

function git(...args) { return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); }
function hashFile(path) {
  const h = createHash('sha256'), fd = openSync(path, 'r'), buffer = Buffer.allocUnsafe(1024 * 1024);
  try { let bytes; while ((bytes = readSync(fd, buffer, 0, buffer.length, null)) > 0) h.update(buffer.subarray(0, bytes)); }
  finally { closeSync(fd); }
  return h.digest('hex');
}
function versions() {
  if (!existsSync(releases)) return [];
  return readdirSync(releases, { withFileTypes: true }).filter(x => x.isDirectory() && versionPattern.test(x.name)).map(x => x.name).sort();
}
function listFiles(dir, base = dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (dir === releases && entry.name === '.objects') continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) listFiles(path, base, out);
    else if (entry.isFile()) {
      if (relative(base, path).split(sep).join('/') !== manifestName) out.push(path);
    } else throw new Error(`Unexpected non-file in release backup: ${path}`);
  }
  return out;
}
function objectPath(hash, mode) { return join(blobs, hash.slice(0, 2), `${hash}-${(mode & 0o777).toString(8)}`); }
function ensureObject(source, hash, mode) {
  const object = objectPath(hash, mode);
  mkdirSync(dirname(object), { recursive: true });
  if (!existsSync(object)) {
    try { copyFileSync(source, object, 1); chmodSync(object, mode & 0o777); }
    catch (error) { if (!existsSync(object)) throw error; }
  }
  const st = statSync(object);
  if (st.size !== statSync(source).size) throw new Error(`Content store size verification failed: ${object}`);
  if (!verifiedObjects.has(object)) {
    if (hashFile(object) !== hash) throw new Error(`Content store verification failed: ${object}`);
    verifiedObjects.add(object);
  }
  return object;
}
function replaceWithLink(file, object) {
  const n = `${process.pid}-${++tempSequence}`;
  const linked = `${file}.backup-link-${n}`, original = `${file}.backup-original-${n}`;
  linkSync(object, linked);
  try {
    renameSync(file, original);
    try { renameSync(linked, file); }
    catch (error) { renameSync(original, file); throw error; }
    rmSync(original);
  } finally {
    if (existsSync(linked)) rmSync(linked);
  }
}
function manifestFor(version, folder, fileList) {
  const files = fileList.map(file => {
    const st = statSync(file), hash = hashFile(file), mode = st.mode & 0o777;
    const object = ensureObject(file, hash, mode);
    const fileStat = lstatSync(file), objectStat = statSync(object);
    if (fileStat.dev !== objectStat.dev || fileStat.ino !== objectStat.ino) replaceWithLink(file, object);
    return { path: relative(folder, file).split(sep).join('/'), size: st.size, mode, sha256: hash };
  }).sort((a, b) => a.path.localeCompare(b.path));
  let sourceCommit = null;
  try { sourceCommit = git('rev-parse', `refs/tags/${version}^{commit}`); } catch { /* legacy artifact without a matching source tag */ }
  return { format: 1, version, sourceCommit, storage: 'sha256 content-addressed hard links', files };
}
function compact() {
  const found = versions();
  if (!found.length) throw new Error(`No versioned release directories found under ${releases}`);
  mkdirSync(blobs, { recursive: true });
  let logicalBytes = 0;
  for (const version of found) {
    const folder = join(releases, version), fileList = listFiles(folder);
    const manifest = manifestFor(version, folder, fileList);
    logicalBytes += manifest.files.reduce((n, f) => n + f.size, 0);
    writeFileSync(join(folder, manifestName), JSON.stringify(manifest, null, 2) + '\n');
    console.log(`${version}: indexed ${manifest.files.length} files (${(manifest.files.reduce((n, f) => n + f.size, 0) / 1048576).toFixed(1)} MiB logical)`);
  }
  let blobCount = 0, storedBytes = 0, collected = 0;
  for (const prefix of readdirSync(blobs, { withFileTypes: true })) {
    if (!prefix.isDirectory()) continue;
    const dir = join(blobs, prefix.name);
    for (const name of readdirSync(dir)) {
      const path = join(dir, name), st = statSync(path);
      if (st.nlink === 1) { rmSync(path); collected++; continue; }
      blobCount++; storedBytes += st.size;
    }
    if (readdirSync(dir).length === 0) rmSync(dir, { recursive: true });
  }
  console.log(`Compacted ${found.length} releases: ${logicalBytes.toLocaleString()} logical bytes share ${blobCount.toLocaleString()} blobs (${storedBytes.toLocaleString()} bytes); collected ${collected} unreferenced blobs.`);
}
function verify() {
  const found = versions(); if (!found.length) throw new Error('No release versions found.');
  let checked = 0;
  for (const version of found) {
    const folder = join(releases, version), path = join(folder, manifestName);
    if (!existsSync(path)) throw new Error(`${version} has not been compacted; run backup:compact.`);
    const manifest = JSON.parse(readFileSync(path, 'utf8'));
    if (manifest.format !== 1 || manifest.version !== version || !Array.isArray(manifest.files)) throw new Error(`Invalid release backup manifest: ${path}`);
    const actual = listFiles(folder).map(file => relative(folder, file).split(sep).join('/')).sort();
    const expected = manifest.files.map(file => file.path).sort();
    if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(`${version} file list does not match its backup manifest.`);
    for (const entry of manifest.files) {
      if (entry.path.split('/').includes('..') || entry.path.startsWith('/')) throw new Error(`Unsafe manifest path in ${version}: ${entry.path}`);
      const file = resolve(folder, ...entry.path.split('/'));
      const st = statSync(file);
      if (!st.isFile() || st.size !== entry.size || hashFile(file) !== entry.sha256) throw new Error(`Release file failed verification: ${version}/${entry.path}`);
      const object = objectPath(entry.sha256, entry.mode);
      if (!existsSync(object)) throw new Error(`Missing content blob: ${version}/${entry.path}`);
      const objectStat = statSync(object);
      if (objectStat.dev !== st.dev || objectStat.ino !== st.ino || st.nlink < 2) throw new Error(`Release file is not linked to its content blob: ${version}/${entry.path}`);
      checked++;
    }
  }
  console.log(`Verified ${checked} files across ${found.length} releases; all content-addressed links match.`);
}
function restore(version, destination) {
  if (!versionPattern.test(version ?? '')) throw new Error('Usage: backup.mjs restore vMAJOR.MINOR.PATCH [destination]');
  const folder = join(releases, version), manifestPath = join(folder, manifestName);
  if (!existsSync(manifestPath)) throw new Error(`No compacted backup exists for ${version}.`);
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const target = resolve(root, destination ?? join('backups', 'restored', version));
  if (existsSync(target)) throw new Error(`Restore destination already exists: ${target}`);
  mkdirSync(target, { recursive: true });
  try {
    for (const entry of manifest.files) {
      if (entry.path.split('/').includes('..') || entry.path.startsWith('/')) throw new Error(`Unsafe manifest path: ${entry.path}`);
      const out = resolve(target, ...entry.path.split('/'));
      if (!out.startsWith(target + sep)) throw new Error(`Restore path escapes its destination: ${entry.path}`);
      mkdirSync(dirname(out), { recursive: true });
      const object = objectPath(entry.sha256, entry.mode);
      if (!existsSync(object) || hashFile(object) !== entry.sha256) throw new Error(`Backup blob is missing or corrupt: ${entry.sha256}`);
      linkSync(object, out);
    }
    copyFileSync(manifestPath, join(target, manifestName));
  } catch (error) { rmSync(target, { recursive: true, force: true }); throw error; }
  console.log(`Restored ${version} to ${target} using shared content blobs.`);
}
function restoreSource(version, destination) {
  if (!versionPattern.test(version ?? '')) throw new Error('Usage: backup.mjs source vMAJOR.MINOR.PATCH [destination]');
  const target = resolve(root, destination ?? join('backups', `source-${version}`));
  if (existsSync(target)) throw new Error(`Source destination already exists: ${target}`);
  git('worktree', 'add', '--detach', target, version);
  console.log(`Checked out ${version} at ${target}. Run npm ci there before building.`);
}
function saveBundle() {
  mkdirSync(backups, { recursive: true });
  const bundle = join(backups, 'source-history.bundle'), temp = `${bundle}.new-${process.pid}`;
  try {
    execFileSync('git', ['bundle', 'create', temp, '--all'], { cwd: root, stdio: 'inherit' });
    execFileSync('git', ['bundle', 'verify', temp], { cwd: root, stdio: 'inherit' });
    if (existsSync(bundle)) rmSync(bundle);
    renameSync(temp, bundle);
    console.log(`Updated the single rolling Git history backup: ${bundle}`);
  } catch (error) { if (existsSync(temp)) rmSync(temp); throw error; }
}
function cloneBundle(destination) {
  const bundle = join(backups, 'source-history.bundle');
  if (!existsSync(bundle)) throw new Error(`Git history bundle not found: ${bundle}. Run backup:bundle first.`);
  const target = resolve(root, destination ?? join('backups', 'recovered-source'));
  if (existsSync(target)) throw new Error(`Clone destination already exists: ${target}`);
  execFileSync('git', ['clone', bundle, target], { cwd: root, stdio: 'inherit' });
  console.log(`Recovered committed source history under ${target}. Check out a saved version tag and run npm ci to build it.`);
}

try {
  if (command === 'compact') compact();
  else if (command === 'verify') verify();
  else if (command === 'restore') restore(process.argv[3], process.argv[4]);
  else if (command === 'source') restoreSource(process.argv[3], process.argv[4]);
  else if (command === 'bundle') saveBundle();
  else if (command === 'clone') cloneBundle(process.argv[3]);
  else {
    console.log('Usage: node scripts/backup.mjs <compact|verify|restore|source|bundle|clone> [version] [destination]');
    if (command !== 'help') process.exitCode = 2;
  }
} catch (error) { console.error(`Backup operation failed: ${error.message}`); process.exitCode = 1; }
