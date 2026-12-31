import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { CampaignSim } from '../src/game/campaign-sim';
import { MISSION_THREE_ROUTE, chapterThreeBeats } from '../src/game/mission-three-story';
import { CHAPTER_THREE_SOURCE } from '../src/game/data/chapter-three-source';
import { MISSION_THREE_PLANS, missionThreeHeight } from '../src/game/mission-three-world';
import { buildCampaignCell, type CampaignCellId } from '../src/game/campaign-cells';
import { campaignDefinition, markCampaignComplete, missionIsUnlocked } from '../src/game/campaign';
import { buildWorldMesh, lastWorldStats } from '../src/game/render/world-mesh';
import { findObjectiveRoute } from '../src/game/objectives';
import { newProfile, exportProfile, importProfile, type Profile } from '../src/game/meta/save';
import { emptyCommand } from '../src/game/types';
import { npcRoutine } from '../src/game/campaign-npcs';
import { allOwnedItems, beginCampaignSession, campaignInventory, inventoryItems, grantCampaignReward } from '../src/game/meta/mode-inventory';
import { DIRS } from '../src/engine/render/direction';
import { SpriteLibrary, type AnimSheet, type CharSprites } from '../src/engine/render/sprites';

const make=(p=newProfile(),start: 'continue'|'beginning'='beginning')=>{beginCampaignSession(p,3,start);return new CampaignSim({hero:'natalie',campaignMission:3,campaignProfile:p,campaignStart:start,godMode:true,seed:303,difficulty:'pilgrim'});};
function perform(s: CampaignSim) {
  for(let i=0;i<900&&(s.choreography.active||s.storyBeat.sequence)&&!s.completed;i++)s.step(1/60,emptyCommand());
}
function confirm(s: CampaignSim) {const c=emptyCommand();c.interactPress=true;s.hitstop=0;s.step(1/60,c);}
/** Completion uses ordinary movement through every objective's collision route. */
function walk(s: CampaignSim,x: number,z: number) {
  const path=findObjectiveRoute(s.arena.grid,s.playerTf,{x,z,radius:2.6},s.playerActor.radius);
  expect(path.length,`${s.storyScene.id}: route to ${x},${z}`).toBeGreaterThan(0);
  for(const p of path.slice(1)) {
    for(let frame=0;frame<240;frame++) {
      const dx=p.x-s.playerTf.x,dz=p.z-s.playerTf.z,d=Math.hypot(dx,dz);
      if(d<.14)break;
      const c=emptyCommand();c.moveX=-dx/d;c.moveY=dz/d;s.step(1/60,c);
      if(frame===239)throw new Error(`Blocked: ${s.storyScene.id} at ${s.playerTf.x},${s.playerTf.z} toward ${p.x},${p.z}`);
    }
  }
  expect(Math.hypot(s.playerTf.x-x,s.playerTf.z-z)).toBeLessThan(2.6);
}
function clear(s: CampaignSim) {
  for(const e of s.aliveEnemies())s.damageEnemy(e,10000,{source:'other',ignoreBlock:true});
  s.hitstop=0;s.step(1/60,emptyCommand());
}
function play(s: CampaignSim,stop=16,branch=1,choice=0) {
  for(let guard=0;guard<1500&&!s.completed&&s.storySceneIndex<stop;guard++) {
    if(s.storyBeat.sequence||s.choreography.active){perform(s);continue;}
    if(s.aliveEnemies().length){clear(s);continue;}
    if(s.pendingChoice){s.chooseStoryOption(s.storyScene.id==='m3-factory-retrieval'?branch:choice);continue;}
    const visit=s.storyBeat.visit;if(visit)walk(s,visit.x,visit.z);
    confirm(s);
  }
  expect(s.completed||s.storySceneIndex===stop).toBe(true);
}
const checkpoint=(p: Profile,scene: number,beat=0)=>{p.campaign!.checkpoints={3:{scene,beat}};return make(p,'continue');};

describe('Mission Three story gear and consumables',()=>{
  it('renders the acquired service knife on Natalie’s own body and stows it outside factory gameplay',()=>{
    const s=checkpoint(newProfile(),5);s.storyBeatIndex=s.storyScene.beats.findIndex(b=>b.choice);s.chooseStoryOption(1);
    expect(s.missionThree.playerAttachment).toBeUndefined();
    const rack=s.storyBeat.visit!;s.playerTf.x=rack.x;s.playerTf.z=rack.z;s.advanceStory();
    expect(s.missionThree.playerAttachment).toBe('weapon_short');
    const sheet:AnimSheet={tex:{} as WebGLTexture,frames:1,fps:1,loop:true,rows:8,fw:24,fh:24,w:24,h:192};
    const body:CharSprites={id:'natalie',pivot:[.5,1],worldHeight:2,aspect:1,mirror:false,order:DIRS,unarmed:true,procedural:false,aliases:{},
      anims:new Map([['idle',sheet],['light1',sheet]]),jointAttachment:'signature_natalie_weapon',
      equipmentSlots:{weapon:{x:.7,y:.6},weapon_waist:{x:.5,y:.7}},
      equipmentLayers:[{id:'signature_natalie_weapon',slot:'weapon',kind:'weapon',stowedSlot:'weapon_waist'}],
      jointLoadouts:{weapon_short:[{id:'weapon_short',slot:'weapon',kind:'weapon',stowedSlot:'weapon_waist'}]}};
    const sprites=new SpriteLibrary(()=>sheet.tex);sprites.chars.set('natalie',body);sprites.ready=true;
    for(const id of ['signature_natalie_weapon','weapon_short'])sprites.attachments.set(id,{...body,id,jointAttachment:undefined,equipmentLayers:undefined,jointLoadouts:undefined,jointLayer:true,grip:{x:.5,y:.5}});
    const draw=(sim:CampaignSim,anim='idle')=>{sprites.begin(sim.time);sprites.actor(1,'natalie',anim,0,0,0,0,undefined,0,1,0,{unarmed:!sim.storyPlayerArmed,attachment:sim.missionThree.playerAttachment});return sprites.draws;};
    expect(draw(s,'light1').map(d=>d.id)).toEqual(['natalie','weapon_short']);expect(sprites.draws[1].jointTo).toBe(sprites.draws[0]);
    expect(draw(s)[1].layer?.slot).toBe('weapon_waist');
    s.saveCheckpoint();const p=importProfile(exportProfile(s.rewards.profile))!;campaignInventory(p,'natalie').items=[];
    const resumed=make(p,'continue');expect(draw(resumed,'light1').map(d=>d.id)).toEqual(['natalie','weapon_short']);
    resumed.choreography.start('m3-black',resumed.beatKey);expect(draw(resumed).map(d=>d.id)).toEqual(['natalie']);
    resumed.choreography.reset();resumed.storyBeatIndex=resumed.storyScene.beats.length-1;resumed.choreography.completedKey=resumed.beatKey;resumed.advanceStory();
    expect(resumed.storySceneIndex).toBe(6);expect(resumed.missionThree.playerAttachment).toBeUndefined();expect(draw(resumed).map(d=>d.id)).toEqual(['natalie']);
  });
  it('has no unauthored consumables and blocks keyboard and pad use in peaceful scenes and the factory',()=>{
    for(const scene of [0,5,11,13]) {
      const s=checkpoint(newProfile(),scene);expect(s.player.belt.every(slot=>slot.n===0)).toBe(true);
      const gear=inventoryItems(s.rewards.profile,s.player.hero,{mode:'campaign',point:s.storyPoint}).map(i=>i.uid),equipment={...campaignInventory(s.rewards.profile,s.player.hero).equipped};
      // Match every passive regeneration tick against an idle player in the
      // same scene. Neither instant healing nor a delayed effect is allowed.
      const idle=checkpoint(newProfile(),scene);
      s.playerActor.hp=s.playerActor.maxHp/2;
      idle.playerActor.hp=idle.playerActor.maxHp/2;
      const step=(command: ReturnType<typeof emptyCommand>)=>{
        s.step(1/60,command);
        idle.step(1/60,emptyCommand());
        expect(s.playerActor.hp).toBe(idle.playerActor.hp);
        expect(s.player.healOverT).toBe(0);
      };
      // Even a generic pickup/refill cannot introduce a usable story item.
      for(const slot of s.player.belt)slot.n=1;
      const fire=emptyCommand();fire.consumable=3;step(fire);expect(s.hazards.some(h=>h.kind==='fire')).toBe(false);
      const heal=emptyCommand();heal.consumable=0;step(heal);
      s.player.beltSel=2;const pad=emptyCommand();pad.consumableUse=true;step(pad);expect(s.player.saltT).toBe(0);
      pad.consumableUse=false;pad.consumableCycle=true;step(pad);expect(s.player.beltSel).toBe(2);expect(s.player.belt.every(slot=>slot.n===0)).toBe(true);
      expect(inventoryItems(s.rewards.profile,s.player.hero,{mode:'campaign',point:s.storyPoint}).map(i=>i.uid)).toEqual(gear);expect(campaignInventory(s.rewards.profile,s.player.hero).equipped).toEqual(equipment);
    }
  });
  it('leaves the earlier missions’ consumable belt and commands intact',()=>{
    const s=new CampaignSim({hero:'christian',campaignMission:2,campaignProfile:newProfile(),campaignStart:'beginning',seed:303,difficulty:'pilgrim'}),c=emptyCommand();
    expect(s.player.belt.map(slot=>slot.n)).toEqual([2,0,1,1]);c.consumable=3;c.consumableCycle=c.consumableUse=true;
    expect(s.missionThree.command(c)).toBe(c);expect(s.missionThree.playerAttachment).toBeUndefined();
  });
});

describe('Mission Three current manuscript',()=>{
  it('reconstructs all 78 Word paragraphs and every exact quotation in order',()=>{
    const beats=MISSION_THREE_ROUTE.flatMap(s=>s.beats),source=beats.filter(b=>b.source);
    expect(CHAPTER_THREE_SOURCE).toHaveLength(78);expect(CHAPTER_THREE_SOURCE[0].p).toBe(603);expect(CHAPTER_THREE_SOURCE.at(-1)!.p).toBe(680);
    // Independently calculated directly from Word OOXML, before adaptation.
    expect(createHash('sha256').update(CHAPTER_THREE_SOURCE.map(p=>`${p.p}\0${p.text}`).join('\n'),'utf8').digest('hex')).toBe('8ed5aeade76d63b92b889d0e8d9d1465ebf8ac4dab92499d3ddad3c6c10d5e8a');
    for(const p of CHAPTER_THREE_SOURCE){const parts=source.filter(b=>b.source!.paragraph===p.p);expect(parts.map(b=>b.text).join(''),`P${p.p}`).toBe(p.text);for(const q of p.text.matchAll(/[“"]([^”"]+)[”"]/g))expect(parts.some(b=>b.text===q[0]),q[0]).toBe(true);}
    expect(source.map(b=>b.source!.paragraph)).toEqual(source.map(b=>b.source!.paragraph).sort((a,b)=>a-b));
    expect(chapterThreeBeats(652,652)[0].text).toBe('');expect(source.every(b=>b.source!.chapter===3)).toBe(true);
    expect(beats.some(b=>b.source?.paragraph===682)).toBe(false);
  });
  it('stages secrecy, research, false revelation, private doubt, voluntary worship and guarded recognition',()=>{
    expect(MISSION_THREE_ROUTE[1].actors[0].id).toBe('shipwrecked_soul');
    expect(MISSION_THREE_ROUTE[11].hero).toBe('bard');expect(MISSION_THREE_ROUTE[11].actors.some(a=>a.id==='natalie')).toBe(false);
    expect(MISSION_THREE_ROUTE[12].hero).toBe('natalie');
    for(const scene of MISSION_THREE_ROUTE.filter(s=>['m3-council','m3-private-doubt','m3-procession','m3-first-meeting'].includes(s.id)))expect(scene.beats.every(b=>!b.encounter)).toBe(true);
    expect(MISSION_THREE_ROUTE[10].actors.some(a=>a.id==='councilor' && a.name==="The King's adviser")).toBe(true);
    expect(MISSION_THREE_ROUTE.at(-1)!.beats.some(b=>b.source?.paragraph===680)).toBe(true);
    expect(campaignDefinition(3)?.stages).toHaveLength(16);
  });
  it('unlocks only after Mission Two and retains completed replay while 4–80 remain locked',()=>{
    const p=newProfile();expect(missionIsUnlocked(p,3)).toBe(false);markCampaignComplete(p,1);expect(missionIsUnlocked(p,3)).toBe(false);markCampaignComplete(p,2);expect(missionIsUnlocked(p,3)).toBe(true);markCampaignComplete(p,3);expect(missionIsUnlocked(p,3)).toBe(true);for(let id=4;id<=80;id++)expect(missionIsUnlocked(p,id)).toBe(false);
  });
});

describe('Mission Three independent worlds',()=>{
  it('connects every source goal, branch goal, enemy, actor and landmark to its entrance',()=>{
    for(const scene of MISSION_THREE_ROUTE){const a=buildCampaignCell(scene.zone as CampaignCellId),from={x:scene.spawn[0],z:scene.spawn[1]},beats=scene.beats.flatMap(b=>[b,...(b.choice?.options.flatMap(o=>o.beats)??[])]);
      const marks=[...beats.flatMap(b=>b.visit?[b.visit]:[]),...beats.flatMap(b=>b.encounter?.enemies.map(([,x,z])=>({x,z,radius:.9}))??[]),...scene.actors.map(a=>({x:a.x,z:a.z,radius:.9})),...MISSION_THREE_PLANS[scene.zone as keyof typeof MISSION_THREE_PLANS].landmarks.map(([,x,z])=>({x,z,radius:2.6}))];
      for(const mark of marks)expect(findObjectiveRoute(a.grid,from,{...mark,radius:mark.radius??2.6},.38).length,`${scene.id} ${mark.x},${mark.z}`).toBeGreaterThan(0);
    }
  });
  it('allocates distinct geometry and never builds a Horde library or abyss',()=>{
    for(const id of Object.keys(MISSION_THREE_PLANS)){const a=buildCampaignCell(id as CampaignCellId),b=buildCampaignCell(id as CampaignCellId);expect(a.grid).not.toBe(b.grid);expect(a.backdrop).toBe('none');expect(a.thresholds).toHaveLength(0);expect(a.doors).toHaveLength(0);expect(buildWorldMesh(a).count).toBeGreaterThan(300);expect(lastWorldStats.galleries).toBe(0);expect(lastWorldStats.tallCells).toBe(0);}
  });
  it('grounds scheduled cast and spawned enemies on their own terrain, including factory drains',()=>{
    const p=newProfile(),s=checkpoint(p,5);const e=s.spawnEnemy('orc_grunt',51,-15),tf=s.world.get(e,'tf')!;expect(tf.y).toBe(missionThreeHeight('m3-factory',51,-15));expect(tf.py).toBe(tf.y);expect(tf.y).toBeLessThan(0);
    for(const scene of MISSION_THREE_ROUTE){const sim=checkpoint(newProfile(),MISSION_THREE_ROUTE.indexOf(scene));for(let i=0;i<20;i++)sim.step(1/30,emptyCommand());for(const a of sim.storyActors){expect(a.y).toBeCloseTo(sim.arena.terrainHeight!(a.x,a.z)+(a.groundOffset??0));expect(npcRoutine(scene.zone,a).cues.length).toBeGreaterThan(a.id==='lothen'?0:1);expect(a.performance).toBeDefined();}}
  });
});

describe('Mission Three gameplay and safe continuation',()=>{
  it('plays all sixteen stages on foot, with real encounter damage and simulation-clock performances',()=>{
    const s=make();expect(s.player.hero).toBe('natalie');expect(s.companions).toHaveLength(0);expect(s.toSpawn).toBe(0);play(s);expect(s.completed).toBe(true);expect(s.outcome).toBe('extracted');expect(s.rewards.profile.campaign?.checkpoints?.[3]).toBeUndefined();expect(s.rewards.receipts.some(r=>r.hero==='bard')).toBe(true);expect(s.rewards.profile.heroes.natalie.xp).toBeGreaterThan(0);expect(s.stats.kills).toBeGreaterThanOrEqual(3);
  },120000);
  it('prevents an unfinished scripted encounter or black fade from being skipped',()=>{
    const s=checkpoint(newProfile(),1),idx=s.storyScene.beats.findIndex(b=>b.sequence==='m3-soul-spray');s.storyBeatIndex=idx;s.advanceStory();expect(s.storyBeatIndex).toBe(idx);s.step(1/60,emptyCommand());const t=s.choreography.elapsed;s.advanceStory();expect(s.choreography.elapsed).toBe(t);for(let i=0;i<160;i++)s.step(1/60,emptyCommand());expect(s.storyActors[0].hidden).toBe(true);perform(s);expect(s.storyBeatIndex).toBe(idx+1);
  });
  it('clears the occupied drain using ordinary melee commands and awards kill XP and Valor',()=>{
    const s=checkpoint(newProfile(),5);s.storyBeatIndex=s.storyScene.beats.findIndex(b=>b.choice);s.chooseStoryOption(1);const v=s.storyBeat.visit!;walk(s,v.x,v.z);confirm(s);expect(s.storyBeat.encounter).toBeDefined();confirm(s);const before=s.storyBeatIndex;
    for(let frame=0;frame<7200&&s.aliveEnemies().length;frame++){
      const nearest=s.aliveEnemies().sort((a,b)=>{const x=s.world.get(a,'tf')!,y=s.world.get(b,'tf')!,p=s.playerTf;return Math.hypot(x.x-p.x,x.z-p.z)-Math.hypot(y.x-p.x,y.z-p.z);})[0],e=s.world.get(nearest,'tf')!,p=s.playerTf,d=Math.hypot(e.x-p.x,e.z-p.z),c=emptyCommand();c.camYaw=Math.atan2(e.x-p.x,e.z-p.z);c.moveY=d>1.65?1:0;c.light=frame%16===0;c.heavyPress=frame%120===0;c.heavyHeld=frame%120<24;s.step(1/60,c);
    }
    expect(s.aliveEnemies()).toHaveLength(0);for(let i=0;i<120&&s.storyBeatIndex===before;i++)s.step(1/60,emptyCommand());expect(s.storyBeatIndex).toBe(before+1);expect(s.stats.kills).toBeGreaterThanOrEqual(3);expect(s.valor).toBeGreaterThan(0);expect(s.rewards.receipts.some(r=>r.label==='Enemy defeated')).toBe(true);
  },30000);
  it('restores either optional locker branch through export/import and grants only its selected item',()=>{
    for(const selected of [0,1]) {const p=newProfile(),s=checkpoint(p,3);s.storyBeatIndex=s.storyScene.beats.findIndex(b=>b.choice);s.chooseStoryOption(selected);const restored=make(importProfile(exportProfile(p))!,'continue');expect(restored.storyBeat.id).toBe(selected?'m3-lashings':'m3-soundings');play(restored,4,0,selected);const rewards=allOwnedItems(restored.rewards.profile).filter(i=>i.campaign?.mission===3&&['m3-salt-cord','m3-sounding-clasp'].includes(i.campaign.reward));expect(rewards).toHaveLength(1);expect(rewards[0].campaign?.reward).toBe(selected?'m3-salt-cord':'m3-sounding-clasp');expect(MISSION_THREE_ROUTE[3].beats.some(b=>b.choice)).toBe(true);}
  },30000);
  it('restores the research kit with an empty inventory and resumes the concealed roof alternative',()=>{
    const p=newProfile(),s=checkpoint(p,5);s.storyBeatIndex=s.storyScene.beats.findIndex(b=>b.choice);s.chooseStoryOption(0);p.stash=[];const r=make(importProfile(exportProfile(p))!,'continue');expect(r.missionThree.lit).toBe(true);expect(r.missionThree.charge).toBe(100);expect(r.storyBeat.id).toBe('m3-roof-walk');play(r,6,0);expect(r.discoveries.has('mission-3:action:m3-ledger')).toBe(true);
  },60000);
  it('consumes the veil chord without advancing, gates concealed goals and recharges at a physical shelter',()=>{
    const s=checkpoint(newProfile(),4);s.storyBeatIndex=s.storyScene.beats.findIndex(b=>b.visit?.concealed);const v=s.storyBeat.visit!;s.playerTf.x=v.x;s.playerTf.z=v.z;s.missionThree.lit=false;const before=s.storyBeatIndex;s.advanceStory();expect(s.storyBeatIndex).toBe(before);const c=emptyCommand();c.blockHeld=c.interactPress=true;s.step(1/60,c);expect(s.storyBeatIndex).toBe(before);expect(s.missionThree.lit).toBe(true);s.missionThree.charge=0;s.playerTf.x=-24;s.playerTf.z=-62;s.step(1,emptyCommand());expect(s.missionThree.charge).toBeGreaterThan(0);
  });
  it('restarts only this attempt while preserving earlier rewards and returns the Bard role after a checkpoint',()=>{
    const p=newProfile();p.campaign!.rewarded=['natalie:earlier'];const s=checkpoint(p,11,2);expect(s.player.hero).toBe('bard');s.saveCheckpoint();const resumed=make(importProfile(exportProfile(p))!,'continue');expect(resumed.player.hero).toBe('bard');expect(resumed.storyBeatIndex).toBe(2);const restarted=make(p,'beginning');expect(restarted.storySceneIndex).toBe(0);expect(p.campaign!.rewarded).toContain('natalie:earlier');
  });
  it('introduces Blue Light only after the hymn paragraph and preserves it on continuation',()=>{
    const s=checkpoint(newProfile(),13);expect(s.missionThree.blueAvailable).toBe(false);expect(campaignInventory(s.rewards.profile,'natalie').items.some(i=>i.campaign?.reward==='m3-blue-light-witness')).toBe(false);s.storyBeatIndex=s.storyScene.beats.findIndex(b=>b.sequence==='m3-blue-light');expect(s.missionThree.blueAvailable).toBe(true);s.saveCheckpoint();const r=make(importProfile(exportProfile(s.rewards.profile))!,'continue');expect(r.missionThree.blueAvailable).toBe(true);expect(r.storyBeat.sequence).toBe('m3-blue-light');expect(campaignInventory(r.rewards.profile,'natalie').items.some(i=>i.campaign?.reward==='m3-blue-light-witness')).toBe(true);perform(r);const c=emptyCommand();c.blockHeld=true;r.step(1,c);expect(r.missionThree.blue).toBeGreaterThan(.7);
  });
  it('enforces unarmed and plain-knife provenance even when a profile requests future spells and weapons',()=>{
    const s=checkpoint(newProfile(),4),c=emptyCommand();c.light=c.heavyPress=c.heavyHeld=c.firePress=c.fireHeld=c.ability1=c.ability2=c.ultimate=c.alt=true;c.cycleMode=1;c.swapMelee=true;
    expect(s.storyPlayerArmed).toBe(false);const unarmed=s.missionThree.command(c);for(const key of ['light','heavyPress','heavyHeld','firePress','fireHeld','ability1','ability2','ultimate','alt','swapMelee'] as const)expect(unarmed[key]).toBe(false);
    const f=checkpoint(newProfile(),5);expect(f.storyPlayerArmed).toBe(false);f.missionThree.action('m3-service-knife');expect(f.storyPlayerArmed).toBe(true);expect(f.storyWeaponProvenance).toContain('maintenance rack');const knife=f.missionThree.command(c);expect(knife.light).toBe(true);expect(knife.heavyPress||knife.ability1||knife.fireHeld).toBe(false);f.saveCheckpoint();f.rewards.profile.stash=[];const r=make(importProfile(exportProfile(f.rewards.profile))!,'continue');expect(r.storyPlayerArmed).toBe(true);expect(r.missionThree.blueAvailable).toBe(false);
  });
  it('lets an unarmed researcher evade a finite inspection search without awarding kills',()=>{
    const s=checkpoint(newProfile(),4),guard=s.storyActors.find(a=>a.id==='dominion_guard')!;s.storyBeatIndex=s.storyScene.beats.findIndex(b=>b.visit);s.missionThree.lit=false;s.playerTf.x=guard.x;s.playerTf.z=guard.z-1;s.missionThree.suspicion=99;s.missionThree.step(.1);expect(s.aliveEnemies().length).toBeGreaterThan(0);expect(s.storyPlayerArmed).toBe(false);const kills=s.stats.kills;
    s.missionThree.lit=true;walk(s,-58,28);for(let i=0;i<420&&s.aliveEnemies().length;i++)s.step(1/60,emptyCommand());expect(s.aliveEnemies()).toHaveLength(0);expect(s.stats.kills).toBe(kills);expect(s.rewards.receipts.some(r=>r.label==='Enemy defeated')).toBe(false);expect(s.discoveries.has('mission-3:m3-research-quarter:inspection-alarm')).toBe(true);
  },15000);
  it('restores a vanished Soul after a mid-conversation checkpoint without bringing him into the hold',()=>{
    const s=checkpoint(newProfile(),1);s.storyBeatIndex=s.storyScene.beats.findIndex(b=>b.source?.paragraph===613);s.saveCheckpoint();const r=make(importProfile(exportProfile(s.rewards.profile))!,'continue');expect(r.storyActors.find(a=>a.id==='shipwrecked_soul')?.hidden).toBe(true);expect(MISSION_THREE_ROUTE[2].actors.some(a=>a.id==='shipwrecked_soul')).toBe(false);
  });
  it('uses only valid campaign gear and snapshots before autosaves, with no Archive or later-story equipment',()=>{
    const p=newProfile();p.stash.push({uid:'archive-super-coat',name:'Archive-only coat',owner:'natalie',slot:'body',rarity:'legendary',ilvl:50,level:0,rerolls:0,affixes:[{id:'hpMul',v:9}]});p.equipped.natalie.body='archive-super-coat';
    const future=grantCampaignReward(p,'natalie',{id:'future-weapon',name:'A future weapon',slot:'attunement',affixes:[{id:'dmgMul',v:9}]},{mission:4,scene:2,beat:0})!;campaignInventory(p,'natalie').equipped.attunement=future.uid;campaignInventory(p,'natalie').silver=9999;
    const s=make(p);expect(s.opts.persistentBonus.hpMul).toBe(1);expect(s.opts.persistentBonus.dmgMul).toBe(1);expect(s.storyPlayerArmed).toBe(false);expect(campaignInventory(p,'natalie').silver).toBe(0);expect(inventoryItems(p,'natalie',{mode:'campaign',point:s.storyPoint}).some(i=>i.uid===future.uid||i.uid==='archive-super-coat')).toBe(false);
    expect(campaignInventory(p,'natalie').items.some(i=>i.campaign?.reward==='portable-lothen')).toBe(true);const at=campaignInventory(p,'natalie').snapshots['3:0:0'];expect(at.point).toEqual(s.storyPoint);expect(at.equipped.relic2).toContain('portable-lothen');expect(p.equipped.natalie.body).toBe('archive-super-coat');
  });
});
