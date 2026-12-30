// §10.6 Lothen Lamps (perks)
export type LampId = 'ward' | 'veil' | 'haste' | 'waking' | 'bread' | 'eastern' | 'spark';
export const LAMPS: Record<LampId, { name: string; cost: number; desc: string; color: [number, number, number] }> = {
  ward: { name: 'Ward Lamp', cost: 2500, desc: '+60% max HP', color: [1.0, 0.35, 0.25] },
  veil: { name: 'Veil Lamp', cost: 2000, desc: 'Enemies lose you for 1s after each dodge', color: [0.6, 0.6, 0.9] },
  haste: { name: 'Haste Lamp', cost: 2000, desc: '+15% attack & move speed, faster reloads', color: [0.4, 1.0, 0.5] },
  waking: { name: 'Waking-Song Lamp', cost: 1500, desc: 'Self-revive once: a remembered song pulls you up', color: [0.6, 0.85, 1.0] },
  bread: { name: 'Shared-Bread Lamp', cost: 2000, desc: 'Health drops +50%, kills sometimes drop bread', color: [1.0, 0.85, 0.5] },
  eastern: { name: 'Eastern Lamp', cost: 3000, desc: '+10% Valor, traps cost 25% less', color: [1.0, 0.65, 0.2] },
  spark: { name: 'Spark Lamp', cost: 2500, desc: 'Every 30s your next hit chains Storm lightning', color: [0.5, 0.9, 1.0] },
};
