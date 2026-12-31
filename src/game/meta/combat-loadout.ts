import { HERO_FORMS } from '../data/hero-forms';
import { HEROES, HERO_IDS, type HeroId } from '../data/heroes';
import { HERO_MAGIC_SCHOOLS, MAGIC_SCHOOLS, type MagicSchoolId } from '../data/magic';
import { MASTERY_SPELLS, arcanaSpellCost, nativeSpellPrice, THREAD_CHARGE_COST, type MasterySpell } from '../data/spell-variants';
import type { Profile } from './save';
import { signatureFeatId, signatureFor, type HeroSpecialization } from './hero-specializations';

export type SpellSlot = 'main' | 'alternate';
export interface SpellDef {
  readonly id: string; readonly hero: HeroId; readonly school: MagicSchoolId;
  readonly name: string; readonly description: string; readonly nativeSlot?: SpellSlot;
  readonly mastery?: MasterySpell;
}
export interface CombatMoveDef {
  readonly id: string; readonly hero: HeroId; readonly name: string; readonly description: string;
  /** H = ordinary heavy; other strings are authored combo inputs (S = sprint). */
  readonly sequence: string; readonly attack: string;
  readonly level: number; readonly cost: number; readonly damageMul: number; readonly extraStamina: number;
}
export interface HeroCombatLoadout {
  spells: Record<SpellSlot, string>;
  /** One technique, or the free native kit. Ownership alone grants no bonuses. */
  move: string;
  ownedMoves: string[];
  ownedSpells?: string[];
  /** An optional signature specialization is earned by that hero’s feat. */
  specialization?: HeroSpecialization;
}
export interface LoadoutCheck { ok: boolean; why?: string }

const NATIVE_SPELLS = HERO_IDS.flatMap(hero => {
  const school = HERO_MAGIC_SCHOOLS[hero];
  return MAGIC_SCHOOLS[school].spells.map((name, index): SpellDef => Object.freeze({
    id: `${hero}:${index === 0 ? 'primary' : 'alternate'}`, hero, school, name,
    nativeSlot: index === 0 ? 'main' : 'alternate',
    description: `Native ${MAGIC_SCHOOLS[school].name} spell.${hero === 'natalie' && index === 0 ? ' Hold the equipped input, then release for Thread. Hold for at least 0.6 seconds for a seeking cast.' : ''}`,
  }));
});
export const SPELL_CATALOG: readonly SpellDef[] = Object.freeze([
  ...NATIVE_SPELLS,
  ...MASTERY_SPELLS.map(mastery => Object.freeze({ ...mastery, school: HERO_MAGIC_SCHOOLS[mastery.hero], mastery })),
]);
const spellsById = new Map(SPELL_CATALOG.map(spell => [spell.id, spell]));

export function spellCostLabel(spell: SpellDef, arcana: number) {
  const resource = HEROES[spell.hero].resource === 'radiance' ? 'Radiance' : 'Focus';
  const base = spell.mastery?.cost ?? nativeSpellPrice(spell.hero, spell.nativeSlot === 'main' ? 'primary' : 'alternate');
  if (spell.id === 'christian:alternate') return '1 Rubble';
  if (spell.id === 'wayward:alternate') return '1 Tankard';
  const cost = arcanaSpellCost(base, arcana);
  if (spell.id === 'natalie:primary') return `${cost} / ${THREAD_CHARGE_COST} charged ${resource}`;
  return cost ? `${cost} ${resource}` : 'No resource cost';
}
export const COMBAT_MOVE_CATALOG: readonly CombatMoveDef[] = Object.freeze(HERO_IDS.flatMap(hero => {
  const h = HEROES[hero], form = HERO_FORMS[hero];
  const trained = (sequence: string, attack: string, heavy: boolean): CombatMoveDef => Object.freeze({
    id: heavy ? `${hero}:heavy` : `${hero}:combo:${sequence}`, hero,
    name: `${attack} — Committed`, attack, sequence,
    level: heavy ? 3 : 5, cost: heavy ? 1 : 2,
    damageMul: heavy ? 1.12 : 1.15, extraStamina: heavy ? 4 : 6,
    description: `${sequence}: +${heavy ? 12 : 15}% damage for ${heavy ? 4 : 6} extra stamina per attack. Uses the native move when stamina is low. Other moves keep their native effects.`,
  });
  return [Object.freeze({ id: `${hero}:native`, hero, name: 'Native kit', description: 'All original attacks and combos, with their original costs and damage.',
    sequence: '', attack: '', level: 1, cost: 0, damageMul: 1, extraStamina: 0 }),
    Object.freeze({ id: hero + ':form', hero, name: form.attack.name, attack: form.attack.name, sequence: form.sequence,
      cost: 2, level: 5, damageMul: 1, extraStamina: 8,
      description: form.effect + ' Final strike costs 8 stamina. Try it free in Training.' }),
    trained('H', h.heavy.name, true), ...Object.entries(h.combos).map(([sequence, attack]) => trained(sequence, attack.name, false))];
}));
export const spellCatalogFor = (hero: HeroId): readonly SpellDef[] => SPELL_CATALOG.filter(s => s.hero === hero);
export const combatMoveCatalogFor = (hero: HeroId): readonly CombatMoveDef[] => COMBAT_MOVE_CATALOG.filter(m => m.hero === hero);
export function defaultCombatLoadout(hero: HeroId): HeroCombatLoadout {
  return { spells: { main: `${hero}:primary`, alternate: `${hero}:alternate` }, move: `${hero}:native`, ownedMoves: [] };
}

function validSpells(hero: HeroId, picks: HeroCombatLoadout['spells'] | undefined, allowed: (spell: SpellDef) => boolean) {
  const native = defaultCombatLoadout(hero).spells;
  const valid = (id?: string) => {
    const spell = id ? spellsById.get(id) : undefined;
    return spell?.hero === hero && allowed(spell) ? spell.id : undefined;
  };
  const main = valid(picks?.main), alternate = valid(picks?.alternate);
  if (main && alternate && main === alternate) return native;
  return {
    main: main ?? (alternate === native.main ? native.alternate : native.main),
    alternate: alternate ?? (main === native.alternate ? native.main : native.alternate),
  };
}

/** Additive migration: only this hero's known spells and technique receipts survive. */
export function sanitizeCombatLoadout(hero: HeroId, raw: unknown): HeroCombatLoadout {
  const base = defaultCombatLoadout(hero);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const value = raw as Partial<HeroCombatLoadout>, spells = spellCatalogFor(hero);
  const ownedSpells = spells.filter(spell => spell.mastery && Array.isArray(value.ownedSpells) && value.ownedSpells.includes(spell.id)).map(spell => spell.id);
  if (ownedSpells.length) base.ownedSpells = ownedSpells;
  base.spells = validSpells(hero, value.spells, spell => !spell.mastery || ownedSpells.includes(spell.id));
  const moves = combatMoveCatalogFor(hero);
  base.ownedMoves = moves.filter(m => m.cost > 0 && Array.isArray(value.ownedMoves) && value.ownedMoves.includes(m.id)).map(m => m.id);
  if (moves.some(m => m.id === value.move && (m.cost === 0 || base.ownedMoves.includes(m.id)))) base.move = value.move!;
  if (value.specialization === 'power' || value.specialization === 'utility') base.specialization = value.specialization;
  return base;
}
/** Detached query: also works on legacy saves; level gates apply on equip and run. */
export function combatLoadoutFor(profile: Profile, hero: HeroId): HeroCombatLoadout {
  const loadout = sanitizeCombatLoadout(hero, profile.heroes[hero]?.combatLoadout);
  const level = profile.heroes[hero]?.level ?? 1;
  const feat = signatureFeatProgress(profile, hero).complete;
  loadout.spells = validSpells(hero, loadout.spells, spell => !spell.mastery || (level >= spell.mastery.level && (spell.mastery.level < 20 || feat)));
  const move = combatMoveCatalogFor(hero).find(m => m.id === loadout.move)!;
  if (!Number.isFinite(profile.heroes[hero]?.level) || profile.heroes[hero].level < move.level) loadout.move = `${hero}:native`;
  if (!feat) delete loadout.specialization;
  return loadout;
}

export function equippedSpell(loadout: HeroCombatLoadout, hero: HeroId, slot: SpellSlot, level = 1): SpellDef {
  const spell = spellsById.get(loadout.spells[slot]);
  if (spell?.hero === hero && (!spell.mastery || (level >= spell.mastery.level && loadout.ownedSpells?.includes(spell.id)))) return spell;
  const native = slot === 'main' ? 'primary' : 'alternate';
  return spellsById.get(`${hero}:${native}`)!;
}

export function signatureFeatProgress(profile: Profile, hero: HeroId) {
  const feat = signatureFor(hero).feat;
  const progress = profile.challenges?.progress?.[signatureFeatId(hero)] ?? 0;
  const count = Number.isFinite(progress) ? Math.max(0, Math.min(feat.goal, Math.floor(progress))) : 0;
  return { ...feat, count, complete: count >= feat.goal };
}

export function equipSpecialization(profile: Profile, hero: HeroId, choice: HeroSpecialization): boolean {
  if (!profile.heroes[hero] || (choice !== 'power' && choice !== 'utility') || !signatureFeatProgress(profile, hero).complete) return false;
  profile.heroes[hero].combatLoadout = { ...combatLoadoutFor(profile, hero), specialization: choice };
  return true;
}

export function canEquipSpell(profile: Profile, hero: HeroId, slot: SpellSlot, spellId: string): LoadoutCheck {
  if (!profile.heroes[hero]) return { ok: false, why: 'Unknown character' };
  if (slot !== 'main' && slot !== 'alternate') return { ok: false, why: 'Unknown spell slot' };
  const spell = spellsById.get(spellId);
  if (spell?.hero !== hero) return { ok: false, why: 'Choose a spell from this character’s school' };
  if (spell.mastery) {
    const gate = spellMilestone(profile, hero, spell.mastery);
    if (!gate.ok) return gate;
    if (!combatLoadoutFor(profile, hero).ownedSpells?.includes(spell.id)) return { ok: false, why: 'Learn this spell in the Spellbook' };
  }
  return { ok: true };
}
export const canEquipSpellFor = canEquipSpell;
/** Move an equipped spell to swap slots, or replace only the selected slot. */
export function equipSpell(profile: Profile, hero: HeroId, slot: SpellSlot, spellId: string): boolean {
  if (!canEquipSpell(profile, hero, slot, spellId).ok) return false;
  const loadout = combatLoadoutFor(profile, hero), other = slot === 'main' ? 'alternate' : 'main';
  if (loadout.spells[other] === spellId) loadout.spells[other] = loadout.spells[slot];
  loadout.spells[slot] = spellId;
  profile.heroes[hero].combatLoadout = loadout; return true;
}

function spellMilestone(profile: Profile, hero: HeroId, spell: MasterySpell): LoadoutCheck {
  if (!(profile.heroes[hero].level >= spell.level)) return { ok: false, why: `Mastery ${spell.level}` };
  const feat = signatureFeatProgress(profile, hero);
  if (spell.level === 20 && !feat.complete) return { ok: false, why: `${feat.label} · ${feat.count}/${feat.goal}` };
  return { ok: true };
}

export function canLearnSpell(profile: Profile, hero: HeroId, spellId: string): LoadoutCheck {
  const progress = profile.heroes[hero], spell = spellsById.get(spellId);
  if (!progress || spell?.hero !== hero || !spell.mastery) return { ok: false, why: 'Choose a mastery spell from this character’s school' };
  const gate = spellMilestone(profile, hero, spell.mastery);
  if (!gate.ok) return gate;
  if (combatLoadoutFor(profile, hero).ownedSpells?.includes(spellId)) return { ok: false, why: 'Already learned' };
  const cost = spell.mastery.marks;
  if (!(progress.marks >= cost)) return { ok: false, why: `${cost} Pilgrim ${cost === 1 ? 'Mark' : 'Marks'}` };
  return { ok: true };
}

export function learnSpell(profile: Profile, hero: HeroId, spellId: string): boolean {
  if (!canLearnSpell(profile, hero, spellId).ok) return false;
  const spell = spellsById.get(spellId)!.mastery!, loadout = combatLoadoutFor(profile, hero);
  profile.heroes[hero].marks -= spell.marks;
  loadout.ownedSpells = [...(loadout.ownedSpells ?? []), spellId];
  profile.heroes[hero].combatLoadout = loadout;
  return true;
}
export function canBuyCombatMove(profile: Profile, hero: HeroId, moveId: string): LoadoutCheck {
  const progress = profile.heroes[hero], move = combatMoveCatalogFor(hero).find(m => m.id === moveId);
  if (!progress || !move) return { ok: false, why: 'Choose this character’s technique' };
  if (move.cost === 0 || combatLoadoutFor(profile, hero).ownedMoves.includes(moveId)) return { ok: false, why: 'Already owned' };
  if (!Number.isFinite(progress.level) || progress.level < move.level) return { ok: false, why: `Character Level ${move.level}` };
  if (!Number.isFinite(progress.marks) || progress.marks < move.cost) return { ok: false, why: `${move.cost} Marks` };
  return { ok: true };
}
export function buyCombatMove(profile: Profile, hero: HeroId, moveId: string): boolean {
  if (!canBuyCombatMove(profile, hero, moveId).ok) return false;
  const move = combatMoveCatalogFor(hero).find(m => m.id === moveId)!, loadout = combatLoadoutFor(profile, hero);
  profile.heroes[hero].marks -= move.cost; loadout.ownedMoves.push(moveId);
  profile.heroes[hero].combatLoadout = loadout; return true;
}
export function canEquipCombatMove(profile: Profile, hero: HeroId, moveId: string): LoadoutCheck {
  const progress = profile.heroes[hero], move = combatMoveCatalogFor(hero).find(m => m.id === moveId);
  if (!progress || !move) return { ok: false, why: 'Choose this character’s technique' };
  if (move.cost === 0) return { ok: true };
  if (!combatLoadoutFor(profile, hero).ownedMoves.includes(moveId)) return { ok: false, why: 'Purchase this technique first' };
  if (!Number.isFinite(progress.level) || progress.level < move.level) return { ok: false, why: `Character Level ${move.level}` };
  return { ok: true };
}
export function equipCombatMove(profile: Profile, hero: HeroId, moveId: string): boolean {
  if (!canEquipCombatMove(profile, hero, moveId).ok) return false;
  const loadout = combatLoadoutFor(profile, hero); loadout.move = moveId;
  profile.heroes[hero].combatLoadout = loadout; return true;
}

/** Runtime defense: only a single, owned, level-eligible technique for this authored attack. */
export function combatMoveForAttack(loadout: HeroCombatLoadout, hero: HeroId, level: number, attack: string): CombatMoveDef | undefined {
  return COMBAT_MOVE_CATALOG.find(m => m.hero === hero && m.id === loadout.move && m.cost > 0
    && loadout.ownedMoves.includes(m.id) && Number.isFinite(level) && level >= m.level && m.attack === attack);
}
