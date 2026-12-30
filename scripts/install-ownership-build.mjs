import {execFileSync} from 'node:child_process';
import {existsSync,mkdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
const root=resolve(import.meta.dirname,'..');
export function buildOwnershipHelper(platform='anycpu') {
  if(process.platform!=='win32')throw Error('The ownership helper requires Windows .NET Framework.');
  if(!['anycpu','x86'].includes(platform))throw Error('Unsupported helper platform');
  const compiler=join(process.env.SystemRoot,'Microsoft.NET/Framework64/v4.0.30319/csc.exe');
  if(!existsSync(compiler))throw Error('Windows .NET Framework C# compiler is missing.');
  const output=join(root,'desktop-native/build',`install-ownership${platform==='x86'?'-x86':''}.exe`);
  mkdirSync(join(root,'desktop-native/build'),{recursive:true});
  execFileSync(compiler,['/nologo','/optimize+','/target:exe',`/platform:${platform}`,`/out:${output}`,
    '/reference:System.Web.Extensions.dll',join(root,'scripts/install-ownership.cs')],{cwd:root,stdio:'inherit',windowsHide:true});
  return output;
}
export function buildBrowserLauncher() {
  const compiler=join(process.env.SystemRoot,'Microsoft.NET/Framework64/v4.0.30319/csc.exe');
  const output=join(root,'desktop-native/build/start-browser.exe');mkdirSync(join(root,'desktop-native/build'),{recursive:true});
  execFileSync(compiler,['/nologo','/optimize+','/target:exe','/platform:anycpu','/main:BannerBrowser',`/out:${output}`,
    '/reference:System.Web.Extensions.dll',join(root,'scripts/install-ownership.cs'),join(root,'scripts/windows-browser/start-browser.cs')],{cwd:root,stdio:'inherit',windowsHide:true});
  return output;
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(import.meta.filename))console.log(buildOwnershipHelper());
