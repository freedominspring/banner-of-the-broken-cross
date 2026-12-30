// Read-only production save hashing around an installer update. Never launch
// the production game, modify storage, or write raw save contents into reports.
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync, createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';
const root = resolve(import.meta.dirname, '..'), version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
if (process.platform !== 'win32' || !process.env.LOCALAPPDATA) throw Error('Windows LOCALAPPDATA is required');
const appData = join(process.env.LOCALAPPDATA, 'com.barbelo.horde');
const folders = [join(appData, 'NativeDesktop', 'Local Storage'), join(appData, 'NativeDesktop', 'migration'), join(appData, 'EBWebView', 'Default', 'Local Storage')];
// A later install attempt can start after legitimate play changed the old
// baseline. Keep old evidence; use an explicitly named, non-overwriting run.
const label = process.argv.find(arg => arg.startsWith('--baseline='))?.slice('--baseline='.length) ?? '';
if (label && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(label)) throw Error('Invalid baseline label');
const reportStem = `v${version}-save-preservation${label ? '-' + label : ''}`;
const out = join(root, 'screenshots', 'native'), beforeFile = join(out, `${reportStem}-before.json`);
const files = folder => existsSync(folder) ? readdirSync(folder, { withFileTypes: true }).flatMap(entry => {
  const file = join(folder, entry.name); if (entry.isSymbolicLink()) throw Error('Unexpected linked save file: ' + file);
  return entry.isDirectory() ? files(file) : entry.isFile() ? [file] : [];
}) : [];
async function snapshot() {
  const rows = [];
  for (const file of folders.flatMap(files).sort()) {
    const hash = createHash('sha256'); for await (const bytes of createReadStream(file)) hash.update(bytes);
    rows.push({ path: file, length: statSync(file).size, hash: hash.digest('hex') });
  }
  return rows;
}
mkdirSync(out, { recursive: true });
if (!process.argv.includes('--verify')) {
  if (existsSync(beforeFile)) throw Error('Baseline already exists; verify it instead of overwriting evidence.');
  const before = await snapshot(); assert.ok(before.length > 0, 'No production save files found');
  writeFileSync(beforeFile, JSON.stringify({ version, capturedAt: new Date().toISOString(), before }, null, 2) + '\n');
  console.log(`Recorded ${before.length} production save hashes; no save data changed.`);
} else {
  const before = JSON.parse(readFileSync(beforeFile, 'utf8')).before, after = await snapshot();
  const changed = before.filter(old => { const current = after.find(row => row.path === old.path); return !current || current.hash !== old.hash || current.length !== old.length; });
  const added = after.filter(row => !before.some(old => old.path === row.path));
  writeFileSync(join(out, `${reportStem}.json`), JSON.stringify({ version, before, after, changed, added, unchanged: !changed.length && !added.length }, null, 2) + '\n');
  assert.deepEqual(changed, [], 'Production save files changed since this baseline'); assert.deepEqual(added, [], 'Unexpected production storage additions');
  console.log(`Verified all ${before.length} production save files are byte-for-byte unchanged.`);
}
