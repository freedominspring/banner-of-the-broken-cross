// Preserve exact Git source snapshots as data. This never runs an Android tool,
// target export, compiler, signer, emulator or device connection.
import {execFileSync} from 'node:child_process';
import {copyFileSync,existsSync,lstatSync,mkdirSync,readFileSync,readdirSync,statSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve,relative} from 'node:path';
import {sha256,taggedSource,treeManifest} from './release-artifacts.mjs';
const root=resolve(import.meta.dirname,'..'),work=resolve(process.env.BANNER_PC_WORKDIR??''),version=JSON.parse(readFileSync(join(root,'package.json'))).version;
if(!/^D:\\/i.test(root)||!/^D:\\/i.test(work)||!existsSync(join(work,'OWNED.json'))||lstatSync(work).isSymbolicLink())throw Error('Explicit owned D work directory required');
const seven=process.env.BANNER_7ZIP??'C:/Program Files/7-Zip/7z.exe';
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',maxBuffer:32*1024*1024,windowsHide:true}).trim();
const current=taggedSource(root,version),original='65848742a73b9d3348227ca617ede4da25263a76';
const preservedAndroidSource=process.env.BANNER_PRESERVED_ANDROID_SOURCE_ZIP;
if(!preservedAndroidSource||!/^D:\\/i.test(resolve(preservedAndroidSource))||lstatSync(preservedAndroidSource).isSymbolicLink())throw Error('Provide the existing verified original Android source ZIP on D; PC work must not recreate an Android export.');
const originalSourceHash='bc38991d94ce180581a2c65a70658efc28aca50b245ae7b5d65647411d714882';
if(await sha256(preservedAndroidSource)!==originalSourceHash)throw Error('Original Android source archive differs from the verified preservation receipt');
if(git('rev-parse','v0.27.0^{commit}')!==original)throw Error('Original Android source identity changed');
const apk=join(work,'inputs/Banner-of-the-Broken-Cross-Android-v0.27.0.apk');
if(await sha256(apk)!=='13cedcc8131057d67bf94a7ef779e1d57dc67949cb928c7524150be61524d719')throw Error('Preserved APK bytes changed');
const snapshots=join(work,'source-snapshots');mkdirSync(snapshots,{recursive:true});
const sourceReceipts=[];
for(const component of [{name:'Windows',version,...current},{name:'Android',version:'0.27.0',tag:'v0.27.0',commit:original}]) {
  const name=`Banner-of-the-Broken-Cross-${component.name}-Source-v${component.version}.zip`,archive=join(snapshots,name),metadata=join(snapshots,component.name+'-metadata');
  if(existsSync(archive))throw Error('Source snapshot already exists; refuse silent replacement: '+archive);
  const entries=git('ls-tree','-r','--name-only',component.commit).split('\n').filter(Boolean);
  for(const entry of entries)if(/(^|\/)(?:\.env|local\.properties|\.npmrc)$|\.(?:keystore|jks|p12|pfx|pem|key)$/i.test(entry))throw Error('Private/configuration material cannot enter source delivery: '+entry);
  const provenance={product:'Banner of the Broken Cross',version:component.version,component:component.name,sourceTag:component.tag,exactCommit:component.commit,
    exportTextPolicy:component.name==='Windows'?'Git archive uses command-local core.autocrlf=false to preserve committed source bytes and hash-bound voice catalog offsets.':'The exact existing original source archive is preserved byte for byte; no new Android export.',
    platformStatus:component.name==='Android'?'Existing original source preservation only. Android development/build/testing is held.':'Current PC source. See delivery receipt for actual rebuild and runtime results.',
    ...(component.name==='Android'?{matchingApkSha256:await sha256(apk),package:'com.barbelo.horde.android',versionCode:27000}:{}),privateKeysIncluded:false,realSavesIncluded:false};
  if(component.name==='Android') {
    copyFileSync(preservedAndroidSource,archive);execFileSync(seven,['t',archive],{stdio:'inherit',windowsHide:true});
    if(await sha256(archive)!==originalSourceHash)throw Error('Original source preservation copy changed');
    sourceReceipts.push({...provenance,file:name,sha256:originalSourceHash,size:statSync(archive).size,trackedFiles:entries.length,preservedExistingArchive:true});continue;
  }
  execFileSync('git',['-c','core.autocrlf=false','archive','--format=zip',`--output=${archive}`,component.commit],{cwd:root,stdio:'inherit',windowsHide:true});
  mkdirSync(metadata,{recursive:true});
  writeFileSync(join(metadata,'SOURCE-RELEASE.json'),JSON.stringify(provenance,null,2)+'\n');
  writeFileSync(join(metadata,'SOURCE-CONTENTS.md'),[
    '# Complete matching source snapshot','',`Component: ${component.name} ${component.version}. Source: ${component.tag} / ${component.commit}.`,
    'Extract all of this ZIP to a new D: folder. It contains the complete tracked implementation, original assets, build scripts, dependency lockfiles, tests and notices for this source revision; no private signing keys, credentials, installed saves, Git object store or generated build caches.',
    component.name==='Windows'?'For the current Windows build, follow docs/pc-release.md. Use npm ci, npm run test:pc and npm run build:pc. The C++ presenter requires MSVC, the launcher requires the pinned Rust/Tauri dependencies, and the compiled installer/browser helpers require Windows .NET Framework. See package-lock.json and src-tauri/Cargo.lock for exact dependency versions.':'This is the unchanged original v0.27.0 source matching the preserved APK, not a new Android build. Historical build instructions are included. The current human hold forbids running Android build, signing, export, device and test workflows until explicitly resumed.',
    'The source archive version is independent of the enclosing Windows setup version. Optional extracted source is retained on uninstall.',''].join('\n'));
  execFileSync(seven,['a','-tzip',archive,'SOURCE-RELEASE.json','SOURCE-CONTENTS.md'],{cwd:metadata,stdio:'inherit',windowsHide:true});
  execFileSync(seven,['t',archive],{stdio:'inherit',windowsHide:true});
  sourceReceipts.push({...provenance,file:name,sha256:await sha256(archive),size:statSync(archive).size,trackedFiles:entries.length});
}
const developer=join(work,'developer-source');if(existsSync(developer)&&readdirSync(developer).length)throw Error('Nonempty optional source payload');mkdirSync(developer,{recursive:true});
copyFileSync(join(snapshots,sourceReceipts[0].file),join(developer,sourceReceipts[0].file));
writeFileSync(join(developer,'SOURCE-RELEASE.json'),JSON.stringify(sourceReceipts[0],null,2)+'\n');
writeFileSync(join(developer,'SOURCE-CONTENTS.md'),'This optional folder contains the complete matching Windows source ZIP, including implementation, original assets, build scripts, dependencies and instructions. Extract all into a new D: folder to use it. Source is preserved on upgrade/uninstall. The separately versioned original Android source and unchanged APK are companions in the complete setup delivery ZIP.\n');
const receipt={createdAt:new Date().toISOString(),sources:sourceReceipts,optionalPayload:await treeManifest(developer),androidActivity:'Existing source/APK data preservation only; no Android build/export/test/device/signing action.'};
writeFileSync(join(snapshots,'source-snapshots.json'),JSON.stringify(receipt,null,2)+'\n');console.log(JSON.stringify(receipt.sources.map(s=>({component:s.component,version:s.version,sha256:s.sha256,size:s.size}))));
