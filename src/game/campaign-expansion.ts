import type { StoryActor, StoryBeat, StoryScene, StoryRewardItem } from './campaign-story';
import type { CampaignCellId } from './campaign-cells';
import { MISSION_TWO_PLANS } from './mission-two-world';

export interface Discovery { id: string; name: string; text: string; x: number; z: number }
export const CAMPAIGN_DISCOVERIES: Record<CampaignCellId, Discovery[]> = {
  ...Object.fromEntries(Object.keys(MISSION_TWO_PLANS).map(id => [id, []])) as unknown as Record<CampaignCellId, Discovery[]>,
  'dream-room': [],
  storm: [],
  tavern: [
    { id: 'kitchen', name: 'The last loaf', text: 'The cook has saved a loaf for the watchmen leaving at dawn.', x: -26, z: 10 },
    { id: 'garden', name: 'Rain garden', text: 'A small garden survives behind the city wall. London has not yet learned the name of its coming war.', x: -32, z: 58 },
    { id: 'carter', name: 'The carter’s ledger', text: 'Two routes are crossed out in red. The third still leads north.', x: 25, z: 3 },
  ],
  alley: [
    { id: 'workshop', name: 'The cooper’s tools', text: 'The unfinished barrel has been abandoned in a hurry.', x: -24, z: 40 },
    { id: 'quay', name: 'River reflection', text: 'Red lightning shivers in water beneath a cloudless patch of sky.', x: 24, z: 73 },
    { id: 'lantern', name: 'The unlit lantern', text: 'The watch has left its last lantern for a traveler who has not arrived.', x: -30, z: 96 },
  ],
  'camp-barracks': [
    { id: 'names', name: 'Names beneath numbers', text: 'Someone has scratched real names under the numbered pegs.', x: -10, z: 114 },
    { id: 'wash', name: 'A shared cup', text: 'A clean cup passes quietly between workers. Small freedoms remain.', x: -25, z: 121 },
    { id: 'train', name: 'The distant train', text: 'The windows hold exhausted faces, not a view of freedom.', x: 28, z: 155 },
  ],
  hillside: [
    { id: 'olive', name: 'Olive shade', text: 'For once, a voice carries without a loudspeaker or a threat.', x: -61, z: 196 },
    { id: 'flowers', name: 'Lilies in the wind', text: 'Christian kneels beside flowers untouched by furnace ash.', x: 60, z: 215 },
    { id: 'sea', name: 'Every shore', text: 'The sea reaches farther than any wall he has known.', x: 26, z: 253 },
  ],
  council: [
    { id: 'maps', name: 'Unfinished maps', text: 'Beyond every surveyed shore there is still space left blank.', x: -29, z: 95 },
    { id: 'chair', name: 'The empty chair', text: 'Ruth’s chair has not been removed. No proposal can repair its absence.', x: 12, z: 93 },
    { id: 'archive', name: 'Uncopied objections', text: 'A scribe has left a margin wide enough for doubt.', x: 30, z: 119 },
  ],
  ontario: [
    { id: 'rail', name: 'Worn rail', text: 'Every sleeper was laid by someone forbidden to choose a destination.', x: -52, z: 146 },
    { id: 'stone', name: 'Unfinished face', text: 'The monument needs hands, not a human face.', x: 10, z: 145 },
    { id: 'water', name: 'Water ration', text: 'Someone has scratched an extra mark onto the ration measure for the weakest workers.', x: 42, z: 181 },
  ],
  basement: [
    { id: 'fragment', name: 'A surviving sentence', text: 'A fragment escaped the pulp blades. Natalie wraps it against the damp.', x: 26, z: 229 },
    { id: 'names', name: 'A hidden address', text: 'Four names have been replaced by routes. There is no list for the searchers to take.', x: -27, z: 182 },
    { id: 'drain', name: 'The sound below', text: 'Beyond the drain, running water sounds almost like a distant shore.', x: 12, z: 141 },
  ],
};

const visit = (id: string, text: string, area: string, x: number, z: number, action?: string, party = false, concealed = false): StoryBeat => ({ id, speaker: 'Narrator', text, visit: { area, x, z, radius: 2.3, party, concealed }, action });
const fight = (id: string, text: string, x: number, z: number, count = 3): StoryBeat => ({ id, speaker: 'Narrator', text, encounter: { area: text, enemies: Array.from({ length: count }, (_, i) => [i % 2 ? 'masked_servant' : 'hooded_servant', x + (i % 2) * 2, z + Math.floor(i / 2) * 2]) } });
const actor = (id: string, name: string, sprite: string, x: number, z: number): StoryActor => ({ id, name, sprite, x, z, yaw: Math.PI, anim: 'idle' });
const rewardVisit = (id: string, text: string, area: string, x: number, z: number, rewardItem: StoryRewardItem): StoryBeat => ({ ...visit(id, text, area, x, z), xp: 36, rewardItem });
const choice = (id: string, prompt: string, options: NonNullable<StoryBeat['choice']>['options']): StoryBeat => ({ id, speaker: 'Narrator', text: prompt, choice: { prompt, options } });

/** Additions are explicitly authored connective gameplay. Original beats are
 * copied in order, never rewritten or removed, including the complete sonnet. */
export function expandMissionScene(source: StoryScene): StoryScene {
  const scene: StoryScene = { ...source, actors: source.actors.map(a => ({ ...a })), beats: [] };
  const before: Record<number, StoryBeat[]> = {}, after: Record<number, StoryBeat[]> = {};
  const insert = (needle: string, beats: StoryBeat[], placement: 'before' | 'after' = 'before') => {
    const index = source.beats.findIndex(b => b.text.includes(needle));
    if (index < 0) throw new Error(`Missing expansion anchor in ${source.id}: ${needle}`);
    (placement === 'before' ? before : after)[index] = beats;
  };
  if (source.zone === 'tavern') {
    scene.actors.push(actor('cook', 'The cook', 'tavern_seamstress', -26, 5), actor('carter', 'The carter', 'tavern_watchman', 23, 24), actor('stablehand', 'The stable hand', 'tavern_drunk', 17, 52));
    insert('The room is alive', [
      visit('kitchen-shutter', 'Before the performance, the cook asks the traveler to secure a shutter in the kitchen. The back rooms smell of bread, damp wool and woodsmoke.', 'the kitchen shutter', -25, 2),
      visit('north-ledger', 'A carter spreads the north-road ledger beside the sacks. The missing deliveries are marked against the same fields where merchants saw red lightning.', 'the carters’ route ledger', 25, 6),
      visit('well-water', 'Carry a fresh cup from the covered well to the seamstress. Her husband leaves at dawn; tonight there is still time for this ordinary kindness.', 'the covered well', 0, 25),
      visit('stable-clasp', 'Beyond the well an open arch leads to a larger stable lane and walled garden. Retrieve the singer’s clasp from the stable hand before returning inside.', 'the stable lane beyond the courtyard', 17, 55),
      choice('tavern-choice', 'There is time for one favor before the performance. Choosing one route forgoes the other reward this attempt; replay the mission to take the other path.', [
        { id: 'seamstress', title: 'Help the seamstress · Mended Traveler’s Wrap', description: 'Return her dropped needle-case from the rain garden. Forgo the carter’s keepsake.', beats: [rewardVisit('needle-case', 'Find the needle-case sheltered beneath the garden bench. The seamstress repays the kindness with a mended wrap.', 'the garden needle-case', -31, 58, { id: 'mended-wrap', name: 'Mended Traveler’s Wrap', slot: 'body', affixes: [{ id: 'hpMul', v: 0.06 }] })] },
        { id: 'carter', title: 'Help the carter · North-Road Token', description: 'Recover his lost route marker from the stable stores. Forgo the mended wrap.', beats: [rewardVisit('route-marker', 'The carter’s route marker lies in the stable stores. He leaves a north-road token in the singer’s palm.', 'the stable stores', 34, 57, { id: 'north-token', name: 'North-Road Token', slot: 'relic', affixes: [{ id: 'resGain', v: 0.06 }] })] },
      ]),
      visit('return-performance', 'Return through the courtyard to the hearth. The tavern quiets as the old singer tests a string.', 'the performance space beside the hearth', -10, 4),
    ]);
  } else if (source.zone === 'alley') {
    insert('Thomas searches', [
      visit('market-route', 'Thomas follows at a respectful distance. A row of shuttered stalls leads away from the wall; a delivery cart blocks no road, but its owner is nowhere to be seen.', 'the shuttered market cart', 24, 38, 'party-follow'),
      fight('market-search', 'Drive the lurking servants away from the deserted market lane.', 23, 44, 2),
      visit('river-landing', 'The watch lanterns continue toward the quay. Cross the river arch and check the landing before returning to Thomas’s questions.', 'the river landing', 18, 69),
      visit('canal-lantern', 'The quay opens into a long canal approach. A dropped watch lantern still burns at the far end. Recover it before the rain puts it out.', 'the lantern yard beyond the quay', -27, 96),
      fight('canal-search', 'The far arch gives the servants one last route to the travelers. Hold the lantern yard.', -17, 91, 3),
      visit('return-thomas', 'Thomas waits by the old wall. He has questions the rain has not washed away.', 'Thomas by the city wall', 4, 44, 'party-stop'),
    ]);
  } else if (source.zone === 'camp-barracks') {
    insert('Exhaustion carries', [
      visit('wash-hands', 'The wash-house lies beyond the bunkroom. Christian rinses his hands but leaves a trace of charcoal beneath the glove: proof the forbidden poem existed.', 'the wash-house basin', -23, 123),
      visit('work-gloves', 'A worker has dropped his wrapped gloves in the inspection square. Recover them before the overseer counts the line.', 'the gloves beside the inspection line', 10, 127),
      visit('rail-court', 'Beyond the inspection square, a marshalling court opens around the waiting train. The workers need a ration satchel left near the rail.', 'the ration satchel in the rail court', 24, 153),
      fight('rail-shadows', 'Two servants search the empty loading bay. Keep them away from the waiting workers.', 15, 150, 2),
      visit('carry-rations', 'Return the satchel to Tomas. No speech announces the act; he simply makes room on the bench.', 'Tomas at the barracks bench', 8, 113),
      visit('return-bunk', 'The shift pauses beneath a red lamp. Christian returns through the clear barracks doorway, exhausted enough for the bell to become thunder.', 'Christian’s bunk', 0, 114),
    ]);
  } else if (source.zone === 'hillside') {
    scene.actors.push(actor('water-bearer', 'A traveler with an empty cup', 'disciple_mary', -53, 194), actor('late-listener', 'A weary listener', 'disciple_andrew', 52, 213));
    insert('He climbs toward', [
      visit('olive-water', 'An olive walk bends around the western slope. Fill a traveler’s cup at the spring before joining the gathering.', 'the spring in the western olive walk', -57, 194),
      visit('eastern-listener', 'An eastern terrace offers a gentler way uphill for a weary listener. Walk the terrace and show the open path to the gathering.', 'the eastern listening terrace', 54, 214),
    ]);
    insert('The vision fades', [visit('quiet-overlook', 'After the words have settled, Christian walks beyond the gathering to the coastal overlook. Nothing here has been built to frighten him.', 'the coastal overlook beyond the hill', 0, 252)]);
  } else if (source.zone === 'council') {
    scene.actors.push(actor('archive-scribe', 'The archive scribe', 'councilor', -25, 117));
    insert('1010 AD', [
      visit('copy-map', 'Before the assembly settles, compare the known shore maps in the western gallery. Blank paper is not evidence of an empty world.', 'the western destination maps', -29, 84),
      visit('archive-record', 'The map gallery opens onto a broad archive court. Carry the copied objections back with the proposed spell: the record must keep both.', 'the archive scribe’s open record', -24, 119),
      visit('council-return', 'Return to the chamber. Rulers and witnesses gather around the same question, without sharing the same answer.', 'the council chamber', 0, 88),
    ]);
    const end = source.beats.length - 1;
    after[end] = [visit('cloister-warning', 'Only after the vote, a guard calls from the outer cloister: lesser shadows have slipped from a damaged containment passage. Keep them outside the chamber.', 'the outer cloister warning', 27, 96), fight('cloister-shadows', 'Protect the outer passage while the scribes secure the record.', 22, 99, 3), visit('archive-seal', 'Seal the copied record in the archive court. The decision remains dangerous; this skirmish has not solved it.', 'the sealed archive chest', 24, 121)];
  } else if (source.zone === 'ontario') {
    insert('The scaffold groans', [
      visit('check-ropes', 'Christian judges the weight before anyone lifts. The depot has a replacement rope; the worn one must not take another worker’s hands with it.', 'the replacement rope at the rail depot', -35, 139),
      fight('depot-servants', 'Servants have strayed into the abandoned rail spur. Clear a narrow path back to the crew.', -52, 145, 3),
      visit('water-valve', 'The northern pumping yard stretches beyond the stone stores. Open the water valve before carrying the rope back to Tomas.', 'the water valve in the pumping yard', 32, 182),
      choice('works-choice', 'The work bell allows one detour. Both tasks matter, but only one can be finished before the next haul.', [
        { id: 'gloves', title: 'Recover worker gloves · Ropekeeper’s Gloves', description: 'Search the pumping stores for a safer pair. Forgo the charcoal keepsake.', beats: [rewardVisit('worker-gloves', 'Recover the reinforced gloves from the pumping stores before returning to the crew.', 'the pumping-store gloves', -33, 185, { id: 'rope-gloves', name: 'Ropekeeper’s Gloves', slot: 'hands', affixes: [{ id: 'meleeDmg', v: 0.06 }] })] },
        { id: 'charcoal', title: 'Preserve the poem · Charcoal Witness', description: 'Save the charcoal fragment at the rail spur. Forgo the reinforced gloves.', beats: [rewardVisit('save-charcoal', 'Hide the charcoal fragment beneath the nail. A sentence can survive without its paper.', 'the charcoal fragment on the rail spur', -52, 157, { id: 'charcoal-witness', name: 'Charcoal Witness', slot: 'relic', affixes: [{ id: 'magicDmg', v: 0.06 }], essential: true })] },
      ]),
      fight('pump-search', 'Hold the pumping yard long enough to recover the work supplies.', 22, 176, 3),
      visit('rope-return', 'Bring the sound rope to the scaffold. Christian cannot dismantle the camp, but he can refuse to let a weaker man fall.', 'Tomas and the rope team', -3, 123),
    ]);
    insert('The slab shifts', [visit('brace-slab', 'Catch the trailing line and brace the shifting slab. Tomas needs a shoulder, not a speech.', 'the trailing rope below the scaffold', 4, 123, 'brace-slab')]);
    insert('Release it.', [
      { speaker: 'Dominion guard', text: 'You were ordered to release it.' },
      { speaker: 'Christian', text: 'It would have broken.' },
      { speaker: 'Dominion guard', text: 'The stone?' },
    ]);
    after[source.beats.length - 1] = [visit('stone-relief', 'Take the lighter end of the next load while Tomas takes the heavier one. Guide it to the stone-cutters’ yard, then join the dusk line.', 'the stone-cutters’ delivery mark', 0, 155), visit('dusk-platform', 'The train waits at the western depot. Christian carries one forbidden line in memory. Far away, Natalie carries hers on paper.', 'the dusk rail platform', -51, 130),
      { id: 'another-night-in-the-storm', speaker: 'Narrator', text: 'On another night, after the day’s labor, Christian dreams of the Storm again. This is not the peaceful hillside. Farther out in the waves he sees the red-haired woman with green eyes. Neither dreamer yet knows the other’s name.', vision: 'natalie' }];
  } else if (source.zone === 'basement') {
    scene.spawn = [-10, 225];
    scene.yaw = Math.PI;
    const positions: [number, number][] = [[-12, 224], [-8, 224], [-12, 222], [-8, 222]];
    scene.actors.forEach((a, i) => { if (i < 4) [a.x, a.z] = positions[i]; else if (a.id === 'lothen') { a.x = -10; a.z = 225; } });
    scene.actors.push(actor('patrol-factory', 'Factory searcher', 'dominion_guard', 14, 222), actor('patrol-street', 'Street searcher', 'dominion_guard', -11, 203));
    before[0] = [
      visit('pulp-fragments', 'Before the gathering, Natalie works the sorting annex. She removes metal bindings as ordered, but saves three fragments before the books enter the pulp blades.', 'the forbidden fragments at the sorting bench', -22, 228),
      visit('lothen-carry', 'Take the hand-sized Lothen from its cloth wrapping. Its failing light hides those inside the pale circle. Stay together; shelter in blue-lit recesses to recover its charge. Hold Block and press Interact to switch it on or off.', 'the Lothen’s wrapping beside the service door', -10, 222, 'lothen-carry'),
      visit('supply-recess', 'Lead all four friends into the blue-lit service recess. The inner light steadies here. The concealment does not protect anyone who wanders outside its circle.', 'the service recess with all four friends', -27, 212, undefined, true, true),
      visit('street-crossing', 'Beyond the sorting annex, the ruined street opens beside a checkpoint. Move together past the searching red lens; exposed friends make suspicion rise.', 'the checkpoint’s shadowed western approach', -25, 202, undefined, true, true),
      visit('service-stores', 'Use the store rooms rather than the watched stair. Lead the friends through the eastern service passage to a second sheltered recess.', 'the old store-room shelter', 25, 175, undefined, true, true),
      fight('store-search', 'An isolated search party blocks the service passage. Repel it, then let the Lothen recover in shelter.', 23, 163, 2),
      visit('boiler-recess', 'Bring the friends around the boiler and regroup in its blue-lit lee. Let the field steady before entering the reading room.', 'the boiler-side shelter', -26, 175, undefined, true, true),
      choice('natalie-choice', 'Before the reading, choose what to recover from the abandoned rooms. The group cannot risk searching both routes tonight.', [
        { id: 'pages', title: 'Save the manuscript cover · Surviving Manuscript', description: 'Search the dry drain shelf. Forgo the machinist’s lens.', beats: [rewardVisit('manuscript-cover', 'Recover the surviving manuscript cover from above the drain. Keep its origin in memory even if the item is later sold.', 'the dry drain shelf', 12, 142, { id: 'surviving-manuscript', name: 'Surviving Manuscript', slot: 'relic', affixes: [{ id: 'magicDmg', v: 0.07 }], essential: true })] },
        { id: 'lens', title: 'Recover the spare lens · Machinist’s Lens', description: 'Search the old stores. Forgo the manuscript cover.', beats: [rewardVisit('spare-lens', 'The machinist finds an old lens in the service stores and entrusts it to Natalie.', 'the service-store lens', 27, 182, { id: 'machinist-lens', name: 'Machinist’s Lens', slot: 'attunement', affixes: [{ id: 'resGain', v: 0.07 }] })] },
      ]),
    ];
    insert('Natalie sets the Lothen', [visit('place-lothen', 'Set the Lothen on the reading crate and wait for all four friends to gather. Here the story’s words, not another battle, become the center of the room.', 'the reading crate with all four friends', 0, 166, 'lothen-place', true)]);
    // Move the existing short clash outside the poem itself; it already precedes the reading.
    insert('No one proclaims', [visit('scatter-friends', 'Collect the pages. Lead the friends to the street stair; each will take a separate route home. Natalie remains until the last has gone.', 'the separate-route stair landing', 0, 187, 'party-dismiss', true)]);
  }
  source.beats.forEach((beat, i) => scene.beats.push(...(before[i] ?? []), { ...beat, id: `original-${i}` }, ...(after[i] ?? [])));
  return scene;
}
