// Publish only after the tested candidate is tied to its immutable source tag.
import {execFileSync} from 'node:child_process';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,rmdirSync,statSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {canonicalAssetManifest,clearGeneratedFiles,isDeveloperSource,latestNames,sha256,taggedSource,verifiedLatestCopy} from './release-artifacts.mjs';
import {validateAndroidQa,verifyInstallerOnlyAndroidDeferral} from './android-qa-policy.mjs';
import {validatePersonalQa} from './personal-release-policy.mjs';
import {compareVersions} from './windows-browser-sync.mjs';

const root=resolve(import.meta.dirname,'..'),version=JSON.parse(readFileSync(join(root,'package.json'),'utf8')).version;
const stage=join(root,'releases','.staging','current'),latest=join(root,'releases','latest');
const setupZip=join(stage,'installer',latestNames.zip);
const sourceData=join(stage,'installer','Source Code Data'),sourceManifest=join(stage,'source-owned.json');
if(!existsSync(setupZip)||!existsSync(sourceData)||!existsSync(sourceManifest)){
  throw Error('Stage the verified complete Setup ZIP and its source companion before publishing. The standalone installer is a build input.');
}
for(const name of ['release-manifest.json','itch-release-manifest.json']){
  const previous=join(latest,name);
  if(existsSync(previous)&&compareVersions(version,JSON.parse(readFileSync(previous,'utf8')).version)<0)
    throw Error(`Refusing to replace newer latest downloads with v${version}. Rebuild old tags in a separate location.`);
}
const candidate=JSON.parse(readFileSync(join(stage,'candidate.json'),'utf8'));
if(candidate.version!==version||candidate.product!=='Banner of the Broken Cross')throw Error('Stale or foreign release candidate');
const source=taggedSource(root,version);
if(validateAndroidQa(candidate.androidQa,version)==='deferred-by-user')verifyInstallerOnlyAndroidDeferral(root,version);
if(candidate.installerFixtures?.passed!==true)throw Error('Isolated installer action checks are required');
const renderedTemplate=candidate.installerFixtures.renderedTemplate;
if(renderedTemplate?.passed!==true||renderedTemplate.version!==version||renderedTemplate.unexpandedFields!==0
  ||renderedTemplate.sourceTemplateSha256!==await sha256(join(root,'src-tauri','windows','installer.nsi.hbs')))throw Error('Actual Tauri template output review is absent or stale');
const renderedExecution=candidate.installerFixtures.renderedExecution;
if(renderedExecution?.passed!==true||renderedExecution.checks<7||renderedExecution.actualRenderedSha256!==renderedTemplate.sha256)
  throw Error('Actual Tauri-rendered installer execution is absent or stale');
const personalQa=candidate.personalQa?validatePersonalQa(candidate.personalQa,version,{setupSha256:candidate.setup.sha256,apkSha256:candidate.androidQa.apkSha256,
  sharedIndexSha256:candidate.androidQa.sharedIndexSha256,nativeMainSha256:candidate.desktop.files.find(file=>file.path==='native-runtime/resources/app/main.cjs')?.sha256,
  voiceManifestSha256:await sha256(join(root,'assets/audio/voices/manifest.json'))}):null;
let ui,native,voice;
if(personalQa){
  // Never manufacture screenshot/runtime receipts or claim these checks passed.
  ui={...personalQa,scope:'installer-visible-ui'};
  native={...personalQa,scope:'desktop-runtime'};
  voice={...personalQa,scope:'recorded-audio-runtime'};
}else{
ui=JSON.parse(readFileSync(join(root,'screenshots','native',`v${version}-installer-ui.json`),'utf8'));
if(ui.passed!==true||ui.version!==version||ui.setupSha256!==candidate.setup.sha256)throw Error('Installer UI review is absent or stale');
native=JSON.parse(readFileSync(join(root,'screenshots','native',`v${version}-smoke.json`),'utf8'));
if(native.version!==version||native.checks<14||native.errors.length)throw Error('Current native checks are required');
if(native.sharedIndexSha256!==candidate.androidQa.sharedIndexSha256||native.mainSha256!==candidate.desktop.files.find(file=>file.path==='native-runtime/resources/app/main.cjs')?.sha256)throw Error('Native QA is stale for this desktop payload');
voice=JSON.parse(readFileSync(join(root,'screenshots','native',`v${version}-voice-smoke.json`),'utf8'));
if(voice.version!==version||voice.passed!==true||voice.errors?.length!==0||voice.checks?.length<10
  ||voice.manifestSha256!==await sha256(join(root,'assets/audio/voices/manifest.json'))
  ||voice.sharedIndexSha256!==candidate.androidQa.sharedIndexSha256)throw Error('Real recorded-voice runtime QA is absent or stale');
}
const canonicalNames=execFileSync('git',['ls-files','-z'],{cwd:root,encoding:'utf8'}).split('\0').filter(path=>isDeveloperSource(path)||/^(assets|art|art-source|content)\//.test(path)).sort();
if(JSON.stringify(canonicalNames)!==JSON.stringify(candidate.sourceFiles.map(file=>file.path).sort()))throw Error('Candidate source inventory differs from the tagged canonical files');
// A candidate is never assigned the hash of a different, later source tree.
for(const file of candidate.sourceFiles){
  if(!isDeveloperSource(file.path)&&!/^(assets|art|art-source|content)\//.test(file.path))throw Error('Unexpected candidate source path');
  if(file.path.split('/').includes('..')||file.path.includes('\\'))throw Error('Unsafe candidate source path');
  execFileSync('git',['ls-files','--error-unmatch','--',file.path],{cwd:root,stdio:'ignore'});
  if(await sha256(join(root,...file.path.split('/')))!==file.sha256)throw Error('Candidate source changed: '+file.path);
}
const setup=join(stage,'installer',latestNames.setup),apk=join(root,'releases',`v${version}`,'android',`banner-of-the-broken-cross-v${version}.apk`);
if(await sha256(setup)!==candidate.setup.sha256||await sha256(apk)!==candidate.androidQa.apkSha256)throw Error('Release artifact changed after QA');
const desktopManifest=join(stage,'desktop-owned.json'),desktopManifestSha256=await sha256(desktopManifest);
if(JSON.stringify(JSON.parse(readFileSync(desktopManifest,'utf8')))!==JSON.stringify(candidate.desktop))throw Error('Desktop ownership manifest changed after qualification');
const desktopLauncher=join(root,'src-tauri','target','release','barbelo-horde.exe'),nativeRuntime=join(root,'desktop-native','build','runtime');
const launcherEntry=candidate.desktop.files.find(file=>file.path==='barbelo-horde.exe');
if(!launcherEntry)throw Error('Qualified desktop launcher is missing from the ownership manifest');
const assets=await canonicalAssetManifest(root);
const oneDriveRoot=process.env.BANNER_ONEDRIVE_ROOT??process.env.OneDrive;
if(!oneDriveRoot||!existsSync(oneDriveRoot)||!statSync(oneDriveRoot).isDirectory())throw Error('Set BANNER_ONEDRIVE_ROOT to the synced OneDrive folder.');
const oneDriveReleases=resolve(oneDriveRoot,'Releases');
const zipStage=mkdtempSync(join(stage,'itch-')),zip=join(zipStage,latestNames.itch);
let setupLocal,apkLocal,itchLocal,setupBackup,apkBackup,itchBackup,itchProvenance;
try {
  const packaged=JSON.parse(execFileSync(process.env.BANNER_PYTHON??'python',[
    join(root,'scripts','itch-download.py'),'--repo',root,'--version',version,
    '--launcher',desktopLauncher,'--runtime',nativeRuntime,'--desktop-manifest',desktopManifest,
    '--desktop-manifest-sha256',desktopManifestSha256,
    '--source-data',sourceData,'--source-manifest',sourceManifest,'--setup-zip',setupZip,
    '--setup-sha256',candidate.setup.sha256,'--apk-sha256',candidate.androidQa.apkSha256,'--output',zip,
  ],{cwd:root,encoding:'utf8',windowsHide:true}));
  if(!packaged.passed||!packaged.zipCrcVerified||!packaged.desktopHashesVerified||packaged.layout!=='windows-portable'
    ||packaged.version!==version||packaged.commit!==source.commit||packaged.desktop.manifestSha256!==desktopManifestSha256
    ||packaged.desktop.files!==candidate.desktop.files.length||packaged.desktop.launcher.sha256!==launcherEntry.sha256
    ||packaged.launchAction.path!==`game/${launcherEntry.path}`||packaged.sha256!==await sha256(zip)
    ||!packaged.source?.sha256||!packaged.setupZip?.sha256)
    throw Error('The itch.io ZIP does not match the qualified desktop payload, Setup ZIP or annotated source tag.');
  itchProvenance={layout:packaged.layout,sourceFiles:packaged.sourceFiles,source:packaged.source,desktop:packaged.desktop,launchAction:packaged.launchAction};
  setupLocal=await verifiedLatestCopy(setupZip,latest,latestNames.zip,packaged.setupZip.sha256);
  apkLocal=await verifiedLatestCopy(apk,latest,latestNames.apk,candidate.androidQa.apkSha256);
  itchLocal=await verifiedLatestCopy(zip,latest,latestNames.itch,packaged.sha256);
  setupBackup=await verifiedLatestCopy(setupZip,oneDriveReleases,latestNames.zip,packaged.setupZip.sha256);
  apkBackup=await verifiedLatestCopy(apk,oneDriveReleases,latestNames.apk,candidate.androidQa.apkSha256);
  itchBackup=await verifiedLatestCopy(zip,oneDriveReleases,latestNames.itch,packaged.sha256);
  if(setupLocal.sha256!==setupBackup.sha256||apkLocal.sha256!==apkBackup.sha256||itchLocal.sha256!==itchBackup.sha256)
    throw Error('OneDrive publication hash mismatch');
} finally {
  if(existsSync(zip))rmSync(zip);
  rmdirSync(zipStage);
}
const receipt={format:2,product:candidate.product,version,sourceTag:source.tag,sourceCommit:source.commit,
  storage:'immutable Git source/assets; latest-only install artifacts; compact versioned receipts',
  setup:setupLocal,setupInstallerSha256:candidate.setup.sha256,apk:apkLocal,itch:{...itchLocal,...itchProvenance},androidQa:candidate.androidQa,installerFixtures:candidate.installerFixtures,
  installerUi:ui,nativeQa:native,voiceQa:voice,...(personalQa?{personalQa}:{}),
  oneDrive:{setup:{directory:oneDriveReleases,...setupBackup},apk:{directory:oneDriveReleases,...apkBackup},
    itch:{directory:oneDriveReleases,...itchBackup},cloudSync:'unconfirmed'},assets};
const receiptRoot=join(root,'releases',`v${version}`);mkdirSync(receiptRoot,{recursive:true});
writeFileSync(join(receiptRoot,'release-manifest.json'),JSON.stringify(receipt,null,2)+'\n');
writeFileSync(join(latest,'release-manifest.json'),JSON.stringify(receipt,null,2)+'\n');
execFileSync(process.execPath,['scripts/backup.mjs','bundle'],{cwd:root,stdio:'inherit',windowsHide:true});
const sourceStagingManifest=JSON.parse(readFileSync(sourceManifest,'utf8'));
const stageFiles=[
  ...candidate.browser.files.map(file=>({...file,path:'browser/'+file.path})),
  ...sourceStagingManifest.files.map(file=>({...file,path:'installer/Source Code Data/'+file.path})),
  {path:'installer/'+latestNames.zip,size:setupLocal.size,sha256:setupLocal.sha256},
];
for(const path of ['browser-owned.json','desktop-owned.json','source-owned.json','candidate.json','desktop/desktop-version-installer.exe','installer/'+latestNames.setup]){
  const file=join(stage,...path.split('/'));stageFiles.push({path,size:statSync(file).size,sha256:await sha256(file)});
}
await clearGeneratedFiles(root,stage,{format:1,files:stageFiles});
// Keep only the compact versioned Android receipt, not another full APK.
if(await sha256(apk)!==apkLocal.sha256)throw Error('Changed Android staging APK retained; cleanup refused');
rmSync(apk);
const androidReceiptFile=join(receiptRoot,'android','android-release.json'),androidReceipt=JSON.parse(readFileSync(androidReceiptFile,'utf8'));
writeFileSync(androidReceiptFile,JSON.stringify({...androidReceipt,file:latestNames.apk,latestPath:'../../latest/'+latestNames.apk,qa:candidate.androidQa},null,2)+'\n');
console.log(`Published verified latest Setup ZIP, APK and itch.io ZIP for v${version}; source ${source.commit}. Matching local OneDrive files verified.`);
