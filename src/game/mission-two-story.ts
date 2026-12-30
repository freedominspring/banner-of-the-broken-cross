import { CHAPTER_TWO_SOURCE } from './data/chapter-two-source';
import type { StoryActor, StoryBeat, StoryScene } from './campaign-story';

const actor = (id: string, name: string, x: number, z: number, armed = false): StoryActor => ({ id, name, x, z, y: 0, yaw: Math.PI, anim: 'idle', armed });
const visit = (id: string, text: string, area: string, x: number, z: number, action?: string): StoryBeat => ({ id, speaker: 'Narrator', text, visit: { area, x, z, radius: 3 }, action });
const SPEAKERS: Record<number, string | string[]> = {
  542: 'Wayward Prince', 543: 'Wayward Prince', 545: 'Bard-prophet', 548: 'Bard-prophet', 549: 'Bard-prophet',
  555: 'Christian', 557: ['Wayward Prince', 'Wayward Prince', 'Christian'], 559: 'Wayward Prince', 560: 'Bard-prophet',
  562: 'Wayward Prince', 563: 'Wayward Prince', 564: 'Christian', 565: 'Wayward Prince', 566: 'Christian', 567: 'Wayward Prince',
  568: 'Christian', 569: 'Wayward Prince', 570: 'Christian', 571: 'Wayward Prince', 572: 'Christian', 574: 'Wayward Prince', 575: 'Christian', 576: 'Wayward Prince',
  578: 'Wayward Prince', 579: 'Christian', 580: 'Wayward Prince', 583: 'Wayward Prince', 584: 'Christian', 585: 'Wayward Prince',
  588: 'Christian', 589: 'Wayward Prince', 590: 'Christian', 591: 'Wayward Prince', 592: 'The widow', 593: 'Wayward Prince', 594: 'Christian', 595: 'Wayward Prince', 596: 'Christian', 597: 'Wayward Prince',
};
/** Exact text, including the narration around quotations. Every quoted line
 * receives its own speaker/beat; source tests reconstruct each paragraph. */
export function chapterTwoBeats(first: number, last: number): StoryBeat[] {
  return CHAPTER_TWO_SOURCE.filter(p => p.p >= first && p.p <= last).flatMap(p => {
    const speakers = SPEAKERS[p.p];
    const parts: { text: string; speaker: string }[] = [];
    if (!speakers) parts.push({ text: p.text, speaker: 'Narrator' });
    else {
      let end = 0, quote = 0;
      for (const match of p.text.matchAll(/[“"]([^”"]+)[”"]/g)) {
        if (match.index! > end) parts.push({ text: p.text.slice(end, match.index), speaker: 'Narrator' });
        parts.push({ text: match[1], speaker: Array.isArray(speakers) ? speakers[quote] ?? speakers[speakers.length - 1] : speakers });
        quote++; end = match.index! + match[0].length;
      }
      if (end < p.text.length) parts.push({ text: p.text.slice(end), speaker: 'Narrator' });
    }
    return parts.filter(part => part.text.trim()).map((part, index) => ({ id: `book1-p${p.p}-${index}`, ...part, source: { book: 1, chapter: 2, paragraph: p.p, part: index } }));
  });
}
const councilCast = () => [actor('egyptian_queen', 'The Egyptian queen', -9, 75), actor('arabian_king', 'The Arabian king', -4, 75), actor('english_lord', 'The English lord', 5, 75), actor('king_charles', 'King Charles', 13, 82), actor('councilor', 'A councilor', 0, 84), actor('wayward', 'Wayward Prince', -10, 86, true), actor('bard', 'Bard-prophet', 7, 86)];
const scene = (id: string, zone: string, hero: StoryScene['hero'], spawn: [number, number], actors: StoryActor[], beats: StoryBeat[]): StoryScene => ({ id, zone, hero, spawn, yaw: 0, actors, beats });
const sequence = (id: string, title: string, kind: string): StoryBeat => ({ id, speaker: 'Narrator', text: title, sequence: kind });

export const MISSION_TWO_ROUTE: readonly StoryScene[] = [
  scene('m2-ontario', 'ontario', 'christian', [0, 120], [actor('tomas', 'Tomas', -4, 126), actor('dominion_guard', 'Dominion guard', 9, 124), actor('magisterium_priest', 'Magisterium preacher', 14, 120)], [
    ...chapterTwoBeats(532, 534), visit('m2-load', 'Another load, another count. Christian looks beyond the tower toward land he has never been permitted to cross.', 'the waiting load at the depot', -34, 139), ...chapterTwoBeats(535, 536), visit('m2-dusk', 'The memories follow him back to his bunk. Far away, another dreamer is discovering what freedom looks like.', 'the dusk departure', -51, 130),
  ]),
  scene('m2-modern-street', 'm2-modern-city', 'natalie', [0, -25], [actor('modern_parent', 'A mother', -7, 4), actor('modern_child', 'A child', -5, 7), actor('modern_shopper', 'A shopper', 10, 18), actor('modern_driver', 'A driver', -13, -4)], [
    ...chapterTwoBeats(537, 537), visit('m2-clear-sky', 'Natalie walks under a clear sky. No inspection siren interrupts the laughter ahead.', 'the open street and shop windows', 0, 8), visit('m2-cafe-door', 'The bright street is almost too much to bear. Beyond the glass door, someone is laughing over a cup of coffee.', 'the coffee shop entrance', 0, 35),
  ]),
  scene('m2-coffee-shop', 'm2-coffee-shop', 'natalie', [0, -12], [actor('cafe_server', 'The server', -7, 4), actor('cafe_barista', 'The barista', 8, 9), actor('modern_shopper', 'A customer', -8, -3), actor('modern_parent', 'A parent', 7, -4)], [
    ...chapterTwoBeats(538, 539), visit('m2-cafe-window', 'Natalie takes a quiet place beside the window. Ordinary conversation continues around her without anyone lowering their voice.', 'the window table', -9, 3), sequence('m2-cafe-flood', 'A cup trembles. Water slips under the window. The familiar city breaks into the shoreless Storm.', 'cafe-flood'), ...chapterTwoBeats(540, 540),
  ]),
  scene('m2-dominion-waking', 'camp-barracks', 'natalie', [0, 113.5], [], [visit('m2-natalie-wake', 'The smog is back. Natalie stands beside the narrow window, holding the memory of people who were not afraid to speak.', 'the bedroom window', 4.35, 113.5)]),
  scene('m2-council', 'council', 'bard', [0, 88], councilCast().filter(a => a.id !== 'bard'), [...chapterTwoBeats(541, 550)]),
  scene('m2-divided-crown', 'm2-dream-room', 'christian', [0, 0], [actor('crowned_child', 'The child beneath the divided crown', 0, 8)], [
    sequence('m2-crown-vision', 'The candle goes out. A child sits under a crown whose two halves do not belong together.', 'crown-vision'), ...chapterTwoBeats(551, 552),
  ]),
  scene('m2-arrival', 'council', 'christian', [0, 87], councilCast(), [
    sequence('m2-fire-arrival', 'Fire opens above the council floor. Water follows the falling stranger and smothers his burning shoulders.', 'fire-arrival'), ...chapterTwoBeats(553, 557),
    ...chapterTwoBeats(558, 558), sequence('m2-sword-intervention', 'The councilor lunges. Wayward Prince catches the blade and puts his body between the stranger and the sword.', 'sword-intervention'), ...chapterTwoBeats(559, 561),
  ]),
  scene('m2-smaller-chamber', 'm2-guest-room', 'christian', [-2, -2], [actor('wayward', 'Wayward Prince', 2, 1), { ...actor('sparrow', 'A sparrow', -12, 7), groundOffset: 2.2 }], [
    sequence('m2-water-cup', 'The Prince fills a cup before he asks his questions.', 'water-cup'), ...chapterTwoBeats(562, 573), ...chapterTwoBeats(574, 576), sequence('m2-share-apple', 'Christian cuts the apple in half and offers one half back. The Prince accepts.', 'share-apple'), ...chapterTwoBeats(577, 586), visit('m2-city-gate', 'Beyond the window the scorched fields are turning green. The Prince offers a plain cloak and leads Christian toward the city.', 'the chamber door', 0, -12),
  ]),
  scene('m2-living-london', 'm2-medieval-city', 'christian', [0, -45], [actor('wayward', 'Wayward Prince', -2, -42), actor('roofer', 'A roofer', -15, -14), actor('baker', 'The baker', 16, 2), actor('onion_seller', 'The onion seller', -15, 23), actor('medieval_child', 'A boy with a hoop', 3, 18), actor('medieval_mother', 'His mother', 7, 22)], [
    ...chapterTwoBeats(587, 587), visit('m2-roofers', 'A roofer measures a sound beam while another worker waits below. No siren tells either man when to lift.', 'the roofers’ lane', -10, -14), ...chapterTwoBeats(588, 591), sequence('m2-hoop-catch', 'The boy chases his hoop between the carts. His mother catches him with one practiced hand.', 'hoop-catch'), visit('m2-london-market', 'Christian passes sacks of flour and a basket of onions. The cookshop door stands open beyond the market.', 'the market and cookshop door', 0, 40),
  ]),
  scene('m2-cookshop', 'm2-cookshop', 'christian', [0, -12], [actor('wayward', 'Wayward Prince', 3, -2), actor('widow', 'The widow', -3, 2), actor('refugee_worker', 'A refugee', 9, -3), actor('gate_soldier', 'A soldier', -9, -3), actor('injured_scout', 'The scout', 9, -9)], [
    sequence('m2-stew', 'The widow serves from the same pot. When Christian begins to give back the bowl, she pushes it toward him.', 'serve-stew'), ...chapterTwoBeats(592, 597),
    { id: 'm2-scout-arrives', speaker: 'The scout', text: 'The old abbey is gathering soldiers again. They took the people from the granary. I saw someone on the wall directing them.' },
    { id: 'm2-hunt-offer', speaker: 'Wayward Prince', text: 'I will not replace one overseer with another. A scout has not returned, and something is gathering in the old abbey. If you come, come because you choose.' },
    { id: 'm2-hunt-accept', speaker: 'Christian', text: 'Then tell me who needs help—and give me something better than a work knife.' },
    visit('m2-south-gate', 'The Prince takes a plain blade from the gate stores. The wounded country lies beyond London, not in the library of Barbelo.', 'the south-gate road', 0, -12),
  ]),
  scene('m2-wounded-country', 'm2-marches', 'christian', [0, 5], [actor('wayward', 'Wayward Prince', -2, 8, true), actor('gate_soldier', 'The gate captain', 12, 14, true), actor('gate_medic', 'The medic', -12, 14), actor('injured_scout', 'The scout', 7, 23), actor('refugee_worker', 'A captive worker', -154, 164), actor('refugee_worker', 'Another captive', -148, 166), actor('refugee_vendor', 'The refugee trader', -165, 148), actor('ash_witch', 'The Ash Witch', 32, 599, true)], [
    sequence('m2-gate-lift', 'The scout marks the abbey. The soldiers lift the gate bar while Wayward checks Christian’s guard.', 'gate-lift'),
    { id: 'm2-hunt-region', speaker: 'Wayward Prince', text: 'The witch feeds her outer ward from the mill and quarry. Break one feed. Silence the village bell or the watchtower beacon, and we can reach her court. Choose the road; I will watch your flank.', hunt: true },
    { id: 'm2-witch-defeated', speaker: 'Christian', text: 'She is beaten—but the seal in her hand is still burning.' },
  ]),
  { ...scene('m2-witch-escape', 'm2-witch-passage', 'christian', [0, -15], [], [
    visit('m2-escape-seal', 'Alone in her collapsing passage, the defeated witch staggers toward her final personal seal. This route belongs to her, not to the men outside.', 'the witch’s personal seal', 0, 25),
    sequence('m2-barbelo-flight', 'The seal consumes itself. Beyond it stand mile-high shelves beneath an impossible sky. The witch flees into Barbelo; the passage closes behind her.', 'witch-escape'),
  ]), playerModel: 'ash_witch', viewpoint: 'antagonist' },
  scene('m2-memorial', 'm2-memorial', 'christian', [0, -25], [actor('wayward', 'Wayward Prince', -3, 1), actor('mourner', 'A mourner', 10, 6)], [
    visit('m2-return-road', 'The road home is open. The people they helped have reached the gate. Evening prayer has ended, but the names remain.', 'the memorial wall', -3, 4), sequence('m2-ruth', 'Wayward touches Ruth’s name, then withdraws his hand before the gesture becomes an invitation to comfort.', 'ruth-memorial'), ...chapterTwoBeats(598, 598),
  ]),
  scene('m2-clean-bed', 'm2-guest-room', 'christian', [0, -2], [], [visit('m2-rest', 'For once there is nothing he must carry and no command he must obey. Christian approaches a bed with clean linen.', 'the clean bed', -7, 3), ...chapterTwoBeats(599, 599), sequence('m2-dreamless-rest', 'No Storm follows him into sleep. For one night he is only a tired man allowed to rest.', 'dreamless-rest')]),
];
