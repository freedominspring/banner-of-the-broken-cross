// Persistent modifiers a run starts with: summed from equipped gear (affixes, forge level), skill-tree nodes and the
// Wardens' Arts. The Sim reads these through opts.persistentBonus (see sim.ts / player.ts).
export interface Mods {
  hpMul: number; dmgMul: number; meleeDmg: number; gunDmg: number; magicDmg: number; orcDmg: number; servantDmg: number;
  parryMs: number; valorFinisher: number; valorMul: number; resGain: number; staminaMul: number; finisherHeal: number;
  reviveValor: number; lampSlots: number; gunnery: number; uniques: string[];
}
export const NO_MODS = (): Mods => ({ hpMul: 1, dmgMul: 1, meleeDmg: 0, gunDmg: 0, magicDmg: 0, orcDmg: 0, servantDmg: 0, parryMs: 0, valorFinisher: 0, valorMul: 1, resGain: 1, staminaMul: 1, finisherHeal: 0, reviveValor: 0, lampSlots: 0, gunnery: 0, uniques: [] });
/** additive stats (percent as fractions, ms, flat valor); multiplicative ones are combined as 1 + Σ */
export type ModKey = Exclude<keyof Mods, 'uniques'>;
export function addMod(m: Mods, k: ModKey, v: number) {
  if (k === 'hpMul' || k === 'dmgMul' || k === 'valorMul' || k === 'resGain' || k === 'staminaMul') m[k] += v; else m[k] += v;
}
export const MOD_LABEL: Record<ModKey, (v: number) => string> = {
  hpMul: v => `+${Math.round(v * 100)}% health`, dmgMul: v => `+${Math.round(v * 100)}% damage`, meleeDmg: v => `+${Math.round(v * 100)}% melee damage`,
  gunDmg: v => `+${Math.round(v * 100)}% firearm damage`, magicDmg: v => `+${Math.round(v * 100)}% magic damage`, orcDmg: v => `+${Math.round(v * 100)}% damage vs Orcs`,
  servantDmg: v => `+${Math.round(v * 100)}% damage vs the Soul's Servants`, parryMs: v => `+${Math.round(v)} ms parry window`, valorFinisher: v => `+${Math.round(v)} Valor on finisher`,
  valorMul: v => `+${Math.round(v * 100)}% Valor`, resGain: v => `+${Math.round(v * 100)}% Focus / Radiance gain`, staminaMul: v => `+${Math.round(v * 100)}% stamina regen`,
  finisherHeal: v => `finishers heal ${Math.round(v * 100)}%`, reviveValor: v => `+${Math.round(v)} Valor on revive`, lampSlots: v => `+${v} Lamp slot`, gunnery: v => `Gunnery +${v}`,
};
