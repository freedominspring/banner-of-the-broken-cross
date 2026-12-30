// One release number for browser, desktop, lockfiles, changelog and Git commits.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

process.chdir(resolve(dirname(fileURLToPath(import.meta.url)), '..'));
const command = process.argv[2] ?? 'check';
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const read = (file, staged = false) => staged ? git('show', `:${file}`) : readFileSync(file, 'utf8');
const parts = version => {
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) throw new Error(`Invalid release number: ${version}. Use MAJOR.MINOR.PATCH.`);
  const numbers = version.split('.').map(Number);
  if (!numbers.every(Number.isSafeInteger)) throw new Error('Version components must be safe integers.');
  return numbers;
};
const next = (version, kind) => {
  const [major, minor, patch] = parts(version);
  if (kind === 'major') return `${major + 1}.0.0`;
  if (kind === 'minor') return `${major}.${minor + 1}.0`;
  if (kind === 'patch') return `${major}.${minor}.${patch + 1}`;
  throw new Error('Choose patch, minor or major.');
};
const current = (staged = false) => JSON.parse(read('package.json', staged)).version;
const cargoVersion = text => text.match(/\[package\][\s\S]*?^version = "([^"]+)"/m)?.[1];
const cargoLockVersion = text => text.match(/\[\[package\]\]\s+name = "barbelo-horde"\s+version = "([^"]+)"/)?.[1];
function check(staged = false) {
  const version = current(staged); parts(version);
  const lock = JSON.parse(read('package-lock.json', staged));
  const versions = {
    VERSION: read('VERSION', staged).trim(),
    'package-lock.json': lock.version,
    'package-lock.json root package': lock.packages[''].version,
    'src-tauri/tauri.conf.json': JSON.parse(read('src-tauri/tauri.conf.json', staged)).version,
    'src-tauri/Cargo.toml': cargoVersion(read('src-tauri/Cargo.toml', staged)),
    'src-tauri/Cargo.lock': cargoLockVersion(read('src-tauri/Cargo.lock', staged)),
  };
  for (const [file, value] of Object.entries(versions)) if (value !== version) throw new Error(`${file} has ${value}; expected ${version}. Run npm run version:bump.`);
  const latest = read('CHANGELOG.md', staged).match(/^## \[([^\]]+)\] - \d{4}-\d{2}-\d{2}$/m)?.[1];
  if (latest !== version) throw new Error(`CHANGELOG.md must start with the ${version} release and its date.`);
  return version;
}
function checkCommit() {
  if (!git('diff', '--cached', '--name-only')) throw new Error('No staged changes.');
  const version = check(true), previous = JSON.parse(git('show', 'HEAD:package.json')).version;
  if (!['patch', 'minor', 'major'].some(kind => next(previous, kind) === version)) throw new Error(`Every commit needs a new release number. Previous: ${previous}; staged: ${version}. Run npm run version:bump -- patch "Change description" (or minor / major).`);
  if (git('tag', '--list', `v${version}`)) throw new Error(`v${version} already exists. Release tags cannot be reused.`);
  return version;
}
try {
  if (command === 'install-hooks') {
    let repository = false;
    try { repository = git('rev-parse', '--show-toplevel').replaceAll('\\', '/').toLowerCase() === process.cwd().replaceAll('\\', '/').toLowerCase(); } catch { /* optional exported developer source has no .git */ }
    if (!repository) {
      const exported = existsSync('SOURCE-RELEASE.json') ? JSON.parse(readFileSync('SOURCE-RELEASE.json', 'utf8')) : null;
      if (exported?.product !== 'Banner of the Broken Cross' || exported.version !== current()) throw new Error('No matching Git repository; initialize a repository before installing release hooks.');
      console.log('Developer source export: no Git repository included. Build dependencies installed; initialize Git to enable release history/hooks.');
    } else {
      git('config', '--local', 'core.hooksPath', '.githooks');
      console.log('Installed local Git hooks: version check, versioned commit message, automatic release tag.');
    }
  } else if (command === 'bump') {
    const previous = check(), committed = JSON.parse(git('show', 'HEAD:package.json')).version;
    if (previous !== committed) throw new Error(`Release ${previous} is already in progress; commit it before another version bump.`);
    const version = next(previous, process.argv[3]);
    const summary = process.argv.slice(4).join(' ').trim();
    if (!summary || /[\r\n]/.test(summary)) throw new Error('Provide a one-line changelog description after patch / minor / major.');
    if (git('tag', '--list', `v${version}`)) throw new Error(`Release v${version} already exists.`);
    for (const file of ['package.json', 'package-lock.json', 'src-tauri/tauri.conf.json']) {
      const data = JSON.parse(read(file)); data.version = version;
      if (file === 'package-lock.json') data.packages[''].version = version;
      writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
    }
    writeFileSync('src-tauri/Cargo.toml', read('src-tauri/Cargo.toml').replace(/(\[package\][\s\S]*?^version = ")[^"]+/m, `$1${version}`));
    writeFileSync('src-tauri/Cargo.lock', read('src-tauri/Cargo.lock').replace(/(\[\[package\]\]\s+name = "barbelo-horde"\s+version = ")[^"]+/, `$1${version}`));
    writeFileSync('VERSION', version + '\n');
    const changelog = read('CHANGELOG.md');
    const entry = `## [${version}] - ${new Date().toISOString().slice(0, 10)}\n\n- ${summary}\n\n`;
    writeFileSync('CHANGELOG.md', changelog.replace(/(?=^## \[)/m, entry));
    console.log(`Version ${previous} → ${check()}. Commit with: v${version}: ${summary}`);
  } else if (command === 'check-staged') console.log(`Staged release v${checkCommit()} is consistent and advances exactly one version.`);
  else if (command === 'commit-message') {
    const version = current(true), subject = readFileSync(process.argv[3], 'utf8').split(/\r?\n/)[0];
    if (!subject.startsWith(`v${version}: `) || subject.length <= version.length + 4) throw new Error(`Commit subject must be "v${version}: description".`);
  } else if (command === 'tag') {
    const version = check(), existing = git('tag', '--list', `v${version}`);
    if (existing) {
      if (git('rev-parse', `v${version}^{commit}`) !== git('rev-parse', 'HEAD')) throw new Error(`v${version} points to another commit.`);
    } else git('tag', '-a', `v${version}`, '-m', `v${version}: ${git('log', '-1', '--format=%s')}`);
    console.log(`Release v${version} recorded in Git.`);
  } else if (command === 'check') console.log(`Release v${check()}: all version metadata matches.`);
  else throw new Error(`Unknown version command: ${command}`);
} catch (error) { console.error(`Version check failed: ${error.message}`); process.exitCode = 1; }
