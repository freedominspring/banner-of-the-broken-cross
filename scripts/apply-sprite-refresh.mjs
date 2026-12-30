// Repeatable metadata ingestion. PNG creation is deliberately separate.
import { readFileSync,writeFileSync,existsSync } from 'node:fs';
const json=p=>JSON.parse(readFileSync(p,'utf8').replace(/^\uFEFF/,''));
const path='assets/sprites/manifest.json',manifest=json(path),models=json('assets/models/manifest.json');
const report=json('art-source/sprite-refresh/packing-report.json');
const heroes=new Set(['christian','wayward','natalie','edmund','kayfa','bard','aseel','stone','amara','walter']);
const story=['talk','interact','repair','reach','swim','roll','cough','pour','offer','apple','knead','measure','ladle','write','injured','sit','mourn','direct','gate_lift'];
for(const rec of report.characters){
 const id=rec.target||rec.id,hero=heroes.has(id),old=manifest.characters[id];
 const c=manifest.characters[id]??={frameWidth:rec.frameWidth,frameHeight:rec.frameHeight,pivot:rec.pivot,
  worldHeight:(models.characters[id]?.height??2.1)/.875,mirror:false,unarmed:rec.kind==='noncombat',animations:{},license:'own'};
 c.animationAliases??={};
 const names=rec.clipNames??(rec.kind==='noncombat'?['idle','run','talk']:['idle','run','light1','heavy','block','ranged','hit','death']);
 for(const [i,clip] of rec.clips.entries()){
  const peacefulVariant=hero&&!rec.target || id==='ash_witch'&&rec.id==='ash_witch_peaceful';
  const name=names[i]+(peacefulVariant?'_unarmed':'');
  delete c.animationAliases[name];
  c.animations[name]={image:rec.image,frames:clip.frames,frameWidth:rec.frameWidth,frameHeight:rec.frameHeight,
   sourceRow:clip.row,directions:1,mirrorFacing:true,pivot:rec.pivot,worldHeight:c.worldHeight,
   fps:i===0?6:names[i]==='run'?10:9,loop:['idle','run','talk','swim','struggle','block'].includes(names[i]),
   ...(['light1','heavy','ranged'].includes(names[i])?{hitFrame:Math.min(2,clip.frames-1)}:{})};
 }
 if(rec.kind==='noncombat'&&(!rec.target||rec.target==='ash_witch')){
  const peacefulVariant=hero||id==='ash_witch';
  const gesture=peacefulVariant?'talk_unarmed':'talk',idle=peacefulVariant?'idle_unarmed':'idle';
  for(const action of story)if(!c.animations[action])c.animationAliases[action]=gesture;
  c.animationAliases.ready_unarmed=idle;
  if(!hero)c.animationAliases.ready='idle';
 }
 if(rec.kind!=='noncombat'){c.animationAliases.cast='ranged';c.animationAliases.ready='idle';}
 if(id==='ash_witch'&&!c.animations.talk)c.animationAliases.talk='idle';
 if(models.characters[id]?.rig!=='humanoid'){
  c.unarmed=true;c.animationAliases.talk='idle';
  for(const action of story)c.animationAliases[action]='idle';
 }
 c.provenance??={};
 c.provenance.spriteRefresh={generator:'Built-in ChatGPT Images',source:rec.source,job:rec.job,
  packing:'art-source/sprite-refresh/packing-report.json',views:'One authored three-quarter view, mirrored for opposite facing; legacy eight-view clips retained where present'};
}
const bakePath='art-source/sprite-refresh/equipment-bake.json';
if(!existsSync(bakePath))throw Error('Run bake-equipment-sprites.mjs before ingestion');
const bakes=json(bakePath),aliases={light2:'light1',light3:'light1',light4:'light1',light5:'light1',downed:'hit',knockback:'hit',
 attack:'light1',aim:'ranged',ability1:'cast',ability2:'cast',ultimate:'cast'};
manifest.attachments={};
for(const rec of bakes.characters){
 const c=rec.weapon?(manifest.attachments[rec.id]??={frameWidth:rec.tile,frameHeight:rec.tile,pivot:rec.pivot,worldHeight:rec.worldHeight,
  fullFrame:true,mirror:false,animations:{},animationAliases:{},license:'own'}):manifest.characters[rec.id];
 const name=rec.action+(rec.weapon?'':'_equipped');
 c.animations[name]={image:rec.image,frames:rec.frames,frameWidth:rec.tile,frameHeight:rec.tile,directions:8,
  fps:rec.action==='idle'?6:12,loop:['idle','ready','run','block','charge','font'].includes(rec.action),
  worldHeight:rec.worldHeight,pivot:rec.pivot,...(['light1','heavy','finisher','cast','ranged','shoot'].includes(rec.action)?{hitFrame:1}:{})};
 c.animationAliases??={};
 if(!rec.weapon&&!['idle','run','ready'].includes(rec.action))c.animationAliases[rec.action+'_unarmed']=name;
 c.provenance??={};c.provenance.equipmentBake='art-source/sprite-refresh/equipment-bake.json (model-derived, not AI)';
}
for(const [id,c] of Object.entries(manifest.characters)){
 if(heroes.has(id)){
  for(const [alias,target] of Object.entries(aliases)){
   c.animationAliases[alias+'_equipped']=target+'_equipped';
   c.animationAliases[alias+'_unarmed']=target+'_equipped';
  }
  c.animationAliases.ready_unarmed='idle_unarmed';
  // Story aliases are explicit and never point to an attack clip.
  for(const action of story)if(!c.animations[action])c.animationAliases[action]='talk_unarmed';
 }else if(!c.unarmed){
  c.animationAliases??={};delete c.animationAliases.reload;
 }
}
for(const c of Object.values(manifest.attachments))Object.assign(c.animationAliases,aliases);
const missing=Object.keys(models.characters).filter(id=>!manifest.characters[id]);
if(missing.length)throw Error('Missing roster: '+missing.join(','));
manifest.version=2;manifest.release='0.15.0';
writeFileSync(path,JSON.stringify(manifest,null,2)+'\n');
console.log('Sprite identities:',Object.keys(manifest.characters).length,'weapons:',Object.keys(manifest.attachments).length);
