import type { HeroId } from '../data/heroes';
import { CampaignRewards } from './campaign-rewards';
import type { CampaignDifficulty } from '../campaign';
import type { Item } from './loot';
import { saveProfile, type Profile } from './save';
import { creditCharacterSilver, grantCampaignItem, campaignInventory, acceptHordePickup, modeInventories, type StoryPoint } from './mode-inventory';

interface RecipientOptions {
  profile?: Profile;
  training?: boolean;
  save?: (profile: Profile) => void;
  onSilverCredited?: (profile: Profile, hero: HeroId, amount: number) => void;
  campaign?: { missionId: number; killIndex: () => number; point?: () => StoryPoint };
  /** Parent places rejected drops back in the world; never redirect to P1. */
  onRejectedLoot?: (item: Item, profile: Profile) => void;
}

/** Run-local canonical objects, including people who have left the party.
 * Re-loading a join picker must not replace an object with delayed earnings. */
export class RewardRecipients {
  readonly profilesById = new Map<string, Profile>();
  readonly rejectedLoot: { item: Item; profile: Profile }[] = [];
  private campaignById = new Map<string, CampaignRewards>();
  private campaignDifficulty: CampaignDifficulty = 'pilgrim';
  private save: (profile: Profile) => void;
  constructor(private options: RecipientOptions) {
    this.save = options.save ?? saveProfile;
    if (options.profile) this.register(options.profile);
  }
  register(profile: Profile): Profile {
    const retained = this.profilesById.get(profile.profileId);
    if (retained) return retained;
    this.profilesById.set(profile.profileId, profile);
    return profile;
  }
  campaignRewards(profile: Profile): CampaignRewards {
    const retained = this.register(profile);
    let rewards = this.campaignById.get(retained.profileId);
    if (!rewards) { rewards = new CampaignRewards(retained, this.options.training, this.campaignDifficulty); this.campaignById.set(retained.profileId, rewards); }
    return rewards;
  }
  retainCampaignRewards(profile: Profile, rewards: CampaignRewards) {
    this.campaignDifficulty = rewards.difficulty;
    this.campaignById.set(this.register(profile).profileId, rewards);
  }
  onSilverDrop = (earnedHero: HeroId, amount: number, _slot: number, profileId?: string | null): void => {
    if (this.options.training) return;
    const recipient = profileId ? this.profilesById.get(profileId) : this.options.profile;
    if (!recipient) return;
    const campaign = this.options.campaign;
    if (!creditCharacterSilver(recipient, earnedHero, amount, campaign ? 'campaign' : 'horde')) return;
    // CampaignSim already awards the host, including hits carrying its explicit
    // profile ID. Only a guest needs a second ledger for that guest's XP.
    if (profileId && campaign && recipient !== this.options.profile) this.campaignRewards(recipient).award(
      `mission-${campaign.missionId}:p2-kill:${campaign.killIndex()}`, earnedHero, 'Enemy defeated', 4, false);
    this.save(recipient);
    this.options.onSilverCredited?.(recipient, earnedHero, amount);
  };
  onLootDrop = (item: Item, _slot: number, profileId?: string | null): boolean => {
    if (this.options.training || !profileId) return false;
    const recipient = this.profilesById.get(profileId);
    if (recipient) {
      const hero = item.owner ?? item.hero;
      if (!hero) { this.rejectedLoot.push({ item, profile: recipient }); this.options.onRejectedLoot?.(item, recipient); return true; }
      const campaign = this.options.campaign;
      let accepted = false;
      if (campaign) accepted = grantCampaignItem(recipient, hero, item, campaign.point?.() ?? campaignInventory(recipient, hero).point ?? { mission: campaign.missionId, scene: 0, beat: 0 });
      else if (modeInventories(recipient).horde[hero]) accepted = acceptHordePickup(recipient, hero, item);
      else if (!item.campaign && !recipient.stash.some(it => it.uid === item.uid)) { recipient.stash.push(item); accepted = true; }
      if (accepted) this.save(recipient);
      else { this.rejectedLoot.push({ item, profile: recipient }); this.options.onRejectedLoot?.(item, recipient); }
    }
    // Tokens are registered before the companion is exposed. An unknown token
    // must never redirect somebody else's gear into P1's banked pack.
    return true;
  };
}
