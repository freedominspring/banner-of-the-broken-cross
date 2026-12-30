// PC-only build/package path. The Android component is preserved separately;
// never import or invoke android-build/android-smoke/signing here.
import {execFileSync} from 'node:child_process';
import {cpSync,copyFileSync,existsSync,lstatSync,mkdirSync,readFileSync,readdirSync,statSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {buildOwnershipHelper,buildBrowserLauncher} from './install-ownership-build.mjs';
import {desktopRootDocuments,treeManifest,sha256,latestNames,taggedSource} from './release-artifacts.mjs';
import {validateRenderedDesktopTemplate} from './windows-template-validation.mjs';
const root=resolve(import.meta.dirname,'..'),version=JSON.parse(readFileSync(join(root,'package.json'))).version;
const work=resolve(process.env.BANNER_PC_WORKDIR??'');
if(process.platform!=='win32'||!/^D:\\/i.test(root)||!/^D:\\/i.test(work)||work===root||lstatSync(work).isSymbolicLink())throw Error('PC build requires an explicit owned D work directory and D source.');
const args=new Set(process.argv.slice(2));if([...args].some(a=>!['--launcher-only','--package-only'].includes(a)))throw Error('Unknown PC build argument');
const run=(file,argv)=>execFileSync(file,argv,{cwd:root,stdio:'inherit',windowsHide:true});
const tauri=(...argv)=>run(process.execPath,[join(root,'node_modules/@tauri-apps/cli/tauri.js'),...argv]);
const buildConfig='src-tauri/native-bundle.conf.json';
if(!args.has('--package-only')) {
  if(!args.has('--launcher-only')) {
    run(process.execPath,['scripts/version.mjs','check']);
    run(process.execPath,['scripts/pack-sprite-resolution.mjs','--check']);
    run(process.execPath,['scripts/voice-assets-check.mjs']);
    run(process.execPath,['node_modules/typescript/bin/tsc','-p','tsconfig.pc.json','--noEmit']);
    run(process.execPath,['node_modules/vite/bin/vite.js','build']);
    run(process.execPath,['scripts/native-desktop-package.mjs']);
  }
  tauri('build','--config',buildConfig,'--bundles','nsis','--no-bundle');
  console.log('PC launcher compiled; no Android action performed.');
  if(args.has('--launcher-only'))process.exit(0);
}
const candidate=join(work,'candidate');mkdirSync(candidate,{recursive:true});
// Refuse replacement of an existing candidate until the operator deliberately
// chooses a fresh work directory. Nothing here recursively clears source/data.
for(const name of ['browser','desktop','installer']) {
  const path=join(candidate,name);if(existsSync(path)&&readdirSync(path).length)throw Error('Nonempty PC candidate component: '+path);mkdirSync(path,{recursive:true});
}
const web=join(candidate,'browser'),source=join(work,'developer-source');
if(!existsSync(join(source,'SOURCE-RELEASE.json')))throw Error('Prepare and verify complete developer source before packaging.');
cpSync(join(root,'dist'),web,{recursive:true,preserveTimestamps:true});
copyFileSync(join(root,'scripts/windows-browser/start-browser.cmd'),join(web,'start-browser.cmd'));
copyFileSync(buildBrowserLauncher(),join(web,'start-browser.exe'));
writeFileSync(join(web,'version.json'),JSON.stringify({product:'Banner of the Broken Cross',version})+'\n');
const native=join(root,'desktop-native/build/runtime'),main=join(root,'src-tauri/target/release/barbelo-horde.exe');
const nativeManifest=await treeManifest(native);
const desktop={format:1,files:[{path:'barbelo-horde.exe',size:statSync(main).size,sha256:await sha256(main)},...nativeManifest.files.map(f=>({...f,path:'native-runtime/'+f.path})),...await desktopRootDocuments(root)]};
const manifests={desktop,browser:await treeManifest(web),source:await treeManifest(source)};
const sourceArchiveName=`Banner-of-the-Broken-Cross-Windows-Source-v${version}.zip`,sourceLayout='Source Code Data';
const sourceNames=[sourceArchiveName,'SOURCE-RELEASE.json','SOURCE-CONTENTS.md'].sort();
if(JSON.stringify(manifests.source.files.map(f=>f.path).sort())!==JSON.stringify(sourceNames))throw Error('Expected the exact complete source ZIP and two metadata companions');
for(const [name,manifest] of Object.entries(manifests))writeFileSync(join(candidate,name+'-owned.json'),JSON.stringify(manifest)+'\n');
const helper=buildOwnershipHelper(),include=join(root,'scripts/install-policy.nsh');
Object.assign(process.env,{BANNER_OWNERSHIP_SCRIPT:helper,BANNER_OWNERSHIP_INCLUDE:include,BANNER_DESKTOP_MANIFEST:join(candidate,'desktop-owned.json'),
  BANNER_LEGACY_DESKTOP_MANIFEST:join(root,'scripts/release-data/legacy-v0.25.0-desktop.json'),BANNER_SOURCE_DIR:'',BANNER_SOURCE_MANIFEST:''});
// The complete delivery ZIP carries source outside the NSIS EXE. Both public
// parent and private child remain below standard NSIS's 2 GiB executable cap.
tauri('bundle','--config',buildConfig,'--bundles','nsis','--no-binary-patching');
const rendered=join(root,'src-tauri/target/release/nsis/x64/installer.nsi');
const template=validateRenderedDesktopTemplate(readFileSync(rendered,'utf8'),version);
const renderedOutput=execFileSync(process.execPath,['scripts/rendered-desktop-smoke.mjs',rendered,version],{cwd:root,encoding:'utf8',stdio:['ignore','pipe','inherit'],windowsHide:true,maxBuffer:8*1024*1024});
console.log(renderedOutput);
const renderedLine=renderedOutput.split(/\r?\n/).find(s=>s.startsWith('rendered desktop smoke: '));
if(!renderedLine)throw Error('Actual rendered NSIS execution receipt absent');
const renderedExecution=JSON.parse(renderedLine.slice('rendered desktop smoke: '.length));
if(renderedExecution.passed!==true||renderedExecution.checks<21||renderedExecution.actualRenderedSha256!==await sha256(rendered))throw Error('Actual rendered NSIS execution failed or stale');
writeFileSync(join(candidate,'rendered-installer-smoke.json'),JSON.stringify(renderedExecution,null,2)+'\n');
if(await sha256(main)!==desktop.files[0].sha256)throw Error('Launcher changed after manifest');
const nsis=join(root,'src-tauri/target/release/bundle/nsis'),setups=readdirSync(nsis).filter(n=>n.endsWith('.exe')&&n.includes('_'+version+'_')&&!n.toLowerCase().startsWith('uninstall'));
if(setups.length!==1)throw Error('Expected exactly one matching generated desktop installer');
const child=join(candidate,'desktop/desktop-version-installer.exe');copyFileSync(join(nsis,setups[0]),child);
const setup=join(candidate,'installer',latestNames.setup);
run(process.env.BANNER_MAKENSIS??'C:/Program Files (x86)/NSIS/makensis.exe',[`/DAPP_VERSION=${version}`,`/DDESKTOP_INSTALLER=${child}`,`/DWEB_DIR=${web}`,`/DWEB_MANIFEST=${join(candidate,'browser-owned.json')}`,
  `/DDESKTOP_MANIFEST=${join(candidate,'desktop-owned.json')}`,`/DOWNERSHIP_SCRIPT=${helper}`,`/DOWNERSHIP_INCLUDE=${include}`,
  `/DLEGACY_DESKTOP_MANIFEST=${process.env.BANNER_LEGACY_DESKTOP_MANIFEST}`,`/DLEGACY_WEB_MANIFEST=${join(root,'scripts/release-data/legacy-v0.25.0-browser.json')}`,
  `/DSOURCE_DIR=${source}`,`/DSOURCE_MANIFEST=${join(candidate,'source-owned.json')}`,`/DSOURCE_EXTERNAL_LAYOUT=${sourceLayout}`,`/DSOURCE_ARCHIVE_NAME=${sourceArchiveName}`,
  `/DOUTFILE=${setup}`,`/DICON_FILE=${join(root,'src-tauri/icons/icon.ico')}`,
  `/DLICENSE_FILE=${join(root,'LICENSE-MIT')}`,join(root,'scripts/windows-installer.nsi')]);
if(statSync(setup).size>=2147483648)throw Error('Setup exceeds the standard NSIS 2 GiB executable limit');
const companion=join(candidate,'installer',sourceLayout);cpSync(source,companion,{recursive:true,preserveTimestamps:true});
if(JSON.stringify(await treeManifest(companion))!==JSON.stringify(manifests.source))throw Error('Actual setup source companion bytes differ');
writeFileSync(join(candidate,'pc-candidate.json'),JSON.stringify({version,source:taggedSource(root,version),setup:{sha256:await sha256(setup),size:statSync(setup).size},template,renderedExecution,manifests,
  sourceDelivery:{layout:sourceLayout,archive:sourceArchiveName,manifest:manifests.source,embedded:false,optionalInstallation:true},nsisCompression:'zlib',
  componentVersions:{windows:version,browser:version},androidStatus:'Android is packaged separately from the shared source revision.',published:false,installed:false},null,2)+'\n');
console.log('PC candidate packaged; runtime/source/UI/delivery verification remains required before qualification.');
