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
module.exports={decodeStorage,decodeEntry,readLegacy};
