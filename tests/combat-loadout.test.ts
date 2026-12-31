import { describe, expect, it } from 'vitest';
import { HERO_FORMS } from '../src/game/data/hero-forms';
import { HEROES, HERO_IDS, type HeroId } from '../src/game/data/heroes';
import { MAGIC_SCHOOLS, HERO_MAGIC_SCHOOLS, magicLevelMultiplier } from '../src/game/data/magic';
import { MASTERY_SPELLS, arcanaSpellCost, arcanaSpellDuration } from '../src/game/data/spell-variants';
import { spellVisual } from '../src/game/data/spell-visuals';
import { CommandResolver, type InputView } from '../src/game/command';
import { nodeById } from '../src/game/meta/skills';
import {
  SPELL_CATALOG, COMBAT_MOVE_CATALOG, spellCatalogFor, combatMoveCatalogFor, defaultCombatLoadout,
  combatLoadoutFor, canBuyCombatMove, buyCombatMove, canEquipCombatMove, equipCombatMove,
  canEquipSpell, canEquipSpellFor, equipSpell, canLearnSpell, learnSpell, spellCostLabel, signatureFeatProgress,
} from '../src/game/meta/combat-loadout';
import { newProfile, migrate, exportProfile, importProfile, saveProfile, loadProfile, createSaveSlot, loadSaveSlots, SAVE_VERSION, type Profile } from '../src/game/meta/save';
import { simOptionsFor } from '../src/game/meta/loadout';
import { combatDamageMultiplier } from '../src/game/combat-stats';
import { Sim } from '../src/game/sim';
import { CampaignSim } from '../src/game/campaign-sim';
import { attackTiming, stepPlayer, giveWeapon } from '../src/game/player';
import { stepRanged } from '../src/game/guns';
import { stepProjectiles } from '../src/game/projectiles';
import { emptyCommand, type PlayerCommand } from '../src/game/types';
import { applyCompanionLoadout, compActor, compTf, hitCompanion, joinCoopCompanion, stepCompanions } from '../src/game/companions';
import { signatureFeatId } from '../src/game/meta/hero-specializations';
import { spellHudReadout } from '../src/game/ui/spell-hud';
import { absorbBarricadeSpellWard } from '../src/game/spell-wards';

const cmd = (overrides: Partial<PlayerCommand> = {}): PlayerCommand => ({ ...emptyCommand(), camYaw: 0, ...overrides });
const trained = (hero: HeroId = 'christian') => {
  const p = newProfile(1); p.heroes[hero].level = 5; p.heroes[hero].marks = 8; return p;
};
function field(hero: HeroId = 'christian', profile = trained(hero)) {
  const sim = new Sim({ hero, seed: 12, godMode: true, ...simOptionsFor(profile, hero) });
  sim.round = 2; sim.player.staminaDelay = 99;
  const e = sim.spawnEnemy('orc_grunt', sim.playerTf.x, sim.playerTf.z + 1.8);
  const actor = sim.world.get(e, 'actor')!; actor.hp = actor.maxHp = 10000;
  sim.hash.insert(e, sim.world.get(e, 'tf')!.x, sim.world.get(e, 'tf')!.z);
  return { sim, e, actor, profile };
}
function heavyDamage(p: Profile, charge: number, stamina = 100) {
  const { sim, actor } = field('christian', p);
  sim.player.stamina = stamina;
  stepPlayer(sim, 0, cmd({ heavyPress: true, heavyHeld: true }));
  stepPlayer(sim, charge, cmd({ heavyHeld: false }));
  const attack = sim.player.attack!, timing = attackTiming(sim.player, attack), remaining = sim.player.stamina;
  for (let i = 0; i < 60 && actor.hp === 10000; i++) stepPlayer(sim, 1 / 120, cmd());
  return { damage: 10000 - actor.hp, attack, timing, remaining, multiplier: sim.player.attackDmgMul };
}

describe('per-character loadout catalog, migration and ownership', () => {
  it('uses only the hero’s existing school and authored moves, with fixed bounded costs', () => {
    expect(SPELL_CATALOG.filter(s => !s.mastery)).toHaveLength(HERO_IDS.length * 2);
    expect(new Set(COMBAT_MOVE_CATALOG.map(m => m.id)).size).toBe(COMBAT_MOVE_CATALOG.length);
    for (const hero of HERO_IDS) {
      expect(spellCatalogFor(hero).filter(s => !s.mastery).map(s => s.name)).toEqual(MAGIC_SCHOOLS[HERO_MAGIC_SCHOOLS[hero]].spells);
      const catalog = combatMoveCatalogFor(hero);
      expect(catalog).toHaveLength(3 + Object.keys(HEROES[hero].combos).length);
      for (const move of catalog.filter(m => m.cost > 0)) {
        expect(move.attack).toBe(move.id === hero + ':form' ? HERO_FORMS[hero].attack.name : move.sequence === 'H' ? HEROES[hero].heavy.name : HEROES[hero].combos[move.sequence].name);
        expect(move.damageMul).toBeLessThanOrEqual(1.15); expect(move.extraStamina).toBeGreaterThan(0);
        expect(move.level).toBe(move.sequence === 'H' ? 3 : 5); expect(move.cost).toBe(move.sequence === 'H' ? 1 : 2);
      }
    }
  });

  it.each([1, 2, 3, 4])('adds neutral defaults to version %i without disturbing progress or currencies', version => {
    const p = migrate({ version, silver: 876, dust: 12, heroes: { christian: { level: 5, marks: 3, nodes: ['legacy-node'], silver: 91 } }, future: 'keep-me' });
    expect(p.version).toBe(SAVE_VERSION); expect(p.silver).toBe(876); expect(p.dust).toBe(12);
    expect(p.heroes.christian).toMatchObject({ level: 5, marks: 3, nodes: ['legacy-node'], silver: 91 });
    expect((p as unknown as { future: string }).future).toBe('keep-me');
    for (const hero of HERO_IDS) expect(combatLoadoutFor(p, hero)).toEqual(defaultCombatLoadout(hero));
  });

  it('sanitizes malformed, foreign, duplicate and unowned choices and retains valid Thread remaps', () => {
    const p = migrate({ heroes: {
      christian: { combatLoadout: { spells: { main: 'natalie:primary', alternate: 'christian:alternate' },
        move: 'wayward:heavy', ownedMoves: ['christian:heavy', 'christian:heavy', 'wayward:heavy', 'unknown'] } },
      wayward: { combatLoadout: { spells: { main: 'wayward:primary', alternate: 'wayward:primary' }, move: 'wayward:heavy', ownedMoves: [] } },
      natalie: { combatLoadout: { spells: { main: 'natalie:alternate', alternate: 'natalie:primary' } } },
      edmund: { combatLoadout: { spells: null, ownedMoves: 'edmund:heavy' } }, amara: { combatLoadout: [] },
    } });
    expect(p.heroes.christian.combatLoadout).toEqual({ ...defaultCombatLoadout('christian'), ownedMoves: ['christian:heavy'] });
    for (const hero of ['wayward', 'edmund', 'amara'] as const) expect(combatLoadoutFor(p, hero)).toEqual(defaultCombatLoadout(hero));
    expect(combatLoadoutFor(p, 'natalie').spells).toEqual({ main: 'natalie:alternate', alternate: 'natalie:primary' });
    expect(canEquipSpellFor(p, 'christian', 'main', 'natalie:primary').ok).toBe(false);
  });

  it('gates purchase and equip by hero, level, ownership and existing Marks, without touching attributes', () => {
    const p = newProfile(1), before = structuredClone(p.heroes.christian.attributes);
    expect(canBuyCombatMove(p, 'christian', 'christian:heavy')).toEqual({ ok: false, why: 'Character Level 3' });
    expect(buyCombatMove(p, 'christian', 'wayward:heavy')).toBe(false);
    expect(equipCombatMove(p, 'christian', 'christian:heavy')).toBe(false);
    p.heroes.christian.level = 3;
    expect(buyCombatMove(p, 'christian', 'christian:heavy')).toBe(true);
    expect(p.heroes.christian.marks).toBe(0); expect(p.heroes.wayward.marks).toBe(1);
    expect(combatLoadoutFor(p, 'christian').move).toBe('christian:native');
    expect(buyCombatMove(p, 'christian', 'christian:heavy')).toBe(false);
    expect(equipCombatMove(p, 'christian', 'christian:heavy')).toBe(true);
    p.heroes.christian.level = 2;
    expect(canEquipCombatMove(p, 'christian', 'christian:heavy').ok).toBe(false);
    expect(combatLoadoutFor(p, 'christian').move).toBe('christian:native');
    p.heroes.christian.level = 5; p.heroes.christian.marks = 1;
    expect(canBuyCombatMove(p, 'christian', 'christian:combo:LLH')).toEqual({ ok: false, why: '2 Marks' });
    expect(buyCombatMove(p, 'christian', 'christian:combo:LLH')).toBe(false);
    p.heroes.christian.marks = 2;
    expect(buyCombatMove(p, 'christian', 'christian:combo:LLH')).toBe(true);
    expect(equipCombatMove(p, 'christian', 'christian:combo:LLH')).toBe(true);
    expect(combatLoadoutFor(p, 'christian').ownedMoves).toHaveLength(2);
    expect(p.heroes.christian.attributes).toEqual(before); expect(p.heroes.christian.attributePoints).toBe(0);
    expect(p.heroes.christian.silver).toBe(0); expect(p.silver).toBe(250);
    p.heroes.wayward.level = 5; p.heroes.wayward.marks = Number.NaN;
    expect(buyCombatMove(p, 'wayward', 'wayward:heavy')).toBe(false);
  });

  it('swaps only the native pair for every hero and returns detached data', () => {
    const p = newProfile(1);
    expect(equipSpell(p, 'christian', 'main', 'christian:alternate')).toBe(true);
    expect(combatLoadoutFor(p, 'christian').spells).toEqual({ main: 'christian:alternate', alternate: 'christian:primary' });
    expect(equipSpell(p, 'christian', 'main', 'wayward:primary')).toBe(false);
    expect(canEquipSpell(p, 'natalie', 'alternate', 'natalie:primary').ok).toBe(true);
    expect(equipSpell(p, 'natalie', 'main', 'natalie:alternate')).toBe(true);
    const loadout = combatLoadoutFor(p, 'christian'); loadout.spells.main = 'foreign'; loadout.ownedMoves.push('foreign');
    expect(combatLoadoutFor(p, 'christian').spells.main).toBe('christian:alternate');
    expect(combatLoadoutFor(p, 'christian').ownedMoves).toEqual([]);
  });

  it('a node-only respec refunds no purchased technique Marks and does not allow duplicate purchase', () => {
    const p = trained(), h = p.heroes.christian, total = h.marks;
    const node = nodeById('christian_b0t1n0')!;
    if (!('cost' in node)) throw new Error('Expected a hero skill node');
    h.marks -= node.cost; h.nodes.push(node.id);
    buyCombatMove(p, 'christian', 'christian:heavy'); equipCombatMove(p, 'christian', 'christian:heavy');
    // The existing Infirmary refunds exactly node receipts and clears only nodes.
    const refunded = h.nodes.reduce((sum, id) => { const n = nodeById(id); return sum + (n && 'cost' in n ? n.cost : 0); }, 0);
    h.marks += refunded; h.nodes = []; h.respecs++;
    expect(h.marks).toBe(total - 1); expect(combatLoadoutFor(p, 'christian').move).toBe('christian:heavy');
    expect(buyCombatMove(p, 'christian', 'christian:heavy')).toBe(false);
    expect(h.marks).toBe(total - 1);
  });

  it('persists through BARBELO1 export, autosave and separate save slots', () => {
    const values = new Map<string, string>(), store = { getItem: (k: string) => values.get(k) ?? null, setItem: (k: string, v: string) => { values.set(k, v); } };
    const p = createSaveSlot(0, store); p.heroes.christian.level = 5; p.heroes.christian.marks = 4;
    buyCombatMove(p, 'christian', 'christian:combo:LLH'); equipCombatMove(p, 'christian', 'christian:combo:LLH');
    equipSpell(p, 'christian', 'main', 'christian:alternate'); saveProfile(p, store);
    const expected = combatLoadoutFor(p, 'christian');
    expect(combatLoadoutFor(loadProfile(store), 'christian')).toEqual(expected);
    expect(combatLoadoutFor(importProfile(exportProfile(p))!, 'christian')).toEqual(expected);
    const other = createSaveSlot(1, store); expect(combatLoadoutFor(other, 'christian')).toEqual(defaultCombatLoadout('christian'));
    expect(combatLoadoutFor(loadSaveSlots(store).profiles[0]!, 'christian')).toEqual(expected);
  });
});

describe('mastery spells and shared cast authority', () => {
  it.each(['christian', 'natalie', 'edmund'] as const)('earns all four %s milestones and round-trips independent two-slot choices', hero => {
    const profile = newProfile(), progress = profile.heroes[hero];
    const variants = MASTERY_SPELLS.filter(spell => spell.hero === hero);
    expect(variants.map(spell => [spell.level, spell.marks])).toEqual([[5, 1], [9, 2], [14, 2], [20, 0]]);
    progress.marks = 10;
    for (const spell of variants) {
      const marks = progress.marks;
      progress.level = spell.level - 1;
      expect(canLearnSpell(profile, hero, spell.id).ok).toBe(false);
      progress.level = spell.level;
      if (spell.level === 20) {
        const feat = signatureFeatProgress(profile, hero);
        expect(canLearnSpell(profile, hero, spell.id).why).toContain(feat.label);
        profile.challenges.progress[signatureFeatId(hero)] = feat.goal;
      }
      expect(learnSpell(profile, hero, spell.id)).toBe(true);
      expect(learnSpell(profile, hero, spell.id)).toBe(false);
      expect(progress.marks).toBe(marks - spell.marks);
      expect(spellVisual(spell.id)).toMatchObject({ id: spell.id, hero, mastery: true });
    }
    const [first, , , last] = variants;
    expect(equipSpell(profile, hero, 'main', first.id)).toBe(true);
    expect(combatLoadoutFor(profile, hero).spells.alternate).toBe(`${hero}:alternate`);
    expect(equipSpell(profile, hero, 'alternate', last.id)).toBe(true);
    expect(equipSpell(profile, hero, 'main', last.id)).toBe(true);
    const restored = importProfile(exportProfile(profile))!;
    expect(combatLoadoutFor(restored, hero).spells).toEqual({ main: last.id, alternate: first.id });
    expect(canEquipSpell(newProfile(), hero, 'main', last.id).ok).toBe(false);
    restored.challenges.progress[signatureFeatId(hero)] = 0;
    expect(combatLoadoutFor(restored, hero).spells.main).toBe(`${hero}:primary`);
  });

  it('matches P1 and P2 native cooldown, aim and Arcana-covered payment while keeping separate owners', () => {
    const host = trained(), guest = trained();
    host.heroes.christian.attributes.magic = 10; guest.heroes.christian.attributes.magic = 25;
    const { sim } = field('christian', host);
    const c = joinCoopCompanion(sim, { hero: 'christian', level: 5 }, undefined, guest.profileId)!;
    applyCompanionLoadout(sim, c, guest);
    const caster = c.nativeCaster!, ownFocus = sim.player.focus, guestFocus = caster.focus;
    const ownInput = cmd({ camYaw: .2, firePress: true });
    const guestInput = cmd({ device: 'pad', camYaw: Math.PI / 2, aim: true, firePress: true });
    stepRanged(sim, sim.player, 0, ownInput); stepCompanions(sim, 0, cmd(), guestInput);
    expect(ownFocus - sim.player.focus).toBeCloseTo(10.8);
    expect(guestFocus - caster.focus).toBeCloseTo(10.8);
    expect(caster.fireCd).toBe(sim.player.fireCd);
    stepRanged(sim, sim.player, 0, ownInput); stepCompanions(sim, 0, cmd(), guestInput);
    const ids = sim.world.query('proj');
    expect(ids).toHaveLength(2);
    expect(sim.world.get(ids[0], 'proj')).toMatchObject({ spell: 'christian:primary', owner: sim.player.e, ownerCompanion: -1 });
    expect(sim.world.get(ids[1], 'proj')).toMatchObject({ spell: 'christian:primary', owner: c.e, ownerCompanion: c.slot, ownerProfile: guest.profileId });
    expect(sim.world.get(ids[1], 'tf')!.vx).toBeGreaterThan(Math.abs(sim.world.get(ids[1], 'tf')!.vz));
    expect(arcanaSpellCost(25, 99)).toBe(22.5);
    expect(arcanaSpellDuration(5, 99)).toBe(6);
    expect(arcanaSpellDuration(5, -1)).toBe(5);
  });

  it('charges Natalie’s relocated P2 Thread normally and previews the actual selected slots', () => {
    const guest = trained('natalie'), { sim } = field();
    guest.heroes.natalie.attributes.magic = 10;
    const c = joinCoopCompanion(sim, { hero: 'natalie', level: 5 })!;
    expect(learnSpell(guest, 'natalie', 'natalie:lantern-thread')).toBe(true);
    expect(equipSpell(guest, 'natalie', 'alternate', 'natalie:primary')).toBe(true);
    expect(equipSpell(guest, 'natalie', 'main', 'natalie:lantern-thread')).toBe(true);
    applyCompanionLoadout(sim, c, guest);
    const caster = c.nativeCaster!, options = c.combatOptions!;
    const owner = { player: caster, loadout: options.combatLoadout, level: options.heroLevel, arcana: options.heroAttributes.magic };
    const read = (slot: 'main' | 'alternate') => spellHudReadout(owner, sim.time, slot);
    expect(read('main')).toMatchObject({ name: 'Lantern Thread', cost: '10.8 Radiance' });
    expect(read('alternate')).toMatchObject({ name: 'Thread of Blue Light', cost: '13.5 / 30 charged Radiance' });
    const hostFocus = sim.player.focus;
    stepCompanions(sim, .6, cmd(), cmd({ device: 'pad', aim: true, alt: true, altHeld: true }));
    expect(read('alternate').status).toBe('Release');
    expect(sim.world.query('proj')).toHaveLength(0);
    const chargedFrom = caster.radiance;
    stepCompanions(sim, 0, cmd(), cmd({ device: 'pad', aim: true }));
    expect(chargedFrom - caster.radiance).toBe(30);
    expect(sim.world.get(sim.world.query('proj')[0], 'proj')).toMatchObject({ kind: 'seeker', spell: 'natalie:primary', ownerProfile: guest.profileId });
    stepCompanions(sim, 0, cmd(), cmd({ device: 'pad', aim: true, firePress: true }));
    expect(chargedFrom - caster.radiance).toBeCloseTo(40.8);
    expect(sim.world.get(sim.world.query('proj')[1], 'proj')).toMatchObject({ kind: 'thread', spell: 'natalie:lantern-thread', mark: 6, ownerProfile: guest.profileId });
    expect(sim.player.focus).toBe(hostFocus);
  });

  it('gives the casting guest the Hearth Ward and expires it at its authored duration after Arcana training', () => {
    const guest = trained(), { sim } = field();
    sim.opts.godMode = false;
    guest.heroes.christian.attributes.magic = 20;
    learnSpell(guest, 'christian', 'christian:hearth-ward'); equipSpell(guest, 'christian', 'main', 'christian:hearth-ward');
    const c = joinCoopCompanion(sim, { hero: 'christian', level: 5 })!;
    applyCompanionLoadout(sim, c, guest);
    const hp = compActor(sim, c).hp, hostHP = sim.playerActor.hp, t = compTf(sim, c);
    stepCompanions(sim, 0, cmd(), cmd({ firePress: true }));
    hitCompanion(sim, c, 10, t.x, t.z + 1, 0, { unblockable: true });
    expect(compActor(sim, c).hp).toBe(hp);
    sim.time = 4.01;
    hitCompanion(sim, c, 10, t.x, t.z + 1, 0, { unblockable: true });
    expect(compActor(sim, c).hp).toBe(hp - 10);
    expect(sim.playerActor.hp).toBe(hostHP);
  });

  it('repairs and wards a single reachable Edmund barricade without charging for a missing target', () => {
    const profile = trained('edmund'), { sim } = field('edmund', profile);
    learnSpell(profile, 'edmund', 'edmund:copper-stitch'); equipSpell(profile, 'edmund', 'main', 'edmund:copper-stitch');
    sim.opts.combatLoadout = combatLoadoutFor(profile, 'edmund');
    const spell = spellCatalogFor('edmund').find(spell => spell.id === 'edmund:copper-stitch')!;
    const t = sim.playerTf, initial = sim.player.focus;
    stepRanged(sim, sim.player, 0, cmd({ firePress: true }));
    expect(sim.player.focus).toBe(initial);
    const chosen = sim.arena.thresholds[0];
    sim.setBarricade(0, chosen.maxSegments - 1);
    [t.x, t.z] = chosen.inner;
    stepRanged(sim, sim.player, 0, cmd({ firePress: true }));
    expect(sim.player.focus).toBe(initial - 16);
    expect(chosen.segments).toBe(chosen.maxSegments);
    expect(absorbBarricadeSpellWard(sim, chosen)).toBe(true);
    expect(absorbBarricadeSpellWard(sim, chosen)).toBe(false);
    expect(spellCostLabel(spell, 10)).toBe('14.4 Focus');
  });
});

describe('equipped loadouts affect the actual player controller', () => {
  it('changes normal and fully charged heavy damage, pays extra stamina once, and preserves timing and charge scaling', () => {
    const p = trained(), baseline = heavyDamage(p, 0.01), baselineCharged = heavyDamage(p, 1.2);
    buyCombatMove(p, 'christian', 'christian:heavy'); equipCombatMove(p, 'christian', 'christian:heavy');
    const normal = heavyDamage(p, 0.01), charged = heavyDamage(p, 1.2);
    expect(normal.damage).toBeGreaterThan(0); expect(normal.damage / baseline.damage).toBeCloseTo(1.12);
    expect(charged.damage / baselineCharged.damage).toBeCloseTo(1.12);
    expect(normal.remaining).toBe(86); expect(charged.remaining).toBe(86);
    expect(charged.multiplier).toBe(1.6); expect(normal.timing).toEqual(baseline.timing);
    expect(charged.attack).toMatchObject({ name: HEROES.christian.heavy.name, startup: HEROES.christian.heavy.startup, active: HEROES.christian.heavy.active, range: HEROES.christian.heavy.range });
    expect(HEROES.christian.heavy.dmg).toBe(2.4);
    const tired = heavyDamage(p, 0.01, 12);
    expect(tired.damage).toBeCloseTo(baseline.damage); expect(tired.remaining).toBe(2);
  });

  it('owned but unequipped moves grant no bonus, and equipping a combo affects only that authored move', () => {
    const p = trained(), baseline = heavyDamage(p, 0.01);
    buyCombatMove(p, 'christian', 'christian:heavy'); buyCombatMove(p, 'christian', 'christian:combo:LLH');
    expect(heavyDamage(p, 0.01).damage).toBeCloseTo(baseline.damage);
    equipCombatMove(p, 'christian', 'christian:combo:LLH');
    expect(heavyDamage(p, 0.01).damage).toBeCloseTo(baseline.damage);
    const { sim, actor } = field('christian', p);
    sim.player.seq = 'LL'; sim.player.comboWindow = 0.3;
    stepPlayer(sim, 0, cmd({ heavyPress: true }));
    expect(sim.player.attack!.name).toBe('Monument Haul'); expect(sim.player.stamina).toBe(84);
    expect(sim.player.attack!.dmg).toBeCloseTo(HEROES.christian.combos.LLH.dmg * 1.15);
    for (let i = 0; i < 60 && actor.hp === 10000; i++) stepPlayer(sim, 1 / 120, cmd());
    expect(actor.hp).toBeLessThan(10000); expect(sim.player.attack!.stun).toBe(1.5);
  });

  it.each(HERO_IDS)('%s keeps its baseline light string and default combo routes', hero => {
    const p = newProfile(1), { sim } = field(hero, p);
    expect(sim.opts.combatLoadout).toEqual(defaultCombatLoadout(hero));
    stepPlayer(sim, 0, cmd({ light: true })); expect(sim.player.attack).toBe(HEROES[hero].lights[0]);
    for (const [sequence, attack] of Object.entries(HEROES[hero].combos)) {
      sim.player.state = 'free'; sim.player.seq = sequence.slice(0, -1); sim.player.comboWindow = 0.3;
      stepPlayer(sim, 0, cmd({ [sequence.endsWith('H') ? 'heavyPress' : 'light']: true, sprint: sequence === 'SH', moveY: sequence === 'SH' ? 1 : 0 }));
      expect(sim.player.attack!.name).toBe(attack.name);
    }
  });

  it('swaps real Christian spell outputs and keeps native cooldowns, rubble and Focus across live option refresh', () => {
    const p = trained(), { sim } = field('christian', p); sim.player.mode = 'magic';
    stepRanged(sim, sim.player, 0, cmd({ firePress: true }));
    expect(sim.world.query('proj').map(e => sim.world.get(e, 'proj')!.kind)).toEqual(['ember']);
    expect(sim.player.focus).toBe(38); expect(sim.player.fireCd).toBe(0.32);
    equipSpell(p, 'christian', 'main', 'christian:alternate'); Object.assign(sim.opts, simOptionsFor(p, 'christian'));
    stepRanged(sim, sim.player, 0, cmd({ firePress: true }));
    expect(sim.player.rubble).toBe(5); expect(sim.player.altCd).toBe(0.6);
    expect(sim.world.query('proj').map(e => sim.world.get(e, 'proj')!.kind)).toEqual(['ember', 'rubble']);
    stepRanged(sim, sim.player, 0, cmd({ alt: true })); expect(sim.player.focus).toBe(38);
    stepRanged(sim, sim.player, 0.33, cmd({ alt: true })); expect(sim.player.focus).toBe(26);
    equipSpell(p, 'christian', 'main', 'christian:primary'); Object.assign(sim.opts, simOptionsFor(p, 'christian'));
    stepRanged(sim, sim.player, 0, cmd({ alt: true })); expect(sim.player.rubble).toBe(5);
    expect(sim.world.query('proj').map(e => sim.world.get(e, 'proj')!.spell)).toEqual(['christian:primary', 'christian:alternate', 'christian:primary']);
  });

  it.each(['edmund', 'bard', 'aseel', 'kayfa', 'stone', 'amara', 'walter'] as const)('%s’s equipped alternate invokes its native utility/effects', hero => {
    const p = trained(hero); equipSpell(p, hero, 'main', `${hero}:alternate`);
    const { sim } = field(hero, p); sim.player.mode = 'magic'; sim.player.focus = 100;
    const before = sim.playerTf.z;
    stepRanged(sim, sim.player, 0, cmd({ firePress: true }));
    expect(sim.player.altCd).toBeGreaterThan(0);
    if (hero === 'edmund') expect(sim.world.get(sim.world.query('proj')[0], 'proj')!.kind).toBe('wrench');
    if (hero === 'bard') expect(sim.hazards.filter(h => h.spell === 'bard:alternate')).toHaveLength(6);
    if (hero === 'kayfa') expect(sim.hazards[0].spell).toBe('kayfa:alternate');
    if (hero === 'stone') expect(sim.world.get(sim.aliveEnemies()[0], 'actor')!.reveal).toBe(6);
    if (hero === 'amara') expect(sim.player.stealthT).toBe(1.2);
    if (hero === 'walter') expect(sim.playerTf.z).not.toBe(before);
  });

  it('preserves Natalie’s release/charged seeking Thread and keeps her abilities available', () => {
    const { sim } = field('natalie'); sim.player.mode = 'magic'; sim.player.radiance = 100;
    stepRanged(sim, sim.player, 0.61, cmd({ firePress: true, fireHeld: true }));
    expect(sim.world.query('proj')).toHaveLength(0);
    stepRanged(sim, sim.player, 0, cmd());
    expect(sim.world.get(sim.world.query('proj')[0], 'proj')!.kind).toBe('seeker'); expect(sim.player.radiance).toBe(70);
    stepPlayer(sim, 0, cmd({ ability1: true })); expect(sim.player.circle).toBeGreaterThan(0);
  });

  it.each(['kbm', 'pad'] as const)('Natalie charges/release casts Thread in Alternate on %s while Main casts only Palm Burst', device => {
    const p = trained('natalie'); equipSpell(p, 'natalie', 'main', 'natalie:alternate');
    const { sim } = field('natalie', p); sim.player.mode = 'magic'; sim.player.radiance = 100;
    stepRanged(sim, sim.player, 0, cmd({ device, aim: true, firePress: true, fireHeld: true }));
    expect(sim.world.query('proj').map(e => sim.world.get(e, 'proj')!.kind)).toEqual(['palm']);
    expect(sim.player.castCharge).toBe(0); expect(sim.player.radiance).toBe(70);
    stepRanged(sim, sim.player, 0.61, cmd({ device, aim: true, alt: true, altHeld: true }));
    expect(sim.world.query('proj')).toHaveLength(1); expect(sim.player.castCharge).toBe(0.61);
    stepRanged(sim, sim.player, 0, cmd({ device, aim: true }));
    expect(sim.world.query('proj').map(e => sim.world.get(e, 'proj')!.kind)).toEqual(['palm', 'seeker']);
    expect(sim.player.radiance).toBe(40); expect(sim.player.fireCd).toBeCloseTo(1 / 1.2);
    stepRanged(sim, sim.player, 0.1, cmd({ device, aim: true, alt: true, altHeld: true }));
    stepRanged(sim, sim.player, 0, cmd({ device, aim: true })); expect(sim.world.query('proj')).toHaveLength(2);
    // Re-equipping during the native Thread cooldown cannot bypass it.
    equipSpell(p, 'natalie', 'main', 'natalie:primary'); Object.assign(sim.opts, simOptionsFor(p, 'natalie'));
    stepRanged(sim, sim.player, 0.1, cmd({ fireHeld: true })); stepRanged(sim, sim.player, 0, cmd());
    expect(sim.world.query('proj')).toHaveLength(2);
  });

  it('a short Alternate Thread hold keeps the uncharged thread cost and no automatic main Thread', () => {
    const p = trained('natalie'); equipSpell(p, 'natalie', 'main', 'natalie:alternate');
    const { sim } = field('natalie', p); sim.player.mode = 'magic'; sim.player.radiance = 80;
    stepRanged(sim, sim.player, 0.1, cmd({ alt: true, altHeld: true })); stepRanged(sim, sim.player, 0, cmd());
    expect(sim.world.get(sim.world.query('proj')[0], 'proj')!.kind).toBe('thread'); expect(sim.player.radiance).toBe(65);
    stepRanged(sim, sim.player, 0.1, cmd({ firePress: true, fireHeld: true })); stepRanged(sim, sim.player, 0, cmd());
    expect(sim.world.query('proj').map(e => sim.world.get(e, 'proj')!.kind)).toEqual(['thread', 'palm']);
  });

  it('maps held Alternate from the keyboard binding and aiming controller Y without changing default melee Y', () => {
    const resolve = (device: 'kbm' | 'pad', aiming: boolean) => {
      const input: InputView = { activeDevice: device, move: [0, 0], get: action => ({
        held: action === 'altFire' || action === 'attackHeavy' || aiming && action === 'aimRanged',
        pressed: action === 'altFire' || action === 'attackHeavy', device,
      } as ReturnType<InputView['get']>) };
      return new CommandResolver().resolve(input, { camYaw: 0, camPitch: 0, eye: [0, 1, 0], mode: 'magic', promptVisible: false, finisherAvailable: false, aiming, wheel: 0 }, 1 / 60);
    };
    expect(resolve('kbm', false).altHeld).toBe(true);
    expect(resolve('pad', true)).toMatchObject({ alt: true, altHeld: true, heavyHeld: false });
    expect(resolve('pad', false)).toMatchObject({ altHeld: false, heavyHeld: true });
    expect(emptyCommand().altHeld).toBe(false);
  });

  it('Campaign scene switches pick up the target hero’s persisted pair and technique, including later saves', () => {
    const p = trained('bard'); p.heroes.christian.level = 5; p.heroes.christian.marks = 4;
    buyCombatMove(p, 'bard', 'bard:heavy'); equipCombatMove(p, 'bard', 'bard:heavy');
    equipSpell(p, 'bard', 'main', 'bard:alternate'); equipSpell(p, 'christian', 'main', 'christian:alternate');
    const sim = new CampaignSim({ hero: 'christian', campaignProfile: p, ...simOptionsFor(p, 'christian') });
    expect(sim.player.hero).toBe('bard'); expect(sim.opts.combatLoadout).toEqual(combatLoadoutFor(p, 'bard'));
    // Same real scene setter used by story advancement; isolate the loadout switch from unrelated story puzzles.
    const scenes = sim as unknown as { setScene(index: number, fade: boolean): void };
    scenes.setScene(2, false); expect(sim.player.hero).toBe('christian');
    expect(sim.opts.combatLoadout.spells.main).toBe('christian:alternate');
    buyCombatMove(p, 'christian', 'christian:heavy'); equipCombatMove(p, 'christian', 'christian:heavy');
    scenes.setScene(3, false); expect(sim.opts.combatLoadout.move).toBe('christian:heavy');
    sim.player.mode = 'magic'; sim.player.altCd = 0; const rubble = sim.player.rubble;
    stepRanged(sim, sim.player, 0, cmd({ firePress: true })); expect(sim.player.rubble).toBe(rubble - 1);
    scenes.setScene(6, false); expect(sim.player.hero).toBe('natalie');
    expect(sim.opts.combatLoadout).toEqual(defaultCombatLoadout('natalie'));
  });
});

describe('independent human P2 loadouts', () => {
  it('refreshes only P2 from its own profile, preserves live health/resources/cooldowns, and rejects AI application', () => {
    const p1 = trained(), p2 = trained('wayward'), sim = new Sim({ hero: 'christian', ...simOptionsFor(p1, 'christian') });
    const c = joinCoopCompanion(sim, { hero: 'wayward', level: 1 })!;
    const first = structuredClone(sim.opts), original = structuredClone(p1);
    buyCombatMove(p2, 'wayward', 'wayward:heavy'); equipCombatMove(p2, 'wayward', 'wayward:heavy');
    equipSpell(p2, 'wayward', 'main', 'wayward:alternate'); compActor(sim, c).hp *= 0.4;
    expect(applyCompanionLoadout(sim, c, p2)).toBe(true);
    expect(c.combatLoadout).toEqual(combatLoadoutFor(p2, 'wayward')); expect(c.rewardProfile).toBe(p2.profileId);
    expect(compActor(sim, c).hp / compActor(sim, c).maxHp).toBeCloseTo(0.4);
    c.magicCd = 0.4; c.nativeAltCd = 0.7; c.combatStamina = 32; c.nativeCaster!.focus = 8;
    applyCompanionLoadout(sim, c, p2);
    expect(c.magicCd).toBe(0.4); expect(c.nativeAltCd).toBe(0.7); expect(c.combatStamina).toBe(32); expect(c.nativeCaster!.focus).toBe(8);
    expect(sim.opts).toEqual(first); expect(p1).toEqual(original);
    c.human = false; expect(applyCompanionLoadout(sim, c, p2)).toBe(false);
  });

  it('applies P2 heavy training after the authored wind-up and keeps its bonus out of P1 attacks', () => {
    const p2 = trained('christian'), { sim } = field('christian');
    const c = joinCoopCompanion(sim, { hero: 'christian', level: 5 })!, t = compTf(sim, c);
    t.x = sim.playerTf.x; t.z = sim.playerTf.z;
    buyCombatMove(p2, 'christian', 'christian:heavy'); equipCombatMove(p2, 'christian', 'christian:heavy');
    applyCompanionLoadout(sim, c, p2);
    stepCompanions(sim, 0, cmd(), cmd({ heavyPress: true }));
    expect(c.swingMotion!.atk.dmg).toBeCloseTo(HEROES.christian.heavy.dmg * 1.12);
    expect(c.swingMotion!.startup).toBe(HEROES.christian.heavy.startup); expect(c.combatStamina).toBe(96);
    expect(sim.stats.companionDamage).toBe(0);
    stepCompanions(sim, HEROES.christian.heavy.startup + 0.01, cmd(), cmd()); expect(sim.stats.companionDamage).toBeGreaterThan(0);
    stepPlayer(sim, 0, cmd({ heavyPress: true })); stepPlayer(sim, 0.01, cmd());
    expect(sim.player.attack!.dmg).toBe(HEROES.christian.heavy.dmg);
  });

  it('lets P2 equip a combo and execute its input string with a single stamina surcharge', () => {
    const p2 = trained(), { sim } = field(); const c = joinCoopCompanion(sim, { hero: 'christian', level: 5 })!;
    buyCombatMove(p2, 'christian', 'christian:combo:LLH'); equipCombatMove(p2, 'christian', 'christian:combo:LLH');
    applyCompanionLoadout(sim, c, p2);
    for (const input of [cmd({ light: true }), cmd({ light: true }), cmd({ heavyPress: true })]) {
      stepCompanions(sim, 0, cmd(), input); c.swingT = 0; delete c.swingMotion;
    }
    expect(c.combatStamina).toBe(94); expect(c.combatSequence).toBe('LLH');
    // Inspect another completed string's final attack before discarding its motion.
    c.combatSequence = 'LL'; c.combatWindow = 1;
    stepCompanions(sim, 0, cmd(), cmd({ heavyPress: true }));
    expect(c.swingMotion!.atk.name).toBe('Monument Haul'); expect(c.swingMotion!.atk.dmg).toBeCloseTo(HEROES.christian.combos.LLH.dmg * 1.15);
  });

  it('routes real P2 alternate projectiles to its own hero/profile and preserves cooldowns through swaps and reconnect', () => {
    const p2 = trained('wayward'), { sim } = field();
    const c = joinCoopCompanion(sim, { hero: 'wayward', level: 5 })!;
    equipSpell(p2, 'wayward', 'main', 'wayward:alternate'); applyCompanionLoadout(sim, c, p2);
    stepCompanions(sim, 0, cmd(), cmd({ firePress: true }));
    const projectile = sim.world.get(sim.world.query('proj')[0], 'proj')!;
    expect(projectile).toMatchObject({ kind: 'tankard', spell: 'wayward:alternate', owner: c.e, ownerHero: 'wayward', ownerCompanion: c.slot, ownerProfile: p2.profileId });
    expect(c.nativeCaster!.tankards).toBe(7); expect(sim.player.tankards).toBe(8);
    expect(c.nativeAltCd).toBe(0.45);
    equipSpell(p2, 'wayward', 'main', 'wayward:primary'); applyCompanionLoadout(sim, c, p2);
    stepCompanions(sim, 0, cmd(), cmd({ alt: true })); expect(c.nativeCaster!.tankards).toBe(7);
    c.human = false;
    const rejoined = joinCoopCompanion(sim, { hero: 'wayward', level: 5 }, c.slot)!;
    applyCompanionLoadout(sim, rejoined, p2);
    expect(rejoined.nativeCaster!.tankards).toBe(7); expect(rejoined.nativeAltCd).toBe(0.45);
    expect(rejoined.nativeCaster!.e).toBe(rejoined.e);
    stepProjectiles(sim, 0); // Captured launched identity remains the old recipient/entity after a slot change.
    expect(projectile.ownerProfile).toBe(p2.profileId);
  });

  it('P2 Stone and Walter native alternate effects use P2’s position and resources, not P1’s', () => {
    for (const hero of ['stone', 'walter'] as const) {
      const p2 = trained(hero), { sim, actor } = field(); const c = joinCoopCompanion(sim, { hero, level: 5 })!;
      equipSpell(p2, hero, 'main', `${hero}:alternate`); applyCompanionLoadout(sim, c, p2);
      const p1Tf = { ...sim.playerTf }, p1Hp = sim.playerActor.hp, p1Focus = sim.player.focus, before = { ...compTf(sim, c) };
      stepCompanions(sim, 0, cmd(), cmd({ firePress: true }));
      if (hero === 'stone') { expect(actor.reveal).toBe(6); expect(c.nativeCaster!.focus).toBe(30); }
      else { expect(compTf(sim, c).z).not.toBe(before.z); expect(compActor(sim, c).hp).toBeLessThan(compActor(sim, c).maxHp); }
      expect(sim.playerTf).toEqual(p1Tf); expect(sim.playerActor.hp).toBe(p1Hp); expect(sim.player.focus).toBe(p1Focus);
    }
  });

  it('P2 immediate damage applies its own scaling once and pays the P2 killer despite extreme P1 modifiers', () => {
    const p2 = trained('aseel'), { sim, e, actor } = field();
    sim.opts.persistentBonus.dmgMul = 90; sim.opts.persistentBonus.magicDmg = 70; sim.opts.heroAttributes.damage = 40;
    const c = joinCoopCompanion(sim, { hero: 'aseel', level: 5 })!;
    Object.assign(compTf(sim, c), { x: sim.playerTf.x, z: sim.playerTf.z });
    equipSpell(p2, 'aseel', 'main', 'aseel:alternate'); applyCompanionLoadout(sim, c, p2);
    const hp = sim.playerActor.hp, focus = sim.player.focus, radiance = sim.player.radiance, meter = sim.player.meter;
    const payouts: unknown[][] = []; sim.onSilverDrop = (...args) => { payouts.push(args); };
    stepCompanions(sim, 0, cmd(), cmd({ firePress: true }));
    expect(10000 - actor.hp).toBeCloseTo(20 * combatDamageMultiplier(c.combatOptions!, 'magic', 'orc') * magicLevelMultiplier(5));
    expect(sim.stats.companionDamage).toBeCloseTo(10000 - actor.hp); expect(sim.damageOwners.get(e)).toMatchObject({ hero: 'aseel', companion: c.slot, profileId: p2.profileId });
    actor.hp = 1; actor.stun = 0; sim.world.get(e, 'enemy')!.state = 'chase'; c.nativeAltCd = 0;
    stepCompanions(sim, 0, cmd(), cmd({ firePress: true }));
    expect(actor.dead).toBe(true); expect(payouts[0][0]).toBe('aseel'); expect(payouts[0][2]).toBe(c.slot); expect(payouts[0][3]).toBe(p2.profileId);
    expect(sim.stats.companionKills).toBe(1); expect(sim.playerActor.hp).toBe(hp);
    expect(sim.player.focus).toBe(focus); expect(sim.player.radiance).toBe(radiance); expect(sim.player.meter).toBe(meter);
  });

  it('P2 Kayfa’s equipped Relay Ward retains native slow/reveal with a different P1 hero and after disconnect', () => {
    const p2 = trained('kayfa'), { sim, actor } = field();
    const c = joinCoopCompanion(sim, { hero: 'kayfa', level: 5 })!;
    Object.assign(compTf(sim, c), { x: sim.playerTf.x, z: sim.playerTf.z });
    equipSpell(p2, 'kayfa', 'main', 'kayfa:alternate'); applyCompanionLoadout(sim, c, p2);
    const p1Focus = sim.player.focus, p1Radiance = sim.player.radiance;
    stepCompanions(sim, 0, cmd(), cmd({ firePress: true }));
    expect(sim.hazards[0]).toMatchObject({ spell: 'kayfa:alternate', ownerHero: 'kayfa', ownerCompanion: c.slot, ownerProfile: p2.profileId });
    c.human = false; c.abilityCd = 99;
    stepCompanions(sim, 0, cmd());
    expect(actor.reveal).toBe(0.5); expect(actor.chill).toBe(0.5);
    expect(sim.player.focus).toBe(p1Focus); expect(sim.player.radiance).toBe(p1Radiance);
  });

  it('P2 delayed projectile hits keep the launched profile after slot replacement and never apply P1 damage mods', () => {
    const p2 = trained('wayward'), { sim, e, actor } = field();
    sim.opts.persistentBonus.dmgMul = 100; sim.opts.persistentBonus.magicDmg = 100;
    const c = joinCoopCompanion(sim, { hero: 'wayward', level: 5 })!;
    equipSpell(p2, 'wayward', 'main', 'wayward:alternate'); applyCompanionLoadout(sim, c, p2);
    Object.assign(c.combatOptions!.persistentBonus, { dmgMul: 1.2, magicDmg: 0.25, orcDmg: 0.15 });
    const payouts: unknown[][] = []; sim.onSilverDrop = (...args) => { payouts.push(args); };
    const p1 = { hp: sim.playerActor.hp, focus: sim.player.focus, radiance: sim.player.radiance, meter: sim.player.meter };
    stepCompanions(sim, 0, cmd(), cmd({ firePress: true }));
    const shot = sim.world.query('proj')[0], projectile = sim.world.get(shot, 'proj')!, target = sim.world.get(e, 'tf')!;
    expect(projectile.dmg).toBeCloseTo(12);
    expect(projectile.combatSnapshot).toMatchObject({ heroLevel: 5, damageMul: 1.2, magicDmg: 0.25, orcDmg: 0.15 });
    const expected = projectile.dmg * magicLevelMultiplier(5) * combatDamageMultiplier(c.combatOptions!, 'magic', 'orc');
    c.combatOptions!.persistentBonus.magicDmg = 3;
    const next = trained('christian'); c.human = false;
    const replacement = joinCoopCompanion(sim, { hero: 'christian', level: 9 }, c.slot)!; next.heroes.christian.level = 9;
    next.heroes.christian.attributes.damage = 10; applyCompanionLoadout(sim, replacement, next);
    Object.assign(sim.world.get(shot, 'tf')!, { x: target.x, y: 1, z: target.z });
    actor.hp = actor.maxHp = expected + 50; projectile.pierce = 1;
    stepProjectiles(sim, 0);
    expect(actor.hp).toBeCloseTo(50); expect(sim.stats.companionDamage).toBeCloseTo(expected);

    const victim = sim.spawnEnemy('orc_grunt', target.x, target.z);
    const victimActor = sim.world.get(victim, 'actor')!; victimActor.hp = 1;
    sim.world.flush(); sim.rebuildHash(); stepProjectiles(sim, 0);
    expect(victimActor.dead).toBe(true); expect(sim.stats.companionDamage).toBeCloseTo(expected + 1);
    expect(payouts[0][0]).toBe('wayward'); expect(payouts[0][2]).toBe(c.slot); expect(payouts[0][3]).toBe(p2.profileId);
    expect(sim.playerActor.hp).toBe(p1.hp); expect(sim.player.focus).toBe(p1.focus); expect(sim.player.radiance).toBe(p1.radiance); expect(sim.player.meter).toBe(p1.meter);
    expect(sim.silverEarned.christian ?? 0).toBe(0);
  });

  it.each([false, true])('P2’s swapped Alternate Thread retains hold/charge/release using only P2 Radiance (gun=%s)', withGun => {
    const p2 = trained('natalie'), { sim } = field(); const c = joinCoopCompanion(sim, { hero: 'natalie', level: 5 })!;
    equipSpell(p2, 'natalie', 'main', 'natalie:alternate'); applyCompanionLoadout(sim, c, p2);
    if (withGun) { expect(giveWeapon(sim, c.nativeCaster!, 'service_pistol')).toBe(true); c.nativeCaster!.swapT = 0; }
    const rounds = c.nativeCaster!.spoils[0]?.gun?.mag;
    const p1Focus = sim.player.focus, p1Radiance = sim.player.radiance;
    stepCompanions(sim, 0.61, cmd(), cmd({ alt: true, altHeld: true }));
    expect(sim.world.query('proj')).toHaveLength(0);
    const before = c.nativeCaster!.radiance;
    stepCompanions(sim, 0, cmd(), cmd());
    expect(sim.world.get(sim.world.query('proj')[0], 'proj')!).toMatchObject({ kind: 'seeker', ownerHero: 'natalie', ownerCompanion: c.slot, ownerProfile: p2.profileId });
    expect(c.nativeCaster!.radiance).toBeCloseTo(before - 30);
    expect(c.nativeCaster!.spoils[0]?.gun?.mag).toBe(rounds);
    expect(sim.player.focus).toBe(p1Focus); expect(sim.player.radiance).toBe(p1Radiance);
  });
});

describe('hero forms', () => {
  it.each(HERO_IDS)('%s has a distinct three-strike technique with a free practice trial', hero => {
    const profile = newProfile(), h = profile.heroes[hero], key = hero + ':form';
    const { attack, sequence } = HERO_FORMS[hero];
    const execute = (practice: boolean) => {
      const sim = new Sim({ hero, ...simOptionsFor(profile, hero) });
      sim.practiceForms = practice;
      const p = sim.player;
      for (const input of sequence) {
        stepPlayer(sim, 1 / 60, cmd(input === 'H' ? { heavyPress: true } : { light: true }));
        if (p.state === 'charge') stepPlayer(sim, 1 / 60, cmd());
        expect(p.state).toBe('attack');
        const tm = attackTiming(p, p.attack!);
        p.t = tm.s + tm.a + tm.r;
        stepPlayer(sim, 1 / 60, cmd());
      }
      return p.attack?.name;
    };
    expect(execute(false)).not.toBe(attack.name);
    expect(execute(true)).toBe(attack.name);
    expect(combatLoadoutFor(profile, hero).ownedMoves).toEqual([]);
    h.level = 5; h.marks = 2;
    expect(buyCombatMove(profile, hero, key)).toBe(true);
    expect(h.marks).toBe(0);
    expect(execute(false)).not.toBe(attack.name);
    expect(equipCombatMove(profile, hero, key)).toBe(true);
    expect(execute(false)).toBe(attack.name);
    expect(combatLoadoutFor(migrate(JSON.parse(JSON.stringify(profile))), hero).move).toBe(key);
  });
});
