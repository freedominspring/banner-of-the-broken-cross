// Read-only legacy package review, not adoption of arbitrary installed bytes.
// Only v0.25.0 is reviewed here; later installs carry owned-file receipts.
import {execFileSync} from 'node:child_process';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {basename,dirname,join,resolve} from 'node:path';
import {sha256,treeManifest} from './release-artifacts.mjs';
const root=resolve(import.meta.dirname,'..'),oldVersion='0.25.0',release=join(root,'releases','v'+oldVersion);
const archived=JSON.parse(readFileSync(join(release,'backup-manifest.json'),'utf8'));
const sourceCommit=execFileSync('git',['rev-parse','refs/tags/v'+oldVersion+'^{commit}'],{cwd:root,encoding:'utf8'}).trim();
if(archived.sourceCommit!==sourceCommit||archived.version!=='v'+oldVersion)throw Error('Legacy release/tag provenance mismatch');
const installer=join(release,'desktop','desktop-version-installer.exe');
const expected=archived.files.find(file=>file.path==='desktop/desktop-version-installer.exe');
if(!expected||await sha256(installer)!==expected.sha256)throw Error('Legacy desktop installer hash mismatch');
const sevenZip='C:/Program Files/7-Zip/7z.exe';
if(!existsSync(sevenZip))throw Error('7-Zip is required for read-only legacy NSIS extraction');
const listing=execFileSync(sevenZip,['l','-slt',installer],{encoding:'utf8',windowsHide:true,maxBuffer:8*1024*1024});
const paths=listing.split(/\r?\n/).filter(line=>line.startsWith('Path = ')).slice(1).map(line=>line.slice(7).replaceAll('\\','/'));
for(const path of paths)if(path.startsWith('/')||path.includes(':')||path.split('/').some(part=>part==='..'||part==='.')||!/^\$PLUGINSDIR\/|^barbelo-horde\.exe$|^native-runtime\//.test(path))throw Error('Unexpected legacy archive member: '+path);
const tempParent='D:/Codex-Game-Checks';mkdirSync(tempParent,{recursive:true});
const scratch=mkdtempSync(join(tempParent,'Banner-legacy-v025-'));
try{
  execFileSync(sevenZip,['x','-y','-o'+scratch,installer,'-xr!$PLUGINSDIR'],{windowsHide:true,stdio:'ignore'});
  const desktop=await treeManifest(scratch),browser=await treeManifest(join(release,'browser'));
  const out=join(root,'scripts','release-data');mkdirSync(out,{recursive:true});
  for(const [component,data] of [['desktop',desktop],['browser',browser]]){
    writeFileSync(join(out,'legacy-v'+oldVersion+'-'+component+'.json'),JSON.stringify({format:1,product:'Banner of the Broken Cross',component,
      version:oldVersion,sourceCommit,packageSha256:component==='desktop'?expected.sha256:null,files:data.files},null,2)+'\n');
    console.log(`Reviewed legacy ${component}: ${data.files.length} expected hashes; source ${sourceCommit}. No installed files were adopted.`);
  }
}finally{
  if(dirname(resolve(scratch)).toLowerCase()!==resolve(tempParent).toLowerCase()||!basename(scratch).startsWith('Banner-legacy-v025-'))throw Error('Unsafe legacy extraction cleanup');
  rmSync(scratch,{recursive:true,force:true});
}
