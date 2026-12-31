import { view as lbView } from './meta/leaderboard';
import { LEDGE } from './setpieces';
import { pilgrimOptions } from './meta/pilgrimage';
import { currentSlip, READING_TABLE, STRIP_POS, revealing } from './secrets';
// Game client: hero select → run (renderer, camera, input, HUD, FX, audio, barks, codex) → results.
// The Sim is authoritative; everything here is presentation and input.
import type { AudioEngine, Bus } from '../engine/audio';
import { VoiceEngine } from '../engine/voice';
import { Renderer, type LightU, type RenderViewport, type SceneU } from '../engine/render/renderer';
import { FramePacer } from '../engine/render/graphics';
import { nearestLights } from '../engine/render/light-selection';
import { SpriteLibrary, type SpritePoseOptions } from '../engine/render/sprites';
import { ModelLibrary } from '../engine/render/models';
import { SpellSprites } from './render/spell-sprites';
import { BrowserDevices } from '../engine/input/devices';
import { InputMapper, PAD } from '../engine/input/actions';
import { nativeAndroid } from '../engine/native-android';
import { finisherGlyph, glyph } from '../engine/input/glyphs';
import { DT, MAX_STEPS } from '../engine/loop';
import { Sim } from './sim';
import { HordeTowerSim, HORDE_GUIDE } from './horde-tower';
import { hordeWallOfferForPrompt } from './horde-prices';
import { floorLabel, FLOOR_HEIGHT, STAIR } from './horde-tower-map';
import { drawHordeWallDisplays } from './render/horde-tower';
import { preloadHordePurchaseArt } from './render/horde-wall-signs';
import { applyCombatView, CommandResolver } from './command';
import { OrbitCamera, worldToScreen } from './render/camera';
import { FirstPersonWeapon } from './render/first-person-weapon';
import { canDrawPadFirearm, firearmInHand } from './guns';
import { gameplayCameraContext } from './render/camera-context';
import { lookAt, mul } from '../engine/math';
import type { Grid } from '../engine/grid';
import { buildWorldMesh, h01 } from './render/world-mesh';
import { DynamicMeshCache, HordeHazardMeshCache } from './render/dynamic-cache';
import { MeshBuilder } from '../engine/render/mesh';
import { buildBackdrop } from './render/library-backdrop';
import { RadialMenu, companionSlices, weaponSlices } from './ui/radial';
import { openMap } from './ui/map';
import { playerModelMotion, enemyModelMotion, strikePhase, hasGroundDisplacement } from './render/model-motion';
import { healingBodyPose, healingHandPoint } from './render/healing-pose';
import { healingPosePhase } from './healing';
import { equippedAccessoryLayers, companionEquipmentProfile } from './render/equipment-layers';
import { fittedClothingOptions } from './render/clothing';
import { actorPortraitPath } from './render/actor-portrait';
import { openResults, type RunSummary } from './ui/results';
import { hordeDebriefData } from './ui/horde-debrief';
import type { Player, SimEvent } from './types';
import { CommandLatch } from './command-latch';
function clearCommandEdges(c: PlayerCommand) {
  c.execution = false;
  c.light = c.heavyPress = c.blockPress = c.dodge = c.firePress = c.alt = c.reload = c.ability1 = c.ability2 = c.ultimate = c.interactPress = c.lockOn = c.jump = c.quickSwap = c.swapInMode = c.quickMelee = c.swapMelee = c.cycleRanged = c.shoulderSwap = c.interactPrimed = c.consumableCycle = c.consumableUse = c.ping = false;
  c.cycleMode = 0; c.consumable = -1; c.radialPick = c.companionOrder = '';
}
import { Fx } from './render/fx';
import { Hud } from './ui/hud';
import { hudScale } from './ui/campaign-hud-layout';
import { canvasRect } from './ui/hud-placement';
import { AudioDirector } from './audio-director';
import { isTouchEnvironment, touchInput } from '../engine/input/mobile-input';
import { BarkDirector, SPEAKER_NAMES } from './barks';
import { VoiceLineSession } from './voice-playback';
import { campaignSpeechCue } from './campaign-speech';
import { canonicalSpeaker } from './voice-catalog';
import { VoiceAudioNotice, waitForVoiceAudio } from './voice-status';
import { CodexBook, codexTitle, codexCategory, CODEX } from './codex';
import { SubtitleLine, type SubtitleSettings } from './ui/subtitles';
import { MenuPanel, type Item } from './ui/menu';
import { saveRecovery } from './ui/profile-export';
import { openSettings, loadOptions, saveOptions, type GameOptions } from './ui/settings';
import { HEROES, type HeroId } from './data/heroes';
import { ENEMIES, MASKS, compositionFor } from './data/enemies';
import { CAMPAIGN_ROUTE } from './campaign-story';
import { MISSION_TWO_ROUTE } from './mission-two-story';
import { MISSION_THREE_ROUTE } from './mission-three-story';
import { npcRoutine } from './campaign-npcs';
import type { CampaignVision } from './campaign-vision';
import { HERO_MAGIC_SCHOOLS, MAGIC_SCHOOLS } from './data/magic';
import { ZONES } from './map';
import { HOLD_TIME } from './interact';
import { emptyCommand, type PlayerCommand } from './types';
import { PlaytestBot, SKILLED } from './bot';
import { hordeFirearmRule, loadSaveSlots, saveProfile, type HordeFirearmsRule, type Profile } from './meta/save';
import { previewBankedHordeExtraction, type Banked } from './meta/rewards';
import { ARTS, canBuyArt } from './meta/skills';
import { affixText, EQUIP_SLOTS, slotOf } from './meta/loot';
import { masterySkillTiers } from './meta/progression';
import { nearestFullHordeLoot, requestFullHordeLoot, type HordeLootAction } from './horde-loot-choice';
import { SKINS, recolorPixels } from './meta/skins';
import { drawHealthPotion } from './render/pickup';
import { chooseCoopPlayer } from './ui/coop';
import { chooseFirstHordeRules, hordeCoopDenial } from './ui/horde-firearms-choice';
import { removeCompanion, joinCoopCompanion, applyCompanionLoadout, clearGuestCombatInput, companionFinisherTarget, type Companion } from './companions';
import { clearPlayerCombatInput } from './player';
import { campaignDefinition, type CampaignStartMode } from './campaign';
import { appendCampaignPerformance } from './campaign-choreography';
import { appendHuntScenery } from './mission-two-hunt';
import { CampaignSim } from './campaign-sim';
import { ObjectiveNavigator } from './objectives';
import { drawObjectiveGlow } from './render/objective';
import type { CampaignBanked } from './meta/campaign-rewards';
import { GameplayInventory } from './meta/gameplay-inventory';
import { characterSilver } from './meta/character-inventory';
import { openCharacterInventory, CAMPAIGN_SHOPS, ARCHIVE_BANK_TAB, CHARACTER_PURSE_TAB } from './ui/character-inventory';
import { InventoryBrowser } from './ui/inventory-browser';
import { openProfileMenu } from './ui/profile-menu';
import { liveShopContext, profileShopContext } from './shop-previews';
import { EndLevelProgression } from './meta/end-level-progression';
import { openEndLevelTraining } from './ui/end-level-training';
import { announceLevelUps } from './ui/level-up-audio';
import { createCurrencyHud } from './ui/currency-hud';
import { instrumentPose, drawLothenVeil } from './render/lothen';
import { appendVisionMesh, drawVisionLeviathans, emitVisionWeather, visionScene } from './render/campaign-vision';

/** Keep the shared camera's zero-floor clamp/collision math in a positive local
 * frame. The fixed origin never changes between storeys; public eye/VP remain
 * global, and arena changes never reset either player's smoothing or facing. */
export class TowerCamera extends OrbitCamera {
  private readonly heightOrigin = -4 * FLOOR_HEIGHT;
  constructor(private floorHeight: (viewHeight: number) => number) { super(); }
  override snap(px: number, py: number, pz: number, yaw?: number) { super.snap(px, py - this.heightOrigin, pz, yaw); }
  override update(...args: Parameters<OrbitCamera['update']>) {
    const [dt, px, py, pz, grid, options] = args;
    const localGrid = Object.create(grid) as Grid;
    localGrid.raycast = (x0, z0, x1, z1, height = 1.5) => grid.raycast(x0, z0, x1, z1, Math.max(.2, height + this.heightOrigin - this.floorHeight(py)));
    super.update(dt, px, py - this.heightOrigin, pz, localGrid, options);
    this.eye[1] += this.heightOrigin; this.target[1] += this.heightOrigin;
    lookAt(this.view, this.eye, this.target, [options.shake[2], 1, 0]); mul(this.vp, this.proj, this.view);
  }
}

/** These legacy FX events carry XZ only. Events with explicit Y (hits, shots,
 * casts) have already been rebased by the authoritative tower simulation. */
export function handleWorldFx(fx: Fx, event: SimEvent, ground: (x: number, z: number) => number) {
  const local = ['parry', 'block', 'telegraph', 'enemyDeath', 'explosion', 'finisher'].includes(event.t);
  const first = fx.parts.length, previousLights = local ? new Set(fx.lights) : undefined;
  fx.handle(event);
  if (!local || !('x' in event) || !('z' in event)) return;
  const height = ground(event.x, event.z);
  for (let i = first; i < fx.parts.length; i++) fx.parts[i].y += height;
  for (const light of fx.lights) if (!previousLights!.has(light)) light.y += height;
}

export function updateFloorFx(fx: Fx, dt: number, floorHeight: number) {
  // Fx's bounce/death plane is local zero, including on negative storeys.
  for (const particle of fx.parts) particle.y -= floorHeight;
  fx.update(dt);
  for (const particle of fx.parts) particle.y += floorHeight;
}

const RUNTIME_SPRITE_IDS = [...new Set([
  ...Object.keys(HEROES), ...Object.keys(ENEMIES), ...Object.keys(MASKS).map(mask => `masked_eight_${mask}`),
  ...[...CAMPAIGN_ROUTE, ...MISSION_TWO_ROUTE, ...MISSION_THREE_ROUTE].flatMap(scene => [scene.playerModel ?? scene.hero, ...scene.actors.map(actor => actor.sprite ?? actor.id)]),
  'salome', 'nicanor', 'copyist', 'ash_witch', 'thorn_bound',
])];

function drawVisionSprites(sprites: SpriteLibrary, v: CampaignVision,
  player: { x: number; y: number; z: number; yaw: number; vx: number; vz: number },
  partner?: { x: number; y: number; z: number; yaw: number; vx: number; vz: number; hero: string },
  equipment?: { player?: SpritePoseOptions; partner?: SpritePoseOptions }) {
  const draw = (entity: number, id: string, p: typeof player, reach = false) => {
    const anim = v.swimming ? reach ? 'reach' : 'swim' : v.waterLevel > .9 ? 'reach' : Math.hypot(p.vx, p.vz) > .4 ? 'run' : 'idle';
    sprites.actor(entity, id, anim, p.yaw, p.x, p.y, p.z, [1, 1, 1, 1], 0, 1, 0, { unarmed: true,
      ...(entity===900001?equipment?.player:entity===900002?equipment?.partner:undefined) });
  };
  draw(900001, 'christian', player);
  if (partner) draw(900002, partner.hero, partner);
  if (!v.swimming) return;
  if (v.woman) draw(900003, 'natalie', { ...v.woman, vx: 1, vz: 0 }, v.woman.reaching);
}

export interface ClientOptions { ui: HTMLElement; audio: AudioEngine; subtitles: SubtitleSettings; back(): void; replayIntro?(): void; hero?: HeroId; seed?: number; /** playtest bot drives the hero (smoke tests, attract mode) */ bot?: boolean; startRound?: number; godMode?: boolean;
  /** M2: the persistent profile (gear, nodes, arts, belt, skins). Runs bank into it at the end */ profile?: Profile; difficulty?: 'pilgrim' | 'warden' | 'vigil' | 'legend'; /** back to the title from the results screen (hub flow) */ toTitle?(): void; /** Wardens' Gallery practice: kit applies, nothing is banked */ training?: boolean; /** optional second profile supplied by an automated host */ coopProfile?: Profile; /** dev/autoplay: companions without a profile (?companions=natalie,wayward) */ companions?: HeroId[]; /** campaign content id for one of the three authored missions */ campaignMission?: number; campaignStart?: CampaignStartMode }

const SCENE: SceneU = { sunDir: [0.35, 0.85, 0.25], sunCol: [0.5, 0.45, 0.42], skyCol: [0.26, 0.27, 0.34], groundCol: [0.14, 0.11, 0.09], fogCol: [0.115, 0.105, 0.115], fogDensity: 0.012, fogHeight: 7 };
const TAVERN_SCENE: SceneU = { sunDir: [0.2, 0.95, 0.12], sunCol: [0.52, 0.4, 0.27], skyCol: [0.26, 0.2, 0.15], groundCol: [0.22, 0.15, 0.1], fogCol: [0.14, 0.1, 0.075], fogDensity: 0.003, fogHeight: 8 };
const STORY_SCENES: SceneU[] = [TAVERN_SCENE,
  { ...SCENE, sunCol: [0.28, 0.34, 0.48], skyCol: [0.1, 0.14, 0.2], fogCol: [0.09, 0.12, 0.18], fogDensity: 0.008 },
  { ...SCENE, sunCol: [0.42, 0.34, 0.25], skyCol: [0.15, 0.11, 0.08], groundCol: [0.12, 0.09, 0.07], fogCol: [0.12, 0.09, 0.07], fogDensity: 0.006 },
  { ...SCENE, sunCol: [0.56, 0.68, 0.82], skyCol: [0.3, 0.48, 0.67], groundCol: [0.2, 0.27, 0.2], fogCol: [0.42, 0.55, 0.65], fogDensity: 0.003 },
  { ...SCENE, sunCol: [0.53, 0.46, 0.32], skyCol: [0.2, 0.17, 0.12], fogCol: [0.15, 0.12, 0.08], fogDensity: 0.005 },
  { ...SCENE, sunCol: [0.58, 0.27, 0.16], skyCol: [0.22, 0.1, 0.08], groundCol: [0.14, 0.09, 0.07], fogCol: [0.16, 0.08, 0.06], fogDensity: 0.009 },
  { ...SCENE, sunCol: [0.3, 0.4, 0.5], skyCol: [0.1, 0.15, 0.2], fogCol: [0.08, 0.12, 0.17], fogDensity: 0.008 }];
for (const storyScene of STORY_SCENES) storyScene.library = false;
function storyLighting(story: CampaignSim): SceneU {
  const zone=story.storyScene.zone, oldIndex=['tavern','alley','camp-barracks','hillside','council','ontario','basement'].indexOf(zone);
  if(oldIndex>=0)return STORY_SCENES[oldIndex];
  if(zone.startsWith('m3-ship-'))return {...STORY_SCENES[1],library:false,fogDensity:.006,sunCol:[.46,.52,.63],skyCol:[.19,.28,.38],groundCol:[.13,.16,.2]};
  if(zone==='m3-research-quarter'||zone==='m3-factory')return {...STORY_SCENES[6],library:false,fogDensity:.0035,sunCol:[.48,.50,.48],skyCol:[.28,.34,.36]};
  if(zone==='m3-tavern'||zone==='m3-research-room'||zone==='m3-basement'||zone==='m3-castle-study')return {...TAVERN_SCENE,library:false};
  if(zone==='m3-fire-square')return {...STORY_SCENES[3],library:false,sunCol:[.7,.4,.25],skyCol:[.48,.29,.25],fogCol:[.4,.28,.23],fogDensity:.003};
  return { ...STORY_SCENES[3], fogDensity: zone==='m2-marches'?.0018:.003, library:false, ...(zone.includes('room')||zone.includes('shop')||zone.includes('passage')?{sunCol:[.58,.48,.34] as [number,number,number],skyCol:[.25,.22,.18] as [number,number,number]}:{}) };
}

export async function startGame(o: ClientOptions) {
  const active = (window as any).__game;
  if (active?.stop?.() === false) return;
  const campaign = campaignDefinition(o.campaignMission);
  const hero = campaign?.initialHero ?? o.hero ?? await pickHero(o);
  if (!hero) { o.back(); return; }
  if (!campaign && !o.training && o.profile && !hordeFirearmRule(o.profile)
    && !await chooseFirstHordeRules(o.ui, o.profile, saveProfile, id => o.audio.play(id))) { o.back(); return; }
  await runGame(o, hero);
}

/** Refreshed heroes use their current painted identity, not an archived model. */
function heroPortraitCSS(id: HeroId) {
  return `background-image:url(${actorPortraitPath(id)}),radial-gradient(circle,#4a2a12,#120804);background-size:contain,auto;background-position:center;image-rendering:auto;`;
}
function pickHero(o: ClientOptions): Promise<HeroId | null> {
  return new Promise(res => {
    const ids: HeroId[] = ['christian', 'wayward', 'natalie'];
    const items = (): Item[] => [...ids.map(id => { const h = HEROES[id]; return { kind: 'button' as const, id, label: `${h.name}, ${h.title}`, hint: h.role, icon: heroPortraitCSS(id), action: () => { m.close(); res(id); } }; }),
      { kind: 'text', label: 'Kits', body: ids.map(id => { const h = HEROES[id]; const school = MAGIC_SCHOOLS[HERO_MAGIC_SCHOOLS[id]]; return `${h.name}: ${h.role}. ${h.signature}. Magic — ${school.name}: ${school.spells.join(' / ')}. Ultimate: ${h.ultimate.name}.`; }).join('\n') }];
    const m = new MenuPanel(o.ui, { title: 'Choose your hero', id: 'hero-select', tabs: [{ name: 'Heroes', items }], sound: id => o.audio.play(id), onBack: () => { m.close(); res(null); } });
  });
}

async function runGame(o: ClientOptions, hero: HeroId) {
  const opts: GameOptions = loadOptions();
  const endProgression = new EndLevelProgression();
  if (o.profile && !o.training) endProgression.register(o.profile, hero);
  let announcedLevels = false; let requestedExit: (() => void) | null = null;
  let levelUpAnnouncement: ReturnType<typeof announceLevelUps> | null = null;
  const campaign = campaignDefinition(o.campaignMission);
  let scene = campaign ? TAVERN_SCENE : SCENE;
  const canvas = document.getElementById('game') as HTMLCanvasElement; canvas.style.display = 'block';
  let r: Renderer;
  try { r = new Renderer(canvas, { roomWallAtlas: !campaign && !o.training, spriteQuality: opts.graphics.spriteQuality }); } catch (e) { const d = document.createElement('div'); d.textContent = 'WebGL2 is required: ' + String(e).slice(0, 300); console.error(e); Object.assign(d.style, { position: 'absolute', inset: '40% 10%', textAlign: 'center', fontSize: '20px' }); o.ui.appendChild(d); return; }
  const fpsWeapon = new FirstPersonWeapon(r.gl);
  void fpsWeapon.preload();
  // Nothing from a save (carry, a contract, a checkpoint, belt stock) is
  // consumed until all mandatory art, including Storm models, is usable.
  const voices = new VoiceEngine(o.audio);
  const indexReady = opts.audio.vo > 0 && opts.audio.master > 0 ? voices.warmManifest() : undefined;
  const sprites = new SpriteLibrary((src,baseOnly) => r.createTexture(src,false,baseOnly), tex => r.deleteTexture(tex)); r.characters = sprites;
  const stormModels = campaign?.id === 1 ? new ModelLibrary(r.gl) : undefined;
  r.models = stormModels;
  const spellSprites = new SpellSprites(r);
  const loading = document.createElement('div'); loading.textContent = 'Preparing character sprites…';
  loading.id = 'sprite-load-error'; loading.setAttribute('role', 'status');
  Object.assign(loading.style, { position: 'absolute', inset: '45% 10%', textAlign: 'center', color: '#f5d9a0', font: '22px Georgia' }); o.ui.appendChild(loading);
  try {
    await sprites.load('./sprites/manifest.json', RUNTIME_SPRITE_IDS,{resolution:opts.graphics.spriteResolution});
    await spellSprites.load();
    // Validate every scheduled NPC cue before a later scene can surprise the player.
    for (const story of [...CAMPAIGN_ROUTE, ...MISSION_TWO_ROUTE, ...MISSION_THREE_ROUTE]) for (const actor of story.actors) {
      const character = sprites.get(actor.sprite ?? actor.id);
      if (actor.id === 'lothen') continue;
      for (const anim of new Set(['idle', 'run', 'talk', ...npcRoutine(story.zone, actor).cues.map(cue => cue.anim)]))
        sprites.animation(character, anim, { unarmed: !actor.armed });
    }
    if (stormModels) {
      loading.textContent = 'Preparing Storm models…';
      await stormModels.load('./models/manifest.json', ['leviathan']);
    }
    // Only predict the first few ordinary enemies. Avoid loading the full roster.
    const firstWave = campaign?.id === 1 ? ['hooded_servant', 'masked_servant']
      : campaign?.id === 2 ? ['hooded_servant', 'orc_shieldbearer']
      : campaign?.id === 3 ? ['orc_grunt', 'orc_spearman', 'hooded_servant']
      : ['orc_grunt', 'hooded_servant'];
    sprites.warmFirstView(firstWave);
    await indexReady;
    loading.remove();
    o.audio.warmEffects();
  }
  catch (error) { voices.dispose(); console.error(error); sprites.dispose(); stormModels?.dispose(); spellSprites.dispose(); fpsWeapon.dispose(); r.dispose(); loading.setAttribute('role', 'alert'); loading.textContent = `Game art could not load. ${String(error).slice(0, 1800)}`; const back = document.createElement('button'); back.textContent = 'Return to menu'; back.onclick = () => { loading.remove(); canvas.style.display = 'none'; o.back(); }; loading.appendChild(back); return; }
  const inventory = new GameplayInventory({ profile: o.profile, hero, training: o.training, campaign: campaign ? { mission: campaign.id, start: o.campaignStart } : undefined });
  const gameProfile = inventory.profile;
  const pilgrim = o.profile && !o.training && !campaign ? pilgrimOptions(o.profile) : {}; const setPiece = o.profile && !o.training && !campaign && o.profile.setPieceNext === 'aseel_ledge' && o.profile.rank >= 16 && !o.profile.recruits.includes('aseel') ? { setPiece: 'aseel_ledge' as const } : {}; if (o.profile && !o.training && !campaign) { delete o.profile.pilgrimNext; delete o.profile.setPieceNext; } // Horde contracts survive Campaign and training.
  const simOptions = { hero, seed: o.seed ?? (Date.now() % 100000), startRound: o.startRound ?? 1, godMode: !!o.godMode, ...inventory.options(), ...(o.difficulty ? { difficulty: o.difficulty } : {}), ...(campaign ? { difficulty: o.difficulty ?? 'pilgrim' as const, startRound: 1 } : {}), ...pilgrim, ...setPiece, ...(o.companions?.length ? { companions: o.companions.map(h => ({ hero: h, level: 1 })), duoStrikes: true } : {}) };
  const campaignSim = campaign ? new CampaignSim({ ...simOptions, campaignMission: campaign.id as 1 | 2 | 3, campaignStart: o.campaignStart, omens: [], setPiece: '', campaignProfile: gameProfile, onCampaignCheckpoint: () => { inventory.syncCampaign(); if (gameProfile && !o.training) inventory.saveReward(gameProfile); }, onCampaignReward: (receipt, base, milestone) => {
    inventory.syncCampaign();
    if (gameProfile && !o.training) endProgression.register(gameProfile, receipt.hero);
    if (gameProfile && !o.training) inventory.saveReward(gameProfile);
    if (coopProfile && !o.training && coop && milestone && campaignSim?.coopStoryPlayable && devices.padAt(coop.padIndex)) {
      coopHero = coop.companion.hero;
      inventory.syncCampaign(coopProfile, coopHero);
      inventory.recipients.campaignRewards(coopProfile).award(`guest:${receipt.key}`, coopHero, receipt.label, base, true);
      inventory.saveReward(coopProfile);
    }
  } }) : null;
  const tower = !campaign && !o.training ? new HordeTowerSim({ ...simOptions, floorPurchaseHooks: inventory.floorPurchaseHooks }) : null;
  const hordeSessionRule: HordeFirearmsRule | undefined = tower ? (gameProfile && hordeFirearmRule(gameProfile)) || 'enabled' : undefined;
  if (tower) { tower.prepareOpeningRoutes(); preloadHordePurchaseArt(); void r.loadRoomWallAtlas('./ui/horde-room-walls.webp'); }
  const sim: Sim = campaignSim ?? tower ?? new Sim(simOptions);
  sim.practiceForms = !!o.training;
  inventory.bind(sim, campaignSim?.rewards);
  const replayPurse = !!(campaignSim && gameProfile?.inventory.session?.replay);
  sim.battleTally.join(sim.rewardOwner());
  for (const c of sim.companions) sim.battleTally.join(sim.rewardOwner(c.hero, c.slot));
  if (tower && gameProfile && !o.training) {
    sim.extractionBonusPreview = () => previewBankedHordeExtraction(gameProfile, {
      rounds: sim.stats.roundsSurvived, kills: sim.stats.kills, difficulty: sim.opts.difficulty,
      hordeBonusXp: tower.bonusXp, omens: sim.opts.omens,
      companions: sim.companions.filter(c => !c.human && !c.rewardProfile).map(c => c.hero),
    });
  }
  if (o.profile && !o.training) for (const c of sim.companions) endProgression.register(o.profile, c.hero);
  if(campaignSim)scene=storyLighting(campaignSim);
  // the persistent belt rides along: extra charges bought at the Farmers' Stalls are carried into this run
  if (gameProfile && !o.training && !campaign) { for (const bs of sim.player.belt) { bs.n += gameProfile.belt[bs.id] ?? 0; delete gameProfile.belt[bs.id]; } inventory.saveReward(gameProfile); }
  let banked: Banked | CampaignBanked | null = null; let coopProfile: Profile | null = o.coopProfile ?? null; let coopHero: HeroId | null = null;
  const recipients = inventory.recipients;
  const codex = CodexBook.forProfile(gameProfile, !!o.training);
  let knownEntries = codex.unlocked.size;
  const saveDiscoveries = () => {
    if (!gameProfile || o.training || knownEntries === codex.unlocked.size) return;
    gameProfile.codex = [...codex.unlocked]; knownEntries = codex.unlocked.size;
    inventory.saveReward(gameProfile);
  };
  const bank = (extracted: boolean) => {
    if (!inventory.finishSafely(extracted, [...codex.unlocked])) return false;
    banked = inventory.primaryBanked;
    return true;
  };
  sim.onRunEnd = reason => bank(reason === 'extracted');
  // Campaign character art follows the fixed story bible; player palette skins remain a Horde feature.
  const skinDef = !campaign && o.profile ? SKINS.find(x => x.id === o.profile!.heroes[hero].skin) : undefined;
  const bot = o.bot ? new PlaytestBot(SKILLED) : null;
  const devices = new BrowserDevices(canvas); devices.wantLock = true;
  const mapper = new InputMapper(opts.bindings, opts.input); const resolver = new CommandResolver();
  const floorHeight = () => (sim.arena.hordeFloor ?? 0) * FLOOR_HEIGHT;
  const groundHeight = (x: number, z: number) => sim.arena.hordeStair && z > STAIR.entry ? floorHeight() : sim.arena.terrainHeight?.(x, z) ?? floorHeight();
  const makeCamera = () => tower ? new TowerCamera(y => Math.round(y / FLOOR_HEIGHT) * FLOOR_HEIGHT) : new OrbitCamera();
  const cameraGridAt = (e: number) => tower?.floorForView(e).grid ?? sim.arena.grid;
  const android = !!nativeAndroid();
  const spawnYaw = sim.playerTf.yaw;
  const followYaw = () => campaignSim?.storyScene.yaw ?? spawnYaw;
  const authoredView = () => !!(campaignSim?.vision.active || campaignSim?.choreography.active);
  const cam = makeCamera();
  cam.snap(sim.playerTf.x, sim.playerTf.y, sim.playerTf.z, followYaw());
  const fx = new Fx();
  const dynamicMesh = new DynamicMeshCache();
  const campaignOverlay = new MeshBuilder();
  let overlayVertices = new Float32Array(0);
  const hazardMesh = new HordeHazardMeshCache();
  let renderedCell = '';
  let renderedArena = sim.arena;
  let renderedTower = '';
  function installWorld() {
    const world = buildWorldMesh(sim.arena);
    if (sim.arena.backdrop !== 'none') buildBackdrop(world);
    r.setWorld(world.toArray(), world.count);
    renderedCell = sim.arena.campaignCell ?? (tower ? `library:${tower.floor}` : 'library');
    renderedArena = sim.arena;
    renderedTower = tower?.sceneKey ?? '';
    fx.shafts.length = 0;
    for (const z of sim.arena.zones ?? ZONES) {
      if (z.id === 'sb') continue;
      const [x0, z0, x1, z1] = z.rect;
      for (let k = 0; k < 2; k++) { const u = h01(x0, z0, k), v = h01(z1, x1, k + 5); fx.shafts.push({ x: x0 + 3 + (x1 - x0 - 6) * u, z: z0 + 3 + (z1 - z0 - 6) * v, w: 2.5 + 2 * h01(u, v), tint: z.light }); }
    }
  }
  installWorld();
  const hudRoot = document.createElement('div'); hudRoot.id = 'hud-root'; Object.assign(hudRoot.style, { position: 'absolute', inset: '0', pointerEvents: 'none' }); o.ui.appendChild(hudRoot);
  const hud = new Hud(hudRoot); if (campaign) hud.campaign = campaign; const sub = new SubtitleLine(hudRoot, opts.subtitles, campaign ? '2vh' : '16vh'); sub.campaign = !!campaign;
  const currencyHud = createCurrencyHud(hudRoot);
  const chatterSub = campaign ? new SubtitleLine(hudRoot, opts.subtitles, '14vh') : null;
  const objectiveNavigator = new ObjectiveNavigator();
  const coopObjectiveNavigator = new ObjectiveNavigator();
  const storyCurtain = document.createElement('div'); Object.assign(storyCurtain.style, { position: 'absolute', inset: '0', zIndex: '8', opacity: '0', backgroundColor: '#000', backgroundPosition: 'center', backgroundSize: 'cover', backgroundRepeat: 'no-repeat', transition: 'opacity 650ms ease', pointerEvents: 'none' }); hudRoot.appendChild(storyCurtain);
  const visionCurtain = document.createElement('div'); visionCurtain.id = 'vision-curtain'; Object.assign(visionCurtain.style, { position: 'absolute', inset: '0', zIndex: '7', opacity: '0', background: '#000', transition: 'opacity 250ms ease', pointerEvents: 'none' }); hudRoot.appendChild(visionCurtain);
  const splitBar = document.createElement('div'); Object.assign(splitBar.style, { position: 'absolute', top: '0', bottom: '0', left: '50%', width: '2px', transform: 'translateX(-1px)', background: 'rgba(225,184,106,.75)', boxShadow: '0 0 12px rgba(225,184,106,.35)', display: 'none' }); hudRoot.appendChild(splitBar);
  const p2Status = document.createElement('div'); Object.assign(p2Status.style, { position: 'absolute', top: '14px', right: '18px', padding: '5px 9px', color: '#f4ddb0', background: 'rgba(8,5,10,.6)', border: '1px solid rgba(225,184,106,.5)', font: '13px Georgia,serif', display: 'none' }); hudRoot.appendChild(p2Status);
  const director = new AudioDirector(o.audio); director.startRun(!!campaign);
  let voiceNotice: VoiceAudioNotice | undefined;
  const voiceFailed = (cue: unknown, error?: string) => voiceNotice?.show(cue, error);
  const storySpeech = new VoiceLineSession(voices, voiceFailed, () => waitForVoiceAudio(o.audio));
  const chatterSpeech = new VoiceLineSession(voices, voiceFailed, () => waitForVoiceAudio(o.audio));
  voiceNotice = new VoiceAudioNotice(hudRoot, o.audio, () => campaignSim ? storySpeech.retry() : barks.retryFailed());
  let barkSequence = 0;
  const barks = new BarkDirector(hero, Math.random, b => {
    if (o.audio.busGain.vo <= 0 || o.audio.busGain.master <= 0) voiceNotice?.show(b, 'Voice volume muted');
    return chatterSpeech.sync({
      key: `bark:${++barkSequence}:${b.line.id}`, speaker: b.speaker, text: b.line.text, required: false,
      position: b.position ?? (canonicalSpeaker(b.speaker) === 'narrator' ? undefined : () => {
        const companion = sim.companions.find(c => c.hero === canonicalSpeaker(b.speaker));
        const at = companion ? sim.world.get(companion.e, 'tf') ?? sim.playerTf : sim.playerTf;
        return { x: at.x, y: at.y + 1.5, z: at.z };
      }),
    });
  });
  if (campaignSim) campaignSim.canAdvanceSpeech = () => storySpeech.ready(campaignSpeechCue(campaignSim)?.key);
  const syncStorySpeech = () => {
    if (!campaignSim) return;
    const cue = campaignSpeechCue(campaignSim);
    void storySpeech.sync(cue);
    if (cue && (o.audio.busGain.vo <= 0 || o.audio.busGain.master <= 0)) voiceNotice?.show(cue, 'Voice volume muted');
    if (storySpeech.pending) { barks.stop(); chatterSpeech.clear(); }
  };
  const pauseSpeech = (pause = true) => { storySpeech.setPaused(pause); chatterSpeech.setPaused(pause); if (pause) voices.pause(); else voices.resume(); };
  const stopSpeech = () => { storySpeech.clear(); chatterSpeech.clear(); barks.stop(); };
  const lockHint = document.createElement('div'); lockHint.textContent = 'Click to enable mouse aiming · P pauses · I inventory · O spellbook · L profile'; Object.assign(lockHint.style, { position: 'absolute', top: '12px', left: '50%', transform: 'translateX(-50%)', color: '#cfc4a8', font: '14px Georgia, serif', background: 'rgba(0,0,0,0.5)', padding: '4px 10px' }); hudRoot.appendChild(lockHint);
  const apply = () => {
    r.applyGraphics(opts.graphics, resolution => { opts.graphics.spriteResolution = resolution; saveOptions(opts); }); hud.debug = opts.graphics.showFps;
    sim.impactPauseEnabled = opts.fx.hitstop;
    if (tower) { lockHint.style.top = 'auto'; lockHint.style.bottom = '8px'; }
    if (coop) { coop.mapper.settings = opts.input; coop.mapper.bindings = opts.bindings; }
    mapper.settings = opts.input; mapper.bindings = opts.bindings; Object.assign(cam.settings, opts.camera, { shake: opts.fx.shake });
    Object.assign(fx.settings, { shake: opts.fx.shake, flashes: opts.fx.flashes, gore: opts.fx.gore, particles: opts.fx.particles }); Object.assign(hud.settings, opts.hud);
    hudRoot.style.setProperty('--wallet-scale', String(hud.settings.scale));
    for (const b of ['master', 'music', 'sfx', 'ui', 'vo', 'ambience'] as Bus[]) o.audio.busGain[b] = opts.audio[b]; o.audio.mono = opts.audio.mono; o.audio.applyBusGains(); sub.settings = opts.subtitles; if (chatterSub) chatterSub.settings = opts.subtitles;
  };
  type CoopSession = {
    padIndex: number; saveSlot: number; slot: number; hero: HeroId; companion: Companion; mapper: InputMapper; resolver: CommandResolver; cam: OrbitCamera;
    weaponRadial: RadialMenu;
    feedback: { kick: { pitch: number; yaw: number }; trauma: number; punch: number };
  };
  let coop: CoopSession | null = null; let coopPickerOpen = false; let p2Cmd: PlayerCommand = emptyCommand(); let p2PadPrev = false;
  apply();
  const primaryEdges = new CommandLatch(), guestEdges = new CommandLatch();
  let coopSlot: number | undefined;
  let cmd: PlayerCommand = emptyCommand(); let paused = false; let mapOpen = false; let mapHandle: { close(): void } | null = null; let resultsHandle: { close(): void } | null = null; const wRadial = new RadialMenu('weapon'), cRadial = new RadialMenu('companion'); let menu: MenuPanel | null = null; let over = false; let overScheduled = false; let campaignFinished = false; let resultsTimer: number | null = null; let stopped = false; let acc = 0; let last = performance.now(); let raf = 0; let fpsAcc = 0, fpsN = 0;
  let lastZone = ''; let lastStoryScene = campaignSim?.storySceneIndex ?? -1;
  const framePacer = new FramePacer();
  // Display frames can be shorter than one fixed simulation tick. Keep a story
  // confirm until a tick consumes it instead of losing A/E between two ticks.
  let storyConfirmPending = false;
  let curtainTimers: number[] = [];
  function fadeToStoryScene() {
    if (!campaignSim) return;
    sim.battleTally.join(sim.rewardOwner());
    if (o.profile && !o.training) endProgression.register(o.profile, sim.player.hero);
    for (const timer of curtainTimers) window.clearTimeout(timer); curtainTimers = [];
    storyCurtain.style.backgroundImage = 'none'; storyCurtain.style.opacity = '1';
    installWorld();
    hud.silverCoins.clear();
    fx.parts.length = 0; fx.lights.length = 0; fx.decals.length = 0; fx.spells.length = 0; fx.ambientAcc = 0;
    sprites.clear(); stormModels?.clear(); lastZone = '';
    scene = campaignSim.vision.active ? visionScene(campaignSim.vision, opts.fx.flashes) : storyLighting(campaignSim);
    const focus = campaignSim.playerTf; cam.snap(focus.x, focus.y, focus.z, campaignSim.vision.active ? focus.yaw : campaignSim.storyScene.yaw);
    cam.pitch = campaignSim.vision.active ? campaignSim.vision.swimming ? -0.12 : 0.12 : campaignSim.storyScene.pitch ?? 0.22;
    if (coop) {
      if (coopProfile) {
        inventory.syncCampaign(coopProfile, coop.companion.hero);
        applyCompanionLoadout(sim, coop.companion, coopProfile);
      }
      const ct = sim.world.get(coop.companion.e, 'tf');
      if (ct) { coop.cam.snap(ct.x, ct.y, ct.z, campaignSim.vision.active ? ct.yaw : campaignSim.storyScene.yaw); coop.cam.pitch = cam.pitch; }
    }
    storyCurtain.style.backgroundImage = 'none'; storyCurtain.style.backgroundColor = '#000'; storyCurtain.style.transition = 'none'; storyCurtain.style.opacity = '1';
    void storyCurtain.offsetHeight; storyCurtain.style.transition = 'opacity 650ms ease';
    curtainTimers.push(window.setTimeout(() => {
      const plate = campaignSim.vision.active ? undefined : campaignSim.storyScene.image;
      if (plate) { storyCurtain.style.backgroundImage = `url("./${plate}")`; storyCurtain.style.backgroundColor = 'transparent'; }
      curtainTimers.push(window.setTimeout(() => { storyCurtain.style.opacity = '0'; curtainTimers.push(window.setTimeout(() => { storyCurtain.style.backgroundImage = 'none'; storyCurtain.style.backgroundColor = '#000'; }, 700)); }, plate ? 650 : 0));
    }, 350));
  }
  const g = (window as any); g.__game = { get zones() { return sim.arena.zones ?? ZONES; }, get scene() { return scene; }, get renderedCell() { return renderedCell; }, sprites, renderer: r, sim, cam, fx, hud, dialogue: sub, director, barks, storySpeech, chatterSpeech, codex, mapper, resolver, progression: endProgression, get coop() { return coop; }, get cmd() { return cmd; }, pause: () => openPause(), stop: () => teardown(), get paused() { return paused; }, perf: { sim: 0, render: 0, hud: 0, frameMs: 0, ticks: 0, spawns: 0, uploads: 0, stepMs: 0, drawMs: 0 } };

  const glyphFor = (a: string) => a === 'finisher'
    ? finisherGlyph(mapper.bindings, mapper.activeDevice, mapper.padType)
    : glyph(mapper.bindings, a as never, mapper.activeDevice, mapper.padType);
  hud.glyphFor = glyphFor;

  let guestInventoryMenu: MenuPanel | null = null;

  function attachCoop(selection: Awaited<ReturnType<typeof chooseCoopPlayer>>, padIndex: number) {
    if (!selection || coop || !devices.padAt(padIndex)) return;
    const denied = hordeSessionRule && hordeCoopDenial(hordeSessionRule, selection.profile);
    if (denied) { sim.emit({ t: 'denied', reason: denied }); return; }
    const chosenHero = campaignSim?.missionId === 2 ? 'wayward' : selection.hero;
    let profile = recipients.register(o.training ? structuredClone(selection.profile) : selection.profile);
    const level = profile.heroes[chosenHero]?.level ?? 1;
    const companion = joinCoopCompanion(sim, { hero: chosenHero, level }, coopSlot, profile.profileId);
    if (!companion) return;
    profile = inventory.registerPlayer(profile, chosenHero);
    if (!o.training) endProgression.register(profile, chosenHero);
    sim.battleTally.join({ hero: chosenHero, companion: 0, profileId: profile.profileId });
    coopSlot = companion.slot; p2Cmd = emptyCommand(); guestEdges.clear();
    companion.rewardProfile = profile.profileId;
    applyCompanionLoadout(sim, companion, profile);
    if (companion.nativeCaster) inventory.bindWeaponPlayer(profile, companion.nativeCaster);
    coopProfile = profile; coopHero = chosenHero;
    const p2cam = makeCamera(), ct = sim.world.get(companion.e, 'tf')!;
    p2cam.snap(ct.x, ct.y, ct.z, followYaw());
    coop = { padIndex, saveSlot: selection.slot, slot: companion.slot, hero: chosenHero, companion, mapper: new InputMapper(opts.bindings, opts.input), resolver: new CommandResolver(), cam: p2cam,
      weaponRadial: new RadialMenu('weapon'), feedback: { kick: { pitch: 0, yaw: 0 }, trauma: 0, punch: 0 } };
    splitBar.style.display = 'block'; p2Status.style.display = 'block';
    sim.emit({ t: 'message', text: `Player 2 joined as ${HEROES[chosenHero].name}${campaignSim?.missionId === 2 ? ' · authored story role replaces the Prince’s AI' : ''}`, kind: 'info' });
  }
  async function openCoopJoin(padIndex: number) {
    if (coopPickerOpen || coop || over || stopped) return;
    if (campaignSim && !campaignSim.coopStoryPlayable) {
      const text = campaignSim.coopStoryRole === 'hunt-only'
        ? 'Player 2 can join as the Wayward Prince during the hunt.' : 'This campaign scene is solo.';
      sim.emit({ t: 'message', text, kind: 'info' });
      return;
    }
    coopPickerOpen = true; paused = true; pauseSpeech(); devices.wantLock = false; devices.unlock(); o.audio.play('ui.open');
    let selection: Awaited<ReturnType<typeof chooseCoopPlayer>> = null;
    try { selection = await chooseCoopPlayer(o.ui, o.audio, padIndex, loadSaveSlots().active, hordeSessionRule); }
    catch { sim.emit({ t: 'denied', reason: 'Player 2’s profile could not be loaded or saved. Try joining again.' }); }
    if (!stopped && !over) { attachCoop(selection, padIndex); coopPickerOpen = false; paused = false; pauseSpeech(false); devices.wantLock = true; o.audio.play(selection ? 'ui.select' : 'ui.close'); }
    else coopPickerOpen = false;
  }
  function pollCoopJoin() {
    const pads = devices.connectedPadIndices(); const second = pads[1];
    if (coop && !devices.padAt(coop.padIndex)) {
      if (coopProfile) inventory.disconnectPlayer(coopProfile, coop.companion.hero);
      if (campaignSim) { removeCompanion(sim, coop.companion.slot); sim.world.flush(); }
      else {
        coop.companion.human = false;
        coop.companion.rewardProfile = undefined;
        coop.companion.order = tower ? 'explore' : 'follow';
      }
      coop = null; p2Cmd = emptyCommand(); guestEdges.clear(); splitBar.style.display = 'none'; p2Status.style.display = 'none';
      if (menu && menu === guestInventoryMenu) openPauseAgain();
      else if (menu?.root.id === 'pause-menu') menu.refresh();
      sim.emit({ t: 'message', text: campaignSim ? 'Player 2 controller disconnected; the story continues solo' : 'Player 2 controller disconnected; companion returned to AI control', kind: 'warn' });
    }
    const a = second !== undefined && (devices.padAt(second)?.buttons[PAD.A]?.value ?? 0) > 0.5;
    if (!coop && !coopPickerOpen && !paused && !menu && second !== undefined && a && !p2PadPrev) void openCoopJoin(second);
    p2PadPrev = a;
  }

  function inventoryFromPause(tab = 0, playerTwo = false) {
    menu?.close(); menu = null;
    openInventory(tab, playerTwo, openPauseAgain);
  }
  function openPause() {
    if (!saveBlocked && !inventory.flushRewards()) { recoverSave(); return; }
    if (menu || mapOpen || coopPickerOpen || spriteFailure || over || stopped) return; paused = true; pauseSpeech(); devices.wantLock = false; devices.unlock(); o.audio.play('ui.open');
    const merchant = campaignShopAt(sim.playerTf);
    const balance = (profile: Profile, id: HeroId, guest: boolean) => {
      const valor = playerMenuInput(guest).valor;
      const mode = campaignSim ? 'campaign' : 'horde';
      const silver = campaignSim && (guest || replayPurse) ? 'Temporary' : campaignSim ? 'Campaign' : 'Horde';
      return [guest ? 'P2' : 'P1', HEROES[id].name, silver + ' Silver ' + characterSilver(profile, id, mode),
        'Profile Gold ' + profile.silver, valor.name + ' ' + valor.amount].join(' · ');
    };
    menu = new MenuPanel(o.ui, { title: 'Paused', id: 'pause-menu', sound: id => o.audio.play(id), onBack: closeMenu, excludePadIndex: () => coop?.padIndex, tabs: [{ name: 'Pause', items: () => [
      { kind: 'button', label: 'Resume', action: closeMenu },
      ...(gameProfile ? [{ kind: 'text' as const, label: balance(gameProfile, sim.player.hero, false) }] : []),
      ...(coop && coopProfile ? [{ kind: 'text' as const, label: balance(coopProfile, coop.companion.hero, true) }] : []),
      ...(o.profile ? [{ kind: 'button' as const, label: 'Character Inventory', hint: 'Character Silver and equipment · keyboard I', action: () => inventoryFromPause() }] : []),
      ...(hordeSessionRule === 'disabled' ? [{ kind: 'text' as const, label: 'Horde · No Firearms', body: 'Firearms are unavailable for this party. Look for No Firearms perks on the walls.' }] : []),
      ...(merchant ? [{ kind: 'button' as const, label: `Trade · ${merchant.name}`, action: () => inventoryFromPause(CHARACTER_PURSE_TAB) }] : []),
      ...(tower ? [
        { kind: 'button' as const, label: 'Horde Field Guide', action: () => { menu?.close(); menu = null; openHordeGuide(); } },
        { kind: 'button' as const, label: 'Skip round countdown', hint: 'Optional: rounds already start automatically', disabled: sim.phase !== 'intermission' || !!tower.stair, action: () => { tower.skipIntermission(); closeMenu(); } },
      ] : []),
      ...(o.profile ? [
        ...(!campaignSim && !o.training ? [{ kind: 'button' as const, label: 'Archive Bank · deposit / withdraw', hint: 'Browse this character’s bank and manage Horde carry', action: () => inventoryFromPause(ARCHIVE_BANK_TAB) }] : []),
        { kind: 'button' as const, label: 'Spellbook / Combat Moves', hint: 'Equip spells and techniques · keyboard O', action: () => inventoryFromPause(1) },
        { kind: 'button' as const, label: 'Character Level / Attributes', action: () => inventoryFromPause(3) },
        { kind: 'button' as const, label: 'Player Profile / Gold / Shared Inventory', hint: 'Profile level and account-wide belongings · keyboard L', action: () => { menu?.close(); menu = null; openPlayerProfile(); } },
        ...(coopProfile && coop ? [
          { kind: 'button' as const, label: 'Player 2 · Character Inventory / Spellbook', action: () => inventoryFromPause(0, true) },
          ...(!campaignSim && !o.training ? [{ kind: 'button' as const, label: 'Player 2 · Archive Bank', action: () => inventoryFromPause(ARCHIVE_BANK_TAB, true) }] : []),
          ...(!campaignSim && coop.companion.nativeCaster && nearestFullHordeLoot(sim, coop.companion.nativeCaster) ? [{ kind: 'button' as const, label: 'Player 2 · Resolve nearby drop', action: () => {
            const guest = coop?.companion.nativeCaster;
            const drop = guest && nearestFullHordeLoot(sim, guest);
            if (guest && drop) { menu?.close(); menu = null; if (requestFullHordeLoot(sim, guest, drop.e)) return; }
            openPauseAgain();
          } }] : []),
          { kind: 'button' as const, label: 'Player 2 · Profile / Gold', action: () => { menu?.close(); menu = null; openPlayerProfile(true); } },
        ] : []),
      ] : []),
      { kind: 'button', label: 'Enable voice audio / retry', hint: 'If speech is quiet, check Voice and Master volume in Settings', action: () => { o.audio.unlock(); closeMenu(); void (campaignSim ? storySpeech.retry() : barks.retryFailed()); } },
      { kind: 'button', label: 'Settings', action: () => { menu?.close(); menu = openSettings(o.ui, { opts, mapper, devices, audio: o.audio, apply, onClose: () => { menu = null; openPauseAgain(); }, onReplayIntro: o.replayIntro ? () => { menu = null; quit(true); } : undefined }); } },
      { kind: 'button', label: 'Codex', action: () => { menu?.close(); menu = null; openCodex(true); } },
      { kind: 'text', label: 'Controls', body: `Light ${glyphFor('attackLight')} · Heavy ${glyphFor('attackHeavy')} · Block/Parry ${glyphFor('block')} · Dodge ${glyphFor('dodge')} · Jump ${glyphFor('jump')} · Interact ${glyphFor('interact')} (hold to buy) · Abilities ${glyphFor('ability1')}/${glyphFor('ability2')} · Ultimate ${glyphFor('ultimate')} · Execution ${glyphFor('execution')} · Codex ${glyphFor('codex')}` },
      { kind: 'button', label: campaignSim ? 'Leave Mission' : 'Exit Match', hint: campaignSim ? 'Save progress and return to the chapter map through the summary' : 'Bank carried gear and earned rewards. Extract at the Bronze Doors for the additional bonus.', action: endRequestedRun },
      { kind: 'button', label: 'Quit to title', action: () => quitTo(() => (o.toTitle ?? o.back)()) },
    ] }] });
  }
  function openPauseAgain() { menu?.close(); menu = null; guestInventoryMenu = null; openPause(); }
  function openHordeGuide() {
    if (!tower) return;
    menu = new MenuPanel(o.ui, { title: `Horde Field Guide · ${floorLabel(tower.floor)}`, id: 'horde-guide', wide: true, browseRows: true,
      excludePadIndex: () => coop?.padIndex, sound: id => o.audio.play(id), onBack: openPauseAgain, tabs: [{ name: 'Explore and advance', items: () => [
      { kind: 'text', label: 'Run rewards', body: `${tower.bonusXp} bonus XP earned, banked when the match ends. Carry ${sim.pack.length}/${sim.packMax}, including equipped gear. Full carry leaves drops in the world for their owner. Every carried item returns to that character’s Archive bank on death, extraction or exit. Enemy Silver is already saved to its earning character.` },
      { kind: 'button', label: tower.guideVisible ? 'Hide beginner reminders' : 'Show beginner reminders', action: () => { tower.guideVisible = !tower.guideVisible; menu?.refresh(); } },
      ...HORDE_GUIDE.map(([label, body]) => ({ kind: 'text' as const, label, body })),
      { kind: 'button', label: 'Return to game', action: closeMenu },
    ] }] });
  }
  if (tower && gameProfile && !o.training) {
    sim.extractionMilestoneClaimed = round => inventory.extractionMilestoneClaimed(round);
    sim.onExtractionChoice = ({ choices, extract }) => {
      if (menu || over || coopPickerOpen || !choices.length) return;
      paused = true; pauseSpeech(); devices.wantLock = false; devices.unlock();
      const { round, rarity } = choices[0];
      const preview = sim.extractionBonusPreview?.();
      const finish = (slot?: typeof choices[number]['slot']) => {
        if (extract(slot)) closeMenu(); else { o.audio.play('ui.error'); closeMenu(); }
      };
      menu = new MenuPanel(o.ui, { title: `Bronze Doors · Wave ${round}`, id: 'horde-extraction-choice', wide: true,
        sound: id => o.audio.play(id), onBack: closeMenu, tabs: [{ name: 'Extract or keep fighting', items: () => [
          { kind: 'text', label: `First extraction reward · ${rarity} equipment`,
            body: `Choose the gear slot you want in the Archive. Each qualifying player receives their own piece for the chosen slot. Earned rewards and carried gear are already safe.${preview ? ` Extraction adds ${preview.xp} XP and ${preview.silver} Silver.` : ''}` },
          ...choices.map(({ slot }): Item => ({ kind: 'button', label: `Extract · ${slot} commission`, action: () => finish(slot) })),
          { kind: 'button', label: 'Extract without a commission', action: () => finish() },
          { kind: 'button', label: 'Keep fighting', action: closeMenu },
        ] }] });
    };
    sim.onFullLootChoice = ({ item, owner, resolve }) => {
      if (menu || over || coopPickerOpen) return;
      const options = inventory.fullLootOptions(item, owner);
      const profile = owner.companion < 0 ? gameProfile : coopProfile;
      if (!options || !profile || owner.profileId && profile.profileId !== owner.profileId) return;
      paused = true; pauseSpeech(); devices.wantLock = false; devices.unlock();
      let warning = '';
      const choose = (action: HordeLootAction) => {
        try {
          if (!resolve(action)) { warning = 'This item is no longer available.'; menu?.refresh(); return; }
        } catch { warning = 'Could not save the change. The drop is still available.'; menu?.refresh(); return; }
        refreshLoadout(profile, owner.companion >= 0, false);
        closeMenu();
      };
      const salvage = `${options.salvage.dust} Battle-Dust${options.salvage.glass ? ` · ${options.salvage.glass} Storm Glass` : ''}`;
      const wornSlot = (uid: string) => EQUIP_SLOTS.find(slot => profile.equipped[owner.hero][slot] === uid);
      const content = new InventoryBrowser({
        sound: id => o.audio.play(id),
        entries: () => options.swap.map(item => ({ item, equipped: !!wornSlot(item.uid) })),
        summary: () => ({
          title: `Recover ${item.name}`,
          text: `${HEROES[owner.hero].name} · ${item.affixes.map(affix => affixText(affix, item.level)).join(' · ') || item.rarity}${warning ? ' · ' + warning : ''}`,
          actions: [
            { kind: 'button', label: 'Salvage this drop', detail: salvage, action: () => choose('salvage') },
            { kind: 'button', label: 'Leave it here', action: closeMenu },
          ],
        }),
        detail: ({ item: old }) => {
          const worn = wornSlot(old.uid);
          const effect = worn ? slotOf(worn) === item.slot ? `Equip ${item.name} in ${worn}.` : `Leave ${worn} empty.` : '';
          return {
            text: `${old.slot} · ${old.rarity}${old.affixes.length ? ' · ' + old.affixes.map(affix => affixText(affix, old.level)).join(' · ') : ''}`,
            actions: [{ kind: 'button', label: `Swap out ${old.name}`, detail: `Bank ${old.name}. ${effect}`, action: () => choose({ swapUid: old.uid }) }],
          };
        },
      });
      menu = new MenuPanel(o.ui, { title: 'Carry full', id: 'horde-full-loot', wide: true, sound: id => o.audio.play(id), onBack: closeMenu,
        ...playerMenuInput(owner.companion >= 0),
        tabs: [{ name: 'Recover the drop', items: () => [], content }] });
      if (owner.companion >= 0) guestInventoryMenu = menu;
    };
  }
  function closeMenu() {
    menu?.close(); menu = null; guestInventoryMenu = null;
    const raw = devices.poll(coop?.padIndex); padPausePrev = !!raw.pad && (raw.pad.buttons[9] ?? 0) > 0.5;
    mapper.update(raw, 0); resolver.reset(); clearCommandEdges(cmd); primaryEdges.clear(); guestEdges.clear(); storyConfirmPending = false;
    clearPlayerCombatInput(sim.player);
    if (coop) { coop.mapper.update(devices.pollPad(coop.padIndex), 0); coop.resolver.reset(); clearCommandEdges(p2Cmd); clearGuestCombatInput(coop.companion); }
    paused = false; pauseSpeech(false); devices.wantLock = !spriteFailure && !over && !stopped; o.audio.play('ui.close');
  }
  function refreshLoadout(profile: Profile, playerTwo = false, persist = true, onFailure?: 'rollback') {
    // Reversible trades must reach storage before changing the live loadout.
    if (persist && !o.training && onFailure === 'rollback') saveProfile(profile);
    inventory.refreshWeaponSelection(profile);
    if (campaignSim) inventory.syncCampaign(profile, playerTwo && coop ? coop.companion.hero : sim.player.hero);
    if (!playerTwo) {
      const loadout = inventory.options(profile, sim.player.hero);
      if (tower && loadout) loadout.persistentBonus = tower.withFloorLessons(loadout.persistentBonus);
      Object.assign(sim.opts, loadout); sim.refreshHeroAttributes();
    } else if (coop) applyCompanionLoadout(sim, coop.companion, profile);
    if (!playerTwo && coop && coopProfile?.profileId === profile.profileId) applyCompanionLoadout(sim, coop.companion, profile);
    if (persist && !o.training && onFailure !== 'rollback') inventory.saveReward(profile);
  }
  function playerMenuInput(playerTwo: boolean) {
    const valor = { name: o.training ? 'Practice Valor' : campaignSim && coop ? 'Party Valor' : 'Run Valor',
      amount: playerTwo && tower && coop?.companion.nativeCaster ? tower.valorFor(tower.ownerForPlayer(coop.companion.nativeCaster)) : sim.valor };
    const owner = playerTwo
      ? { padIndex: () => coop?.padIndex, ownerLabel: coop ? `P2 · Slot ${coop.saveSlot + 1}` : 'P2' }
      : { excludePadIndex: () => coop?.padIndex, ownerLabel: coop ? 'P1' : undefined };
    return { ...owner, valor };
  }
  function openPlayerProfile(playerTwo = false) {
    if (playerTwo && !coop) { openPauseAgain(); return; }
    const profile = playerTwo ? coopProfile : gameProfile;
    if (!profile || menu || mapOpen || coopPickerOpen || over || spriteFailure) return;
    inventory.syncWeapons(profile);
    paused = true; pauseSpeech(); devices.wantLock = false; devices.unlock(); storyConfirmPending = false;
    const activeHero = (playerTwo ? coop?.companion.hero ?? coopHero : sim.player.hero) ?? 'christian';
    const previewStats = () => playerTwo
      ? profileShopContext(profile, activeHero, inventory.context(profile, activeHero), coop?.companion.nativeCaster)
      : liveShopContext(sim);
    menu = openProfileMenu(o.ui, profile, onFailure => refreshLoadout(profile, playerTwo, true, onFailure), closeMenu, id => o.audio.play(id), activeHero, previewStats,
      { ...playerMenuInput(playerTwo), campaign: !!campaignSim, onControllerBack: openPauseAgain });
    if (playerTwo) guestInventoryMenu = menu;
  }
  function campaignShopAt(shopper: { x: number; z: number }) {
    if (!campaignSim || campaignSim.choreography.active || campaignSim.vision.active) return undefined;
    const shop = CAMPAIGN_SHOPS.find(s => s.cell === sim.arena.campaignCell && Math.hypot(s.x - shopper.x, s.z - shopper.z) <= s.radius);
    if (!shop || sim.aliveEnemies().some(e => {
      const t = sim.world.get(e, 'tf')!;
      return Math.hypot(t.x - shopper.x, t.z - shopper.z) < 35;
    })) return undefined;
    return shop;
  }
  function openInventory(initialTab = 0, playerTwo = false, onControllerBack?: () => void) {
    if (playerTwo && !coop) { openPauseAgain(); return; }
    const profile = playerTwo ? coopProfile : gameProfile, activeHero = playerTwo ? coop?.companion.hero ?? coopHero : sim.player.hero;
    if (!profile || !activeHero || menu || mapOpen || coopPickerOpen || over || spriteFailure) return;
    inventory.syncWeapons(profile);
    paused = true; pauseSpeech(); devices.wantLock = false; devices.unlock(); storyConfirmPending = false;
    const shopper = playerTwo && coop ? sim.world.get(coop.companion.e, 'tf')! : sim.playerTf;
    const shop = tower && !tower.stair && sim.phase === 'intermission' && Math.hypot(10 - shopper.x, -8 - shopper.z) <= 5
      ? { name: 'Library quartermaster' } : campaignShopAt(shopper);
    const context = inventory.context(profile, activeHero);
    let previousSilver = characterSilver(profile, activeHero, context.mode);
    menu = openCharacterInventory(o.ui, profile, activeHero, playerTwo ? [] : sim.pack, shop?.name, onFailure => {
      refreshLoadout(profile, playerTwo, true, onFailure);
      const current = characterSilver(profile, activeHero, context.mode), earned = current - previousSilver;
      previousSilver = current;
      if (earned > 0) {
        inventory.noteHordeIncome(profile, activeHero, { silver: earned });
        const tf = playerTwo && coop ? sim.world.get(coop.companion.e, 'tf')! : sim.playerTf;
        hud.handle({ t: 'silver', amount: earned, hero: activeHero, x: tf.x, y: tf.y, z: tf.z, companion: playerTwo && coop ? coop.slot : -1, profileId: profile.profileId }, sim);
      }
    }, closeMenu, id => o.audio.play(id), initialTab, context, campaignSim ? undefined : {
      equip: (uid, slot) => inventory.equipWeapon(profile, activeHero, uid, slot),
      unequip: uid => inventory.unequipWeapon(profile, activeHero, uid),
    }, campaignSim || o.training ? undefined : {
      withdraw: uid => inventory.transferBankItem(profile, activeHero, uid, 'withdraw', context.runId),
      deposit: uid => inventory.transferBankItem(profile, activeHero, uid, 'deposit', context.runId),
    }, { ...playerMenuInput(playerTwo), onControllerBack,
      glyphFor: a => playerTwo && coop ? glyph(coop.mapper.bindings, a as never, 'pad', coop.mapper.padType) : glyphFor(a),
      onCommitted: () => refreshLoadout(profile, playerTwo, false) });
    if (playerTwo) guestInventoryMenu = menu;
  }
  function openStoryChoice() {
    const choice = campaignSim?.pendingChoice;
    if (!choice || menu || mapOpen || coopPickerOpen || over) return;
    paused = true; pauseSpeech(); devices.wantLock = false; devices.unlock(); storyConfirmPending = false;
    menu = new MenuPanel(o.ui, { title: 'Choose an objective', id: 'campaign-choice', wide: true, sound: id => o.audio.play(id), onBack: () => {}, tabs: [{ name: 'One route this attempt', items: () => [
      { kind: 'text', label: 'Choose what to help with', body: choice.prompt },
      ...choice.options.map((option, index): Item => ({ kind: 'button', id: `story-choice-${option.id}`, label: option.title, hint: option.description, action: () => { campaignSim!.chooseStoryOption(index); clearCommandEdges(cmd); storyConfirmPending = false; closeMenu(); } })),
    ] }] });
  }
  function openCodex(fromPause = false) {
    if (menu || mapOpen || coopPickerOpen || over || spriteFailure) return; paused = true; pauseSpeech(); devices.wantLock = false; devices.unlock(); o.audio.play('ui.open'); codex.fresh = [];
    const cats = ['enemy', 'boss', 'location', 'feature', 'door'];
    menu = new MenuPanel(o.ui, { title: `Codex (${codex.unlocked.size}/${CODEX.length})`, id: 'codex-menu', wide: true, sound: id => o.audio.play(id), onBack: () => { if (fromPause) openPauseAgain(); else closeMenu(); },
      tabs: cats.map(c => ({ name: c[0].toUpperCase() + c.slice(1) + 's', items: (): Item[] => { const es = codex.entries().filter(e => codexCategory(e.id) === c); return es.length ? es.map(e => ({ kind: 'text' as const, label: codexTitle(e.id), body: e.text })) : [{ kind: 'text', label: 'Nothing recorded yet.', body: 'Entries unlock as you meet them in the Library.' }]; } })) });
  }
  const onKey = (e: KeyboardEvent) => {
    if (stopped || e.repeat || !g.__game || g.__game.sim !== sim) return;
    if (menu && e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
    if (e.code === 'KeyP') { e.preventDefault(); openPause(); }
    if (e.code === 'KeyI') { e.preventDefault(); openInventory(campaignShopAt(sim.playerTf) ? CHARACTER_PURSE_TAB : 0); }
    if (e.code === 'KeyO') { e.preventDefault(); openInventory(1); }
    if (e.code === 'KeyL') { e.preventDefault(); openPlayerProfile(); }
    if (e.code === 'F3') hud.debug = !hud.debug;
  };
  const pauseForBackground = () => { if (!stopped && !saveBlocked) inventory.flushRewards(); pauseSpeech(); if (!stopped && !over && !paused) openPause(); };
  const onVisibilityChange = () => { if (document.hidden) pauseForBackground(); };
  const onWindowBlur = () => pauseForBackground();
  const onControllerDisconnect = () => { touchInput.clear(); if (mapper.activeDevice === 'pad') pauseForBackground(); };
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('blur', onWindowBlur);
  window.addEventListener('barbelo-mobile-controller-disconnect', onControllerDisconnect);
  window.addEventListener('keydown', onKey);

  let saveBlocked = false;
  function recoverSave() {
    if (saveBlocked || stopped) return;
    saveBlocked = paused = true;
    pauseSpeech(); devices.wantLock = false; devices.unlock();
    // An ordinary menu change can trigger recovery, just like a combat
    // reward. Release the previous menu's handlers before mounting Retry.
    menu?.close(); menu = null; guestInventoryMenu = null;
    mapHandle?.close(); mapHandle = null; mapOpen = false;
    if (resultsTimer !== null) { clearTimeout(resultsTimer); resultsTimer = null; }
    saveRecovery(o.ui, [...recipients.profilesById.values()],
      () => sim.outcome ? bank(sim.outcome === 'extracted') : inventory.flushRewards(),
      () => {
        saveBlocked = false; menu = null; acc = 0; last = performance.now();
        if (sim.outcome) { overScheduled = true; results(); }
        else { closeMenu(); openPause(); }
      }, panel => { menu = panel; }, id => o.audio.play(id));
  }
  function teardown() {
    if (stopped || saveBlocked) return false;
    if (!sim.outcome) sim.finish('abandoned');
    if (!bank(sim.outcome === 'extracted')) { recoverSave(); return false; }
    stopped = true;
    director.stop();
    stopSpeech();
    voices.dispose();
    voiceNotice?.dispose();
    sprites.dispose(); stormModels?.dispose(); spellSprites.dispose(); fpsWeapon.dispose(); r.dispose();
    levelUpAnnouncement?.stop(); levelUpAnnouncement = null;
    for (const timer of curtainTimers) window.clearTimeout(timer); curtainTimers = [];
    if (resultsTimer !== null) { clearTimeout(resultsTimer); resultsTimer = null; }
    mapHandle?.close(); mapHandle = null; mapOpen = false;
    resultsHandle?.close(); resultsHandle = null;
    menu?.close(); menu = null;
    cancelAnimationFrame(raf);
    devices.unlock(); devices.wantLock = false; devices.dispose();
    hudRoot.remove(); canvas.style.display = 'none';
    window.removeEventListener('keydown', onKey);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('blur', onWindowBlur);
    window.removeEventListener('barbelo-mobile-controller-disconnect', onControllerDisconnect);
    if (g.__game?.sim === sim) delete g.__game;
    return true;
  }
  function quit(replay: boolean) {
    if (!over && o.profile && !o.training && !spriteFailure) {
      requestedExit = replay && o.replayIntro ? o.replayIntro : o.back;
      endRequestedRun(); return;
    }
    if (!teardown()) return;
    if (replay && o.replayIntro) o.replayIntro(); else o.back();
  }
  function endRequestedRun() {
    stopSpeech();
    menu?.close(); menu = null; paused = false;
    // Voluntary exit banks safely. The Bronze Doors award the extraction bonus.
    sim.finish('abandoned');
  }
  function requiredTraining() {
    resultsHandle?.close(); resultsHandle = null; paused = true;
    menu?.close();
    menu = openEndLevelTraining(o.ui, endProgression, saveProfile,
      () => { menu = null; results(); }, id => o.audio.play(id), !campaignSim);
  }
  function guardedResultExit(action: () => void) {
    if (campaignSim && !endProgression.canContinue()) { requiredTraining(); return; }
    resultsHandle?.close(); resultsHandle = null; action();
  }
  let viewedDebrief = false;
  function results() {
    if (stopped) return;
    stopSpeech();
    resultsHandle?.close(); resultsHandle = null;
    mapHandle?.close(); mapHandle = null; mapOpen = false; menu?.close(); menu = null;
    over = true; devices.wantLock = false; devices.unlock(); const s = sim.stats; const reason = sim.outcome ?? '';
    const summary: RunSummary = { reason, campaign: !!campaignSim, scenes: campaignSim ? campaignSim.storySceneIndex + 1 : undefined, replayPurse, hero: campaignSim?.player.hero ?? hero, rounds: s.roundsSurvived, kills: s.kills, meleeKills: s.meleeKills, gunKills: s.gunKills, magicKills: s.magicKills, finishers: s.finishers, perfectParries: s.perfectParries, perfectKills:s.perfectKills, perfectBonusValor:s.perfectBonusValor, bestCombo: s.bestCombo, accuracy: s.shots ? Math.round(100 * s.shotsHit / s.shots) : 0, valor: s.valorEarned, dmgDealt: s.damageDealt, dmgTaken: s.damageTaken, tierTime: s.meterTimeInTier };
    if (!bank(reason === 'extracted')) { recoverSave(); return; }
    const b = banked;
    const levels = endProgression.report();
    const announce = () => {
      if (announcedLevels || stopped) return;
      announcedLevels = true;
      levelUpAnnouncement = announceLevelUps(levels, id => o.audio.play(id));
    };
    const exits = o.profile ? [
      ...(requestedExit ? [{ label: 'Continue', action: () => guardedResultExit(() => quitTo(requestedExit!)) }] : []),
      { label: 'Again', action: () => guardedResultExit(() => quitTo(() => startGame({ ...o, hero }))) },
      { label: campaignSim ? 'Return to chapter map' : 'Return to the Archive', action: () => guardedResultExit(() => quit(false)) },
      ...(o.toTitle ? [{ label: 'Title', action: () => guardedResultExit(() => quitTo(() => o.toTitle!())) }] : []),
    ] : [
      { label: 'Again', action: () => guardedResultExit(() => quitTo(() => startGame({ ...o, hero }))) },
      { label: 'Another hero', action: () => guardedResultExit(() => quitTo(() => startGame({ ...o, hero: undefined }))) },
      { label: 'Title', action: () => guardedResultExit(() => quit(false)) },
    ];
    const pending = !endProgression.canContinue();
    const buttons = pending && campaignSim ? [{ label: 'Assign attributes · Required', action: requiredTraining }]
      : pending ? [{ label: 'Assign attributes', action: requiredTraining }, ...exits] : exits;
    const availableArts = !campaignSim && gameProfile ? ARTS.filter(art => canBuyArt(gameProfile.arts, art.id, gameProfile.rank, Number.MAX_SAFE_INTEGER).ok) : [];
    const nextArt = availableArts.sort((a, b) => a.silver - b.silver)[0];
    const nextSkillTier = gameProfile && masterySkillTiers.find(tier => tier > gameProfile.heroes[hero].level);
    const horde = o.training ? undefined : {
      data: { ...hordeDebriefData(sim.hordeKills, inventory.hordeReceipt?.snapshot()), heroes: sim.battleTally.snapshot(), campaign: !!campaignSim },
      animate: !viewedDebrief, onFinish: announce,
    };
    if (horde) viewedDebrief = true;
    const rs = openResults(o.ui, summary, buttons, id => o.audio.play(id), b ? { xp: b.xp, silver: b.silver, rank: b.rank, rankUps: b.rankUps, mastery: b.mastery, masteryUps: b.masteryUps, items: b.items.map(i => ({ name: i.name, rarity: i.rarity, owner: i.owner })), skins: b.skins, challenges: b.challenges, recruited: b.recruited, record: b.record,
      levels, gold: b.gold, difficultyGold: b.goldBreakdown?.difficulty, enemySilver: b.enemySilver, savedValor: 'savedValor' in b ? b.savedValor : undefined, xpSources: b.xpSources, signatureFeat: b.signatureFeat, extractionReward: b.extractionReward?.name,
      nextArt: nextArt && gameProfile ? `${nextArt.name} · ${nextArt.silver} Gold · ${gameProfile.silver >= nextArt.silver ? 'affordable' : `${nextArt.silver - gameProfile.silver} more Gold`}` : undefined,
      nextSkillTier, silverAdvanced: 'silverAdvanced' in b ? b.silverAdvanced : undefined,
      heroXp: 'heroXp' in b ? b.heroXp : undefined, leaderboard: o.profile && b.leaderboard ? { entryId: b.leaderboard.entry.id, hero: b.leaderboard.entry.hero, score: b.leaderboard.entry.score, rank: b.leaderboard.rank, heroRank: b.leaderboard.heroRank, best: b.leaderboard.best, heroBest: b.leaderboard.heroBest, top: lbView(o.profile.leaderboards, 'score').map(e => ({ ...e, hero: HEROES[e.hero]?.name ?? e.hero })) } : undefined } : undefined, horde);
    resultsHandle = rs;
  }
  function quitTo(next: () => void) {
    if (!over && o.profile && !o.training && !spriteFailure) { requestedExit = next; endRequestedRun(); return; }
    if (teardown()) next();
  }

  let padPausePrev = false;
  let spriteFailure = false;
  let preparedRound = -1;

  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    if (!framePacer.shouldRender(now, opts.graphics.frameLimit)) return;
    const realDt = (now - last) / 1000; const frameDt = Math.min(0.1, realDt); last = now; fpsAcc += realDt; fpsN++; if (fpsAcc > 0.5) { hud.fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; }
    // Current sample for diagnostics, no accumulated log or personal data.
    const perf = g.__game?.perf, uploadsBefore = sprites.stats.textureUploads;
    if (perf) { perf.frameMs = realDt * 1000; perf.ticks = perf.spawns = perf.stepMs = perf.drawMs = perf.uploads = 0; }
    if (inventory.hasPendingRewards) recoverSave();
    if (saveBlocked) return;
    const raw = devices.poll(coop?.padIndex);
    if (!paused && !over && !stopped && sim.phase !== 'over') syncStorySpeech();
    storySpeech.update(frameDt, paused || over || stopped); chatterSpeech.update(frameDt, paused || over || stopped);
    if (campaignSim?.pendingChoice && campaignSim.canAdvanceSpeech() && !menu && !over) openStoryChoice();
    pollCoopJoin();
    const padPause = !!raw.pad && (raw.pad.buttons[9] ?? 0) > 0.5; if (padPause && !padPausePrev && !menu && !over) openPause(); padPausePrev = padPause;
    if (raw.pad && raw.pad.buttons.some(b => b > 0.5)) o.audio.unlock();
    lockHint.style.display = !isTouchEnvironment() && mapper.activeDevice === 'kbm' && !devices.pointerLocked && !paused && !over ? 'block' : 'none';
    if (!paused && !over) {
      mapper.aimingHint = cmd.aim; mapper.update(raw, frameDt);
      if (mapper.pressed('pause')) openPause();
      if (mapper.pressed('codex')) openCodex();
      if (!paused && mapper.pressed('map') && !mapOpen && sim.omen.noMap) sim.emit({ t: 'message', text: 'The Forgetting: you cannot recall the way (no map this run)', kind: 'warn' });
      else if (!paused && mapper.pressed('map') && !mapOpen) { mapOpen = true; paused = true; pauseSpeech(); devices.wantLock = false; devices.unlock(); mapHandle = openMap(o.ui, sim, () => { mapHandle = null; mapOpen = false; closeMenu(); }, { map: glyphFor('map'), back: mapper.activeDevice === 'pad' ? 'B' : 'Backspace' }, hud.noticeHistory); }
      if (paused) { clearCommandEdges(cmd); clearCommandEdges(p2Cmd); primaryEdges.clear(); guestEdges.clear(); render(acc / DT, frameDt); return; }
      // radials: while open the camera holds still and the look input steers the selection
      const wHeld = mapper.held('weaponRadial'), cHeld = mapper.held('companionRadial');
      if (wHeld && !wRadial.open) wRadial.begin(weaponSlices(sim.player));
      if (cHeld && !cRadial.open && !wRadial.open) cRadial.begin(companionSlices(tower ? 'horde' : 'campaign'));
      const stick = raw.touch?.lookStick?.axes ?? (raw.pad ? [raw.pad.axes[2] ?? 0, raw.pad.axes[3] ?? 0] as [number, number] : undefined);
      const radialOwnedLook = wRadial.open || cRadial.open;
      let radialPick = '', companionOrder = '';
      const touch = raw.touch;
      const radialLook = radialOwnedLook && android && touch && (touch.lookStick || touch.look.some(Boolean)) ? touch.look : mapper.look;
      if (wRadial.open) { wRadial.feed(radialLook[0], radialLook[1], stick); if (!wHeld) radialPick = wRadial.end(); }
      else if (cRadial.open) { cRadial.feed(radialLook[0], radialLook[1], stick); if (!cHeld) companionOrder = cRadial.end(); }
      sim.radialSlow = wRadial.open; hud.radials = [wRadial, cRadial];
      const scripted = authoredView(), canAim = !scripted && sim.phase !== 'over';
      const ownsLook = !radialOwnedLook;
      const p = sim.player;
      const canCommitView = acc + frameDt >= DT && (!sim.impactPauseEnabled || sim.hitstop <= 0);
      const padDraw = (player: Player | undefined, input: InputMapper, ready: boolean) => ready && canCommitView
        && input.activeDevice === 'pad' && canDrawPadFirearm(player) && !input.pressed('dodge')
        && (input.held('aimRanged') || input.held('fireRanged'));
      const primaryDrawReady = ownsLook && (!sim.impactPauseEnabled || sim.playerActor.hitstop <= 0);
      cam.setFirstPerson(canAim && p.state !== 'down' && p.state !== 'dead' && (!!firearmInHand(p) || padDraw(p, mapper, primaryDrawReady)), android ? cam.yaw : sim.playerTf.yaw, android && !scripted);
      cmd = resolver.resolve(mapper, { camYaw: cam.aimYaw, camPitch: cam.aimPitch, eye: cam.eye, mode: p.mode, promptVisible: !!sim.promptId || !!campaignSim?.party.carrying, finisherAvailable: p.finisherAvail >= 0 || p.disarmAvail >= 0, aiming: p.aiming, firstPerson: cam.firstPerson, wheel: raw.wheel }, frameDt);
      const primaryCanAim = canAim && ownsLook && p.state === 'free' && !cmd.dodge;
      const orbitInput = mapper.orbitLook(devices.pointerLocked, android);
      const primaryOrbit = canAim && ownsLook ? [-orbitInput[0], orbitInput[1]] as const : undefined;
      const primaryAiming = cmd.aim && primaryCanAim;
      const primaryTurning = cam.firstPerson || (primaryAiming ? cmd.device === 'pad' : cam.orbitWithStick(primaryOrbit));
      applyCombatView(cmd, cam, sim.playerTf.yaw, scripted ? cam.yaw : cam.followInputYaw(cmd.moveX, cmd.moveY, followYaw(), primaryTurning), primaryCanAim,
        ownsLook ? [-mapper.look[0], mapper.look[1]] : undefined,
        !!primaryOrbit && (cmd.device === 'pad' && mapper.padLook.some(Boolean) || android && mapper.touchLook.some(Boolean)));
      cmd.radialPick = radialPick; cmd.companionOrder = companionOrder;
      if (radialOwnedLook) { cmd.quickSwap = cmd.cycleRanged = cmd.firePress = cmd.fireHeld = cmd.alt = cmd.altHeld = false; }
      if (campaignSim && (cmd.jump || cmd.interactPress)) storyConfirmPending = true;
      const commandTime = now / 1000;
      const primaryCanFight = canAim && !wRadial.open && !cRadial.open && p.state !== 'down' && p.state !== 'dead';
      primaryEdges.capture(cmd, commandTime, primaryCanFight ? `${p.e}:${p.hero}:${cmd.device}:${p.mode}:${p.lastRanged}:${p.gunSlot}:${p.magicSelection}` : undefined);
      hud.guestWeaponRadial = coop?.weaponRadial;
      hud.guestWeaponGlyph = coop ? glyph(coop.mapper.bindings, 'weaponRadial', 'pad', coop.mapper.padType) : '';
      hud.guestInteractGlyph = coop ? glyph(coop.mapper.bindings, 'interact', 'pad', coop.mapper.padType) : '';
      hud.guestExecutionGlyph = coop ? glyph(coop.mapper.bindings, 'execution', 'pad', coop.mapper.padType) : '';
      if (coop) {
        const { companion, cam: camera, mapper: input, resolver: resolve, weaponRadial } = coop;
        const caster = companion.nativeCaster, transform = sim.world.get(companion.e, 'tf'), actor = sim.world.get(companion.e, 'actor');
        const rawGuest = devices.pollPad(coop.padIndex);
        input.aimingHint = p2Cmd.aim; input.update(rawGuest, frameDt);
        const guestCanLook = canAim && (!campaignSim || campaignSim.coopStoryPlayable) && companion.state === 'active' && !!actor && actor.hp > 0;
        const wheelHeld = guestCanLook && input.held('weaponRadial');
        if (wheelHeld && !weaponRadial.open && caster) {
          weaponRadial.begin(weaponSlices(caster).map(slice => campaignSim && slice.id !== 'magic' && slice.id !== 'healing' ? { ...slice, enabled: false } : slice));
        }
        const guestWheelLook = weaponRadial.open;
        let guestPick = '';
        if (weaponRadial.open) {
          weaponRadial.feed(input.look[0], input.look[1], rawGuest.pad ? [rawGuest.pad.axes[2] ?? 0, rawGuest.pad.axes[3] ?? 0] : undefined);
          if (!wheelHeld) { const pick = weaponRadial.end(); if (guestCanLook) guestPick = pick; }
        }
        sim.radialSlow ||= weaponRadial.open;
        const guestDrawReady = !campaignSim && guestCanLook && !guestWheelLook && companion.dodgeT <= 0
          && companion.swingT <= 0 && actor.stun <= 0 && actor.bound <= 0 && (!sim.impactPauseEnabled || actor.hitstop <= 0);
        camera.setFirstPerson(guestCanLook && (!!firearmInHand(caster) || padDraw(caster, input, guestDrawReady)), transform?.yaw);
        p2Cmd = resolve.resolve(input, { camYaw: camera.aimYaw, camPitch: camera.aimPitch, eye: camera.eye, mode: caster?.mode ?? p.mode, promptVisible: !!sim.guestPrompt, finisherAvailable: companionFinisherTarget(sim, companion) >= 0, aiming: !!caster?.aiming, firstPerson: camera.firstPerson, wheel: 0 }, frameDt);
        if (guestWheelLook) p2Cmd.quickSwap = p2Cmd.cycleRanged = p2Cmd.firePress = p2Cmd.fireHeld = p2Cmd.alt = p2Cmd.altHeld = false;
        p2Cmd.radialPick = guestPick;
        const guestCanAim = guestCanLook && !guestWheelLook && companion.dodgeT <= 0 && caster?.state !== 'finisher' && actor.stun <= 0 && actor.bound <= 0 && !p2Cmd.dodge;
        const guestPadLook = guestCanLook && !guestWheelLook ? [-input.padLook[0], input.padLook[1]] as const : undefined;
        const guestTurning = camera.firstPerson || (p2Cmd.aim && guestCanAim) || camera.orbitWithStick(guestPadLook);
        applyCombatView(p2Cmd, camera, transform?.yaw ?? followYaw(), scripted ? camera.yaw : camera.followInputYaw(p2Cmd.moveX, p2Cmd.moveY, followYaw(), guestTurning), guestCanAim,
          guestWheelLook ? undefined : [-input.look[0], input.look[1]], !!guestPadLook?.some(value => value !== 0));
        guestEdges.capture(p2Cmd, commandTime, guestCanLook && !weaponRadial.open ? `${companion.e}:${caster?.mode}:${caster?.lastRanged}:${caster?.gunSlot}:${caster?.magicSelection}` : undefined);
      } else { p2Cmd = emptyCommand(); guestEdges.clear(); }
      // The simulation owns impact pause. Its skipped ticks leave fresh edges pending.
      {
        acc += frameDt; let n = 0; const t0 = performance.now();
        while (acc >= DT && n++ < MAX_STEPS) {
          if (bot) { cmd = bot.command(sim, DT); cam.yaw += Math.atan2(Math.sin(cmd.camYaw - cam.yaw), Math.cos(cmd.camYaw - cam.yaw)) * 0.12; cmd.eyeX = NaN; }
          if (!sim.impactPauseEnabled || sim.hitstop <= 0) {
            if (!bot && (!sim.impactPauseEnabled || sim.playerActor.hitstop <= 0)) primaryEdges.deliver(cmd, commandTime);
            if (coop && (!sim.impactPauseEnabled || (sim.world.get(coop.companion.e, 'actor')?.hitstop ?? 0) <= 0)) guestEdges.deliver(p2Cmd, commandTime);
          }
          if (campaignSim && storyConfirmPending) { cmd.interactPress = !sub.advancePage(); cmd.jump = false; storyConfirmPending = false; }
          inventory.combatTick(() => {
            sim.step(DT, cmd, coop ? p2Cmd : undefined); clearCommandEdges(cmd); clearCommandEdges(p2Cmd);
            if (sim.phase !== 'over') syncStorySpeech();
            if (campaignSim && (campaignSim.storySceneIndex !== lastStoryScene || campaignSim.arena.campaignCell !== renderedCell)) { lastStoryScene = campaignSim.storySceneIndex; fadeToStoryScene(); }
            acc -= DT;
            for (const ev of sim.drain()) {
              handleWorldFx(fx, ev, groundHeight);
              hud.handle(ev, sim); director.handle(ev, sim);
              if (!storySpeech.pending) { if (campaignSim) barks.handleEnemy(ev, sim); else barks.handle(ev, sim); }
              if (perf && ev.t === 'spawn') perf.spawns++;
              codex.handle(ev);
              const slot = 'companionSlot' in ev ? ev.companionSlot : undefined;
              const receiver = slot !== undefined && slot >= 0 && coop?.slot === slot ? coop : null;
              if (receiver) {
                const feedback = receiver.feedback;
                if (ev.t === 'recoil') { feedback.kick.pitch += ev.pitch; feedback.kick.yaw += ev.yaw; }
                if (ev.t === 'shot') { feedback.trauma = Math.min(1, feedback.trauma + ev.trauma); feedback.punch = Math.max(feedback.punch, ev.trauma * .6); }
                if (ev.t === 'hurt' || ev.t === 'parry') feedback.trauma = Math.min(1, feedback.trauma + (ev.t === 'hurt' ? .3 : .2));
              }
              if ((slot === undefined || slot < 0 || receiver) && (ev.t === 'shot' || ev.t === 'hurt' || ev.t === 'parry')) {
                devices.rumble(ev.t === 'hurt' ? .6 : .2, .4, ev.t === 'hurt' ? 180 : 70, opts.input.vibration, receiver?.padIndex, coop?.padIndex);
              }
            }
            saveDiscoveries();
          });
          if (inventory.hasPendingRewards) { recoverSave(); return; }
          if (sim.outcome || paused) { acc = 0; break; }
        }
        if (n > MAX_STEPS) acc = 0;
        if (perf) { perf.ticks = Math.min(n, MAX_STEPS); perf.stepMs = performance.now() - t0; perf.sim = perf.sim * 0.9 + perf.stepMs * 0.1; }
      }
      if (campaign && sim.phase === 'intermission' && sim.round >= campaign.stages.length && !campaignFinished) { campaignFinished = true; sim.finish('extracted'); }
      if (sim.phase === 'over' && !overScheduled) { stopSpeech(); overScheduled = true; resultsTimer = window.setTimeout(() => { resultsTimer = null; if (stopped) return; menu?.close(); menu = null; results(); }, 1200); }
    }
    updateFloorFx(fx, frameDt, floorHeight()); hud.update(frameDt, paused); director.update(frameDt, sim);
    if (!paused && !over && sim.phase !== 'over') barks.update(frameDt, campaignSim ? 1 : sim.playerActor.hp / sim.playerActor.maxHp);
    if (!barks.current) chatterSpeech.clear();
      const zid = (sim.arena.zones ?? ZONES)[sim.arena.grid.zoneAt(sim.playerTf.x, sim.playerTf.z)]?.id ?? ''; if (zid !== lastZone) { lastZone = zid; codex.enterZone(zid); saveDiscoveries(); }
    const firstAmbient = fx.parts.length;
    fx.ambient(frameDt, sim.playerTf.x, sim.playerTf.y, sim.playerTf.z, zid, !campaign);
    for (let i = firstAmbient; i < fx.parts.length; i++) fx.parts[i].y += floorHeight();
    if (codex.fresh.length && !menu) { hud.toast(`Codex: ${codexTitle(codex.fresh[0])} (${glyphFor('codex')})`, 'info'); codex.fresh.shift(); }
    // subtitles
    if (campaignSim) {
      const vision = campaignSim.vision, beat = campaignSim.storyBeat;
      sub.show(vision.active ? 'Christian’s vision' : beat.speaker, vision.active ? vision.stage.text : beat.text, 1, vision.active ? vision.voiceKey : campaignSim.beatKey, !vision.active && !campaignSim.hunt.active);
      sub.followSpeech(storySpeech.progress);
      const confirm = glyphFor(mapper.activeDevice === 'pad' ? 'jump' : 'interact'), visit = beat.visit;
      const at = !visit || Math.hypot(sim.playerTf.x - visit.x, sim.playerTf.z - visit.z) <= (visit.radius ?? 2.5);
      const friendsReady = !visit?.party || campaignSim.party.ready(!!visit.concealed);
      sub.hint(confirm, storySpeech.pending ? 'Listening · dialogue continues when the voice finishes' : vision.active || campaignSim.choreography.active ? 'Scene continues automatically' : campaignSim.hunt.active ? `${confirm} · Use nearby mechanism / cache · map shows the route` : sim.aliveEnemies().length ? 'Defeat the attackers' : !at ? 'Reach the gold marker' : !friendsReady ? visit?.concealed ? 'Gather all four friends inside the light' : 'Wait for all four friends' : `${confirm} · Continue`, glyphFor('map'));
      const bark = barks.current;
      if (bark) chatterSub?.show(SPEAKER_NAMES[bark.speaker] ?? bark.speaker, bark.line.text, 1); else chatterSub?.hide();
    }
    else { const b = barks.current; if (b) sub.show(SPEAKER_NAMES[b.speaker] ?? b.speaker, b.line.text, b.voicePending ? Math.min(1, b.t * 6) : Math.min(1, b.t * 6, (b.dur - b.t) * 4)); else sub.hide(); }
    const t1 = performance.now();
    if (!spriteFailure) try {
      render(acc / DT, frameDt, realDt * 1000);
      if (tower && !paused && !over && sim.phase === 'intermission' && sim.phaseT > .5) {
        if (preparedRound !== sim.round) {
          preparedRound = sim.round;
          const upcoming = compositionFor(sim.round + 1).map(([id]) => {
            const role = ENEMIES[id].role;
            return {id, attack: role === 'ranged' ? 'ranged' : role === 'caster' ? 'cast' : 'attack'};
          });
          sprites.planUpcoming(upcoming);
        }
        if (performance.now() - now < 7) sprites.prepareNextSheet();
      } else if (preparedRound !== -1 && sim.phase !== 'intermission') {
        sprites.cancelUpcoming();
        preparedRound = -1;
      }
    }
    catch (error) {
      spriteFailure = paused = true; pauseSpeech(); devices.unlock(); console.error(error);
      sprites.errors.push(String(error)); loading.setAttribute('role', 'alert');
      loading.textContent = `Character sprite unavailable. ${String(error)}`;
      const back = document.createElement('button'); back.textContent = 'Return to menu';
      back.onclick = () => { loading.remove(); quit(false); }; loading.appendChild(back); o.ui.appendChild(loading);
    }
    if (perf) {
      perf.drawMs = performance.now() - t1;
      perf.uploads = sprites.stats.textureUploads - uploadsBefore;
      perf.render = perf.render * 0.9 + perf.drawMs * 0.1;
    }
  };

  function render(alpha: number, dt: number, frameGapMs = 0) {
    const enemiesPresent = sim.world.query('enemy').some(e => !sim.world.get(e, 'actor')!.dead);
    if (!paused && !over) r.updateCombatResolution(frameGapMs, enemiesPresent);
    r.resize(); r.time += dt; const t = sim.playerTf; const p = sim.player; const lerp = (a: number, b: number) => a + (b - a) * alpha;
    const vision = campaignSim?.vision;
    const scriptedCamera = authoredView(), cameraDt = paused ? 0 : dt;
    const canShowFirearm = !scriptedCamera && !over && sim.phase !== 'over';
    cam.setFirstPerson(canShowFirearm && p.state !== 'down' && p.state !== 'dead' && !!firearmInHand(p), android ? cam.yaw : t.yaw, android && !scriptedCamera);
    if (campaignSim && campaignSim.arena.campaignCell !== renderedCell) { lastStoryScene = campaignSim.storySceneIndex; fadeToStoryScene(); }
    if (tower && (renderedArena !== sim.arena || renderedTower !== tower.sceneKey)) {
      installWorld(); lastZone = '';
      // Continuous stairs keep global transforms: never cut/reset either camera.
      // The same actor entities also retain gait phase and per-view direction.
      scene = { ...SCENE, skyCol: tower.floor < 0 ? [.12, .22, .3] : tower.floor > 0 ? [.3, .25, .4] : SCENE.skyCol, fogCol: tower.floor < 0 ? [.06, .12, .16] : tower.floor > 0 ? [.17, .13, .23] : SCENE.fogCol };
    }
    r.worldTime = vision?.active ? sim.time : undefined;
    visionCurtain.style.opacity = vision?.black ? '1' : String(campaignSim?.choreography.black ?? 0);
    if (vision?.active) scene = visionScene(vision, opts.fx.flashes);
    Object.assign(cam.settings, { distance: vision?.swimming ? 5.2 : opts.camera.distance, shoulder: vision?.active ? 0 : opts.camera.shoulder, fov: vision?.swimming ? 82 : opts.camera.fov });
    if (vision?.active && !paused && vision.elapsed < 3 && ['leviathan', 'woman'].includes(vision.phase)) {
      const focus = vision.phase === 'woman' ? vision.woman : { x: -38, z: 78 };
      if (focus) { const yaw = Math.atan2(focus.x - t.x, focus.z - t.z); cam.yaw += Math.atan2(Math.sin(yaw - cam.yaw), Math.cos(yaw - cam.yaw)) * Math.min(1, dt * 1.5); }
      if (vision.phase === 'leviathan') cam.pitch += (-0.28 - cam.pitch) * Math.min(1, dt * 1.5);
    }
    const px = lerp(t.px, t.x), py = lerp(t.py, t.y), pz = lerp(t.pz, t.z);
    const guidance = campaignSim ? objectiveNavigator.update(sim) : null;
    hud.objectiveGuidance = guidance;
    hud.cv.dataset.objective = guidance?.objective.id ?? '';
    hud.cv.dataset.objectiveTitle = guidance?.objective.title ?? '';
    hud.cv.dataset.routePoints = String(guidance?.route.length ?? 0);
    hud.cv.dataset.objectiveReached = String(guidance?.objective.reached ?? false);
    currencyHud.update(paused || over || scriptedCamera ? undefined : {
      mode: campaignSim ? 'campaign' : o.training ? 'training' : 'horde',
      valor: sim.valor,
      guestValor: tower && coop?.companion.nativeCaster ? tower.valorFor(tower.ownerForPlayer(coop.companion.nativeCaster)) : undefined,
      primary: { hero: p.hero, profile: gameProfile },
      guest: coop && coopProfile && (!campaignSim || campaignSim.coopStoryPlayable) ? { hero: coop.hero, profile: coopProfile } : undefined,
      split: !!coop,
    });
    const follow = !cam.firstPerson && !bot && !scriptedCamera && (over || !cmd.aim);
    const cameraGrid = cameraGridAt(p.e), constrained = !!tower?.onStairs(p.e);
    cam.update(cameraDt, px, py, pz, cameraGrid, { ads: p.adsT, shoulderSide: p.shoulder, kick: fx.kick, shake: fx.shake(r.time), fovPunch: fx.fovPunch, aspect: (coop ? r.w * 0.5 : r.w) / r.h,
      followYaw: follow ? followYaw() : undefined, allowControllerOrbit: true,
      follow: follow ? gameplayCameraContext(sim, t, cameraGrid, guidance, constrained, -1, p.lockTarget, campaignSim?.storyScene.pitch) : undefined });
    let coopGuidance: typeof guidance = null;
    hud.guestSpellOwner = undefined;
    if (coop) {
      Object.assign(coop.cam.settings, { distance: vision?.swimming ? 5.2 : opts.camera.distance, shoulder: vision?.active ? 0 : opts.camera.shoulder, fov: vision?.swimming ? 82 : opts.camera.fov });
      const spectator = campaignSim && !campaignSim.coopStoryPlayable;
      const ct = spectator ? t : sim.world.get(coop.companion.e, 'tf'); const ca = sim.world.get(coop.companion.e, 'actor');
      const caster = spectator ? undefined : coop.companion.nativeCaster;
      coop.cam.setFirstPerson(canShowFirearm && coop.companion.state === 'active' && !!ca && ca.hp > 0 && !!firearmInHand(caster), ct?.yaw);
      if (ct && ca) {
        const cpx = lerp(ct.px, ct.x), cpy = lerp(ct.py, ct.y), cpz = lerp(ct.pz, ct.z);
        const feedback = coop.feedback;
        const guestOptions = coop.companion.combatOptions;
        if (caster && guestOptions) hud.guestSpellOwner = { player: caster, loadout: guestOptions.combatLoadout, level: guestOptions.heroLevel, arcana: guestOptions.heroAttributes.magic, slot: coop.slot };
        const guestFollow = !coop.cam.firstPerson && !scriptedCamera && (over || spectator || !p2Cmd.aim);
        const guestGrid = cameraGridAt(coop.companion.e), guestOnStairs = !!tower?.onStairs(coop.companion.e);
        if (campaignSim && !spectator) coopGuidance = coopObjectiveNavigator.update(sim, guidance?.objective ?? null, ct);
        if (scriptedCamera && spectator) { coop.cam.yaw = cam.yaw; coop.cam.pitch = cam.pitch; }
        const strength = spectator || !opts.fx.shake ? 0 : feedback.trauma * feedback.trauma;
        const shake: [number, number, number] = [Math.sin(r.time * 41) * strength * .12, Math.cos(r.time * 53) * strength * .1, 0];
        coop.cam.update(cameraDt, cpx, cpy, cpz, guestGrid, { ads: caster?.adsT ?? 0, shoulderSide: caster?.shoulder ?? -1, kick: feedback.kick, shake, fovPunch: feedback.punch, aspect: (r.w * .5) / r.h,
          followYaw: guestFollow ? followYaw() : undefined, allowControllerOrbit: !spectator,
          follow: guestFollow ? gameplayCameraContext(sim, ct, guestGrid, spectator ? guidance : coopGuidance, guestOnStairs, spectator ? -1 : coop.slot, spectator ? p.lockTarget : caster?.lockTarget ?? -1, campaignSim?.storyScene.pitch) : undefined });
        const decay = Math.exp(-11 * dt);
        feedback.kick.pitch *= decay; feedback.kick.yaw *= decay; feedback.punch *= decay;
        feedback.trauma = Math.max(0, feedback.trauma - 1.6 * dt);
        const guestPrompt = sim.guestPrompt;
        const compactGuestOffer = android && tower && caster && guestPrompt && hordeWallOfferForPrompt(tower, guestPrompt.id, caster);
        const guestFloor = tower ? ` · Floor ${tower.combatFloor(coop.companion.e)}${guestOnStairs ? ' stairs' : ''}` : '';
        const action = guestPrompt && !p2Cmd.aim && !compactGuestOffer ? ` · ${guestPrompt.hold ? 'Hold ' : ''}${glyphFor('interact')} ${guestPrompt.text}${guestPrompt.cost && !guestPrompt.text.includes('Valor') ? ` · ${guestPrompt.cost} Valor` : ''}`
          : !p2Cmd.aim && companionFinisherTarget(sim, coop.companion) >= 0 ? ` · ${finisherGlyph(coop.mapper.bindings, 'pad', coop.mapper.padType)} Finisher` : '';
        p2Status.textContent = spectator ? 'P2 · Story view' : `P2 · ${HEROES[coop.hero].name} · ${Math.ceil(ca.hp)}/${Math.ceil(ca.maxHp)}${guestFloor}${action}`;
      }
      splitBar.style.display = 'block'; p2Status.style.display = 'block';
    } else { splitBar.style.display = 'none'; p2Status.style.display = 'none'; }
    const coopTf = coop && !(campaignSim && !campaignSim.coopStoryPlayable) ? sim.world.get(coop.companion.e, 'tf') : undefined;
    const coopFocus = coopTf ?? t;
    hud.objectiveViews = campaignSim && coop ? [
      { vp: cam.vp, yaw: cam.yaw, x: 0, width: hud.cv.clientWidth * Math.min(2, window.devicePixelRatio || 1) / 2, from: sim.playerTf, guidance },
      { vp: coop.cam.vp, yaw: coop.cam.yaw, x: hud.cv.clientWidth * Math.min(2, window.devicePixelRatio || 1) / 2, width: hud.cv.clientWidth * Math.min(2, window.devicePixelRatio || 1) / 2, from: coopFocus, guidance: coopTf ? coopGuidance : guidance },
    ] : undefined;
    hud.camYaw = cam.yaw; hud.vignette = fx.vignette; hud.flash = fx.flash;
    o.audio.updateListener(cam.eye[0], cam.eye[1], cam.eye[2], cam.fwd[0], cam.fwd[2]);
    voices.update();
    // dynamic geometry
    const baseDynamic = dynamicMesh.get(sim.arena);
    if (campaignSim) {
      r.setDynamic(baseDynamic, baseDynamic.length / 11, true);
      campaignOverlay.count = campaignOverlay.data.length = 0;
      appendVisionMesh(campaignOverlay, campaignSim.vision, sim.time, t, opts.fx.flashes, coopTf && coop ? { ...coopTf, hero: coop.hero } : undefined);
      appendCampaignPerformance(campaignOverlay, campaignSim); appendHuntScenery(campaignOverlay, campaignSim);
      if (overlayVertices.length < campaignOverlay.data.length)
        overlayVertices = new Float32Array(Math.max(campaignOverlay.data.length, overlayVertices.length * 2));
      overlayVertices.set(campaignOverlay.data);
      r.setDynamicOverlay(overlayVertices, campaignOverlay.count);
    } else if (tower) {
      const data = hazardMesh.get(sim.arena,baseDynamic,sim.time); r.setDynamic(data,data.length/11,true);
    } else r.setDynamic(baseDynamic, baseDynamic.length / 11, true);
    // lights: map lights (flicker) + fx + hero glow, nearest to the player first
    const lights: LightU[] = [];
    // Arena lamps (including stair lamps) already carry global Y.
    for (const l of sim.arena.lights) { const f = l.flicker ? 1 - l.flicker * (0.5 + 0.5 * Math.sin(r.time * 13 + l.x) * Math.sin(r.time * 7.3 + l.z)) : 1; lights.push({ x: l.x, y: l.y, z: l.z, r: l.radius, cr: l.color[0], cg: l.color[1], cb: l.color[2], i: 1.6 * f }); }
    const h = HEROES[p.hero]; lights.push({ x: px, y: py + 2.2, z: pz, r: 7, cr: h.accent[0], cg: h.accent[1], cb: h.accent[2], i: p.hero === 'christian' ? 0.8 + p.flame * 0.25 : 0.55 });
    const activeLothen = campaignSim?.storyActors.find(actor => actor.id === 'lothen' && actor.lit);
    if (activeLothen) lights.push({ x: activeLothen.x, y: (activeLothen.y ?? 0) + 1.6, z: activeLothen.z, r: 12, cr: 0.95, cg: 0.76, cb: 0.48, i: 1.25 });
    const objectiveLight = drawObjectiveGlow(r, guidance, r.time);
    const firstFxDecal = r.decals.count; fx.emit(r, lights);
    for (let i = firstFxDecal; i < r.decals.count; i++) { const offset = i * r.decals.stride; r.decals.data[offset + 1] += groundHeight(r.decals.data[offset], r.decals.data[offset + 2]); }
    const firstShaft = r.particles.count; fx.emitShafts(r, r.time);
    for (let i = firstShaft; i < r.particles.count; i++) r.particles.data[i * r.particles.stride + 1] += floorHeight();
    r.particles.count = Math.min(r.particles.count, r.particles.max);
    if (vision?.active) emitVisionWeather(r, vision, sim.time, px, py, pz, opts.fx.particles);
    const lamps=nearestLights(lights,px,pz,opts.graphics.lights-(objectiveLight?1:0));r.lights=objectiveLight?[objectiveLight,...lamps]:lamps;
    // Sample sprite motion once; the renderer selects facing independently per view.
    r.beginSprites(); sprites.begin(sim.time, paused || over || sim.hitstop > 0 ? 0 : dt);
    if (stormModels) {
      stormModels.begin(sim.time);
      if (vision) drawVisionLeviathans(stormModels, vision, sim.time);
    }
    const healingActors: { entity: number; phase: number }[] = [];
    const drawActor = (e: number, id: string, anim: string, yaw: number, x: number, y: number, z: number, tint: [number, number, number, number], flash: number, scale = 1, emis = 0, options: SpritePoseOptions = {}) => {
      sprites.actor(e, id, anim, yaw, x, y, z, tint, flash, scale, emis, { groundY: groundHeight(x, z), ...options });
      r.decals.push(x, y + 0.02, z, 0.55 * scale, 0, 0, 0, 0.7, 0, 0, 0, 0);
    };
    // player
    const pa = sim.playerActor; const moving = hasGroundDisplacement(t);
    const motion = playerModelMotion(p, moving, Math.hypot(t.vx, t.vz), enemiesPresent);
    const scripted = campaignSim?.choreography.playerPose;
    const peaceful = !!campaignSim && !campaignSim.hunt.active && !enemiesPresent && campaignSim.storyScene.viewpoint !== 'antagonist';
    const relaxed = !enemiesPresent && p.state === 'free' && !p.blockHeld && p.mode === 'melee' && !motion.options.attachment && p.comboWindow <= 0;
    const playerSprite=campaignSim?.storyScene.playerModel ?? p.hero;
    const playerHealingPhase = scripted || vision?.active ? undefined : healingPosePhase(p, sim.time);
    const playerHealingPose = playerHealingPhase === undefined ? undefined : healingBodyPose(sprites.chars.get(playerSprite), playerHealingPhase);
    const playerOptions:SpritePoseOptions={ ...motion.options, freeze: pa.hitstop > 0, ...(peaceful || relaxed ? { unarmed: true } : {}), ...(scripted ? { ...scripted, token: campaignSim!.beatKey } : {}), ...(skinDef ? { skin: skinDef.id, recolor: (pixels: Uint8Array) => recolorPixels(pixels, skinDef.recolor) } : {}) };
    // A story kit, not a Horde signature weapon, owns the chapter's armed state.
    if (typeof campaignSim?.storyPlayerArmed === 'boolean') {
      playerOptions.unarmed = !campaignSim.storyPlayerArmed;
      playerOptions.attachment = campaignSim.missionThree.playerAttachment;
    }
    if (playerHealingPose && playerHealingPhase !== undefined) {
      Object.assign(playerOptions, { unarmed: true, phase: playerHealingPose.phase, token: `healing:${p.healingStarted}`, trail: false });
      delete playerOptions.attachment;
      healingActors.push({ entity: p.e, phase: playerHealingPhase });
    }
    const playerVisual = inventory.visualProfile(gameProfile);
    playerOptions.layers=[...(playerOptions.layers ?? []),...equippedAccessoryLayers(playerVisual,p.hero,sprites.chars.get(playerSprite),sprites.attachments,playerOptions)];
    const wornOptions = fittedClothingOptions(playerVisual,p.hero,playerSprite,playerOptions);
    if (!vision?.active) drawActor(p.e, playerSprite, playerHealingPose?.anim ?? scripted?.anim ?? motion.anim, t.yaw, px, py, pz, [1, 1, 1, 1], pa.flash, 1, p.hero === 'christian' ? Math.min(0.4, p.flame * 0.1) : 0, wornOptions);
    if (vision?.active) drawVisionSprites(sprites, vision, t, coopTf && coop ? { ...coopTf, hero: coop.hero } : undefined, {
      player:fittedClothingOptions(inventory.visualProfile(gameProfile),'christian','christian',{unarmed:true,layers:equippedAccessoryLayers(inventory.visualProfile(gameProfile),'christian',sprites.chars.get('christian'),sprites.attachments,{unarmed:true})}),
      partner:coop?fittedClothingOptions(inventory.visualProfile(companionEquipmentProfile(gameProfile,coop.companion,recipients.profilesById,coopProfile)),coop.hero,coop.hero,{unarmed:true,layers:equippedAccessoryLayers(inventory.visualProfile(companionEquipmentProfile(gameProfile,coop.companion,recipients.profilesById,coopProfile)),coop.hero,sprites.chars.get(coop.hero),sprites.attachments,{unarmed:true})}):undefined,
    });
    if (campaignSim) campaignSim.storyActors.forEach((actor, i) => {
      if (actor.hidden) return;
      if (actor.id === 'lothen') { drawLothenVeil(r, campaignSim.party, r.time); const pose = instrumentPose(campaignSim.party, sim.time); sprites.actor(990000, 'lothen', 'idle', 0, pose.x, pose.y, pose.z); }
      else {
        const highlighted = guidance?.objective.target?.actorId === actor.id;
        drawActor(100000 + campaignSim.storySceneIndex * 100 + i, actor.sprite ?? actor.id, actor.anim, actor.yaw, actor.x, actor.y ?? 0, actor.z, actor.concealed ? [0.75, 0.87, 1.1, 0.65] : highlighted ? [1.15, 1.05, 0.8, 1] : [1, 1, 1, 1], 0, 1, highlighted ? 0.22 : 0, { unarmed: !actor.armed, phase: actor.scriptPhase, speed: actor.animSpeed, token: actor.performance?.token });
      }
    });
    // §7 companions (their own hero sheets and skins)
    for (const c of sim.companions) { if (c.state === 'out' || c.spectator || campaignSim?.missionId === 2 && !campaignSim.coopStoryPlayable && c.human) continue; const ct = sim.world.get(c.e, 'tf')!, ca = sim.world.get(c.e, 'actor')!;
      const cm = c.swingMotion; const swinging = !!cm && c.swingT > (c.human ? 0 : .25) && c.state === 'active' && c.dodgeT <= 0 && ca.stun <= 0 && ca.bound <= 0;
      const phase = swinging ? strikePhase(cm.duration - c.swingT, cm.startup, cm.active, cm.recovery) : undefined;
      const companionSkin = !campaign ? SKINS.find(skin => skin.id === (c.human ? coopProfile : o.profile)?.heroes[c.hero]?.skin) : undefined;
      const guestExecuting = !!c.nativeCaster?.execution;
      const heldMotion = c.nativeCaster && (!campaignSim || guestExecuting) ? playerModelMotion(c.nativeCaster, hasGroundDisplacement(ct), Math.hypot(ct.vx,ct.vz), enemiesPresent) : undefined;
      const weaponOptions = heldMotion?.options ?? {};
      const guestHealingPhase = c.human && c.nativeCaster && !vision?.active ? healingPosePhase(c.nativeCaster, sim.time) : undefined;
      const guestHealingPose = guestHealingPhase === undefined ? undefined : healingBodyPose(sprites.chars.get(c.hero), guestHealingPhase);
      if (guestHealingPose && guestHealingPhase !== undefined) {
        Object.assign(weaponOptions, { unarmed: true, phase: guestHealingPose.phase, token: `healing:${c.nativeCaster?.healingStarted}`, trail: false });
        delete weaponOptions.attachment;
        healingActors.push({ entity: c.e, phase: guestHealingPhase });
      }
      const companionVisual=inventory.visualProfile(companionEquipmentProfile(gameProfile,c,recipients.profilesById,coopProfile));
      const companionLayers=equippedAccessoryLayers(companionVisual,c.hero,sprites.chars.get(c.hero),sprites.attachments,weaponOptions);
      const companionAnim = guestHealingPose?.anim ?? (swinging ? cm.clip : heldMotion && (guestExecuting || /^(shoot|reload)$/.test(heldMotion.anim)) ? heldMotion.anim : /^(idle|ready|run)$/.test(c.anim) ? hasGroundDisplacement(ct) ? 'run' : enemiesPresent ? 'ready' : 'idle' : c.anim);
      if (!vision?.active) drawActor(c.e, c.hero, companionAnim, ct.yaw, lerp(ct.px, ct.x), lerp(ct.py, ct.y), lerp(ct.pz, ct.z), c.stealthT > 0 ? [0.7, 0.7, 0.8, 0.45] : [1, 1, 1, 1], ca.flash, 0.96, 0, fittedClothingOptions(companionVisual,c.hero,c.hero,{ ...weaponOptions, phase: swinging ? phase : weaponOptions.phase, token: swinging ? `${c.chain}` : weaponOptions.token, freeze: ca.hitstop > 0, layers:companionLayers, ...(!guestExecuting && (peaceful || !enemiesPresent && !swinging && !weaponOptions.attachment) ? { unarmed: true } : {}), cameraFade: c.human, trail: phase === undefined ? weaponOptions.trail : phase >= .30 && phase < .6, ...(companionSkin ? { skin: companionSkin.id, recolor: (pixels: Uint8Array) => recolorPixels(pixels, companionSkin.recolor) } : {}) })); }
    // §6 Aseel's Last Stand: the basalt ledge
    if (sim.setPiece.phase === 'active') r.decals.push(LEDGE.x, groundHeight(LEDGE.x, LEDGE.z) + .03, LEDGE.z, LEDGE.r, 0.75, 0.6, 1, 0.85, 5, 0, r.time, 0);
    // §17.2 Map Secret markers: the current slip (a pulsing paper-white ring), the reading table, Caiaphas's Strip while revealed
    if (sim.legacyLibraryObjectives()) { const s = sim.secret; const sl = currentSlip(s); if (sl) r.decals.push(sl.x, groundHeight(sl.x, sl.z) + .03, sl.z, 0.9, 1, 0.95, 0.8, 0.9, 5, 0, r.time, 0);
      if (s.phase === 'return' || s.phase === 'defend') r.decals.push(READING_TABLE[0], groundHeight(...READING_TABLE) + .03, READING_TABLE[1], 2.2, 1, 0.8, 0.4, 0.8, 5, 0, r.time, 0);
      if (!s.strip && revealing(sim, STRIP_POS[0], STRIP_POS[1])) r.decals.push(STRIP_POS[0], groundHeight(...STRIP_POS) + .03, STRIP_POS[1], 0.7, 0.8, 0.85, 1, 0.9, 5, 0, r.time, 0); }
    // enemies
    for (const e of sim.world.query('enemy')) {
      if (tower && !tower.isEntityOnVisibleFloor(e)) continue;
      const en = sim.world.get(e, 'enemy')!, ac = sim.world.get(e, 'actor')!, tf = sim.world.get(e, 'tf')!;
      if (ac.dead && ac.deadT > 2.5) { sprites.forget(e); continue; }
      const ex = lerp(tf.px, tf.x), ey = lerp(tf.py, tf.y), ez = lerp(tf.pz, tf.z); const mv = hasGroundDisplacement(tf);
      const enemyMotion = enemyModelMotion(en, ac.dead, mv);
      const tint: [number, number, number, number] = en.elite ? [1.15, 1.0, 0.7, 1] : ac.burn > 0 ? [1.2, 0.85, 0.7, 1] : ac.chill > 0 ? [0.8, 0.9, 1.2, 1] : ac.bound > 0 ? [0.85, 0.85, 1.25, 1] : [1, 1, 1, 1];
      if (ac.dead) tint[3] = Math.max(0, 1 - Math.max(0, ac.deadT - 1.5));
      const variant = en.mask ? `${en.def.id}_${en.mask}` : '';
      drawActor(e, en.model ?? (variant || en.def.id), enemyMotion.anim, tf.yaw, ex, ey, ez, tint, ac.flash, en.elite ? 1.12 : 1, en.state === 'windup' ? 0.15 : 0, { ...enemyMotion.options, freeze: ac.hitstop > 0, ...(ac.dead ? { phase: Math.min(1, ac.deadT / 1.2) } : {}) });
      if (en.state === 'windup' && !ac.dead) { const c = en.telegraphKind === 'red' ? [1, 0.1, 0.05] : en.telegraphKind === 'yellow' ? [1, 0.8, 0.1] : [1, 1, 1]; r.decals.push(ex, ey + 0.03, ez, 1.1 + ac.radius, c[0], c[1], c[2], 0.8, 1, Math.min(1, en.t / 0.8), 0, 0); }
      if (p.lockTarget === e) r.decals.push(ex, ey + 0.03, ez, ac.radius + 0.7, 1, 0.85, 0.4, 0.9, 5, 0, r.time, 0);
    }
    // projectiles and pickups
    if (opts.fx.particles > 0) for (const tr of sprites.trails) {
      const d = tr.b.map((v,i) => v-tr.a[i]), length = Math.hypot(...d);
      if (length > .002) r.particlesAlpha.push((tr.a[0]+tr.b[0])*.5, (tr.a[1]+tr.b[1])*.5, (tr.a[2]+tr.b[2])*.5, .035, 1, .88, .65, tr.alpha, d[0], d[1], d[2], length);
    }
    for (const e of sim.world.query('proj')) { if (tower && !tower.isEntityOnVisibleFloor(e)) continue; const pr = sim.world.get(e, 'proj')!, tf = sim.world.get(e, 'tf')!; if(pr.spell) continue; const c = pr.color; r.particles.push(tf.x, tf.y, tf.z, Math.max(0.18, pr.radius * 1.6), c[0], c[1], c[2], 1, tf.vx || 0.001, tf.vy, tf.vz, Math.hypot(tf.vx, tf.vy, tf.vz) * 0.03); }
    for (const e of sim.world.query('pickup')) { if (tower && !tower.isEntityOnVisibleFloor(e)) continue; const pk = sim.world.get(e, 'pickup')!, tf = sim.world.get(e, 'tf')!; if (pk.kind === 'health') { drawHealthPotion(r, tf.x, tf.y + 0.62, tf.z, r.time, e); continue; } const c = pk.kind === 'weapon' ? [1, 0.8, 0.3] : pk.kind === 'slip' ? [0.9, 0.9, 0.8] : [0.6, 0.65, 0.7]; const bob = tf.y + 0.6 + Math.sin(r.time * 3 + e) * 0.12; r.particles.push(tf.x, bob, tf.z, 0.35, c[0], c[1], c[2], 0.9, 0, 0, 0, 0); }
    for (const hz of sim.hazards) { const k = hz.kind; const a = Math.min(1, hz.life * 2), y = groundHeight(hz.x, hz.z) + .03;
      if (k === 'fire') r.decals.push(hz.x, y, hz.z, hz.r, 1, 0.45, 0.1, 0.9 * a, 3, 0, 0, 0);
      else if (k === 'circle') r.decals.push(hz.x, y, hz.z, hz.r, 0.35, 0.6, 1, 0.8 * a, 2, 0, 0, 0);
      else if ((k === 'road' || k === 'ranks') && hz.yaw !== undefined) r.decals.push(hz.x, y, hz.z, hz.r, k === 'road' ? 1 : 0.6, k === 'road' ? 0.6 : 0.5, k === 'road' ? 0.2 : 0.9, 0.8 * a, 4, 0, hz.yaw, hz.len ?? 6);
      else r.decals.push(hz.x, y, hz.z, hz.r, k === 'bead' ? 0.9 : 0.4, k === 'bead' ? 0.75 : 0.25, k === 'bead' ? 0.3 : 0.6, 0.6 * a, 2, 0, 0, 0); }
    // interactable beacons
    for (const it of sim.interactables) { if (it.active === false) continue; const near = sim.promptId === it.id; r.particles.push(it.x, groundHeight(it.x, it.z) + 1.2 + Math.sin(r.time * 2 + it.x) * 0.1, it.z, near ? 0.5 : 0.28, 0.9, 0.75, 0.4, near ? 0.9 : 0.4, 0, 0, 0, 0); }
    const drawViewport = (camera: OrbitCamera, viewport: RenderViewport, command: PlayerCommand,
      input: InputMapper, player?: Player, hiddenEntity?: number) => {
      r.beginSpells(); spellSprites.emit(sim, fx.spells, sim.time, opts.fx.particles);
      const yaw = Math.atan2(camera.fwd[0], camera.fwd[2]);
      for (const healing of healingActors) {
        const hand = sprites.framePoint(healing.entity, yaw, camera.right, viewport.id!, healingHandPoint);
        if (hand) spellSprites.drawHealing(hand, healing.phase);
      }
      const firstPerson = camera.firstPerson && player ? fpsWeapon.pass({
        player, time: sim.time, dt: cameraDt, movement: Math.min(1, Math.hypot(command.moveX, command.moveY)),
        look: [-input.look[0], input.look[1]], fov: camera.settings.fov, hiddenEntity,
      }) : undefined;
      r.render(camera.vp, camera.eye, camera.right, camera.up, camera.fwd, scene, viewport, firstPerson);
    };
    const half = coop ? Math.floor(r.w * .5) : r.w;
    drawViewport(cam, { id: 'player-one', x: 0, y: 0, w: half, h: r.h }, cmd, mapper, p);
    if (coop) drawViewport(coop.cam, { id: 'player-two', x: half, y: 0, w: r.w - half, h: r.h }, p2Cmd,
      coop.mapper, coop.companion.nativeCaster, coop.companion.e);
    r.decals.count = 0; r.particles.count = 0; r.particlesAlpha.count = 0;
    // HUD
    const hold = resolver.padHoldProgress > 0 ? resolver.padHoldProgress * 0.5 : p.interactT > 0 ? 0.5 + 0.5 * Math.min(1, p.interactT / HOLD_TIME) : 0;
    hud.storyConfirm = glyphFor(mapper.activeDevice === 'pad' ? 'jump' : 'interact');
    hud.prompt = campaignSim ? null : sim.promptId ? { text: sim.promptText, glyph: glyphFor('interact'), hold: sim.promptHold ? hold : 0, cost: sim.promptCost, afford: sim.valor >= sim.promptCost } : null;
    { const pad = mapper.activeDevice === 'pad'; hud.belt = pad ? [] : ['consumable1', 'consumable2', 'consumable3', 'consumable4'].map(a => glyphFor(a as any)); hud.beltCycle = pad ? glyphFor('consumableCycle') : ''; hud.beltUse = pad ? glyphFor('consumableUse') : ''; }
    { const dpr = Math.min(2, window.devicePixelRatio || 1), width = Math.floor(hud.cv.clientWidth * dpr), height = Math.floor(hud.cv.clientHeight * dpr);
      const scale = hudScale(width, height, hud.settings.scale), half = Math.floor(width / 2);
      hud.silverViews = [{ vp: cam.vp, x: 0, width: coop ? half : width, height, scale, hero: p.hero, companion: -1, profileId: o.profile?.profileId },
        ...(coop ? [{ vp: coop.cam.vp, x: half, width: width - half, height, scale, hero: coop.hero, companion: coop.slot, profileId: coopProfile?.profileId }] : [])];
    }
    const merchant = !paused && !over && campaignShopAt(sim.playerTf);
    hud.merchantHint = merchant ? `${merchant.name} · ${mapper.activeDevice === 'kbm' ? 'I to trade' : `${glyphFor('pause')} → Trade`}` : '';
    const hudStart = performance.now();
    hud.draw(sim, cam.vp, cmd, paused || over ? 0 : dt, !paused && !over && p2Cmd.aim, coop ? p2Cmd : undefined);
    if (tower && !paused && !over && !android) {
      const bounds = hud.cv.getBoundingClientRect();
      const reserved = currencyHud.walletBounds().map(rect => canvasRect(rect, bounds, hud.cv.width, hud.cv.height));
      const drawWalls = (view: OrbitCamera, x: number, width: number, origin: { x:number; y:number; z:number }, buyer = sim.player) => {
        const labelScale=hud.cv.width/Math.max(1,hud.cv.clientWidth);
        const grid = cameraGridAt(buyer.e);
        const statusBand = Math.min(86 * labelScale, hud.cv.height * .2);
        hud.g.save(); hud.g.beginPath(); hud.g.rect(x,0,width,hud.cv.height); hud.g.clip();
        drawHordeWallDisplays(hud.g,tower,(wx,wy,wz)=> {
          const [sx,sy,visible]=worldToScreen(view.vp,wx,wy,wz,width,hud.cv.height);
          if (!visible || sx<0 || sx>width || sy<0 || sy>hud.cv.height) return null;
          if (Math.abs(wy-origin.y)>5 || grid.raycast(origin.x,origin.z,wx,wz,1.5)<.97) return null;
          return {x:sx+x,y:sy,visible:true};
        },{origin,buyer,width:Math.min(310*labelScale,width*.58),maxDistance:6.5,scale:labelScale,
          viewport:{x,y:statusBand,width,height:hud.cv.height-statusBand}, reserved});
        hud.g.restore();
      };
      if (!cmd.aim) drawWalls(cam,0,coop?hud.cv.width/2:hud.cv.width,t);
      if(coop && coopTf && !p2Cmd.aim)drawWalls(coop.cam,hud.cv.width/2,hud.cv.width/2,coopTf,coop.companion.nativeCaster);
    }
    if (g.__game) g.__game.perf.hud = performance.now() - hudStart;
  }
  raf = requestAnimationFrame(frame);
}
