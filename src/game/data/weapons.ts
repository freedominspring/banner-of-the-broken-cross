// §10.2–10.4 Spoil weapons, guns (v0.4 addendum: deep-map wall-buy arsenals) and Wonders.
export type WeaponClass = 'signature' | 'blunt' | 'heavyBlunt' | 'heavySlash' | 'staff' | 'lightBlade' | 'polearm' | 'bow' | 'thrown' | 'gun';
export interface GunStats {
  dmg: number; rpm: number; mag: number; reserve: number; reload: number; auto: boolean; pellets: number;
  hipSpread: number; adsSpread: number; recoil: number; range: number; headMult: number; pierce?: number;
  sound: 'pistol' | 'rifle' | 'shotgun' | 'smg' | 'lmg' | 'bow' | 'magic'; tracer: [number, number, number];
  cls?: 'pistol' | 'smg' | 'shotgun' | 'rifle' | 'energy' | 'thrown'; heat?: boolean; shock?: boolean; burst?: number; perShell?: boolean; trauma?: number; swap?: number; impact?: number;
  projectile?: 'arrow' | 'oil' | 'knife';
}
export interface WeaponDef {
  id: string; name: string; cls: WeaponClass; cost: number; refill?: number; origin: string;
  dmg: number; speed: number; reach: number; notes: string;
  bleed?: boolean; guardBreak?: boolean; knockdown?: boolean; sweep?: boolean; bindingBonus?: boolean;
  gun?: GunStats; wonder?: boolean; rarity: 'common' | 'rare' | 'wonder';
  affinity?: import('./heroes').HeroId[];
}
export const SIGNATURE_DMG: Record<string, number> = { christian: 16, wayward: 14, natalie: 11, edmund: 17, bard: 14, aseel: 14, kayfa: 11, stone: 15, amara: 12, walter: 11 };
export const WEAPONS: Record<string, WeaponDef> = {
  axe_haft: { id: 'axe_haft', name: 'Broken Axe Haft', cls: 'blunt', cost: 250, origin: "Christian's improvised staff", dmg: 11, speed: 1.15, reach: 1.0, notes: 'Fast, weak', rarity: 'common', affinity: ['christian'] },
  pilgrim_staff: { id: 'pilgrim_staff', name: "Pilgrim's Staff", cls: 'staff', cost: 500, origin: 'The pilgrim road', dmg: 13, speed: 1.0, reach: 1.35, sweep: true, notes: 'Long reach, sweeps', rarity: 'common', affinity: ['natalie'] },
  monument_sledge: { id: 'monument_sledge', name: 'Monument Sledge', cls: 'heavyBlunt', cost: 600, origin: 'Dominion monument works', dmg: 24, speed: 0.75, reach: 1.1, guardBreak: true, notes: 'Guard-breaker', rarity: 'common', affinity: ['christian', 'edmund'] },
  orc_cleaver: { id: 'orc_cleaver', name: 'Orc Cleaver', cls: 'heavySlash', cost: 750, origin: 'Orc brethren', dmg: 22, speed: 0.85, reach: 1.0, bleed: true, notes: 'Bleed', rarity: 'common' },
  warden_sword: { id: 'warden_sword', name: "Warden's Short Sword", cls: 'lightBlade', cost: 1000, origin: 'Eternal City wardens', dmg: 17, speed: 1.25, reach: 0.95, notes: 'Fast, wider parry window', rarity: 'rare', affinity: ['wayward'] },
  bell_lance: { id: 'bell_lance', name: 'Hooked Bell-Lance', cls: 'polearm', cost: 1200, origin: 'Winged servants', dmg: 20, speed: 0.9, reach: 1.5, guardBreak: true, notes: 'Hook disarms shields, bell stuns', rarity: 'rare', affinity: ['wayward'] },
  iron_maul: { id: 'iron_maul', name: 'Iron-Mask Maul', cls: 'heavyBlunt', cost: 1500, origin: 'Iron-masked servants', dmg: 34, speed: 0.68, reach: 1.15, knockdown: true, guardBreak: true, notes: 'Knockdowns', rarity: 'rare', affinity: ['christian', 'edmund'] },
  silver_blade: { id: 'silver_blade', name: "Kayfa's Silver Blade", cls: 'lightBlade', cost: 1750, origin: "Cut the servant-shadow's thread", dmg: 24, speed: 1.2, reach: 1.0, bindingBonus: true, notes: '+50% vs servants', rarity: 'rare', affinity: ['wayward'] },
  great_bow: { id: 'great_bow', name: 'Orc Great-Bow', cls: 'bow', cost: 1250, refill: 400, origin: 'An Orc bow too large for a man', dmg: 0, speed: 1, reach: 1, notes: 'Pierces', rarity: 'rare',
    gun: { dmg: 70, rpm: 70, mag: 1, reserve: 24, reload: 0.55, auto: false, pellets: 1, hipSpread: 3, adsSpread: 0.6, recoil: 2, range: 60, headMult: 2.5, pierce: 3, sound: 'bow', tracer: [0.6, 0.5, 0.3], projectile: 'arrow' } },
  throwing_knives: { id: 'throwing_knives', name: "Courier's Throwing Knives", cls: 'thrown', cost: 750, refill: 250, origin: "Courier's satchel", dmg: 0, speed: 1, reach: 1, notes: 'Fast, low damage', rarity: 'common',
    gun: { dmg: 22, rpm: 200, mag: 10, reserve: 20, reload: 1.0, auto: false, pellets: 1, hipSpread: 2.5, adsSpread: 1.0, recoil: 0.8, range: 30, headMult: 2, sound: 'bow', tracer: [0.8, 0.8, 0.85], projectile: 'knife' } },
  oil_flasks: { id: 'oil_flasks', name: 'Black Oil Flasks', cls: 'thrown', cost: 900, refill: 300, origin: "Courier's flameless fire", dmg: 0, speed: 1, reach: 1, notes: 'Fire zone. Hurts you too', rarity: 'common',
    gun: { dmg: 40, rpm: 60, mag: 4, reserve: 4, reload: 1.2, auto: false, pellets: 1, hipSpread: 2, adsSpread: 1, recoil: 1, range: 20, headMult: 1, sound: 'bow', tracer: [0.1, 0.1, 0.1], projectile: 'oil' } },
  // ---- Firearms (§10.9): deep-map wall-buys only (doors >= 1,500). Never from the Catalogue or drops. ----
  arc_repeater: { id: 'arc_repeater', name: 'Arc Repeater', cls: 'gun', cost: 2000, refill: 800, origin: 'A turret torn from an older wreck, racked in the Open Stacks', dmg: 0, speed: 1, reach: 1, notes: 'Energy auto. Never reloads, only vents (heat). Shock chains', rarity: 'rare', affinity: ['natalie'],
    gun: { dmg: 26, rpm: 600, mag: 100, reserve: 0, reload: 1.2, auto: true, pellets: 1, hipSpread: 3.0, adsSpread: 0.8, recoil: 0.7, range: 40, headMult: 1.6, sound: 'smg', tracer: [0.5, 0.8, 1], heat: true, cls: 'energy', shock: true, trauma: 0.03, swap: 0.35 } },
  service_pistol: { id: 'service_pistol', name: 'Dominion Service Pistol', cls: 'gun', cost: 1250, refill: 600, origin: 'Dominion Armory (Confiscation Aisle)', dmg: 0, speed: 1, reach: 1, notes: 'Snappy, precise: the learn-to-aim gun', rarity: 'common', affinity: ['wayward'],
    gun: { dmg: 45, rpm: 400, mag: 12, reserve: 72, reload: 1.1, auto: false, pellets: 1, hipSpread: 2.4, adsSpread: 0.3, recoil: 1.8, range: 45, headMult: 2.0, sound: 'pistol', tracer: [1, 0.85, 0.5], cls: 'pistol', trauma: 0.05, swap: 0.25 } },
  ration_smg: { id: 'ration_smg', name: 'Ration-Guard SMG', cls: 'gun', cost: 2000, refill: 1000, origin: 'Dominion Armory (Confiscation Aisle)', dmg: 0, speed: 1, reach: 1, notes: 'Hose for hound packs. High bloom', rarity: 'common',
    gun: { dmg: 22, rpm: 750, mag: 30, reserve: 180, reload: 1.6, auto: true, pellets: 1, hipSpread: 3.6, adsSpread: 1.0, recoil: 1.0, range: 30, headMult: 1.6, sound: 'smg', tracer: [1, 0.8, 0.4], cls: 'smg', trauma: 0.03, swap: 0.3 } },
  checkpoint_shotgun: { id: 'checkpoint_shotgun', name: 'Checkpoint Shotgun', cls: 'gun', cost: 2250, refill: 1100, origin: 'Dominion Armory (Confiscation Aisle)', dmg: 0, speed: 1, reach: 1, notes: 'Pump. 8 pellets, big knockback, a chokepoint holder', rarity: 'common', affinity: ['christian', 'edmund'],
    gun: { dmg: 18, rpm: 75, mag: 6, reserve: 36, reload: 0.45, auto: false, pellets: 8, hipSpread: 5.5, adsSpread: 4.0, recoil: 5, range: 16, headMult: 1.5, sound: 'shotgun', tracer: [1, 0.7, 0.3], cls: 'shotgun', perShell: true, trauma: 0.18, swap: 0.35, impact: 1.5 } },
  magisterium_carbine: { id: 'magisterium_carbine', name: 'Magisterium Carbine', cls: 'gun', cost: 2500, refill: 1250, origin: 'Dominion Armory (the sigil filed off)', dmg: 0, speed: 1, reach: 1, notes: '3-round burst, learnable climb, pierces 1', rarity: 'rare',
    gun: { dmg: 70, rpm: 600, mag: 20, reserve: 120, reload: 1.9, auto: false, burst: 3, pellets: 1, hipSpread: 3.0, adsSpread: 0.25, recoil: 1.9, range: 60, headMult: 2.2, pierce: 1, sound: 'rifle', tracer: [1, 0.9, 0.6], cls: 'rifle', trauma: 0.08, swap: 0.35 } },
  // ---- Wonders (Catalogue only) ----
  // v0.6 §26.18: the Bard's Lute Wonder is replaced by The Word of Heat (the lute is now an emote)
  word_of_heat: { id: 'word_of_heat', name: 'The Word of Heat', cls: 'gun', cost: 0, origin: "The Bard-prophet's spoken Word", dmg: 0, speed: 1, reach: 1, notes: 'A spoken line of fire: pierces and sets everything it crosses alight', rarity: 'wonder', wonder: true,
    gun: { dmg: 40, rpm: 120, mag: 10, reserve: 30, reload: 1.5, auto: false, pellets: 1, pierce: 6, hipSpread: 1.5, adsSpread: 0.5, recoil: 1, range: 22, headMult: 1, sound: 'magic', tracer: [1.0, 0.55, 0.15] } },
  catalog_chains: { id: 'catalog_chains', name: 'Catalog Chains', cls: 'gun', cost: 0, origin: 'The Library itself', dmg: 0, speed: 1, reach: 1, notes: 'Binds enemies in place for 5s', rarity: 'wonder', wonder: true,
    gun: { dmg: 30, rpm: 90, mag: 6, reserve: 18, reload: 1.6, auto: false, pellets: 1, hipSpread: 2, adsSpread: 0.5, recoil: 1, range: 40, headMult: 1, pierce: 6, sound: 'magic', tracer: [0.75, 0.7, 0.55] } },
  stone_dagger: { id: 'stone_dagger', name: "Walter's Stone Dagger (echo)", cls: 'lightBlade', cost: 0, origin: 'Walter World-Bender', dmg: 30, speed: 1.3, reach: 1.0, notes: 'Cuts relations: hits teleport enemies 10m away (costs 2% HP)', rarity: 'wonder', wonder: true },
};
export const FIREARMS = ['arc_repeater', 'service_pistol', 'ration_smg', 'checkpoint_shotgun', 'magisterium_carbine'];
export const FIREARM_TEMPER_LIMIT = 4;
export const isFirearm = (id: string) => FIREARMS.includes(id);
export const weaponTemperLimit = (id: string) => isFirearm(id) ? FIREARM_TEMPER_LIMIT : 3;
/** Catalogue pools: never firearms (§10.9) */
export const SPOIL_COMMON = ['axe_haft', 'pilgrim_staff', 'monument_sledge', 'orc_cleaver', 'throwing_knives', 'oil_flasks'];
export const SPOIL_RARE = ['warden_sword', 'bell_lance', 'iron_maul', 'silver_blade', 'great_bow'];
export const WONDERS = ['word_of_heat', 'catalog_chains', 'stone_dagger'];
/** the Catalogue's Wonder pool: Catalog Chains joins it for good once "Restoration by Dispersed Word" is complete (§17.2) */
export const wonderPool = (secretsDone: readonly string[] = []) => WONDERS.filter(w => w !== 'catalog_chains' || secretsDone.includes('dispersed'));

/** §10.10 Handling score 0–100: rank (up to 40, full at Rank 50) + affinity (10) [+ Gunnery nodes, class mastery: M2]. */
export function handlingScore(rank: number, affinity: boolean, gunneryNodes = 0, classMastery = 0) {
  return Math.min(100, 40 * Math.min(1, Math.max(0, rank - 1) / 49) + gunneryNodes + 2 * classMastery + (affinity ? 10 : 0));
}
export function gunHandling(score: number) {
  const t = Math.max(0, Math.min(1, score / 100)); const L = (a: number, b: number) => a + (b - a) * t;
  return { t, sway: L(1.2, 0.15), recoilMul: L(1, 0.45), bloomMul: L(1, 0.55), bloomRecovery: L(1, 1.8), adsTimeMul: L(1, 0.7), reloadMul: L(1, 0.65),
    activeWindow: L(0.09, 0.22), freeShot: L(0, 0.2), reserveMul: L(1, 1.5), weakBonus: L(0, 0.5), damageMul: L(1, 1.15) };
}
export const tierMul = (tier: number) => (tier <= 0 ? 1 : tier === 1 ? 2 : tier === 2 ? 3 : 4);

const firearmStats = new Set(FIREARMS.map(id => WEAPONS[id].gun));
export const firearmTierMul = (tier: number) => tier === FIREARM_TEMPER_LIMIT ? 4.8 : tierMul(tier);
export const gunTierMul = (gun: GunStats, tier: number) => firearmStats.has(gun) ? firearmTierMul(tier) : tierMul(tier);

export const FONT_TIERS = [
  { name: 'Storm-Touched', cost: 5000, dmgMul: 2, desc: '×2 damage, +50% reserve, Storm proc' },
  { name: 'Fire-and-Water Bound', cost: 10000, dmgMul: 3, desc: '×1.5 again, fire/frost procs' },
  { name: 'Lothen-Lit', cost: 15000, dmgMul: 4, desc: 'Reveals bindings: full damage to wraiths & projections' },
];
