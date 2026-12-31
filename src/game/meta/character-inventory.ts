import type { HeroId } from '../data/heroes';
import { isFirearm, WEAPONS } from '../data/weapons';
import { hordeFirearmRule } from './horde-firearms';
import type { Profile } from './save';
import type { Item, EquipSlot } from './loot';
import { baseValue, slotOf, type Affix, type Slot } from './loot';
import type { Rng } from '../../engine/math';
import { inventoryItems, equipmentFor, campaignInventory, campaignCarryFull, campaignWalletAttempt, characterSilver, itemValidAtStoryPoint, grantCampaignItem, checkpointCampaignInventory, modeInventories, allOwnedItems, pickupGuard, acceptHordePickup, type InventoryContext, type InventoryMode, type StoryPoint } from './mode-inventory';
export * from './mode-inventory';

export const SILVER_PER_GOLD = 1;
export const HORDE_SILVER_RESERVE = 75;
export const surplusHordeSilver = (p: Profile, hero: HeroId) => Math.max(0, p.heroes[hero].silver - HORDE_SILVER_RESERVE);
/** A low-heavy distribution, rolled independently of combat and loot RNG.
 * Every enemy pays at least one coin; bosses/elite drops remain bounded. */
export function enemySilver(rng: Rng, round: number, elite: boolean) {
  const roll = rng.next(), base = roll < 0.55 ? 1 : roll < 0.85 ? 2 : roll < 0.97 ? 3 : 5;
  return Math.max(1, Math.floor(base * (1 + Math.min(30, Math.max(0, round - 1)) * 0.04) * (elite ? 3 : 1)));
}
export function exchangeSilver(p: Profile, hero: HeroId, amount: number, mode: InventoryMode = 'archive') {
  if (mode === 'campaign') return false;
  if (!Number.isSafeInteger(amount) || amount <= 0 || !Number.isSafeInteger(p.heroes[hero].silver) || p.heroes[hero].silver < amount) return false;
  const gold = Math.floor(amount / SILVER_PER_GOLD);
  if (!gold || !Number.isSafeInteger(p.silver + gold)) return false;
  p.heroes[hero].silver -= gold * SILVER_PER_GOLD; p.silver += gold; return true;
}
export function characterItems(p: Profile, hero: HeroId, pack: Item[] = [], context: InventoryContext = { mode: 'archive' }) {
  return inventoryItems(p, hero, context, pack);
}
export function equipCharacterItem(p: Profile, hero: HeroId, item: Item, slot?: EquipSlot, context: InventoryContext = { mode: 'archive' }, pack: Item[] = []) {
  const actual = characterItems(p, hero, pack, context).find(it => it.uid === item.uid);
  if (!actual || actual.weapon || actual.owner && actual.owner !== hero || actual.hero && actual.hero !== hero || context.training) return false;
  if (context.mode === 'campaign' && !itemValidAtStoryPoint(p, hero, actual, context.point)) return false;
  const dest = slot ?? (item.slot === 'relic' ? 'relic1' : item.slot);
  if (slotOf(dest) !== actual.slot) return false;
  if (context.mode === 'campaign' && modeInventories(p).campaignLegacy.includes(actual)) {
    const origin = { mission: actual.campaign!.mission, scene: 0, beat: 0 };
    if (!grantCampaignItem(p, hero, actual, context.point ?? origin)) return false;
  }
  actual.owner = hero;
  const eq = equipmentFor(p, hero, context.mode);
  if (context.mode !== 'campaign') for (const [other, loadout] of Object.entries(p.equipped)) if (other !== hero) for (const key of Object.keys(loadout) as EquipSlot[]) if (loadout[key] === actual.uid) delete loadout[key];
  for (const key of Object.keys(eq) as EquipSlot[]) if (eq[key] === actual.uid) delete eq[key];
  eq[dest] = actual.uid;
  if (context.mode === 'campaign' && (context.point ?? campaignInventory(p, hero).point)) checkpointCampaignInventory(p, hero, (context.point ?? campaignInventory(p, hero).point)!);
  return true;
}
/** Select only an already-owned physical weapon. Two held slots are part of
 * counted carry; selecting a slot never creates an item or refills ammunition. */
export function equipCharacterWeapon(p: Profile, hero: HeroId, uid: string, heldSlot: 0 | 1, context: InventoryContext = { mode: 'archive' }) {
  const item = characterItems(p, hero, [], context).find(it => it.uid === uid);
  if (!item?.weapon || item.weapon.durability <= 0 || context.training || context.mode === 'campaign') return false;
  if (isFirearm(item.weapon.id) && (context.noHordeFirearms || hordeFirearmRule(p) === 'disabled')) return false;
  if (item.owner && item.owner !== hero || item.hero && item.hero !== hero) return false;
  item.owner = hero;
  if (p.equipped[hero].attunement === uid) delete p.equipped[hero].attunement;
  for (const other of allOwnedItems(p)) if (other.owner === hero && other.weapon?.heldSlot === heldSlot) delete other.weapon.heldSlot;
  item.weapon.heldSlot = heldSlot; return true;
}
export function authoredSaleKey(item: Item) { return item.campaign && (item.campaign.essential || !/^(shop:|drop:|weapon:)/.test(item.campaign.reward)) ? `${item.campaign.mission}:${item.campaign.reward}` : undefined; }
export function characterSaleValue(p: Profile, hero: HeroId, item: Item, context: InventoryContext = { mode: 'archive' }) {
  if (item.rarity === 'mythic') return 0;
  const key = authoredSaleKey(item);
  const story = campaignInventory(p, hero);
  return context.mode === 'campaign' && !campaignWalletAttempt(p, hero)?.replay && key && (story.saleCredits[key] || story.recoveryOnly[key])
    ? 0 : Math.max(1, Math.round(baseValue(item) * .25));
}
export function campaignSaleWarning(item: Item) {
  return item.campaign?.essential ? `${item.name} is a campaign story item. After selling it, you can only obtain it again by replaying Mission ${String(item.campaign.mission).padStart(2, '0')} and choosing its reward route. Each authored reward pays canonical Silver once per character; replay recovery creates no new sale credit. Resale pays 0 Silver when that credit is unavailable. Sell anyway?` : null;
}
export function sellCharacterItem(p: Profile, hero: HeroId, uid: string, acknowledged = false, pack: Item[] = [], context: InventoryContext = { mode: 'archive' }) {
  const item = characterItems(p, hero, pack, context).find(it => it.uid === uid);
  if (!item || item.rarity === 'mythic' || context.training || campaignSaleWarning(item) && !acknowledged) return false;
  const story = campaignInventory(p, hero), carry = modeInventories(p).horde[hero]?.items ?? [];
  const list = context.mode === 'campaign' ? (story.items.includes(item) ? story.items : modeInventories(p).campaignLegacy.includes(item) ? modeInventories(p).campaignLegacy : pack) : p.stash.includes(item) ? p.stash : carry.includes(item) ? carry : pack;
  const index = list.indexOf(item);
  if (index < 0) return false;
  const value = characterSaleValue(p, hero, item, context);
  if (!Number.isSafeInteger(characterSilver(p, hero, context.mode) + value)) return false;
  const replay = context.mode === 'campaign' ? campaignWalletAttempt(p, hero) : undefined;
  if (replay?.replay) replay.sold.push(uid);
  else list.splice(index, 1);
  const loadouts = context.mode === 'campaign' ? [story.equipped] : Object.values(p.equipped);
  for (const eq of loadouts) for (const slot of Object.keys(eq) as EquipSlot[]) if (eq[slot] === uid) delete eq[slot];
  // A pack may mirror persisted carry. Remove that reference too, never credit twice.
  if (pack !== list) { const i = pack.findIndex(it => it.uid === uid); if (i >= 0) pack.splice(i, 1); }
  if (item.weapon) delete item.weapon.heldSlot;
  const credit = authoredSaleKey(item);
  if (context.mode === 'campaign' && !replay?.replay && credit) story.saleCredits[credit] = true;
  if (context.mode === 'campaign') { story.silver += value; checkpointCampaignInventory(p, hero, context.point ?? story.point ?? { mission: item.campaign?.mission ?? 1, scene: 0, beat: 0 }); }
  else p.heroes[hero].silver += value;
  return true;
}

export const CAMPAIGN_GOODS = [
  { id: 'work-wrap', name: 'Reinforced Work Wraps', slot: 'hands' as const, price: 20, affixes: [{ id: 'meleeDmg' as const, v: 0.035 }] },
  { id: 'travel-boots', name: 'Quiet Road Boots', slot: 'feet' as const, price: 28, affixes: [{ id: 'hpMul' as const, v: 0.04 }] },
];
const MARCH_GOODS = [
  { id: 'watch-wraps', name: 'March Watch Wraps', slot: 'hands' as const, price: 55, affixes: [{ id: 'meleeDmg' as const, v: .08 }, { id: 'parryMs' as const, v: 12 }] },
  { id: 'ward-lantern', name: 'Trader’s Ward Lantern', slot: 'relic' as const, price: 55, affixes: [{ id: 'resGain' as const, v: .14 }] },
];
const STORM_GOODS = [
  { id: 'ship-grips', name: 'Stormship Grip Wraps', slot: 'hands' as const, price: 65, affixes: [{ id: 'staminaMul' as const, v: .14 }, { id: 'meleeDmg' as const, v: .05 }] },
  { id: 'crosswind-boots', name: 'Crosswind Boots', slot: 'feet' as const, price: 65, affixes: [{ id: 'hpMul' as const, v: .08 }, { id: 'staminaMul' as const, v: .08 }] },
];
export function campaignGoods(mission: number) {
  return [...CAMPAIGN_GOODS, ...(mission === 2 ? MARCH_GOODS : mission === 3 ? STORM_GOODS : [])];
}
export function buyCampaignItem(p: Profile, hero: HeroId, id: string, point?: StoryPoint) {
  const story = campaignInventory(p, hero), at = point ?? story.point ?? { mission: 1, scene: 0, beat: 0 };
  const good = campaignGoods(at.mission).find(g => g.id === id);
  if (!good || characterSilver(p, hero, 'campaign') < good.price || campaignCarryFull(p, hero)) return false;
  const it: Item = { uid: `shop-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`, owner: hero, name: good.name, slot: good.slot, affixes: good.affixes.map(a => ({ ...a })), rarity: 'common', ilvl: 5, level: 0, rerolls: 0, campaign: { mission: at.mission, reward: `shop:${good.id}`, essential: false } };
  if (!grantCampaignItem(p, hero, it, at)) return false;
  story.silver -= good.price; checkpointCampaignInventory(p, hero, at); return true;
}
interface HordeGood { id: string; name: string; slot: Slot; price: number; affixes: readonly Affix[] }
const HORDE_SIDEGRADES: readonly HordeGood[] = [
  { id: 'warden-vest', name: 'Mended Watch Vest', slot: 'body', price: 55, affixes: [{ id: 'hpMul', v: .09 }] },
  { id: 'running-boots', name: 'Stairrunner Soles', slot: 'feet', price: 50, affixes: [{ id: 'staminaMul', v: .12 }] },
  { id: 'readers-token', name: 'Quiet Focus Token', slot: 'relic', price: 65, affixes: [{ id: 'resGain', v: .12 }] },
];
const HERO_FORMS: Record<HeroId, { name: string; affixes: readonly Affix[] }> = {
  christian: { name: 'Witness’s Grip', affixes: [{ id: 'meleeDmg', v: .085 }, { id: 'valorFinisher', v: 17 }] },
  wayward: { name: 'Prince’s Guard Ring', affixes: [{ id: 'parryMs', v: 18 }, { id: 'meleeDmg', v: .055 }] },
  natalie: { name: 'Reader’s Blue Crystal', affixes: [{ id: 'magicDmg', v: .08 }, { id: 'resGain', v: .07 }] },
  edmund: { name: 'Grease-Stained Grip', affixes: [{ id: 'meleeDmg', v: .095 }, { id: 'orcDmg', v: .055 }] },
  bard: { name: 'Prophet’s Pommel', affixes: [{ id: 'magicDmg', v: .075 }, { id: 'servantDmg', v: .07 }] },
  aseel: { name: 'Steward’s Ring', affixes: [{ id: 'parryMs', v: 15 }, { id: 'resGain', v: .095 }] },
  kayfa: { name: 'Lothen Wick Crystal', affixes: [{ id: 'magicDmg', v: .07 }, { id: 'resGain', v: .09 }] },
  stone: { name: 'Blue Lamp Fitting', affixes: [{ id: 'magicDmg', v: .085 }, { id: 'servantDmg', v: .055 }] },
  amara: { name: 'Exit-Counter’s Shard', affixes: [{ id: 'dmgMul', v: .055 }, { id: 'valorFinisher', v: 20 }] },
  walter: { name: 'World-Bender’s Wrap', affixes: [{ id: 'meleeDmg', v: .07 }, { id: 'magicDmg', v: .075 }] },
};
export function hordeGoods(hero: HeroId): HordeGood[] {
  return [...CAMPAIGN_GOODS, ...HORDE_SIDEGRADES, { id: `form-${hero}`, slot: 'attunement', price: 90, ...HERO_FORMS[hero] }];
}

/** Personal equipment costs Horde Silver whether bought at camp or carried straight into the current run. */
export function buyHordeItem(p: Profile, hero: HeroId, id: string, context: InventoryContext = { mode: 'horde' }) {
  const good = hordeGoods(hero).find(g => g.id === id);
  if (!good || context.mode === 'campaign' || context.training || p.heroes[hero].silver < good.price) return false;
  if (context.mode === 'horde' && !pickupGuard(p, hero, undefined, context)) return false;
  const item: Item = { uid: `quartermaster-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`, owner: hero, name: good.name, slot: good.slot, affixes: good.affixes.map(a => ({ ...a })), rarity: id.startsWith('form-') ? 'uncommon' : 'common', ilvl: 5, level: 0, rerolls: 0 };
  if (context.mode === 'horde') {
    if (!acceptHordePickup(p, hero, item, context)) return false;
  } else p.stash.push(item);
  p.heroes[hero].silver -= good.price;
  return true;
}

const ARCHIVE_TEMPER = [
  { rank: 8, gold: 600, dust: 12 }, { rank: 15, gold: 1400, dust: 24 }, { rank: 25, gold: 2600, dust: 36 },
] as const;
function archivedWeapon(p: Profile, hero: HeroId, uid: string) {
  const item = p.stash.find(item => item.uid === uid && item.owner === hero && !item.campaign);
  if (!item?.weapon || !Object.hasOwn(WEAPONS, item.weapon.id)) return;
  return item.weapon;
}
export function archiveWeaponServices(p: Profile, hero: HeroId, uid: string) {
  const weapon = archivedWeapon(p, hero, uid);
  if (!weapon) return;
  const gun = WEAPONS[weapon.id].gun;
  const repair = weapon.durability < 100 ? Math.max(1, Math.ceil((100 - weapon.durability) * .45)) : 0;
  const reserve = gun && !gun.heat ? gun.reserve : 0;
  const resupply = weapon.gun && reserve > weapon.gun.reserve ? Math.max(1, Math.ceil(32 * (reserve - weapon.gun.reserve) / reserve)) : 0;
  return { temper: ARCHIVE_TEMPER[weapon.tier], repair, resupply, reserve };
}
export function serviceArchiveWeapon(p: Profile, hero: HeroId, uid: string, service: 'temper' | 'repair' | 'resupply') {
  const weapon = archivedWeapon(p, hero, uid);
  const quote = archiveWeaponServices(p, hero, uid);
  if (!weapon || !quote) return false;
  if (service === 'temper') {
    const cost = quote.temper;
    if (!cost || weapon.durability <= 0 || p.rank < cost.rank || p.silver < cost.gold || p.dust < cost.dust) return false;
    p.silver -= cost.gold; p.dust -= cost.dust; weapon.tier++;
    return true;
  }
  const price = quote[service];
  if (!price || p.heroes[hero].silver < price) return false;
  if (service === 'repair') weapon.durability = 100;
  else if (weapon.gun) weapon.gun.reserve = quote.reserve;
  else return false;
  p.heroes[hero].silver -= price;
  return true;
}
