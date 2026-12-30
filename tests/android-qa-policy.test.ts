import {describe,expect,it} from 'vitest';
import {deferredAndroidQa,validateAndroidQa} from '../scripts/android-qa-policy.mjs';
const apk='a'.repeat(64),html='b'.repeat(64);
describe('explicit version-scoped Android QA exceptions',()=>{
  it('records v0.26.2 as untested, never a runtime pass',()=>{
    const receipt=deferredAndroidQa('0.26.2',apk,html);
    expect(receipt).toMatchObject({passed:false,status:'deferred-by-user',checks:[],emulatorVerified:false,physicalDeviceTested:false,
      unchangedRuntimeBaseline:'v0.26.1',authorizationDate:'2026-10-14',apkSha256:apk,sharedIndexSha256:html});
    expect(validateAndroidQa(receipt,'0.26.2')).toBe('deferred-by-user');
  });
  it('retains the earlier separate v0.25.0 authorization',()=>expect(validateAndroidQa(deferredAndroidQa('0.25.0',apk,html),'0.25.0')).toBe('deferred-by-user'));
  it('records the new personal v0.27.1 decision without pretending runtime is unchanged or tested',()=>{
    const receipt=deferredAndroidQa('0.27.1',apk,html);
    expect(receipt).toMatchObject({passed:false,checks:[],emulatorVerified:false,physicalDeviceTested:false,authorizationDate:'2026-10-17'});
    expect(receipt).not.toHaveProperty('unchangedRuntimeBaseline');
    expect(validateAndroidQa(receipt,'0.27.1')).toBe('deferred-by-user');
    expect(()=>deferredAndroidQa('0.27.2',apk,html)).toThrow('not authorized');
  });
  it.each(['0.26.0','0.26.1','0.26.3','0.27.0','1.0.0'])('never carries the exception into %s',version=>expect(()=>deferredAndroidQa(version,apk,html)).toThrow('not authorized'));
  it('rejects invented runtime verification or changed authorization',()=>{
    for(const patch of [{passed:true},{emulatorVerified:true},{physicalDeviceTested:true},{checks:['fake']},{reason:'low RAM'},{unchangedRuntimeBaseline:'v0.25.0'}])
      expect(()=>validateAndroidQa({...deferredAndroidQa('0.26.2',apk,html),...patch},'0.26.2')).toThrow('Invalid explicit');
  });
  it('rejects stale/missing QA and malformed hash receipts',()=>{
    expect(()=>validateAndroidQa(deferredAndroidQa('0.26.2',apk,html),'0.26.3')).toThrow('version mismatch');
    expect(()=>deferredAndroidQa('0.26.2','bad',html)).toThrow('artifact hash');
    expect(()=>validateAndroidQa({version:'0.26.3',passed:false,errors:[],apkSha256:apk,sharedIndexSha256:html},'0.26.3')).toThrow('runtime QA');
  });
  it('still accepts genuinely successful normal QA on later releases',()=>expect(validateAndroidQa({version:'0.26.3',passed:true,errors:[],apkSha256:apk,sharedIndexSha256:html},'0.26.3')).toBe('passed'));
});
