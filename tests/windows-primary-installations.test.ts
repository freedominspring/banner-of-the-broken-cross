import {describe,it,expect} from 'vitest';
import {installedPrimary,registryValue,primaryComponentKey} from '../scripts/windows-installations.mjs';
describe('primary-only installed-copy updates',()=>{
  it('queries exact keys instead of scanning other installations',()=>{
    const called:string[]=[];
    const result=installedPrimary((key:string)=>{
      called.push(key);
      if(key===primaryComponentKey)return '    InstallDir    REG_SZ    C:\\Game Components\n    BrowserVersion    REG_SZ    0.25.0';
      if(key==='HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Banner of the Broken Cross')return '    DisplayVersion    REG_SZ    0.25.0\n    InstallLocation    REG_SZ    "C:\\Primary Game"';
      return '    DisplayVersion    REG_SZ    99.0.0';
    });
    expect(result.desktop?.version).toBe('0.25.0');expect(result.desktop?.installLocation).toBe('C:\\Primary Game');
    expect(result.browser?.installRoot).toBe('C:\\Game Components');expect(called).toHaveLength(2);
    expect(called.some(key=>key.includes('copy-'))).toBe(false);
  });
  it('handles absent/legacy keys and strips only surrounding path quotes',()=>{
    expect(installedPrimary(()=>'' )).toEqual({desktop:null,browser:null});
    expect(registryValue('    InstallDir    REG_SZ    "C:\\Game Components"','InstallDir')).toBe('C:\\Game Components');
    expect(registryValue('    Other    REG_SZ    1','DisplayVersion')).toBeNull();
  });
});
