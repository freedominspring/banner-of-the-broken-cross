import { beforeAll, describe, expect, it } from 'vitest';
import {writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,dirname,basename} from 'node:path';
import {execFileSync} from 'node:child_process';
const tags: [string,number,boolean][]=[
  ...Array.from({length:16},(_,i)=>[`CLOUD_${i.toString(16).toUpperCase()}`,0x9000001a+i*0x1000,true] as [string,number,boolean]),
  ['symbolic link',0xa000000c,false],['junction/mount point',0xa0000003,false],
  ['unknown non-surrogate tag',0x80000099,false],['application execution link',0x8000001b,false],
  ['cloud-shaped name surrogate',0xb000001a,false],['unknown cloud-family variant',0x9001001a,false],
  ['zero',0,false],['all bits',0xffffffff,false],
];
describe.skipIf(process.platform!=='win32')('compiled installer cloud tag policy',()=>{
  let actual:boolean[];
  beforeAll(()=>{
    const sandbox=mkdtempSync(join(tmpdir(),'banner-cloud-compiled-test-'));
    try {
      const test=join(sandbox,'TagTest.cs'),exe=join(sandbox,'TagTest.exe');
      writeFileSync(test,'using System; public static class TagTest { public static void Main() { '+tags.map(([,tag])=>`Console.WriteLine(BannerOwnership.IsCloudTag(${tag}u));`).join('\n')+' } }');
      execFileSync(join(process.env.SystemRoot!,'Microsoft.NET/Framework64/v4.0.30319/csc.exe'),['/nologo','/target:exe','/main:TagTest',`/out:${exe}`,'/reference:System.Web.Extensions.dll',resolve('scripts/install-ownership.cs'),test],{windowsHide:true,timeout:30000});
      actual=execFileSync(exe,[],{encoding:'utf8',windowsHide:true,timeout:30000}).trim().split(/\r?\n/).map(v=>v==='True');
      expect(actual).toHaveLength(tags.length);
    }finally{
      if(dirname(resolve(sandbox))!==resolve(tmpdir())||!basename(sandbox).startsWith('banner-cloud-compiled-test-'))throw Error('Unsafe fixture cleanup');
      rmSync(sandbox,{recursive:true,force:true});
    }
  });
  it.each(tags)('classifies %s using the actual compiled production function',(name,_tag,allowed)=>expect(actual[tags.findIndex(t=>t[0]===name)]).toBe(allowed));
});
