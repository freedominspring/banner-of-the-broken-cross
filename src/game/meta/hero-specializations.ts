import type { HeroId } from '../data/heroes';
import type { ChallengeStat } from './challenges';

export type HeroSpecialization = 'power' | 'utility';
export type SignatureTrigger = 'riposte' | 'flank' | 'chain' | 'heavy' | 'magic' | 'revealed' | 'revealedMelee' | 'backstab';
export type SignatureEffect =
  | { kind: 'damage'; multiplier: number }
  | { kind: 'focus' | 'stamina' | 'heal' | 'slow' | 'reveal' | 'revealNearby'; amount: number };
interface SignatureOption { name: string; description: string; effect: SignatureEffect }
interface HeroSignature {
  feat: { label: string; stat: ChallengeStat; goal: number };
  trigger: SignatureTrigger;
  options: Record<HeroSpecialization, SignatureOption>;
}

function option(name: string, description: string, effect: SignatureEffect): SignatureOption {
  return { name, description, effect };
}

const SIGNATURES: Record<HeroId, HeroSignature> = {
  christian: {
    feat: { label: 'Land 6 perfect parries as Christian', stat: 'perfectParries', goal: 6 }, trigger: 'riposte',
    options: {
      power: option('Furnace Heart', 'Landed ripostes deal 20% more damage.', { kind: 'damage', multiplier: 1.2 }),
      utility: option('Tempered Breath', 'Landed ripostes restore 12 stamina.', { kind: 'stamina', amount: 12 }),
    },
  },
  wayward: {
    feat: { label: 'Earn 8 firearm kills as the Wayward Prince', stat: 'gunKills', goal: 8 }, trigger: 'flank',
    options: {
      power: option('Piercing Angle', 'Flank Shots deal 20% more damage.', { kind: 'damage', multiplier: 1.2 }),
      utility: option('See the Opening', 'A Flank Shot reveals up to two nearby enemies for 4 seconds.', { kind: 'revealNearby', amount: 4 }),
    },
  },
  natalie: {
    feat: { label: 'Complete 6 Blue Chains as Natalie, counting each target once per run', stat: 'blueChains', goal: 6 }, trigger: 'chain',
    options: {
      power: option('Blue Focus', 'Blue Chain follow-up hits deal 25% more damage to the chained target.', { kind: 'damage', multiplier: 1.25 }),
      utility: option('Shared Light', 'A completed Blue Chain reveals up to two nearby enemies for 4 seconds.', { kind: 'revealNearby', amount: 4 }),
    },
  },
  edmund: {
    feat: { label: 'Earn 12 melee kills as Edmund', stat: 'meleeKills', goal: 12 }, trigger: 'heavy',
    options: {
      power: option('Sledgeworker', 'Heavy melee strikes deal 15% more damage.', { kind: 'damage', multiplier: 1.15 }),
      utility: option('Steady Swing', 'A landed heavy melee strike restores 12 stamina.', { kind: 'stamina', amount: 12 }),
    },
  },
  bard: {
    feat: { label: 'Earn 10 magic kills as the Bard', stat: 'magicKills', goal: 10 }, trigger: 'magic',
    options: {
      power: option('Verse of Storms', 'Magic hits deal 12% more damage.', { kind: 'damage', multiplier: 1.12 }),
      utility: option('Steady Meter', 'A landed magic hit restores 8 Focus.', { kind: 'focus', amount: 8 }),
    },
  },
  aseel: {
    feat: { label: 'Kill 8 revealed enemies as Aseel', stat: 'revealedKills', goal: 8 }, trigger: 'revealed',
    options: {
      power: option('Measured Finish', 'Hits against a revealed enemy deal 15% more damage.', { kind: 'damage', multiplier: 1.15 }),
      utility: option('Hold the Wound', 'A hit against a revealed enemy raises its reveal timer to at least 5 seconds.', { kind: 'reveal', amount: 5 }),
    },
  },
  kayfa: {
    feat: { label: 'Earn 10 magic kills as Kayfa', stat: 'magicKills', goal: 10 }, trigger: 'magic',
    options: {
      power: option('Bright Relay', 'Magic hits deal 12% more damage.', { kind: 'damage', multiplier: 1.12 }),
      utility: option('Grounded Relay', 'A landed magic hit chills its target for 2 seconds.', { kind: 'slow', amount: 2 }),
    },
  },
  stone: {
    feat: { label: 'Kill 8 revealed enemies as Stone', stat: 'revealedKills', goal: 8 }, trigger: 'revealedMelee',
    options: {
      power: option('Black-Line Cut', 'Melee hits against a revealed enemy deal 15% more damage.', { kind: 'damage', multiplier: 1.15 }),
      utility: option('Lamp Bearer', 'A melee hit against a revealed enemy reveals up to two nearby enemies for 4 seconds.', { kind: 'revealNearby', amount: 4 }),
    },
  },
  amara: {
    feat: { label: 'Earn 8 backstab kills as Amara', stat: 'backstabs', goal: 8 }, trigger: 'backstab',
    options: {
      power: option('Cut and Fade', 'Backstabs deal 15% more damage.', { kind: 'damage', multiplier: 1.15 }),
      utility: option('Find the Next Exit', 'A landed backstab restores 14 stamina.', { kind: 'stamina', amount: 14 }),
    },
  },
  walter: {
    feat: { label: 'Earn 10 magic kills as Walter', stat: 'magicKills', goal: 10 }, trigger: 'magic',
    options: {
      power: option('Severing Edge', 'Magic hits deal 12% more damage.', { kind: 'damage', multiplier: 1.12 }),
      utility: option('Smaller Sacrifice', 'A landed magic hit restores 2% of your maximum health.', { kind: 'heal', amount: .02 }),
    },
  },
};

export const signatureFor = (hero: HeroId) => SIGNATURES[hero];
export const signatureFeatId = (hero: HeroId) => `h_signature_${hero}`;
