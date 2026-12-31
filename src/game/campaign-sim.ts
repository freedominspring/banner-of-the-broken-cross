import { MISSION_TWO_ROUTE } from './mission-two-story';
import { MISSION_THREE_ROUTE } from './mission-three-story';
import { MissionThreeMechanics } from './mission-three-mechanics';
import { MissionTwoHunt } from './mission-two-hunt';
import { CampaignChoreography } from './campaign-choreography';
import { CAMPAIGN_ROUTE, type StoryActor } from './campaign-story';
import type { EnemyId } from './data/enemies';
import { HEROES } from './data/heroes';
import type { HeroId } from './data/heroes';
import type { Profile } from './meta/save';
import { newProfile } from './meta/save';
import { simOptionsFor } from './meta/loadout';
import { CampaignRewards, type CampaignXpReceipt } from './meta/campaign-rewards';
import { CampaignParty } from './campaign-party';
import { CampaignNpcs } from './campaign-npcs';
import { CampaignVision } from './campaign-vision';
import { emptyCommand, type InventoryPickupResult, type PlayerCommand, type RewardOwner } from './types';
import { CAMPAIGN_DISCOVERIES } from './campaign-expansion';
import { findObjectiveRoute } from './objectives';
import { buildCampaignCell, type CampaignCellId } from './campaign-cells';
import { FlowField } from '../engine/grid';
import { Sim, type EnemyKillContext, type SimOptions } from './sim';
import { CAMPAIGN_DIFFICULTIES, campaignCheckpoint, campaignDifficulty, markCampaignComplete, type CampaignStartMode } from './campaign';
import { applyCampaignSceneGear, checkpointCampaignInventory, grantCampaignReward, receiveCampaignItem, campaignInventory, type StoryPoint } from './meta/mode-inventory';
import { affixText, type Affix, type EquipSlot, type Item } from './meta/loot';

const TAVERN_FAVOR_BONUSES = new Map<string, { slot: EquipSlot; affixes: Affix[] }>([
  ['mended-wrap', { slot: 'body', affixes: [{ id: 'hpMul', v: .12 }, { id: 'staminaMul', v: .08 }] }],
  ['north-token', { slot: 'relic1', affixes: [{ id: 'resGain', v: .14 }, { id: 'meleeDmg', v: .08 }] }],
]);
class LocalCampaignFlow extends FlowField {
  override build(x: number, z: number, maxCost = 90) { super.build(x, z, maxCost); }
}

/** Mission 01 is a story performance, not a Horde variant. Dialogues are
 * advanced by the ordinary interact button (A / E); authored actors walk to
 * their marks while the player remains free to move around the location. */
export class CampaignSim extends Sim {
  storySceneIndex = 0;
  storyBeatIndex = 0;
  storyActors: StoryActor[] = [];
  storyAdvanceCount = 0;
  private activeStoryFight = -1;
  private reportedObjectiveBeat = -1;
  readonly rewards: CampaignRewards;
  readonly party: CampaignParty;
  readonly npcs: CampaignNpcs;
  readonly vision: CampaignVision;
  readonly choreography: CampaignChoreography;
  readonly hunt: MissionTwoHunt;
  readonly missionThree: MissionThreeMechanics;
  readonly missionId: 1 | 2 | 3;
  readonly discoveries = new Set<string>();
  completed = false;
  /** Presentation installs an actual-recording gate. Pure simulations retain
   * deterministic text-only behaviour, and audio never owns movement/exit. */
  canAdvanceSpeech: () => boolean = () => true;
  private onReward?: (receipt: CampaignXpReceipt, base: number, milestone: boolean) => void;
  private onCheckpoint?: () => void;
  private scenes: typeof CAMPAIGN_ROUTE[number][];
  private storyChoices: Record<string, string> = Object.create(null);
  private encounterEnemyKeys = new Map<number, string>();
  private rewardedEncounterKills = new Set<string>();

  constructor(options: SimOptions & { campaignMission?: 1 | 2 | 3; campaignStart?: CampaignStartMode; campaignProfile?: Profile; onCampaignCheckpoint?: () => void; onCampaignReward?: (receipt: CampaignXpReceipt, base: number, milestone: boolean) => void }) {
    // Campaign is authored as a solo story. Do not inherit the profile's
    // Horde AI companion loadout; the separate human co-op join flow can still
    // add Player 2 after the mission starts.
    const route = options.campaignMission === 3 ? MISSION_THREE_ROUTE : options.campaignMission === 2 ? MISSION_TWO_ROUTE : CAMPAIGN_ROUTE;
    const mission = options.campaignMission ?? 1;
    const saved = options.campaignProfile && options.campaignStart !== 'beginning' ? campaignCheckpoint(options.campaignProfile, mission) : undefined;
    const difficulty = campaignDifficulty(saved?.difficulty ?? options.difficulty);
    super({ ...options, difficulty, companions: [], hero: route[0].hero, arena: buildCampaignCell(route[0].zone as CampaignCellId), startRound: 1 });
    this.missionId = options.campaignMission ?? 1;
    this.scenes = route.map(scene => ({ ...scene, beats: scene.beats.map(beat => {
      if (beat.id !== 'tavern-choice' || !beat.choice) return beat;
      // Balance and purchase preview metadata stay outside the immutable
      // source text used by the recorded dialogue catalog.
      const options = beat.choice.options.map(option => {
        const id = option.beats.find(step => step.rewardItem)?.rewardItem?.id;
        const favor = id && TAVERN_FAVOR_BONUSES.get(id);
        return favor ? { ...option, description: `${option.description} Equips immediately · ${favor.affixes.map(affix => affixText(affix)).join(' · ')}.` } : option;
      });
      return { ...beat, choice: { ...beat.choice, options } };
    }) }));
    this.rewards = new CampaignRewards(options.campaignProfile ?? newProfile(), false, difficulty, this.missionId);
    this.onReward = options.onCampaignReward;
    this.onCheckpoint = options.onCampaignCheckpoint;
    this.party = new CampaignParty(this);
    this.npcs = new CampaignNpcs(this);
    this.vision = new CampaignVision(this);
    this.choreography = new CampaignChoreography(this);
    this.hunt = new MissionTwoHunt(this);
    this.missionThree = new MissionThreeMechanics(this);
    this.phase = 'combat';
    this.round = 1;
    this.phaseT = 0;
    this.toSpawn = 0;
    this.special = null;
    this.stats.roundsSurvived = 1;
    this.setScene(0, false);
    const checkpoint = options.campaignStart !== 'beginning' ? campaignCheckpoint(this.rewards.profile, this.missionId) : undefined;
    if (checkpoint) {
      // Branches replace beats. Restore the same branch before interpreting its
      // saved beat index, without replaying rewards or modifying source scenes.
      for (const scene of this.scenes) for (let index = 0; index < scene.beats.length; index++) {
        const beat = scene.beats[index], key = `${scene.id}:${beat.id}`;
        const option = beat.choice?.options.find(option => option.id === checkpoint.choices?.[key]);
        if (option) { this.storyChoices[key] = option.id; scene.beats.splice(index, 1, ...option.beats); }
      }
      for (const id of checkpoint.discoveries ?? []) this.discoveries.add(id);
      if (Array.isArray(checkpoint.rewardedEncounterKills)) for (const key of checkpoint.rewardedEncounterKills.slice(0, 300)) {
        if (typeof key === 'string' && key.length < 180) this.rewardedEncounterKills.add(key);
      }
      this.setScene(checkpoint.scene, false);
      this.storyBeatIndex = Math.min(checkpoint.beat, this.storyScene.beats.length - 1);
      for (const beat of this.storyScene.beats.slice(0, this.storyBeatIndex)) {
        this.party.action(beat.action);
        if (beat.move) {
          const actor = this.storyActors.find(actor => actor.id === beat.move![0]);
          if (actor) { actor.x = beat.move[1]; actor.z = beat.move[2]; actor.y = this.arena.terrainHeight?.(actor.x, actor.z) ?? 0; }
        }
      }
      if (this.hunt.active && checkpoint.hunt) {
        this.hunt.reset(checkpoint.hunt);
      }
      if (this.party.active && checkpoint.party) {
        const { charge, lit, carrying, following, dismissed } = checkpoint.party;
        Object.assign(this.party, { charge, carrying, following, dismissed });
        if (this.party.lothen) this.party.lothen.lit = lit;
      }
      const position = this.hunt.active && checkpoint.hunt ? this.hunt.checkpoint : checkpoint.position;
      if (position) {
        const [x, z] = position, hit = { x, z, hit: false }; this.arena.grid.collide(x, z, this.playerActor.radius, hit, (this.arena.terrainHeight?.(x, z) ?? 0) + .05);
        const cell = this.arena.grid.cellAt(x, z);
        if (!hit.hit && cell >= 0 && this.arena.grid.navCost[cell] > 0) { this.playerTf.x = this.playerTf.px = x; this.playerTf.z = this.playerTf.pz = z; this.playerTf.y = this.playerTf.py = this.arena.terrainHeight?.(x, z) ?? 0; }
      }
      if (this.party.carrying && this.party.lothen) { this.party.lothen.x = this.playerTf.x; this.party.lothen.z = this.playerTf.z; }
      this.missionThree.restore();
      this.setHero(this.storyScene.hero);
    }
    this.saveCheckpoint();
  }

  get storyScene() { return this.scenes[this.storySceneIndex]; }
  get storyBeat() { return this.storyScene.beats[this.storyBeatIndex]; }
  get storyPoint(): StoryPoint { return { mission: this.missionId, scene: this.storySceneIndex, beat: this.storyBeatIndex }; }
  get storyPlayerArmed() { return this.missionId === 3 ? this.missionThree.playerArmed : undefined; }
  get storyWeaponProvenance() { return this.missionId === 3 ? this.missionThree.weaponProvenance : undefined; }
  get coopStoryRole(): 'playable' | 'hunt-only' | 'unsupported' { return this.missionId === 1 ? 'playable' : this.missionId === 2 ? 'hunt-only' : 'unsupported'; }
  get coopStoryPlayable() { return this.coopStoryRole === 'playable' || this.coopStoryRole === 'hunt-only' && this.hunt.active && !this.choreography.active; }
  get campaignEncounterRules() { return CAMPAIGN_DIFFICULTIES[campaignDifficulty(this.opts.difficulty)]; }
  get pendingChoice() { return this.hunt.active ? this.hunt.pendingChoice : this.storyBeat.choice; }
  chooseStoryOption(index: number) {
    if (!this.canAdvanceSpeech()) return false;
    if (this.hunt.active) return this.hunt.choose(index);
    const choice = this.pendingChoice, option = choice?.options[index];
    if (!option) return false;
    this.storyChoices[`${this.storyScene.id}:${this.storyBeat.id}`] = option.id;
    this.storyScene.beats.splice(this.storyBeatIndex, 1, ...option.beats);
    this.storyAdvanceCount++;
    this.saveCheckpoint();
    this.emit({ t: 'message', text: `Chosen: ${option.title}. The other reward is forgone for this attempt.`, kind: 'info' }); return true;
  }
  get storyObjectiveText() {
    const beat = this.storyBeat;
    if (beat.visit) {
      const reached = Math.hypot(this.playerTf.x - beat.visit.x, this.playerTf.z - beat.visit.z) <= (beat.visit.radius ?? 2.5);
      return reached ? `Area reached: ${beat.visit.area} · press A to continue` : `Explore: ${beat.visit.area}`;
    }
    if (beat.encounter && this.activeStoryFight === this.storyBeatIndex) return `Defend yourself · ${this.aliveEnemies().length} remaining`;
    if (beat.encounter) return `Press A to face: ${beat.encounter.area}`;
    return '';
  }

  private setHero(hero: keyof typeof HEROES) {
    const next = HEROES[hero], actor = this.playerActor;
    const ratio = actor.maxHp > 0 ? actor.hp / actor.maxHp : 1;
    const changed = this.player.hero !== hero;
    const point = this.storyPoint;
    applyCampaignSceneGear(this.rewards.profile, this.storyScene, point);
    const progression = simOptionsFor(this.rewards.profile, hero, { mode: 'campaign', point });
    this.opts.heroLevel = progression.heroLevel; this.opts.rank = progression.rank;
    this.opts.heroAttributes = progression.heroAttributes; this.opts.skills = progression.skills;
    this.opts.persistentBonus = progression.persistentBonus;
    this.opts.combatLoadout = progression.combatLoadout;
    this.player.hero = hero; this.opts.hero = hero;
    actor.maxHp = Math.round(next.hp * this.opts.persistentBonus.hpMul * (1 + 0.08 * this.opts.heroAttributes.hp) * 1.25);
    actor.hp = Math.max(1, Math.min(actor.maxHp, actor.maxHp * ratio));
    this.player.focusMax = next.resource === 'focus' ? next.resourceMax + 10 * this.opts.heroAttributes.magic : 100 + 10 * this.opts.heroAttributes.magic;
    this.player.radianceMax = next.resource === 'radiance' ? next.resourceMax + 15 * this.opts.heroAttributes.magic : 150 + 15 * this.opts.heroAttributes.magic;
    this.player.focus = Math.min(this.player.focusMax, this.player.focus);
    this.player.radiance = Math.min(this.player.radianceMax, this.player.radiance);
    this.player.speedMul = 1 + 0.04 * this.opts.heroAttributes.speed;
    this.player.resGain = this.opts.persistentBonus.resGain;
    if (changed) {
      this.player.focus = Math.min(this.player.focusMax, 50 + 10 * this.opts.heroAttributes.magic);
      this.player.radiance = next.resource === 'radiance' ? Math.min(this.player.radianceMax, 80 + 15 * this.opts.heroAttributes.magic) : 0;
      this.player.attack = null; this.player.ultT = this.player.flame = this.player.wrath = this.player.stealthT = this.player.hasteT = 0;
      this.player.meleeSlot = -1;
    }
  }

  private setScene(index: number, fade: boolean) {
    this.vision.reset();
    for (const type of ['enemy', 'proj', 'pickup'] as const) for (const entity of this.world.query(type)) this.world.destroy(entity);
    this.world.flush();
    const scene = this.scenes[index];
    this.arena = buildCampaignCell(scene.zone as CampaignCellId);
    this.opts.arena = this.arena;
    this.flow = scene.zone === 'm2-marches' || scene.zone.startsWith('m3-') ? new LocalCampaignFlow(this.arena.grid) : new FlowField(this.arena.grid);
    this.flowTimer = 0; this.hash.clear(); this.interactables = [...this.arena.interactables];
    this.hazards.length = 0; this.tether = null; this.fireFront = null; this.revealLine = null; this.fontChannel = null;
    this.tokens.melee.clear(); this.tokens.ranged.clear();
    this.promptId = null; this.promptText = ''; this.promptCost = 0; this.promptHold = false;
    this.storySceneIndex = index; this.storyBeatIndex = 0; this.round = index + 1;
    this.activeStoryFight = -1; this.reportedObjectiveBeat = -1;
    this.setHero(scene.hero);
    const [x, z] = scene.spawn; const t = this.playerTf;
    t.x = t.px = x; t.z = t.pz = z; t.y = t.py = this.arena.terrainHeight?.(x, z) ?? 0; t.vx = t.vy = t.vz = 0; t.yaw = scene.yaw;
    this.player.state = 'free'; this.player.t = 0; this.player.lockTarget = -1;
    this.cmd.moveX = this.cmd.moveY = 0;
    for (const companion of this.companions) {
      companion.target = companion.focusE = -1; companion.holdX = x + 1; companion.holdZ = z;
      const ct = this.world.get(companion.e, 'tf');
      if (ct) { ct.x = ct.px = x + 1; ct.z = ct.pz = z; ct.y = ct.py = t.y; ct.vx = ct.vy = ct.vz = 0; }
    }
    this.storyActors = scene.actors.map(actor => ({ ...actor, y: (this.arena.terrainHeight?.(actor.x, actor.z) ?? actor.y ?? 0) + (actor.groundOffset ?? 0), target: undefined }));
    this.damageOwners.clear(); this.encounterEnemyKeys.clear();
    this.party.reset(); this.npcs.reset();
    this.choreography.reset(); this.hunt.reset(); this.missionThree.reset();
    this.syncCoopStoryRole();
    this.flow.build(x, z); this.flowCell = this.arena.grid.cellAt(x, z);
    this.storyAdvanceCount++;
  }

  override step(dt: number, command?: PlayerCommand, humanCommand?: PlayerCommand) {
    if (this.phase === 'over') return;
    this.syncCoopStoryRole();
    if (!this.coopStoryPlayable) this.humanCmd = humanCommand = emptyCommand();
    if (this.storyBeat.sequence && this.choreography.completedKey !== this.beatKey && !this.choreography.active) this.choreography.start(this.storyBeat.sequence, this.beatKey);
    if (this.choreography.active) {
      this.time += dt; this.npcs.step(dt); this.choreography.step(dt); return;
    }
    if (this.storyBeat.vision && this.vision.completedKey !== this.beatKey && !this.vision.active) this.vision.start(this.storyBeat.vision);
    if (!this.vision.active) {
      if (this.missionId === 3) command = this.missionThree.command(command ?? emptyCommand());
      if (this.storyScene.viewpoint === 'antagonist' && command) command = { ...command, light: false, heavyPress: false, heavyHeld: false, firePress: false, fireHeld: false, ability1: false, ability2: false, ultimate: false };
      super.step(dt, command, humanCommand); return;
    }
    if (command) this.cmd = command;
    this.time += dt;
    this.vision.step(dt, this.cmd, humanCommand);
  }

  completeVision() {
    this.reward(`${this.beatKey}:vision`, 'Witnessed the Storm', 36);
    this.advanceStory();
  }

  override stepDirector(dt: number) {
    if (this.phase !== 'combat') return;
    // Advancing a story beat can change the role during this very tick.
    this.syncCoopStoryRole();
    this.party.step(dt);
    this.npcs.step(dt);
    this.missionThree.step(dt);
    if (this.hunt.active) {
      this.hunt.step(dt);
      if (this.cmd.interactPress || this.cmd.jump) { this.cmd.jump = false; this.hunt.interact(); }
      return;
    }
    for (const d of CAMPAIGN_DISCOVERIES[this.storyScene.zone as CampaignCellId] ?? []) {
      const id = `${this.storyScene.id}:discovery:${d.id}`;
      if (this.discoveries.has(id) || Math.hypot(d.x - this.playerTf.x, d.z - this.playerTf.z) > 1.8) continue;
      this.discoveries.add(id); this.reward(id, d.name, 30);
      this.saveCheckpoint();
      this.emit({ t: 'message', text: d.text, kind: 'info' });
    }
    if (this.activeStoryFight >= 0 && !this.aliveEnemies().length && this.canAdvanceSpeech()) {
      this.reward(this.beatKey, 'Encounter cleared', this.storyBeat.xp ?? 45);
      this.activeStoryFight = -1;
      if (this.storyBeatIndex + 1 < this.storyScene.beats.length) this.storyBeatIndex++;
      this.setHero(this.storyScene.hero);
      this.storyAdvanceCount++;
      this.saveCheckpoint();
      this.emit({ t: 'message', text: 'The way is clear. Continue the story.', kind: 'info' });
      return;
    }
    // Xbox A is the familiar confirm/continue button in a story scene. Consume
    // its normal jump action here; keyboard E/F and the game’s interact action
    // remain supported as well.
    if (this.cmd.interactPress || this.cmd.jump) { this.cmd.jump = false; this.advanceStory(); }
  }
  protected override directorOwnsControl() { return this.choreography.active || this.hunt.active && this.hunt.defeated; }

  private syncCoopStoryRole() {
    if (!this.coopStoryPlayable) this.humanCmd = emptyCommand();
    for (const c of this.companions) if (c.human) {
      c.spectator = !this.coopStoryPlayable;
      if (c.spectator) { delete c.swingMotion; c.swingT = c.dodgeT = 0; }
    }
  }

  get beatKey() { return `mission-${this.missionId}:${this.storyScene.id}:${this.storyBeat.id ?? this.storyBeatIndex}`; }
  saveCheckpoint(notify = true) {
    if (this.completed) return;
    checkpointCampaignInventory(this.rewards.profile, this.player.hero, this.storyPoint);
    const campaign = this.rewards.profile.campaign ??= { completed: [] };
    (campaign.checkpoints ??= {})[this.missionId] = { scene: this.storySceneIndex, beat: this.storyBeatIndex, difficulty: this.opts.difficulty, rewardedEncounterKills: [...this.rewardedEncounterKills], choices: { ...this.storyChoices }, discoveries: [...this.discoveries], position: [this.playerTf.x, this.playerTf.z], ...(this.hunt.active ? { hunt: this.hunt.snapshot() } : {}), ...(this.party.active ? { party: { charge: this.party.charge, lit: this.party.lit, carrying: this.party.carrying, following: this.party.following, dismissed: this.party.dismissed } } : {}) };
    if (notify) this.onCheckpoint?.();
  }
  override finish(reason: Parameters<Sim['finish']>[0]) {
    if (this.outcome) return;
    // Only chapter extraction consumes Continue. A legacy demo ending keeps
    // its checkpoint and attempt purse without unlocking another chapter.
    if (this.completed && reason === 'extracted') markCampaignComplete(this.rewards.profile, this.missionId);
    else this.saveCheckpoint();
    super.finish(reason);
  }
  override spawnEnemy(id: EnemyId, x: number, z: number, options: Parameters<Sim['spawnEnemy']>[3] = {}) {
    const e = super.spawnEnemy(id, x, z, options), t = this.world.get(e, 'tf')!;
    const actor = this.world.get(e, 'actor')!, enemy = this.world.get(e, 'enemy')!;
    const rules = this.campaignEncounterRules;
    // Story beats have an authored difficulty curve, independent of hero
    // Mastery and of the endless Tower's round-ten health cliff.
    const baseline = .32 + .045 * Math.min(this.storySceneIndex, 10);
    actor.maxHp = actor.hp = Math.round(enemy.def.hp * baseline * rules.health * (enemy.elite ? 2.2 : 1));
    enemy.dmg = enemy.def.dmg * (.7 + .025 * Math.min(this.storySceneIndex, 10)) * rules.damage * (enemy.elite ? 1.4 : 1);
    t.y = t.py = this.arena.terrainHeight?.(x, z) ?? 0;
    return e;
  }
  setEncounterRewardKey(e: number, key: string) { this.encounterEnemyKeys.set(e, key); }
  encounterRewardSettled(key: string) { return this.rewardedEncounterKills.has(key); }
  discardStoryEnemy(e: number) { this.damageOwners.delete(e); this.encounterEnemyKeys.delete(e); this.world.destroy(e); }
  protected override canRewardEnemyKill(e: number) {
    const key = this.encounterEnemyKeys.get(e);
    if (!key) return true;
    if (this.rewardedEncounterKills.has(key)) return false;
    this.rewardedEncounterKills.add(key);
    // The Silver/drop observer may save immediately. Include the receipt and
    // already-awarded XP in that same snapshot before delivering Silver.
    this.saveCheckpoint(false);
    return true;
  }
  override bankLoot(item: Item, captured?: RewardOwner): void {
    const owner = captured ?? { hero: item.owner ?? this.player.hero, companion: -1, profileId: this.primaryProfileId };
    this.receiveInventoryLoot(item, owner);
  }
  protected override collectOwnedGear(item: Item, owner: RewardOwner): InventoryPickupResult {
    if (this.storyScene.viewpoint === 'antagonist') return 'ignored';
    // The client owns cross-profile/P2 routing. Preserve captured ownership.
    if (this.onInventoryPickup) return super.collectOwnedGear(item, owner);
    if (owner.profileId && this.primaryProfileId && owner.profileId !== this.primaryProfileId) return 'ignored';
    const result = receiveCampaignItem(this.rewards.profile, owner.hero, item, this.storyPoint);
    if (result === 'accepted') {
      checkpointCampaignInventory(this.rewards.profile, owner.hero, this.storyPoint);
      this.saveCheckpoint();
    }
    return result;
  }
  reward(key: string, label: string, base: number, milestone = true, hero = this.player.hero) {
    if (this.storyScene.viewpoint === 'antagonist') return;
    const receipt = this.rewards.award(key, hero, label, base, milestone);
    if (!receipt) return;
    this.publishReward(receipt, base, milestone);
  }
  private publishReward(receipt: CampaignXpReceipt, base: number, milestone: boolean) {
    const { key, hero, label } = receipt;
    if (receipt.valor) { const before = this.valor; this.addValor(receipt.valor, this.playerTf.x, this.playerTf.z); receipt.valor = this.valor - before; }
    checkpointCampaignInventory(this.rewards.profile, hero, this.storyPoint);
    this.onReward?.(receipt, base, milestone);
    this.emit({ t: 'message', text: `+${receipt.xp} XP${receipt.silver ? ` · +${receipt.silver} Silver` : ''} · ${label}${receipt.masteryUps ? ' · Level up! +1 attribute point' : ''}`, kind: 'info' });
    // The active hero receives a newly earned spell level immediately.
    if (hero === this.player.hero) this.setHero(hero);
    if (milestone && this.missionId === 2 && this.hunt.active && hero === 'christian' && !this.companions.some(c => c.human)) this.reward(`${key}:ally`, `${label} · Wayward’s part`, Math.max(1, Math.round(base * .5)), true, 'wayward');
  }
  override isConcealed(x: number, z: number) { return this.missionThree?.concealed(x, z) || this.party.concealed(x, z); }
  override killEnemy(e: number, source: string, kind: string, hit?: EnemyKillContext) {
    const eligible = this.world.get(e, 'actor')?.dead === false && !!this.world.get(e, 'enemy') && !!this.world.get(e, 'tf');
    const rewardKey = this.encounterEnemyKeys.get(e);
    const fresh = eligible && (!rewardKey || !this.rewardedEncounterKills.has(rewardKey));
    const owner = this.damageOwners.get(e) ?? { hero: this.player.hero, companion: -1 };
    const primary = owner.companion < 0 && (!owner.profileId || owner.profileId === this.primaryProfileId);
    const receipt = fresh && primary && this.storyScene.viewpoint !== 'antagonist'
      ? this.rewards.award(rewardKey ?? `mission-${this.missionId}:kill:${e}`, owner.hero, 'Enemy defeated', 4, false) : null;
    super.killEnemy(e, source, kind, hit);
    if (eligible && e === this.hunt.boss && this.hunt.active) {
      // A killing blow can land mid-system, before the remaining enemies and
      // arrows take their turns. Protect both seats for the handoff to the
      // director, where it is safe to flush the encounter's ECS entities.
      this.player.iframes = Math.max(this.player.iframes, .25);
      for (const c of this.companions) c.invulnT = Math.max(c.invulnT, .25);
    }
    if (receipt) this.publishReward(receipt, 4, false);
    else if (fresh && rewardKey) this.saveCheckpoint();
    if (eligible) this.encounterEnemyKeys.delete(e);
  }
  spawnStorySearch(rewardKey?: string) {
    const p = this.playerTf, spawned: number[] = [];
    for (const [index, dx] of [-4, 4].entries()) {
      const key = rewardKey && `${rewardKey}:${index}`;
      if (key && this.encounterRewardSettled(key)) continue;
      const route = findObjectiveRoute(this.arena.grid, p, { x: p.x + dx, z: p.z + 7, radius: 4 });
      const point = route[route.length - 1];
      if (!point) continue;
      const e = this.spawnEnemy('hooded_servant', point.x, point.z);
      if (key) this.setEncounterRewardKey(e, key);
      spawned.push(e);
    }
    return spawned;
  }

  override enemiesLeft() { return this.aliveEnemies().length; }
  override zoneOpen(zi: number) { return zi >= 0 && zi < this.zones.length; }
  override isLibraryFactionSplit() { return false; }

  advanceStory() {
    if (!this.canAdvanceSpeech()) return;
    const beat = this.storyBeat;
    if (this.choreography.active || beat.sequence && this.choreography.completedKey !== this.beatKey || beat.hunt && !this.hunt.defeated) return;
    if (beat.vision && this.vision.completedKey !== this.beatKey) return;
    if (this.activeStoryFight >= 0 || beat.choice) return;
    if (this.missionId === 3 && this.aliveEnemies().length && !beat.encounter) return;
    if (beat.visit) {
      const radius = beat.visit.radius ?? 2.5;
      if (Math.hypot(this.playerTf.x - beat.visit.x, this.playerTf.z - beat.visit.z) > radius) {
        if (this.reportedObjectiveBeat !== this.storyBeatIndex) {
          this.reportedObjectiveBeat = this.storyBeatIndex;
          this.emit({ t: 'message', text: `Explore the area: ${beat.visit.area}`, kind: 'info' });
        }
        return;
      }
      if (beat.visit.party && !this.party.ready(!!beat.visit.concealed)) {
        this.emit({ t: 'message', text: beat.visit.concealed ? 'Wait for all four friends inside the lit Lothen circle. Blue-lit shelters restore charge.' : 'Wait for all four friends to gather beside you.', kind: 'info' }); return;
      }
      if (this.missionId === 3 && beat.visit.concealed && !this.missionThree.concealed(this.playerTf.x, this.playerTf.z)) {
        this.emit({ t: 'message', text: 'Retrieve the record under the portable Lothen veil. Hold guard and interact to light it; blue service shelters restore charge.', kind: 'info' }); return;
      }
    }
    if (beat.encounter) {
      this.activeStoryFight = this.storyBeatIndex;
      for (const [index, [enemy, x, z]] of beat.encounter.enemies.entries()) {
        const entity = this.spawnEnemy(enemy as EnemyId, x, z);
        this.setEncounterRewardKey(entity, `${this.beatKey}:enemy:${index}`);
      }
      this.emit({ t: 'message', text: beat.encounter.area, kind: 'info' });
      return;
    }
    this.party.action(beat.action);
    this.missionThree.action(beat.action);
    if (beat.rewardItem) {
      const item = grantCampaignReward(this.rewards.profile, this.player.hero, beat.rewardItem, this.storyPoint);
      if (item) {
        const favor = TAVERN_FAVOR_BONUSES.get(beat.rewardItem.id);
        const ready = beat.action === 'm3-service-knife' ? 'attunement' : favor?.slot;
        if (ready) {
          if (favor) item.affixes = favor.affixes.map(affix => ({ ...affix }));
          campaignInventory(this.rewards.profile, this.player.hero).equipped[ready] = item.uid;
          this.emit({ t: 'message', text: `${item.name} equipped.`, kind: 'info' });
        }
        this.emit({ t: 'loot', name: item.name, rarity: item.rarity });
      }
    }
    if (beat.visit || beat.action && ['lothen-on', 'lothen-off', 'brace-slab'].includes(beat.action)) this.reward(this.beatKey, beat.visit?.area ?? beat.action!, beat.xp ?? (beat.action ? 36 : 24));
    if (beat.move) {
      const actor = this.storyActors.find(a => a.id === beat.move![0]);
      if (actor) { actor.target = [beat.move[1], beat.move[2]]; actor.anim = 'run'; }
    }
    this.storyAdvanceCount++;
    if (this.storyBeatIndex + 1 < this.storyScene.beats.length) { this.storyBeatIndex++; this.setHero(this.storyScene.hero); this.saveCheckpoint(); return; }
    this.reward(`mission-${this.missionId}:${this.storyScene.id}:complete`, 'Scene completed', 50);
    if (this.storySceneIndex + 1 < this.scenes.length) { this.setScene(this.storySceneIndex + 1, true); this.saveCheckpoint(); return; }
    this.completed = true; this.reward(`mission-${this.missionId}:complete`, 'Mission completed', 100);
    this.stats.roundsSurvived = this.scenes.length;
    for (const enemy of this.world.query('enemy')) this.world.destroy(enemy);
    this.world.flush();
    this.finish('extracted');
  }
}
