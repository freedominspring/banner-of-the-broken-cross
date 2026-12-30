import type { MeshBuilder } from '../engine/render/mesh';
import type { CampaignSim } from './campaign-sim';
import type { PlayerCommand } from './types';

export const MISSION_THREE_SHELTERS = [{x:-24,z:-62},{x:-32,z:-62},{x:60,z:30},{x:-60,z:38}];
/** Temporary narrative instruments never depend on buying, equipping or
 * retaining a saleable reward. Safe continuation recharges the carried veil. */
export class MissionThreeMechanics {
  charge=100; lit=false; revealT=0; suspicion=0; blue=0;
  private searchParty = new Set<number>();
  private escapeT=0;
  private searchStarted = false;
  constructor(private sim: CampaignSim) {}
  get active() {return this.sim.missionId===3;}
  private get alarmKey() { return `mission-3:${this.sim.storyScene.id}:inspection-alarm`; }
  private get alarmResolvedKey() { return `${this.alarmKey}:resolved`; }
  private startSearch() {
    if ([0, 1].every(slot => this.sim.encounterRewardSettled(`${this.alarmKey}:${slot}`))) { this.resolveSearch(); return; }
    for (const e of this.sim.spawnStorySearch(this.alarmKey)) this.searchParty.add(e);
    this.searchStarted = this.searchParty.size > 0;
  }
  private resolveSearch() {
    this.sim.discoveries.add(this.alarmResolvedKey);
    this.searchParty.clear(); this.searchStarted = false; this.escapeT = 0;
    this.sim.saveCheckpoint();
  }
  get research() {return this.active && ['m3-research-quarter','m3-factory'].includes(this.sim.storyScene.zone);}
  get knifeAvailable() {return this.active && this.sim.storyScene.zone==='m3-factory' && this.sim.discoveries.has('mission-3:action:m3-service-knife');}
  get playerArmed() {return this.knifeAvailable && !this.sim.choreography.active;}
  /** Override the authored body's default signature with the acquired prop. */
  get playerAttachment() {return this.playerArmed ? 'weapon_short' : undefined;}
  get weaponProvenance() {return this.playerArmed ? 'Plain service knife acquired at the factory maintenance rack.' : 'Unarmed story viewpoint; carried instruments and sheathed weapons remain stowed.';}
  get blueAvailable() {return this.active && (this.sim.storySceneIndex>13 || this.sim.storySceneIndex===13 && this.sim.storyBeatIndex>=this.sim.storyScene.beats.findIndex(b=>b.sequence==='m3-blue-light'));}
  reset() {
    this.charge=100;this.lit=this.research;this.revealT=this.suspicion=this.blue=this.escapeT=0;this.searchParty.clear(); this.searchStarted = false;
    if(this.active)this.clearConsumables();
  }
  /** No scene in this chapter grants the generic Horde starter/refill belt. */
  private clearConsumables() {
    for(const slot of this.sim.player.belt)slot.n=0;
    this.sim.player.healOverT=this.sim.player.saltT=0;
  }
  restore() {
    this.reset();
    for(const beat of this.sim.storyScene.beats.slice(0,this.sim.storyBeatIndex))this.action(beat.action);
    const soul=this.sim.storyActors.find(a=>a.id==='shipwrecked_soul');
    if(soul && this.sim.storyScene.beats.slice(0,this.sim.storyBeatIndex).some(b=>b.sequence==='m3-soul-spray'))soul.hidden=true;
    if (this.research && this.sim.discoveries.has(this.alarmKey) && !this.sim.discoveries.has(this.alarmResolvedKey)) this.startSearch();
  }
  action(action?: string) {
    if(!this.active||!action?.startsWith('m3-'))return;
    this.sim.discoveries.add(`mission-3:action:${action}`);
    if(action==='m3-lothen-on'){this.lit=true;this.charge=100;this.revealT=0;}
    if(action==='m3-lothen-off')this.lit=false;
    if(action==='m3-blue-breathe')this.blue=.7;
  }
  concealed(x: number,z: number) {
    const p=this.sim.playerTf;
    return this.research && this.lit && this.charge>0 && this.revealT<=0 && Math.hypot(x-p.x,z-p.z)<=6 && this.sim.arena.grid.los(p.x,p.z,x,z,p.y+.15);
  }
  /** Restrict the temporary story role, without editing earned progression.
   * The plain knife uses Natalie's economical native light cuts only. */
  command(c: PlayerCommand): PlayerCommand {
    if(!this.active)return c;
    const s=this.sim;
    this.clearConsumables();
    s.player.meleeSlot=-1; s.player.mode='melee';
    if(!this.blueAvailable){s.player.castCharge=s.player.circle=s.player.flame=s.player.ultT=0;s.player.bufHeavy=s.player.chargeT=0;}
    return { ...c,
      light: this.playerArmed && c.light, heavyPress: false, heavyHeld: false,
      firePress: false, fireHeld: false, alt: false, altHeld: false,
      ability1: false, ability2: false, ultimate: false,
      consumable: -1, consumableCycle: false, consumableUse: false,
      cycleMode: 0, quickSwap: false, swapInMode: false, quickMelee: false, swapMelee: false, cycleRanged: false, weaponRadial: false, radialPick: '',
    };
  }
  step(dt: number) {
    if(!this.active)return;
    const s=this.sim,c=s.cmd,p=s.playerTf;
    this.revealT=Math.max(0,this.revealT-dt);
    if(this.research) {
      if(c.blockHeld&&c.interactPress){this.lit=!this.lit;c.interactPress=c.jump=false;s.emit({t:'message',text:this.lit?'Portable Lothen lit · attacks break the veil':'Portable Lothen covered · remain behind cover',kind:'info'});}
      if(c.light||c.heavyPress||c.fireHeld||c.ability1||c.ability2||c.ultimate)this.revealT=3;
      const shelter=MISSION_THREE_SHELTERS.some(mark=>Math.hypot(mark.x-p.x,mark.z-p.z)<5);
      if(shelter){this.charge=Math.min(100,this.charge+18*dt);if(this.charge>20)this.lit=true;}
      else if(this.lit&&s.storyBeat.visit)this.charge=Math.max(0,this.charge-.45*dt);
      if(!this.charge)this.lit=false;
      const noticed=!!s.storyBeat.visit && s.storyActors.some(a=>a.id==='dominion_guard'&&Math.hypot(a.x-p.x,a.z-p.z)<10&&!this.concealed(p.x,p.z)&&s.arena.grid.los(a.x,a.z,p.x,p.z,p.y+1.6)&&Math.cos(a.yaw)*(p.z-a.z)+Math.sin(a.yaw)*(p.x-a.x)>0);
      this.suspicion=Math.max(0,Math.min(100,this.suspicion+(noticed?32:-22)*dt));
      if (this.suspicion >= 100 && !s.discoveries.has(this.alarmKey)) {
        s.discoveries.add(this.alarmKey);
        this.startSearch();
        s.saveCheckpoint();
        s.emit({ t:'message', text:'The inspector calls a search party. Stay hidden for six seconds beyond their reach or defend yourself with the service knife.', kind:'warn' });
      }
      if (s.discoveries.has(this.alarmKey) && !s.discoveries.has(this.alarmResolvedKey) && !this.searchStarted && s.storyBeat.visit) this.startSearch();
      const living = new Set(s.aliveEnemies());
      for (const e of this.searchParty) if (!living.has(e)) this.searchParty.delete(e);
      if (this.searchStarted && !this.searchParty.size) this.resolveSearch();
      const escaped = this.searchParty.size > 0 && this.concealed(p.x,p.z) && [...this.searchParty].every(e => { const t = s.world.get(e,'tf'); return !t || Math.hypot(t.x-p.x,t.z-p.z) > 12; });
      this.escapeT = escaped ? this.escapeT + dt : 0;
      if (this.escapeT >= 6) {
        for (const e of this.searchParty) s.discardStoryEnemy(e);
        s.world.flush(); this.resolveSearch();
        s.emit({ t:'message', text:'The search passes without finding Natalie.', kind:'info' });
      }
    }
    if(this.blueAvailable){const target=c.blockHeld?.85:.25;this.blue+=(target-this.blue)*Math.min(1,dt*3);if(c.light||c.fireHeld)this.blue*=.8;}
  }
}

export function appendMissionThreeEffects(m: MeshBuilder,s: CampaignSim) {
  if(s.missionId!==3)return;
  const kit=s.missionThree,p=s.playerTf,t=s.time;
  if(s.storyScene.zone==='m3-ship-upper') {
    const y=(s.arena.terrainHeight?.(0,-28)??0)+1.8;
    for(let k=0;k<8;k++){const a=t*.27+k*Math.PI/4,b=a+.035;m.quad([Math.cos(a)*.15,y+Math.sin(a)*.15,-28],[Math.cos(a)*1.2,y+Math.sin(a)*1.2,-28],[Math.cos(b)*1.2,y+Math.sin(b)*1.2,-28],[Math.cos(b)*.15,y+Math.sin(b)*.15,-28],[0,0,1],[.52,.34,.18],2);}
  }
  if(s.storyScene.zone==='m3-ship-lower'&&!s.discoveries.has('mission-3:action:m3-bilge')) {
    const drain=s.choreography.active&&s.choreography.kind==='m3-bilge-drain'?Math.max(0,1-s.choreography.elapsed/3):1;
    if(drain>0)m.floor(9,15,18,28,.82+drain*.12,[.17,.33,.4],8);
  }
  if(s.storyScene.zone==='m3-procession')for(const a of s.storyActors.filter(a=>a.id!=='christian')) {
    const x=a.x+.35,y=(a.y??0)+1.1,z=a.z+.25;
    m.box(x-.04,y,z-.04,x+.04,y+.45,z+.04,[.86,.77,.57],7);m.box(x-.03,y+.45,z-.03,x+.03,y+.56+Math.sin(t*6)*.02,z+.03,[1,.75,.32],9);
    if(a.id==='refugee_worker'){m.box(x-.4,y+.6,z,x+.4,y+1.5,z+.05,[.48,.3,.15],4);m.box(x-.04,y+.7,z-.01,x+.04,y+1.4,z+.06,[.9,.75,.36],4);m.box(x-.24,y+1.13,z-.02,x+.24,y+1.2,z+.07,[.9,.75,.36],4);}
  }
  if(kit.research&&kit.lit&&kit.charge>0)for(let k=0;k<40;k++) {
    const a=k*Math.PI/20,b=(k+1)*Math.PI/20,y=(s.arena.terrainHeight?.(p.x,p.z)??0)+.035;
    m.quad([p.x+Math.sin(a)*5.8,y,p.z+Math.cos(a)*5.8],[p.x+Math.sin(a)*6,y,p.z+Math.cos(a)*6],[p.x+Math.sin(b)*6,y,p.z+Math.cos(b)*6],[p.x+Math.sin(b)*5.8,y,p.z+Math.cos(b)*5.8],[0,1,0],[.29,.6,.76],9);
  }
  const blue=kit.blueAvailable?Math.max(kit.blue,s.choreography.kind==='m3-blue-light'&&s.choreography.active?Math.sin(s.choreography.elapsed/5*Math.PI):0):0;
  if(blue>.05){const x=p.x+.5,y=p.y+1.25,z=p.z+.15;m.box(x-.07,y,z-.07,x+.07,y+.13,z+.07,[.16,.45+blue*.45,1],9);for(let k=0;k<4;k++){const a=t+k*Math.PI/2;m.box(x+Math.sin(a)*.19-.025,y+.14,z+Math.cos(a)*.19-.025,x+Math.sin(a)*.19+.025,y+.19,z+Math.cos(a)*.19+.025,[.26,.67,1],9);}}
}
