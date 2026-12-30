// Headless bot playtest (§24 tuning): many seeds × heroes × bot skills, with a soft-lock watchdog (no kill and no
// enemy losing HP for 120 s of combat), a per-round timeline, and a meta-economy pass that banks every run into one
// profile to watch Silver / XP / stash growth against the sinks (§13.5).
import { Sim } from './sim';
import { HordeTowerSim } from './horde-tower';
import { STAIR, stairCost } from './horde-tower-map';
import { findObjectiveRoute, type ObjectivePoint } from './objectives';
import { emptyCommand, type PlayerCommand } from './types';
import { applyCompanionLoadout, joinCoopCompanion } from './companions';
import { GameplayInventory } from './meta/gameplay-inventory';
import { PlaytestBot, AVERAGE, SKILLED, type BotSkill } from './bot';
import type { HeroId } from './data/heroes';
import { newProfile, type Profile } from './meta/save';
import { bankRun, type Banked } from './meta/rewards';
import { simOptionsFor } from './meta/loadout';
export interface PlaytestRun { hero: HeroId; seed: number; skill: string; difficulty: string; roundReached: number; roundsSurvived: number; outcome: string; time: number; kills: number;
  softlock: string; nanErr: string; roundTimes: number[]; valorPerRound: number[]; dmgTaken: number; repairs: number; pack: number; hpLeft: number; dmgBy: Record<string, number>; draughts: number; selfDmg: number;
  arena: 'legacy' | 'tower'; grossValor: number; killSilver: number; purchases: string[]; floors: number[];
  damageByStyle: Record<string, number>; startingWeapons: string[]; guestXp: number; bankedXp: number; bankedSilver: number }
export interface PlaytestOptions {
  hero: HeroId; seed: number; skill?: BotSkill; skillName?: string; maxRounds?: number; maxTime?: number;
  difficulty?: 'pilgrim' | 'warden' | 'vigil' | 'legend'; profile?: Profile; arena?: 'legacy' | 'tower'; startRound?: number;
  guest?: { hero: HeroId; profile: Profile };
  towerPlan?: { floor: -1 | 1; extractAfter: 5 | 10 };
}
/** Drive optional route probes through the same hold prompts and collision as a player. */
function towerPlanner(plan: NonNullable<PlaytestOptions['towerPlan']>) {
  let stairWaypoint = 0, nextPath = 0, goal = '', path: ObjectivePoint[] = [];
  return (sim: HordeTowerSim, dt: number): PlayerCommand | undefined => {
    const pt = sim.playerTf;
    const walk = ({ x, z }: ObjectivePoint) => ({
      ...emptyCommand(), camYaw: Math.atan2(x - pt.x, z - pt.z), sprint: true,
      moveY: Math.min(1, Math.hypot(x - pt.x, z - pt.z) / (6 * dt)),
    });
    if (sim.stair) {
      const side = plan.floor;
      const targets = [
        { x: side * STAIR.x, z: STAIR.turn - 2 },
        { x: -side * STAIR.x, z: STAIR.turn - 2 },
        { x: -side * STAIR.x, z: STAIR.landing },
      ];
      const current = targets[stairWaypoint];
      if (Math.hypot(current.x - pt.x, current.z - pt.z) < .15 && stairWaypoint < targets.length - 1) stairWaypoint++;
      return walk(targets[stairWaypoint]);
    }
    stairWaypoint = 0;
    if (sim.phase !== 'intermission') return undefined;
    const target = sim.stats.roundsSurvived >= plan.extractAfter && sim.extractOpen ? 'extract'
      : sim.floor === 0 && sim.stats.roundsSurvived >= 1 && sim.valor >= stairCost(plan.floor) ? plan.floor > 0 ? 'up' : 'down' : '';
    if (!target) return undefined;
    const it = sim.interactables.find(i => i.ref === target || i.id === target);
    if (!it) return undefined;
    if (sim.promptId === it.id) return { ...emptyCommand(), interactHeld: true, interactPress: true };
    if (goal !== target || sim.time >= nextPath) {
      path = findObjectiveRoute(sim.arena.grid, pt, { x: it.x, z: it.z, radius: .9 }, sim.playerActor.radius).slice(1);
      nextPath = sim.time + 1;
      goal = target;
    }
    while (path.length && Math.hypot(path[0].x - pt.x, path[0].z - pt.z) < .2) path.shift();
    return walk(path[0] ?? it);
  };
}
export function playtestRun(o: PlaytestOptions): { run: PlaytestRun; sim: Sim } {
  const arena = o.arena ?? 'legacy';
  const profile = o.profile ?? (arena === 'tower' ? newProfile(Date.UTC(2026, 10, 25)) : undefined);
  const inventory = arena === 'tower' ? new GameplayInventory({ profile, hero: o.hero, runId: `playtest-${o.seed}`, save: () => {} }) : undefined;
  const options = { hero: o.hero, seed: o.seed, startRound: o.startRound ?? 1, demo: arena === 'legacy', difficulty: o.difficulty ?? 'warden', ...(inventory?.options() ?? (profile ? simOptionsFor(profile, o.hero) : {})) } as const;
  const sim = inventory ? new HordeTowerSim({ ...options, floorPurchaseHooks: inventory.floorPurchaseHooks }) : new Sim(options);
  inventory?.bind(sim);
  const plan = sim instanceof HordeTowerSim && o.towerPlan ? towerPlanner(o.towerPlan) : undefined;
  if (plan && inventory) {
    sim.extractionMilestoneClaimed = round => inventory.extractionMilestoneClaimed(round);
    sim.onExtractionChoice = choice => { choice.extract('body'); };
  }
  const startingWeapons = sim.player.spoils.flatMap(spoil => spoil ? [spoil.def.id] : []);
  const guest = inventory && o.guest ? joinCoopCompanion(sim, { hero: o.guest.hero, level: o.guest.profile.heroes[o.guest.hero].level }) : undefined;
  const guestBot = guest ? new PlaytestBot({ ...(o.skill ?? AVERAGE), shop: false }) : undefined;
  if (inventory && guest && o.guest) {
    const guestProfile = inventory.registerPlayer(o.guest.profile, o.guest.hero);
    guest.rewardProfile = guestProfile.profileId;
    applyCompanionLoadout(sim, guest, guestProfile);
    if (guest.nativeCaster) inventory.bindWeaponPlayer(guestProfile, guest.nativeCaster);
  }
  let killSilver = 0;
  const receiveSilver = sim.onSilverDrop;
  sim.onSilverDrop = (hero, amount, slot, owner) => {
    if (slot < 0) killSilver += amount;
    return receiveSilver?.(hero, amount, slot, owner);
  };
  const purchases: string[] = [], floors = new Set<number>(), damageByStyle: Record<string, number> = {};
  const bot = new PlaytestBot(o.skill ?? AVERAGE); const dt = 1 / 60; const maxT = o.maxTime ?? 60 * 45; const maxR = o.maxRounds ?? 10;
  let steps = 0, nanErr = '', softlock = ''; let lastProgress = 0, lastKills = 0, lastHpSum = -1; const roundTimes: number[] = []; const dmgBy: Record<string, number> = {}; const d0 = sim.player.belt.find(b => b.id === 'draught')?.n ?? 0; const valorPerRound: number[] = []; let lastRound = 0, roundStartT = 0, roundStartValor = 0;
  const maxSteps = Math.ceil(maxT / dt * 3);
  while (sim.phase !== 'over' && sim.time < maxT && steps < maxSteps) {
    const planned = plan && sim instanceof HordeTowerSim ? plan(sim, dt) : undefined;
    if (!planned && (arena === 'tower' ? sim.stats.roundsSurvived >= maxR : sim.round > maxR) && sim.phase === 'intermission') break;
    if (!planned && sim.phase === 'intermission' && sim.phaseT > 3 && !sim.aliveEnemies().length && sim.round > 0 && sim.time % 1 < dt && !bot.skill.shop) sim.skipIntermission();
    sim.step(dt, planned ?? bot.command(sim, dt), guest && guestBot ? guestBot.command(sim, dt, guest) : undefined);
    if (sim instanceof HordeTowerSim) floors.add(sim.floor);
    for (const ev of sim.drain()) {
      if (ev.t === 'hurt') dmgBy[ev.src ?? '?'] = (dmgBy[ev.src ?? '?'] ?? 0) + ev.dmg;
      if (ev.t === 'purchase') purchases.push(ev.what);
      if (ev.t === 'hit' && ev.source !== 'other') damageByStyle[ev.source] = (damageByStyle[ev.source] ?? 0) + ev.dmg;
    }
    steps++;
    if (sim.round !== lastRound) { if (lastRound > 0) { roundTimes.push(Math.round(sim.time - roundStartT)); valorPerRound.push(Math.round(sim.totalValor - roundStartValor)); } lastRound = sim.round; roundStartT = sim.time; roundStartValor = sim.totalValor; lastProgress = sim.time; }
    if (steps % 60 === 0) {
      const alive = sim.aliveEnemies(); let hpSum = 0; for (const e of alive) hpSum += sim.world.get(e, 'actor')!.hp;
      if (sim.kills !== lastKills || hpSum < lastHpSum - 0.5 || sim.phase !== 'combat') lastProgress = sim.time; lastKills = sim.kills; lastHpSum = hpSum;
      if (sim.phase === 'combat' && sim.time - lastProgress > 120) { softlock = `round ${sim.round}: ${alive.length} alive, no progress 120s (enemies: ${alive.slice(0, 4).map(e => { const en = sim.world.get(e, 'enemy')!; const tf = sim.world.get(e, 'tf')!; return `${en.def.id}@${tf.x.toFixed(0)},${tf.z.toFixed(0)} ${en.state}`; }).join('; ')}; player@${sim.playerTf.x.toFixed(0)},${sim.playerTf.z.toFixed(0)} hp ${Math.round(sim.playerActor.hp)} downT ${sim.player.downT.toFixed(1)} prompt ${sim.promptId ?? '-'} flowAtFirst ${alive.length ? sim.flow.distAt(sim.world.get(alive[0], 'tf')!.x, sim.world.get(alive[0], 'tf')!.z).toFixed(1) : '-'})`; break; }
    }
    if (steps % 600 === 0) { const t = sim.playerTf; if (!isFinite(t.x) || !isFinite(t.z) || !isFinite(sim.playerActor.hp)) { nanErr = 'player NaN'; break; } }
  }
  if (steps >= maxSteps && sim.time < maxT && sim.phase !== 'over') softlock = `simulation clock stalled before ${maxT}s at wave ${sim.round}`;
  if (!Number.isFinite(sim.time)) nanErr = 'simulation clock NaN';
  const banked = inventory?.finish(sim.outcome === 'extracted') as Banked | undefined;
  return { sim, run: { arena, grossValor: sim.totalValor, killSilver, purchases, floors: [...floors], damageByStyle, startingWeapons,
    bankedXp: banked?.xp ?? 0, bankedSilver: banked?.silver ?? 0, guestXp: o.guest?.profile.lastRun?.xp ?? 0, hero: o.hero, seed: o.seed, skill: o.skillName ?? (o.skill === SKILLED ? 'skilled' : 'average'), difficulty: o.difficulty ?? 'warden', roundReached: sim.round, roundsSurvived: sim.stats.roundsSurvived, outcome: sim.outcome ?? (softlock ? 'softlock' : sim.time >= maxT ? 'timeout' : 'cap'), time: Math.round(sim.time), kills: sim.kills,
    softlock, nanErr, roundTimes, valorPerRound, dmgTaken: Math.round(sim.stats.damageTaken), repairs: sim.stats.repairs, pack: sim.pack.length, hpLeft: Math.round(sim.playerActor.hp), dmgBy: Object.fromEntries(Object.entries(dmgBy).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, Math.round(v)])), selfDmg: Math.round(sim.stats.selfDamage), draughts: d0 - (sim.player.belt.find(b => b.id === 'draught')?.n ?? 0) } };
}
/** bank a sequence of bot runs into one profile; returns the economy trajectory */
export function economyPass(runs: { hero: HeroId; seed: number; skill?: BotSkill; maxRounds?: number }[], now = Date.UTC(2026, 9, 4)) {
  const p = newProfile(now); const traj: { run: number; rank: number; silver: number; stash: number; xp: number; earned: number; rounds: number }[] = [];
  runs.forEach((r, i) => { const { run, sim } = playtestRun({ ...r, profile: p }); const b = bankRun(p, { hero: r.hero, rounds: run.roundsSurvived, kills: run.kills, extracted: run.outcome === 'extracted', difficulty: 'warden', bestCombo: sim.stats.bestCombo, pack: sim.pack, salvaged: sim.salvaged, stats: { repairs: sim.stats.repairs }, now: now + i * 3600e3 });
    traj.push({ run: i + 1, rank: p.rank, silver: p.silver, stash: p.stash.length, xp: b.xp, earned: b.silver, rounds: run.roundsSurvived }); });
  return { profile: p, traj };
}
