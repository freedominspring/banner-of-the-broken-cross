import type { HeroId } from './data/heroes';
import type { RewardOwner } from './types';

export interface TallyRow {
  role: 'P1' | 'P2' | 'Ally' | 'Arena';
  hero?: HeroId;
  melee: number;
  ranged: number;
  magic: number;
  other: number;
}

/** Presentation only. Neither the player profile nor reward receipts are mutated here. */
export class BattleTally {
  private readonly rows = new Map<string, TallyRow>();

  join(owner?: RewardOwner) {
    const role = !owner ? 'Arena' : owner.companion < 0 ? 'P1' : owner.profileId ? 'P2' : 'Ally';
    // Ignore slot changes on rejoin, but separate two players of the same hero.
    const key = JSON.stringify([role, role === 'P2' ? owner?.profileId : null, owner?.hero]);
    let row = this.rows.get(key);
    if (!row) {
      row = { role, hero: owner?.hero, melee: 0, ranged: 0, magic: 0, other: 0 };
      this.rows.set(key, row);
    }
    return row;
  }

  record(owner: RewardOwner, source: string, playerTrap = false) {
    const row = this.join(source === 'other' && !playerTrap ? undefined : owner);
    const column = source === 'gun' ? 'ranged' : source === 'magic' ? 'magic' : source === 'melee' ? 'melee' : 'other';
    row[column]++;
  }

  snapshot(): TallyRow[] {
    const order = { P1: 0, P2: 1, Ally: 2, Arena: 3 };
    return Array.from(this.rows.values(), row => ({ ...row })).sort((a,b) => order[a.role] - order[b.role]);
  }
}
