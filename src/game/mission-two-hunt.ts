import type { CampaignSim } from './campaign-sim';
import type { EnemyId } from './data/enemies';
import type { StoryChoice } from './campaign-story';
import type { MeshBuilder } from '../engine/render/mesh';

export interface HuntSave {
  cleared: string[]; actions: string[]; choice?: 'rescue' | 'scout'; checkpoint: [number, number]; defeated: boolean;
  /** Original village roster slots still guarding a silenced alarm. */
  villageGuards?: number[];
}
type Encounter = { id: string; x: number; z: number; enemies: EnemyId[]; branch?: 'rescue' | 'scout'; cue?: string };
const squad = (count: number, id: EnemyId = 'hooded_servant') => Array.from({ length: count }, () => id);
export const HUNT_ENCOUNTERS: readonly Encounter[] = [
  { id: 'orchard', x: 0, z: 110, enemies: [...squad(6), ...squad(4, 'orc_shieldbearer')], cue: 'cart-brace' },
  { id: 'granary', x: -150, z: 160, enemies: [...squad(7), ...squad(2, 'orc_archer')], branch: 'rescue' },
  { id: 'ford', x: 145, z: 170, enemies: [...squad(6), ...squad(2, 'orc_spearman'), ...squad(2, 'orc_archer'), 'orc_brute'], cue: 'ford-leap' },
  { id: 'mill', x: 245, z: 225, enemies: [...squad(8), ...squad(2, 'orc_archer'), ...squad(2, 'cultist_invoker')] },
  { id: 'village', x: 20, z: 290, enemies: [...squad(8), ...squad(4, 'orc_shieldbearer'), ...squad(4)] },
  { id: 'chapel', x: -175, z: 325, enemies: [...squad(9), ...squad(2, 'orc_spearman')] },
  { id: 'tower', x: 130, z: 345, enemies: [...squad(4), ...squad(2, 'orc_shieldbearer'), ...squad(3, 'orc_archer'), 'cultist_invoker'] },
  { id: 'ridge', x: 285, z: 390, enemies: [...squad(4, 'orc_spearman'), ...squad(2, 'orc_archer')], branch: 'scout' },
  { id: 'wood', x: -30, z: 440, enemies: [...squad(8), ...squad(6, 'gray_hound'), ...squad(2, 'orc_spearman')], cue: 'wood-ambush' },
  { id: 'quarry', x: 220, z: 495, enemies: [...squad(6), ...squad(4, 'orc_shieldbearer'), ...squad(4, 'orc_spearman'), ...squad(2, 'orc_brute')] },
  { id: 'abbey', x: 30, z: 565, enemies: [...squad(8), ...squad(4, 'orc_spearman')], cue: 'witch-phase' },
];
const WAVE_SIZE = 6;
type EncounterSpawn = { enemy: EnemyId; rewardKey: string; index: number };
type Team = { pending: EncounterSpawn[]; live: { entity: number; spawn: EncounterSpawn }[] };
export const HUNT_ACTIONS = [
  { id: 'sluice-west', title: 'Open the western sluice catch', x: 238, z: 219 }, { id: 'sluice-east', title: 'Open the eastern sluice catch', x: 252, z: 219 }, { id: 'sluice-main', title: 'Open the millrace gate', x: 245, z: 225 },
  { id: 'quarry-winch', title: 'Sever the quarry ward feed', x: 220, z: 495 }, { id: 'bell-rope', title: 'Cut the village alarm rope', x: 20, z: 290 }, { id: 'beacon', title: 'Topple the watchtower beacon', x: 130, z: 345 },
  { id: 'granary-latch', title: 'Free the granary captives', x: -150, z: 160 }, { id: 'scout-cache', title: 'Recover the ridge scout’s blade', x: 285, z: 390 },
  { id: 'orchard-load', title: 'Release the hanging orchard load', x: 6, z: 107 }, { id: 'wood-log', title: 'Cut the hanging log', x: -25, z: 435 },
  { id: 'chapel-pages', title: 'Recover the chapel manuscript', x: -179, z: 329 }, { id: 'gate-vial', title: 'Take the medic’s healing vial', x: -12, z: 14 }, { id: 'abbey-vial', title: 'Drink from the abbey recovery cache', x: 30, z: 540 },
] as const;

export class MissionTwoHunt {
  readonly cleared = new Set<string>(); readonly actions = new Set<string>();
  choice: 'rescue' | 'scout' | undefined; pendingChoice?: StoryChoice;
  checkpoint: [number, number] = [0, 5]; defeated = false; boss = -1; bossPhase = 0;
  private teams = new Map<string, Team>();
  private villageGuards?: number[];
  private gateOpen?: boolean;
  private allyCooldown = 0; private allySwing = 0; private allyTarget = -1;
  constructor(private sim: CampaignSim) {}
  get active() { return this.sim.missionId === 2 && this.sim.storyScene.zone === 'm2-marches' && !!this.sim.storyBeat.hunt; }
  get wardBroken() { return this.actions.has('quarry-winch') || ['sluice-west', 'sluice-east', 'sluice-main'].every(id => this.actions.has(id)); }
  get signalsStopped() { return this.actions.has('bell-rope') || this.actions.has('beacon'); }
  get prince() { return this.sim.storyActors.find(a => a.id === 'wayward'); }
  snapshot(): HuntSave {
    const villageGuards = this.villageGuards?.filter(index => !this.sim.encounterRewardSettled(`hunt:village:${index}`));
    return { cleared: [...this.cleared], actions: [...this.actions], choice: this.choice, checkpoint: [...this.checkpoint], defeated: this.defeated,
      ...(villageGuards ? { villageGuards } : {}) };
  }
  reset(saved?: HuntSave) {
    this.cleared.clear(); this.actions.clear(); this.teams.clear(); this.pendingChoice = undefined; this.choice = undefined; this.defeated = false; this.boss = -1; this.bossPhase = this.allyCooldown = this.allySwing = 0;
    this.checkpoint = [0, 5];
    this.villageGuards = saved?.villageGuards?.slice();
    this.gateOpen = undefined;
    if (saved) { saved.cleared.forEach(id => this.cleared.add(id)); saved.actions.forEach(id => this.actions.add(id)); this.choice = saved.choice; this.checkpoint = [...saved.checkpoint]; this.defeated = saved.defeated; }
    if (this.sim.storyScene.zone === 'm2-marches') this.gate(this.wardBroken && this.signalsStopped);
  }
  private gate(open: boolean) {
    if (this.gateOpen === open) return;
    this.gateOpen = open;
    const grid = this.sim.arena.grid; grid.fill(12, 548, 48, 553, i => { grid.navCost[i] = open ? 1 : 0; grid.solid[i] = open ? 0 : 8; }); this.sim.flowTimer = 0;
  }
  choose(index: number) {
    if (!this.pendingChoice || index < 0 || index > 1) return false;
    this.choice = index === 0 ? 'rescue' : 'scout'; this.pendingChoice = undefined;
    this.sim.emit({ t: 'message', text: this.choice === 'rescue' ? 'Chosen: granary rescue. Scout’s Edge is forgone for this attempt.' : 'Chosen: ridge scout. Ropekeeper’s Clasp is forgone for this attempt.', kind: 'info' });
    this.sim.saveCheckpoint(); return true;
  }
  private threats(x: number, z: number, radius = 35) { return this.sim.aliveEnemies().filter(e => { const t = this.sim.world.get(e, 'tf')!; return Math.hypot(t.x - x, t.z - z) < radius; }); }
  private safePoint(x: number, z: number): [number, number] | null {
    const grid = this.sim.arena.grid, hit = { x: 0, z: 0, hit: false };
    for (let radius = 0; radius < 12; radius++) for (let k = 0; k < 12; k++) {
      const a = k * Math.PI / 6, px = x + Math.cos(a) * radius, pz = z + Math.sin(a) * radius, cell = grid.cellAt(px, pz);
      grid.collide(px, pz, .6, hit); if (cell >= 0 && grid.navCost[cell] > 0 && !hit.hit) return [px, pz];
    }
    return null;
  }
  private spawn(id: EnemyId, x: number, z: number, rewardKey: string, witch = false) {
    const point = this.safePoint(x, z); if (!point) return -1;
    const s = this.sim, e = s.spawnEnemy(id, ...point), en = s.world.get(e, 'enemy')!, actor = s.world.get(e, 'actor')!;
    const rules = s.campaignEncounterRules;
    const baselineHp = witch ? 458 : id === 'orc_brute' ? 97 : id === 'orc_shieldbearer' ? 59 : id === 'gray_hound' ? 49 : 37;
    const hp = Math.round(baselineHp * rules.health);
    actor.maxHp = actor.hp = hp; en.dmg = (witch ? 12 : id === 'orc_brute' ? 10 : 6) * rules.damage;
    s.setEncounterRewardKey(e, rewardKey);
    en.def = { ...en.def, hp, dmg: en.dmg, windup: Math.max(.8, en.def.windup), recover: Math.max(.8, en.def.recover), armor: Math.min(7, en.def.armor), range: witch ? 22 : en.def.range };
    en.speed *= .82; if (witch) en.model = 'ash_witch'; else if (id === 'gray_hound') en.model = 'thorn_bound';
    return e;
  }
  private roster(encounter: Encounter) {
    const roster = encounter.enemies.map((enemy, index) => ({ enemy, index, rewardKey: `hunt:${encounter.id}:${index}` }));
    if (encounter.id !== 'village' || !this.actions.has('bell-rope')) return roster;
    const remaining = roster.filter(spawn => !this.sim.encounterRewardSettled(spawn.rewardKey));
    if (!this.villageGuards) {
      // Older checkpoints only record the rope and kill receipts. Recover the
      // unfinished wave without re-enabling reinforcements or reusing rewards.
      const wave = Math.floor((remaining[0]?.index ?? 0) / WAVE_SIZE);
      this.villageGuards = remaining.filter(spawn => Math.floor(spawn.index / WAVE_SIZE) === wave).map(spawn => spawn.index);
    }
    const guards = this.villageGuards;
    return remaining.filter(spawn => guards.includes(spawn.index));
  }
  step(dt: number) {
    if (!this.active) return;
    const s = this.sim, p = s.playerTf;
    if (this.defeated) { s.advanceStory(); return; }
    if (this.boss >= 0 && s.world.get(this.boss, 'actor')?.dead) { this.stepBoss(); return; }
    if (!this.choice && !this.pendingChoice && (Math.hypot(p.x + 150, p.z - 160) < 28 || Math.hypot(p.x - 285, p.z - 390) < 28)) {
      this.pendingChoice = { prompt: 'One detour before the abbey assault. Choosing either reward waives the other for this attempt; replay Mission Two to obtain it.', options: [
        { id: 'rescue', title: 'Granary rescue · Ropekeeper’s Clasp', description: '+6% health accessory. Forgo Scout’s Edge this attempt.', beats: [] },
        { id: 'scout', title: 'Ridge scout · Scout’s Edge', description: '+6% melee accessory. Forgo Ropekeeper’s Clasp this attempt.', beats: [] },
      ] }; return;
    }
    for (const encounter of HUNT_ENCOUNTERS) {
      if (this.cleared.has(encounter.id) || encounter.branch && this.choice !== encounter.branch || encounter.id === 'abbey' && !(this.wardBroken && this.signalsStopped)) continue;
      let team = this.teams.get(encounter.id); const distance = Math.hypot(p.x - encounter.x, p.z - encounter.z);
      if (!team && distance < 27) {
        team = { pending: this.roster(encounter), live: [] }; this.teams.set(encounter.id, team);
        s.emit({ t: 'message', text: `${encounter.id === 'wood' ? 'Branches snap. The clearing is surrounded.' : `Minions at the ${encounter.id}.`} Keep your guard and use the open flanks.`, kind: 'warn' });
        if (encounter.cue) { s.choreography.start(encounter.cue, `hunt-cue:${encounter.id}`, false); return; }
      }
      if (!team) continue;
      team.live = team.live.filter(({ entity }) => !s.world.get(entity, 'actor')?.dead && s.world.isAlive(entity));
      if (distance > 95 && team.live.length) {
        // Retreat suspends only surviving enemies; defeated enemies are never
        // recreated for another reward. No distant frozen army gates a quest.
        team.pending.unshift(...team.live.map(({ spawn }) => spawn));
        for (const { entity } of team.live) { s.releaseTokens(entity); s.discardStoryEnemy(entity); }
        // No AI, burn tick or reward may run on a suspended encounter.
        s.world.flush();
        team.live = []; continue;
      }
      if (distance > 55) continue;
      if (!team.live.length && team.pending.length && s.aliveEnemies().length < 8) {
        const count = Math.min(WAVE_SIZE, 8 - s.aliveEnemies().length, team.pending.length);
        for (let i = 0; i < count; i++) {
          const spawn = team.pending.shift()!, angle = i * Math.PI * 2 / count;
          const entity = this.spawn(spawn.enemy, encounter.x + Math.sin(angle) * 11, encounter.z + Math.cos(angle) * 11, spawn.rewardKey);
          if (entity >= 0) team.live.push({ entity, spawn }); else team.pending.push(spawn);
        }
      }
      if (!team.live.length && !team.pending.length) {
        this.cleared.add(encounter.id); s.reward(`mission-2:hunt:${encounter.id}`, `${encounter.id} secured`, 45);
        this.checkpoint = this.safePoint(encounter.x, encounter.z - 8) ?? [encounter.x, encounter.z]; s.saveCheckpoint();
        s.emit({ t: 'message', text: `${encounter.id} secured · explore its supplies or continue toward the abbey.`, kind: 'info' });
      }
    }
    this.stepAlly(dt);
    if (this.wardBroken && this.signalsStopped) this.gate(true);
    if (this.cleared.has('abbey') && p.z > 575 && this.boss < 0) {
      this.boss = this.spawn('cultist_invoker', 30, 610, 'hunt:witch', true); this.bossPhase = 1;
      s.emit({ t: 'message', text: 'The Ash Witch · break her command. Watch the staff and the ritual circle.', kind: 'warn' });
    }
    if (this.boss >= 0) this.stepBoss();
  }
  private stepAlly(dt: number) {
    const s = this.sim, a = this.prince; if (!a) return;
    if (s.companions.some(c => c.human)) { a.hidden = true; return; } a.hidden = false;
    this.allyCooldown = Math.max(0, this.allyCooldown - dt);
    if (this.allySwing > 0) {
      const before = this.allySwing; this.allySwing = Math.max(0, this.allySwing - dt); a.anim = 'light1'; a.scriptPhase = Math.min(1, 1 - this.allySwing / .7);
      if (before > .4 && this.allySwing <= .4) {
        const tf = s.world.get(this.allyTarget, 'tf'); if (tf && Math.hypot(tf.x - a.x, tf.z - a.z) < 3) s.damageEnemy(this.allyTarget, 10, { source: 'melee', hero: 'wayward', fromX: a.x, fromZ: a.z, knock: 1.8, noValor: true });
      }
      return;
    }
    a.scriptPhase = undefined;
    const enemies = this.threats(s.playerTf.x, s.playerTf.z, 25).filter(e => e !== this.boss);
    const nearest = enemies.sort((x, y) => { const tx = s.world.get(x, 'tf')!, ty = s.world.get(y, 'tf')!; return Math.hypot(tx.x - a.x, tx.z - a.z) - Math.hypot(ty.x - a.x, ty.z - a.z); })[0];
    if (nearest !== undefined) {
      const t = s.world.get(nearest, 'tf')!;
      if (Math.hypot(t.x - a.x, t.z - a.z) > 2.2) s.npcs.walk(a, t.x - 1, t.z, 4.6, dt);
      else if (this.allyCooldown <= 0) { this.allyCooldown = 1.8; this.allySwing = .7; this.allyTarget = nearest; a.yaw = Math.atan2(t.x - a.x, t.z - a.z); }
      else a.anim = 'ready';
    } else s.npcs.walk(a, s.playerTf.x - 2.5, s.playerTf.z - 1.5, 5.8, dt);
    a.y = s.arena.terrainHeight?.(a.x, a.z) ?? 0;
  }
  private stepBoss() {
    const s = this.sim, actor = s.world.get(this.boss, 'actor'); if (!actor) return;
    if (actor.dead) {
      this.defeated = true; s.reward('mission-2:witch-defeat', 'The witch’s command broken', 100);
      for (const e of s.aliveEnemies()) { s.releaseTokens(e); s.discardStoryEnemy(e); }
      for (const e of s.world.query('proj')) s.world.destroy(e);
      // The director runs before combat. Remove defeated summons and arrows
      // now, before this frame can turn a won encounter into a game over.
      s.world.flush();
      s.saveCheckpoint(); return;
    }
    const phase = actor.hp / actor.maxHp > .7 ? 1 : actor.hp / actor.maxHp > .35 ? 2 : 3;
    if (phase > this.bossPhase) {
      this.bossPhase = phase;
      const summons: EnemyId[] = phase === 2 ? ['gray_hound', 'orc_archer', 'orc_archer'] : squad(4);
      summons.forEach((id, i) => this.spawn(id, 18 + i * 8, 593, `hunt:witch:phase-${phase}:${i}`));
      s.choreography.start('witch-phase', `witch-phase:${phase}`, false);
      s.emit({ t: 'message', text: phase === 2 ? 'The staff strikes stone. A thorn-bound beast answers from the cloister.' : 'Her ward is breaking. Interrupt the final casting and press the opening.', kind: 'warn' });
    }
  }
  interact() {
    if (!this.active || this.defeated || this.pendingChoice) return;
    const s = this.sim, p = s.playerTf;
    const target = HUNT_ACTIONS.filter(a => !this.actions.has(a.id) && Math.hypot(p.x - a.x, p.z - a.z) < 5).sort((a, b) => Math.hypot(p.x - a.x, p.z - a.z) - Math.hypot(p.x - b.x, p.z - b.z))[0];
    if (!target) { s.emit({ t: 'message', text: 'Follow a gold route or explore another approach. Interact beside a mechanism, cache or rescue latch.', kind: 'info' }); return; }
    const id = target.id;
    if (id === 'granary-latch' && this.choice !== 'rescue' || id === 'scout-cache' && this.choice !== 'scout') return;
    if (!['bell-rope', 'orchard-load', 'wood-log'].includes(id) && this.threats(p.x, p.z, 20).length) { s.emit({ t: 'message', text: 'Clear the nearby attackers before working here.', kind: 'warn' }); return; }
    this.actions.add(id);
    if (this.wardBroken && this.signalsStopped) this.gate(true);
    if (id === 'bell-rope') {
      const team = this.teams.get('village');
      if (team) {
        this.villageGuards = team.live.map(({ spawn }) => spawn.index);
        team.pending = [];
      }
    }
    if (id === 'orchard-load' || id === 'wood-log') for (const e of this.threats(target.x, target.z, 14)) s.damageEnemy(e, 42, { source: 'other', heavy: true, guardBreak: true, knock: 6, fromX: target.x, fromZ: target.z });
    if (id === 'gate-vial' || id === 'abbey-vial') s.playerActor.hp = Math.min(s.playerActor.maxHp, s.playerActor.hp + s.playerActor.maxHp * .55);
    if (id === 'granary-latch' || id === 'scout-cache' || id === 'chapel-pages') this.item(id);
    if (id === 'granary-latch') for (const a of s.storyActors.filter(a => a.id === 'refugee_worker')) a.target = [-165, 148];
    s.reward(`mission-2:action:${id}`, target.title, id.includes('vial') ? 24 : 36);
    s.emit({ t: 'message', text: `${target.title} · complete${this.wardBroken && this.signalsStopped ? '. The abbey’s outer ward is open.' : ''}`, kind: 'info' });
    this.checkpoint = this.safePoint(target.x, target.z) ?? this.checkpoint; s.saveCheckpoint();
  }
  private item(id: string) {
    const s = this.sim, profile = s.rewards.profile;
    if (profile.stash.some(i => i.owner === s.player.hero && i.campaign?.reward === id)) return;
    profile.stash.push({ uid: `m2-${id}-${Date.now().toString(36)}`, name: id === 'granary-latch' ? 'Ropekeeper’s Clasp' : id === 'scout-cache' ? 'Scout’s Edge' : 'Chapel Witness Manuscript', owner: s.player.hero, slot: 'attunement', rarity: 'uncommon', ilvl: 5, affixes: [{ id: id === 'granary-latch' ? 'hpMul' : id === 'scout-cache' ? 'meleeDmg' : 'magicDmg', v: .06 }], level: 0, rerolls: 0, campaign: { mission: 2, reward: id, essential: id === 'chapel-pages' } });
  }
  objective() {
    if (!this.active) return null;
    const s = this.sim, p = s.playerTf;
    if (this.pendingChoice) return { id: 'hunt-choice', title: 'Choose the rescue or scout detour', instruction: 'Each route awards a different item; the other reward is forgone this attempt.' };
    const threats = this.threats(p.x, p.z, 38);
    if (threats.length) { const e = threats[0], tf = s.world.get(e, 'tf')!; return { id: `hunt-enemy:${e}`, title: e === this.boss ? `Ash Witch · phase ${this.bossPhase}` : `Break the minion formation · ${threats.length} nearby`, instruction: 'Block, flank and use heavy strikes against shields. Wayward watches your flank.', x: tf.x, z: tf.z, radius: 2, enemy: true }; }
    if (this.defeated) return { id: 'hunt-done', title: 'The witch is beaten', instruction: 'The story continues automatically.' };
    let goals = HUNT_ACTIONS.filter(a => !this.actions.has(a.id) && (!this.wardBroken && ['sluice-west', 'sluice-east', 'sluice-main', 'quarry-winch'].includes(a.id) || !this.signalsStopped && ['bell-rope', 'beacon'].includes(a.id)));
    if (!goals.length) return { id: 'hunt-abbey', title: this.cleared.has('abbey') ? 'Confront the witch in her court' : 'Assault the ruined abbey', instruction: 'The outer ward is broken. Take the open entrance; clear the defenders.', x: 30, z: this.cleared.has('abbey') ? 600 : 560, radius: 6 };
    goals = goals.sort((a, b) => Math.hypot(p.x - a.x, p.z - a.z) - Math.hypot(p.x - b.x, p.z - b.z));
    const next = goals[0]; return { id: `hunt:${next.id}`, title: next.title, instruction: 'This is one approach. The map shows the alternate mill/quarry and bell/beacon routes.', x: next.x, z: next.z, radius: 5 };
  }
}

export function appendHuntScenery(m: MeshBuilder, s: CampaignSim) {
  if (s.storyScene.zone !== 'm2-marches') return;
  const hunt = s.hunt, h = s.arena.terrainHeight!;
  if (!(hunt.wardBroken && hunt.signalsStopped)) m.quad([12, h(12, 550), 550], [12, h(12, 550) + 8, 550], [48, h(48, 550) + 8, 550], [48, h(48, 550), 550], [0, 0, -1], [.56, .26, .7], 9);
  for (const a of HUNT_ACTIONS) if (!hunt.actions.has(a.id)) {
    const y = h(a.x, a.z); const color = a.id.includes('vial') ? [.8, .18, .08] : [.8, .61, .24];
    m.box(a.x - .25, y + .2, a.z - .25, a.x + .25, y + .8, a.z + .25, color, a.id.includes('vial') ? 8 : 4);
  }
  if (hunt.boss >= 0 && !hunt.defeated) { const tf = s.world.get(hunt.boss, 'tf'); if (tf) m.floor(tf.x - 4, tf.z - 4, tf.x + 4, tf.z + 4, h(tf.x, tf.z) + .025, [.33, .15, .25], 9); }
}
