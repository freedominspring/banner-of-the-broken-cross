export type HordeRouteMetric = 'kills' | 'magic' | 'melee' | 'gun' | 'repairs' | 'vent';
export interface HordeRouteObjective {
  name: string;
  metric: HordeRouteMetric;
  target: number;
  instruction: string;
  reward: string;
  supply?: 'ammo' | 'health';
  xp: number;
  valor: number;
}

const ROUTES: readonly HordeRouteObjective[] = [
  { name: 'Arsenal Trial', metric: 'melee', target: 12, instruction: 'Defeat 12 enemies with melee on this floor', reward: 'Arsenal Cache · Valor and XP', xp: 260, valor: 400 },
  { name: 'Vent Ward', metric: 'vent', target: 3, instruction: 'Lure 3 distinct enemies into an active scalding vent', reward: 'Vent Ward Cache · ammo, Valor and XP', supply: 'ammo', xp: 220, valor: 275 },
  { name: 'Root Communion', metric: 'magic', target: 8, instruction: 'Defeat 8 enemies with magic on this floor', reward: 'Amber Cache · healing, Valor and XP', supply: 'health', xp: 190, valor: 225 },
  { name: 'Shore Up the Foundations', metric: 'repairs', target: 4, instruction: 'Repair 4 barricade segments on this floor', reward: 'Mason’s Cache · healing, Valor and XP', supply: 'health', xp: 160, valor: 200 },
  { name: 'Supply Sweep', metric: 'kills', target: 12, instruction: 'Defeat 12 enemies on the Threshold', reward: 'Threshold Supply Cache · ammo, Valor and XP', supply: 'ammo', xp: 150, valor: 175 },
  { name: 'Witness Drill', metric: 'melee', target: 10, instruction: 'Defeat 10 enemies with melee on this floor', reward: 'Witness Cache · healing, Valor and XP', supply: 'health', xp: 170, valor: 225 },
  { name: 'Orrery Watch', metric: 'magic', target: 10, instruction: 'Defeat 10 enemies with magic on this floor', reward: 'Orrery Cache · Valor and XP', xp: 210, valor: 325 },
  { name: 'Clear the Choir', metric: 'gun', target: 12, instruction: 'Defeat 12 enemies with ranged weapons on this floor', reward: 'Choir Munitions · ammo, Valor and XP', supply: 'ammo', xp: 230, valor: 300 },
  { name: 'Regalia Trial', metric: 'melee', target: 14, instruction: 'Defeat 14 enemies with melee on this floor', reward: 'Regalia Cache · Valor and XP', xp: 275, valor: 425 },
];

export function hordeRouteObjective(floor: number) { return ROUTES[floor + 4]; }
