import type { CampaignSim } from './campaign-sim';
import type { StoryActor } from './campaign-story';
import { findObjectiveRoute, type ObjectivePoint } from './objectives';

export type NpcCue = { name: string; seconds: number; anim: 'idle' | 'interact' | 'repair' | 'reach' | 'talk' | 'pour' | 'offer' | 'knead' | 'measure' | 'ladle' | 'write' | 'injured' | 'sit' | 'mourn' | 'direct'; offset?: [number, number]; mark?: [number, number]; yaw?: number };
export type NpcRoutine = { role: string; cues: readonly NpcCue[] };
const cue = (name: string, seconds: number, anim: NpcCue['anim'] = 'idle', offset?: [number, number], yaw?: number): NpcCue => ({ name, seconds, anim, offset, yaw });
const route = (name: string, mark: [number, number], seconds = 3, anim: NpcCue['anim'] = 'idle'): NpcCue => ({ name, mark, seconds, anim });
const routine = (role: string, ...cues: NpcCue[]): NpcRoutine => ({ role, cues });

/** Scene-local jobs and blocking, never a wall-clock/MMO day-night schedule.
 * Every cue uses existing Blender skeletal actions; sacred scenes stay quiet.
 * Relative marks start at the actor's authored position, not the player. */
export function npcRoutine(zone: string, actor: StoryActor): NpcRoutine {
  const id = actor.id;
  if (zone.startsWith('m3-')) {
    if (id === 'shipwrecked_soul') return routine('Offer accurate knowledge and demand secrecy', cue('watch the lightning beyond the bow', 6), cue('incline the hooded head', 4, 'talk'), cue('turn back toward the sea', 5, 'idle', undefined, Math.PI / 2));
    if (id === 'councilor') return routine('Keep the prepared invocation ready', cue('conceal the page in a sleeve', 5), cue('check the already written words', 4, 'interact'), cue('wait beside the throne', 6));
    if (id === 'king_charles') return routine('Carry certainty and bodily unease', cue('listen beside the throne', 6), cue('close a hand against the chair', 4, 'reach'), cue('turn toward the delegates', 5, 'talk'));
    if (id === 'dominion_guard') return routine('Inspect the record-service lanes', cue('count the loaded carts', 4, 'interact'), cue('patrol toward the storage lane', 8, 'idle', [8, 9]), cue('inspect the roof approach', 4, 'idle', undefined, -Math.PI / 2), cue('return to the checkpoint', 8, 'idle', [0, 0]));
    if (id === 'lothen') return routine('Remain dormant beside the copied reports', cue('unlit reading instrument', 8));
    if (id === 'basement_machinist') return routine('Compare dates and copy their context', cue('trace the report dates', 5, 'interact'), cue('copy the surrounding page', 7, 'write'), cue('compare the copied sheet', 4, 'offer'));
    if (id === 'basement_elder') return routine('Question the censor’s record', cue('trace the censor’s line', 5, 'interact'), cue('listen to Natalie', 6), cue('inspect the copied context', 5, 'write'));
    if (id.startsWith('basement_')) return routine('Keep the reading circle’s records', cue('sort the pages', 5, 'interact'), cue('make a careful copy', 6, 'write'), cue('make room for a reader', 4, 'idle', [.6, .5]), cue('return to the page', 4, 'idle', [0, 0]));
    if (zone === 'm3-procession') {
      if (id === 'christian') return routine('Remain at the edge of unfamiliar worship', cue('listen from the side street', 7), cue('hold hands without an assigned task', 5, 'reach'), cue('make space for the hymn', 6, 'idle', [0, 2]));
      if (id === 'medieval_mother') return routine('Offer a candle without requiring an answer', cue('walk with the hymn', 7, 'idle', [0, 4]), cue('offer a candle freely', 5, 'offer'), cue('leave room for a stranger', 5, 'idle', [1, 7]), cue('wait for the next verse', 5, 'idle', [0, 0]));
      return routine(id === 'medieval_child' ? 'Whisper and follow the imperfect hymn' : 'Walk freely with candles and icons', cue('take a few processional steps', 8, 'idle', [0, 5]), cue(id === 'mourner' ? 'lose the tune and find it again' : 'listen to the next verse', 5, 'talk'), cue('walk beside the neighbours', 8, 'idle', [1, 9]), cue('wait at the crossing', 6, 'idle', [0, 0]));
    }
    if (id === 'bard') return routine('Guide Natalie while retaining his doubt', cue('watch the next passage', 5), cue('take the next cobbled turn', 6, 'idle', [0, 5]), cue('wait for Natalie', 5), cue('return to the conversation', 6, 'idle', [0, 0]));
    if (id === 'wayward') return routine(zone === 'm3-tavern' ? 'Join the room’s revelry' : 'Question the added invocation', cue('listen to the room', 5), cue('raise a cup or an honest question', 4, 'offer'), cue('turn toward the speaker', 5, 'talk'));
    if (id === 'christian') return routine('Carry a laborer’s weariness in borrowed clothes', cue('listen without surrendering caution', 6), cue('protect the injured arm', 4, 'injured'), cue('show the mark only when asked', 4));
    if (id === 'roofer') return routine('Repair the city’s timber', cue('measure the next joint', 5, 'measure'), cue('shift along the beam', 5, 'idle', [1.5, 0]), cue('return to the measured joint', 4, 'repair', [0, 0]));
    if (id === 'baker') return routine('Prepare the next loaf', cue('knead the dough', 6, 'knead'), cue('check the flour sack', 4, 'interact'), cue('offer the finished loaf', 4, 'offer'));
    if (id === 'onion_seller') return routine('Weigh produce for neighbours', cue('weigh the onions', 5, 'interact'), cue('offer a basket', 4, 'offer'), cue('restock the stall', 5, 'idle', [1, 1]), cue('return to the scales', 4, 'idle', [0, 0]));
    if (id === 'gate_soldier') return routine('Guard a passage without seizing a traveler', cue('watch the open passage', 5), cue('acknowledge a known visitor', 4, 'offer'), cue('make room at the gate', 5, 'idle', [2, 1]), cue('return to the watch', 5, 'idle', [0, 0]));
    return routine(zone === 'm3-fire-square' ? 'Leave the public square at sunset' : 'Live freely in the city', cue('talk with a neighbour', 4, 'talk'), cue('walk past the next bench', 6, 'idle', [2, 3]), cue('carry a cup or candle', 4, 'offer'), cue('return along the open lane', 6, 'idle', [0, 0]));
  }
  if (zone.startsWith('m2-')) {
    if (id === 'sparrow') return routine('Watch from the windowsill', cue('look at Christian', 4), cue('peck a breadcrumb', 3, 'interact'), cue('turn along the sill', 4, 'idle', [.3, 0]));
    if (id === 'crowned_child') return routine('Bear the divided crown', cue('sit beneath the crown', 6, 'sit'), cue('look toward the dreamer', 5, 'sit'));
    if (id === 'wayward') return routine('Guide and protect Christian', cue('watch the room', 4), cue('consider the next road', 4, 'idle', [1.2, 1]), cue('return beside Christian', 4, 'idle', [0, 0]));
    if (id === 'roofer') return routine('Measure the sound timber', cue('measure the beam', 5, 'measure'), cue('shift along the scaffold', 4, 'idle', [1.5, 0]), cue('check the next joint', 4, 'measure', [0, 0]));
    if (id === 'baker') return routine('Prepare bread for the city', cue('knead the dough', 5, 'knead'), cue('check the flour sack', 3, 'interact', [-1, 1]), cue('return to the board', 4, 'knead', [0, 0]));
    if (id === 'onion_seller') return routine('Weigh and sell onions', cue('weigh the basket', 4, 'interact'), cue('offer the produce', 4, 'offer'), cue('restock the stall', 4, 'interact', [1, 0]), cue('return to the scales', 4, 'idle', [0, 0]));
    if (id === 'widow') return routine('Feed soldiers and refugees alike', cue('ladle the common pot', 5, 'ladle'), cue('offer a bowl', 4, 'offer'), cue('wipe the work surface', 4, 'repair'));
    if (id === 'cafe_barista') return routine('Make coffee without fear', cue('fill the cup', 4, 'pour'), cue('offer the order', 3, 'offer'), cue('wipe the counter', 4, 'repair'));
    if (id === 'cafe_server') return routine('Carry coffee to the window tables', cue('take the cup', 3, 'offer'), cue('walk between the tables', 4, 'idle', [0, -4]), cue('serve at the window', 4, 'offer'), cue('return to the counter', 4, 'idle', [0, 0]));
    if (id === 'injured_scout') return routine('Recover after the abbey road', cue('dress the torn sleeve', 5, 'repair'), cue('take a careful step', 4, 'injured', [1, 0]), cue('rest beside the route map', 4, 'idle', [0, 0]));
    if (id === 'gate_medic') return routine('Prepare bandages for the wounded', cue('fold a bandage', 5, 'repair'), cue('offer help', 4, 'offer'), cue('check the supply satchel', 4, 'interact'));
    if (id === 'ash_witch') return routine('Command the abbey defenders', cue('watch the approaches', 5), cue('direct the minions', 4, 'direct'), cue('cross the ritual stones', 4, 'idle', [2, 0]), cue('return to the ward', 4, 'idle', [0, 0]));
    if (id === 'mourner') return routine('Remember the war dead', cue('read a name', 6, 'mourn'), cue('leave flowers', 4, 'offer'), cue('make room on the memorial walk', 5, 'idle', [2, -1]), cue('return to the wall', 4, 'idle', [0, 0]));
    if (id === 'refugee_worker') return routine('Shelter until the road is safe', cue('rest in cover', 5, 'sit'), cue('look for the rescuers', 4), cue('shift within shelter', 4, 'idle', [.5, 0]), cue('settle back in cover', 5, 'sit', [0, 0]));
    if (id === 'refugee_vendor') return routine('Keep the refugee supplies', cue('sort the stock', 5, 'interact'), cue('offer the needed goods', 4, 'offer'), cue('check the nearby store', 4, 'idle', [1.5, 1]), cue('return to the stock', 4, 'idle', [0, 0]));
    return routine(id.includes('child') ? 'Explore the street near family' : id.includes('mother') || id.includes('parent') ? 'Watch the child and the crossing' : id === 'gate_soldier' ? 'Watch the road from the gate' : 'Live and work in the city', cue('watch the nearby lane', 4), cue('walk to the next safe mark', 5, 'idle', [2, 1]), cue('turn to a neighbour', 3, 'talk'), cue('return along the lane', 5, 'idle', [0, 0]));
  }
  if (id === 'lothen') return routine('Lothen instrument', cue('steady concealment light', 8));
  if (zone === 'tavern') {
    if (id === 'tavern_seamstress') return routine('Mending by candlelight', cue('mend the sleeve', 5, 'repair'), cue('examine the stitching', 3, 'interact'), cue('shift beside the candle', 3, 'idle', [0, 1.5]), cue('return to the sleeve', 4, 'repair', [0, 0]));
    if (id === 'tavern_watchman') return routine('Watch the rain-dark doorway', cue('listen to the room', 4), cue('check the entrance', 3, 'idle', [0, -3], Math.PI), cue('exchange a quiet word', 3, 'talk'), cue('return to the bench', 4, 'idle', [0, 0]));
    if (id === 'merchant') return routine('Study the north-road map', cue('trace the road', 4, 'interact'), cue('look toward the hearth', 4, 'idle', [2, 0], -Math.PI / 2), cue('return to the ledger', 3, 'interact', [0, 0]));
    if (id === 'tavern_drunk') return routine('Restless tavern patron', cue('talk across the table', 3, 'talk'), cue('shift toward the hearth', 4, 'idle', [-2, 1]), cue('steady against the bench', 3, 'interact'), cue('return to the cup', 4, 'idle', [0, 0]));
    if (id === 'cook') return routine('Kitchen work', route('check the shutter', [-25, 2], 3, 'interact'), route('prepare the bread', [-26, 5], 5, 'repair'), route('check the pantry', [-25, 10], 3, 'reach'));
    if (id === 'carter') return routine('Check the courtyard load', route('check the sacks', [23, 24], 4, 'interact'), route('inspect the cart lashings', [17, 27], 4, 'repair'), route('watch the stable lane', [23, 29], 3));
    if (id === 'stablehand') return routine('Tend the stable lane', route('check the hitching rail', [17, 52], 4, 'interact'), route('check the eastern stall', [25, 54], 4, 'repair'), route('look toward the court', [17, 55], 3));
  }
  if (zone === 'alley') return routine('Thomas searches and listens', cue('listen for the Bard', 4), cue('inspect the wall-side stones', 3, 'interact', [-2, 0]), cue('look toward the river', 4, 'idle', [0, 2]), cue('return to the conversation', 3, 'idle', [0, 0]));
  if (zone === 'camp-barracks') {
    if (id === 'tomas') return routine('Tomas prepares for the shift', route('wait beyond the clear doorway', [-2, 120], 4), route('leave water on the bench', [8, 113], 4, 'interact'), route('check the inspection line', [8, 123], 4));
    return routine('Barracks inspection patrol', route('inspect the eastern line', [10, 125], 4), route('scan the furnace road', [15, 126], 3, 'interact'), route('return outside the barracks', [9, 120], 4));
  }
  if (zone === 'hillside') {
    if (id === 'teacher') return routine('Teach from the hilltop', cue('look over the listeners', 5, 'idle', undefined, Math.PI), cue('open-handed blessing', 4, 'talk'), cue('quiet pause', 4));
    if (id === 'water-bearer') return routine('Share water by the olive walk', cue('offer the cup', 4, 'interact'), cue('step beside the spring', 4, 'idle', [1.5, 1]), cue('return to the traveler', 4, 'reach', [0, 0]));
    if (id === 'late-listener') return routine('Find room on the eastern terrace', cue('rest on the terrace', 4), cue('take the gentler path', 4, 'idle', [1, 2]), cue('turn toward the Teacher', 5, 'idle', [0, 0], -Math.PI / 2));
    return routine(id.startsWith('disciple_') ? 'Make room and listen to Jesus' : 'Listen on the grassy slope', cue('listen toward the Teacher', 5), cue('make a little room', 4, 'idle', [id.endsWith('john') ? -.45 : .45, .35]), cue('settle into the gathering', 5, 'idle', [0, 0]));
  }
  if (zone === 'council') {
    if (id === 'archive-scribe') return routine('Keep the council record', route('copy the objections', [-25, 117], 5, 'repair'), route('compare the sealed record', [-23, 120], 3, 'interact'), route('return to the open ledger', [-25, 117], 4));
    if (id === 'wayward') return routine('Examine the council evidence', cue('watch the delegates', 4), cue('inspect the western record', 4, 'interact', [1, 3]), cue('return beside the council', 4, 'idle', [0, 0]));
    return routine('Council deliberation', cue('listen to the testimony', 5), cue('consider the record', 3, 'interact', [0, 1.5]), cue('return to the assembly', 5, 'idle', [0, 0]));
  }
  if (zone === 'ontario') {
    if (id === 'tomas') return routine('Tomas tends the hauling ropes', route('inspect the hauling line', [-4, 126], 4, 'repair'), route('take the safer rope end', [-3, 123], 4, 'reach'), route('rest between loads', [-8, 123], 4));
    if (id === 'magisterium_priest') return routine('Preach beside the monument', cue('address the workers', 6, 'talk'), cue('consult the dark gospel', 4, 'interact'), cue('turn toward the work line', 4, 'idle', [-2, -1]), cue('return beneath the insignia', 4, 'idle', [0, 0]));
    return routine('Oversee the monument crew', route('count the laborers', [9, 124], 4), route('inspect the rope line', [5, 120], 3, 'interact'), route('watch the depot approach', [-8, 120], 4));
  }
  if (zone === 'basement') {
    if (id === 'patrol-factory') return routine('Search the pulp annex', route('inspect the sorting bench', [10, 225], 4, 'interact'), route('scan the east loading bay', [28, 233], 4), route('check the service approach', [29, 223], 4));
    if (id === 'patrol-street') return routine('Search the checkpoint street', route('check the west crossing', [-13, 199], 4), route('watch the checkpoint', [18, 199], 4), route('scan the far street', [20, 208], 4));
    return routine('Remain with the hidden reading circle', cue('listen inside the pale circle', 5), cue('check the pages', 3, 'interact'), cue('quietly change footing', 4, 'idle', [.3, .2]), cue('settle beside the reader', 4, 'idle', [0, 0]));
  }
  throw new Error(`Missing campaign NPC routine: ${zone}/${id}`);
}

const nameKey = (name: string) => name.toLocaleLowerCase().replace(/^(the|a|an|another)\s+/, '').replace(/[^a-z0-9]/g, '');
export function storySpeaker(actors: readonly StoryActor[], speaker: string) {
  return actors.find(actor => nameKey(actor.name) === nameKey(speaker));
}

type PerformanceState = { home: [number, number]; routine: NpcRoutine; index: number; held: number; cycle: number; serial: number; pose?: string };
export class CampaignNpcs {
  elapsed = 0;
  // Object identity matters: the tavern deliberately contains two watchmen
  // with the same model/name. They must not share a path or an animation clock.
  private states = new Map<StoryActor, PerformanceState>();
  private paths = new Map<StoryActor, { goal: string; until: number; points: ObjectivePoint[] }>();
  constructor(private sim: CampaignSim) {}
  reset() {
    this.elapsed = 0; this.states.clear(); this.paths.clear();
    this.sim.storyActors.forEach((actor, index) => {
      const job = npcRoutine(this.sim.storyScene.zone, actor);
      this.states.set(actor, { home: [actor.x, actor.z], routine: job, index: index % job.cues.length, held: 0, cycle: 0, serial: 0 });
      this.pose(actor, 'idle', 'routine', job.cues[index % job.cues.length].name, 0);
    });
  }
  step(dt: number) {
    this.elapsed += dt;
    const s = this.sim, speaker = storySpeaker(s.storyActors, s.storyBeat.speaker);
    for (const actor of s.storyActors) {
      if (actor.id === 'lothen') continue; // The existing instrument/veil owns it.
      if (s.missionId === 2 && actor.id === 'wayward' && !s.choreography.active) actor.hidden = s.coopStoryPlayable && s.companions.some(c => c.human);
      if (actor.hidden || s.hunt?.active && actor.id === 'wayward') continue;
      if (actor.id === 'ash_witch' && s.storyScene.zone === 'm2-marches') { actor.hidden = true; continue; }
      const state = this.states.get(actor)!;
      if (s.party.controls(actor)) {
        const next = state.routine.cues[state.index];
        this.pose(actor, actor.anim === 'run' ? 'run' : actor === speaker ? 'talk' : next.anim, 'party', actor === speaker ? s.beatKey : next.name, dt);
        if (actor.anim !== 'run') { state.held += dt; if (state.held >= next.seconds) this.next(state); }
      } else if (actor.target) {
        const [x, z] = actor.target;
        const moving = this.walk(actor, x, z, 1.6, dt);
        this.pose(actor, moving ? 'run' : 'idle', 'story', 'walk to the authored story mark', dt);
        if (Math.hypot(actor.x - x, actor.z - z) < .35) actor.target = undefined;
      } else if (actor === speaker) {
        this.face(actor, s.playerTf.x, s.playerTf.z, dt);
        this.pose(actor, 'talk', 'dialogue', s.beatKey, dt);
      } else if (s.storyScene.zone === 'hillside' && s.storyBeat.speaker === 'Jesus') {
        const teacher = s.storyActors.find(a => a.id === 'teacher')!;
        this.face(actor, teacher.x, teacher.z, dt);
        this.pose(actor, 'idle', 'story', 'listen to the uninterrupted Beatitudes', dt);
      } else if (this.stage(actor, dt)) {
        // Scene-specific blocking takes priority over the repeating work loop.
      } else if (s.aliveEnemies().length && !actor.id.startsWith('patrol-')) {
        this.pose(actor, 'idle', 'story', 'keep clear while the passage is defended', dt);
      } else {
        const mark = this.mark(state), next = state.routine.cues[state.index];
        const moving = this.walk(actor, mark[0], mark[1], 1.35, dt);
        if (!moving) {
          state.held += dt;
          if (next.yaw !== undefined) this.turn(actor, next.yaw, dt);
        }
        this.pose(actor, moving ? 'run' : next.anim, 'routine', next.name, dt);
        if (state.held >= next.seconds) this.next(state);
      }
      actor.y = (s.arena.terrainHeight?.(actor.x, actor.z) ?? 0) + (actor.groundOffset ?? 0);
      actor.concealed = s.isConcealed(actor.x, actor.z);
    }
  }
  private next(state: PerformanceState) { state.held = 0; state.index = (state.index + 1) % state.routine.cues.length; state.cycle++; }
  private stage(actor: StoryActor, dt: number) {
    const s = this.sim, text = s.storyBeat.text;
    let mark: [number, number] | undefined, anim = 'idle', label = '';
    if (s.storyScene.zone === 'm3-london' && actor.id === 'bard') {
      const p=s.playerTf, v=s.storyBeat.visit;
      if(v) {const d=Math.hypot(v.x-p.x,v.z-p.z)||1;mark=[p.x+(v.x-p.x)/d*3,p.z+(v.z-p.z)/d*3];label='lead Natalie toward the castle and wait at the crossing';}
    } else if (s.storyScene.zone === 'tavern' && actor.id === 'tavern_watchman' && /gust snuffs|last chord fades|light came from beyond/i.test(text)) {
      const second = s.storyActors.filter(a => a.id === actor.id).indexOf(actor) > 0;
      mark = [second ? -6 : 6, -13]; label = 'move toward the rain-dark doorway';
    } else if (s.storyScene.zone === 'camp-barracks' && actor.id === 'tomas' && /Tomas leaves a dented cup|ration satchel to Tomas/i.test(text)) {
      mark = [8, 113]; anim = 'interact'; label = 'leave the cup on the bench';
    } else if (s.storyScene.zone === 'ontario' && actor.id === 'tomas' && /slab shifts|trailing line|takes the heavier/i.test(text)) {
      mark = [-3, 123]; anim = 'reach'; label = 'take the hauling line beside Christian';
    }
    if (!mark) return false;
    const moving = this.walk(actor, mark[0], mark[1], 1.6, dt);
    this.pose(actor, moving ? 'run' : anim, 'story', label, dt); return true;
  }
  private mark(state: PerformanceState): [number, number] {
    const next = state.routine.cues[state.index];
    return next.mark ?? [state.home[0] + (next.offset?.[0] ?? 0), state.home[1] + (next.offset?.[1] ?? 0)];
  }
  private pose(actor: StoryActor, anim: string, owner: NonNullable<StoryActor['performance']>['owner'], label: string, dt: number) {
    const state = this.states.get(actor)!;
    const key = `${owner}:${label}:${anim}`;
    if (state.pose !== key) { state.serial++; state.pose = key; actor.performance = { role: state.routine.role, cue: label, owner, elapsed: 0, token: `${this.sim.storySceneIndex}:${state.serial}:${state.cycle}` }; }
    actor.performance!.elapsed += dt;
    actor.anim = anim; actor.animSpeed = anim === 'run' ? .4 : .8;
  }
  private turn(actor: StoryActor, yaw: number, dt: number) {
    const delta = Math.atan2(Math.sin(yaw - actor.yaw), Math.cos(yaw - actor.yaw));
    actor.yaw += Math.max(-2.4 * dt, Math.min(2.4 * dt, delta));
  }
  private face(actor: StoryActor, x: number, z: number, dt: number) {
    if (Math.hypot(x - actor.x, z - actor.z) > .15) this.turn(actor, Math.atan2(x - actor.x, z - actor.z), dt);
  }
  walk(actor: StoryActor, x: number, z: number, speed: number, dt: number) {
    const grid = this.sim.arena.grid, goal = `${Math.round(x)},${Math.round(z)}`;
    if (Math.hypot(x - actor.x, z - actor.z) < .24) { actor.anim = 'idle'; return false; }
    let path = this.paths.get(actor);
    if (!path || path.goal !== goal || !path.points.length && path.until < this.sim.time) {
      // This router searches cell centres. An exact integer mark needs at
      // least sqrt(.5²+.5²) approach radius, then appends the exact clear mark.
      path = { goal, until: this.sim.time + 1, points: findObjectiveRoute(grid, actor, { x, z, radius: .85 }, .3).slice(1) };
      this.paths.set(actor, path);
    }
    while (path.points.length && Math.hypot(path.points[0].x - actor.x, path.points[0].z - actor.z) < .16) path.points.shift();
    const target = path.points[0];
    if (!target) { actor.anim = 'idle'; return false; } // Never teleport through scenery.
    const dx = target.x - actor.x, dz = target.z - actor.z, distance = Math.hypot(dx, dz);
    const step = Math.min(distance, speed * dt), hit = { x: 0, z: 0, hit: false };
    grid.collide(actor.x + dx / distance * step, actor.z + dz / distance * step, .3, hit, (this.sim.arena.terrainHeight?.(actor.x, actor.z) ?? 0) + .05);
    const moved = Math.hypot(hit.x - actor.x, hit.z - actor.z) > .00001;
    actor.x = hit.x; actor.z = hit.z;
    this.face(actor, target.x, target.z, dt); actor.anim = moved ? 'run' : 'idle';
    return moved;
  }
}
