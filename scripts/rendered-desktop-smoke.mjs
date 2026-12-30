// Usage: node scripts/rendered-desktop-smoke.mjs [actual-installer.nsi] [expected-version]
// Defaults: src-tauri/target/release/nsis/x64/installer.nsi and package.json.version.
// --validate-only inspects the original render without compiling or installing.
// Only the tiny, isolated /S fixture is executed; no game or production setup runs.
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { validateRenderedDesktopTemplate } from './windows-template-validation.mjs';
import { buildOwnershipHelper } from './install-ownership-build.mjs';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const prefix = 'rendered desktop smoke: ';
const fixtureVersion = '2.0.0';
const sandboxPrefix = 'banner-rendered-desktop-test-';
const maxOutput = 2 * 1024 * 1024;
let checks = 0, sandbox, registry, actualRenderedSha256, expectedVersion, renderedFile;
let preserveSandbox = false;
const labels = [];
const check = (label, condition) => {
  if (!condition) throw Error(label);
  checks++;
  labels.push(label);
};
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const read = path => readFileSync(path, 'utf8');
const json = path => JSON.parse(read(path));

function assertInsideSandbox(path) {
  if (!sandbox) throw Error('Fixture sandbox is not initialized');
  const target = resolve(path), subpath = relative(sandbox, target);
  if (!subpath || subpath === '..' || subpath.startsWith('..' + sep) || isAbsolute(subpath)) {
    throw Error('Fixture path escapes its exact sandbox: ' + path);
  }
  for (let current = target; current !== sandbox; current = dirname(current)) {
    if (existsSync(current) && lstatSync(current).isSymbolicLink()) throw Error('Fixture path contains a link: ' + current);
  }
  return target;
}
function put(path, bytes) {
  assertInsideSandbox(path);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, bytes);
}
function assertRegistryKey(key) {
  if (!registry || (key !== registry && !key.startsWith(registry + '\\'))) throw Error('Unsafe fixture registry key');
}
function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: sandbox, windowsHide: true, encoding: 'utf8', timeout: 60000, maxBuffer: maxOutput, ...options,
  });
  if (result.error) {
    // A timed-out NSIS process might still have a helper child. Retain only this
    // sandbox/namespace for diagnosis instead of racing cleanup against it.
    preserveSandbox = true;
    throw result.error;
  }
  if (result.signal || result.status === null) {
    preserveSandbox = true;
    throw Error('Fixture subprocess did not exit normally');
  }
  return result;
}
function query(key, name) {
  assertRegistryKey(key);
  const result = run('reg.exe', ['query', key, '/v', name, '/reg:64']);
  if (result.status === 1) return null;
  if (result.status !== 0) throw Error('Fixture registry query failed: ' + result.stderr);
  const line = result.stdout.split(/\r?\n/).find(line => line.trimStart().startsWith(name + ' '));
  const match = line?.match(/\s+REG_\w+\s+(.*)$/);
  if (!match) throw Error('Unexpected fixture registry result: ' + name);
  return match[1].trim();
}
function replaceDefinition(text, name, value) {
  let count = 0;
  const result = text.replace(new RegExp('^!define ' + name + ' "[^"\\r\\n]*"[ \\t]*\\r?$', 'gm'), () => {
    count++;
    return `!define ${name} "${value}"`;
  });
  if (count !== 1) throw Error('Expected exactly one rendered definition: ' + name);
  return result;
}
function replaceMacro(text, name, body) {
  let count = 0;
  const result = text.replace(new RegExp('^!macro ' + name + '[ \\t]*\\r?\\n([\\s\\S]*?)^!macroend[ \\t]*\\r?$', 'gm'), () => {
    count++;
    return `!macro ${name}\n${body}\n!macroend`;
  });
  if (count !== 1) throw Error('Expected exactly one actual rendered macro: ' + name);
  return result;
}
function manifest(root, paths, file) {
  put(file, JSON.stringify({ format: 1, files: paths.map(path => {
    const bytes = readFileSync(assertInsideSandbox(join(root, path)));
    return { path, size: bytes.length, sha256: hash(bytes) };
  }) }));
}
function cleanup() {
  if (!sandbox || preserveSandbox) return;
  if (dirname(resolve(sandbox)) !== resolve(tmpdir()) || !basename(sandbox).startsWith(sandboxPrefix)
    || lstatSync(sandbox).isSymbolicLink() || realpathSync(sandbox) !== sandbox) {
    throw Error('Unsafe rendered fixture cleanup target');
  }
  if (!/^HKCU\\Software\\CodexInstallerTests\\[0-9a-f-]{36}$/.test(registry)) throw Error('Unsafe fixture registry cleanup target');
  // Probe the exact UUID namespace; never delete a parent or production key.
  const probe = run('reg.exe', ['query', registry, '/reg:64']);
  if (probe.status === 0) {
    const deleted = run('reg.exe', ['delete', registry, '/f', '/reg:64']);
    if (deleted.status !== 0) throw Error('Could not remove exact fixture registry namespace');
  } else if (probe.status !== 1) throw Error('Could not inspect exact fixture registry namespace');
  rmSync(sandbox, { recursive: true, force: true });
}

let receipt;
try {
  const args = process.argv.slice(2), validateOnly = args.includes('--validate-only');
  const positional = args.filter(arg => arg !== '--validate-only');
  if (positional.length > 2 || positional.some(arg => arg.startsWith('--'))) {
    throw Error('Usage: node scripts/rendered-desktop-smoke.mjs [actual-installer.nsi] [expected-version] [--validate-only]');
  }
  renderedFile = resolve(positional[0] ?? join(repo, 'src-tauri/target/release/nsis/x64/installer.nsi'));
  expectedVersion = positional[1] ?? json(join(repo, 'package.json')).version;
  if (statSync(renderedFile).size > 16 * 1024 * 1024) throw Error('Actual rendered installer exceeds the bounded 16 MiB limit');
  const actualBytes = readFileSync(renderedFile), actual = actualBytes.toString('utf8');
  actualRenderedSha256 = hash(actualBytes);
  // MUST happen before replacing defaults or applying namespace overrides. This
  // rejects the real v0.26.1 {{...}} escape regression that fake renders missed.
  const validation = validateRenderedDesktopTemplate(actual, expectedVersion);
  check('original production render passes validation before overrides', validation.passed === true);
  const productionDefaults = Object.fromEntries(['INSTALL_ROOT', 'COMPONENT_KEY', 'DESKTOP_KEY'].map(name => {
    const definitions = actual.split(/\r?\n/).filter(line => line.startsWith(`!define /ifndef ${name} `));
    if (definitions.length !== 1) throw Error('Missing/duplicate original production default: ' + name);
    return [name, definitions[0]];
  }));
  const extraction = actual.match(/^!macro BannerExtractDesktop[ \t]*\r?\n([\s\S]*?)^!macroend[ \t]*\r?$/m)?.[1];
  if (!extraction) throw Error('Actual rendered payload macro is absent');
  const directoryLines = extraction.split(/\r?\n/).filter(line => /^\s*CreateDirectory\b/.test(line));
  if (!directoryLines.length || directoryLines.length > 10000) throw Error('Unexpected actual resource directory count');
  const directories = directoryLines.map(line => {
    const match = line.match(/^\s*CreateDirectory "\$INSTDIR\\([^"\r\n]*)"[ \t]*$/);
    if (!match) throw Error('Unsafe actual rendered CreateDirectory command: ' + line);
    const path = match[1].replaceAll('\\', '/');
    if (path && path.split('/').some(part => !part || part === '.' || part === '..' || /[<>:"|?*$!\x00-\x1f]/.test(part))) {
      throw Error('Unsafe actual rendered resource directory: ' + path);
    }
    return path;
  }).filter(Boolean);
  check('actual resource directories are relative and bounded', directories.length === validation.resourceDirectoryCount);
  if (validateOnly) {
    receipt = { passed: true, checks, actualRenderedSha256, renderedFile, expectedVersion,
      execution: 'not-run-validation-only', productionDefaults, resourceDirectoryCount: directories.length };
  } else {
    if (process.platform !== 'win32') throw Error('Actual rendered NSIS fixture execution requires Windows');
    const nestedDirectory = directories.find(path => path.includes('/'));
    if (!nestedDirectory) throw Error('Actual rendered payload must contain a nested resource directory');
    sandbox = mkdtempSync(join(tmpdir(), sandboxPrefix));
    registry = `HKCU\\Software\\CodexInstallerTests\\${randomUUID()}`;
    const namespace = registry.slice(5), desktopKey = `${registry}\\desktop`, componentKey = `${namespace}\\components`;
    const primary = join(sandbox, 'primary with spaces'), second = join(sandbox, 'separate with spaces');
    const ignored = join(sandbox, 'must not receive upgrade'), output = join(sandbox, 'fixture-setup.exe');
    const payload = join(sandbox, 'payload'), source = join(sandbox, 'source-payload');
    const launcher = join(payload, 'barbelo-horde.exe'), resource = join(payload, 'resource.txt');
    const resourceRelative = nestedDirectory + '/__rendered-smoke-resource.txt';
    const desktopManifest = join(sandbox, 'desktop.json'), sourceManifest = join(sandbox, 'source.json');
    const sourceFiles = ['src/main.ts', 'AGENTS.md', 'SOURCE-CONTENTS.md'];
    put(launcher, 'Tiny rendered-template fixture, never executed.');
    put(resource, 'Tiny nested runtime resource.');
    put(join(source, sourceFiles[0]), 'export const fixture = true;');
    put(join(source, sourceFiles[1]), 'Isolated optional source fixture.');
    put(join(source, sourceFiles[2]), 'No production payload is packaged by this fixture.');
    put(desktopManifest, JSON.stringify({ format: 1, files: [
      { path: 'barbelo-horde.exe', size: statSync(launcher).size, sha256: hash(readFileSync(launcher)) },
      { path: resourceRelative, size: statSync(resource).size, sha256: hash(readFileSync(resource)) },
    ] }));
    manifest(source, sourceFiles, sourceManifest);
    let fixture = replaceMacro(actual, 'BannerExtractDesktop', [
      '  File /oname=${MAIN_BINARY} "' + launcher + '"', ...directoryLines,
      '  File /a "/oname=' + resourceRelative.replaceAll('/', '\\') + '" "' + resource + '"',
    ].join('\n'));
    fixture = replaceMacro(fixture, 'BannerDesktopPrerequisites', '  ; Fixture only: no WebView/network/prerequisite execution.');
    fixture = replaceDefinition(fixture, 'APP_VERSION', fixtureVersion);
    fixture = replaceDefinition(fixture, 'OUTFILE', output);
    check('original production namespace definitions remain in fixture source', Object.values(productionDefaults).every(line => fixture.split(/\r?\n/).includes(line)));
    check('every actual rendered CreateDirectory command is preserved verbatim',
      JSON.stringify(fixture.split(/\r?\n/).filter(line => /^\s*CreateDirectory\b/.test(line))) === JSON.stringify(directoryLines));
    const fixtureFile = join(sandbox, 'actual-rendered-fixture.nsi');
    put(fixtureFile, fixture);
    const defs = {
      INSTALL_ROOT: primary, DESKTOP_DEFAULT_ROOT: primary,
      COMPONENT_KEY: componentKey, DESKTOP_KEY: `${namespace}\\desktop`, COMPONENT_UNINSTALL_KEY: `${namespace}\\combined-uninstall`,
      DESKTOP_SHORTCUT_DIR: join(sandbox, 'shortcuts'), STARTMENU_DIR: join(sandbox, 'start-menu'),
      DESKTOP_STARTMENU_DIR: join(sandbox, 'start-menu'), SAFETY_LOG: join(sandbox, 'safety.log'),
    };
    const compiler = process.env.BANNER_MAKENSIS ?? 'C:\\Program Files (x86)\\NSIS\\makensis.exe';
    const compiled = run(compiler, ['/V2', ...Object.entries(defs).map(([name, value]) => `/D${name}=${value}`), fixtureFile], {
      env: { ...process.env, BANNER_OWNERSHIP_SCRIPT: buildOwnershipHelper(),
        BANNER_OWNERSHIP_INCLUDE: join(repo, 'scripts/install-policy.nsh'), BANNER_DESKTOP_MANIFEST: desktopManifest,
        BANNER_SOURCE_DIR: source, BANNER_SOURCE_MANIFEST: sourceManifest, BANNER_LEGACY_DESKTOP_MANIFEST: '' },
    });
    if (compiled.status !== 0) throw Error('Tiny rendered fixture compilation failed:\n' + compiled.stdout + compiled.stderr);
    check('tiny actual-rendered fixture compiles', existsSync(output) && statSync(output).size < 2 * 1024 * 1024);
    const launch = (mode, folder, extra = []) => {
      assertInsideSandbox(output);
      if (folder) assertInsideSandbox(folder);
      // /D must be last and raw, as required by NSIS (including paths with spaces).
      const result = run(output, ['/S', `/MODE=${mode}`, ...extra, ...(folder ? [`/D=${folder}`] : [])], { windowsVerbatimArguments: true });
      if (result.status !== 0) process.stderr.write(`Fixture ${mode} exit ${result.status}: ${existsSync(join(sandbox, 'safety.log')) ? read(join(sandbox, 'safety.log')).slice(-1800) : result.stderr}\n`);
      return result.status;
    };
    check('fresh actual-rendered install with optional source succeeds', launch('upgrade', null, ['/SOURCE=1']) === 0);
    check('fresh default root and primary identity are isolated', json(join(primary, 'install-instance.json')).instanceId === 'primary'
      && query(desktopKey, 'InstallLocation') === primary && query(desktopKey, 'DisplayVersion') === fixtureVersion);
    check('all actual rendered resource directories were created', directories.every(path => existsSync(join(primary, path)) && statSync(join(primary, path)).isDirectory()));
    check('tiny launcher and nested resource match packaged hashes', hash(readFileSync(join(primary, 'barbelo-horde.exe'))) === hash(readFileSync(launcher))
      && read(join(primary, resourceRelative)) === read(resource));
    check('fresh selected source is packaged and owned', sourceFiles.every(path => read(join(primary, 'Source Code', path)) === read(join(source, path)))
      && json(join(primary, 'Source Code/.banner-ownership.json')).version === fixtureVersion);
    const shortcut = 'Banner of the Broken Cross.lnk';
    check('shortcuts stay inside fixture paths', existsSync(join(sandbox, 'shortcuts', shortcut)) && existsSync(join(sandbox, 'start-menu', shortcut)));
    check('existing-instance upgrade uses registered root despite explicit different /D', launch('upgrade', ignored, ['/SOURCE=1']) === 0
      && !existsSync(ignored) && query(desktopKey, 'InstallLocation') === primary);
    check('upgrade ownership receipts retain fixture version and instance', json(join(primary, '.banner-ownership.json')).version === fixtureVersion
      && json(join(primary, '.banner-ownership.json')).instanceId === 'primary');
    const instance = 'rendered-copy', secondKey = `${desktopKey} (${instance})`;
    check('explicit separate copy succeeds', launch('separate', second, [`/INSTANCE=${instance}`]) === 0);
    check('separate identity and registry are isolated from primary', json(join(second, 'install-instance.json')).instanceId === instance
      && query(secondKey, 'InstallLocation') === second && query(desktopKey, 'InstallLocation') === primary);
    check('optional source is absent when separate copy did not select it', !existsSync(join(second, 'Source Code')));
    check('separate uninstall succeeds and preserves primary', launch('uninstall', second, [`/INSTANCE=${instance}`]) === 0
      && !existsSync(join(second, 'barbelo-horde.exe')) && query(secondKey, 'DisplayVersion') === null
      && existsSync(join(primary, 'barbelo-horde.exe')) && query(desktopKey, 'DisplayVersion') === fixtureVersion);
    put(join(primary, resourceRelative), 'Locally modified runtime resource retained.');
    put(join(primary, 'Source Code/src/main.ts'), 'Locally modified source retained.');
    put(join(primary, 'unrelated-fixture.txt'), 'Unrelated fixture file retained.');
    const mainBeforeRefusal = hash(readFileSync(join(primary, 'barbelo-horde.exe')));
    check('upgrade safely refuses modified owned resource before launcher writes', launch('upgrade', ignored, ['/SOURCE=1']) === 5
      && hash(readFileSync(join(primary, 'barbelo-horde.exe'))) === mainBeforeRefusal && !existsSync(ignored));
    check('primary safe uninstall succeeds', launch('uninstall', primary) === 0);
    check('uninstall removes only unchanged owned launcher and shortcuts', !existsSync(join(primary, 'barbelo-horde.exe'))
      && !existsSync(join(sandbox, 'shortcuts', shortcut)) && !existsSync(join(sandbox, 'start-menu', shortcut))
      && query(desktopKey, 'DisplayVersion') === null);
    check('uninstall retains modified resource, source and unrelated files',
      read(join(primary, resourceRelative)) === 'Locally modified runtime resource retained.'
      && read(join(primary, 'Source Code/src/main.ts')) === 'Locally modified source retained.'
      && existsSync(join(primary, 'Source Code/AGENTS.md')) && read(join(primary, 'unrelated-fixture.txt')) === 'Unrelated fixture file retained.');
    receipt = { passed: true, checks, actualRenderedSha256, renderedFile, expectedVersion, fixtureVersion,
      execution: 'isolated-silent-tiny-fixture', resourceDirectoryCount: directories.length, resourceRelative,
      productionDefaults, checkLabels: labels };
  }
} catch (error) {
  process.exitCode = 1;
  receipt = { passed: false, checks, actualRenderedSha256, renderedFile, expectedVersion, error: error.message };
} finally {
  try { cleanup(); }
  catch (error) {
    process.exitCode = 1;
    receipt = { ...receipt, passed: false, cleanupError: error.message, retainedSandbox: sandbox, retainedRegistry: registry };
  }
  if (preserveSandbox) receipt = { ...receipt, retainedSandbox: sandbox, retainedRegistry: registry };
}
console.log(prefix + JSON.stringify(receipt));
