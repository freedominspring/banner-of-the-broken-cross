import { HEROES, type HeroId } from './data/heroes';
import type { EnemyFaction } from './data/enemies';
import type { Mods } from './meta/mods';
import type { HeroAttributes } from './meta/save';

type CombatProfile = { heroAttributes: HeroAttributes; persistentBonus: Mods };
type DamageSource = 'melee' | 'gun' | 'magic' | 'other';
type DamageMods = Pick<Mods, 'meleeDmg' | 'gunDmg' | 'magicDmg' | 'orcDmg' | 'servantDmg'>;
export type CombatDamageSnapshot = DamageMods & { heroLevel: number; damageMul: number };

export function combatMaxHp(hero: HeroId, { heroAttributes, persistentBonus }: CombatProfile, openingHpMul = 1, healthMul = 1) {
  return Math.round(HEROES[hero].hp * persistentBonus.hpMul * openingHpMul * (1 + 0.08 * heroAttributes.hp) * healthMul);
}

export function resolveCombatStats(hero: HeroId, options: CombatProfile, openingHpMul = 1, healthMul = 1) {
  const { heroAttributes: attrs, persistentBonus } = options;
  const h = HEROES[hero];
  const focusMax = (h.resource === 'focus' ? h.resourceMax : 100) + 10 * attrs.magic;
  const radianceMax = (h.resource === 'radiance' ? h.resourceMax : 150) + 15 * attrs.magic;
  return {
    maxHp: combatMaxHp(hero, options, openingHpMul, healthMul),
    damageMul: baseDamageMultiplier(attrs, persistentBonus),
    focusMax,
    radianceMax,
    startingFocus: Math.min(focusMax, 50 + 10 * attrs.magic),
    startingRadiance: h.resource === 'radiance' ? Math.min(radianceMax, 80 + 15 * attrs.magic) : 0,
    moveSpeedMul: 1 + 0.04 * attrs.speed,
    persistentBonus,
  };
}

function baseDamageMultiplier(attrs: HeroAttributes, mods: Mods) {
  return (1 + 0.05 * attrs.damage) * mods.dmgMul;
}

export function combatDamageMultiplier({ heroAttributes, persistentBonus: mods }: CombatProfile, source: DamageSource, faction?: EnemyFaction) {
  return baseDamageMultiplier(heroAttributes, mods) * specializedDamageMultiplier(mods, source, faction);
}

/** A delayed hit keeps its launcher's paid power and Mastery if the slot or gear changes. */
export function snapshotCombatDamage({ heroAttributes, persistentBonus: mods, heroLevel }: CombatProfile & { heroLevel: number }): CombatDamageSnapshot {
  return { heroLevel, damageMul: baseDamageMultiplier(heroAttributes, mods), meleeDmg: mods.meleeDmg, gunDmg: mods.gunDmg, magicDmg: mods.magicDmg, orcDmg: mods.orcDmg, servantDmg: mods.servantDmg };
}

export function snapshotDamageMultiplier(snapshot: CombatDamageSnapshot, source: DamageSource, faction?: EnemyFaction) {
  return snapshot.damageMul * specializedDamageMultiplier(snapshot, source, faction);
}

function specializedDamageMultiplier(mods: DamageMods, source: DamageSource, faction?: EnemyFaction) {
  const style = source === 'melee' ? mods.meleeDmg : source === 'gun' ? mods.gunDmg : source === 'magic' ? mods.magicDmg : 0;
  const target = faction === 'orc' ? mods.orcDmg : faction === 'servant' ? mods.servantDmg : 0;
  return 1 + style + target;
}

export function staminaRecoveryRate(mods: Pick<Mods, 'staminaMul'> | undefined, fast = true) {
  return (fast ? 30 : 10) * (mods?.staminaMul ?? 1);
}

export function parryWindowSeconds(mods: Pick<Mods, 'parryMs'> | undefined, perfect: boolean, equipmentBonus = 0) {
  return (perfect ? 0.15 : 0.3) + (equipmentBonus + (mods?.parryMs ?? 0) / 1000);
}
