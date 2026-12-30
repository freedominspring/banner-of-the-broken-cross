// Qualify a complete A15/A16 Windows delivery ZIP. Never invokes Android tools,
// updates an old standalone EXE/APK, removes history or claims cloud sync.
import {execFileSync} from 'node:child_process';
import {cpSync,copyFileSync,existsSync,lstatSync,mkdirSync,readFileSync,statSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {sha256,taggedSource,treeManifest,verifiedLatestCopy,latestNames,canonicalAssetManifest} from './release-artifacts.mjs';
const root=resolve(import.meta.dirname,'..'),work=resolve(process.env.BANNER_PC_WORKDIR??''),version=JSON.parse(readFileSync(join(root,'package.json'))).version;
if(!/^D:\\/i.test(work)||!existsSync(join(work,'OWNED.json'))||lstatSync(work).isSymbolicLink())throw Error('Owned D work directory required');
const read=path=>JSON.parse(readFileSync(path,'utf8')),source=taggedSource(root,version),candidate=read(join(work,'candidate/pc-candidate.json'));
if(candidate.version!==version||candidate.source.commit!==source.commit)throw Error('Wrong source candidate');
const setup=join(work,'candidate/installer',latestNames.setup);if(await sha256(setup)!==candidate.setup.sha256)throw Error('Candidate setup changed');
const currentIndex=await sha256(join(root,'dist/index.html')),currentMain=await sha256(join(root,'desktop-native/main.cjs')),manifestHash=await sha256(join(root,'assets/audio/voices/manifest.json'));
const native=read(join(root,'screenshots/native',`v${version}-smoke.json`));
if(native.version!==version||native.checks<17||native.errors.length||native.sharedIndexSha256!==currentIndex||native.mainSha256!==currentMain)throw Error('Native runtime QA is missing/stale');
const icons=read(join(work,'icons-native/smoke.json'));
if(icons.passed!==true||icons.rows.length!==9||icons.checks<56||icons.sharedIndexSha256!==currentIndex||icons.mainSha256!==currentMain)throw Error('All-floor icon/purchase QA missing/stale');
const voice=read(join(root,'screenshots/native',`v${version}-voice-smoke.json`));
if(voice.passed!==true||voice.errors.length||voice.checks.length<10||voice.manifestSha256!==manifestHash||voice.sharedIndexSha256!==currentIndex)throw Error('Browser recorded-audio QA missing/stale');
const tests=read(join(work,'logs/pc-tests-final.json'));if(tests.success!==true||tests.numFailedTests||tests.numPassedTests<175)throw Error('PC mechanical suites failed');
const media=read(join(work,'logs/voices-check.log'));if(media.passed!==true||media.lines!==816||media.manifestSha256!==manifestHash)throw Error('Existing audio validation failed/stale');
const fixtureCount=Number(readFileSync(join(work,'logs/installer-smoke-native-final.log'),'utf8').match(/installer smoke: (\d+) checks passed/)?.[1]);
if(!Number.isFinite(fixtureCount)||fixtureCount<76)throw Error('Actual installer fixtures not passed');
if(candidate.renderedExecution?.passed!==true||candidate.renderedExecution.checks<21)throw Error('Actual generated installer lifecycle not passed');
const ui=read(join(work,'installer-ui.json'));if(ui.passed!==true||ui.setupSha256!==candidate.setup.sha256)throw Error('Actual setup action/source UI review missing/stale');
const snapshots=read(join(work,'source-snapshots/source-snapshots.json')),pcSource=snapshots.sources.find(s=>s.component==='Windows'),androidSource=snapshots.sources.find(s=>s.component==='Android');
if(pcSource.exactCommit!==source.commit||androidSource.version!=='0.27.0')throw Error('Wrong source component revisions');
const rebuild=read(join(work,'source-rebuild.json'));if(rebuild.passed!==true||rebuild.sourceArchiveSha256!==pcSource.sha256||rebuild.frontendIndexSha256!==currentIndex)throw Error('Actual extracted PC source rebuild missing/stale');
const installed=read(join(work,'pc-install.json'));if(installed.passed!==true||installed.setupSha256!==candidate.setup.sha256||installed.version!==version||installed.savesUnchanged!==true)throw Error('Exact safe D installation not verified');
const sourceInstall=read(join(work,'pc-source-install.json'));
if(sourceInstall.passed!==true||sourceInstall.setupSha256!==candidate.setup.sha256||sourceInstall.sourceArchiveSha256!==pcSource.sha256||sourceInstall.uninstallRetainedSource!==true)throw Error('Actual optional companion source install/uninstall not verified');
if(candidate.sourceDelivery?.layout!=='Source Code Data'||candidate.sourceDelivery.archive!==pcSource.file||candidate.sourceDelivery.manifest.files.find(f=>f.path===pcSource.file)?.sha256!==pcSource.sha256)throw Error('Source companion revision/hash mismatch');
const companion=join(work,'candidate/installer',candidate.sourceDelivery.layout);
if(JSON.stringify(await treeManifest(companion))!==JSON.stringify(candidate.sourceDelivery.manifest))throw Error('Actual source companions changed');
const bundle=join(work,'delivery');if(existsSync(bundle))throw Error('Use a fresh delivery directory; no silent replacement');mkdirSync(bundle);
copyFileSync(setup,join(bundle,latestNames.setup));
cpSync(companion,join(bundle,candidate.sourceDelivery.layout),{recursive:true,preserveTimestamps:true});
const apk=join(work,'inputs/Banner-of-the-Broken-Cross-Android-v0.27.0.apk');
if(await sha256(apk)!=='13cedcc8131057d67bf94a7ef779e1d57dc67949cb928c7524150be61524d719')throw Error('Original APK changed');
copyFileSync(apk,join(bundle,latestNames.apk));
const originalSource=join(work,'source-snapshots',androidSource.file);if(await sha256(originalSource)!==androidSource.sha256)throw Error('Original Android source changed');copyFileSync(originalSource,join(bundle,androidSource.file));
writeFileSync(join(bundle,'EXTRACT-ALL-AND-RUN-SETUP.txt'),[
  'Banner of the Broken Cross — complete personal Windows delivery',`Windows/browser ${version}. Original unchanged Android ${androidSource.version} / code27000.`,
  '1. Extract ALL of this ZIP to one folder on D:. Keep every companion file.',
  '2. Run '+latestNames.setup+'. Existing installs offer Upgrade, Install a separate second copy, or Uninstall.',
  '3. Source installation is optional. Select Source Code to install the complete matching Windows source ZIP into Source Code; extract all of that nested archive into a new D: folder to use it.',
  'The unchanged original Android APK and its exact original matching source ZIP are companions here. Android work is paused; these files do not contain the new Windows-only changes and no new phone install/test is claimed.',
  'Keep Source Code Data beside setup. It contains the complete matching Windows source ZIP and its metadata, checked by SHA-256 before optional installation. This layout keeps the EXE below standard NSIS limits. See SOURCE-RELEASE.json and the release manifest for exact revisions, dependencies, rebuilds and hashes.',
  'Saves, modified/unrelated files and installed developer source are retained by the installer. Keep the protected previous standalone packages and pre-incident archive.',
  'Voice evidence: 810 automated transcript/signal approvals plus six individual user listening approvals. All-cast acting/accent/reference auditions remain deferred.',''].join('\r\n'));
const receipt={format:1,product:'Banner of the Broken Cross',version,source,componentVersions:candidate.componentVersions,createdAt:new Date().toISOString(),
  sources:snapshots.sources,windowsSourceLocation:'Complete matching Windows source ZIP in Source Code Data companion folder inside the delivery ZIP; hash-checked optional Source Code installation.',
  qa:{pcTests:tests.numPassedTests,native,icons:{...icons,rows:icons.rows.map(r=>({floor:r.floor,after:r.after}))},voice,media,installerFixtures:fixtureCount,rendered:candidate.renderedExecution,ui,rebuild,installed,sourceInstall},
  android:{version:'0.27.0',code:27000,sha256:await sha256(apk),status:'Existing unchanged preservation only; current Android work held.',newBuild:false,newInstall:false},
  assets:await canonicalAssetManifest(root),cloudSync:'unconfirmed'};
writeFileSync(join(bundle,'release-manifest.json'),JSON.stringify(receipt,null,2)+'\n');
const inner=await treeManifest(bundle);writeFileSync(join(bundle,'INNER-FILES-SHA256.json'),JSON.stringify(inner,null,2)+'\n');
const zip=join(work,latestNames.zip),seven=process.env.BANNER_7ZIP??'C:/Program Files/7-Zip/7z.exe';if(existsSync(zip))throw Error('Existing ZIP retained; use deliberate fresh candidate');
// APK, source ZIPs and setup already contain compressed payloads. Store them
// in the outer ZIP64 without another costly compression pass; CRC/SHA checks
// and full extraction comparison remain mandatory.
execFileSync(seven,['a','-tzip','-mx=0',zip,'.\\*'],{cwd:bundle,stdio:'inherit',windowsHide:true});execFileSync(seven,['t',zip],{stdio:'inherit',windowsHide:true});
const extracted=join(work,'delivery-extracted');mkdirSync(extracted);execFileSync(seven,['x',zip,'-o'+extracted],{stdio:'inherit',windowsHide:true});
const contents=await treeManifest(extracted),expected=await treeManifest(bundle);if(JSON.stringify(contents)!==JSON.stringify(expected))throw Error('Extracted delivery bytes differ');
const local=await verifiedLatestCopy(zip,join(root,'releases/latest'),latestNames.zip),oneDrive=await verifiedLatestCopy(zip,join(process.env.OneDrive??join(process.env.USERPROFILE,'OneDrive'),'writing','game'),latestNames.zip);
if(local.sha256!==oneDrive.sha256)throw Error('OneDrive ZIP mismatch');
const apkBackup=join(process.env.OneDrive??join(process.env.USERPROFILE,'OneDrive'),'writing','game')+'/'+latestNames.apk;
if(await sha256(apkBackup)!==receipt.android.sha256)throw Error('Preserved OneDrive original APK differs; no replacement attempted');
const output={...receipt,delivery:{local,oneDrive,extractedFileCount:contents.files.length,innerManifest:inner,cloudSync:'unconfirmed'},publishedAt:new Date().toISOString()};
mkdirSync(join(root,'releases/v'+version),{recursive:true});writeFileSync(join(root,'releases/v'+version,'pc-release-manifest.json'),JSON.stringify(output,null,2)+'\n');
writeFileSync(join(work,'delivery-verification.json'),JSON.stringify(output,null,2)+'\n');console.log(JSON.stringify({version,zip:local,oneDrive,cloudSync:'unconfirmed',android:'unchanged original 0.27.0; held'}));
