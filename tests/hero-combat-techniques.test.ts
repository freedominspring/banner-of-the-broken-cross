import { describe, expect, it } from 'vitest';
import { AudioEngine } from '../src/engine/audio';
import { AudioDirector } from '../src/game/audio-director';
import { applyCompanionLoadout, compActor, compTf, spawnCompanions } from '../src/game/companions';
import { HERO_IDS, type HeroId } from '../src/game/data/heroes';
import { spawnProj } from '../src/game/guns';
import { dayKey, trackRun, type RunStatsLite } from '../src/game/meta/challenges';
import { combatLoadoutFor, equipSpecialization, signatureFeatProgress } from '../src/game/meta/combat-loadout';
import { signatureFeatId, signatureFor } from '../src/game/meta/hero-specializations';
import { migrate, newProfile } from '../src/game/meta/save';
import { performFinisher } from '../src/game/player';
import { stepProjectiles } from '../src/game/projectiles';
import { Sim } from '../src/game/sim';

function combat(hero: HeroId) {
  const sim = new Sim({ hero, seed: 73 });
  sim.round = 2;
  sim.phase = 'combat';
  return sim;
}

function target(sim: Sim, guarded = false) {
  const { x, z } = sim.playerTf;
  const id = sim.spawnEnemy(guarded ? 'orc_shieldbearer' : 'orc_grunt', x, z);
  const actor = sim.world.get(id, 'actor')!;
  const enemy = sim.world.get(id, 'enemy')!;
  const tf = sim.world.get(id, 'tf')!;
  actor.hp = actor.maxHp = 1000;
  enemy.def = { ...enemy.def, armor: 0, weight: 2 };
  tf.yaw = 0;
  return { id, actor, enemy, tf };
}

function join(sim: Sim, hero: HeroId) {
  spawnCompanions(sim, [{ hero, level: 1, human: true }]);
  sim.world.flush();
  const companion = sim.companions[0];
  applyCompanionLoadout(sim, companion, newProfile());
  return { companion, caster: companion.nativeCaster!, actor: compActor(sim, companion) };
}

describe('hero combat techniques', () => {
  it('chains two different spell families on the same target and consumes the opening', () => {
    const sim = combat('natalie');
    const { id, actor } = target(sim);
    sim.player.radiance = 40;
    sim.damageEnemy(id, 100, { source: 'magic', kind: 'thread' });
    sim.damageEnemy(id, 100, { source: 'magic', kind: 'seeker' });
    expect(sim.player.radiance).toBe(40);
    expect(actor.hp).toBeCloseTo(800);
    sim.damageEnemy(id, 100, { source: 'magic', kind: 'palm' });
    expect(actor.hp).toBeCloseTo(680);
    expect(sim.player.radiance).toBe(52);
    expect(sim.drain()).toContainEqual(expect.objectContaining({ t: 'heroTechnique', kind: 'blue_chain', radiance: 12 }));
    sim.damageEnemy(id, 100, { source: 'magic', kind: 'thread' });
    expect(actor.hp).toBeCloseTo(580);
  });

  it('expires a chain mark and prevents a multi-target cast from multiplying the Radiance refund', () => {
    const sim = combat('natalie');
    const first = target(sim), second = target(sim);
    sim.player.radiance = 50;
    sim.damageEnemy(first.id, 100, { source: 'magic', kind: 'thread' });
    sim.time = 4.01;
    sim.damageEnemy(first.id, 100, { source: 'magic', kind: 'palm' });
    expect(first.actor.hp).toBeCloseTo(800);
    sim.damageEnemy(second.id, 100, { source: 'magic', kind: 'palm' });
    sim.damageEnemy(first.id, 100, { source: 'magic', kind: 'thread' });
    sim.damageEnemy(second.id, 100, { source: 'magic', kind: 'thread' });
    expect(first.actor.hp).toBeCloseTo(680);
    expect(second.actor.hp).toBeCloseTo(780);
    expect(sim.player.radiance).toBe(62);
  });

  it('keeps Natalie’s chain marks and Radiance isolated between players', () => {
    const sim = combat('natalie');
    const { companion, caster } = join(sim, 'natalie');
    const { id, actor } = target(sim);
    const owner = { hero: companion.hero, companion: companion.slot, profileId: companion.rewardProfile };
    sim.player.radiance = 50;
    caster.radiance = 50;
    sim.damageEnemy(id, 100, { source: 'magic', kind: 'thread' });
    sim.damageEnemy(id, 100, { source: 'magic', kind: 'palm', ...owner });
    sim.damageEnemy(id, 100, { source: 'magic', kind: 'thread', ...owner, profileId: 'previous-player' });
    expect(actor.hp).toBeCloseTo(700);
    expect(caster.radiance).toBe(50);
    sim.damageEnemy(id, 100, { source: 'magic', kind: 'thread', ...owner });
    expect(actor.hp).toBeCloseTo(580);
    expect(caster.radiance).toBe(62);
    expect(sim.player.radiance).toBe(50);
    expect(sim.drain()).toContainEqual(expect.objectContaining({ t: 'heroTechnique', kind: 'blue_chain', companionSlot: companion.slot }));
  });

  it('pays Wayward for ranged weak-point flanks away from melee range', () => {
    const sim = combat('wayward');
    const { id, actor, tf } = target(sim);
    sim.damageEnemy(id, 100, { source: 'gun', weak: true, fromX: tf.x, fromZ: tf.z + 5 });
    sim.damageEnemy(id, 100, { source: 'gun', weak: true, fromX: tf.x, fromZ: tf.z - 2 });
    sim.damageEnemy(id, 100, { source: 'gun', fromX: tf.x, fromZ: tf.z - 5 });
    expect(actor.hp).toBeCloseTo(700);
    sim.damageEnemy(id, 100, { source: 'gun', weak: true, fromX: tf.x, fromZ: tf.z - 5 });
    expect(actor.hp).toBeCloseTo(580);
    expect(sim.drain().filter(event => event.t === 'heroTechnique')).toEqual([expect.objectContaining({ kind: 'flank_shot' })]);
  });

  it('resolves a Wayward bow flank using the launch location after the archer moves', () => {
    const sim = combat('wayward');
    const { actor, tf } = target(sim);
    const arrow = spawnProj(sim, [tf.x, actor.height - 0.2, tf.z - 5], [0, 0, 1], 20, { kind: 'garrow', dmg: 100, headMult: 2 });
    sim.playerTf.z = tf.z + 5;
    sim.world.get(arrow, 'tf')!.z = tf.z;
    sim.world.flush();
    sim.rebuildHash();
    stepProjectiles(sim, 0);
    expect(actor.hp).toBeCloseTo(760);
    expect(sim.drain()).toContainEqual(expect.objectContaining({ t: 'heroTechnique', kind: 'flank_shot' }));
  });

  it('emits riposte impact only when the counter lands', () => {
    const sim = combat('christian');
    const guarded = target(sim, true);
    sim.damageEnemy(guarded.id, 50, { source: 'melee', kind: 'finisher', riposte: true, fromX: guarded.tf.x, fromZ: guarded.tf.z + 5 });
    expect(sim.drain()).not.toContainEqual(expect.objectContaining({ t: 'riposte' }));
    const enemy = target(sim);
    enemy.enemy.ripostable = 1;
    performFinisher(sim, sim.player, enemy.id);
    expect(sim.drain()).toEqual(expect.arrayContaining([
      expect.objectContaining({ t: 'finisher', riposte: true }), expect.objectContaining({ t: 'riposte' }),
    ]));
    enemy.enemy.state = 'knockdown';
    performFinisher(sim, sim.player, enemy.id);
    expect(sim.drain()).not.toContainEqual(expect.objectContaining({ t: 'riposte' }));
  });

  it('gives ripostes a distinct impact cue and coalesces a multi-target chain sound', () => {
    const sim = combat('natalie');
    const audio = new AudioDirector(new AudioEngine());
    const at = { x: 0, y: 1, z: 0 };
    audio.handle({ t: 'finisher', ...at, riposte: true }, sim);
    expect(audio.log).toEqual([]);
    audio.handle({ t: 'riposte', ...at }, sim);
    expect(audio.log).toEqual(['melee.block.break', 'melee.finisher']);
    audio.handle({ t: 'heroTechnique', kind: 'blue_chain', ...at }, sim);
    audio.handle({ t: 'heroTechnique', kind: 'blue_chain', ...at }, sim);
    expect(audio.log.filter(id => id === 'magic.cast.alt_natalie')).toHaveLength(1);
  });

  it('pays the human finisher owner once and ignores a former P2’s slot after replacement', () => {
    const sim = combat('christian');
    const { companion, caster, actor } = join(sim, 'natalie');
    const options = companion.combatOptions!;
    sim.opts.persistentBonus.finisherHeal = 0.5;
    options.persistentBonus.finisherHeal = 0.2;
    options.persistentBonus.valorFinisher = 25;
    options.persistentBonus.valorMul = 1.2;
    sim.playerActor.hp = sim.playerActor.maxHp * 0.5;
    actor.hp = actor.maxHp * 0.4;
    const { id, enemy, actor: victim, tf } = target(sim);
    victim.hp = 10;
    enemy.state = 'knockdown';
    tf.x = compTf(sim, companion).x;
    tf.z = compTf(sim, companion).z + 1;
    performFinisher(sim, caster, id, companion.slot);
    expect(actor.hp).toBeCloseTo(actor.maxHp * 0.63);
    expect(sim.playerActor.hp).toBeCloseTo(sim.playerActor.maxHp * 0.5);
    expect(sim.roundFinishers).toBe(1);
    expect(sim.drain()).toContainEqual(expect.objectContaining({ t: 'valor', amount: 186 }));

    const formerTarget = target(sim);
    formerTarget.actor.hp = 10;
    sim.damageEnemy(formerTarget.id, 50, { source: 'melee', hero: companion.hero, companion: companion.slot, profileId: 'former-p2', kind: 'finisher' });
    expect(actor.hp).toBeCloseTo(actor.maxHp * 0.63);
    expect(sim.drain()).toContainEqual(expect.objectContaining({ t: 'valor', amount: 130 }));
  });
});

const emptyRun: RunStatsLite = {
  kills: 0, meleeKills: 0, gunKills: 0, magicKills: 0, finishers: 0, perfectParries: 0,
  rounds: 0, extracted: false, bestCombo: 0,
};

function specializedNatalie(choice: 'power' | 'utility') {
  const profile = newProfile();
  trackRun(profile.challenges, 'natalie', { ...emptyRun, blueChains: 6 });
  expect(equipSpecialization(profile, 'natalie', choice)).toBe(true);
  const sim = combat('natalie');
  sim.opts.combatLoadout = combatLoadoutFor(profile, 'natalie');
  return sim;
}

function blueChain(sim: Sim, id: number, owner = {}) {
  sim.damageEnemy(id, 100, { source: 'magic', kind: 'thread', ...owner });
  sim.damageEnemy(id, 100, { source: 'magic', kind: 'palm', ...owner });
}

describe('Horde signature progression', () => {
  it('earns and migrates a separate exclusive signature choice for every hero', () => {
    const profile = newProfile();
    for (const hero of HERO_IDS) {
      const other = HERO_IDS.find(id => id !== hero)!;
      const { feat } = signatureFor(hero);
      expect(equipSpecialization(profile, hero, 'power')).toBe(false);
      const earned = trackRun(profile.challenges, hero, { ...emptyRun, [feat.stat]: feat.goal });
      expect(earned).toContainEqual(expect.objectContaining({ id: signatureFeatId(hero), signatureFeat: true }));
      expect(signatureFeatProgress(profile, hero).complete).toBe(true);
      expect(signatureFeatProgress(profile, other).complete).toBe(hero !== HERO_IDS[0]);
      const marks = profile.heroes[hero].marks;
      expect(equipSpecialization(profile, hero, 'power')).toBe(true);
      expect(equipSpecialization(profile, hero, 'utility')).toBe(true);
      expect(profile.heroes[hero].marks).toBe(marks);
      expect(combatLoadoutFor(migrate(structuredClone(profile)), hero).specialization).toBe('utility');
    }
  });

  it('keeps the existing loadout of a profile imported without feat progress', () => {
    const profile = newProfile();
    profile.heroes.natalie.combatLoadout.specialization = 'power';
    const restored = migrate(structuredClone(profile));
    expect(combatLoadoutFor(restored, 'natalie')).toEqual({
      spells: { main: 'natalie:primary', alternate: 'natalie:alternate' }, move: 'natalie:native', ownedMoves: [],
    });
  });

  it('gives Blue Focus more follow-up damage on the chained target only', () => {
    const sim = specializedNatalie('power');
    const struck = target(sim), nearby = target(sim);
    nearby.tf.x += 1;
    sim.world.flush();
    sim.rebuildHash();
    blueChain(sim, struck.id);
    expect(struck.actor.hp).toBeCloseTo(750);
    expect(nearby.actor.hp).toBe(1000);
    expect(nearby.actor.reveal).toBe(0);
  });

  it('reveals only two nearby targets with Shared Light and protects its cooldown from a second chain', () => {
    const sim = specializedNatalie('utility');
    const struck = target(sim), near = [target(sim), target(sim), target(sim)], far = target(sim);
    for (const [index, enemy] of near.entries()) enemy.tf.x += .25 * (index + 1);
    far.tf.x += 5;
    sim.world.flush();
    sim.rebuildHash();
    blueChain(sim, struck.id);
    expect(struck.actor.hp).toBeCloseTo(780);
    expect(near.map(enemy => enemy.actor.reveal)).toEqual([4, 4, 0]);
    expect(far.actor.reveal).toBe(0);
    for (const enemy of near) expect(enemy.actor.hp).toBe(1000);
    near[0].actor.reveal = 0;
    blueChain(sim, struck.id);
    expect(near[0].actor.reveal).toBe(0);
    sim.time = 3;
    blueChain(sim, struck.id);
    expect(near[0].actor.reveal).toBe(4);
  });

  it('uses Player 2’s own equipped signature and counts each chained target once per owner', () => {
    const sim = combat('natalie');
    const { companion } = join(sim, 'natalie');
    const guest = newProfile();
    trackRun(guest.challenges, 'natalie', { ...emptyRun, blueChains: 6 });
    equipSpecialization(guest, 'natalie', 'power');
    applyCompanionLoadout(sim, companion, guest);
    const victim = target(sim), counters: number[] = [];
    sim.onHordeCombat = (owner, counter) => { if (counter.blueChains) counters.push(owner.companion); };
    const owner = { hero: 'natalie', companion: companion.slot, profileId: companion.rewardProfile };
    blueChain(sim, victim.id, owner);
    expect(victim.actor.hp).toBeCloseTo(750);
    blueChain(sim, victim.id, owner);
    blueChain(sim, victim.id);
    expect(victim.actor.hp).toBeCloseTo(280);
    expect(counters).toEqual([companion.slot, -1]);
  });

  it('counts actual Bronze Doors extractions and drops only unclaimed legacy visit counts', () => {
    const p = newProfile();
    const now = Date.UTC(2026, 10, 27);
    p.challenges.day = dayKey(now);
    p.challenges.daily = ['d_runs3'];
    p.challenges.progress.d_runs3 = 2;
    trackRun(p.challenges, 'christian', emptyRun, now);
    expect(p.challenges.progress.d_runs3).toBe(0);
    const exit = { ...emptyRun, rounds: 5, extracted: true };
    trackRun(p.challenges, 'christian', exit, now);
    trackRun(p.challenges, 'christian', { ...exit, extracted: false }, now);
    expect(p.challenges.progress.d_runs3).toBe(1);
    const legacyClaim = newProfile();
    legacyClaim.challenges.day = dayKey(now);
    legacyClaim.challenges.daily = ['d_runs3'];
    legacyClaim.challenges.progress.d_runs3 = 3;
    legacyClaim.challenges.claimed = ['d_runs3'];
    trackRun(legacyClaim.challenges, 'christian', emptyRun, now);
    expect(legacyClaim.challenges.claimed).toContain('d_runs3');
    expect(legacyClaim.challenges.progress.d_runs3).toBe(3);
  });
});
