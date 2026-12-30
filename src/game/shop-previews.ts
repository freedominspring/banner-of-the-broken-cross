import { ENEMIES } from './data/enemies';
import { HEROES, type HeroId } from './data/heroes';
import { hpMult } from './data/rounds';
import { tierMul, WEAPONS, type WeaponDef } from './data/weapons';
import { combatDamageMultiplier, combatMaxHp, staminaRecoveryRate } from './combat-stats';
import { emptyChamberSeconds, gunBaseDamage, gunFalloff, manualVentSeconds, reloadStartSeconds, shellInsertSeconds, weaponHandling } from './gun-tuning';
import { restoreWeaponItem } from './meta/carried-weapons';
import { runMods } from './meta/loadout';
import { upgradeMul, type Affix, type Item, type Slot } from './meta/loot';
import { equipmentFor, inventoryItems, type InventoryContext } from './meta/mode-inventory';
import type { HeroAttributes, Profile } from './meta/save';
import type { ArtNode } from './meta/skills';
import type { Mods } from './meta/mods';
import type { Sim } from './sim';
import type { Player, Spoil } from './types';

// Round 12 uses normal body damage and has enough HP to distinguish starter weapons.
const TARGET_ROUND = 12;
const TARGET_DISTANCE = 5;
const TARGET = ENEMIES.orc_grunt;
const TARGET_HP = Math.round(TARGET.hp * hpMult(TARGET_ROUND));
const TARGET_TEXT = `Round ${TARGET_ROUND} Warden ${TARGET.name} (${TARGET_DISTANCE} m, body)`;
type Gun = Pick<Spoil, 'def' | 'tier'>;
type Gear = { slot: Slot; affixes: readonly Affix[]; level?: number };
export type ShopPreviewContext = {
  hero: HeroId;
  rank: number;
  heroAttributes: HeroAttributes;
  persistentBonus: Mods;
  gun?: Gun;
  hasteReload?: boolean;
};

export function selectedShopGun(player: Player): Spoil | undefined {
  const spoil = player.spoils[player.gunSlot];
  return spoil?.gun ? spoil : undefined;
}

export function heldShopGun(player: Player): Spoil | undefined {
  return player.mode === 'gun' || player.lastRanged === 'gun' && player.aiming ? selectedShopGun(player) : undefined;
}

export function liveShopContext(sim: Pick<Sim, 'opts' | 'player'>): ShopPreviewContext {
  return {
    hero: sim.player.hero, rank: sim.opts.rank, heroAttributes: sim.opts.heroAttributes,
    persistentBonus: sim.opts.persistentBonus, gun: selectedShopGun(sim.player), hasteReload: sim.player.lamps.includes('haste'),
  };
}

export function profileShopContext(profile: Profile, hero: HeroId, context: InventoryContext = { mode: 'archive' }, activePlayer?: Player): ShopPreviewContext {
  let gun = activePlayer ? selectedShopGun(activePlayer) : undefined;
  if (!activePlayer) {
    let highestSlot = -1;
    for (const item of inventoryItems(profile, hero, context)) {
      const slot = item.weapon?.heldSlot;
      if (slot === undefined || slot <= highestSlot || item.hero && item.hero !== hero) continue;
      const restored = restoreWeaponItem(item, hero, 0, context.mode === 'campaign' ? 'campaign' : 'horde');
      if (restored?.gun) { highestSlot = slot; gun = restored; }
    }
  }
  return {
    hero, rank: profile.rank, heroAttributes: profile.heroes[hero].attributes, persistentBonus: runMods(profile, hero, context).mods,
    gun, hasteReload: activePlayer?.lamps.includes('haste'),
  };
}

const time = (seconds: number) => seconds.toFixed(2) + 's';
const change = (before: string | undefined, after: string) => before === undefined ? after : before + ' → ' + after;

function gunStats(context: ShopPreviewContext, weapon: Gun | undefined) {
  const def = weapon?.def, gun = def?.gun;
  if (!gun || !weapon) return;
  const handling = weaponHandling(def, context.hero, context.rank, context.persistentBonus.gunnery);
  const reloadSeconds = gun.heat ? manualVentSeconds(handling.reloadMul)
    : reloadStartSeconds(gun, handling.reloadMul, true, !!context.hasteReload)
      + (gun.perShell ? (gun.mag - 1) * shellInsertSeconds(handling.reloadMul, false) + emptyChamberSeconds(handling.reloadMul) : 0);
  // Oil damage depends on time spent inside its area hazard.
  if (gun.projectile === 'oil' || !gun.projectile && TARGET_DISTANCE > gun.range * 1.6) return { reloadSeconds, vent: !!gun.heat, pellets: gun.pellets };
  const falloff = gun.projectile ? 1 : gunFalloff(gun.range, TARGET_DISTANCE);
  const perPellet = Math.max(1, gunBaseDamage(gun, weapon.tier, handling.damageMul) * falloff * combatDamageMultiplier(context, 'gun', TARGET.faction));
  const damage = perPellet * gun.pellets;
  return { reloadSeconds, vent: !!gun.heat, pellets: gun.pellets, damage, shots: Math.ceil(TARGET_HP / damage) };
}

function gunComparison(context: ShopPreviewContext, before: Gun | undefined, after: Gun, next = context, showReload = true) {
  const from = gunStats(context, before), to = gunStats(next, after);
  if (!to) return '';
  const metrics: string[] = [];
  if (showReload) {
    const reloadLabel = to.vent ? 'Manual vent' : 'Empty reload';
    const beforeLabel = from?.vent ? 'Manual vent' : 'Empty reload';
    const beforeTime = from && time(from.reloadSeconds);
    metrics.push(from && from.vent !== to.vent
      ? beforeLabel + ' ' + beforeTime + ' → ' + reloadLabel + ' ' + time(to.reloadSeconds)
      : reloadLabel + ' ' + change(beforeTime, time(to.reloadSeconds)));
  }
  if (to.shots !== undefined) {
    const assumePellets = to.pellets > 1 || from?.shots !== undefined && from.pellets > 1;
    const target = assumePellets ? TARGET_TEXT.replace('body)', 'body, all pellets)') : TARGET_TEXT;
    const shots = change(from?.shots?.toString(), to.shots.toString());
    metrics.push(shots + (shots === '1' ? ' shot' : ' shots') + ' vs ' + target);
    if (from?.shots === to.shots && from.damage !== undefined && to.damage !== undefined && from.damage.toFixed(1) !== to.damage.toFixed(1)) {
      metrics.push('Damage per shot ' + change(from.damage.toFixed(1), to.damage.toFixed(1)));
    }
  }
  return metrics.join(' · ');
}

export function rackPreview(context: ShopPreviewContext, def: WeaponDef) {
  const preview = gunComparison(context, context.gun, { def, tier: 0 });
  return context.gun && preview ? 'Compared with ' + context.gun.def.name + ' · ' + preview : preview;
}

export function temperPreview(context: ShopPreviewContext, held: Gun | undefined, melee?: { dmg: number; tier: number }) {
  if (held) return held.tier < 3 ? gunComparison(context, held, { ...held, tier: held.tier + 1 }, context, false) : '';
  if (!melee || melee.tier >= 3) return '';
  const light = HEROES[context.hero].lights[0];
  const damage = melee.dmg * light.dmg * combatDamageMultiplier(context, 'melee', TARGET.faction);
  const next = damage / tierMul(melee.tier) * tierMul(melee.tier + 1);
  return 'First light hit vs Orc Grunt ' + change(Math.max(1, damage).toFixed(1), Math.max(1, next).toFixed(1)) + ' damage';
}

export function archiveWeaponTemperPreview(profile: Profile, hero: HeroId, item: Item) {
  const weapon = item.weapon, def = weapon && WEAPONS[weapon.id];
  if (!weapon || !def || weapon.tier >= 3) return '';
  const context = profileShopContext(profile, hero);
  const preview = def.gun ? temperPreview(context, { def, tier: weapon.tier })
    : temperPreview(context, undefined, { dmg: def.dmg * tierMul(weapon.tier) * (def.affinity?.includes(hero) ? 1.15 : 1), tier: weapon.tier });
  return [`Weapon damage ×${tierMul(weapon.tier)} → ×${tierMul(weapon.tier + 1)}`, preview].filter(Boolean).join(' · ');
}

export function hasteReloadPreview(context: ShopPreviewContext) {
  const from = gunStats(context, context.gun);
  const to = gunStats({ ...context, hasteReload: true }, context.gun);
  if (!from || !to || from.reloadSeconds === to.reloadSeconds) return '';
  return 'Empty reload ' + change(time(from.reloadSeconds), time(to.reloadSeconds));
}

function staminaPreview(before: Mods, after: Mods) {
  if (Math.abs(before.staminaMul - after.staminaMul) < 1e-9) return '';
  return 'Recover 50 stamina at rest ' + change(time(50 / staminaRecoveryRate(before, true)), time(50 / staminaRecoveryRate(after, true)));
}

export function gearReplacementPreview(context: ShopPreviewContext, worn: Item | undefined, offer: Gear) {
  const before = context.persistentBonus, after = { ...before };
  for (const affix of worn?.affixes ?? []) after[affix.id] -= affix.v * upgradeMul(worn!.level);
  for (const affix of offer.affixes) after[affix.id] += affix.v * upgradeMul(offer.level ?? 0);
  const gunDamageChanged = Math.abs(after.gunDmg - before.gunDmg) > 1e-9
    || Math.abs(after.orcDmg - before.orcDmg) > 1e-9
    || Math.abs(after.dmgMul - before.dmgMul) > 1e-9;
  const gun = context.gun;
  const fromHealth = combatMaxHp(context.hero, context), toHealth = combatMaxHp(context.hero, { ...context, persistentBonus: after });
  return [
    fromHealth !== toHealth ? `Loadout max health ${fromHealth} → ${toHealth}` : '',
    staminaPreview(before, after),
    gun && (gunDamageChanged || after.gunnery !== before.gunnery) ? gunComparison(context, gun, gun, { ...context, persistentBonus: after }, after.gunnery !== before.gunnery) : '',
  ].filter(Boolean).join(' · ');
}

export function gearShopPreview(profile: Profile, hero: HeroId, item: Gear, context: InventoryContext = { mode: 'archive' }) {
  const equipped = equipmentFor(profile, hero, context.mode), items = inventoryItems(profile, hero, context);
  const preview = profileShopContext(profile, hero, context);
  const slots = item.slot === 'relic' ? ['relic1', 'relic2'] as const : [item.slot];
  return slots.map((slot, index) => {
    const worn = items.find(candidate => candidate.uid === equipped[slot] && (!candidate.owner || candidate.owner === hero) && (!candidate.hero || candidate.hero === hero));
    const impact = gearReplacementPreview(preview, worn, item);
    return impact && item.slot === 'relic' ? 'Relic ' + (index + 1) + ' · ' + impact : impact;
  }).filter(Boolean).join(' · ');
}

export function gearUpgradePreview(profile: Profile, hero: HeroId, item: Item, level = item.level + 1) {
  const preview = gearReplacementPreview(profileShopContext(profile, hero), item, { ...item, level });
  return preview ? HEROES[hero].name + ' · ' + preview : '';
}

export function artShopPreview(profile: Profile, hero: HeroId, art: ArtNode, context?: ShopPreviewContext) {
  if (profile.arts.includes(art.id) || !art.mods.gunnery && !art.mods.staminaMul) return '';
  const current = context ?? profileShopContext(profile, hero);
  const before = current.persistentBonus;
  const after = { ...before, gunnery: before.gunnery + (art.mods.gunnery ?? 0), staminaMul: before.staminaMul + (art.mods.staminaMul ?? 0) };
  const weapon = current.gun ?? { def: WEAPONS.service_pistol, tier: 0 };
  const gun = art.mods.gunnery ? (current.gun ? '' : 'Reference ') + weapon.def.name + ' · '
    + gunComparison(current, weapon, weapon, { ...current, persistentBonus: after }) : '';
  const preview = [gun, staminaPreview(before, after)].filter(Boolean).join(' · ');
  return preview ? HEROES[hero].name + ' · ' + preview : '';
}
