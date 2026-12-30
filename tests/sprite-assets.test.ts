import {describe,it,expect} from 'vitest';
import {validateSheet,resolveAnim} from '../src/engine/render/sprites';
import {DIRS} from '../src/engine/render/direction';
const {readFileSync,existsSync}=await import('node:'+'fs');
const {execFileSync}=await import('node:'+'child_process');
const {createHash}=await import('node:'+'crypto');
const {env}=await import('node:'+'process');
const read=(p:string)=>JSON.parse(readFileSync(p,'utf8').replace(/^\uFEFF/,''));
const sprites=read('assets/sprites/manifest.json'),models=read('assets/models/manifest.json');
const baseline=JSON.parse(execFileSync('git',['show','HEAD:assets/sprites/manifest.json'],{encoding:'utf8',maxBuffer:32*1024*1024}));
const packingPath='art-source/directional-sprites/packing-report.json';
const bookPath='art-source/book-cover-sprites/packing-report.json';
const book=existsSync(bookPath)?read(bookPath):undefined;
const chapterArt=read('art-source/mission-three/packing-report.json');
const packed=(existsSync(packingPath)?read(packingPath).images:[]).map((r:any)=>{
 if(!book||!['christian','natalie'].includes(r.character))return r;
 const current=book.images.find((p:any)=>p.id===r.id&&p.character===r.character&&p.kind===r.kind);
 if(!current)throw new Error('Missing current book-cover packing record: '+r.id);
 return current;
}).concat(chapterArt.images);
const rows=(a:any)=>a.rows??a.directions??8;
const legacy=(name:string)=>/(?:_equipped|_weapon_.+)$/.test(name);
const modular=(c:any)=>c.equipmentSlots!==undefined||c.equipmentLayers!==undefined||!!c.jointAttachment;
const resolve=(c:any,name:string)=>resolveAnim(n=>!!c.animations[n],name,c.animationAliases);
function body(id:string,action:string,kind:string){
 const c=sprites.characters[id],name=resolve(c,action);
 expect(name,id+'/'+action+': missing same-ID action').toBeTruthy();
 expect(legacy(name),id+'/'+action+': obsolete equipped-body route').toBe(false);
 const a=c.animations[name],rec=packed.find((r:any)=>r.image===a.image);
 expect(rec?.character,id+'/'+action+': exact painted atlas owner').toBe(id);
 expect(rec?.kind,id+'/'+action).toBe(kind);
 expect(rows(a),id+'/'+action+': eight actual body views').toBe(8);
 expect(c.mirror??false,id).toBe(false);expect(c.directionOrder,id).toEqual([...DIRS]);
 const clip=rec.layout.clips.find((p:any)=>p.name===name.replace(/_unarmed$/,''));
 expect(clip,id+'/'+action+': registered authored clip').toBeTruthy();
 expect([a.frames,a.sourceColumn??a.columnOffset??0,a.frameWidth??c.frameWidth,a.frameHeight??c.frameHeight],id+'/'+action)
  .toEqual([clip.frames,clip.startColumn,rec.frameWidth,rec.frameHeight]);
 return a;
}
function sameLegacyPixels(image:string){
 const original=execFileSync('git',['show','HEAD:assets/sprites/'+image],{maxBuffer:32*1024*1024});
 expect(createHash('sha256').update(readFileSync('assets/sprites/'+image)).digest('hex'),image+': approved original art')
  .toBe(createHash('sha256').update(original).digest('hex'));
}
describe('complete custom sprite release',()=>{
 it('covers every preserved identity, with no generated identity fallback',()=>{
  expect(Object.keys(models.characters)).toHaveLength(90);
  expect(Object.keys(sprites.characters).sort()).toEqual([...Object.keys(models.characters),'shipwrecked_soul'].sort());
  expect(Object.keys(sprites.characters)).toHaveLength(91);
  expect(sprites.characters.shipwrecked_soul.provenance.noncombat).toBe(true);
  // Preserve all fourteen equipment choices, while allowing the new signature,
  // offhand and accessory layers that are intentionally absent from the archive.
  for(const id of Object.keys(models.attachments))expect(sprites.attachments[id],id+': preserved equipment route').toBeTruthy();
  for(const [id,c] of Object.entries<any>(sprites.characters)){
   expect(c.aiGenerated || c.provenance?.spriteRefresh,id).toBeTruthy();
   expect(c.procedural,id).not.toBe(true);
   if(id!=='orc_grunt')for(const action of ['idle','run'])body(id,action,'locomotion');
  }
 });
 it('validates every real PNG frame and every explicit alias',()=>{
  for(const [id,c] of Object.entries<any>({...sprites.characters,...sprites.attachments})){
   for(const [name,a] of Object.entries<any>(c.animations)){
    const path='assets/sprites/'+a.image;expect(existsSync(path),path).toBe(true);
    const b=readFileSync(path);expect([...b.subarray(0,8)],path).toEqual([137,80,78,71,13,10,26,10]);
    expect(()=>validateSheet(id+'/'+name,a,c,b.readUInt32BE(16),b.readUInt32BE(20))).not.toThrow();
    if(c.jointLayer){
     expect(c.fullFrame,id+': joint prop must not include a synchronized body').not.toBe(true);
     expect(rows(a),id).toBe(8);expect(c.mirror??false,id).toBe(false);expect(c.directionOrder,id).toEqual([...DIRS]);
     const grip=a.grip??c.grip;expect(a.grips||grip,id+'/'+name+': actual prop root/grip').toBeTruthy();
     if(grip)expect([grip.x,grip.y].every(v=>Number.isFinite(v)&&v>=0&&v<=1),id+': normalized grip').toBe(true);
     // validateSheet still checks every per-row/per-pose grip/anchor. A joint
     // prop does NOT need the body's frame count, pivot or world height.
    }
   }
   for(const name of Object.keys(c.animationAliases??{}))expect(resolveAnim(n=>!!c.animations[n],name,c.animationAliases),id+'/'+name).toBeTruthy();
  }
 });
 it('provides all heroes canonical peaceful eight-view art and separately authored same-ID combat poses',()=>{
  for(const id of ['christian','wayward','natalie','edmund','kayfa','bard','aseel','stone','amara','walter']){
   const c=sprites.characters[id];
   for(const name of ['idle','run','talk']){
    // Exact duplicate unarmed descriptors may become aliases during modular
    // ingestion; distinct peaceful art must not be redirected or discarded.
    const a=body(id,name+'_unarmed','locomotion'),canonical=body(id,name,'locomotion');
    expect(a.frames,id+'/'+name).toBeGreaterThanOrEqual(2);
    expect([a.image,a.frames,a.sourceColumn,a.frameRects],id+': canonical peaceful identity pixels')
     .toEqual([canonical.image,canonical.frames,canonical.sourceColumn,canonical.frameRects]);
   }
   expect(resolve(c,'idle')).not.toBe(resolve(c,'run'));expect(resolve(c,'talk')).not.toBe(resolve(c,'idle'));
   for(const name of ['light1','heavy','ranged','hit','death']){
    expect(body(id,name,'combat').frames,id+'/'+name).toBeGreaterThanOrEqual(name==='hit'?1:2);
   }
  }
 });
 it('keeps dedicated Storm swimming distinct from idle and conversation',()=>{
  for(const id of ['christian','natalie']){
   const c=sprites.characters[id];
   expect(c.animations.swim.image).toContain('_vision.png');
   expect(resolveAnim(n=>!!c.animations[n],'swim',c.animationAliases)).toBe('swim');
   expect(c.animations.swim.frames).toBeGreaterThanOrEqual(4);
   expect(c.animations.swim.image).not.toBe(c.animations[resolve(c,'talk')].image);
   const current=book?.images.find((r:any)=>r.character===id&&r.kind==='vision');
   const changedGeometry=new Set(['frameWidth','frameHeight','pivot','worldHeight','recolorMask','anchors']);
   for(const [key,value] of Object.entries(baseline.characters[id].animations.swim)){
    if(current&&changedGeometry.has(key))continue;
    expect(c.animations.swim[key],id+'/swim/'+key).toEqual(value);
   }
   if(current){
    expect(current.image,id+': current vision owner').toBe(c.animations.swim.image);
    expect(createHash('sha256').update(readFileSync('assets/sprites/'+current.image)).digest('hex'),id+': current vision hash').toBe(current.sha256);
    expect([c.animations.swim.frameWidth,c.animations.swim.frameHeight,c.animations.swim.pivot])
     .toEqual([current.frameWidth,current.frameHeight,current.pivot]);
    expect(c.animations.swim.worldHeight*current.normalizedIdleBodyHeight,id+': calibrated Storm physical height')
     .toBeCloseTo(models.characters[id].height,6);
   }
  }
 });
 it('covers armed Councilor intervention and the peaceful Witch passage',()=>{
  const witch=sprites.characters.ash_witch;
  expect(body('councilor','light1','combat').frames).toBeGreaterThanOrEqual(2);
  for(const name of ['idle_unarmed','run_unarmed'])body('ash_witch',name,'locomotion');
  // Unique authored conversation is retained, not replaced by a combat pose.
  for(const id of ['ash_witch','councilor']){
   const c=sprites.characters[id],a=c.animations[resolve(c,'talk')],old=baseline.characters[id].animations.talk;
   for(const [key,value] of Object.entries(old))expect(a[key],id+'/talk/'+key).toEqual(value);
   expect(a.frames).toBeGreaterThanOrEqual(4);sameLegacyPixels(a.image);
   for(const name of ['interact','repair'])expect(c.animations[resolve(c,name)].image,id+'/'+name+': peaceful gesture').toBe(a.image);
  }
  expect(body('ash_witch','ranged','combat').image).not.toBe(witch.animations[resolve(witch,'talk_unarmed')].image);
 });
 it('checks all supplied modular identities without obsolete body routes or invented default props',()=>{
  const pending:string[]=[];
  for(const [id,c] of Object.entries<any>(sprites.characters)){
   if(!modular(c)){pending.push(id);continue;}
   expect(Object.keys(c.equipmentSlots??{}).length,id+': species-appropriate attachment capability').toBeGreaterThan(0);
   const defaults=[c.jointAttachment,...(c.equipmentLayers??[]).map((l:any)=>l.id),
    ...Object.values<any>(c.jointLoadouts??{}).flatMap((layers:any[])=>layers.map(l=>l.id))].filter(Boolean);
   for(const attachment of defaults){
    const a=sprites.attachments[c.attachmentAliases?.[attachment]??attachment];
    expect(a?.jointLayer,id+': real independent loadout/default prop').toBe(true);expect(a?.fullFrame,id).not.toBe(true);
   }
   if(id==='orc_grunt')continue;
   for(const name of Object.keys(c.animations))expect(legacy(name),id+'/'+name+': obsolete body bake').toBe(false);
   for(const [name,target] of Object.entries<string>(c.animationAliases??{})){
    expect(legacy(name)||legacy(target),id+'/'+name+': obsolete equipment alias').toBe(false);
    expect(resolve(c,name),id+'/'+name).toBeTruthy();
   }
   for(const actions of Object.values<any>(c.jointAnimations??{}))for(const clip of Object.values<string>(actions)){
    const name=resolve(c,clip);expect(name,id+'/'+clip).toBeTruthy();expect(legacy(name),id).toBe(false);
    expect(packed.find((r:any)=>r.image===c.animations[name].image)?.character,id+': joint-family body identity').toBe(id);
   }
  }
  if(env.SPRITE_REQUIRE_MODULAR==='1')expect(pending,'All 90, including retained Orc, require modular metadata').toEqual([]);
 });
 it('retains the exact approved Orc Grunt art/layout/aliases, allowing only additive modular anchors',()=>{
  const c=sprites.characters.orc_grunt,old=baseline.characters.orc_grunt;
  expect(Object.keys(c.animations).sort()).toEqual(Object.keys(old.animations).sort());
  expect(c.animationAliases??{}).toEqual(old.animationAliases??{});expect(c.attachmentAliases).toEqual(old.attachmentAliases);
  for(const key of ['frameWidth','frameHeight','pivot','worldHeight','mirror'])expect(c[key],'orc_grunt/'+key).toEqual(old[key]);
  const images=new Set<string>();
  for(const [name,a] of Object.entries<any>(old.animations)){
   for(const [key,value] of Object.entries(a))expect(c.animations[name][key],'orc_grunt/'+name+'/'+key).toEqual(value);
   images.add(a.image);
  }
  for(const image of images)sameLegacyPixels(image);
  if(modular(c)){
   expect(c.jointAttachment,'Do not double the cleaver already painted into Orc Grunt').toBeUndefined();
   expect((c.equipmentLayers??[]).filter((l:any)=>(l.kind??'weapon')==='weapon')).toEqual([]);
  }
 });
});
