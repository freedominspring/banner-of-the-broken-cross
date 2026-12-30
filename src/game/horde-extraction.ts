import { extractionCommissionSlots } from './meta/commissions';
import type { Slot } from './meta/loot';
import type { Sim } from './sim';

export type HordeExtractionRound = 5 | 10;
export type HordeExtractionMilestone = { round: HordeExtractionRound; slot: Slot; rarity: 'uncommon' | 'rare' };
export type HordeExtractionChoice = {
  choices: readonly HordeExtractionMilestone[];
  extract: (slot?: Slot) => boolean;
};

export function hordeExtractionOffer(sim: Sim): readonly HordeExtractionMilestone[] {
  const claimed = sim.extractionMilestoneClaimed;
  if (!claimed || !sim.extractOpen || sim.phase !== 'intermission') return [];
  const waves = sim.stats.roundsSurvived;
  const round = ([10, 5] as const).find(candidate => waves >= candidate && !claimed(candidate));
  if (!round) return [];
  const rarity = round === 10 ? 'rare' : 'uncommon';
  return extractionCommissionSlots.map(slot => ({ round, slot, rarity }));
}

export function extractAtBronzeDoors(sim: Sim) {
  if (!sim.extractOpen || sim.phase !== 'intermission') return;
  const choices = hordeExtractionOffer(sim), cleared = sim.stats.roundsSurvived;
  const extract = (slot?: Slot) => {
    if (!sim.extractOpen || sim.phase !== 'intermission' || sim.stats.roundsSurvived !== cleared || sim.outcome) return false;
    const milestone = slot ? hordeExtractionOffer(sim).find(offer => offer.slot === slot) : undefined;
    if (slot && !milestone) return false;
    sim.extractionMilestone = milestone;
    sim.finish('extracted');
    return true;
  };
  if (choices.length && sim.onExtractionChoice) sim.onExtractionChoice({ choices, extract });
  else extract(choices[0]?.slot);
}
