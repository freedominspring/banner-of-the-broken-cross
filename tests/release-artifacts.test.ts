import {describe,it,expect} from 'vitest';
import {clearGeneratedFiles,latestNames,sha256,verifiedLatestCopy,treeManifest,isDeveloperSource} from '../scripts/release-artifacts.mjs';
const {existsSync,mkdtempSync,mkdirSync,writeFileSync,readFileSync,readdirSync,rmSync}=await import('node:'+'fs') as any;
const {tmpdir}=await import('node:'+'os') as any;
const {join,dirname,basename,resolve}=await import('node:'+'path') as any;
describe('latest-only release artifacts',()=>{
  it('publishes only Banner filenames and verifies both copies without touching other games',async()=>{
    const root=mkdtempSync(join(tmpdir(),'barbelo-publish-test-'));
    try{
      const source=join(root,'build.exe'),out=join(root,'OneDrive-game');mkdirSync(out);writeFileSync(source,'new Banner setup');
      writeFileSync(join(out,'OtherGame-Setup-latest.exe'),'keep other game');writeFileSync(join(out,latestNames.setup),'old Banner setup');
      await expect(verifiedLatestCopy(source,out,latestNames.setup,'0'.repeat(64))).rejects.toThrow('SHA-256 mismatch');
      expect(readFileSync(join(out,latestNames.setup),'utf8')).toBe('old Banner setup');
      const receipt=await verifiedLatestCopy(source,out,latestNames.setup,await sha256(source));
      expect(receipt.sha256).toBe(await sha256(source));expect(await sha256(join(out,latestNames.setup))).toBe(receipt.sha256);
      expect(readFileSync(join(out,'OtherGame-Setup-latest.exe'),'utf8')).toBe('keep other game');
      expect(readdirSync(out).some((n:string)=>n.includes('.pending-'))).toBe(false);
      await expect(verifiedLatestCopy(source,out,'OtherGame-Setup-latest.exe')).rejects.toThrow('Banner');
      const manifest=await treeManifest(out);expect(manifest.files).toHaveLength(2);expect(manifest.files.every((f:any)=>/^[a-f0-9]{64}$/.test(f.sha256))).toBe(true);
    }finally{
      if(dirname(resolve(root))!==resolve(tmpdir())||!basename(root).startsWith('barbelo-publish-test-'))throw Error('Unsafe test cleanup');
      rmSync(root,{recursive:true,force:true});
    }
  });
  it('verifies legacy Setup and ZIP update inputs before launching any installer',async()=>{
    const {verifiedUpdateSetup}=await import('../scripts/'+'windows-update.mjs');
    const root=mkdtempSync(join(tmpdir(),'barbelo-publish-test-'));
    try{
      const legacy=join(root,latestNames.setup);
      writeFileSync(legacy,'legacy fixture installer');
      const legacyResult=await verifiedUpdateSetup(root,{setup:{file:latestNames.setup,sha256:await sha256(legacy)}},[]);
      expect(legacyResult).toEqual({installer:legacy,upgradeArgs:['/S','/MODE=upgrade']});
      if(process.platform!=='win32'||!root.toLowerCase().startsWith('d:'))return;
      const archive=join(root,latestNames.zip),directory=join(root,'extracted'),installer=join(directory,latestNames.setup);
      mkdirSync(directory);
      writeFileSync(archive,'fixture bytes bound by the Setup ZIP receipt');
      writeFileSync(installer,'qualified fixture installer');
      const receipt={setup:{file:latestNames.zip,sha256:await sha256(archive)},setupInstallerSha256:await sha256(installer)};
      expect(await verifiedUpdateSetup(root,receipt,['--setup-dir',directory])).toEqual({
        installer,upgradeArgs:['/S','/MODE=upgrade','/SOURCE=0'],
      });
      await expect(verifiedUpdateSetup(root,receipt,[])).rejects.toThrow('--setup-dir');
      writeFileSync(installer,'different installer');
      await expect(verifiedUpdateSetup(root,receipt,['--setup-dir',directory])).rejects.toThrow('installer SHA-256');
      writeFileSync(archive,'different ZIP');
      await expect(verifiedUpdateSetup(root,receipt,['--setup-dir',directory])).rejects.toThrow('release SHA-256');
    }finally{
      if(dirname(resolve(root))!==resolve(tmpdir())||!basename(root).startsWith('barbelo-publish-test-'))throw Error('Unsafe test cleanup');
      rmSync(root,{recursive:true,force:true});
    }
  });
  it('excludes private keys, packages, caches and authoring duplicates from optional source',()=>{
    for(const name of ['src/game/client.ts','scripts/windows-release.mjs','android/app/src/main/AndroidManifest.xml','desktop-native/main.cjs','src-tauri/windows/installer.nsi.hbs','package.json'])expect(isDeveloperSource(name)).toBe(true);
    for(const name of ['0','backups/android-signing/signing.json','art/characters/model.blend','art-source/a.png','src-tauri/target/release/app.exe','android/local.properties','android/app/build/intermediates/secret','desktop-native/build/runtime/a.dll','releases/v0.26.0/x.apk'])expect(isDeveloperSource(name)).toBe(false);
  });
  it('clears only unchanged, fully enumerated generated staging files',async()=>{
    const root=mkdtempSync(join(tmpdir(),'barbelo-publish-test-')),out=join(root,'releases','.staging','current');
    try{
      mkdirSync(join(out,'nested'),{recursive:true});writeFileSync(join(out,'a.txt'),'original');writeFileSync(join(out,'nested','b.txt'),'second');
      const manifest=await treeManifest(out);writeFileSync(join(out,'personal.txt'),'keep unexpected');
      await expect(clearGeneratedFiles(root,out,manifest)).rejects.toThrow('Unexpected staging');expect(existsSync(join(out,'a.txt'))).toBe(true);
      rmSync(join(out,'personal.txt'));writeFileSync(join(out,'a.txt'),'changed');
      await expect(clearGeneratedFiles(root,out,manifest)).rejects.toThrow('Changed staging');expect(existsSync(join(out,'nested','b.txt'))).toBe(true);
      writeFileSync(join(out,'a.txt'),'original');expect(await clearGeneratedFiles(root,out,manifest)).toBe(2);expect(existsSync(out)).toBe(false);
      await expect(clearGeneratedFiles(root,root,manifest)).rejects.toThrow('Unsafe generated');
    }finally{
      if(dirname(resolve(root))!==resolve(tmpdir())||!basename(root).startsWith('barbelo-publish-test-'))throw Error('Unsafe test cleanup');
      rmSync(root,{recursive:true,force:true});
    }
  });
});
