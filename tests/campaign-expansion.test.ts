import { describe, expect, it } from 'vitest';
import { Rng } from '../src/engine/math';
import { CAMPAIGN_ROUTE, CAMPAIGN_STORY } from '../src/game/campaign-story';
import { CampaignSim } from '../src/game/campaign-sim';
import { CAMPAIGN_DISCOVERIES } from '../src/game/campaign-expansion';
import { LOTHEN_SHELTERS } from '../src/game/campaign-party';
import { buildCampaignCell, type CampaignCellId } from '../src/game/campaign-cells';
import { findObjectiveRoute } from '../src/game/objectives';
import { CampaignRewards } from '../src/game/meta/campaign-rewards';
import { newProfile, migrate, exportProfile, importProfile } from '../src/game/meta/save';
import { enemySilver, exchangeSilver, characterItems, equipCharacterItem, sellCharacterItem, campaignSaleWarning, buyCampaignItem, CAMPAIGN_GOODS, campaignInventory, grantCampaignItem } from '../src/game/meta/character-inventory';
import { simOptionsFor, equippedItems } from '../src/game/meta/loadout';
import { grantCharacterXp } from '../src/game/meta/progression';
import { rollItem } from '../src/game/meta/loot';
import { sellItem, listItem, sellPrice } from '../src/game/meta/market';
import { bankRun } from '../src/game/meta/rewards';
import { ENEMIES, type EnemyId } from '../src/game/data/enemies';
import { emptyCommand } from '../src/game/types';
import { Sim } from '../src/game/sim';
import { spawnCompanions } from '../src/game/companions';

const sceneAt = (index: number) => { const sim = new CampaignSim({ hero: 'bard', godMode: true, seed: 71 }); (sim as any).setScene(index, false); return sim; };
const confirm = (sim: CampaignSim) => { const cmd = emptyCommand(); cmd.interactPress = true; sim.hitstop = 0; sim.step(1 / 60, cmd); };

describe('expanded authored campaign', () => {
  it('preserves every original dialogue beat in order, including peaceful sacred scenes', () => {
    for (const scene of CAMPAIGN_ROUTE) {
      const source = CAMPAIGN_STORY.find(s => s.id === scene.id)!;
      expect(scene.beats.filter(b => b.id?.startsWith('original-')).map(({ id, ...b }) => b)).toEqual(source.beats);
      expect(scene.beats.length).toBeGreaterThan(source.beats.length);
    }
    expect(CAMPAIGN_ROUTE[3].beats.some(b => b.encounter)).toBe(false);
    expect(CAMPAIGN_ROUTE[3].beats.filter(b => b.speaker === 'Jesus')).toHaveLength(8);
  });
  it('offers exactly three mutually exclusive reward decisions without mutating another attempt', () => {
    for (const index of [0, 5, 6]) {
      for (const option of [0, 1]) {
        const sim = sceneAt(index), other = sceneAt(index);
        sim.storyBeatIndex = sim.storyScene.beats.findIndex(b => b.choice);
        const choice = sim.pendingChoice!, selected = choice.options[option], forgone = choice.options[1 - option];
        expect(sim.chooseStoryOption(option)).toBe(true);
        expect(sim.storyBeat.id).toBe(selected.beats[0].id);
        expect(sim.storyScene.beats.some(b => b.id === forgone.beats[0].id)).toBe(false);
        expect(other.storyScene.beats.some(b => b.choice)).toBe(true);
        const visit = sim.storyBeat.visit!; sim.playerTf.x = visit.x; sim.playerTf.z = visit.z; confirm(sim);
        const rewards = campaignInventory(sim.rewards.profile, sim.player.hero).items.filter(i => i.campaign?.reward === selected.beats[0].rewardItem!.id);
        expect(rewards).toHaveLength(1); expect(rewards[0].owner).toBe(sim.player.hero);
      }
    }
  });
  it.each(CAMPAIGN_ROUTE.map(s => [s.zone, s] as const))('connects optional rewards, discoveries and combat spawns in %s', (id, scene) => {
    const grid = buildCampaignCell(id as CampaignCellId).grid, from = { x: scene.spawn[0], z: scene.spawn[1] };
    const beats = scene.beats.flatMap(b => b.choice ? b.choice.options.flatMap(o => o.beats) : [b]);
    const points = [...beats.flatMap<{ x: number; z: number; radius: number }>(b => b.visit ? [{ ...b.visit, radius: b.visit.radius ?? 2.5 }] : b.encounter?.enemies.map(([, x, z]) => ({ x, z, radius: 1.4 })) ?? []), ...CAMPAIGN_DISCOVERIES[id as CampaignCellId].map(d => ({ ...d, radius: 1.5 }))];
    for (const target of points) expect(findObjectiveRoute(grid, from, target).length, `${target.x},${target.z}`).toBeGreaterThan(0);
  });
});

describe('one progression system and durable campaign rewards', () => {
  it('awards the actual hero, applies their existing attributes and never banks XP twice', () => {
    const profile = newProfile(), sim = new CampaignSim({ hero: 'bard', campaignProfile: profile });
    profile.heroes.christian.attributes.hp = 2; profile.heroes.christian.attributes.magic = 3; profile.heroes.christian.level = 4;
    sim.reward('test-bard', 'Kindness', 500);
    expect(profile.heroes.bard.level).toBe(2); expect(profile.heroes.bard.attributePoints).toBe(1); expect(profile.heroes.natalie.xp).toBe(0);
    (sim as any).setScene(2, false);
    expect(sim.opts.heroLevel).toBe(4); expect(sim.opts.heroAttributes.hp).toBe(2); expect(sim.player.focusMax).toBe(130);
    sim.reward('test-christian', 'Work', 36);
    const xp = profile.xp, heroXp = profile.heroes.christian.xp, stats = { ...profile.stats }, gold = profile.silver;
    const result = sim.rewards.finish('christian', false, [], 0);
    expect(result.heroXp).toEqual({ bard: 500, christian: 36 }); expect(profile.xp).toBe(xp); expect(profile.heroes.christian.xp).toBe(heroXp);
    expect(profile.stats).toEqual(stats); expect(profile.leaderboards.boards.score).toHaveLength(0); expect(profile.silver).toBe(gold);
    expect(sim.rewards.finish('christian', true, [], 0)).toBe(result); expect(profile.campaign!.completed).toEqual([]);
  });
  it('deduplicates an action per attempt and pays 25% on replay, including after export/reload', () => {
    const p = newProfile(), first = new CampaignRewards(p);
    expect(first.award('quest', 'natalie', 'Pages', 36)?.xp).toBe(36);
    expect(first.award('quest', 'natalie', 'Pages', 36)).toBeNull();
    const q = importProfile(exportProfile(p))!, again = new CampaignRewards(q);
    expect(again.award('quest', 'natalie', 'Pages', 36)).toMatchObject({ replay: true, xp: 9 });
    expect(again.award('quest', 'christian', 'Work', 36)).toMatchObject({ replay: false, xp: 36 });
    expect(q.heroes.natalie.xp).toBe(45);
  });
  it('uses identical shared hero state when Horde rewards are banked', () => {
    const p = newProfile(); grantCharacterXp(p, 'christian', 490);
    const oldGold = p.silver;
    const result = bankRun(p, { hero: 'christian', rounds: 1, kills: 5, extracted: false, difficulty: 'warden', bestCombo: 0, pack: [], salvaged: 0 });
    expect(p.heroes.christian.level).toBe(2); expect(p.heroes.christian.attributePoints).toBe(1); expect(simOptionsFor(p, 'christian').heroLevel).toBe(2);
    expect(p.heroes.christian.silver).toBeGreaterThan(0);
    expect(result.goldBreakdown).toEqual({ newRecords: 60, difficulty: 4, pilgrimage: 0, market: 0 });
    expect(result.gold).toBe(64); expect(p.silver).toBe(oldGold + 64);
  });
});

describe('character Silver, profile Gold and separate story storage', () => {
  it('preserves old shared purchasing power and safely round-trips new purses', () => {
    const p = migrate({ version: 4, silver: 1732, heroes: { natalie: { silver: 17 }, christian: { silver: -4 } } });
    expect(p.silver).toBe(1732); expect(p.heroes.bard.silver).toBe(0); expect(p.heroes.christian.silver).toBe(0);
    expect(exchangeSilver(p, 'natalie', 10)).toBe(true); expect(p.heroes.natalie.silver).toBe(7); expect(p.silver).toBe(1742);
    for (const amount of [-1, 0, 0.5, NaN, Infinity, 8]) expect(exchangeSilver(p, 'natalie', amount)).toBe(false);
    expect(importProfile(exportProfile(p))!.heroes.natalie.silver).toBe(7);
  });
  it('rolls bounded strictly-positive enemy drops without perturbing combat RNG', () => {
    const rng = new Rng(55), rolls = Array.from({ length: 10000 }, () => enemySilver(rng, 1, false));
    expect(Math.min(...rolls)).toBe(1); expect(Math.max(...rolls)).toBe(5); expect(rolls.reduce((a, b) => a + b) / rolls.length).toBeGreaterThan(1.5);
    expect(rolls.reduce((a, b) => a + b) / rolls.length).toBeLessThan(1.9);
    const elite = Array.from({ length: 1000 }, () => enemySilver(rng, 999, true)); expect(Math.min(...elite)).toBeGreaterThan(0); expect(Math.max(...elite)).toBeLessThanOrEqual(33);
  });
  it.each(Object.keys(ENEMIES) as EnemyId[])('pays Silver exactly once for %s', id => {
    const sim = new Sim({ hero: 'christian', seed: 8 }), credited: number[] = [];
    sim.onSilverDrop = (_h, n) => credited.push(n);
    const e = sim.spawnEnemy(id, 0, 10); sim.killEnemy(e, 'other', 'other'); sim.killEnemy(e, 'other', 'other');
    expect(credited).toHaveLength(1); expect(credited[0]).toBeGreaterThan(0); expect(Number.isInteger(credited[0])).toBe(true); expect(sim.damageOwners.size).toBe(0);
  });
  it('attributes companion kills separately and retains a delayed hit’s original hero', () => {
    const sim = new Sim({ hero: 'christian', seed: 8 }), credited: string[] = [];
    sim.onSilverDrop = (h, _n, slot) => credited.push(`${h}:${slot}`);
    spawnCompanions(sim, [{ hero: 'natalie', level: 1, human: true }]);
    const e = sim.spawnEnemy('orc_grunt', 0, 10); sim.damageEnemy(e, 10000, { source: 'magic', companion: 0 });
    const other = sim.spawnEnemy('orc_grunt', 0, 10); sim.damageEnemy(other, 1, { source: 'magic' });
    sim.player.hero = 'bard'; sim.killEnemy(other, 'magic', 'burn');
    expect(credited).toEqual(['natalie:0', 'christian:-1']);
  });
  it('filters character ownership, retains legacy gear and prevents duplicate relic modifiers', () => {
    const p = newProfile(), owned = { ...rollItem(new Rng(1), 5, { slot: 'relic' }), owner: 'natalie' as const }, legacy = rollItem(new Rng(2), 5);
    p.stash.push(owned, legacy);
    expect(characterItems(p, 'christian')).toEqual([legacy]); expect(characterItems(p, 'natalie')).toHaveLength(2);
    expect(equipCharacterItem(p, 'christian', owned)).toBe(false);
    expect(equipCharacterItem(p, 'natalie', owned, 'relic1')).toBe(true); expect(equipCharacterItem(p, 'natalie', owned, 'relic2')).toBe(true);
    expect(p.equipped.natalie.relic1).toBeUndefined(); expect(equippedItems(p, 'natalie')).toEqual([owned]);
    p.equipped.christian.relic1 = owned.uid; expect(equippedItems(p, 'christian')).toEqual([]);
    const sim = new Sim({ hero: 'natalie' }); for (let i = 0; i < 100; i++) sim.bankLoot(rollItem(new Rng(i + 1), 5));
    expect(sim.pack).toHaveLength(100); expect(sim.salvaged).toBe(0); expect(characterItems(p, 'natalie', sim.pack)).toHaveLength(102);
  });
  it('can deliver Player Two loot to their own profile without also entering Player One’s pack', () => {
    const sim = new Sim({ hero: 'christian', seed: 9 }), p2 = newProfile();
    sim.onLootDrop = (item, slot) => { if (slot !== 0) return false; p2.stash.push(item); return true; };
    sim.rollLoot({ elite: false, def: { id: 'masked_eight' } }, 'natalie', 0);
    expect(p2.stash).toHaveLength(1); expect(p2.stash[0].owner).toBe('natalie'); expect(sim.pack).toHaveLength(0);
  });
  it('requires replay warnings for campaign sales, blocks Archive auctions and pays only the story purse', () => {
    const p = newProfile(); p.rank = 10;
    const item = { ...rollItem(new Rng(3), 5), owner: 'natalie' as const, campaign: { mission: 1, reward: 'manuscript', essential: true } }, context = { mode: 'campaign' as const, point: { mission: 1, scene: 0, beat: 0 } };
    grantCampaignItem(p, 'natalie', item, context.point);
    expect(campaignSaleWarning(item)).toContain('replaying Mission 01');
    expect(sellCharacterItem(p, 'christian', item.uid, true, [], context)).toBe(false); expect(sellCharacterItem(p, 'natalie', item.uid, false, [], context)).toBe(false);
    expect(sellItem(p, item.uid)).toBe(0); expect(listItem(p, item.uid, 10, true)).toBe(false); expect(campaignInventory(p, 'natalie').items).toContain(item);
    const gold = p.silver; expect(sellCharacterItem(p, 'natalie', item.uid, true, [], context)).toBe(true); expect(p.silver).toBe(gold); expect(campaignInventory(p, 'natalie').silver).toBeGreaterThan(0); expect(p.heroes.natalie.silver).toBe(0);
  });
  it('buys from the actual character purse without a buy/sell/exchange profit loop', () => {
    const p = newProfile(), story = campaignInventory(p, 'christian'); story.silver = 100;
    for (const good of CAMPAIGN_GOODS) {
      expect(buyCampaignItem(p, 'natalie', good.id)).toBe(false); expect(buyCampaignItem(p, 'christian', good.id)).toBe(true);
      const it = story.items.at(-1)!; expect(it.owner).toBe('christian'); expect(sellPrice(p, it)).toBeLessThan(good.price);
      const before = story.silver; expect(sellCharacterItem(p, 'christian', it.uid, false, [], { mode: 'campaign' })).toBe(true); expect(story.silver - before).toBeLessThan(good.price); expect(exchangeSilver(p, 'christian', story.silver, 'campaign')).toBe(false);
    }
  });
});

describe('Natalie’s recoverable Lothen stealth escort', () => {
  it('conceals nearby friends, breaks on attack, and does not spend light on dialogue', () => {
    const sim = sceneAt(6), party = sim.party; party.action('lothen-carry');
    expect(party.friends).toHaveLength(4); expect(sim.isConcealed(sim.playerTf.x, sim.playerTf.z)).toBe(true);
    sim.storyBeatIndex = sim.storyScene.beats.findIndex(b => b.id === 'original-0');
    const before = party.charge; sim.cmd = emptyCommand(); party.step(1); expect(party.charge).toBe(before);
    sim.cmd.light = true; party.step(0.1); expect(party.revealT).toBeGreaterThan(0); expect(sim.isConcealed(sim.playerTf.x, sim.playerTf.z)).toBe(false);
    sim.cmd = emptyCommand(); party.step(3.1); expect(sim.isConcealed(sim.playerTf.x, sim.playerTf.z)).toBe(true);
    expect(sim.playerActor.maxHp).toBeGreaterThan(0); expect(sim.isConcealed(1000, 1000)).toBe(false);
  });
  it('allows an empty device to recover at every shelter and requires the whole party', () => {
    const sim = sceneAt(6), party = sim.party; party.action('lothen-carry'); sim.cmd = emptyCommand();
    for (const shelter of LOTHEN_SHELTERS) {
      party.charge = 0; party.lothen!.lit = false; sim.playerTf.x = shelter.x; sim.playerTf.z = shelter.z; party.step(2);
      expect(party.charge).toBeGreaterThan(20); expect(party.lit).toBe(true);
    }
    sim.playerTf.x = -10; sim.playerTf.z = 225; party.step(0.1);
    for (const friend of party.friends) { friend.x = -10; friend.z = 224; }
    expect(party.ready(true)).toBe(true); party.friends[0].z = 201; expect(party.ready(true)).toBe(false);
    party.action('lothen-off'); expect(party.ready(true)).toBe(false);
  });
  it('exposed watchers raise one finite alarm, not endless waves', () => {
    const sim = sceneAt(6), party = sim.party; party.action('lothen-carry'); party.lothen!.lit = false;
    const patrol = sim.storyActors.find(a => a.id === 'patrol-factory')!; patrol.x = -10; patrol.z = 220; patrol.yaw = 0;
    (party as any).detect(5); const count = sim.aliveEnemies().length;
    expect(party.suspicion).toBe(100); expect(party.alarmRaised).toBe(true); expect(count).toBeGreaterThan(0);
    (party as any).detect(10); expect(sim.aliveEnemies()).toHaveLength(count);
    party.lothen!.lit = true; for (const friend of party.friends) { friend.x = -10; friend.z = 225; }
    (party as any).detect(1); expect(party.suspicion).toBeLessThan(100);
  });
});
