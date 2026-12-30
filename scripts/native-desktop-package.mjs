import {cpSync,mkdirSync,readFileSync,writeFileSync,existsSync,readdirSync,renameSync,rmSync,statSync} from 'node:fs';
import {resolve,join} from 'node:path';import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
const root=resolve(import.meta.dirname,'..'),out=join(root,'desktop-native/build/runtime'),app=join(out,'resources/app');
execFileSync(process.execPath,[join(root,'scripts/native-presenter-build.mjs')],{cwd:root,stdio:'inherit'});
// This is a disposable build output, never an installed runtime or user profile.
if(out!==join(root,'desktop-native','build','runtime'))throw new Error('Unsafe native output cleanup');
rmSync(out,{recursive:true,force:true});
mkdirSync(app,{recursive:true});cpSync(join(root,'node_modules/electron/dist'),out,{recursive:true});
renameSync(join(out,'electron.exe'),join(out,'broken-cross-native.exe'));
for(const file of ['main.cjs','preload.cjs','migration.cjs','keys.cjs','instance.cjs'])cpSync(join(root,'desktop-native',file),join(app,file));
cpSync(join(root,'desktop-native/build/presenter.dll'),join(app,'presenter.dll'));
cpSync(join(root,'src-tauri/icons/icon.ico'),join(app,'icon.ico'));
cpSync(join(root,'dist'),join(app,'dist'),{recursive:true,preserveTimestamps:true});
const version=JSON.parse(readFileSync(join(root,'package.json'))).version;
writeFileSync(join(app,'package.json'),JSON.stringify({name:'broken-cross-native',productName:'Banner of the Broken Cross',version,main:'main.cjs',private:true},null,2));
// Ship runtime dependencies only, not Electron/Vite/Playwright development packages.
const copied=new Set();function module(name){if(copied.has(name))return;copied.add(name);const src=join(root,'node_modules',name),dest=join(app,'node_modules',name);
  if(!existsSync(src))throw new Error(`Missing native runtime dependency: ${name}`);
  const pkg=JSON.parse(readFileSync(join(src,'package.json')));cpSync(src,dest,{recursive:true,filter:file=>{
    const relative=file.slice(src.length).replaceAll('\\','/');return !/^\/(?:test|tests|doc|docs|vendor|\.github)(?:\/|$)/.test(relative)&&(!relative.startsWith('/src/')||name==='koffi'&&(statSync(file).isDirectory()||/\.(?:cjs|js|json)$/.test(relative)))&&(!relative.startsWith('/prebuilds/')||relative.startsWith('/prebuilds/win32-x64'));
  }});
  for(const dep of Object.keys(pkg.dependencies??{}))module(dep);
}
module('koffi');module('@koromix/koffi-win32-x64');module('classic-level');
const packagedRequire=createRequire(join(app,'package.json'));packagedRequire('koffi');packagedRequire('classic-level');
// Check every FFI declaration without opening a game window. Koffi rejects C
// array parameters, even though the native compiler silently decays them.
const koffi=packagedRequire('koffi'),nativeLibrary=koffi.load(join(app,'presenter.dll'));
const mainSource=readFileSync(join(app,'main.cjs'),'utf8');
for(const match of mainSource.matchAll(/\['[a-zA-Z]+','([^']*presenter_[^']*)'\]/g))nativeLibrary.func(match[1]);
nativeLibrary.func('presenter_pad','int',['int',koffi.out(koffi.pointer(koffi.array('int32_t',8)))]);
nativeLibrary.unload();
const runtimeCredits=[...copied].map(name=>{const p=join(root,'node_modules',name),pkg=JSON.parse(readFileSync(join(p,'package.json')));const files=readdirSync(p).filter(n=>/^licen[cs]e|^copying|^notice/i.test(n));return `${name}@${pkg.version} — ${pkg.license}\n`+files.map(n=>readFileSync(join(p,n),'utf8')).join('\n');}).join('\n\n');
writeFileSync(join(out,'NATIVE-RUNTIME-LICENSES.txt'),`Electron ${JSON.parse(readFileSync(join(root,'node_modules/electron/package.json'))).version}: see LICENSE and LICENSES.chromium.html alongside this file.\n\n${runtimeCredits}`);
writeFileSync(join(out,'native-version.json'),JSON.stringify({version,renderer:'D3D11 shared texture + DXGI HWND swapchain',runtime:'Electron 44.7.0',modules:[...copied]},null,2));
console.log(`Native desktop v${version} packaged in ${out}`);
