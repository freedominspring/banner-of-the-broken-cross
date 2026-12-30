// Exact primary keys only: never silently patch a separate copy.
import {execFileSync} from 'node:child_process';
const product='Banner of the Broken Cross';
export const primaryComponentKey=`HKCU\\Software\\Barbelo Horde\\${product}`;
const desktopKeys=[
  `HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${product}`,
  `HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${product}`,
  `HKLM\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${product}`,
];
export function registryValue(text,name){return text.match(new RegExp(`^\\s*${name}\\s+REG_SZ\\s+(.*)$`,'mi'))?.[1]?.trim().replace(/^"|"$/g,'')??null;}
const query=key=>{try{return execFileSync('reg.exe',['query',key],{encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','ignore']});}catch{return '';}};
export function installedPrimary(queryKey=query){
  let desktop=null;
  for(const key of desktopKeys){const text=queryKey(key),version=registryValue(text,'DisplayVersion');if(version){desktop={version,installLocation:registryValue(text,'InstallLocation'),key};break;}}
  const component=queryKey(primaryComponentKey),root=registryValue(component,'InstallDir'),version=registryValue(component,'BrowserVersion');
  return {desktop,browser:root?{version,installRoot:root,key:primaryComponentKey}:null};
}
