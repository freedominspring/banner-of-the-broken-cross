// Build one replaceable candidate, never a full per-version Windows archive.
import {cpSync,existsSync,mkdirSync,readdirSync,rmSync,writeFileSync,readFileSync,lstatSync,realpathSync,statSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {dirname,join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {desktopRootDocuments,canonicalAssetManifest,latestNames,prepareDeveloperSource,sha256,treeManifest} from './release-artifacts.mjs';
import {validateRenderedDesktopTemplate} from './windows-template-validation.mjs';
import {deferredAndroidQa,verifyInstallerOnlyAndroidDeferral} from './android-qa-policy.mjs';
import {deferredPersonalQa} from './personal-release-policy.mjs';
import {buildBrowserLauncher,buildOwnershipHelper} from './install-ownership-build.mjs';
const root=resolve(import.meta.dirname,'..'),packageJson=JSON.parse(readFileSync(join(root,'package.json'),'utf8')),version=packageJson.version;
if(!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version))throw Error('A strict numeric release version is required');
if(process.platform!=='win32')throw Error('The Windows release workflow must run on Windows');
const staging=join(root,'releases','.staging'),releaseRoot=join(staging,'current'),versionRoot=join(root,'releases','v'+version);
const webDir=join(releaseRoot,'browser'),desktopDir=join(releaseRoot,'desktop'),installerDir=join(releaseRoot,'installer'),sourceDir=join(root,'releases','latest','source');
const tauriNsisDir=join(root,'src-tauri','target','release','bundle','nsis');
const personalDeferral=process.argv.includes('--defer-personal-qa');
if(personalDeferral)deferredPersonalQa(version,Object.fromEntries(['setupSha256','apkSha256','sharedIndexSha256','nativeMainSha256','voiceManifestSha256'].map(key=>[key,'0'.repeat(64)])));
const run=(command,args,options={})=>{
  console.log('> '+command+' '+args.join(' '));
  if(command.toLowerCase().endsWith('.cmd'))return execFileSync(process.env.ComSpec??'cmd.exe',['/d','/c',command,...args],{cwd:root,stdio:'inherit',windowsHide:true,...options});
  return execFileSync(command,args,{cwd:root,stdio:'inherit',windowsHide:true,...options});
};
async function verifyAndroidSmoke(){
  const apk=join(versionRoot,'android',`banner-of-the-broken-cross-v${version}.apk`);
  if(process.argv.includes('--defer-android-qa')||personalDeferral){
    verifyInstallerOnlyAndroidDeferral(root,version);
    const receipt=deferredAndroidQa(version,await sha256(apk),await sha256(join(root,'dist','index.html')));
    const file=join(versionRoot,'android','android-release.json');writeFileSync(file,JSON.stringify({...JSON.parse(readFileSync(file,'utf8')),qa:receipt},null,2)+'\n');return receipt;
  }
  const file=join(root,'screenshots','android','v'+version,'smoke.json');
  if(!existsSync(file))throw Error('Matching Android runtime QA is required before packaging');
  const receipt=JSON.parse(readFileSync(file,'utf8')),hash=createHash('sha256');
  for await(const chunk of createReadStream(apk,{highWaterMark:256*1024}))hash.update(chunk);
  const html=await sha256(join(root,'dist','index.html'));
  if(receipt.version!==version||receipt.passed !== true||receipt.errors?.length!==0||receipt.apkSha256 !== hash.digest('hex')||receipt.sharedIndexSha256 !== html)throw Error('Android QA receipt is stale or failed; rebuild/test the exact APK');
  return {...receipt,status:'passed'};
}
if(process.argv.includes('--attach-android-qa')){
  const receipt=await verifyAndroidSmoke(),candidateFile=join(releaseRoot,'candidate.json'),candidate=JSON.parse(readFileSync(candidateFile,'utf8'));
  if(candidate.version!==version||candidate.androidQa.apkSha256!==receipt.apkSha256||candidate.androidQa.sharedIndexSha256!==receipt.sharedIndexSha256
    ||await sha256(join(installerDir,latestNames.setup))!==candidate.setup.sha256)throw Error('Android QA does not match this PC candidate');
  writeFileSync(candidateFile,JSON.stringify({...candidate,androidQa:receipt},null,2)+'\n');
  console.log('Exact Android QA attached to unchanged PC candidate. Publication still requires tagged source and UI/native QA.');process.exit(0);
}
const makensis=execFileSync('where.exe',['makensis'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim().split(/\r?\n/)[0];
if(!makensis)throw Error('NSIS is required');
const fixtureOutput=run(process.execPath,['scripts/installer-smoke.mjs'],{encoding:'utf8',stdio:['ignore','pipe','inherit'],maxBuffer:8*1024*1024});
console.log(fixtureOutput);
const fixtureCount=Number(fixtureOutput.match(/installer smoke:\s*(\d+) checks passed/i)?.[1]);
if(!fixtureCount)throw Error('Actual isolated installer action receipt was not produced');
mkdirSync(staging,{recursive:true});
if(realpathSync(staging).toLowerCase()!==staging.toLowerCase()||dirname(releaseRoot).toLowerCase()!==staging.toLowerCase()
  ||existsSync(releaseRoot)&&(lstatSync(releaseRoot).isSymbolicLink()||dirname(realpathSync(releaseRoot)).toLowerCase()!==staging.toLowerCase()))
  throw Error('Release output path is outside the validated generated staging directory');
// This exact disposable candidate only, not a versioned APK/receipt or archive.
rmSync(releaseRoot,{recursive:true,force:true});
for(const folder of [webDir,desktopDir,installerDir])mkdirSync(folder,{recursive:true});
run('npm.cmd',['run','build']);
run(process.execPath,['scripts/android-build.mjs','--no-web-build',...(personalDeferral?[]:['--with-test-apk'])]);
// A local, unpublishable PC candidate may be compiled while emulator RAM is
// unavailable. This is not an authorized deferral and never bypasses publication QA.
const androidQaReceipt=process.argv.includes('--pc-candidate-only')
  ? {version,status:'pending-android-runtime-qa',passed:false,errors:['Android runtime QA still pending'],emulatorVerified:false,physicalDeviceTested:false,
    apkSha256:await sha256(join(versionRoot,'android',`banner-of-the-broken-cross-v${version}.apk`)),sharedIndexSha256:await sha256(join(root,'dist','index.html'))}
  : await verifyAndroidSmoke();
run(process.execPath,['scripts/native-desktop-package.mjs']);
cpSync(join(root,'dist'),webDir,{recursive:true,preserveTimestamps:true});
cpSync(join(root,'scripts','windows-browser','start-browser.cmd'),join(webDir,'start-browser.cmd'),{preserveTimestamps:true});
cpSync(buildBrowserLauncher(),join(webDir,'start-browser.exe'));
writeFileSync(join(webDir,'version.json'),JSON.stringify({product:'Banner of the Broken Cross',version},null,2)+'\n');
const browserManifestFile=join(releaseRoot,'browser-owned.json');
writeFileSync(browserManifestFile,JSON.stringify(await treeManifest(webDir))+'\n');
const sourceManifest=await prepareDeveloperSource(root,sourceDir,{version,sourceTag:'v'+version,exactCommit:'See compact published release-manifest.json or resolve the immutable annotated source tag'});
const sourceManifestFile=join(releaseRoot,'source-owned.json');writeFileSync(sourceManifestFile,JSON.stringify(sourceManifest)+'\n');
run('npx.cmd',['tauri','build','--config','src-tauri/native-bundle.conf.json','--bundles','nsis','--no-bundle']);
const mainBinary=join(root,'src-tauri','target','release','barbelo-horde.exe'),nativeRoot=join(root,'desktop-native','build','runtime');
const nativeManifest=await treeManifest(nativeRoot);
const desktopManifest={format:1,files:[{path:'barbelo-horde.exe',size:statSync(mainBinary).size,sha256:await sha256(mainBinary)},
  ...nativeManifest.files.map(file=>({...file,path:'native-runtime/'+file.path})),...await desktopRootDocuments(root)]};
const desktopManifestFile=join(releaseRoot,'desktop-owned.json');writeFileSync(desktopManifestFile,JSON.stringify(desktopManifest)+'\n');
const ownershipScript=buildOwnershipHelper(),ownershipInclude=join(root,'scripts','install-policy.nsh');
const legacyDesktopManifest=join(root,'scripts','release-data','legacy-v0.25.0-desktop.json'),legacyWebManifest=join(root,'scripts','release-data','legacy-v0.25.0-browser.json');
if(!existsSync(legacyDesktopManifest)||!existsSync(legacyWebManifest))throw Error('Reviewed legacy update hashes are missing; never adopt arbitrary installed bytes');
process.env.BANNER_OWNERSHIP_SCRIPT=ownershipScript;process.env.BANNER_OWNERSHIP_INCLUDE=ownershipInclude;
process.env.BANNER_DESKTOP_MANIFEST=desktopManifestFile;
process.env.BANNER_LEGACY_DESKTOP_MANIFEST=legacyDesktopManifest;
process.env.BANNER_SOURCE_DIR=sourceDir;process.env.BANNER_SOURCE_MANIFEST=sourceManifestFile;
// Tauri normally rewrites a bundle-type marker after compilation. The launcher
// has no in-app Tauri updater and we ship only NSIS; preserve the already-hashed
// executable instead of invalidating its owned-file proof during packaging.
run('npx.cmd',['tauri','bundle','--config','src-tauri/native-bundle.conf.json','--bundles','nsis','--no-binary-patching']);
const renderedTemplateFile=join(root,'src-tauri','target','release','nsis','x64','installer.nsi');
const renderedTemplate={...validateRenderedDesktopTemplate(readFileSync(renderedTemplateFile,'utf8'),version),
  sha256:await sha256(renderedTemplateFile),sourceTemplateSha256:await sha256(join(root,'src-tauri','windows','installer.nsi.hbs'))};
const renderedExecutionOutput=run(process.execPath,['scripts/rendered-desktop-smoke.mjs',renderedTemplateFile,version],
  {encoding:'utf8',stdio:['ignore','pipe','inherit'],maxBuffer:8*1024*1024});
console.log(renderedExecutionOutput);
const renderedExecutionLine=renderedExecutionOutput.split(/\r?\n/).find(line=>line.startsWith('rendered desktop smoke: '));
if(!renderedExecutionLine)throw Error('Actual Tauri-rendered installer execution receipt is absent');
const renderedExecution=JSON.parse(renderedExecutionLine.slice('rendered desktop smoke: '.length));
if(renderedExecution.passed!==true||renderedExecution.checks<7||renderedExecution.actualRenderedSha256!==renderedTemplate.sha256)
  throw Error('Actual Tauri-rendered installer execution receipt is stale or failed');
if(await sha256(mainBinary)!==desktopManifest.files[0].sha256)throw Error('Desktop launcher changed while bundling; refresh its ownership manifest and repackage before publishing');
const candidates=readdirSync(tauriNsisDir).filter(file=>file.toLowerCase().endsWith('.exe')&&!file.toLowerCase().startsWith('uninstall')&&file.includes('_'+version+'_'));
if(candidates.length!==1)throw Error('Expected exactly one desktop setup matching v'+version);
const desktopInstaller=join(desktopDir,'desktop-version-installer.exe');cpSync(join(tauriNsisDir,candidates[0]),desktopInstaller);
const setup=join(installerDir,latestNames.setup);
run(makensis,[`/DAPP_VERSION=${version}`,`/DDESKTOP_INSTALLER=${desktopInstaller}`,`/DWEB_DIR=${webDir}`,
  `/DWEB_MANIFEST=${browserManifestFile}`,`/DDESKTOP_MANIFEST=${desktopManifestFile}`,`/DOWNERSHIP_SCRIPT=${ownershipScript}`,`/DOWNERSHIP_INCLUDE=${ownershipInclude}`,
  `/DLEGACY_DESKTOP_MANIFEST=${legacyDesktopManifest}`,`/DLEGACY_WEB_MANIFEST=${legacyWebManifest}`,
  `/DSOURCE_DIR=${sourceDir}`,`/DSOURCE_MANIFEST=${sourceManifestFile}`,`/DOUTFILE=${setup}`,
  `/DICON_FILE=${join(root,'src-tauri','icons','icon.ico')}`,`/DLICENSE_FILE=${join(root,'LICENSE-MIT')}`,join(root,'scripts','windows-installer.nsi')]);
const assets=await canonicalAssetManifest(root),sourceFiles=new Map();
for(const file of [...sourceManifest.files.filter(file=>!['SOURCE-CONTENTS.md','SOURCE-RELEASE.json'].includes(file.path)),...assets.files])sourceFiles.set(file.path,file);
writeFileSync(join(releaseRoot,'candidate.json'),JSON.stringify({format:1,product:'Banner of the Broken Cross',version,
  setup:{sha256:await sha256(setup),size:statSync(setup).size},sourceFiles:[...sourceFiles.values()],
  androidQa:androidQaReceipt,...(personalDeferral?{personalQa:deferredPersonalQa(version,{setupSha256:await sha256(setup),apkSha256:androidQaReceipt.apkSha256,
    sharedIndexSha256:androidQaReceipt.sharedIndexSha256,nativeMainSha256:nativeManifest.files.find(file=>file.path==='resources/app/main.cjs').sha256,
    voiceManifestSha256:await sha256(join(root,'assets/audio/voices/manifest.json'))})}:{}),
  installerFixtures:{passed:true,checks:fixtureCount,renderedTemplate,renderedExecution},
  browser:await treeManifest(webDir),desktop:desktopManifest},null,2)+'\n');
console.log('Candidate built at '+setup+'. Not published or installed yet.');
console.log('Inspect/cancel its action/source pages, record hash-bound UI QA, commit/tag the tested source, then run npm run release:publish and npm run update:windows.');
if(!process.argv.includes('--defer-install'))console.log('Release publication waits for the annotated tag and actual installer UI receipt; no installation has been silently changed.');
