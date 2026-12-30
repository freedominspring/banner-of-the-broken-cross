import { describe, expect, it } from 'vitest';
import { decodeModel, sampleClip, skinPalette, mixPose, modelMatrix, skinnedPoint, motionBlend, motionLibrary, modelAction, type ClipLibrary } from '../src/engine/render/models';
import { LOOKS } from '../src/engine/render/sprites';
import { ENEMIES } from '../src/game/data/enemies';
import { HERO_IDS, HEROES } from '../src/game/data/heroes';
import { strikePhase, playerModelMotion, enemyModelMotion } from '../src/game/render/model-motion';
import { Sim } from '../src/game/sim';
import { emptyCommand } from '../src/game/types';
import { WEAPONS } from '../src/game/data/weapons';
const { readFileSync, existsSync } = await import('node:' + 'fs') as { readFileSync(f: string, enc?: string): any; existsSync(f: string): boolean };
const { createHash } = await import('node:' + 'crypto') as { createHash(algorithm:string): { update(data:any): any; digest(encoding:string):string } };
const root = 'assets/models/';
const manifest = JSON.parse(readFileSync(root + 'manifest.json', 'utf8'));
const mesh = (id: string) => { const b = readFileSync(root + id + '.b3d'); return decodeModel(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const libraries: Record<string, ClipLibrary> = Object.fromEntries(Object.entries<string>(manifest.clips).map(([k, f]) => [k, JSON.parse(readFileSync(root + f, 'utf8'))]));

describe('actual Blender character assets', () => {
  it('covers every hero, enemy, story actor, mask, hub resident and dream creature', () => {
    expect(manifest.generator).toContain('Blender'); expect(Object.keys(manifest.characters)).toHaveLength(90);
    for (const id of [...Object.keys(LOOKS), ...HERO_IDS, ...Object.keys(ENEMIES), 'orc_brute', 'leviathan', 'salome', 'nicanor', 'copyist', ...['hare','bull','owl','wolf','ram','serpent','raven','boar'].map(x => 'masked_eight_' + x)]) expect(manifest.characters[id], id).toBeTruthy();
    expect(existsSync('art/characters/banner-character-library.blend')).toBe(true);
    expect(manifest.artRevision).toBe('grounded-retro-1');
    expect(existsSync(root + manifest.texture)).toBe(true);
    expect(existsSync(root + 'MAKEHUMAN-CC0.md')).toBe(true);
  });
  for (const id of Object.keys({ ...manifest.characters, ...manifest.attachments })) it(`${id}: valid weighted mesh and bind skeleton`, () => {
    const a = mesh(id), meta = a.meta;
    expect(meta.bones.map(b => b.name)).toEqual(libraries[meta.clips].bones);
    expect(meta.vertices).toBeGreaterThan(id.startsWith('weapon_') ? 30 : id === 'sparrow' ? 6000 : 10000);
    expect(meta.vertexStride).toBe(56); expect(meta.artRevision).toBe('grounded-retro-1');
    expect(Math.abs((meta.bounds[0][0]+meta.bounds[1][0])/2),id+' exported at the origin, not its authoring-grid position').toBeLessThan(1);
    const view = new DataView(a.vertices.buffer,a.vertices.byteOffset,a.vertices.byteLength);
    let invalidUVs = 0;
    for(let i=0;i<meta.vertices;i++) for(const k of [48,52]) { const uv=view.getFloat32(i*56+k,true); if(!Number.isFinite(uv)||uv<0||uv>1)invalidUVs++; }
    expect(invalidUVs).toBe(0);
    expect(meta.vertices).toBeLessThan(id==='leviathan' ? 150000 : 100000);
    const pose = new Float32Array(meta.bones.flatMap(b => b.rest));
    const palette = skinPalette(meta, pose, new Float32Array(meta.bones.length * 16));
    for (let i = 0; i < palette.length; i++) expect(palette[i]).toBeCloseTo(i % 16 % 5 === 0 ? 1 : 0, 4);
  });
  for (const [id, lib] of Object.entries(libraries)) it(`${id}: complete interpolated action library`, () => {
    for (const name of ['idle','ready','run','idle_gun','ready_gun','run_gun','light1','light2','light3','light4','light5','attack','heavy','block','parry','hit','knockback','death','downed','dodge','finisher','cast','ranged','aim','charge','font','ability1','ability2','ultimate','swim','reach','talk','interact','repair','shoot','reload']) {
      const clip = lib.clips[name]; expect(clip, name).toBeTruthy(); expect(clip.frames).toBeGreaterThan(5);
      expect(clip.frames, name+' 60 Hz bake').toBe(Math.max(3,Math.round(clip.duration*60)+1));
      const pose = new Float32Array(lib.bones.length * 10); sampleClip(pose, clip, clip.duration * .41, lib.bones.length);
      expect([...pose].every(Number.isFinite)).toBe(true);
      for (let b = 0; b < lib.bones.length; b++) expect(Math.hypot(...pose.slice(b * 10 + 3, b * 10 + 7))).toBeCloseTo(1, 4);
    }
    const run = lib.clips.run, a = new Float32Array(lib.bones.length * 10), b = a.slice();
    sampleClip(a, run, 0, lib.bones.length); sampleClip(b, run, run.duration * .31, lib.bones.length);
    expect([...a]).not.toEqual([...b]);
  });
  it('gives the eight animal masks distinct geometry; hounds and leviathans have non-human skeletons', () => {
    expect(new Set(['hare','bull','owl','wolf','ram','serpent','raven','boar'].map(x => readFileSync(root + 'masked_eight_' + x + '.b3d').toString('base64'))).size).toBe(8);
    expect(mesh('gray_hound').meta.bones.some(b => b.name === 'front_L')).toBe(true);
    expect(mesh('leviathan').meta.bones.filter(b => b.name.startsWith('coil'))).toHaveLength(23);
    expect(mesh('leviathan').meta.bounds[1][2] - mesh('leviathan').meta.bounds[0][2]).toBeGreaterThan(70);
  });
  it('rejects truncated/corrupt binary payloads', () => {
    expect(() => decodeModel(new ArrayBuffer(3))).toThrow();
    expect(() => decodeModel(new ArrayBuffer(128))).toThrow();
  });
  it('rejects corrupt UV coordinates and keeps legacy 48-byte payloads readable', () => {
    const original=readFileSync(root+'christian.b3d');
    const bad=original.buffer.slice(original.byteOffset,original.byteOffset+original.byteLength),head=new DataView(bad),start=16+head.getUint32(8,true);
    head.setFloat32(start+48,NaN,true);expect(()=>decodeModel(bad)).toThrow('texture coordinates');
    const asset=mesh('christian'),oldMeta={...asset.meta};delete oldMeta.vertexStride;delete oldMeta.artRevision;
    const json=new TextEncoder().encode(JSON.stringify(oldMeta)),size=(json.length+3)&~3,count=oldMeta.vertices;
    const legacy=new ArrayBuffer(16+size+count*48),dv=new DataView(legacy),bytes=new Uint8Array(legacy);
    [0x31443342,1,size,count].forEach((v,i)=>dv.setUint32(i*4,v,true));bytes.fill(32,16,16+size);bytes.set(json,16);
    for(let i=0;i<count;i++)bytes.set(asset.vertices.subarray(i*56,i*56+48),16+size+i*48);
    expect(decodeModel(legacy).meta.vertexStride).toBe(48);
  });
  it('records the complete source provenance and five distinct rig families', () => {
    const art=JSON.parse(readFileSync(root+'art-manifest.json','utf8'));
    expect(art.characters).toBe(90);expect(art.attachments).toBe(14);expect(art.textureSize).toEqual([4096,4096]);
    expect(Object.keys(art.models)).toHaveLength(104);
    expect(new Set(Object.values<any>(art.models).map(m=>m.rig)).size).toBe(5);
    expect(createHash('sha256').update(readFileSync(art.generatedMaterial.path)).digest('hex')).toBe(art.generatedMaterial.sha256);
    expect(existsSync(art.generatedMaterial.specification)).toBe(true);
    for(const source of art.sources){expect(existsSync(source.path),source.path).toBe(true);expect(createHash('sha256').update(readFileSync(source.path)).digest('hex'),source.path).toBe(source.sha256);}
    for(const [id,entry] of Object.entries<any>({...manifest.characters,...manifest.attachments}))expect(art.models[id].triangles,id).toBe(entry.vertices/3);
  });
  it('weights visible mouth geometry to the speaking jaw on every humanoid identity',()=>{
    for(const [id,entry] of Object.entries<any>(manifest.characters)){
      if(entry.rig!=='humanoid')continue;
      const asset=mesh(id),jaw=asset.meta.bones.findIndex(b=>b.name==='jaw');let weighted=0;
      for(let at=0;at<asset.vertices.length;at+=56)for(let joint=0;joint<4;joint++)if(asset.vertices[at+28+joint]===jaw&&asset.vertices[at+32+joint]>0){weighted++;break;}
      expect(weighted,id).toBeGreaterThan(30);
    }
  });
  it('keeps anatomical faces visible when unarmed and preserves the cloth recolor channel',()=>{
    for(const [id,entry] of Object.entries<any>(manifest.characters)){
      if(entry.rig!=='humanoid')continue;
      const a=mesh(id),head=a.meta.bones.findIndex(b=>b.name==='head'),jaw=a.meta.bones.findIndex(b=>b.name==='jaw');let face=0,cloth=0;
      for(let at=0;at<a.vertices.length;at+=56){
        if(a.vertices[at+27]===255)cloth++;
        if(a.vertices[at+27]>=128&&(a.vertices[at+28]===head||a.vertices[at+28]===jaw))face++;
      }
      expect(face,id+' unarmed face').toBeGreaterThan(1000);expect(cloth,id+' earned cloth skin').toBeGreaterThan(100);
    }
  });
  it('retains both anatomical hands below the sleeve cuffs',()=>{
    for(const [id,entry] of Object.entries<any>(manifest.characters)){
      if(entry.rig!=='humanoid')continue;
      const a=mesh(id);
      for(const side of ['L','R']){
        const hand=a.meta.bones.findIndex(b=>b.name==='hand_'+side);let count=0;
        for(let at=0;at<a.vertices.length;at+=56)if(a.vertices[at+28]===hand&&a.vertices[at+27]>=128)count++;
        expect(count,id+' hand '+side).toBeGreaterThan(100);
      }
    }
  });
});

describe('3D motion and combat synchronization', () => {
  it('keeps blades along a neutral wrist, forward/down and above the floor in the relaxed guard', () => {
    for (const id of ['christian','wayward','bard','stone','natalie','aseel','amara','walter']) {
      const a=mesh(id),lib=libraries[a.meta.clips],n=a.meta.bones.length,pose=new Float32Array(n*10),palette=new Float32Array(n*16);
      const weapon=a.meta.bones.findIndex(b=>b.name==='weapon'),hand=a.meta.bones.findIndex(b=>b.name==='hand_R'),fore=a.meta.bones.findIndex(b=>b.name==='forearm_R');
      for (const phase of [0,.25,.5,.75,1]) {
        sampleClip(pose,lib.clips.idle,0,n,phase);skinPalette(a.meta,pose,palette);
        const m=modelMatrix(0,0,0,0,1),hilt=skinnedPoint([.52,.84,.07],palette,weapon,m),held=skinnedPoint([.52,.84,.07],palette,hand,m),tip=skinnedPoint([.52,id==='natalie'||id==='aseel'||id==='amara'||id==='walter'?1.58:1.95,.07],palette,weapon,m);
        expect(Math.hypot(...hilt.map((x,i)=>x-held[i])),id).toBeLessThan(.002);
        expect(tip[1],id+' ground clearance').toBeGreaterThan(.1);
        expect(tip[1],id+' low guard').toBeLessThan(hilt[1]);
        expect(tip[2],id+' forward blade').toBeGreaterThan(hilt[2]+.2);
        const rest=a.meta.bones[hand].rest, offset=hand*10;
        expect(Math.abs(rest.slice(3,7).reduce((d,q,i)=>d+q*pose[offset+3+i],0)),id+' neutral wrist').toBeCloseTo(1,4);
        expect(fore).toBeGreaterThan(0);
      }
    }
  });
  it('plants feet during weight transfer and completes each strike in a stable guard', () => {
    const a=mesh('christian'),lib=libraries[a.meta.clips],n=a.meta.bones.length,pose=new Float32Array(n*10),palette=new Float32Array(n*16),m=modelMatrix(0,0,0,0,1);
    for(const name of ['light1','light2','light3','light4','light5','heavy'])for(const phase of [0,.27,.38,.48,.65,1]) {
      sampleClip(pose,lib.clips[name],0,n,phase);skinPalette(a.meta,pose,palette);
      for(const [side,x] of [['L',-.17],['R',.17]] as const) {
        const joint=a.meta.bones.findIndex(b=>b.name==='foot_'+side),sole=skinnedPoint([x,.025,.08],palette,joint,m);
        expect(sole[1],`${name} ${side} at ${phase}`).toBeCloseTo(.025,3);
      }
    }
  });
  it('keeps the supporting palm on the same haft through two-handed guards and strikes', () => {
    const a=mesh('christian'),n=a.meta.bones.length,pose=new Float32Array(n*10),palette=new Float32Array(n*16),m=modelMatrix(0,0,0,0,1);
    const weapon=a.meta.bones.findIndex(b=>b.name==='weapon'),hand=a.meta.bones.findIndex(b=>b.name==='hand_L');
    for(const style of ['maul','staff','spear'])for(const name of ['idle','ready','light1','light2','light3','light4','light5','heavy'])for(const phase of [0,.27,.38,.48,.65,1]) {
      sampleClip(pose,libraries['humanoid-'+style].clips[name],0,n,phase);skinPalette(a.meta,pose,palette);
      const grip=skinnedPoint([.52,.70,.07],palette,weapon,m),palm=skinnedPoint([-.52,.86,.065],palette,hand,m);
      expect(Math.hypot(...grip.map((v,i)=>v-palm[i])),`${style} ${name} at ${phase}`).toBeLessThan(.025);
    }
  });
  it('uses equipped weapon styles and unarmed story motion without changing skeletons', () => {
    const meta=mesh('christian').meta;
    expect(motionLibrary(meta,{attachment:'weapon_maul'})).toBe('humanoid-maul');
    expect(motionLibrary(meta,{attachment:'weapon_spear'})).toBe('humanoid-spear');
    expect(motionLibrary(meta,{attachment:'weapon_rifle'})).toBe('humanoid-unarmed');
    expect(motionLibrary(meta,{unarmed:true})).toBe('humanoid-unarmed');
    expect(motionLibrary(mesh('gray_hound').meta,{unarmed:true})).toBe('hound-default');
    const sim=new Sim({hero:'christian'});
    expect(playerModelMotion(sim.player,false,5,false).anim).toBe('idle');
    expect(playerModelMotion(sim.player,false,5,true).anim).toBe('ready');
    for(const lib of Object.values(libraries))for(const name of ['ready','idle_gun','ready_gun','run_gun'])expect(lib.clips[name],name).toBeTruthy();
    expect(modelAction('idle',{attachment:'weapon_rifle'})).toBe('idle_gun');
    expect(modelAction('run',{attachment:'weapon_pistol'})).toBe('run_gun');
    expect(modelAction('reload',{attachment:'weapon_rifle'})).toBe('reload');
    expect(modelAction('ready',{attachment:'weapon_sword'})).toBe('ready');
  });
  it('does not smear contact under haste and shows an immediate hit reaction during hit-stop', () => {
    expect(motionBlend('light1',.01,.38)).toBe(1);
    expect(motionBlend('heavy',.01,.38)).toBe(1);
    expect(motionBlend('light1',0,0)).toBe(0);
    expect(motionBlend('hit',0)).toBeGreaterThan(.6);
    expect(motionBlend('knockback',0)).toBeGreaterThan(.6);
    expect(motionBlend('idle',0)).toBe(0);
  });
  it('maps windup, active damage and recovery onto authored strike/contact frames', () => {
    expect(strikePhase(0, .2, .1, .3)).toBe(0);
    expect(strikePhase(.2, .2, .1, .3)).toBeCloseTo(.38);
    expect(strikePhase(.3, .2, .1, .3)).toBeCloseTo(.48);
    expect(strikePhase(.6, .2, .1, .3)).toBeCloseTo(1);
  });
  it('chooses all five authored light clips and uses true yaw, not camera billboard directions', () => {
    const s = new Sim({ hero: 'christian' });
    for (let i = 0; i < HEROES.christian.lights.length; i++) { s.player.state = 'attack'; s.player.attack = HEROES.christian.lights[i]; expect(playerModelMotion(s.player, false).anim).toBe(`light${i + 1}`); }
    const m = modelMatrix(3, 4, 5, Math.PI / 2, 2); expect(m[8]).toBeCloseTo(2); expect([...m.slice(12,15)]).toEqual([3,4,5]);
  });
  it('keeps gun/reload actions and equipped weapon attachments', () => {
    const s = new Sim({ hero: 'christian' }); s.player.mode = 'gun'; s.player.aiming = true;
    const g = playerModelMotion(s.player, false); expect(g.anim).toBe('shoot');
    s.player.spoils[0] = { def: WEAPONS.service_pistol, tier: 0 };
    expect(playerModelMotion(s.player, false).options.attachment).toBe('weapon_pistol');
    s.player.spoils[0] = { def: WEAPONS.iron_maul, tier: 0 }; s.player.mode = 'melee'; s.player.meleeSlot = 0;
    expect(playerModelMotion(s.player, false).options.attachment).toBe('weapon_maul');
    s.player.spoils[1] = { def: WEAPONS.service_pistol, tier: 0 }; s.player.gunSlot = 1; s.player.mode = 'gun'; s.player.state = 'attack'; s.player.attack = HEROES.christian.lights[0];
    expect(playerModelMotion(s.player, false).options.attachment).toBe('weapon_maul');
  });
  it('emits one whoosh at contact, not when the attack is first pressed', () => {
    const s = new Sim({ hero: 'christian', godMode: true });
    s.step(1/60, { ...emptyCommand(), light: true });
    expect(s.drain().filter(e => e.t === 'swing')).toHaveLength(0);
    let swings = 0;
    for (let i = 0; i < 40; i++) { s.step(1/60, emptyCommand()); for (const e of s.drain()) if (e.t === 'swing') { swings++; expect(playerModelMotion(s.player,false).options.phase).toBeGreaterThanOrEqual(.38); } }
    expect(swings).toBe(1);
  });
  it('attaches a trail point to the deforming weapon and world transform', () => {
    const a = mesh('christian'), lib = libraries[a.meta.clips], n = a.meta.bones.length, pose = new Float32Array(n*10), bones = new Float32Array(n*16);
    const joint = a.meta.bones.findIndex(b => b.name === 'weapon'), matrix = modelMatrix(10,0,20,0,1);
    sampleClip(pose, lib.clips.light1, 0, n, .18); skinPalette(a.meta,pose,bones); const before = skinnedPoint([.52,1.95,.07],bones,joint,matrix);
    sampleClip(pose, lib.clips.light1, 0, n, .44); skinPalette(a.meta,pose,bones); const after = skinnedPoint([.52,1.95,.07],bones,joint,matrix);
    expect(Math.hypot(...before.map((v,i) => v-after[i]))).toBeGreaterThan(.3);
    expect(after[0]).toBeGreaterThan(7); expect(after[2]).toBeGreaterThan(17);
  });
  it('interpolates opposite-sign representations of one quaternion without spinning', () => {
    const a = new Float32Array([0,0,0,0,0,0,1,1,1,1]), b = a.slice(), out = a.slice(); b[6] = -1;
    mixPose(out, a, 0, b, 0, .5, 1); expect(out[6]).toBeCloseTo(1); expect([...out].every(Number.isFinite)).toBe(true);
  });
  it('plays hit reactions and enemy contact windows instead of idle fallbacks', () => {
    const s = new Sim({ hero: 'christian' }), e = s.spawnEnemy('orc_grunt', 2, 2), en = s.world.get(e, 'enemy')!;
    en.state = 'windup'; en.t = en.def.windup / 2; expect(enemyModelMotion(en, false, false).options.phase).toBeCloseTo(.19);
    en.knockbackT = .3; expect(enemyModelMotion(en, false, false).anim).toBe('knockback');
    expect(enemyModelMotion(en, true, false).anim).toBe('death');
  });
});
