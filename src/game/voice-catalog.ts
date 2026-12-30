/** Shared by runtime lookup and the offline dialogue inventory. Never normalize
 * subtitle text here: punctuation, quotation marks and whitespace are authored. */
const SPEAKERS: Readonly<Record<string, string>> = {
  narrator: 'narrator', narration: 'narrator', 'the narrator': 'narrator',
  "christian’s vision": 'narrator', "christian's vision": 'narrator',
  christian: 'christian', natalie: 'natalie',
  wayward: 'wayward', 'wayward prince': 'wayward', 'the wayward prince': 'wayward',
  bard: 'bard', 'bard-prophet': 'bard', 'the bard-prophet': 'bard',
  jesus: 'jesus', teacher: 'jesus', 'the teacher': 'jesus',
  'king charles': 'king_charles', king_charles: 'king_charles',
  'thomas eionling': 'thomas_eionling', thomas_eionling: 'thomas_eionling',
  // The Ontario worker, Brother Tomas and disciple Thomas are different people.
  tomas: 'ontario_tomas', 'ontario tomas': 'ontario_tomas', ontario_tomas: 'ontario_tomas',
  'brother tomas': 'brother_tomas', brother_tomas: 'brother_tomas',
  'disciple thomas': 'disciple_thomas', disciple_thomas: 'disciple_thomas',
  'ship-wrecked soul': 'shipwrecked_soul', shipwrecked_soul: 'shipwrecked_soul', ship_wrecked_soul: 'shipwrecked_soul',
  'egyptian queen': 'egyptian_queen', 'the egyptian queen': 'egyptian_queen', egyptian_queen: 'egyptian_queen',
  'english lord': 'english_lord', 'the english lord': 'english_lord', english_lord: 'english_lord',
  'arabian king': 'arabian_king', 'the arabian king': 'arabian_king', arabian_king: 'arabian_king',
  'dominion guard': 'dominion_guard', dominion_guard: 'dominion_guard',
  'magisterium preacher': 'magisterium_preacher', magisterium_preacher: 'magisterium_preacher',
  'a skeptical councilor': 'skeptical_councilor', skeptical_councilor: 'skeptical_councilor',
  "the king's adviser": 'kings_adviser', 'the king’s adviser': 'kings_adviser', kings_adviser: 'kings_adviser',
  'a watchman': 'watchman', watchman: 'watchman', 'a local': 'local', local: 'local',
  'a friend': 'friend', friend: 'friend', 'another friend': 'another_friend', another_friend: 'another_friend',
  'a teenager': 'teenager', teenager: 'teenager',
  'the machinist': 'machinist', machinist: 'machinist',
  'the young machinist': 'young_machinist', young_machinist: 'young_machinist',
  'the older woman': 'older_woman', older_woman: 'older_woman',
  'the scout': 'scout', scout: 'scout', 'the seamstress': 'seamstress', seamstress: 'seamstress',
  'the widow': 'widow', widow: 'widow',
  paimon: 'paimon', 'paimon imitating christian': 'paimon_imitating_christian',
  'paimon imitating natalie': 'paimon_imitating_natalie',
  orc_grunt: 'orc_grunt', 'orc grunt': 'orc_grunt',
  orc_spearman: 'orc_spearman', 'orc spearman': 'orc_spearman',
  orc_captain: 'orc_captain', 'orc captain': 'orc_captain',
};
const KNOWN_ACTOR_KEYS = new Set(Object.values(SPEAKERS));

function digest(text: string): string {
  let first = 0x811c9dc5, second = 0x9e3779b9;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    first = Math.imul(first ^ code, 0x01000193);
    second = Math.imul(second ^ code, 0x85ebca6b);
    second ^= second >>> 13;
  }
  return (first >>> 0).toString(16).padStart(8, '0') + (second >>> 0).toString(16).padStart(8, '0');
}

/** Explicit aliases only. Unknown labels retain a hash of their whole label so
 * two distinct roles cannot collapse merely because their slugs look alike. */
export function canonicalSpeaker(speaker: string | null | undefined): string {
  const label = (speaker ?? '').trim().toLowerCase();
  if (!label) return 'narrator';
  if (Object.hasOwn(SPEAKERS, label)) return SPEAKERS[label];
  if (KNOWN_ACTOR_KEYS.has(label)) return label;
  if (/^role_[a-z0-9_]+_[0-9a-f]{16}$/.test(label)) return label;
  return `role_${label.replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 48) || 'unnamed'}_${digest(label)}`;
}

/** Synchronous, platform-independent lookup key; not a security/hash assertion.
 * Offline metadata separately records SHA-256 and checks all key collisions. */
export function voiceTextKey(speaker: string | null | undefined, text: string): string {
  const actor = canonicalSpeaker(speaker);
  return `v1_${actor}_${digest(`${actor}\u0000${text}`)}`;
}

/** Author-approved audiobook pronunciation; synthesis only. Subtitle wording,
 * identity keys and exact-text SHA-256 continue to use the original spelling. */
export const LOTHEN_PRONUNCIATION = {
  id: 'author-approved-lothen-loathe-en', pattern: '\\bLothen\\b', flags: 'gi', replacement: 'loathe-en',
  authority: 'Author instruction, 2026-10-15; original audiobook Voice Cast.md pronunciation direction',
} as const;
export function voiceSynthesisText(text: string): string { return text.replace(/\bLothen\b/gi, LOTHEN_PRONUNCIATION.replacement); }

export interface VoiceManifestLine {
  path: string;
  text: string;
  speaker: string;
  duration: number;
  sha256?: string;
}
export interface VoiceManifest { version: 1; lines: Record<string, VoiceManifestLine> }

/** Newly authored combat speech, separate from the existing writing. Exported
 * so runtime integration can route these exact texts without copying them. */
export const ENEMY_VOICE_BARKS = [
  { id: 'orc-grunt-spot-01', speaker: 'orc_grunt', trigger: 'spot', text: 'There! By the shelves!' },
  { id: 'orc-grunt-spot-02', speaker: 'orc_grunt', trigger: 'spot', text: 'Found you, little wanderer!' },
  { id: 'orc-grunt-attack-01', speaker: 'orc_grunt', trigger: 'attack', text: 'Hold still and face me!' },
  { id: 'orc-grunt-attack-02', speaker: 'orc_grunt', trigger: 'attack', text: 'No more running!' },
  { id: 'orc-spearman-spot-01', speaker: 'orc_spearman', trigger: 'spot', text: 'Keep them in the passage!' },
  { id: 'orc-spearman-spot-02', speaker: 'orc_spearman', trigger: 'spot', text: 'You cannot hide behind those books!' },
  { id: 'orc-spearman-attack-01', speaker: 'orc_spearman', trigger: 'attack', text: 'Too close now!' },
  { id: 'orc-spearman-attack-02', speaker: 'orc_spearman', trigger: 'attack', text: 'Mind the point!' },
  { id: 'orc-captain-spot-01', speaker: 'orc_captain', trigger: 'spot', text: 'Spread out! Watch the stairs!' },
  { id: 'orc-captain-spot-02', speaker: 'orc_captain', trigger: 'spot', text: 'Close ranks. They are not getting through.' },
  { id: 'orc-captain-attack-01', speaker: 'orc_captain', trigger: 'attack', text: 'Forward! Give them no room!' },
  { id: 'orc-captain-attack-02', speaker: 'orc_captain', trigger: 'attack', text: 'Drive them back!' },
] as const;
