import {describe,it,expect} from 'vitest';
const {createRequire}=await import('node:'+'module') as {createRequire(url:string):(name:string)=>any};
const {mkdtempSync,mkdirSync,writeFileSync,rmSync}=await import('node:'+'fs') as any;
const {tmpdir}=await import('node:'+'os') as any;
const {join,dirname,basename,resolve}=await import('node:'+'path') as any;
const {readInstance,instanceStorage}=createRequire(import.meta.url)('../desktop-native/instance.cjs');
describe('independent desktop installations',()=>{
  it('keeps the primary save path and isolates secondary profiles',()=>{
    expect(instanceStorage('LOCAL','primary')).toBe(join('LOCAL','com.barbelo.horde','NativeDesktop'));
    expect(instanceStorage('LOCAL','copy-123')).toBe(join('LOCAL','com.barbelo.horde','Instances','copy-123','NativeDesktop'));
    for(const id of ['../primary','C:/data','', 'a'.repeat(65)])expect(()=>instanceStorage('LOCAL',id)).toThrow();
  });
  it('reads only the installation marker and never falls back to primary on corruption',()=>{
    const root=mkdtempSync(join(tmpdir(),'barbelo-instance-test-')),app=join(root,'native-runtime','resources','app');
    try{
      mkdirSync(app,{recursive:true});expect(readInstance(app)).toBe('primary');
      writeFileSync(join(root,'install-instance.json'),JSON.stringify({instanceId:'copy-123'}));expect(readInstance(app)).toBe('copy-123');
      for(const value of ['{}','not json',JSON.stringify({instanceId:'../primary'}),' '.repeat(4097)]){
        writeFileSync(join(root,'install-instance.json'),value);expect(()=>readInstance(app)).toThrow();
      }
    }finally{
      if(dirname(resolve(root))!==resolve(tmpdir())||!basename(root).startsWith('barbelo-instance-test-'))throw new Error('Unsafe test cleanup');
      rmSync(root,{recursive:true,force:true});
    }
  });
});
