// Actual NSIS setup/uninstall processes; all payloads, keys and shortcuts are
// unique tiny fixtures. No production game/app/profile/UI is ever launched.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, renameSync, statSync, writeFileSync, symlinkSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { buildOwnershipHelper } from './install-ownership-build.mjs';
if (process.platform !== 'win32') { console.log('NSIS execution tests require Windows.'); process.exit(0); }
const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sandbox = mkdtempSync(join(tmpdir(), 'banner-installer-test-'));
const registry = `HKCU\\Software\\CodexInstallerTests\\${randomUUID()}`;
const key = registry.slice(5), componentKey = `${key}\\components`, desktopKey = `${key}\\desktop`;
const ps = join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe');
const compiler = process.env.BANNER_MAKENSIS ?? 'C:\\Program Files (x86)\\NSIS\\makensis.exe';
const helper = buildOwnershipHelper(), helper32 = buildOwnershipHelper('x86');
const legacyOnly = process.argv.includes('--legacy-only');
let checks = 0;
const check = (label, result) => { if (!result) throw new Error(label); checks++; console.log(`PASS ${label}`); };
const put = (file, data) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, data); };
const text = file => existsSync(file) ? readFileSync(file, 'utf8') : '';
const json = file => JSON.parse(text(file));
const hash = file => createHash('sha256').update(readFileSync(file)).digest('hex');
const manifest = (root, paths, file) => {
  const data = { format: 1, files: paths.map(path => ({ path, size: statSync(join(root, path)).size, sha256: hash(join(root, path)) })) };
  put(file, JSON.stringify(data)); return file;
};
const compile = (file, defs, env = process.env) => {
  const result = spawnSync(compiler, ['/V2', ...Object.entries(defs).map(([k,v]) => `/D${k}=${v}`), file], { cwd: repo, env, encoding: 'utf8' });
  if (result.status !== 0) throw new Error(result.stdout + result.stderr);
};
const launch = (exe, mode, folder, args = []) => {
  // NSIS /D is exceptional: final, raw, unquoted, even when it contains spaces.
  const result = spawnSync(exe, ['/S', `/MODE=${mode}`, ...args, ...(folder ? [`/D=${folder}`] : [])], { timeout: 60000, windowsHide: true, windowsVerbatimArguments:true, encoding: 'utf8' });
  if (result.error) throw result.error;
  if (result.status !== 0) console.log(`fixture exit ${result.status}: ${text(join(sandbox,'safety.log')).slice(-1600)}`);
  return result.status;
};
const reg = (key, name, value) => execFileSync('reg.exe', ['add', `HKCU\\${key}`, '/v', name, '/t', 'REG_SZ', '/d', value, '/f', '/reg:64'], { stdio: 'ignore' });
const query = (key, name) => spawnSync('reg.exe', ['query', `HKCU\\${key}`, '/v', name, '/reg:64'], { encoding: 'utf8' }).stdout;
const clear = () => { if (!registry.startsWith('HKCU\\Software\\CodexInstallerTests\\')) throw new Error('Unsafe test registry'); spawnSync('reg.exe', ['delete', registry, '/f', '/reg:64'], { stdio: 'ignore' }); };
const own = (mode, root, file, component = 'browser', args = [], options = {}) => spawnSync(options.helper ?? helper, ['-Mode', mode, '-Root', root, '-Manifest', file, '-Component', component, '-Version', '2.0.0', ...args], { windowsHide: true, encoding: 'utf8', timeout: 30000, cwd: options.cwd });
const generatedUninstall = async (exe, root, registryKey) => {
  const result = spawnSync(exe,['/S'],{windowsHide:true,timeout:60000});
  if (result.error) throw result.error;
  if (result.status !== 0) { console.log(`uninstaller exit ${result.status}: ${text(join(sandbox,'safety.log')).slice(-2000)}`); return false; }
  // NSIS may hand off to its temporary uninstaller copy. Wait for the exact
  // fixture registry removal, not a production process or broad system state.
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    if (!query(registryKey,'DisplayVersion').trim()) return true;
    await new Promise(done => setTimeout(done,100));
  }
  return false;
};
try {
  const web = join(sandbox, 'payload'), source = join(sandbox, 'source-payload'), payload = join(sandbox, 'desktop-payload/barbelo-horde.exe');
  put(payload, 'tiny reviewed launcher v1');
  put(join(web, 'index.html'), '<title>fixture v1</title>');
  put(join(web, 'start-browser.cmd'), '@echo fixture only');
  put(join(web, 'assets/game.txt'), 'fixture asset');
  put(join(source, 'src/main.ts'), 'export const fixture = true;');
  put(join(source, 'AGENTS.md'), 'Fixture packaged source instructions.');
  put(join(source, 'SOURCE-CONTENTS.md'), 'Fixture current playable source; archive media excluded.');
  const desktopManifest = manifest(dirname(payload), ['barbelo-horde.exe'], join(sandbox, 'desktop.json'));
  const webManifest = manifest(web, ['index.html','start-browser.cmd','assets/game.txt'], join(sandbox, 'browser.json'));
  const sourceManifest = manifest(source, ['src/main.ts','SOURCE-CONTENTS.md','AGENTS.md'], join(sandbox, 'source.json'));
  // Read-only regression for the actual Windows known-folder Desktop. OneDrive
  // placeholders carry non-surrogate CLOUD tags. Never create a user shortcut.
  const desktopFolder = execFileSync(ps, ['-NoProfile', '-NonInteractive', '-Command', "[Environment]::GetFolderPath('Desktop')"], { encoding: 'utf8', windowsHide: true }).trim();
  const probe = join(desktopFolder, `Banner-installer-readonly-probe-${randomUUID()}.lnk`);
  if (existsSync(probe)) throw Error('Unexpected existing read-only shortcut probe');
  check('Windows Desktop allows read-only shortcut audit, including OneDrive placeholders',
    own('shortcut', web, webManifest, 'browser', ['-Action','audit','-Shortcut',probe,'-Target',payload]).status === 0 && !existsSync(probe));
  // Exercise both compiled helper architectures from the real NSIS plugin
  // context. No PowerShell script host or execution-policy override is used.
  const pluginCwd = join(sandbox, 'nsis-plugin-directory');
  mkdirSync(pluginCwd);
  copyFileSync(join(dirname(compiler), 'Plugins/x86-unicode/System.dll'), join(pluginCwd, 'System.dll'));
  for (const [bitness, executable] of [['x64', helper], ['x86', helper32]]) {
    const result = own('shortcut', web, webManifest, 'browser', ['-Action','audit','-Shortcut',probe,'-Target',payload],
      {cwd: pluginCwd, helper: executable});
    check(`Desktop audit from native NSIS System.dll directory (${bitness})`, result.status === 0 && !existsSync(probe));
  }
  const desktopRoot = join(sandbox, 'primary-desktop'), root = join(sandbox, 'primary-components');
  const base = { APP_VERSION:'1.0.0', PRODUCT_NAME:'Banner Fixture', OWNERSHIP_SCRIPT:helper,
    OWNERSHIP_INCLUDE:join(repo,'scripts/install-policy.nsh'), DESKTOP_MANIFEST:desktopManifest,
    COMPONENT_KEY:componentKey, DESKTOP_KEY:desktopKey, COMPONENT_UNINSTALL_KEY:`${key}\\uninstall-components`,
    DESKTOP_SHORTCUT_DIR:join(sandbox,'shortcuts'), STARTMENU_DIR:join(sandbox,'start-menu'),
    SOURCE_DIR:source, SOURCE_MANIFEST:sourceManifest, MAIN_BINARY:'barbelo-horde.exe', SAFETY_LOG:join(sandbox,'safety.log') };
  const child = join(sandbox,'desktop.exe'), failChild = join(sandbox,'fail-desktop.exe');
  compile(join(repo,'tests/fixtures/desktop-installer.nsi'), {...base, INSTALL_ROOT:desktopRoot, DESKTOP_PAYLOAD:payload, OUTFILE:child});
  compile(join(repo,'tests/fixtures/desktop-installer.nsi'), {...base, APP_VERSION:'2.0.0', INSTALL_ROOT:desktopRoot, DESKTOP_PAYLOAD:payload, OUTFILE:failChild, FAIL_EXIT:7});
  const combinedDefs = { ...base, INSTALL_ROOT:root, DESKTOP_DEFAULT_ROOT:desktopRoot, WEB_DIR:web, WEB_MANIFEST:webManifest, DESKTOP_INSTALLER:child };
  const setup = join(sandbox,'setup.exe');
  compile(join(repo,'scripts/windows-installer.nsi'), {...combinedDefs, OUTFILE:setup});
  if (!legacyOnly) {
  check('fresh combined install succeeds', launch(setup,'upgrade',root) === 0);
  check('fresh source is opt-in', !existsSync(join(root,'Source Code')));
  check('primary desktop path preserved', text(join(desktopRoot,'barbelo-horde.exe')) === 'tiny reviewed launcher v1');
  check('primary native identity preserved', json(join(desktopRoot,'install-instance.json')).instanceId === 'primary');
  check('primary browser origin is 4173', json(join(root,'Browser Version/browser-instance.json')).port === 4173);
  check('ownership records persisted', existsSync(join(desktopRoot,'.banner-ownership.json')) && existsSync(join(root,'Browser Version/.banner-ownership.json')));
  put(join(root,'Browser Version/my-save.json'),'keep browser save');
  put(join(desktopRoot,'user-save.json'),'keep desktop save');
  put(join(root,'unrelated/development.txt'),'keep unrelated');
  const primaryHash = hash(join(desktopRoot,'barbelo-horde.exe'));
  check('explicit cancel completes without mutation', launch(setup,'cancel',root) === 0 && hash(join(desktopRoot,'barbelo-horde.exe')) === primaryHash);
  check('equal-version upgrade/source succeeds', launch(setup,'upgrade',join(sandbox,'ignored-path'),['/SOURCE=1']) === 0);
  check('upgrade cannot redirect installed primary /D', !existsSync(join(sandbox,'ignored-path')));
  check('source checkbox payload is installed', existsSync(join(root,'Source Code/src/main.ts')));
  check('packaged source AGENTS is safely recorded', existsSync(join(root,'Source Code/AGENTS.md')));
  const second = join(sandbox,'second components with spaces');
  check('second copy succeeds with explicit instance and final /D', launch(setup,'separate',second,['/INSTANCE=qa-copy','/SOURCE=1']) === 0);
  check('secondary marker matches runtime interface', json(join(second,'Desktop Version/install-instance.json')).instanceId === 'qa-copy');
  const port = json(join(second,'Browser Version/browser-instance.json')).port;
  check('secondary browser has distinct dynamic port', port >= 49152 && port <= 65535 && port !== 4173);
  check('second does not rewrite primary registry', query(desktopKey,'InstallLocation').includes(desktopRoot));
  check('secondary registry exists', query(`${desktopKey} (qa-copy)`,'DisplayVersion').includes('1.0.0'));
  check('secondary shortcuts are distinct', existsSync(join(sandbox,'shortcuts/Banner Fixture (qa-copy).lnk')) && existsSync(join(sandbox,'shortcuts/Banner Fixture.lnk')));
  check('existing secondary ID cannot be reused', launch(setup,'separate',join(sandbox,'unused'),['/INSTANCE=qa-copy']) !== 0);
  check('separate cannot overwrite occupied primary', launch(setup,'separate',root,['/INSTANCE=wrong-copy']) !== 0 && hash(join(desktopRoot,'barbelo-horde.exe')) === primaryHash);
  check('secondary upgrade preserves its port', launch(setup,'upgrade',second,['/INSTANCE=qa-copy']) === 0 && json(join(second,'Browser Version/browser-instance.json')).port === port);
  const third = join(sandbox,'auto-id');
  check('separate auto-generates ID', launch(setup,'separate',third) === 0 && /^[a-z0-9][a-z0-9-]{0,63}$/.test(json(join(third,'install-instance.json')).instanceId));
  check('auto copy browser port is different from existing copies', json(join(third,'Browser Version/browser-instance.json')).port !== port);
  const before = hash(join(root,'Browser Version/index.html'));
  put(payload,'tiny reviewed launcher v2'); put(join(web,'index.html'),'<title>fixture v2</title>');
  manifest(dirname(payload), ['barbelo-horde.exe'], desktopManifest); manifest(web,['index.html','start-browser.cmd','assets/game.txt'],webManifest);
  const child2 = join(sandbox,'desktop2.exe'), setup2 = join(sandbox,'setup2.exe'), setupFail = join(sandbox,'setup-fail.exe');
  compile(join(repo,'tests/fixtures/desktop-installer.nsi'), {...base, APP_VERSION:'2.0.0', INSTALL_ROOT:desktopRoot, DESKTOP_PAYLOAD:payload, OUTFILE:child2});
  compile(join(repo,'scripts/windows-installer.nsi'), {...combinedDefs, APP_VERSION:'2.0.0', DESKTOP_INSTALLER:child2, OUTFILE:setup2});
  compile(join(repo,'scripts/windows-installer.nsi'), {...combinedDefs, APP_VERSION:'2.0.0', DESKTOP_INSTALLER:failChild, OUTFILE:setupFail});
  check('child failure exit code propagated', launch(setupFail,'upgrade',root) === 7);
  check('child failure leaves browser unchanged', hash(join(root,'Browser Version/index.html')) === before);
  put(join(root,'Browser Version/assets/game.txt'),'local modified asset');
  check('modified file blocks entire upgrade', launch(setup2,'upgrade',root) !== 0 && hash(join(desktopRoot,'barbelo-horde.exe')) === primaryHash);
  check('modified asset is preserved', text(join(root,'Browser Version/assets/game.txt')) === 'local modified asset');
  put(join(root,'Browser Version/assets/game.txt'),'fixture asset');
  check('actual v1 to v2 upgrade succeeds', launch(setup2,'upgrade',root) === 0 && query(desktopKey,'DisplayVersion').includes('2.0.0'));
  check('saves and unrelated folders survive upgrade', text(join(root,'Browser Version/my-save.json')) === 'keep browser save' && text(join(desktopRoot,'user-save.json')) === 'keep desktop save' && text(join(root,'unrelated/development.txt')) === 'keep unrelated');
  check('newer primary rejects downgrade', launch(setup,'upgrade',root) === 3);
  check('newer primary still allows separate older copy', launch(setup,'separate',join(sandbox,'older-second'),['/INSTANCE=older-copy']) === 0);
  put(join(root,'Browser Version/assets/game.txt'),'modified keep on uninstall');
  check('public uninstall implemented', launch(setup2,'uninstall',root) === 0);
  check('hash-safe uninstall removes unchanged owned payload', !existsSync(join(root,'Browser Version/index.html')) && !existsSync(join(desktopRoot,'barbelo-horde.exe')));
  check('uninstall preserves modified/save/unrelated/source files', text(join(root,'Browser Version/assets/game.txt')) === 'modified keep on uninstall' && existsSync(join(root,'Browser Version/my-save.json')) && existsSync(join(desktopRoot,'user-save.json')) && existsSync(join(root,'Source Code/src/main.ts')) && existsSync(join(root,'unrelated/development.txt')));
  check('primary uninstall preserves other instance registry/files', query(`${desktopKey} (qa-copy)`,'DisplayVersion').includes('1.0.0') && existsSync(join(second,'Desktop Version/barbelo-horde.exe')));
  check('secondary explicit uninstall succeeds', launch(setup,'uninstall',second,['/INSTANCE=qa-copy']) === 0);
  check('secondary removes only its own shortcuts', !existsSync(join(sandbox,'shortcuts/Banner Fixture (qa-copy).lnk')) && existsSync(join(third,'Desktop Version/barbelo-horde.exe')));
  const autoId = json(join(third,'install-instance.json')).instanceId;
  check('generated combined uninstaller scopes its instance', await generatedUninstall(join(third,'uninstall.exe'),third,`${desktopKey} (${autoId})`) && !existsSync(join(third,'Browser Version/index.html')));

  // Direct helper adversarial checks use unique temporary folders only.
  const legacy = join(sandbox,'legacy'), badManifest = join(sandbox,'bad.json');
  put(join(legacy,'index.html'),'<title>fixture v2</title>'); put(join(legacy,'unknown.txt'),'keep unknown');
  check('legacy allowlisted reviewed entry point removed', own('uninstall',legacy,webManifest).status === 0 && !existsSync(join(legacy,'index.html')) && existsSync(join(legacy,'unknown.txt')));
  put(join(legacy,'index.html'),'unproven older legacy');
  check('legacy upgrade refuses unproven overwrite', own('preflight',legacy,webManifest).status === 5 && text(join(legacy,'index.html')) === 'unproven older legacy');
  for (const path of ['../victim.txt','/victim.txt','C:/victim.txt','asset.txt:stream','assets/../victim.txt','assets\\victim.txt','NUL.txt','asset.txt.','saves/player.json']) {
    put(badManifest,JSON.stringify({format:1,files:[{path,size:0,sha256:'a'.repeat(64)}]}));
    check(`unsafe manifest path rejected: ${path}`, own('uninstall',legacy,badManifest).status === 5);
  }
  check('profile root rejected without deletion', own('uninstall',process.env.USERPROFILE,webManifest).status === 5);
  put(badManifest,JSON.stringify({format:1,files:[{path:'index.html',size:0,sha256:'a'.repeat(64)},{path:'INDEX.HTML',size:0,sha256:'b'.repeat(64)}]}));
  check('case-alias duplicate manifest paths rejected', own('uninstall',legacy,badManifest).status === 5);
  const developer = join(sandbox,'existing-dev/Source Code'); put(join(developer,'AGENTS.md'),'existing development source');
  check('existing developer source cannot be adopted', own('preflight',developer,sourceManifest,'source').status === 5);
  const outside = join(sandbox,'outside'), linked = join(sandbox,'linked'); mkdirSync(outside); symlinkSync(outside,linked,'junction');
  check('reparse root rejected', own('uninstall',linked,webManifest).status === 5);
  const linkedChild = join(legacy,'assets'); symlinkSync(outside,linkedChild,'junction');
  check('reparse descendant rejected before deletion', own('uninstall',legacy,webManifest).status === 5 && existsSync(join(legacy,'index.html')));
  // Remove junction objects only, never follow them during fixture cleanup.
  rmSync(linked); rmSync(linkedChild);
  const snapshot = join(sandbox,'snapshot.json');
  check('snapshot reports modified without adopting it', own('snapshot',legacy,webManifest,'browser',['-ResultFile',snapshot]).status === 0 && json(snapshot).modified.includes('index.html') && !json(snapshot).files.some(file => file.path === 'unknown.txt'));
  } else {
    put(payload,'tiny reviewed launcher v2'); put(join(web,'index.html'),'<title>fixture v2</title>');
    manifest(dirname(payload),['barbelo-horde.exe'],desktopManifest);
    manifest(web,['index.html','start-browser.cmd','assets/game.txt'],webManifest);
  }

  // Version-bound reviewed legacy upgrade of both components and the root
  // uninstaller. Expected hashes come from fixture packages, not installed scans.
  clear();
  const reviewedRoot = join(sandbox,'reviewed-components'), reviewedDesktop = join(sandbox,'reviewed-desktop');
  put(join(reviewedRoot,'Browser Version/index.html'),'reviewed old browser');
  put(join(reviewedRoot,'Browser Version/start-browser.cmd'),'reviewed old cmd');
  put(join(reviewedDesktop,'barbelo-horde.exe'),'reviewed old launcher');
  put(join(reviewedDesktop,'uninstall.exe'),'reviewed old desktop uninstaller');
  put(join(reviewedRoot,'uninstall.exe'),'reviewed old combined uninstaller');
  const reviewedWebFile = join(sandbox,'reviewed-web.json'), reviewedDesktopFile = join(sandbox,'reviewed-desktop.json');
  const reviewedWeb = {format:1,version:'1.0.0',files:[
    {path:'index.html',size:20,sha256:createHash('sha256').update('reviewed old browser').digest('hex')},
    {path:'start-browser.cmd',size:16,sha256:createHash('sha256').update('reviewed old cmd').digest('hex')}]};
  const reviewedNative = {format:1,version:'1.0.0',files:[
    {path:'barbelo-horde.exe',size:21,sha256:createHash('sha256').update('reviewed old launcher').digest('hex')}]};
  // Fixed expected byte counts are verified rather than copied from the target.
  for (const item of [...reviewedWeb.files,...reviewedNative.files]) {
    const fixtureContents = {'index.html':'reviewed old browser','start-browser.cmd':'reviewed old cmd','barbelo-horde.exe':'reviewed old launcher'};
    if (item.path !== 'uninstall.exe') item.size = Buffer.byteLength(fixtureContents[item.path]);
  }
  put(reviewedWebFile,JSON.stringify(reviewedWeb)); put(reviewedDesktopFile,JSON.stringify(reviewedNative));
  reg(componentKey,'InstallDir',reviewedRoot); reg(componentKey,'BrowserVersion','1.0.0'); reg(componentKey,'InstallerVersion','1.0.0');
  reg(desktopKey,'InstallLocation',reviewedDesktop); reg(desktopKey,'DisplayVersion','1.0.0');
  put(join(reviewedRoot,'Browser Version/my-save.json'),'keep reviewed save');
  const reviewedChild = join(sandbox,'reviewed-child.exe'), reviewedSetup = join(sandbox,'reviewed-setup.exe');
  compile(join(repo,'tests/fixtures/desktop-installer.nsi'),{...base,APP_VERSION:'2.0.0',INSTALL_ROOT:reviewedDesktop,DESKTOP_PAYLOAD:payload,LEGACY_DESKTOP_MANIFEST:reviewedDesktopFile,OUTFILE:reviewedChild});
  compile(join(repo,'scripts/windows-installer.nsi'),{...combinedDefs,APP_VERSION:'2.0.0',INSTALL_ROOT:reviewedRoot,DESKTOP_DEFAULT_ROOT:reviewedDesktop,DESKTOP_INSTALLER:reviewedChild,LEGACY_DESKTOP_MANIFEST:reviewedDesktopFile,LEGACY_WEB_MANIFEST:reviewedWebFile,OUTFILE:reviewedSetup});
  put(join(reviewedRoot,'Browser Version/index.html'),'modified legacy browser');
  check('reviewed legacy upgrade refuses modified original', launch(reviewedSetup,'upgrade',reviewedRoot) !== 0 && text(join(reviewedDesktop,'barbelo-horde.exe')) === 'reviewed old launcher');
  put(join(reviewedRoot,'Browser Version/index.html'),'reviewed old browser');
  reg(componentKey,'BrowserVersion','0.9.0');
  check('reviewed legacy cannot bind a different registered version', launch(reviewedSetup,'upgrade',reviewedRoot) !== 0);
  reg(componentKey,'BrowserVersion','1.0.0');
  check('explicit reviewed adoption records originals without owning unknown control', own('adopt-reviewed-legacy',reviewedDesktop,desktopManifest,'desktop',['-LegacyManifest',reviewedDesktopFile,'-LegacyVersion','1.0.0']).status === 0 && !json(join(reviewedDesktop,'.banner-ownership.json')).files.some(file => file.path === 'uninstall.exe'));
  check('reviewed legacy both-component upgrade succeeds', launch(reviewedSetup,'upgrade',reviewedRoot) === 0 && text(join(reviewedDesktop,'barbelo-horde.exe')) === 'tiny reviewed launcher v2');
  check('reviewed legacy generates normal future ownership and preserves save', existsSync(join(reviewedRoot,'.banner-ownership.json')) && existsSync(join(reviewedDesktop,'.banner-ownership.json')) && text(join(reviewedRoot,'Browser Version/my-save.json')) === 'keep reviewed save');
  const expectedRootBackup = join(reviewedRoot,`Preserved Files/legacy-uninstall-v1.0.0-${createHash('sha256').update('reviewed old combined uninstaller').digest('hex')}.exe`);
  const expectedNativeBackup = join(reviewedDesktop,`Preserved Files/legacy-uninstall-v1.0.0-${createHash('sha256').update('reviewed old desktop uninstaller').digest('hex')}.exe`);
  check('unknown legacy controls preserved with verified exact bytes', text(expectedRootBackup) === 'reviewed old combined uninstaller' && text(expectedNativeBackup) === 'reviewed old desktop uninstaller');
  check('reviewed legacy uninstall completes after upgrade', launch(reviewedSetup,'uninstall',reviewedRoot) === 0 && existsSync(join(reviewedRoot,'Browser Version/my-save.json')));
  check('legacy control backups survive uninstall', existsSync(expectedRootBackup) && existsSync(expectedNativeBackup));

  if (!legacyOnly) {
  // Render the actual pinned desktop template with its Tauri 2.12.1 fields.
  // Controlled fixture resource map exercises the same .[1]/no-escape interface.
  clear();
  const standaloneRoot = join(sandbox,'standalone with spaces'), standalone = join(sandbox,'standalone.exe');
  const resource = join(sandbox,'runtime-fixture.txt'); put(resource,'tiny runtime resource');
  const actualManifest = join(sandbox,'actual-desktop.json');
  put(actualManifest,JSON.stringify({format:1,files:[
    {path:'barbelo-horde.exe',size:statSync(payload).size,sha256:hash(payload)},
    {path:'native-runtime/game.txt',size:statSync(resource).size,sha256:hash(resource)}]}));
  const fields = { install_mode:'currentUser', product_name:'Banner Fixture', manufacturer:'Fixture different manufacturer', version:'2.0.0', bundle_id:'com.barbelo.horde', main_binary_name:'barbelo-horde', main_binary_path:payload, out_file:standalone, installer_icon:'', license:'', uninstaller_sign_cmd:'', install_webview2_mode:'skip', webview2_installer_args:'', webview2_bootstrapper_path:'', webview2_installer_path:'' };
  let template = text(join(repo,'src-tauri/windows/installer.nsi.hbs'));
  template = template.replace(/{{#each resources_dirs}}[\s\S]*?{{\/each}}/g, 'CreateDirectory "$INSTDIR\\native-runtime"')
    .replace(/{{#each resources}}[\s\S]*?{{\/each}}/g, `File /a "/oname=native-runtime\\game.txt" "${resource}"`)
    .replace(/{{#each binaries}}[\s\S]*?{{\/each}}/g, '')
    .replace(/{{([a-z_]+)}}/g, (_,name) => { if (!(name in fields)) throw new Error(`Unrendered template field ${name}`); return fields[name]; });
  const rendered = join(sandbox,'rendered-desktop.nsi'); put(rendered,template);
  compile(rendered,{INSTALL_ROOT:standaloneRoot, COMPONENT_KEY:componentKey, DESKTOP_KEY:desktopKey, DESKTOP_SHORTCUT_DIR:join(sandbox,'standalone-shortcuts'), STARTMENU_DIR:join(sandbox,'standalone-menu'),SAFETY_LOG:join(sandbox,'safety.log')}, {...process.env, BANNER_OWNERSHIP_SCRIPT:helper, BANNER_OWNERSHIP_INCLUDE:join(repo,'scripts/install-policy.nsh'), BANNER_DESKTOP_MANIFEST:actualManifest, BANNER_SOURCE_DIR:source, BANNER_SOURCE_MANIFEST:sourceManifest, BANNER_LEGACY_DESKTOP_MANIFEST:''});
  check('actual pinned desktop template fresh install succeeds', launch(standalone,'upgrade',standaloneRoot,['/SOURCE=1']) === 0);
  check('actual template renders nested resources and source AGENTS', existsSync(join(standaloneRoot,'native-runtime/game.txt')) && existsSync(join(standaloneRoot,'Source Code/AGENTS.md')));
  const standaloneSecond = join(sandbox,'standalone second');
  check('standalone template separate copy succeeds', launch(standalone,'separate',standaloneSecond,['/INSTANCE=standalone-copy']) === 0);
  check('standalone second preserves primary registry and markers', query(desktopKey,'InstallLocation').includes(standaloneRoot) && json(join(standaloneSecond,'install-instance.json')).instanceId === 'standalone-copy');
  check('standalone newer primary refuses downgrade', launch(child,'upgrade',standaloneRoot) === 3);
  put(join(standaloneRoot,'native-runtime/game.txt'),'modified runtime retained');
  check('standalone upgrade refuses modified runtime', launch(standalone,'upgrade',standaloneRoot) !== 0 && text(join(standaloneRoot,'native-runtime/game.txt')) === 'modified runtime retained');
  put(join(standaloneRoot,'native-runtime/game.txt'),'tiny runtime resource');
  put(join(standaloneRoot,'Source Code/src/main.ts'),'local source changes');
  const mainBeforeSource = hash(join(standaloneRoot,'barbelo-horde.exe'));
  check('selected source upgrade refuses local source edits before game writes', launch(standalone,'upgrade',standaloneRoot,['/SOURCE=1']) !== 0 && hash(join(standaloneRoot,'barbelo-horde.exe')) === mainBeforeSource);
  check('unselected source is retained during game upgrade', launch(standalone,'upgrade',standaloneRoot) === 0 && text(join(standaloneRoot,'Source Code/src/main.ts')) === 'local source changes');
  put(join(standaloneRoot,'native-runtime/game.txt'),'modified runtime retained');
  check('generated standalone uninstaller succeeds', await generatedUninstall(join(standaloneSecond,'uninstall.exe'),standaloneSecond,`${desktopKey} (standalone-copy)`) && !existsSync(join(standaloneSecond,'barbelo-horde.exe')));
  check('generated secondary uninstall preserves primary', existsSync(join(standaloneRoot,'barbelo-horde.exe')) && query(desktopKey,'DisplayVersion').includes('2.0.0'));
  check('standalone public uninstall preserves modified resource/source', launch(standalone,'uninstall',standaloneRoot) === 0 && existsSync(join(standaloneRoot,'native-runtime/game.txt')) && existsSync(join(standaloneRoot,'Source Code/AGENTS.md')));

  // Execute the real companion branch with the same bounded three-file layout
  // as production. Failure must precede any game writes; unlisted files must
  // never be copied. Full-size source ZIP installation is qualified separately.
  const external=join(sandbox,'Source Code Data'),held=join(sandbox,'held source data');
  const archiveName='Banner-of-the-Broken-Cross-Windows-Source-v2.0.0.zip';
  put(join(external,archiveName),'fixture source archive bytes');
  put(join(external,'SOURCE-RELEASE.json'),'{"fixture":true}');
  put(join(external,'SOURCE-CONTENTS.md'),'Fixture complete source companion.');
  const externalManifest=manifest(external,[archiveName,'SOURCE-RELEASE.json','SOURCE-CONTENTS.md'],join(sandbox,'external-source.json'));
  const externalChild=join(sandbox,'external-child.exe'),externalSetup=join(sandbox,'external-setup.exe');
  compile(join(repo,'tests/fixtures/desktop-installer.nsi'),{...base,APP_VERSION:'2.0.0',INSTALL_ROOT:desktopRoot,DESKTOP_PAYLOAD:payload,OUTFILE:externalChild});
  compile(join(repo,'scripts/windows-installer.nsi'),{...combinedDefs,APP_VERSION:'2.0.0',DESKTOP_INSTALLER:externalChild,SOURCE_DIR:external,SOURCE_MANIFEST:externalManifest,SOURCE_EXTERNAL_LAYOUT:'Source Code Data',SOURCE_ARCHIVE_NAME:archiveName,OUTFILE:externalSetup});
  const missingTarget=join(sandbox,'missing companion target');renameSync(external,held);
  check('missing selected source companion refuses actual setup',launch(externalSetup,'separate',missingTarget,['/INSTANCE=ext-missing','/SOURCE=1'])!==0);
  check('missing companion refuses before game writes',!existsSync(missingTarget));
  const noSource=join(sandbox,'unselected external source');
  check('unselected source needs no companion at runtime',launch(externalSetup,'separate',noSource,['/INSTANCE=ext-no-source','/SOURCE=0'])===0&&!existsSync(join(noSource,'Source Code')));
  check('unselected external-source copy uninstalls safely',launch(externalSetup,'uninstall',noSource,['/INSTANCE=ext-no-source'])===0);
  renameSync(held,external);
  const originalArchive=text(join(external,archiveName));put(join(external,archiveName),'tampered source archive');
  const badTarget=join(sandbox,'tampered companion target');
  check('changed source archive hash refuses actual setup',launch(externalSetup,'separate',badTarget,['/INSTANCE=ext-tampered','/SOURCE=1'])!==0);
  check('changed companion refuses before game writes',!existsSync(badTarget));put(join(external,archiveName),originalArchive);
  renameSync(external,held);symlinkSync(held,external,'junction');
  const linkedTarget=join(sandbox,'linked companion target');
  check('linked source companion refuses actual setup',launch(externalSetup,'separate',linkedTarget,['/INSTANCE=ext-linked','/SOURCE=1'])!==0&&!existsSync(linkedTarget));
  rmSync(external);renameSync(held,external);
  put(join(external,'unlisted.txt'),'must not be installed');
  const unlistedTarget=join(sandbox,'unlisted companion target');
  check('unmanifested companion data refuses before game writes',launch(externalSetup,'separate',unlistedTarget,['/INSTANCE=ext-unlisted','/SOURCE=1'])!==0&&!existsSync(unlistedTarget));
  rmSync(join(external,'unlisted.txt'));
  const selected=join(sandbox,'selected external source');
  check('verified companion source installs with actual setup',launch(externalSetup,'separate',selected,['/INSTANCE=ext-selected','/SOURCE=1'])===0);
  check('companion source archive and metadata match exact bytes',hash(join(selected,'Source Code',archiveName))===hash(join(external,archiveName))&&hash(join(selected,'Source Code/SOURCE-RELEASE.json'))===hash(join(external,'SOURCE-RELEASE.json')));
  check('selected companion ownership records exactly three declared files',json(join(selected,'Source Code/.banner-ownership.json')).files.length===3);
  const externalGameHash=hash(join(selected,'Desktop Version/barbelo-horde.exe'));put(join(selected,'Source Code',archiveName),'local source edits');
  check('modified installed source blocks selected upgrade',launch(externalSetup,'upgrade',selected,['/INSTANCE=ext-selected','/SOURCE=1'])!==0&&hash(join(selected,'Desktop Version/barbelo-horde.exe'))===externalGameHash);
  check('unselected upgrade preserves local companion source edits',launch(externalSetup,'upgrade',selected,['/INSTANCE=ext-selected','/SOURCE=0'])===0&&text(join(selected,'Source Code',archiveName))==='local source edits');
  check('companion installation uninstalls without deleting source',launch(externalSetup,'uninstall',selected,['/INSTANCE=ext-selected'])===0&&text(join(selected,'Source Code',archiveName))==='local source edits'&&existsSync(join(selected,'Source Code/SOURCE-RELEASE.json')));
  }
  console.log(`installer smoke: ${checks} checks passed; isolated real NSIS fixtures only.`);
} finally {
  clear();
  if (dirname(resolve(sandbox)) !== resolve(tmpdir()) || !basename(sandbox).startsWith('banner-installer-test-')) throw new Error('Unsafe fixture cleanup target');
  rmSync(sandbox,{recursive:true,force:true});
}
