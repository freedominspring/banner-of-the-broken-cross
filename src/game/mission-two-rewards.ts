import type { StoryRewardItem } from './campaign-story';

/** These actions occur inside the Hunt beat, outside the dialogue route. */
export const HUNT_REWARDS = {
  'granary-latch': { id: 'granary-latch', name: 'Ropekeeper’s Clasp', slot: 'attunement', affixes: [{ id: 'hpMul', v: .06 }] },
  'scout-cache': { id: 'scout-cache', name: 'Scout’s Edge', slot: 'attunement', affixes: [{ id: 'meleeDmg', v: .06 }] },
  'chapel-pages': { id: 'chapel-pages', name: 'Chapel Witness Manuscript', slot: 'attunement', affixes: [{ id: 'magicDmg', v: .06 }], essential: true },
} satisfies Record<string, StoryRewardItem>;

export function isHuntReward(id: string): id is keyof typeof HUNT_REWARDS {
  return Object.hasOwn(HUNT_REWARDS, id);
}
