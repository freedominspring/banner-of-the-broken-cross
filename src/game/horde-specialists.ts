import { ENEMIES, type EnemyDef, type EnemyId } from './data/enemies';

type Specialist = {
  floor: number;
  name: string;
  base: EnemyId;
  counter: string;
  stats: Partial<Omit<EnemyDef, 'id' | 'name' | 'faction'>>;
};

// Keep the base ID for the complete directional sprite and animation set.
// The separate specialist ID owns combat logic, HUD identity, and kill credit.
export const HORDE_SPECIALISTS = {
  ash_sentry: { floor: 0, name: 'Ash Sentry', base: 'orc_shieldbearer', counter: 'Break its guard with a heavy or parry the reply.', stats: { hp: 58, armor: 8, windup: .68, recover: 1.1 } },
  keystone_breaker: { floor: -1, name: 'Keystone Breaker', base: 'orc_brute', counter: 'Step out of the slam or shoot the exposed counterweight.', stats: { hp: 78, dmg: 12, range: 5, reach: 3.1, windup: 1.12, recover: 1.35 } },
  root_tender: { floor: -2, name: 'Root Tender', base: 'shadow_binder', counter: 'Interrupt its tether with a heavy or a precise shot.', stats: { hp: 58, windup: 1.1, recover: 2.4, range: 14 } },
  drowned_ember_seer: { floor: -3, name: 'Drowned Ember-Seer', base: 'cultist_invoker', counter: 'Interrupt its marked shot or lure it into a scalding vent.', stats: { windup: 1.25, recover: 2.1, projSpeed: 14, dmg: 11 } },
  margin_hound: { floor: -4, name: 'Margin Hound', base: 'gray_hound', counter: 'Dodge the marked charge or expose it with light.', stats: { windup: .82, strikeTime: .38, reach: 3.8, recover: 1.25, speed: 5.7 } },
  vow_lancer: { floor: 1, name: 'Vow Lancer', base: 'orc_spearman', counter: 'Sidestep its braced thrust or parry.', stats: { reach: 3.2, windup: .82, recover: 1.15 } },
  astral_bow_warden: { floor: 2, name: 'Astral Bow-Warden', base: 'orc_archer', counter: 'Break the firing lane with cover or dodge across it.', stats: { windup: 1.12, recover: 1.5, projSpeed: 24 } },
  glass_chain_cantor: { floor: 3, name: 'Glass-Chain Cantor', base: 'shadow_binder', counter: 'Break the link with a heavy or a precise shot, or dodge the lane.', stats: { windup: 1.16, recover: 2.05, projSpeed: 17 } },
  crown_standard_bearer: { floor: 4, name: 'Crown Standard-Bearer', base: 'masked_servant', counter: 'Interrupt its standard with a heavy or precise shot, or dodge the sweep.', stats: { dmg: 15, reach: 2.65, windup: .96, recover: 1.35 } },
} as const satisfies Record<string, Specialist>;

export type HordeSpecialistId = keyof typeof HORDE_SPECIALISTS;
export const HORDE_SPECIALIST_IDS = Object.keys(HORDE_SPECIALISTS) as HordeSpecialistId[];

export function floorSpecialist(floor: number): HordeSpecialistId | undefined {
  return HORDE_SPECIALIST_IDS.find(id => HORDE_SPECIALISTS[id].floor === floor);
}

export function specialistDefinition(id: HordeSpecialistId): EnemyDef {
  const specialist = HORDE_SPECIALISTS[id];
  return { ...ENEMIES[specialist.base], ...specialist.stats, name: specialist.name };
}
