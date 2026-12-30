import { HERO_IDS, type HeroId } from '../data/heroes';
import type { HeroProgress, Profile } from './save';

export const ATTRIBUTE_CHOICES = [
  { key: 'hp', name: 'Vitality', effect: '+8% base health' },
  { key: 'magic', name: 'Arcana', effect: '+10 Focus / +15 Radiance capacity' },
  { key: 'damage', name: 'Might', effect: '+5% damage' },
  { key: 'speed', name: 'Agility', effect: '+4% movement speed · faster melee startup and recovery through six points' },
] as const;
export type AttributeKey = typeof ATTRIBUTE_CHOICES[number]['key'];
export function retrainAttributes(hero: HeroProgress): number {
  let refund = 0;
  for (const { key } of ATTRIBUTE_CHOICES) {
    refund += hero.attributes[key];
    hero.attributes[key] = 0;
  }
  hero.attributePoints += refund;
  return refund;
}
export interface CharacterLevelChange {
  profileId: string; player: string; hero: HeroId;
  from: number; level: number; gained: number; remaining: number;
}
export interface ProfileLevelChange { player: string; from: number; level: number; gained: number }
export interface EndLevelReport { characters: CharacterLevelChange[]; profiles: ProfileLevelChange[] }
interface Entry { profile: Profile; player: string; rank: number; levels: Record<HeroId, number>; participants: Set<HeroId> }

/** Snapshot before any XP is awarded. Campaign receipts are already banked;
 * comparing levels counts every scene's hero without ever granting XP twice.
 * Retain disconnected co-op profiles and deduplicate a rejoin by profile id. */
export class EndLevelProgression {
  private entries = new Map<string, Entry>();
  register(profile: Profile, hero?: HeroId): void {
    let entry = this.entries.get(profile.profileId);
    if (!entry) {
      entry = { profile, player: `Player ${this.entries.size + 1}`, rank: profile.rank,
        levels: Object.fromEntries(HERO_IDS.map(id => [id, profile.heroes[id].level])) as Record<HeroId, number>, participants: new Set() };
      this.entries.set(profile.profileId, entry);
    }
    if (hero) entry.participants.add(hero);
  }
  profile(id: string): Profile | undefined { return this.entries.get(id)?.profile; }
  report(): EndLevelReport {
    const characters: CharacterLevelChange[] = [], profiles: ProfileLevelChange[] = [];
    for (const [profileId, e] of this.entries) {
      profiles.push({ player: e.player, from: e.rank, level: e.profile.rank, gained: Math.max(0, e.profile.rank - e.rank) });
      for (const hero of HERO_IDS) {
        const h = e.profile.heroes[hero], gained = Math.max(0, h.level - e.levels[hero]);
        if (gained || e.participants.has(hero)) characters.push({ profileId, player: e.player, hero, from: e.levels[hero], level: h.level, gained, remaining: h.attributePoints });
      }
    }
    return { characters, profiles };
  }
  pending(): CharacterLevelChange[] { return this.report().characters.filter(c => c.remaining > 0); }
  canContinue(): boolean { return this.pending().length === 0; }
  /** Persist each choice, rolling back if storage fails. Marks are deliberately
   * not compulsory: players may save them for a later skill or technique. */
  spend(profileId: string, hero: HeroId, key: AttributeKey, save: (profile: Profile) => void): boolean {
    if (!ATTRIBUTE_CHOICES.some(c => c.key === key) || !this.pending().some(c => c.profileId === profileId && c.hero === hero)) return false;
    const p = this.profile(profileId)!, h = p.heroes[hero];
    const points = h.attributePoints, value = h.attributes[key];
    h.attributePoints--; h.attributes[key]++;
    try { save(p); } catch (error) { h.attributePoints = points; h.attributes[key] = value; throw error; }
    return true;
  }
}

/** One audible chime per real level, not per XP receipt or unspent old point.
 * Profile levels have their own lower-pitched sound and visible count. */
export function levelUpSounds(report: EndLevelReport): string[] {
  return [...report.characters.flatMap(c => Array.from({ length: c.gained }, () => 'ui.levelUp')),
    ...report.profiles.flatMap(p => Array.from({ length: p.gained }, () => 'ui.profileLevelUp'))];
}
