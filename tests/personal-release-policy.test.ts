import {describe,it,expect} from 'vitest';
import {deferredPersonalQa,validatePersonalQa,type PersonalQaBindings} from '../scripts/personal-release-policy.mjs';
const bindings=Object.fromEntries(['setupSha256','apkSha256','sharedIndexSha256','nativeMainSha256','voiceManifestSha256'].map(key=>[key,'a'.repeat(64)])) as PersonalQaBindings;
describe('exact personal v0.27.1 release instruction',()=>{
  it('records tests as deferred and false, bound to all actual package/runtime hashes',()=>{
    const receipt=deferredPersonalQa('0.27.1',bindings);
    expect(receipt).toMatchObject({passed:false,status:'deferred-by-user',checks:[],personalUseOnly:true,...bindings});
    expect(validatePersonalQa(receipt,'0.27.1',bindings)).toEqual(receipt);
  });
  it.each(['0.27.0','0.27.2','1.0.0'])('does not waive tests for %s',version=>expect(()=>deferredPersonalQa(version,bindings)).toThrow('not authorized'));
  it('refuses missing or stale bindings and altered approval claims',()=>{
    expect(()=>deferredPersonalQa('0.27.1',{})).toThrow('binding');
    const receipt=deferredPersonalQa('0.27.1',bindings);
    expect(()=>validatePersonalQa({...receipt,passed:true},'0.27.1',bindings)).toThrow('stale or altered');
    expect(()=>validatePersonalQa(receipt,'0.27.1',{...bindings,apkSha256:'b'.repeat(64)})).toThrow('stale or altered');
  });
});
