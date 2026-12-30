import type { HeroId } from './heroes';

export type MagicSchoolId = 'flame' | 'oathlight' | 'radiance' | 'arcforge' | 'stormscript' | 'earthward' | 'relaycraft' | 'absence' | 'shadow' | 'threshold';

export interface MagicSchoolDef {
  id: MagicSchoolId;
  name: string;
  description: string;
  spells: readonly [string, string];
}

/** One school per hero: primary and alternate spells share the same mastery curve. */
export const MAGIC_SCHOOLS: Record<MagicSchoolId, MagicSchoolDef> = {
  flame: { id: 'flame', name: 'Flame of Witness', description: 'Ember, heat and deliberate fire.', spells: ['Ember Bolt', 'Rubblefall'] },
  oathlight: { id: 'oathlight', name: 'Oathlight', description: 'A prince’s remembered blade made into light.', spells: ["Father's Crescent", "Jester's Tankard"] },
  radiance: { id: 'radiance', name: 'Blue Radiance', description: 'Precise light that severs bindings and burns through wards.', spells: ['Thread of Blue Light', 'Palm Burst'] },
  arcforge: { id: 'arcforge', name: 'Arcforge', description: 'Workshop sparks, magnetism and thrown metal.', spells: ['Rivet Sparks', 'Seeking Wrench'] },
  stormscript: { id: 'stormscript', name: 'Stormscript', description: 'Words written as lightning and heat.', spells: ['Lightning Down the Blade', 'Word of Heat'] },
  earthward: { id: 'earthward', name: 'Earthward', description: 'Silver, stone and splitting ground.', spells: ['Silver Orb', 'Splitting Fist'] },
  relaycraft: { id: 'relaycraft', name: 'Relaycraft', description: 'Engineered light passed through linked wards.', spells: ['Relay Beam', 'Relay Ward'] },
  absence: { id: 'absence', name: 'The Absence', description: 'Blue-lamp sight that exposes what matter forgot.', spells: ['Lamp Glints', 'Blue Flare'] },
  shadow: { id: 'shadow', name: 'Shadowstep', description: 'Black shards, concealment and the geometry of escape.', spells: ['Black Shard', 'Smoke Step'] },
  threshold: { id: 'threshold', name: 'Threshold Folding', description: 'Space bent across a matching line.', spells: ['Fold Bolt', 'Fold Self'] },
};

export const HERO_MAGIC_SCHOOLS: Record<HeroId, MagicSchoolId> = {
  christian: 'flame', wayward: 'oathlight', natalie: 'radiance', edmund: 'arcforge', bard: 'stormscript',
  aseel: 'earthward', kayfa: 'relaycraft', stone: 'absence', amara: 'shadow', walter: 'threshold',
};

/** Level 1 = 100% power; level 30 = 121.75%. The same soft curve applies to every spell in a school. */
export const MAGIC_MASTERY_CAP = 30;
export function magicLevelMultiplier(level: number): number {
  const l = Math.max(1, Math.min(MAGIC_MASTERY_CAP, Math.floor(level || 1)));
  return 1 + (l - 1) * 0.0075;
}
