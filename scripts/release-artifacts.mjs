// Latest-only publication. Git tags and compact hash receipts, not retained
// complete installers, are the history for releases from v0.26.0 onward.
import {createHash,randomUUID} from 'node:crypto';
import {createReadStream,copyFileSync,existsSync,lstatSync,mkdirSync,readFileSync,readdirSync,realpathSync,renameSync,rmSync,rmdirSync,statSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {basename,dirname,join,relative,resolve,sep} from 'node:path';

export const latestNames={setup:'Banner-of-the-Broken-Cross-Setup-latest.exe',apk:'Banner-of-the-Broken-Cross-Android-latest.apk',zip:'Banner-of-the-Broken-Cross-Setup-latest.zip',itch:'Banner-of-the-Broken-Cross-Itch-Windows-latest.zip'};
export async function sha256(file){
  const hash=createHash('sha256');
  for await(const chunk of createReadStream(file,{highWaterMark:256*1024}))hash.update(chunk);
  return hash.digest('hex');
}
export function plainTreeFiles(directory){
  if(lstatSync(directory).isSymbolicLink())throw Error('Refusing linked release tree');
  const files=[];
  const walk=folder=>{
    for(const entry of readdirSync(folder,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){
      const file=join(folder,entry.name);
      if(entry.isSymbolicLink())throw Error('Refusing linked release file: '+file);
      if(entry.isDirectory())walk(file);
      else if(entry.isFile())files.push(file);
      else throw Error('Unexpected release file: '+file);
    }
  };
  walk(directory);return files;
}
export async function desktopRootDocuments(root) {
  const {bundle:{resources}}=JSON.parse(readFileSync(join(root,'src-tauri/native-bundle.conf.json'),'utf8'));
  const files=Object.values(resources).filter(name=>typeof name==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.-]+$/.test(name));
  return Promise.all(files.map(async path=>{
    const file=join(root,path);
    return {path,size:statSync(file).size,sha256:await sha256(file)};
  }));
}
export async function treeManifest(directory){
  const files=[];
  for(const file of plainTreeFiles(directory))files.push({path:relative(directory,file).split(sep).join('/'),size:statSync(file).size,sha256:await sha256(file)});
  return {format:1,files};
}
export async function clearGeneratedFiles(root,directory,manifest){
  const target=resolve(directory),allowed=[resolve(root,'releases','.staging','current'),resolve(root,'releases','latest','source')];
  if(!allowed.includes(target)||realpathSync(target).toLowerCase()!==target.toLowerCase())throw Error('Unsafe generated cleanup target');
  const expected=manifest.files.map(file=>file.path).sort(),actual=plainTreeFiles(target).map(file=>relative(target,file).split(sep).join('/')).sort();
  if(JSON.stringify(expected)!==JSON.stringify(actual))throw Error('Unexpected staging files retained; cleanup refused');
  const verified=[];
  for(const entry of manifest.files){
    if(!entry.path||entry.path.includes('\\')||entry.path.includes(':')||entry.path.startsWith('/')||entry.path.split('/').some(part=>!part||part==='.'||part==='..'))throw Error('Unsafe generated file path');
    const file=resolve(target,...entry.path.split('/'));
    if(!file.startsWith(target+sep)||statSync(file).size!==entry.size||await sha256(file)!==entry.sha256)throw Error('Changed staging file retained; cleanup refused');
    verified.push(file);
  }
  // Verify every file before deleting anything. Never recursively remove a
  // workspace/source/install root or adopt unexpected files into this list.
  for(const file of verified)rmSync(file);
  const empty=dir=>{for(const entry of readdirSync(dir,{withFileTypes:true}))if(entry.isDirectory())empty(join(dir,entry.name));if(!readdirSync(dir).length)rmdirSync(dir);};
  empty(target);return verified.length;
}
export async function verifiedLatestCopy(source,directory,name,expectedSha256){
  if(!Object.values(latestNames).includes(name))throw Error('Not a Banner latest artifact name');
  if(expectedSha256!==undefined&&!/^[a-f0-9]{64}$/.test(expectedSha256))throw Error('Invalid qualified artifact SHA-256');
  if(lstatSync(source).isSymbolicLink()||!statSync(source).isFile())throw Error('Invalid release artifact');
  mkdirSync(directory,{recursive:true});
  if(lstatSync(directory).isSymbolicLink())throw Error('Refusing linked publication directory');
  const target=join(directory,name);
  if(existsSync(target)&&lstatSync(target).isSymbolicLink())throw Error('Refusing linked latest artifact');
  const pending=join(directory,`${name}.pending-${randomUUID()}`),hash=expectedSha256??await sha256(source);
  try{
    copyFileSync(source,pending,1); // COPYFILE_EXCL: never follow/overwrite a pre-existing staging name.
    if(await sha256(pending)!==hash)throw Error('Publication copy SHA-256 mismatch');
    renameSync(pending,target);
    if(await sha256(target)!==hash)throw Error('Published artifact SHA-256 mismatch');
    return {file:name,sha256:hash,size:statSync(target).size};
  }finally{if(existsSync(pending))rmSync(pending);}
}
export function taggedSource(root,version){
  if(!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version))throw Error('Invalid release version');
  const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
  const tag='v'+version;
  if(git('cat-file','-t','refs/tags/'+tag)!=='tag')throw Error('An immutable annotated release tag is required');
  const commit=git('rev-parse','refs/tags/'+tag+'^{commit}');
  if(git('rev-parse','HEAD')!==commit)throw Error('Release tag does not match the current checkout');
  git('diff','--quiet',commit,'--');
  return {tag,commit};
}
export async function canonicalAssetManifest(root){
  const names=[...new Set(execFileSync('git',['ls-files','-z','--cached','--others','--exclude-standard','--','assets','art','art-source','content'],{cwd:root,encoding:'utf8'}).split('\0').filter(Boolean))].sort();
  const files=[];
  for(const name of names){
    const file=resolve(root,...name.split('/'));
    if(!file.startsWith(resolve(root)+sep)||lstatSync(file).isSymbolicLink()||!statSync(file).isFile())throw Error('Invalid canonical asset');
    files.push({path:name,size:statSync(file).size,sha256:await sha256(file)});
  }
  return {format:1,files};
}

const sourceRoots=new Set(['src','scripts','tests','content','docs','android','desktop-native','src-tauri','.githooks']);
const sourceRootFiles=new Set(['AGENTS.md','CHANGELOG.md','VERSION','README.md','LICENSE-MIT','LICENSE-APACHE','package.json','package-lock.json','index.html','vite.config.ts','vitest.pc.config.mjs','tsconfig.json','tsconfig.pc.json','.gitignore']);
export function isDeveloperSource(path){
  const parts=path.split('/');
  if(parts.length===1)return sourceRootFiles.has(path);
  return sourceRoots.has(parts[0])&&!parts.some(p=>['build','target','node_modules','.gradle','.toolchains'].includes(p))
    &&!parts.includes('local.properties')&&!/\.(?:apk|exe|dll|keystore|log)$/i.test(path);
}
export async function prepareDeveloperSource(root,destination,provenance){
  const out=resolve(destination),allowed=resolve(root,'releases','latest','source');
  if(out!==allowed)throw Error('Unexpected developer source staging location');
  mkdirSync(dirname(out),{recursive:true});
  if(realpathSync(dirname(out)).toLowerCase()!==dirname(out).toLowerCase())throw Error('Linked developer source staging parent');
  if(existsSync(out)&&lstatSync(out).isSymbolicLink())throw Error('Linked developer source staging location');
  // Only remove this generated source staging tree, never a user checkout.
  rmSync(out,{recursive:true,force:true});mkdirSync(out,{recursive:true});
  const candidates=execFileSync('git',['ls-files','-z','--cached','--others','--exclude-standard'],{cwd:root,encoding:'utf8'}).split('\0').filter(isDeveloperSource);
  for(const name of [...new Set(candidates)]){
    const file=resolve(root,...name.split('/'));
    if(!file.startsWith(resolve(root)+sep)||!existsSync(file)||lstatSync(file).isSymbolicLink())throw Error('Invalid source file: '+name);
    const target=resolve(out,...name.split('/'));mkdirSync(dirname(target),{recursive:true});copyFileSync(file,target);
  }
  // Runtime assets are enough to build/play. Authoring media and the retained
  // 3D archive remain in canonical Git history, not redundantly in every setup.
  const firearmModels=new Set(Object.values(JSON.parse(readFileSync(join(root,'src/game/data/firearm-models.json'),'utf8'))).map(name=>'models/'+name));
  for(const file of plainTreeFiles(join(root,'assets'))){
    const name=relative(join(root,'assets'),file).split(sep).join('/');
    if(name.startsWith('models/')&&!/\.md$/i.test(name)&&!firearmModels.has(name))continue;
    const target=join(out,'assets',...name.split('/'));mkdirSync(dirname(target),{recursive:true});copyFileSync(file,target);
  }
  writeFileSync(join(out,'SOURCE-RELEASE.json'),JSON.stringify({product:'Banner of the Broken Cross',...provenance},null,2)+'\n');
  writeFileSync(join(out,'SOURCE-CONTENTS.md'),[
    '# Banner of the Broken Cross — optional developer source','',
    'This folder contains game, engine, desktop and Android code, build configuration, tests and runtime sprite/audio/environment assets.',
    'Install Node.js, then run `npm ci` and `npm run build` here. Windows/Android compilation also requires the documented SDKs.',
    'The original AI authoring media, archived Blender model library, private signing keys, tool caches and Git repository are not included.',
    'Artwork-generation/archive tests require the canonical repository. SOURCE-RELEASE.json identifies the release version/tag; the compact published release receipt binds its exact source commit and hashes. Restore the full repository from the single rolling source-history.bundle backup.',
    'This developer folder is deliberately preserved by upgrade/uninstall; it is not a user-save location.','',
  ].join('\n'));
  return treeManifest(out);
}
