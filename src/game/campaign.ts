import type { CampaignCheckpoint, Profile } from './meta/save';
import type { HeroId } from './data/heroes';
import { MISSION_TWO_ROUTE } from './mission-two-story';
import { MISSION_THREE_ROUTE } from './mission-three-story';

export interface CampaignMission {
  id: number;
  book: 1 | 2;
  chapter: number;
  title: string;
  developed: boolean;
}

/** The campaign map is deliberately content-aware: a chapter can be shown
 * before it is built, but it cannot be launched until its content is ready. */
const BOOK_ONE = [
  'A Demon from Our Past', "Christian's Arrival Through the Fire and the Flames", 'The Magic of the Storm',
  'A Reunion in Flesh and Blood', 'The Haze of Regret', 'The Prodigal Prince', 'Entering the Library of Barbelo',
  "Natalie and Christian's Adventure", 'A Tale of Two Lords', 'That Glorious Day of Judgment',
  'Christian and Natalie Raise Their Lights', 'The Journey of Jonah', 'The Death of a Sacred Heart',
  'The Mirror of the Dark Mother', 'The Flight from the Flames', "The Bright Prince's Arrival in Our World",
  'The Bard-prophet Awakens', 'The Voice Inside the Amulet', 'The Rising Incense of the Poem', 'The Mad Quest for the Crown',
  'The Prince Sings', 'The Tragic End in the Dark', 'The Light of the Lothen', 'A Sacred Homily', 'The King of Hell Rises',
  'The Prodigal Prince Rises', 'The Wisdom of the Bard-prophet', 'What Christian Saw Wide Awake in His Nightmare',
  'The Wayward Prince Sets Out', 'The Message of Father Kobby', 'The Blessing of the Sparrow', 'The Duel in the Library',
  'The Courage of the Bard-prophet', 'The Sword of the Father', 'A New Day for Natalie', 'What Night Was Like in London',
  'Put Not Your Trust in Earthly Armies', "Natalie's Prayer", 'The Plan of the Prince', 'The End of All Innocence',
] as const;
const BOOK_TWO = [
  'The Dreadful King Crowned', 'A Vigil in the Eternal City', 'A Celebration of Victory', 'The Fall of Natalie',
  'Natalie in the Eternal City', 'Christian in His Forced Delusion', 'A Walk Through the City', 'Aseel and Kayfa',
  'A Dream of Our World', "Christian's Weakness", 'The Stalker in the Night', "Natalie's Resistance",
  'The Rise of the World-Bender', "Walter's Mad Quest for Knowledge", 'The Flight Through the Library', 'The Music Box',
  'The House of Horrors', 'Ship-wrecked Soul Confronts the World-Bender', 'The Fellowship of Friends Deliberates',
  'The Voice in the Dark', 'Dreams and Memory', 'The Resolve of the Fellowship', 'The Battle in the Forest',
  'The Path of the Stone', 'Tales Told by a Stone', 'Whispering of an Eternal City', 'The Castle of Horrors',
  'The Lament of the Heroes', "Katherine's Wager", 'The Furnace Above the Heroes', "The Serpent's Slumber",
  'A New Reality', 'What Night Was Like at Home', 'The Ship Through the Stars', 'What Dinner Was Like with Katherine',
  'The Map Room', 'The Fellowship and Their Decision', 'Walter and the Priest', 'The Choice of Walter World-Bender',
  'The True Face of the Demon',
] as const;

export const CAMPAIGN_MISSIONS: readonly CampaignMission[] = [
  ...BOOK_ONE.map((title, i) => ({ id: i + 1, book: 1 as const, chapter: i + 1, title, developed: i < 3 })),
  ...BOOK_TWO.map((title, i) => ({ id: i + 41, book: 2 as const, chapter: i + 1, title, developed: false })),
];

export const CAMPAIGN_MISSION_ONE = {
  id: 1,
  title: 'The Storm of Worlds',
  subtitle: 'Prologue → Chapter One · A Demon from Our Past',
  initialHero: 'bard' as HeroId,
  stages: [
    { name: 'The Crooked Crown · Tavern', objective: 'Perform the old legend as the rain closes over London.', hero: 'bard' as HeroId },
    { name: 'The Rain-dark Alley', objective: 'Walk with Thomas and answer what the Storm revealed.', hero: 'bard' as HeroId },
    { name: 'Ontario · Christian’s Room', objective: 'See what remains of Christian’s private life beneath the Dominion.', hero: 'christian' as HeroId },
    { name: 'The Hillside Beyond the Sea', objective: 'Hear the Teacher’s words inside Christian’s dream.', hero: 'christian' as HeroId },
    { name: 'The Council of 1010', objective: 'Hear the council decide where the bound spirit will be sent.', hero: 'bard' as HeroId },
    { name: 'Ontario · Furnace and Monument', objective: 'Share Christian’s burden at the labor camp.', hero: 'christian' as HeroId },
    { name: 'New York · The Basement Reading', objective: 'Stay with Natalie and the hidden circle beneath the city.', hero: 'natalie' as HeroId },
  ],
} as const;

export const CAMPAIGN_MISSION_TWO = {
  id: 2, title: "Christian’s Arrival Through the Fire and the Flames", subtitle: 'Chapter Two · The Wounded Country', initialHero: 'christian' as HeroId,
  stages: MISSION_TWO_ROUTE.map(s => ({ name: s.id.replace(/^m2-/, '').replace(/-/g, ' '), objective: s.beats[0].text, hero: s.hero })),
};
export const CAMPAIGN_MISSION_THREE = {
  id: 3, title: 'The Magic of the Storm', subtitle: 'Chapter Three · Knowledge, Secrecy and Witness', initialHero: 'natalie' as HeroId,
  stages: MISSION_THREE_ROUTE.map(s => ({ name: s.id.replace(/^m3-/, '').replace(/-/g, ' '), objective: s.beats[0].text, hero: s.hero })),
};
export const campaignDefinition = (id?: number) => id === 1 ? CAMPAIGN_MISSION_ONE : id === 2 ? CAMPAIGN_MISSION_TWO : id === 3 ? CAMPAIGN_MISSION_THREE : null;
export type CampaignStartMode = 'beginning' | 'continue';
export const CAMPAIGN_DIFFICULTIES = {
  pilgrim: { label: 'Pilgrim', health: 1, damage: 1, rewards: 1 },
  warden: { label: 'Warden', health: 1.24, damage: 1.2, rewards: 1.2 },
  vigil: { label: 'Vigil', health: 1.48, damage: 1.4, rewards: 1.5 },
} as const;
export type CampaignDifficulty = keyof typeof CAMPAIGN_DIFFICULTIES;
export function campaignDifficulty(value: unknown): CampaignDifficulty {
  return value === 'warden' || value === 'vigil' ? value : 'pilgrim';
}
export function campaignCheckpoint(profile: Profile, id: number): CampaignCheckpoint | undefined {
  const definition = campaignDefinition(id), checkpoint = profile.campaign?.checkpoints?.[id];
  return definition && checkpoint && Number.isInteger(checkpoint.scene) && checkpoint.scene >= 0 && checkpoint.scene < definition.stages.length && Number.isInteger(checkpoint.beat) && checkpoint.beat >= 0 && checkpoint.beat <= 300 ? checkpoint : undefined;
}
export function missionIsUnlocked(profile: Profile, id: number) { return missionIsLaunchable(id) && (id === 1 || completedCampaign(profile).includes(id - 1) || completedCampaign(profile).includes(id)); }

export function missionIsLaunchable(id: number) {
  return CAMPAIGN_MISSIONS.find(m => m.id === id)?.developed === true;
}

export function completedCampaign(profile: Profile | null | undefined): number[] {
  return Array.isArray(profile?.campaign?.completed) ? profile!.campaign!.completed : [];
}

export function markCampaignComplete(profile: Profile, id: number) {
  const done = new Set(completedCampaign(profile)); done.add(id);
  profile.campaign = { ...profile.campaign, completed: [...done].sort((a, b) => a - b) };
  delete profile.campaign.checkpoints?.[id];
}
