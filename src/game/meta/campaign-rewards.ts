import type { HeroId } from '../data/heroes';
import { CAMPAIGN_DIFFICULTIES, type CampaignDifficulty } from '../campaign';
import type { Profile } from './save';
import { grantCharacterXp } from './progression';
import type { Banked } from './rewards';
import type { Item } from './loot';
import { campaignInventory, grantCampaignItem, creditCharacterSilver } from './mode-inventory';

export const campaignCompletionGold = (difficulty: CampaignDifficulty) => Math.round(100 * CAMPAIGN_DIFFICULTIES[difficulty].rewards);

export interface CampaignXpReceipt { key: string; hero: HeroId; label: string; xp: number; valor: number; rankUps: number; masteryUps: number; replay: boolean; silver: number }
export type CampaignBanked = Omit<Banked, 'leaderboard'> & { leaderboard?: never; heroXp: Partial<Record<HeroId, number>>; silverAdvanced: number };

/** Run-local Valor, not a new persistent currency. Replayed objectives retain
 * the existing 25% reward rule. Kills already pay through Sim.killEnemy. */
export function campaignObjectiveValor(xp: number, replay = false) {
  return Number.isFinite(xp) && xp > 0 ? Math.max(1, Math.round(xp * 2 * (replay ? .25 : 1))) : 0;
}

/** One ledger per attempt; profile receipts survive death/reload and reduce
 * replayed actions without creating a second character progression system. */
export class CampaignRewards {
  readonly receipts: CampaignXpReceipt[] = [];
  private seen = new Set<string>();
  private checkpointXp: Partial<Record<HeroId, number>> = {};
  private advancedSilver: Partial<Record<HeroId, number>> = {};
  private banked?: CampaignBanked;
  constructor(readonly profile: Profile, readonly training = false, readonly difficulty: CampaignDifficulty = 'pilgrim', readonly mission?: number) {}
  award(key: string, hero: HeroId, label: string, amount: number, milestone = true): CampaignXpReceipt | null {
    const id = `${hero}:${key}`;
    if (this.training || this.seen.has(id) || !Number.isFinite(amount) || amount <= 0) return null;
    this.seen.add(id);
    const campaign = this.profile.campaign ??= { completed: [] }, rewarded = campaign.rewarded ??= [];
    const replay = milestone && rewarded.includes(id);
    const gain = grantCharacterXp(this.profile, hero, Math.max(1, Math.round(amount * CAMPAIGN_DIFFICULTIES[this.difficulty].rewards * (replay ? 0.25 : 1))));
    let silver = 0;
    if (milestone && !replay) {
      rewarded.push(id);
      // Bring forward part of the existing 12% attempt payout. Round against
      // cumulative eligible XP so short story beats still fund the first shop.
      const previous = this.advancedSilver[hero] ?? 0;
      const earned = this.checkpointXp[hero] = (this.checkpointXp[hero] ?? 0) + gain.xp;
      const advance = Math.floor(earned * .08);
      if (advance > previous && creditCharacterSilver(this.profile, hero, advance - previous, 'campaign')) {
        silver = advance - previous;
        this.advancedSilver[hero] = advance;
      }
    }
    const receipt = { key, hero, label, ...gain, valor: milestone ? campaignObjectiveValor(amount, replay) : 0, replay, silver };
    this.receipts.push(receipt); return receipt;
  }
  finish(hero: HeroId, completed: boolean, pack: Item[], salvaged: number, extracted = completed): CampaignBanked {
    if (this.banked) return this.banked;
    const p = this.profile, xp = this.receipts.reduce((n, r) => n + r.xp, 0), rankUps = this.receipts.reduce((n, r) => n + r.rankUps, 0);
    const masteryUps = this.receipts.filter(r => r.hero === hero).reduce((n, r) => n + r.masteryUps, 0);
    const heroXp: Partial<Record<HeroId, number>> = {};
    for (const r of this.receipts) heroXp[r.hero] = (heroXp[r.hero] ?? 0) + r.xp;
    const completionSilver = completed && !this.training ? Math.round(60 * CAMPAIGN_DIFFICULTIES[this.difficulty].rewards) : 0;
    let silver = completionSilver;
    let gold = 0;
    // Demo completions still earn attempt Silver. Only a full chapter
    // extraction can claim the permanent profile Gold for this difficulty.
    if (completed && extracted && !this.training && this.mission !== undefined) {
      const campaign = p.campaign ??= { completed: [] };
      const recorded = campaign.rewarded ??= [];
      const key = (difficulty: CampaignDifficulty) => `completion-gold:${this.mission}:${difficulty}`;
      const alreadyPaid = Math.max(0, ...(Object.keys(CAMPAIGN_DIFFICULTIES) as CampaignDifficulty[])
        .filter(difficulty => recorded.includes(key(difficulty))).map(campaignCompletionGold));
      gold = Math.max(0, campaignCompletionGold(this.difficulty) - alreadyPaid);
      if (gold) { recorded.push(key(this.difficulty)); p.silver += gold; }
    }
    // Campaign does not create transferable Battle-Dust from story possessions.
    const dust = 0;
    if (completionSilver) creditCharacterSilver(p, hero, completionSilver, 'campaign');
    const silverAdvanced = Object.values(this.advancedSilver).reduce((sum, amount) => sum + amount, 0);
    if (!this.training) for (const [id, amount] of Object.entries(heroXp)) {
      const recipient = id as HeroId;
      const purse = Math.floor(amount * .12);
      silver += purse;
      creditCharacterSilver(p, recipient, purse - (this.advancedSilver[recipient] ?? 0), 'campaign');
    }
    const stored: Item[] = [];
    if (!this.training) for (const it of pack) {
      const owner = it.owner ?? hero, story = campaignInventory(p, owner);
      if (grantCampaignItem(p, owner, it, story.point ?? { mission: it.campaign?.mission ?? 1, scene: 0, beat: 0 })) stored.push(it);
    }
    if (!this.training) p.lastRun = { xp, silver, rankUps, masteryUps, items: stored.map(i => i.uid) };
    // No Horde record bonus, leaderboard, round stats, recruitment proxy or
    // second XP grant. XP was already autosaved at the moment it was earned.
    return this.banked = { xp, silver, gold, dust, rankUps, rank: p.rank, masteryUps, mastery: p.heroes[hero].level, heroXp, silverAdvanced, record: { rounds: 0, xp: 0, silver: 0 }, items: stored, skins: [], sold: 0, challenges: [], recruited: [] };
  }
}
