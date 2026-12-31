import { describe, expect, it } from 'vitest';
import { CampaignSim } from '../src/game/campaign-sim';
import { MISSION_TWO_ROUTE } from '../src/game/mission-two-story';
import { CHAPTER_TWO_SOURCE } from '../src/game/data/chapter-two-source';
import { MISSION_TWO_PLANS } from '../src/game/mission-two-world';
import { HUNT_ACTIONS, HUNT_ENCOUNTERS } from '../src/game/mission-two-hunt';
import { buildCampaignCell, type CampaignCellId } from '../src/game/campaign-cells';
import { buildWorldMesh, lastWorldStats } from '../src/game/render/world-mesh';
import { findObjectiveRoute, currentObjective } from '../src/game/objectives';
import { newProfile, migrate } from '../src/game/meta/save';
import { markCampaignComplete, missionIsUnlocked } from '../src/game/campaign';
import { npcRoutine } from '../src/game/campaign-npcs';
import { emptyCommand } from '../src/game/types';
import { joinCoopCompanion, targetable, hitCompanion } from '../src/game/companions';
import { campaignInventory, inventoryItems } from '../src/game/meta/mode-inventory';

const make = () => new CampaignSim({ hero: 'christian', campaignMission: 2, seed: 22, godMode: true, campaignProfile: newProfile() });
const move = (s: CampaignSim, x: number, z: number) => { const t=s.playerTf; t.x=t.px=x;t.z=t.pz=z;t.y=t.py=s.arena.terrainHeight?.(x,z)??0; };
const perform = (s: CampaignSim) => { for(let i=0;i<1000&&(s.choreography.active||s.storyBeat.sequence);i++)s.step(1/60,emptyCommand()); };
const confirm = (s: CampaignSim) => { const c=emptyCommand();c.interactPress=true;s.step(1/60,c); };
function toScene(s: CampaignSim,index: number) {
  for(let guard=0;guard<2000&&s.storySceneIndex<index;guard++) {
    if(s.storyBeat.sequence||s.choreography.active){perform(s);continue;}
    if(s.storyBeat.hunt)throw new Error('Hunt must be completed through its controller');
    const v=s.storyBeat.visit;if(v)move(s,v.x,v.z);confirm(s);
  }
  expect(s.storySceneIndex).toBe(index);
}
function clearNearby(s: CampaignSim) {
  for(let i=0;i<80;i++) {
    if(s.choreography.active){perform(s);continue;}
    s.step(1/60,emptyCommand());
    if(s.choreography.active)continue;
    const es=s.aliveEnemies();if(!es.length){s.step(1/60,emptyCommand());if(!s.aliveEnemies().length)return;}
    for(const e of es)s.damageEnemy(e,10000,{source:'other',ignoreBlock:true});
  }
  throw new Error('Encounter did not clear');
}
const huntStart = (s: CampaignSim) => {toScene(s,10);perform(s);expect(s.hunt.active).toBe(true);};
function action(s: CampaignSim,id: string) {const a=HUNT_ACTIONS.find(a=>a.id===id)!;move(s,a.x,a.z);clearNearby(s);s.hunt.interact();expect(s.hunt.actions.has(id),id).toBe(true);}
const normalized=(s: string)=>s.replace(/[“”"]/g,'').replace(/\s+/g,' ').trim();

describe('Mission Two manuscript and progression',()=>{
  it('preserves every nonempty paragraph and every quoted line in Chapter Two',()=>{
    const all=MISSION_TWO_ROUTE.flatMap(s=>s.beats);
    for(const p of CHAPTER_TWO_SOURCE) {
      const parts=all.filter(b=>b.source?.paragraph===p.p).sort((a,b)=>a.source!.part-b.source!.part);
      expect(normalized(parts.map(b=>b.text).join('')),`paragraph ${p.p}`).toBe(normalized(p.text));
      for(const q of p.text.matchAll(/[“"]([^”"]+)[”"]/g))expect(parts.some(b=>b.text.includes(q[1])),q[1]).toBe(true);
    }
    expect(all.filter(b=>b.hunt)).toHaveLength(1);
    expect(all.find(b=>b.hunt)?.source).toBeUndefined();
    expect(MISSION_TWO_ROUTE[6].zone).toBe('council');
    expect(MISSION_TWO_ROUTE[13].beats.some(b=>b.source?.paragraph===599)).toBe(true);
  });
  it('unlocks after Mission One, preserves receipts and allows completed replay',()=>{
    const p=newProfile();expect(missionIsUnlocked(p,2)).toBe(false);
    p.campaign!.rewarded=['christian:old'];markCampaignComplete(p,1);
    expect(p.campaign!.rewarded).toEqual(['christian:old']);expect(missionIsUnlocked(p,2)).toBe(true);expect(missionIsUnlocked(p,3)).toBe(false);
  });
  it('starts in Ontario and does not inherit Horde AI companions',()=>{
    const s=make();expect(s.storyScene.id).toBe('m2-ontario');expect(s.player.hero).toBe('christian');expect(s.companions).toHaveLength(0);expect(s.toSpawn).toBe(0);
  });
});

describe('Mission Two independent environments and cast',()=>{
  it('provides normal-collision routes to every required story destination',()=>{
    for(const scene of MISSION_TWO_ROUTE){const a=buildCampaignCell(scene.zone as CampaignCellId);let from={x:scene.spawn[0],z:scene.spawn[1]};
      for(const beat of scene.beats)if(beat.visit){const v=beat.visit,path=findObjectiveRoute(a.grid,from,{x:v.x,z:v.z,radius:v.radius??2.5},.38);expect(path.length,`${scene.id}/${v.area}`).toBeGreaterThan(0);from=path[path.length-1];}
    }
  });
  for(const id of Object.keys(MISSION_TWO_PLANS))it(`${id}: own geometry, clear spawns and reachable landmarks`,()=>{
    const a=buildCampaignCell(id as CampaignCellId),b=buildCampaignCell(id as CampaignCellId),mesh=buildWorldMesh(a);
    expect(a.grid).not.toBe(b.grid);expect(a.campaignTheme).toBe('mission-two');expect(a.backdrop).toBe('none');expect(mesh.count).toBeGreaterThan(300);
    expect(lastWorldStats.galleries).toBe(0);expect(lastWorldStats.tallCells).toBe(0);
    const hit={x:0,z:0,hit:false};a.grid.collide(a.startPos![0],a.startPos![1],.4,hit);expect(hit.hit,'spawn').toBe(false);
    for(const [name,x,z]of MISSION_TWO_PLANS[id as keyof typeof MISSION_TWO_PLANS].landmarks) expect(findObjectiveRoute(a.grid,{x:a.startPos![0],z:a.startPos![1]},{x,z,radius:3}).length,name).toBeGreaterThan(0);
    for(let i=0;i<mesh.data.length;i+=11)expect(mesh.data[i+9]).not.toBe(5); // library books material
  });
  it('gives every cast placement a schedule with physically reachable marks',()=>{
    for(const scene of MISSION_TWO_ROUTE){const a=buildCampaignCell(scene.zone as CampaignCellId);
      for(const actor of scene.actors){const routine=npcRoutine(scene.zone,actor);expect(routine.cues.length,actor.id).toBeGreaterThan(0);
        for(const cue of routine.cues){const [x,z]=cue.mark??[actor.x+(cue.offset?.[0]??0),actor.z+(cue.offset?.[1]??0)];expect(findObjectiveRoute(a.grid,actor,{x,z,radius:.85},.3).length,`${scene.id}/${actor.id}/${cue.name}`).toBeGreaterThan(0);}
      }
    }
  });
  it('walks the witch passage with ordinary movement rather than teleporting',()=>{
    const s=make();(s as any).setScene(11,false);const route=findObjectiveRoute(s.arena.grid,s.playerTf,{x:0,z:25,radius:2});
    for(const point of route.slice(1))for(let f=0;f<120;f++){const dx=point.x-s.playerTf.x,dz=point.z-s.playerTf.z,d=Math.hypot(dx,dz);if(d<.15)break;const c=emptyCommand();c.moveX=-dx/d;c.moveY=dz/d;s.step(1/60,c);}
    expect(Math.hypot(s.playerTf.x,s.playerTf.z-25)).toBeLessThan(3);expect(s.storyScene.playerModel).toBe('ash_witch');
    confirm(s);perform(s);expect(s.storySceneIndex).toBe(12);
  });
});

describe('Mission Two hunt and in-engine performances',()=>{
  it.each([['granary-latch', 0], ['scout-cache', 1]] as const)('makes %s and the manuscript usable immediately and after reload', (reward, option) => {
    const s = make(); huntStart(s);
    const target = HUNT_ACTIONS.find(it => it.id === reward)!;
    move(s, target.x, target.z); s.step(1/60, emptyCommand()); expect(s.chooseStoryOption(option)).toBe(true);
    action(s, reward); action(s, 'chapel-pages');
    const visible = (game: CampaignSim) => inventoryItems(game.rewards.profile, 'christian', { mode: 'campaign', point: game.storyPoint })
      .filter(it => it.campaign?.reward === reward || it.campaign?.reward === 'chapel-pages');
    const items = visible(s); expect(items).toHaveLength(2);
    const campaignProfile = migrate(JSON.parse(JSON.stringify(s.rewards.profile)));
    const resumed = new CampaignSim({ hero: 'christian', campaignMission: 2, campaignProfile, seed: 22, godMode: true });
    expect(visible(resumed).map(it => it.uid)).toEqual(items.map(it => it.uid));
  });
  it('freezes attacks on the same tick that a district performance starts',()=>{
    const s=make();huntStart(s);move(s,0,110);const before=[s.playerTf.x,s.playerTf.z];const c=emptyCommand();c.light=true;c.moveY=1;s.step(1/60,c);
    expect(s.choreography.active).toBe(true);expect(s.player.attack).toBeNull();expect([s.playerTf.x,s.playerTf.z]).toEqual(before);
  });
  it('plays timed performances without accepting attacks or skipping',()=>{
    const s=make();toScene(s,2);while(!s.storyBeat.sequence){const v=s.storyBeat.visit;if(v)move(s,v.x,v.z);confirm(s);}
    const beat=s.storyBeatIndex;s.step(.1,emptyCommand());const t=s.choreography.elapsed;
    confirm(s);expect(s.storyBeatIndex).toBe(beat);expect(s.choreography.active).toBe(true);expect(s.aliveEnemies()).toHaveLength(0);expect(s.choreography.elapsed).toBeGreaterThan(t);
    perform(s);expect(s.storyBeatIndex).toBe(beat+1);
  });
  it('cannot skip the hunt; offers alternate physical routes and finite encounters',()=>{
    const s=make();huntStart(s);const beat=s.storyBeatIndex;confirm(s);s.advanceStory();expect(s.storyBeatIndex).toBe(beat);
    move(s,0,110);s.step(1/60,emptyCommand());perform(s);s.step(1/60,emptyCommand());expect(s.aliveEnemies().length).toBeGreaterThan(0);expect(s.aliveEnemies().length).toBeLessThanOrEqual(8);
    clearNearby(s);expect(s.hunt.cleared.has('orchard')).toBe(true);const xp=s.rewards.receipts.length;clearNearby(s);expect(s.rewards.receipts).toHaveLength(xp);
    expect(currentObjective(s)?.target).toBeTruthy();expect(HUNT_ENCOUNTERS.length).toBe(11);
  });
  it('makes rescue/scout rewards mutually exclusive and saves checkpoints safely',()=>{
    const s=make();huntStart(s);move(s,-150,160);s.step(1/60,emptyCommand());expect(s.pendingChoice).toBeTruthy();expect(s.chooseStoryOption(0)).toBe(true);
    action(s,'granary-latch');expect(campaignInventory(s.rewards.profile,'christian').items.some(i=>i.campaign?.reward==='granary-latch')).toBe(true);
    expect(s.chooseStoryOption(1)).toBe(false);action(s,'bell-rope');
    const p=migrate(JSON.parse(JSON.stringify(s.rewards.profile)));const resumed=new CampaignSim({hero:'christian',campaignMission:2,campaignProfile:p,seed:22,godMode:true});
    expect(resumed.hunt.active).toBe(true);expect(resumed.hunt.choice).toBe('rescue');expect(resumed.hunt.actions.has('bell-rope')).toBe(true);expect(resumed.playerTf.x).toBeCloseTo(s.hunt.checkpoint[0]);
  });
  it('replaces the Prince’s AI slot when a human companion joins',()=>{
    const s=make();huntStart(s);joinCoopCompanion(s,{hero:'wayward',level:1});s.step(.1,emptyCommand(),emptyCommand());expect(s.hunt.prince?.hidden).toBe(true);
  });
  it('stages P2 as an untargetable spectator outside the hunt without hiding the scripted Prince',()=>{
    const s=make(), c=joinCoopCompanion(s,{hero:'wayward',level:1})!;
    const input=emptyCommand();input.moveY=1;input.light=true;input.ability1=true;
    for(const scene of [1,4,7,11,12]) {
      (s as any).setScene(scene,false);const t=s.world.get(c.e,'tf')!,a=s.world.get(c.e,'actor')!,before=[t.x,t.z],hp=a.hp;
      for(let i=0;i<10;i++)s.step(1/60,emptyCommand(),input);
      expect(c.spectator).toBe(true);expect(s.coopStoryPlayable).toBe(false);expect(targetable(s,c)).toBe(false);
      expect([t.x,t.z]).toEqual(before);expect(c.swingMotion).toBeUndefined();expect(s.humanCmd.light).toBe(false);
      s.opts.godMode=false;hitCompanion(s,c,50,0,0);s.opts.godMode=true;expect(a.hp).toBe(hp);
      expect(s.storyActors.filter(a=>a.id==='wayward').every(a=>!a.hidden)).toBe(true);
    }
    (s as any).setScene(10,false);perform(s);s.step(.1,emptyCommand(),input);
    expect(s.coopStoryPlayable).toBe(true);expect(c.spectator).toBe(false);expect(targetable(s,c)).toBe(true);expect(c.swingMotion).toBeDefined();expect(s.hunt.prince?.hidden).toBe(true);
  });
  it('completes an alternate quarry/beacon route, three boss phases, escape and book ending',()=>{
    const s=make();huntStart(s);action(s,'quarry-winch');action(s,'beacon');expect(s.hunt.wardBroken&&s.hunt.signalsStopped).toBe(true);
    expect(findObjectiveRoute(s.arena.grid,s.playerTf,{x:30,z:600,radius:3}).length).toBeGreaterThan(0);
    move(s,30,565);clearNearby(s);expect(s.hunt.cleared.has('abbey')).toBe(true);move(s,30,600);s.step(1/60,emptyCommand());
    const boss=s.hunt.boss;expect(boss).toBeGreaterThanOrEqual(0);expect(s.world.get(boss,'enemy')?.model).toBe('ash_witch');
    const a=s.world.get(boss,'actor')!;a.hp=a.maxHp*.65;s.step(1/60,emptyCommand());expect(s.hunt.bossPhase).toBe(2);perform(s);a.hp=a.maxHp*.3;s.step(1/60,emptyCommand());expect(s.hunt.bossPhase).toBe(3);perform(s);
    s.damageEnemy(boss,10000,{source:'other',ignoreBlock:true});s.step(1/60,emptyCommand());s.step(1/60,emptyCommand());expect(s.hunt.defeated).toBe(true);
    toScene(s,11);const earned=s.rewards.receipts.length;move(s,0,25);confirm(s);perform(s);expect(s.storySceneIndex).toBe(12);expect(s.rewards.receipts).toHaveLength(earned);
    for(let guard=0;guard<80&&!s.completed;guard++){if(s.storyBeat.sequence){perform(s);continue;}const v=s.storyBeat.visit;if(v)move(s,v.x,v.z);confirm(s);}
    expect(s.completed).toBe(true);expect(s.phase).toBe('over');expect(s.rewards.profile.campaign?.checkpoints?.[2]).toBeUndefined();
    expect(s.rewards.receipts.some(r=>r.hero==='wayward')).toBe(true);expect(s.rewards.profile.heroes.christian.xp).toBeGreaterThan(0);
  });
});
