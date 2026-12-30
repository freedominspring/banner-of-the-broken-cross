// Skill trees (§14.5): per hero 3 branches × 4 tiers (3/3/2/2 nodes) + a capstone chosen 1-of-3, gated by Hero Mastery
// and paid in that hero's Pilgrim Marks. Wardens' Arts: the shared, account-wide tree paid in Silver (incl. Gunnery).
import type { HeroId } from '../data/heroes';
import type { ModKey } from './mods';
import { masterySkillTiers } from './progression';
import { TALENTS } from '../data/talents';
export interface SkillNode { id: string; hero: HeroId; branch: number; tier: 1 | 2 | 3 | 4 | 5; name: string; cost: number; mods?: Partial<Record<ModKey, number>>; flag?: string; desc: string; requires?: string }
export const TIER_COST = [0, 1, 2, 3, 3, 5];
type Spec = [name: string, desc: string, mods?: Partial<Record<ModKey, number>>, flag?: string];
const TREES: Partial<Record<HeroId, { branches: [string, string, string]; nodes: Spec[][][]; caps: Spec[] }>> = {
  christian: { branches: ['The Sword of Isaiah', 'The Anchor', 'The Witness'], nodes: [
    [[['Tempered Edge', '+5% melee damage', { meleeDmg: 0.05 }], ['Ember Grip', '+4% damage', { dmgMul: 0.04 }], ['Heat of the Word', '+5% magic damage', { magicDmg: 0.05 }]],
     [['Line of Fire', 'Heavy strings carry further: +8% melee damage', { meleeDmg: 0.08 }], ['Forge-Breath', '+10% Focus gain', { resGain: 0.1 }], ['Brand Answered', '+40 Valor on finisher', { valorFinisher: 40 }]],
     [['Last Stand', 'Once per run, a lethal blow becomes a burning lunge', {}, 'christian_last_stand'], ['Orc-Breaker', '+12% damage vs Orcs', { orcDmg: 0.12 }]],
     [['Isaiah\'s Coal', 'Perfect parries set the attacker burning (3 s); +5% damage', { dmgMul: 0.05 }, 'christian_ember_parry'], ['Unquenched', 'Finishers heal 6%', { finisherHeal: 0.06 }]]],
    [[['Laborer\'s Back', '+5% health', { hpMul: 0.05 }], ['Steady Feet', '+6% stamina regen', { staminaMul: 0.06 }], ['Shoulder the Line', '+10 ms parry window', { parryMs: 10 }]],
     [['Anchor Holds', '+8% health', { hpMul: 0.08 }], ['Same Stones', '+15 ms parry window', { parryMs: 15 }], ['Wall of the Burned Wing', '+10% stamina regen', { staminaMul: 0.1 }]],
     [['Monument Works', '+12% health', { hpMul: 0.12 }], ['Hold the Door', '+250 Valor on revive', { reviveValor: 250 }]],
     [['Unmoved', '+15% health', { hpMul: 0.15 }], ['The Long Watch', '+20 ms parry window', { parryMs: 20 }]]],
    [[['Devourer', '+6% Focus gain', { resGain: 0.06 }], ['Cultist\'s Bane', '+6% damage vs Servants', { servantDmg: 0.06 }], ['Plain Speech', '+4% Valor', { valorMul: 0.04 }]],
     [['Eat the Spell', '+12% Focus gain', { resGain: 0.12 }], ['Name the Binding', '+10% damage vs Servants', { servantDmg: 0.1 }], ['Testimony', '+6% Valor', { valorMul: 0.06 }]],
     [['Witness-Copy', '+15% magic damage', { magicDmg: 0.15 }], ['Record Kept', '+8% Valor', { valorMul: 0.08 }]],
     [['Seen and Said', '+18% Focus gain', { resGain: 0.18 }], ['No False Boundary', '+15% damage vs Servants', { servantDmg: 0.15 }]]]],
    caps: [['Pilgrim of the Eternal City', '+15% damage, +10% health', { dmgMul: 0.15, hpMul: 0.1 }], ['The Anchor Path', '+30 ms parry window, +15% health', { parryMs: 30, hpMul: 0.15 }], ['All Magic Is Fuel', '+30% Focus gain, +20% magic damage', { resGain: 0.3, magicDmg: 0.2 }]] },
  wayward: { branches: ['The Duelist', 'The Showman', 'Grief & Mercy'], nodes: [
    [[['Father\'s Guard', '+10 ms parry window', { parryMs: 10 }], ['Quick Wrist', '+5% melee damage', { meleeDmg: 0.05 }], ['Footwork', '+6% stamina regen', { staminaMul: 0.06 }]],
     [['Riposte Drill', '+15 ms parry window', { parryMs: 15 }], ['Point Control', '+8% melee damage', { meleeDmg: 0.08 }], ['Dancer\'s Lungs', '+10% stamina regen', { staminaMul: 0.1 }]],
     [['Blade of the Hall', '+12% melee damage', { meleeDmg: 0.12 }], ['Read the Strike', 'A perfect dodge refills 40 stamina and 15 Grief; +10 ms parry window', { parryMs: 10 }, 'wayward_second_wind']],
     [['The Blow That Was Struck', '+12% damage', { dmgMul: 0.12 }], ['Never Twice', '+25 ms parry window', { parryMs: 25 }]]],
    [[['Crowd-Pleaser', '+5% Valor', { valorMul: 0.05 }], ['Tavern Toss', '+5% damage', { dmgMul: 0.05 }], ['Flourish', '+30 Valor on finisher', { valorFinisher: 30 }]],
     [['Encore', '+8% Valor', { valorMul: 0.08 }], ['Jester\'s Jab', '+8% damage vs Orcs', { orcDmg: 0.08 }], ['Bow to the House', '+50 Valor on finisher', { valorFinisher: 50 }]],
     [['Three-Fabric Coat', '+10% health', { hpMul: 0.1 }], ['Standing Ovation', '+10% Valor', { valorMul: 0.1 }]],
     [['Prince Restored', '+12% damage, +6% Valor', { dmgMul: 0.12, valorMul: 0.06 }], ['Curtain Call', 'Finishers heal 6% and leave you untouchable for 1.5 s', { finisherHeal: 0.06 }, 'wayward_bow']]],
    [[['Mercy First', '+6% Grief gain', { resGain: 0.06 }], ['Wrath Kept', '+5% damage vs Servants', { servantDmg: 0.05 }], ['Patched Heart', '+5% health', { hpMul: 0.05 }]],
     [['Grief Spent', '+12% Grief gain', { resGain: 0.12 }], ['Send Them Back', '+10% magic damage', { magicDmg: 0.1 }], ['Mended', '+8% health', { hpMul: 0.08 }]],
     [['Lowered Blade', 'Finishers heal 5%', { finisherHeal: 0.05 }], ['Spell-Turner', '+15% magic damage', { magicDmg: 0.15 }]],
     [['The Prodigal\'s Return', '+250 Valor on revive, +10% health', { reviveValor: 250, hpMul: 0.1 }], ['Not Consumed', '+18% Grief gain', { resGain: 0.18 }]]]],
    caps: [['Lowered Blade', '+40 ms parry window, finishers heal 8%', { parryMs: 40, finisherHeal: 0.08 }], ['The Blow That Was Struck', '+20% melee damage, +10% damage', { meleeDmg: 0.2, dmgMul: 0.1 }], ['The Showman\'s Purse', '+20% Valor, +100 Valor on finisher', { valorMul: 0.2, valorFinisher: 100 }]] },
  natalie: { branches: ['Blue Light', 'The Reader\'s Edge', 'The Lothen'], nodes: [
    [[['Steady Hand', '+5% magic damage', { magicDmg: 0.05 }], ['Thread Drawn', '+6% Radiance gain', { resGain: 0.06 }], ['Palm Heat', '+4% damage', { dmgMul: 0.04 }]],
     [['Heavy Cast', '+8% magic damage', { magicDmg: 0.08 }], ['Deep Breath', '+10% Radiance gain', { resGain: 0.1 }], ['Burning Margin', '+8% damage vs Servants', { servantDmg: 0.08 }]],
     [['Sheet of Force', '+12% magic damage', { magicDmg: 0.12 }], ['Overflow', '+15% Radiance gain', { resGain: 0.15 }]],
     [['The Bright Page', '+18% magic damage', { magicDmg: 0.18 }], ['Light Kept', '+10% damage', { dmgMul: 0.1 }]]],
    [[['Short Sword Drill', '+5% melee damage', { meleeDmg: 0.05 }], ['Quiet Step', '+6% stamina regen', { staminaMul: 0.06 }], ['Margin Guard', '+10 ms parry window', { parryMs: 10 }]],
     [['Reader\'s Edge', '+8% melee damage', { meleeDmg: 0.08 }], ['Concealment', '+8% health', { hpMul: 0.08 }], ['Cut the Binding', '+30 Valor on finisher', { valorFinisher: 30 }]],
     [['Factory Scarf', '+12% health', { hpMul: 0.12 }], ['Footnote', 'Perfect parries reveal and bind the attacker (3 s); +10 ms parry window', { parryMs: 10 }, 'natalie_footnote']],
     [['Forbidden Stacks', '+12% melee damage, +5% damage', { meleeDmg: 0.12, dmgMul: 0.05 }], ['Last Page', 'Finishers heal 6%', { finisherHeal: 0.06 }]]],
    [[['Circle Drawn', '+6% Radiance gain', { resGain: 0.06 }], ['Reveal', '+6% damage vs Servants', { servantDmg: 0.06 }], ['Lamp Oil', '+4% Valor', { valorMul: 0.04 }]],
     [['Wide Circle', '+10% Radiance gain', { resGain: 0.1 }], ['Bindings Shown', '+10% damage vs Servants', { servantDmg: 0.1 }], ['Lit Path', '+6% Valor', { valorMul: 0.06 }]],
     [['Great Lothen\'s Charge', '+250 Valor on revive', { reviveValor: 250 }], ['Wide Lothen', 'The Lothen Circle lasts 9 s instead of 6; +6% health', { hpMul: 0.06 }, 'natalie_long_circle']],
     [['False Boundary', '+15% damage vs Servants, +10% vs Orcs', { servantDmg: 0.15, orcDmg: 0.1 }], ['Steady Glow', '+18% Radiance gain', { resGain: 0.18 }]]]],
    caps: [['Reader of the Forbidden Stacks', '+25% magic damage, +15% Radiance gain', { magicDmg: 0.25, resGain: 0.15 }], ['Library Wanderer', '+20% melee damage, +10% health', { meleeDmg: 0.2, hpMul: 0.1 }], ['The Lothen at Her Belt', '+20% damage vs all factions', { servantDmg: 0.2, orcDmg: 0.2 }]] },
};
TREES.edmund = { branches: ['The Maul', 'The Workshop', 'The List of Names'], nodes: [
  [[['Heavy Head', '+5% melee damage', { meleeDmg: 0.05 }], ['Grease and Grit', '+6% stamina regen', { staminaMul: 0.06 }], ['Shop Gloves', '+5% health', { hpMul: 0.05 }]],
   [['Drop Forge', '+8% melee damage', { meleeDmg: 0.08 }], ['Orc-Wrench', '+10% damage vs Orcs', { orcDmg: 0.1 }], ['Struck Rivet', '+30 Valor on finisher', { valorFinisher: 30 }]],
   [['Full Swing', '+12% melee damage', { meleeDmg: 0.12 }], ['Iron Shoulders', '+10% health', { hpMul: 0.1 }]],
   [['Sledge of the Works', '+12% damage', { dmgMul: 0.12 }], ['Rivet Shock', 'Finishers stagger every enemy within 3.5 m; finishers heal 3%', { finisherHeal: 0.03 }, 'edmund_rivet']]],
  [[['Spark Gap', '+5% magic damage', { magicDmg: 0.05 }], ['Spare Parts', '+6% Focus gain', { resGain: 0.06 }], ['Plumb Line', '+10 ms parry window', { parryMs: 10 }]],
   [['Hot Rivets', '+10% magic damage', { magicDmg: 0.1 }], ['Toolbelt', '+10% Focus gain', { resGain: 0.1 }], ['Brace the Door', '+15 ms parry window', { parryMs: 15 }]],
   [['Arc-Weld', '+15% magic damage', { magicDmg: 0.15 }], ['Overtime', 'Each barricade repair heals 3% health; +8% Focus gain', { resGain: 0.08 }, 'edmund_overtime']],
   [['Lamp-Wright', '+18% Focus gain', { resGain: 0.18 }], ['Load-Bearing', '+15% health', { hpMul: 0.15 }]]],
  [[['Said the Names', '+4% Valor', { valorMul: 0.04 }], ['Old Vestments', '+6% damage vs Servants', { servantDmg: 0.06 }], ['Confession', '+5% health', { hpMul: 0.05 }]],
   [['Penance', '+6% Valor', { valorMul: 0.06 }], ['Unbound Priest', '+10% damage vs Servants', { servantDmg: 0.1 }], ['Last Rites', '+250 Valor on revive', { reviveValor: 250 }]],
   [['Absolution', 'Finishers heal 5%', { finisherHeal: 0.05 }], ['Long List', '+8% Valor', { valorMul: 0.08 }]],
   [['Every Name Kept', '+15% damage vs Servants, +10% vs Orcs', { servantDmg: 0.15, orcDmg: 0.1 }], ['The Repentant', '+12% health, +6% Valor', { hpMul: 0.12, valorMul: 0.06 }]]]],
  caps: [['Master of the Works', '+20% melee damage, +10% health', { meleeDmg: 0.2, hpMul: 0.1 }], ['Live Wire', '+25% magic damage, +15% Focus gain', { magicDmg: 0.25, resGain: 0.15 }], ['Priest of the Workshop', '+20% Valor, finishers heal 8%', { valorMul: 0.2, finisherHeal: 0.08 }]] };
// recruits #5–#10: three branches from one template (offense / the kit / resolve), named per hero [TUNING]
const RECRUIT_TREE_NAMES: Partial<Record<HeroId, [string, string, string, string[]]>> = {
  bard: ['The Drawn Sword', 'Spoken Words', 'Protector of the Realm', ['Quick Draw', 'Word of Heat', 'Plate Over the Heart', 'Lightning Edge', 'Haste', 'Ranks Closing']],
  aseel: ['The Short Sword', 'The Silver Orb', 'Steward', ['Guard Turn', 'Measured Wound', 'Crystal Cross', 'Fissure', 'Orb Returns', 'Wardens Hold']],
  kayfa: ['The Lamp-Hook', 'Relay Wards', 'The Great Lothen', ['Spanner', 'Relay Gain', 'Insulated Coat', 'Overcharge', 'Ninety Heartbeats', 'Lothen Keeper']],
  stone: ['The Old Sword', 'The Blue Lamp', 'The Storyteller', ['Second Telling', 'Black Lines', 'Old Bones', 'The Ending', 'Absences', 'Told Twice']],
  amara: ['The Knife', 'The Black Shard', 'Counted Exits', ['Under the Guard', 'Shard Mark', 'Smoke Step', 'Kidney Strike', 'Silent Throw', 'Every Exit']],
  walter: ['The Stone Dagger', 'Folding', 'A Matching Line', ['Cut Relation', 'Fold Bolt', 'Scarred Palm', 'Inside Out', 'Thresholds', 'Unfold']],
};
/** v0.9 deeper nodes: each recruit's Tier 3 kit node is a talent (src/game/talents.ts) */
const RECRUIT_TALENT: Record<string, [string, string]> = { bard: ['Rally of the Realm', 'bard_rally'], aseel: ['Crystal Ward', 'aseel_crystal'], kayfa: ['Overcharge', 'kayfa_overcharge'], stone: ['The Second Telling', 'stone_second_telling'], amara: ['Smoke Step', 'amara_smoke'], walter: ['Unfold', 'walter_unfold'] };
for (const [h, [b0, b1, b2, nm]] of Object.entries(RECRUIT_TREE_NAMES) as [HeroId, [string, string, string, string[]]][]) {
  const n = (i: number, t: string) => `${nm[i % nm.length]} ${t}`;
  TREES[h] = { branches: [b0, b1, b2], nodes: [
    [[[n(0, 'I'), '+5% melee damage', { meleeDmg: 0.05 }], [n(3, 'I'), '+4% damage', { dmgMul: 0.04 }], ['Footwork', '+6% stamina regen', { staminaMul: 0.06 }]],
     [[n(0, 'II'), '+8% melee damage', { meleeDmg: 0.08 }], ['Orc-Breaker', '+10% damage vs Orcs', { orcDmg: 0.1 }], ['Finishing Word', '+30 Valor on finisher', { valorFinisher: 30 }]],
     [[n(3, 'II'), '+12% melee damage', { meleeDmg: 0.12 }], ['Read the Strike', '+15 ms parry window', { parryMs: 15 }]],
     [[n(3, 'III'), '+12% damage', { dmgMul: 0.12 }], ['Closing Line', 'Finishers heal 6%', { finisherHeal: 0.06 }]]],
    [[[n(1, 'I'), '+5% magic damage', { magicDmg: 0.05 }], [n(4, 'I'), '+6% Focus gain', { resGain: 0.06 }], ['Steady Hand', '+10 ms parry window', { parryMs: 10 }]],
     [[n(1, 'II'), '+10% magic damage', { magicDmg: 0.1 }], [n(4, 'II'), '+10% Focus gain', { resGain: 0.1 }], ['Servant\'s Bane', '+8% damage vs Servants', { servantDmg: 0.08 }]],
     [[RECRUIT_TALENT[h][0], `${TALENTS[RECRUIT_TALENT[h][1]]}; +8% magic damage`, { magicDmg: 0.08 }, RECRUIT_TALENT[h][1]], [n(4, 'III'), '+15% Focus gain', { resGain: 0.15 }]],
     [[n(4, 'IV'), '+18% Focus gain', { resGain: 0.18 }], [n(1, 'IV'), '+12% magic damage, +5% damage', { magicDmg: 0.12, dmgMul: 0.05 }]]],
    [[[n(2, 'I'), '+5% health', { hpMul: 0.05 }], ['Plain Speech', '+4% Valor', { valorMul: 0.04 }], [n(5, 'I'), '+6% stamina regen', { staminaMul: 0.06 }]],
     [[n(2, 'II'), '+8% health', { hpMul: 0.08 }], ['Testimony', '+6% Valor', { valorMul: 0.06 }], ['Hold the Door', '+250 Valor on revive', { reviveValor: 250 }]],
     [[n(2, 'III'), '+12% health', { hpMul: 0.12 }], [n(5, 'II'), '+8% Valor', { valorMul: 0.08 }]],
     [[n(5, 'III'), '+15% damage vs Servants, +10% vs Orcs', { servantDmg: 0.15, orcDmg: 0.1 }], [n(2, 'IV'), '+15% health', { hpMul: 0.15 }]]]],
    caps: [[`${b0} Mastered`, '+20% melee damage, +10% health', { meleeDmg: 0.2, hpMul: 0.1 }], [`${b1} Mastered`, '+25% magic damage, +15% Focus gain', { magicDmg: 0.25, resGain: 0.15 }], [`${b2} Mastered`, '+20% Valor, finishers heal 8%', { valorMul: 0.2, finisherHeal: 0.08 }]] };
}
export const SKILL_NODES: SkillNode[] = [];
for (const hero of Object.keys(TREES) as HeroId[]) {
  const t = TREES[hero]!;
  t.nodes.forEach((branch, b) => branch.forEach((tier, ti) => tier.forEach(([name, desc, mods, flag], k) => SKILL_NODES.push({ id: `${hero}_b${b}t${ti + 1}n${k}`, hero, branch: b, tier: (ti + 1) as 1 | 2 | 3 | 4, name, cost: TIER_COST[ti + 1], mods, flag, desc }))));
  t.caps.forEach(([name, desc, mods, flag], k) => SKILL_NODES.push({ id: `${hero}_cap${k}`, hero, branch: k, tier: 5, name, cost: TIER_COST[5], mods, flag, desc }));
}
export const branchNames = (h: HeroId) => TREES[h]?.branches ?? ['', '', ''];
export const nodesFor = (h: HeroId) => SKILL_NODES.filter(n => n.hero === h);
export const nodeById = (id: string) => SKILL_NODES.find(n => n.id === id) ?? ARTS.find(n => n.id === id);
/** can this node be bought? Tier gate by Hero Mastery; a tier needs ≥1 node of the tier below in the same branch; one capstone */
export function canBuy(h: HeroId, owned: string[], id: string, mastery: number, marks: number): { ok: boolean; why?: string } {
  const n = SKILL_NODES.find(x => x.id === id && x.hero === h); if (!n) return { ok: false, why: 'unknown' };
  if (owned.includes(id)) return { ok: false, why: 'owned' };
  if (mastery < masterySkillTiers[n.tier - 1]) return { ok: false, why: `Mastery ${masterySkillTiers[n.tier - 1]}` };
  if (marks < n.cost) return { ok: false, why: `${n.cost} Marks` };
  const own = owned.map(o => SKILL_NODES.find(x => x.id === o)!).filter(Boolean);
  if (n.tier === 5) { if (own.some(o => o.tier === 5)) return { ok: false, why: 'one capstone' }; if (!own.some(o => o.tier === 4)) return { ok: false, why: 'a Tier 4 node' }; }
  else if (n.tier > 1 && !own.some(o => o.branch === n.branch && o.tier === n.tier - 1)) return { ok: false, why: `a Tier ${n.tier - 1} node in this branch` };
  return { ok: true };
}
/** Wardens' Arts (shared tree, account-wide, paid in Silver). Gunnery I–IV follow the tier gates (§10.10) */
export interface ArtNode { id: string; name: string; desc: string; silver: number; rank: number; mods: Partial<Record<ModKey, number>>; requires?: string }
export const ARTS: ArtNode[] = [
  { id: 'art_parry1', name: 'Parry Discipline I', desc: '+10 ms parry window', silver: 400, rank: 1, mods: { parryMs: 10 } },
  { id: 'art_parry2', name: 'Parry Discipline II', desc: '+10 ms parry window', silver: 1200, rank: 8, mods: { parryMs: 10 }, requires: 'art_parry1' },
  { id: 'art_finisher', name: 'Finisher\'s Breath', desc: 'Finishers heal 4%', silver: 900, rank: 3, mods: { finisherHeal: 0.04 } },
  { id: 'art_revive', name: 'Remembered Song', desc: '+200 Valor on revive', silver: 700, rank: 2, mods: { reviveValor: 200 } },
  { id: 'art_lamp', name: 'A Fifth Lamp', desc: '+1 Lothen Lamp slot', silver: 4000, rank: 18, mods: { lampSlots: 1 } },
  { id: 'art_stamina', name: 'Warden\'s Wind', desc: '+8% stamina regen', silver: 600, rank: 1, mods: { staminaMul: 0.08 } },
  { id: 'art_gun1', name: 'Gunnery I', desc: '+8 firearm handling · quicker reload and steadier aim', silver: 400, rank: 3, mods: { gunnery: 8 } },
  { id: 'art_gun2', name: 'Gunnery II', desc: '+8 firearm handling · less recoil and spread', silver: 950, rank: 8, mods: { gunnery: 8 }, requires: 'art_gun1' },
  { id: 'art_gun3', name: 'Gunnery III', desc: '+10 firearm handling · easier active reloads and better weak-point damage', silver: 2100, rank: 18, mods: { gunnery: 10 }, requires: 'art_gun2' },
  { id: 'art_gun4', name: 'Gunnery IV', desc: '+10 firearm handling · stronger reserves and steadier fire', silver: 4200, rank: 30, mods: { gunnery: 10 }, requires: 'art_gun3' },
];
export function canBuyArt(owned: string[], id: string, rank: number, silver: number): { ok: boolean; why?: string } {
  const a = ARTS.find(x => x.id === id); if (!a) return { ok: false, why: 'unknown' }; if (owned.includes(id)) return { ok: false, why: 'owned' };
  if (rank < a.rank) return { ok: false, why: `Warden Rank ${a.rank}` }; if (a.requires && !owned.includes(a.requires)) return { ok: false, why: ARTS.find(x => x.id === a.requires)!.name };
  if (silver < a.silver) return { ok: false, why: `${a.silver} Gold` }; return { ok: true };
}
/** respec at the Infirmary: free the first time per hero, then Silver */
export const respecCost = (respecs: number) => respecs === 0 ? 0 : 500 * respecs;
