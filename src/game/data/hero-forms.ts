import type { AttackDef, HeroId } from './heroes';

interface Form {
  sequence: 'LHL' | 'HLH';
  attack: AttackDef;
  effect: string;
}

// These are new third strikes. The first two inputs still perform their normal attacks.
function form(name: string, sequence: Form['sequence'], effect: string, dmg: number, range: number, arc: number,
  lunge: number, knock: number, impact: Pick<AttackDef, 'stun' | 'guardBreak' | 'knockdown'>): Form {
  const fast = sequence === 'LHL';
  return { sequence, effect, attack: { name, dmg, range, arc, lunge, knock, ...impact, kind: 'combo',
    startup: fast ? .14 : .24, active: .11, recovery: fast ? .33 : .42, hitstop: fast ? .055 : .08 } };
}

export const HERO_FORMS: Record<HeroId, Form> = {
  christian: form('Bellbreaker', 'LHL', 'Crack a guard with a sweeping pommel strike.', 1.65, 2.8, 125, 3, 1.8, { guardBreak: true, stun: .65 }),
  wayward: form('Crossing Feint', 'LHL', 'Dash into a narrow thrust and knock the target off balance.', 1.85, 2.9, 55, 10, 2, { knockdown: true }),
  natalie: form('Thread Recall', 'LHL', 'Sweep a long arc and hold enemies in a brief stun.', 1.5, 3.5, 145, 1, .4, { stun: 1 }),
  edmund: form('Anvil Turn', 'HLH', 'Turn the maul in a full circle to clear the crowd.', 2.05, 2.8, 360, 0, 4.5, { knockdown: true }),
  bard: form('Ember Verse', 'LHL', 'Interrupt a wide front with a low, rising slash.', 1.6, 3.1, 170, 4, 1, { stun: .85 }),
  aseel: form('Keystone', 'HLH', 'Stand firm and break the guard of a whole rank.', 2.15, 3.3, 160, 0, 4, { guardBreak: true, knockdown: true }),
  kayfa: form('Relay Spark', 'LHL', 'Jolt a tight group with a long stunning jab.', 1.55, 4.1, 70, 3, .6, { stun: 1.2 }),
  stone: form('Lamp Sweep', 'HLH', 'Make space with a heavy, near-circular sweep.', 1.95, 3.2, 285, 1, 4.8, { stun: .8 }),
  amara: form('Vanishing Cut', 'LHL', 'Pierce a single guard with a fast closing slash.', 2.05, 2.5, 60, 8, .5, { guardBreak: true }),
  walter: form('Folded Reach', 'HLH', 'Close the gap and drop enemies in a line.', 2.1, 4, 75, 7, 2.8, { knockdown: true }),
};
