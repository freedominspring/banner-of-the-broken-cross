import { CHAPTER_THREE_SOURCE } from './data/chapter-three-source';
import type { StoryActor, StoryBeat, StoryScene, StoryRewardItem } from './campaign-story';

const SPEAKERS: Record<number, string | string[]> = {
  606: 'Natalie', 607: 'Ship-wrecked Soul', 608: 'Natalie', 609: 'Ship-wrecked Soul',
  610: ['Natalie', 'Ship-wrecked Soul'], 611: 'Ship-wrecked Soul', 612: ['Natalie', 'Natalie', 'Ship-wrecked Soul'],
  620: 'The young machinist', 621: 'Natalie', 622: 'The older woman', 623: 'Natalie', 625: 'The young machinist', 627: 'Natalie',
  630: 'Natalie', 631: 'Bard-prophet', 633: 'Natalie', 634: 'Bard-prophet', 635: 'Wayward Prince',
  639: 'King Charles', 642: 'King Charles', 644: 'King Charles', 646: 'King Charles', 647: 'Natalie', 648: 'Bard-prophet',
  649: "The King's adviser", 650: "The King's adviser", 651: 'King Charles',
  654: 'Wayward Prince', 655: 'Bard-prophet', 656: 'Wayward Prince', 657: 'Bard-prophet', 658: 'Wayward Prince', 659: 'Bard-prophet', 660: 'Wayward Prince',
  671: 'Natalie', 672: 'Christian', 673: 'Natalie', 674: 'Christian', 675: 'Natalie', 676: 'Christian', 677: 'Natalie', 678: 'Christian', 679: 'Natalie',
};
/** Keep quotation marks and all surrounding whitespace: concatenating source
 * parts reconstructs the exact Word paragraph, including empty P652. */
export function chapterThreeBeats(first: number, last: number): StoryBeat[] {
  return CHAPTER_THREE_SOURCE.filter(p => p.p >= first && p.p <= last).flatMap(p => {
    const speakers = SPEAKERS[p.p], parts: { text: string; speaker: string }[] = [];
    let end = 0, quote = 0;
    if (speakers) for (const match of p.text.matchAll(/[“"]([^”"]+)[”"]/g)) {
      if (match.index! > end) parts.push({ text: p.text.slice(end, match.index), speaker: 'Narrator' });
      parts.push({ text: match[0], speaker: Array.isArray(speakers) ? speakers[quote] ?? speakers.at(-1)! : speakers });
      quote++; end = match.index! + match[0].length;
    }
    if (end < p.text.length || !parts.length) parts.push({ text: p.text.slice(end), speaker: 'Narrator' });
    return parts.map((part, index) => ({ id: `book1-p${p.p}-${index}`, ...part, source: { book: 1, chapter: 3, paragraph: p.p, part: index } }));
  });
}
const actor = (id: string, name: string, x: number, z: number): StoryActor => ({ id, name, x, z, yaw: Math.PI, anim: 'idle', armed: false });
const visit = (id: string, text: string, area: string, x: number, z: number, action?: string, concealed = false): StoryBeat => ({ id, speaker: 'Narrator', text, visit: { area, x, z, radius: 2.6, concealed }, action });
const sequence = (id: string, text: string, kind: string): StoryBeat => ({ id, speaker: 'Narrator', text, sequence: kind });
const fade = (id: string, text: string) => sequence(`${id}-fade`, text, 'm3-black');
export type MissionThreeScene = StoryScene & { inventoryKit: readonly (StoryRewardItem & { acquiredAtBeat?: number; equip?: 'body'|'feet'|'hands'|'attunement'|'relic1'|'relic2' })[]; playerArmed: false; weaponProvenance: string };
const scene = (id: string, zone: string, hero: StoryScene['hero'], spawn: [number, number], actors: StoryActor[], beats: StoryBeat[]): MissionThreeScene => ({
  id, zone, hero, spawn, yaw: 0, actors, beats, playerArmed: false,
  weaponProvenance: hero === 'natalie' ? 'Portable Lothen beneath her coat; no blade until the optional factory maintenance rack.' : 'The Bard’s sheathed sword remains sheathed during the private conversation.',
  inventoryKit: hero === 'natalie' ? [
    { id: 'natalie-work-coat', name: 'Natalie’s work coat', slot: 'body', affixes: [] },
    { id: 'natalie-quiet-shoes', name: 'Natalie’s quiet shoes', slot: 'feet', affixes: [] },
    { id: 'natalie-reading-wraps', name: 'Natalie’s reading wraps', slot: 'hands', affixes: [] },
    { id: 'portable-lothen', name: 'Natalie’s portable Lothen', slot: 'relic', equip: 'relic2', affixes: [], essential: true, acquiredAtBeat: 0 },
    ...(zone === 'm3-procession' ? [{ id: 'm3-blue-light-witness', name: 'Blue Light · first witnessed at the Orthodox hymn', slot: 'relic' as const, affixes: [], essential: true, acquiredAtBeat: beats.findIndex(b=>b.sequence==='m3-blue-light') }] : []),
  ] : [
    { id: 'bard-travel-robe', name: 'The Bard’s travel robe', slot: 'body', affixes: [] },
    { id: 'bard-travel-boots', name: 'The Bard’s travel boots', slot: 'feet', affixes: [] },
    { id: 'bard-sheathed-sword', name: 'The Bard’s sheathed sword', slot: 'attunement', affixes: [], essential: true },
  ],
});
const circle = () => [actor('basement_machinist', 'The young machinist', -5, 18), actor('basement_elder', 'The older woman', 5, 20), actor('basement_youth', 'A reader', -8, 24), actor('basement_friend', 'Another reader', 8, 24), { ...actor('lothen', 'The dormant Lothen', 0, 18), lit: false }];
const patrons = () => [actor('tavern_seamstress', 'The seamstress', -16, 12), actor('tavern_drunk', 'A patron', 15, 9), actor('merchant', 'A merchant', -16, -10), actor('tavern_watchman', 'A watchman', 14, -15)];
const council = () => [actor('bard', 'Bard-prophet', -6, 23), actor('king_charles', 'King Charles', 0, 35), actor('councilor', "The King's adviser", 8, 31), actor('english_lord', 'The English lord', 15, 23), actor('egyptian_queen', 'The Egyptian queen', -18, 14), actor('arabian_king', 'The Arabian king', 18, 14)];

export const MISSION_THREE_ROUTE: readonly MissionThreeScene[] = [
  scene('m3-ship-helm', 'm3-ship-upper', 'natalie', [0, -38], [], [
    ...chapterThreeBeats(603, 604), visit('m3-helm', 'The wheel turns without a hand. Natalie walks the stern gallery and watches the flashes beyond the rail.', 'the self-steering helm', 0, -28),
    visit('m3-rigging', 'A loose fastening strikes the mast. Steady the line before following the deck toward the bow.', 'the mast fastening', -10, 0, 'm3-rigging'),
    sequence('m3-rigging-work', 'Natalie braces the loose fastening and secures the line.', 'm3-deck-repair'),
    visit('m3-bow', 'A dark hood is visible beyond the forward hatch. Natalie chooses to approach.', 'the forward deck', 0, 35), fade('m3-helm', 'The thunder gathers; the bow comes into view.'),
  ]),
  scene('m3-ship-bow', 'm3-ship-upper', 'natalie', [0, 28], [actor('shipwrecked_soul', 'Ship-wrecked Soul', 0, 44)], [
    ...chapterThreeBeats(605, 612), sequence('m3-spray', 'His outline becomes sea spray. Lightning strikes sound timber.', 'm3-soul-spray'), ...chapterThreeBeats(613, 614),
    visit('m3-hatch', 'Natalie searches for an explanation rather than a promise.', 'the lower-deck hatch', 8, 18), fade('m3-bow', 'The open hatch leads below the storm-lit deck.'),
  ]),
  scene('m3-ship-lower', 'm3-ship-lower', 'natalie', [0, -38], [], [
    ...chapterThreeBeats(615, 615), visit('m3-cabins', 'Cabins open onto an empty passage. No traveler answers Natalie.', 'the silent cabin passage', -14, -3),
    visit('m3-bilge', 'Water rolls beneath the service grating. Open the drain and leave the passage clear.', 'the bilge wheel', 14, 20),
    { ...sequence('m3-bilge-drain', 'The service wheel turns; water recedes below the grating.', 'm3-bilge-drain'), action: 'm3-bilge' },
    visit('m3-hold-stair', 'The last shadows lie below the cargo stair.', 'the stair into the hold', 0, 40), fade('m3-lower', 'A lamp sways over the cargo stair.'),
  ]),
  scene('m3-ship-hold', 'm3-ship-hold', 'natalie', [0, -30], [], [
    visit('m3-empty-hold', 'Only rope, salt and unclaimed cargo remain. Neither side of the hold offers proof of the man’s purpose.', 'the cargo hold crosswalk', 0, 15),
    { id: 'm3-hold-choice', speaker: 'Narrator', text: 'Two separate cargo lockers remain dry. Searching one costs the last quiet interval before the sea rises.', choice: { prompt: 'Choose one optional discovery, or return immediately.', options: [
      { id: 'soundings', title: 'Sounding notebook', description: 'Read an unsigned account; earn a focus accessory.', beats: [visit('m3-soundings', 'An unsigned notebook measures currents but names no owner. Accurate measurements do not settle the question of trust.', 'the western chart locker', -14, 24), { id: 'm3-soundings-item', speaker: 'Narrator', text: 'Natalie keeps the notebook’s plain clasp.', rewardItem: { id: 'm3-sounding-clasp', name: 'Sounding Notebook Clasp', slot: 'relic', affixes: [{ id: 'resGain', v: .06 }] } }] },
      { id: 'lashings', title: 'Spare lashings', description: 'Secure shifting cargo; earn a protective accessory.', beats: [visit('m3-lashings', 'A spare cord secures the shifting load. Natalie can act without deciding what the vanished man deserves.', 'the eastern cargo locker', 14, 24, 'm3-lashings'), { id: 'm3-lashings-item', speaker: 'Narrator', text: 'She keeps a salt-worn cord.', rewardItem: { id: 'm3-salt-cord', name: 'Salt-worn Cord', slot: 'relic', affixes: [{ id: 'hpMul', v: .06 }] } }] },
      { id: 'leave', title: 'Leave both', description: 'Carry no token of this unexplained ship.', beats: [{ id: 'm3-leave-hold', speaker: 'Narrator', text: 'Natalie leaves the lockers closed.' }] },
    ] } }, visit('m3-return-ship', 'The ship offers no deliberate doorway. Waking carries Natalie home.', 'the return stair', 0, -30), fade('m3-hold', 'Salt remains on her hands as the ship disappears.'),
  ]),
  scene('m3-research-quarter', 'm3-research-quarter', 'natalie', [0, -84], [actor('dominion_guard', 'An inspection guard', 9, -22), actor('basement_friend', 'A hungry friend', -19, -68)], [
    ...chapterThreeBeats(616, 617), visit('m3-kit', 'Natalie checks the portable Lothen beneath her coat. Hold guard and interact to toggle its veil. Attacking breaks concealment; blue service lamps restore charge.', 'the sheltered service entrance', -24, -62, 'm3-lothen-on'),
    visit('m3-map', 'Recover a banned map from the western storage loft. Nothing is written about the man on the ship.', 'the storage-loft map', -58, 28, 'm3-map', true),
    visit('m3-diary', 'A half-burned travel diary survived in the drainage archive. Keep its surrounding pages together.', 'the drainage archive diary', 52, 38, 'm3-diary', true),
    visit('m3-office-route', 'The factory record office lies beyond the service roofs and loading court.', 'the factory approach', 0, 82), fade('m3-quarter', 'Another shift ends. Another record must be retrieved.'),
  ]),
  scene('m3-factory-retrieval', 'm3-factory', 'natalie', [0, -84], [actor('dominion_guard', 'A factory inspector', 8, -18), actor('dominion_guard', 'A record-office guard', -17, 64)], [
    visit('m3-factory-kit', 'The Lothen is ready beneath her coat. Three reports and the office ledger must reach the basement.', 'the blue-lit drain shelter', -32, -62, 'm3-lothen-on'),
    { id: 'm3-retrieval-route', speaker: 'Narrator', text: 'The official record has two approaches.', choice: { prompt: 'Choose the retrieval route.', options: [
      { id: 'roof', title: 'Service roofs', description: 'Cross the elevated service walk under concealment.', beats: [visit('m3-roof-walk', 'Cross the service roof while the inspector is looking toward the yard.', 'the elevated service walk', -55, 3, 'm3-roof', true)] },
      { id: 'drain', title: 'Occupied drains', description: 'Take a plain service knife and defend yourself against Dominion minions.', beats: [{ ...visit('m3-drain-entry', 'A plain service knife lies on the maintenance rack. Natalie takes it before entering the occupied drainage court. Use light cuts, guard and dodge; Blue Light has not yet answered her.', 'the maintenance rack before the occupied drain', 51, -25, 'm3-service-knife'), rewardItem: { id: 'm3-service-knife', name: 'Plain factory service knife', slot: 'attunement', affixes: [], essential: true } }, { id: 'm3-drain-fight', speaker: 'Narrator', text: 'The minions close the service passage.', encounter: { area: 'the occupied factory drainage court', enemies: [['orc_grunt', 48, -15], ['orc_grunt', 56, -8], ['orc_spearman', 43, -3]] } }] },
    ] } },
    visit('m3-report-ontario', 'Recover the Ontario report. The censor’s vocabulary does not erase the lightning or salt.', 'the western report cabinet', -43, 38, 'm3-report-ontario', true),
    visit('m3-report-overseas', 'Recover the Scotland and Brazil witness records.', 'the eastern record alcove', 44, 48, 'm3-report-overseas', true),
    visit('m3-report-newyork', 'Recover the New York report from the upper sorting office.', 'the sorting-office report', -30, 70, 'm3-report-newyork', true),
    visit('m3-ledger', 'Take the factory ledger without changing its entries. Natalie will compare records, not invent an answer.', 'the factory ledger desk', 0, 77, 'm3-ledger', true),
    visit('m3-factory-exit', 'The archive is still a prison. Leave by the service passage with the pages intact.', 'the basement service exit', 55, 78), fade('m3-factory', 'Days become months of reading.'),
  ]),
  scene('m3-research-cot', 'm3-research-room', 'natalie', [0, -9], [], [
    ...chapterThreeBeats(618, 619), sequence('m3-months', 'Maps disagree. Dates repeat. The monthly whisper never becomes a command; its familiarity remains troubling.', 'm3-research-months'),
    visit('m3-reports-bundle', 'Gather the three reports and the stolen ledger for the reading circle.', 'the bundled records', -8, 5), fade('m3-cot', 'Natalie descends to the abandoned basement.'),
  ]),
  scene('m3-basement', 'm3-basement', 'natalie', [0, -26], circle(), [
    visit('m3-reading-table', 'Place the salvaged reports beside the dormant Lothen.', 'the reading table', 0, 14, 'm3-lothen-off'), ...chapterThreeBeats(620, 623),
    sequence('m3-copy-context', 'The diary, its sentence and the surrounding page are copied together.', 'm3-copy-page'), ...chapterThreeBeats(624, 627),
    visit('m3-basement-exit', 'The group leaves with context intact and without a command to obey.', 'the basement stair', 0, -26), fade('m3-basement', 'The exhausted reader closes her eyes.'),
  ]),
  scene('m3-tavern', 'm3-tavern', 'natalie', [0, -23], [actor('bard', 'Bard-prophet', -10, 20), actor('wayward', 'Wayward Prince', 0, -28), ...patrons()], [
    ...chapterThreeBeats(628, 629), visit('m3-bard-table', 'Music, tankards and conversation fill the room. Natalie approaches the quiet observer.', 'Bard’s corner', -7, 18), ...chapterThreeBeats(630, 634),
    sequence('m3-toast', 'The Prince enters and lifts his tankard to the room.', 'm3-wayward-toast'), ...chapterThreeBeats(635, 636), visit('m3-tavern-door', 'Bard leads Natalie toward the castle through a city that still lives.', 'the tavern door', 0, -29), fade('m3-tavern', 'Warm voices give way to footsteps on cobblestone.'),
  ]),
  scene('m3-castlewalk', 'm3-london', 'natalie', [0, -108], [actor('bard', 'Bard-prophet', -3, -104), actor('gate_soldier', 'The castle guard', 8, 97), actor('baker', 'A baker', -49, -54), actor('onion_seller', 'An onion seller', 47, -14), actor('roofer', 'A roofer', -51, 31)], [
    ...chapterThreeBeats(637, 637), visit('m3-market-walk', 'Follow the cobbled market street toward the castle hill.', 'the market crossing', 0, -18),
    visit('m3-castle-gate', 'The guard recognizes Bard and opens the ordinary gate. No trial of violence is demanded here.', 'the castle gate', 0, 94), ...chapterThreeBeats(638, 638), fade('m3-castlewalk', 'They ascend into the council hall.'),
  ]),
  scene('m3-council', 'm3-castle-hall', 'natalie', [0, -37], council(), [
    visit('m3-council-mark', 'Approach the assembly as another witness from the Dominion.', 'the assembly floor', 0, 18), ...chapterThreeBeats(639, 645),
    sequence('m3-king-dream', 'The King’s hand closes and opens against the throne. His certainty does not quiet his body.', 'm3-king-dream'), ...chapterThreeBeats(646, 648),
    sequence('m3-invocation', 'The adviser produces a page that was already prepared.', 'm3-adviser-page'), ...chapterThreeBeats(649, 652), fade('m3-council', 'The assembly disperses. Two men remain with the added invocation.'),
  ]),
  scene('m3-private-doubt', 'm3-castle-study', 'bard', [-3, -8], [actor('wayward', 'Wayward Prince', 5, 2)], [
    ...chapterThreeBeats(653, 660), sequence('m3-fold-page', 'Bard folds the invocation without resolving his doubt.', 'm3-fold-invocation'), fade('m3-private', 'The burden passes into silence. Natalie is again the witness.'),
  ]),
  scene('m3-witness', 'm3-castle-corridors', 'natalie', [0, -55], [actor('christian', 'Christian', 17, 36), actor('gate_soldier', 'A corridor guard', 22, 40)], [
    ...chapterThreeBeats(661, 662), visit('m3-memory', 'Remember the shape of a warning without turning it into a command.', 'the gallery of testimony', -29, -20, 'm3-memory'), ...chapterThreeBeats(663, 663),
    visit('m3-shadow', 'From the passage shadow, Natalie notices another laborer’s bearing.', 'the shadow before the eastern passage', 10, 28), ...chapterThreeBeats(664, 665),
    visit('m3-corridor-exit', 'She chooses the public street while there is still daylight.', 'the daylight stair', 0, 56), fade('m3-witness', 'Daylight opens below the castle hill.'),
  ]),
  scene('m3-procession', 'm3-procession', 'natalie', [-9, -82], [actor('medieval_mother', 'A woman offering a candle', -2, -26), actor('medieval_child', 'A whispering child', 4, -22), actor('mourner', 'An old worshiper', 7, -18), actor('refugee_worker', 'A worshiper', -6, -16), actor('christian', 'Christian', 22, -2)], [
    ...chapterThreeBeats(666, 667), visit('m3-voluntary-candle', 'The offered candle can be accepted or passed by. Walking onward requires neither a profession nor a payment.', 'the open procession street', 0, -26), ...chapterThreeBeats(668, 669),
    sequence('m3-blue', 'Blue light gathers at Natalie’s open hand, then dims as she draws her sleeve over it.', 'm3-blue-light'),
    visit('m3-hymn-walk', 'Follow the hymn toward sunset. Hold guard to steady the open hand; the light remains a question.', 'the chapel-side square', 0, 55, 'm3-blue-breathe'), fade('m3-procession', 'The candles reach the evening square.'),
  ]),
  scene('m3-fire-approach', 'm3-fire-square', 'natalie', [-18, -31], [actor('christian', 'Christian', 9, 13), actor('mourner', 'A departing worshiper', -17, 23), actor('medieval_mother', 'A departing mother', 22, 22)], [
    ...chapterThreeBeats(670, 670), sequence('m3-crowd', 'The last worshipers leave space around the public fire. Both travelers still have an open way out.', 'm3-crowd-thins'),
    visit('m3-fire-mark', 'Approach the fire at the pace you choose.', 'the western side of the public fire', -7, 10), fade('m3-fire-approach', 'The fire settles between two people from home.'),
  ]),
  scene('m3-first-meeting', 'm3-fire-square', 'natalie', [-7, 10], [actor('christian', 'Christian', 7, 10)], [
    ...chapterThreeBeats(671, 673), sequence('m3-brands', 'They expose the burned lines and compare their injuries.', 'm3-compare-brands'), ...chapterThreeBeats(674, 680),
    fade('m3-ending', 'Two tired people remain beside the fire. The next conversation belongs to another chapter.'),
  ]),
];
