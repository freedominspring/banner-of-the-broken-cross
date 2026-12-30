// Build the exact shared Vite tree into an offline, consistently signed Android APK.
import {existsSync,readFileSync,writeFileSync,mkdirSync,copyFileSync,createWriteStream,createReadStream,lstatSync} from 'node:fs';
import {resolve,join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {androidActivityClass,androidPackageId,existingAndroidSigning,verifyAndroidSigningIdentity} from './android-signing-policy.mjs';
import {androidBuildIsolation} from './android-build-isolation.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const version=JSON.parse(readFileSync(join(root,'package.json'),'utf8')).version;
const GRADLE_VERSION='8.9',GRADLE_SHA256='d725d707bfabd4dfdc958c624003b3c80accc03f7037b5122c4b1d0ef15cecab';
const flags=new Set(process.argv.slice(2));
// Refuse a missing identity before downloads, web builds or Gradle writes.
const signingMaterial=flags.has('--compile-only')?null:existingAndroidSigning(root,process.env.BARBELO_ANDROID_SIGNING_DIR);
const isolation=androidBuildIsolation(root,process.env,{needsDebugApk:flags.has('--with-test-apk')&&!flags.has('--compile-only')});
if(isolation.temp&&(!existsSync(isolation.temp)||!lstatSync(isolation.temp).isDirectory()))throw Error('Explicit Android temporary directory is missing; prepare the approved context first.');
if(isolation.offline&&(!existsSync(process.env.GRADLE_USER_HOME)||!lstatSync(process.env.GRADLE_USER_HOME).isDirectory()))throw Error('Explicit offline Gradle home is missing; no C fallback.');
if(isolation.debugKeystore&&(!existsSync(isolation.debugKeystore)||!lstatSync(isolation.debugKeystore).isFile()||lstatSync(isolation.debugKeystore).size<=0))throw Error('Original explicit debug keystore is missing; never generate a replacement for isolated update tests.');
const heap=Number(process.env.BARBELO_ANDROID_HEAP_MB??1024);
if(!Number.isInteger(heap)||heap<256||heap>2048)throw Error('BARBELO_ANDROID_HEAP_MB must be an integer from 256 to 2048.');
const metaspace=Number(process.env.BARBELO_ANDROID_METASPACE_MB??384);
if(!Number.isInteger(metaspace)||metaspace<192||metaspace>768)throw Error('BARBELO_ANDROID_METASPACE_MB must be an integer from 192 to 768.');
// Release + debug + controller tests load more Gradle/AGP classes than a
// release-only build. A 192 MB metadata ceiling can fail even with free RAM.
const gradleLimits=[`-Dorg.gradle.jvmargs=-Xmx${heap}m -XX:MaxMetaspaceSize=${metaspace}m -XX:ReservedCodeCacheSize=96m -Dfile.encoding=UTF-8${isolation.jvmTempArg}`];
const first=paths=>paths.find(p=>p&&existsSync(p));
const sdk=first([process.env.BARBELO_ANDROID_SDK,process.env.ANDROID_SDK_ROOT,process.env.ANDROID_HOME,
  join(process.env.LOCALAPPDATA??'','Android','Sdk')]);
const java=first([process.env.BARBELO_ANDROID_JAVA_HOME,process.env.JAVA_HOME,
  join(process.env.ProgramFiles??'C:/Program Files','Android','Android Studio','jbr')]);
if(process.env.BARBELO_ANDROID_SDK&&!existsSync(process.env.BARBELO_ANDROID_SDK))throw Error('Explicit Android SDK is missing; no discovery fallback.');
if(process.env.BARBELO_ANDROID_JAVA_HOME&&!existsSync(process.env.BARBELO_ANDROID_JAVA_HOME))throw Error('Explicit Android JDK is missing; no discovery fallback.');
if(!sdk||!existsSync(join(sdk,'platforms','android-35','android.jar'))||!existsSync(join(sdk,'build-tools','35.0.0')))throw Error('Android SDK 35 + build-tools 35.0.0 required. Set BARBELO_ANDROID_SDK.');
if(!java||!existsSync(join(java,'bin',process.platform==='win32'?'java.exe':'java')))throw Error('JDK 17+ required. Set BARBELO_ANDROID_JAVA_HOME.');
const env={...process.env,JAVA_HOME:java,ANDROID_HOME:sdk,ANDROID_SDK_ROOT:sdk};
if(signingMaterial)env.BARBELO_ANDROID_SIGNING_DIR=signingMaterial.directory;
if(isolation.launcherOptions)env.JAVA_TOOL_OPTIONS=isolation.launcherOptions;
async function fileSha256(file) {
  const hash=createHash('sha256');
  for await (const chunk of createReadStream(file,{highWaterMark:256*1024}))hash.update(chunk);
  return hash.digest('hex');
}
function run(command,args,options={}) {
  if(process.platform==='win32'&&command.endsWith('.bat'))return execFileSync(process.env.ComSpec??'cmd.exe',['/d','/c',command,...args],{cwd:join(root,'android'),env,stdio:'inherit',windowsHide:true,...options});
  return execFileSync(command,args,{cwd:root,env,stdio:'inherit',windowsHide:true,...options});
}
async function gradle() {
  if(isolation.launcher){if(!existsSync(isolation.launcher)||!lstatSync(isolation.launcher).isFile())throw Error('Explicit existing Gradle launcher is missing; no download fallback.');return isolation.launcher;}
  const directory=join(root,'.toolchains'),folder=join(directory,`gradle-${GRADLE_VERSION}`),launcher=join(folder,'bin',process.platform==='win32'?'gradle.bat':'gradle');
  if(existsSync(launcher))return launcher;
  if(isolation.offline)throw Error('Pinned Gradle distribution is missing; offline mode never downloads or extracts a replacement.');
  mkdirSync(directory,{recursive:true});const archive=join(directory,`gradle-${GRADLE_VERSION}-bin.zip`);
  if(!existsSync(archive)){
    console.log(`Downloading verified Gradle ${GRADLE_VERSION} from the official distribution…`);
    const response=await fetch(`https://downloads.gradle.org/distributions/gradle-${GRADLE_VERSION}-bin.zip`);if(!response.ok)throw Error('Gradle download failed: '+response.status);
    await pipeline(Readable.fromWeb(response.body),createWriteStream(archive,{flags:'wx'}));
  }
  const actual=await fileSha256(archive);if(actual!==GRADLE_SHA256)throw Error('Gradle checksum mismatch; do not execute it.');
  if(process.platform==='win32')run('powershell.exe',['-NoProfile','-Command',`Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::ExtractToDirectory('${archive.replaceAll("'","''")}','${directory.replaceAll("'","''")}')`]);
  else run('unzip',['-q',archive,'-d',directory]);
  if(!existsSync(launcher))throw Error('Gradle extraction did not produce the pinned launcher');return launcher;
}
const executable=await gradle();
if(flags.has('--compile-only')) {
  run(executable,['-p',join(root,'android'),'--no-daemon','--max-workers=1',...isolation.gradleArgs,...gradleLimits,'compileDebugJavaWithJavac','testDebugUnitTest']);
  console.log('Android native compile and controller unit tests passed. No distributable APK produced.');
} else {
  if(!flags.has('--no-web-build'))run(process.platform==='win32'?(process.env.ComSpec??'cmd.exe'):'npm',process.platform==='win32'?['/d','/c','npm.cmd','run','build']:['run','build']);
  const metadata=JSON.parse(readFileSync(join(root,'dist','build-version.json'),'utf8'));
  if(metadata.version!==version)throw Error(`Shared web build ${metadata.version} does not match Android ${version}. Rebuild first.`);
  existingAndroidSigning(root,signingMaterial.directory); // Recheck immediately before signing.
  const tasks=['assembleRelease',...(flags.has('--with-test-apk')?['assembleDebug']:[]),'testDebugUnitTest'];
  run(executable,['-p',join(root,'android'),'--no-daemon','--max-workers=1',...isolation.gradleArgs,...gradleLimits,...tasks]);
  const built=join(root,'android','app','build','outputs','apk','release','app-release.apk'),outDir=join(root,'releases',`v${version}`,'android');
  if(!existsSync(built))throw Error('Expected signed release APK is missing');
  const apkSigner=join(sdk,'build-tools','35.0.0',process.platform==='win32'?'apksigner.bat':'apksigner');
  const cert=run(apkSigner,['verify','--verbose','--print-certs',built],{stdio:['ignore','pipe','inherit'],encoding:'utf8'});
  const signingCertificateSha256=verifyAndroidSigningIdentity(cert);
  const aapt=join(sdk,'build-tools','35.0.0',process.platform==='win32'?'aapt.exe':'aapt');
  const badging=run(aapt,['dump','badging',built],{stdio:['ignore','pipe','inherit'],encoding:'utf8'});
  const packaged=badging.match(/^package: name='([^']+)' versionCode='([0-9]+)' versionName='([^']+)'/m);
  const launchableActivity=badging.match(/^launchable-activity: name='([^']+)'/m)?.[1];
  const [major,minor,patch]=version.split('.').map(Number);
  const versionCode=major*1000000+minor*1000+patch;
  if(packaged?.[1]!==androidPackageId||Number(packaged[2])!==versionCode||packaged[3]!==version||launchableActivity!==androidActivityClass)
    throw Error('APK application ID, version or launch activity differs from the release identity.');
  const builtSha256=await fileSha256(built);
  mkdirSync(outDir,{recursive:true});
  const output=join(outDir,`banner-of-the-broken-cross-v${version}.apk`);copyFileSync(built,output);
  const apkSha256=await fileSha256(output), sharedIndexSha256=await fileSha256(join(root,'dist','index.html')),spriteIndexSha256=await fileSha256(join(root,'dist','sprites','resolution','index.json'));
  if(apkSha256!==builtSha256)throw Error('Signed APK candidate copy SHA-256 mismatch');
  writeFileSync(join(outDir,'android-release.json'),JSON.stringify({product:'Banner of the Broken Cross',version,versionCode,packageId:androidPackageId,minimumAndroid:'10',targetSdk:35,
    file:output.split(/[\\/]/).at(-1),apkSha256,sharedIndexSha256,spriteIndexSha256,
    signingCertificateSha256,offline:true,controllerBackend:'native Android gamepad + shared InputMapper',touchControls:true},null,2)+'\n');
  console.log(`Signed Android v${version} APK verified: ${output}`);
}
