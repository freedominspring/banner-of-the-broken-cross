import type { CampaignSim } from './campaign-sim';
import type { StoryActor } from './campaign-story';
import type { MeshBuilder } from '../engine/render/mesh';
import { appendMissionThreeEffects } from './mission-three-mechanics';

const LENGTHS: Record<string, number> = { 'cafe-flood': 12, 'crown-vision': 7, 'fire-arrival': 6, 'sword-intervention': 5, 'water-cup': 5, 'share-apple': 5, 'hoop-catch': 6, 'serve-stew': 5, 'gate-lift': 5, 'witch-escape': 7, 'ruth-memorial': 5, 'dreamless-rest': 5, 'cart-brace': 3, 'ford-leap': 4, 'wood-ambush': 3, 'witch-phase': 3 };
Object.assign(LENGTHS, { 'm3-black': 1.4, 'm3-soul-spray': 5, 'm3-research-months': 7, 'm3-copy-page': 5, 'm3-wayward-toast': 5, 'm3-king-dream': 5, 'm3-adviser-page': 4, 'm3-fold-invocation': 4, 'm3-blue-light': 5, 'm3-crowd-thins': 5, 'm3-compare-brands': 5, 'm3-deck-repair': 3, 'm3-bilge-drain': 3 });
/** In-engine, simulation-clock performances. No browser timers, background
 * combat or input QTE can kill a player while a story animation owns control. */
export class CampaignChoreography {
  active = false; kind = ''; elapsed = 0; completedKey = ''; private key = ''; private advancing = false;
  playerPose: { anim: string; phase?: number; unarmed?: boolean } | null = null;
  private actors = new Map<StoryActor, [number, number]>();
  constructor(private sim: CampaignSim) {}
  get duration() { return LENGTHS[this.kind] ?? 4; }
  get black() { return this.active && ['cafe-flood', 'crown-vision', 'witch-escape', 'dreamless-rest', 'm3-black', 'm3-research-months'].includes(this.kind) ? Math.max(0, Math.min(1, (this.elapsed - this.duration + .8) / .8)) : 0; }
  reset() { this.active = false; this.elapsed = 0; this.completedKey = ''; this.playerPose = null; this.actors.clear(); }
  start(kind: string, key: string, advancing = true) {
    if (this.active || this.completedKey === key) return false;
    this.active = true; this.kind = kind; this.key = key; this.elapsed = 0; this.advancing = advancing; this.playerPose = null;
    for (const a of this.sim.storyActors) if (a.id === 'wayward') a.hidden = false;
    if (['cafe-flood','fire-arrival'].includes(kind)) this.sim.emit({ t: 'visionSound', kind: 'water' });
    if (['crown-vision','witch-escape'].includes(kind)) this.sim.emit({ t: 'visionSound', kind: 'thunder' });
    if (kind === 'm3-soul-spray') { this.sim.emit({ t: 'visionSound', kind: 'water' }); this.sim.emit({ t: 'visionSound', kind: 'thunder' }); }
    this.actors = new Map(this.sim.storyActors.map(a => [a, [a.x, a.z]])); return true;
  }
  step(dt: number) {
    if (!this.active) return;
    this.elapsed += dt; const s = this.sim, t = this.elapsed, f = Math.min(1, t / this.duration);
    const actor = (id: string) => s.storyActors.find(a => a.id === id);
    const pose = (id: string, anim: string, phase?: number) => {
      const a = actor(id); if (!a) return; a.anim = anim; a.animSpeed = 1; a.scriptPhase = phase;
      a.performance = { role: 'Authored story performance', cue: this.kind, owner: 'story', elapsed: t, token: this.key };
    };
    if (this.kind.startsWith('m3-')) {
      this.playerPose = { anim: 'idle', unarmed: true };
      if (this.kind === 'm3-soul-spray') { const soul=actor('shipwrecked_soul'); if(soul){pose('shipwrecked_soul',t<2?'talk':'idle');soul.hidden=t>=2;} this.playerPose={anim:'reach',unarmed:true}; }
      else if (this.kind === 'm3-research-months') this.playerPose={anim:t<5?'write':'sit',unarmed:true};
      else if (this.kind === 'm3-copy-page') {pose('basement_machinist','write');pose('basement_elder','interact');pose('basement_youth','write');this.playerPose={anim:'write',unarmed:true};}
      else if (this.kind === 'm3-wayward-toast') {const prince=actor('wayward');if(prince&&t<3)s.npcs.walk(prince,0,-20,2.4,dt);else pose('wayward','offer');for(const a of s.storyActors)if(!['bard','wayward'].includes(a.id))pose(a.id,'offer');}
      else if (this.kind === 'm3-king-dream') pose('king_charles',t%1.5<.75?'reach':'idle');
      else if (this.kind === 'm3-adviser-page') {pose('councilor',t<2?'interact':'offer');pose('bard','reach');}
      else if (this.kind === 'm3-deck-repair') this.playerPose={anim:'repair',unarmed:true};
      else if (this.kind === 'm3-bilge-drain') this.playerPose={anim:'interact',unarmed:true};
      else if (this.kind === 'm3-fold-invocation') {this.playerPose={anim:'interact',unarmed:true};pose('wayward','idle');}
      else if (this.kind === 'm3-blue-light') this.playerPose={anim:t<3?'offer':'idle',unarmed:true};
      else if (this.kind === 'm3-crowd-thins') for(const id of ['mourner','medieval_mother']){const a=actor(id);if(a)s.npcs.walk(a,id==='mourner'?-32:32,34,2.2,dt);}
      else if (this.kind === 'm3-compare-brands') {this.playerPose={anim:'offer',unarmed:true};pose('christian',t<1.8?'idle':'offer');}
    } else if (this.kind === 'fire-arrival') {
      this.playerPose = t < 1.4 ? { anim: 'roll', phase: t / 1.4, unarmed: true } : { anim: 'cough', unarmed: true };
      pose('wayward', 'run'); const prince = actor('wayward'); if (prince) s.npcs.walk(prince, -2.5, 87, 2.5, dt);
      for (const a of s.storyActors) if (!['bard', 'wayward'].includes(a.id)) pose(a.id, t < 2 ? 'reach' : 'idle');
    } else if (this.kind === 'sword-intervention') {
      const councilor = actor('councilor'), prince = actor('wayward');
      if (t < 1.5) { if (councilor) s.npcs.walk(councilor, .7, 85, 2.4, dt); if (prince) s.npcs.walk(prince, -.8, 86, 2.4, dt); }
      else { pose('councilor', 'light1', Math.min(.45, (t - 1.5) / .8)); pose('wayward', 'parry', Math.min(1, (t - 1.5) / .32)); }
      if (councilor) { councilor.armed = true; councilor.yaw = Math.PI; }
      if (prince) { prince.armed = true; prince.yaw = 0; }
      this.playerPose = { anim: 'idle', unarmed: true };
    } else if (this.kind === 'water-cup') { pose('wayward', t < 2.5 ? 'pour' : 'offer'); this.playerPose = { anim: t < 3 ? 'idle' : 'offer', unarmed: true }; }
    else if (this.kind === 'share-apple') { this.playerPose = { anim: t < 2.6 ? 'apple' : 'offer', unarmed: true }; pose('wayward', 'offer'); }
    else if (this.kind === 'serve-stew') { pose('widow', t < 2.4 ? 'ladle' : 'offer'); pose('wayward', 'sit'); this.playerPose = { anim: 'offer', unarmed: true }; }
    else if (this.kind === 'hoop-catch') {
      const child = actor('medieval_child'), mother = actor('medieval_mother');
      if (child && t < 3.5) s.npcs.walk(child, 5, 24, 2.3, dt);
      if (mother) { if (t < 2.5) s.npcs.walk(mother, 6, 24, 1.5, dt); else pose('medieval_mother', 'offer'); }
    } else if (this.kind === 'gate-lift') { pose('gate_soldier', 'gate_lift', Math.min(1, t / 2.4)); pose('injured_scout', 'direct'); pose('wayward', 'ready'); }
    else if (this.kind === 'cafe-flood') { for (const a of s.storyActors) pose(a.id, t < 3 ? 'idle' : 'reach'); this.playerPose = { anim: t < 5 ? 'idle' : 'reach', unarmed: true }; }
    else if (this.kind === 'crown-vision') { pose('crowned_child', 'sit'); this.playerPose = { anim: 'idle', unarmed: true }; }
    else if (this.kind === 'ruth-memorial') { pose('wayward', 'mourn'); this.playerPose = { anim: 'idle', unarmed: true }; }
    else if (this.kind === 'dreamless-rest') this.playerPose = { anim: 'sit', unarmed: true };
    else if (this.kind === 'witch-escape') this.playerPose = { anim: 'cast', phase: Math.min(1, t / 4), unarmed: false };
    else if (this.kind === 'cart-brace') pose('wayward', 'reach');
    else if (['wood-ambush','witch-phase'].includes(this.kind)) { pose('wayward', 'ready'); this.playerPose = { anim: 'ready' }; }
    else if (this.kind === 'ford-leap') {
      const a = actor('wayward'), start = a && this.actors.get(a);
      if (a && start) { a.x = start[0] + f * 4; a.z = start[1] + f * 6; a.y = (s.arena.terrainHeight?.(a.x, a.z) ?? 0) + Math.sin(f * Math.PI) * 2.3; pose('wayward', 'dodge', f); }
    }
    s.playerTf.px = s.playerTf.x; s.playerTf.py = s.playerTf.y; s.playerTf.pz = s.playerTf.z;
    s.playerTf.vx = s.playerTf.vy = s.playerTf.vz = 0;
    if (t >= this.duration && s.canAdvanceSpeech()) {
      const advancing = this.advancing; this.active = false; this.completedKey = this.key; this.playerPose = null;
      for (const a of s.storyActors) { a.scriptPhase = undefined; a.y = (s.arena.terrainHeight?.(a.x, a.z) ?? 0) + (a.groundOffset ?? 0); }
      if (advancing) s.advanceStory();
    }
  }
}

export function appendCampaignPerformance(m: MeshBuilder, s: CampaignSim) {
  appendMissionThreeEffects(m, s);
  const c = s.choreography; if (!c.active) return;
  const t = c.elapsed, prince = s.storyActors.find(a => a.id === 'wayward'), player = s.playerTf;
  if (c.kind === 'm3-soul-spray') {
    const y=s.arena.terrainHeight?.(0,44)??3;
    if(t>=2&&t<4)for(let k=0;k<30;k++){const a=k*Math.PI*.47,r=(t-2)*1.4+.2;m.box(Math.sin(a)*r-.035,y+(k%6)*.25,44+Math.cos(a)*r-.035,Math.sin(a)*r+.035,y+(k%6)*.25+.08,44+Math.cos(a)*r+.035,[.44,.7,.83],9);}
    if(t>2.3&&t<2.65)for(let k=0;k<6;k++)m.box(k%2*.2-.1,y+k*3,43.9,k%2*.2+.1,y+(k+1)*3,44.1,[.68,.85,1],9);
  } else if (c.kind === 'm3-adviser-page') {const a=s.storyActors.find(a=>a.id==='councilor');if(a)m.box(a.x-.3,(a.y??0)+1.2,a.z-.2,a.x+.3,(a.y??0)+1.23,a.z+.4,[.78,.7,.51],12);}
  else if (c.kind === 'm3-copy-page')for(const x of [-5,0,5])m.box(x-.6,.9,20,x+.6,.93,21,[.78,.7,.51],12);
  else if (c.kind === 'cafe-flood') {
    const y = Math.min(3.4, Math.max(.02, (t - 1) * .34)); m.floor(-17, -17, 17, 17, y, [.2, .43, .53], 8);
    for (let i = 0; i < 7; i++) m.floor(-16, -15 + i * 5 + Math.sin(t + i) * .2, 16, -14.9 + i * 5 + Math.sin(t + i) * .2, y + .01, [.42, .66, .68], 8);
  } else if (c.kind === 'gate-lift') {
    const captain=s.storyActors.find(a=>a.id==='gate_soldier');
    if(captain){const y=(captain.y??0)+1+Math.sin(Math.min(1,t/2.4)*Math.PI/2)*.65;m.box(captain.x-1.6,y,captain.z-.6,captain.x+1.6,y+.16,captain.z-.4,[.36,.26,.16],2);}
  } else if (c.kind === 'fire-arrival') {
    const f = Math.max(0, 1 - t / 4); m.floor(-3, 84, 3, 90, .03, [.15, .39, .5], 8);
    if (f > 0) for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6, x = Math.cos(a) * 2, z = 87 + Math.sin(a) * 2; m.box(x - .08, .2, z - .08, x + .08, 4 * f, z + .08, [1, .32, .05], 9); }
  } else if (['water-cup', 'share-apple', 'serve-stew'].includes(c.kind)) {
    const f = Math.max(0, Math.min(1, (t - 2) / 2)), from = prince ?? { x: -3, z: 2 };
    const x = from.x * (1 - f) + player.x * f + .45, z = from.z * (1 - f) + player.z * f + .15;
    m.box(x - .12, 1.05, z - .12, x + .12, 1.25, z + .12, c.kind === 'share-apple' ? [.65, .17, .08] : [.64, .57, .4], 2);
  } else if (c.kind === 'hoop-catch') {
    const child = s.storyActors.find(a => a.id === 'medieval_child'); if (!child) return;
    const x = child.x + .65, z = child.z + .4;
    for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6, b = (k + 1) * Math.PI / 6; m.quad([x + Math.cos(a) * .55, .57 + Math.sin(a) * .55, z], [x + Math.cos(a) * .49, .57 + Math.sin(a) * .49, z], [x + Math.cos(b) * .49, .57 + Math.sin(b) * .49, z], [x + Math.cos(b) * .55, .57 + Math.sin(b) * .55, z], [0, 0, 1], [.43, .29, .13], 2); }
  } else if (c.kind === 'witch-escape') {
    m.quad([-4, 0, 32], [-4, 8, 32], [4, 8, 32], [4, 0, 32], [0, 0, -1], [.72, .48, .2], 9);
    for (let i = 0; i < 6; i++) { const x = -9 + i * 3.5; m.box(x, 0, 39 + i % 2 * 4, x + 2, 25 + i * 5, 41 + i % 2 * 4, [.27, .2, .15], 2); for (let j = 1; j < 15; j++) m.box(x, j * 2, 38.8 + i % 2 * 4, x + 2.1, j * 2 + .12, 39.1 + i % 2 * 4, [.63, .48, .24], 4); }
  }
}
