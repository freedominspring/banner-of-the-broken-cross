import { describe, expect, it } from 'vitest';
import { ENEMIES } from '../src/game/data/enemies';
import { stepEnemies } from '../src/game/enemy';
import { HORDE_ENEMY_IDS, hordeKillRows } from '../src/game/horde-kills';
import { HOLD_TIME, stepInteract } from '../src/game/interact';
import { GameplayInventory } from '../src/game/meta/gameplay-inventory';
import { careerHordeKills, emptyLeaderboards, LB_KEEP, recordCareerHordeKill, recordRun, sanitizeLeaderboards } from '../src/game/meta/leaderboard';
import { exportProfile, importProfile, newProfile } from '../src/game/meta/save';
import { Sim } from '../src/game/sim';
import { joinCoopCompanion, removeCompanion } from '../src/game/companions';
import { emptyCommand } from '../src/game/types';

const ordinaryRecord = { profileId: 'local', build: 'test', arena: 'library', seed: 10, hero: 'christian', difficulty: 'warden', round: 2, kills: 1, bestCombo: 0, extracted: false } as const;
const total = <T extends { id: string; total: number }>(rows: T[], id: string) => rows.find(row => row.id === id)?.total;

describe('Horde enemy attribution', () => {
  it('keeps party, human and arena counts exact through a late P2 kill and profile round trip', () => {
    const host = newProfile(78000), guest = newProfile(78001), replacement = newProfile(78002);
    const snapshots = new Map<string, string>();
    const inventory = new GameplayInventory({ profile: host, hero: 'christian', runId: 'kill-roster', save: p => snapshots.set(p.profileId, exportProfile(p)) });
    const sim = new Sim({ hero: 'christian', seed: 202 });
    inventory.bind(sim);
    const second = joinCoopCompanion(sim, { hero: 'natalie', level: 1 })!;
    second.rewardProfile = inventory.registerPlayer(guest, second.hero).profileId;

    const grunt = sim.spawnEnemy('orc_grunt', sim.playerTf.x + 1, sim.playerTf.z);
    expect(sim.damageEnemy(grunt, 1_000, { source: 'melee', ignoreBlock: true })).toBe(true);
    expect(sim.damageEnemy(grunt, 1_000, { source: 'melee', ignoreBlock: true })).toBe(false);
    const falling = sim.spawnEnemy('orc_grunt', sim.playerTf.x + 2, sim.playerTf.z);
    expect(sim.damageEnemy(falling, 1_000, { source: 'other', kind: 'environment', ignoreBlock: true })).toBe(true);
    const disguised = sim.spawnEnemy('orc_archer', sim.playerTf.x + 2, sim.playerTf.z);
    sim.world.get(disguised, 'enemy')!.def = { ...ENEMIES.orc_archer, name: 'Astral Bow-Warden' };
    expect(sim.damageEnemy(disguised, 1_000, { source: 'gun', hero: 'bard', companion: 99, profileId: null, ignoreBlock: true })).toBe(true);

    const target = sim.spawnEnemy('masked_eight', sim.playerTf.x + 3, sim.playerTf.z, { mask: 'owl' });
    sim.world.get(target, 'actor')!.hp = 1;
    const captured = sim.rewardOwner('natalie', second.slot, second.rewardProfile);
    sim.applyBurn(target, 1, 160, captured);
    inventory.disconnectPlayer(guest, second.hero);
    removeCompanion(sim, second.slot);
    sim.world.flush();
    const next = joinCoopCompanion(sim, { hero: 'wayward', level: 1 }, second.slot)!;
    next.rewardProfile = inventory.registerPlayer(replacement, next.hero).profileId;
    sim.step(1 / 30);
    expect(sim.world.get(target, 'actor')!.dead).toBe(true);
    expect(sim.events).toContainEqual(expect.objectContaining({
      t: 'enemyDeath', hordeKill: expect.objectContaining({ id: 'mask:owl', credit: 'p2', total: 1, owner: captured }),
    }));

    const rows = hordeKillRows(sim.hordeKills);
    expect(rows).toHaveLength(HORDE_ENEMY_IDS.length);
    expect(rows.find(row => row.id === 'orc_grunt')).toMatchObject({ name: 'Orc Grunt', total: 2, p1: 1, p2: 0, other: 1 });
    expect(rows.find(row => row.id === 'astral_bow_warden')).toMatchObject({ total: 1, p1: 0, p2: 0, other: 1 });
    expect(rows.find(row => row.id === 'mask:owl')).toMatchObject({ name: 'The Masked Eight · Owl', total: 1, p1: 0, p2: 1, other: 0 });
    expect(total(rows, 'gray_hound')).toBe(0);
    expect(total(careerHordeKills(importProfile(snapshots.get(host.profileId)!)!.leaderboards), 'orc_grunt')).toBe(1);
    expect(total(careerHordeKills(importProfile(snapshots.get(guest.profileId)!)!.leaderboards, 'natalie'), 'mask:owl')).toBe(1);
    expect(total(careerHordeKills(replacement.leaderboards), 'mask:owl')).toBe(0);
    expect(total(careerHordeKills(host.leaderboards), 'astral_bow_warden')).toBe(0);

    const banked = inventory.finish(false);
    expect(banked?.leaderboard?.entry.kills).toBe(4);
    expect(inventory.finish(false)).toBe(banked);
    const imported = importProfile(exportProfile(host))!;
    expect(imported.leaderboards.boards.kills[0].enemyKills).toEqual(sim.hordeKills);
    expect(total(careerHordeKills(imported.leaderboards), 'orc_grunt')).toBe(1);
    expect(guest.leaderboards.boards.kills).toEqual([]);
  });

  it('does not write practice kills into career records', () => {
    const profile = newProfile();
    const inventory = new GameplayInventory({ profile, hero: 'christian', training: true });
    const sim = new Sim({ hero: 'christian' });
    inventory.bind(sim);
    const target = sim.spawnEnemy('orc_grunt', sim.playerTf.x + 1, sim.playerTf.z);
    sim.damageEnemy(target, 1000, { source: 'melee', ignoreBlock: true });
    inventory.finish(false);
    expect(total(hordeKillRows(sim.hordeKills), 'orc_grunt')).toBe(1);
    expect(total(careerHordeKills(profile.leaderboards), 'orc_grunt')).toBe(0);
    expect(profile.leaderboards.boards.kills).toEqual([]);
  });

  it('credits the player who topples the Charred Shelves and keeps courier self-detonation ambient', () => {
    const profile = newProfile();
    const inventory = new GameplayInventory({ profile, hero: 'christian', runId: 'shelf-kills' });
    const sim = new Sim({ hero: 'christian', seed: 204 });
    inventory.bind(sim);
    const { x, z } = sim.playerTf;
    sim.valor = 10000;
    sim.interactables = [{ id: 'trap_charred', kind: 'trap', ref: 'charred_shelves', zone: sim.zones[0].id, x, z, radius: 3, cost: 1250 }];
    sim.spawnEnemy('orc_grunt', x, z + 1);
    const elite = sim.spawnEnemy('orc_grunt', x, z + 2, { elite: true });
    sim.world.get(elite, 'actor')!.hp = 1;
    sim.rebuildHash();
    stepInteract(sim, HOLD_TIME + .01, { ...emptyCommand(), interactHeld: true });

    const courier = sim.spawnEnemy('borrowed_courier', x, z + 1);
    const enemy = sim.world.get(courier, 'enemy')!;
    enemy.state = 'windup'; enemy.t = 0;
    sim.rebuildHash();
    stepEnemies(sim, .01);

    const rows = hordeKillRows(sim.hordeKills);
    expect(rows.find(row => row.id === 'orc_grunt')).toMatchObject({ total: 2, p1: 2, p2: 0, other: 0 });
    expect(rows.find(row => row.id === 'borrowed_courier')).toMatchObject({ total: 1, p1: 0, p2: 0, other: 1 });
    expect(total(careerHordeKills(profile.leaderboards), 'orc_grunt')).toBe(2);
    expect(total(careerHordeKills(profile.leaderboards), 'borrowed_courier')).toBe(0);
  });
});

it('preserves exact career totals across leaderboard pruning and sanitizes malformed new fields', () => {
  const lb = emptyLeaderboards();
  for (let i = 0; i < LB_KEEP + 2; i++) {
    recordCareerHordeKill(lb, 'christian', 'orc_grunt');
    recordRun(lb, { ...ordinaryRecord, date: 1000 + i, enemyKills: { orc_grunt: [1, 0, 0] } });
  }
  expect(lb.boards.kills).toHaveLength(LB_KEEP);
  expect(total(careerHordeKills(lb), 'orc_grunt')).toBe(LB_KEEP + 2);
  const out = sanitizeLeaderboards({
    boards: { kills: [{ ...lb.boards.kills[0], kills: 2, enemyKills: { orc_grunt: [-1, 0, 2], bad_enemy: [1, 1, 1] } }, { ...lb.boards.kills[1], enemyKills: { orc_grunt: [12, 0, 1] } }] },
    enemyKillsByHero: { christian: { orc_grunt: 3, orc_brute: 1.5, bad_enemy: 9 }, unknown_hero: { orc_grunt: 7 } },
  });
  expect(out.boards.kills[0].enemyKills).toEqual({ orc_grunt: [0, 0, 2] });
  expect(out.boards.kills[1].enemyKills).toBeUndefined();
  expect(out.enemyKillsByHero).toEqual({ christian: { orc_grunt: 3 } });
  const old = sanitizeLeaderboards({ boards: { kills: [{ ...ordinaryRecord, id: 'old-entry', score: 845, date: 10, kills: 19 }] } });
  expect(old.boards.kills[0].kills).toBe(19);
  expect(old.boards.kills[0].enemyKills).toBeUndefined();
  expect(total(careerHordeKills(old), 'orc_grunt')).toBe(0);
});
