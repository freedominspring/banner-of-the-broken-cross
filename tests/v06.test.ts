// Design doc v0.6 (§26) conformance: Library layout, faction split, input, kits, placements.
import { describe, it, expect } from 'vitest';
import { makeDoors, purchasableDoors, START_ZONE, START_POS, ZONES, zoneIndex, buildArena, makeInteractables, BOSS_ZONE } from '../src/game/map';
import { Sim } from '../src/game/sim';
import { defaultBindings, PAD, InputMapper, INTERACT_HOLD } from '../src/engine/input/actions';
import { ENEMIES, compositionFor, leadFaction } from '../src/game/data/enemies';
import { HEROES } from '../src/game/data/heroes';
import { WONDERS, SPOIL_COMMON, SPOIL_RARE } from '../src/game/data/weapons';
import { emptyCommand } from '../src/game/types';

describe('§26.8 Library layout', () => {
  it('starts in the Burned Wing Threshold with the Bronze Doors (extraction) behind', () => {
    expect(START_ZONE).toBe('bw');
    const a = buildArena(); expect(a.grid.zoneAt(START_POS[0], START_POS[1])).toBe(zoneIndex('bw'));
    const ex = makeInteractables().find(i => i.kind === 'extract')!; expect(ex.zone).toBe('bw'); expect(ex.z).toBeLessThan(START_POS[1]);
  });
  it('has 8 purchasable doors in the v0.6 order and costs', () => {
    const d = purchasableDoors(makeDoors());
    expect(d.map(x => [x.name, x.cost])).toEqual([
      ['The Theological Stacks', 750], ['The Paper-Bird Loft', 1000], ['The Central Reading Hall', 1000], ['The Extinct Kingdoms Wing', 1250],
      ['The Banquet Hall', 1250], ['The Open Stacks', 1500], ['Ember-Rain Hollow', 2000], ['The Sky-Machine Wreck', 2500],
    ]);
    expect(d.find(x => x.name === 'Ember-Rain Hollow')!.requires).toBe('slip');
  });
  it('door graph matches the flowchart', () => {
    const g = makeDoors().map(d => d.zones.join('>'));
    for (const e of ['bw>ts', 'bw>pl', 'ts>ch', 'pl>ch', 'ch>ek', 'ch>bq', 'ek>os', 'bq>os', 'os>wr', 'bw>eh', 'ch>sb']) expect(g).toContain(e);
  });
  it('Cage Fourteen, Salome and the Vision Pool are gone; Speaking Book chamber sells nothing', () => {
    expect(ZONES.find(z => z.id === 'cf')).toBeUndefined();
    const I = makeInteractables(); expect(I.some(i => (i.kind as string) === 'salome' || (i.kind as string) === 'vision')).toBe(false);
    expect(I.filter(i => i.zone === 'sb')).toEqual([]);
    expect(ZONES.find(z => z.id === 'sb')!.sanctum).toBe(true);
  });
  it('firearm placement (§26.21): Arc Repeater in the Open Stacks, the Dominion Armory in the Wreck', () => {
    const I = makeInteractables();
    expect(I.find(i => i.ref === 'arc_repeater')!.zone).toBe('os');
    for (const g of ['service_pistol', 'ration_smg', 'checkpoint_shotgun', 'magisterium_carbine']) expect(I.find(i => i.ref === g)!.zone).toBe('wr');
    expect(I.find(i => i.kind === 'font')!.zone).toBe('eh');
    expect(I.find(i => i.kind === 'witness_desk')!.zone).toBe('eh');
    expect(I.find(i => i.kind === 'scouting')!.zone).toBe('pl');
    expect(BOSS_ZONE).toBe('os');
  });
  it('the sanctum is never pathed by enemies and opens only in intermissions', () => {
    const sim = new Sim({ hero: 'christian', seed: 3 }); const z = ZONES[zoneIndex('sb')].rect;
    const sbDoor = sim.arena.doors.findIndex(d => d.id === 'd_sb');
    expect(sim.arena.doors[sbDoor].open).toBe(false);
    sim.opts.godMode = true; const cmd = emptyCommand();
    while (sim.phase !== 'combat') sim.step(1 / 60, cmd);
    expect(sim.arena.doors[sbDoor].open).toBe(false);
    const g = sim.arena.grid; let walkableNav = 0; g.fill(z[0], z[1], z[2], z[3], i => { if (g.navCost[i] > 0) walkableNav++; }); expect(walkableNav).toBe(0);
    sim.endRound(); expect(sim.arena.doors[sbDoor].open).toBe(true);
  });
});

describe('§26.11 faction split', () => {
  it('splits each round ~50/50 with alternating leads', () => {
    expect(leadFaction(1)).not.toBe(leadFaction(2));
    for (const r of [1, 2, 3, 6]) { for (const [id] of compositionFor(r, 'orc')) expect(ENEMIES[id].faction).toBe('orc'); for (const [id] of compositionFor(r, 'servant')) expect(ENEMIES[id].faction).toBe('servant'); }
    const sim = new Sim({ hero: 'christian', seed: 9, godMode: true, startRound: 3 }); sim.startRound();
    const b = sim.factionBudget; const tot = b.orc + b.servant; expect(Math.abs(b.orc - b.servant) / tot).toBeLessThan(0.2);
    const ids: string[] = []; for (let i = 0; i < 40; i++) { sim.spawnFromDirector(); }
    for (const e of sim.world.query('enemy')) ids.push(sim.world.get(e, 'enemy')!.def.faction!);
    const orc = ids.filter(f => f === 'orc').length; expect(orc / ids.length).toBeGreaterThan(0.3); expect(orc / ids.length).toBeLessThan(0.7);
  });
  it('servant host archetypes exist with doc stats', () => {
    expect(ENEMIES.hooded_servant.hp).toBe(40); expect(ENEMIES.hook_blade.hp).toBe(160); expect(ENEMIES.shadow_binder.hp).toBe(70); expect(ENEMIES.bead_thrower.hp).toBe(50);
    expect(ENEMIES.hook_blade.guardBreak).toBe(true);
  });
});

describe('§26.1–4 input', () => {
  const b = defaultBindings();
  it('Jump: Space / A; Dodge: Left Alt / B; Interact: E (alt F) / X; Codex: B', () => {
    expect(b.jump.kbm).toEqual([{ type: 'key', code: 'Space' }]); expect(b.jump.pad[0]).toMatchObject({ index: PAD.A });
    expect(b.dodge.kbm[0]).toEqual({ type: 'key', code: 'AltLeft' }); expect(b.dodge.kbm.some(x => x.type === 'key' && x.code === 'Space')).toBe(false); expect(b.dodge.pad[0]).toMatchObject({ index: PAD.B });
    expect(b.interact.kbm.map(x => (x as any).code)).toEqual(['KeyE', 'KeyF']); expect(b.interact.pad[0]).toMatchObject({ index: PAD.X });
    expect(b.interact.pad.some(x => (x as any).index === PAD.A)).toBe(false);
    expect(b.codex.kbm).toEqual([{ type: 'key', code: 'KeyB' }]); expect(b.attackLight.kbm.some(x => (x as any).code === 'KeyJ')).toBe(true);
    expect(INTERACT_HOLD).toBe(0.4);
  });
  it('pad X sharing Light and Interact is an intentional, conflict-free share', () => {
    const m = new InputMapper(); expect(m.findConflicts('interact', b.interact.pad[0])).not.toContain('attackLight');
  });
});

describe('§26.15–18, 20 kits and loot', () => {
  it('renames, health and wonders', () => {
    expect(HEROES.christian.ultimate.name).toBe('Hold the Narrow Passage');
    expect(HEROES.natalie.hp).toBe(120); // v0.9 balance change (was 105)
    expect(WONDERS).not.toContain('bards_lute'); expect(WONDERS).toContain('word_of_heat');
    expect([...SPOIL_COMMON, ...SPOIL_RARE, ...WONDERS].some(x => /sparrow/i.test(x))).toBe(false);
  });
  it('Natalie Thread fires at 1.2/s at most', async () => {
    const { THREAD } = await import('../src/game/guns'); expect(THREAD.rate).toBe(1.2);
  });
});
