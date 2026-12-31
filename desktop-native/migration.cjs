const {ClassicLevel}=require('classic-level');
const fs=require('node:fs');const path=require('node:path');const crypto=require('node:crypto');
function decodeStorage(value){
  if(!value?.length)throw new Error('Empty Chromium storage value');
  if(value[0]===1)return value.subarray(1).toString('latin1');
  if(value[0]===0)return value.subarray(1).toString('utf16le');
  throw new Error('Unknown Chromium storage encoding');
}
function decodeEntry(key,value){
  if(key[0]!==95)return null;const split=key.indexOf(0);if(split<0)return null;
  const origin=key.subarray(1,split).toString();if(!/^https?:\/\/tauri\.localhost$/.test(origin))return null;
  const name=decodeStorage(key.subarray(split+1));if(!name.startsWith('barbelo.'))return null;
  return [name,decodeStorage(value)];
}
function hashes(folder){return Object.fromEntries(fs.readdirSync(folder).filter(n=>fs.statSync(path.join(folder,n)).isFile()&&n!=='LOCK').map(n=>[n,crypto.createHash('sha256').update(fs.readFileSync(path.join(folder,n))).digest('hex')]));}
async function readLegacy(legacyFolder,backupFolder){
  const receipt=path.join(backupFolder,'legacy-localstorage.json');
  if(fs.existsSync(receipt))return JSON.parse(fs.readFileSync(receipt,'utf8')).entries;
  if(!fs.existsSync(path.join(legacyFolder,'CURRENT')))return {};
  fs.mkdirSync(backupFolder,{recursive:true});const snapshot=fs.mkdtempSync(path.join(backupFolder,'snapshot-'));
  const before=hashes(legacyFolder);fs.cpSync(legacyFolder,snapshot,{recursive:true});
  if(JSON.stringify(before)!==JSON.stringify(hashes(legacyFolder)))throw new Error('Legacy game storage changed during migration; close the old game and retry.');
  const db=new ClassicLevel(snapshot,{keyEncoding:'buffer',valueEncoding:'buffer',createIfMissing:false});const entries={};
  try {await db.open();for await(const [key,value]of db.iterator()){const entry=decodeEntry(key,value);if(entry)entries[entry[0]]=entry[1];}}
  finally {await db.close();}
  // One recoverable migration receipt; original WebView2 data is never opened/written.
  fs.writeFileSync(receipt,JSON.stringify({source:'WebView2 local storage',entries,hashes:before},null,2),{flag:'wx'});
  fs.rmSync(snapshot,{recursive:true,force:true});return entries;
}
// The native bridge accepts only the game's portable save format. Recheck
// canonical base64, object shape and the checksum used by game/meta/save.ts.
function validProfileCode(code) {
  if(typeof code!=='string'||code.length>16*1024*1024)return false;
  const match=/^BARBELO1\.([0-9a-z]{1,7})\.([a-zA-Z0-9+/]+={0,2})$/.exec(code);
  if(!match)return false;
  const json=Buffer.from(match[2],'base64').toString('utf8');
  if(Buffer.from(json,'utf8').toString('base64')!==match[2])return false;
  let hash=0x811c9dc5;
  for(let i=0;i<json.length;i++)hash=Math.imul(hash^json.charCodeAt(i),0x01000193)>>>0;
  if(hash.toString(36)!==match[1])return false;
  try{const raw=JSON.parse(json);return !!raw&&typeof raw==='object'&&!Array.isArray(raw);}
  catch{return false;}
}
async function exportProfileFile(code,dialog) {
  if(!validProfileCode(code))throw new Error('Invalid Banner profile code.');
  const result=await dialog.showSaveDialog({
    title:'Export Banner profile to a new text file',
    defaultPath:'Banner-profile-'+new Date().toISOString().replace(/[:.]/g,'-')+'.txt',
    filters:[{name:'Text file',extensions:['txt']}],
  });
  if(result.canceled)return false;
  const file=result.filePath;
  if(!file||!path.isAbsolute(file)||path.extname(file).toLowerCase()!=='.txt'
    ||file.slice(path.parse(file).root.length).includes(':')
    ||/^(con|prn|aux|nul|com[1-9]|lpt[1-9]) *\./i.test(path.basename(file)))
    throw new Error('Choose a new .txt file for the profile.');
  try {
    // Never truncate an older backup or follow an existing link. The native
    // picker alone supplies the path, never an IPC argument from the renderer.
    await fs.promises.writeFile(file,code,{flag:'wx',encoding:'utf8',flush:true});
    return true;
  } catch(error) {
    throw new Error(error.code==='EEXIST'?'Choose a new file to preserve the existing backup.':'Profile export failed. Check available space and folder permissions.');
  }
}
// This self-contained function executes inside the trusted game page.
async function saveBeforeClose() {
  if((await window.__game?.stop?.())===false)return false;
  if((await window.__hub?.saveBeforeExit?.())===false)return false;
  await window.__hub?.close?.();
  return true;
}
module.exports={decodeStorage,decodeEntry,readLegacy,exportProfileFile,saveBeforeClose};
