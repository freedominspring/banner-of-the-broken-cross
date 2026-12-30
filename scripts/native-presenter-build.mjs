import { execFileSync } from 'node:child_process';
import { mkdirSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
const root=resolve(import.meta.dirname,'..'),out=join(root,'desktop-native','build');
if(process.platform!=='win32') throw new Error('Native Direct3D presenter requires Windows.');
const vc=process.env.BANNER_VCVARS64??'C:\\Program Files (x86)\\Microsoft Visual Studio\\2022\\BuildTools\\VC\\Auxiliary\\Build\\vcvars64.bat';
if(!existsSync(vc)) throw new Error('MSVC C++ build tools are required.');
mkdirSync(out,{recursive:true});
execFileSync(process.env.ComSpec??'cmd.exe',['/d','/s','/c',`""${vc}" && cl /nologo /utf-8 /std:c++17 /O2 /EHsc /LD /MT "${join(root,'desktop-native','presenter.cpp')}" /link /OUT:presenter.dll d3d11.lib dxgi.lib d3dcompiler.lib user32.lib xinput.lib"`],{cwd:out,stdio:'inherit',windowsVerbatimArguments:true});
