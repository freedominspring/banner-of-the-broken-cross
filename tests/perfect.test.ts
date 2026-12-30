import { describe, expect, it } from 'vitest';
import { Sim, PERFECT_DURATION } from '../src/game/sim';
import { CampaignSim } from '../src/game/campaign-sim';
import { HordeTowerSim } from '../src/game/horde-tower';
import { emptyCommand } from '../src/game/types';
import { stepPlayer } from '../src/game/player';
import { compTf, hitCompanion, joinCoopCompanion, removeCompanion, spawnCompanions, stepCompanions } from '../src/game/companions';
import { perfectModeLabel } from '../src/game/ui/hud-ornaments';
import type { HeroId } from '../src/game/data/heroes';

function sim() {
  const s = new Sim({ hero: 'christian', seed: 73, demo: false });
  s.phase = 'combat'; s.round = 2; s.spawnTimer = 1000; s.toSpawn = 1000;
  s.player.idleT = -1000;
  return s;
}
function target(s: Sim, elite = false) {
  const e = s.spawnEnemy('hooded_servant', s.playerTf.x + 5, s.playerTf.z + 5, { elite });
  s.world.flush(); s.rebuildHash(); s.drain();
  return e;
}
function kill(s: Sim, source = 'melee', kind = 'light', elite = false) {
  const e = target(s, elite); s.killEnemy(e, source, kind); return e;
}

describe('fixed Perfect window', () => {
  it('starts at tier III and only grades subsequent kills', () => {
    const s = sim(); s.addMeter(440);
    kill(s);
    expect(s.player.tier).toBe(3); expect(s.perfectRemaining()).toBe(PERFECT_DURATION);
    expect(s.stats.perfectKills).toBe(0); expect(s.stats.valorEarned).toBe(60);
    kill(s, 'gun');
    expect(s.stats.perfectKills).toBe(1); expect(s.stats.perfectBonusValor).toBe(30);
    expect(s.stats.valorEarned).toBe(150);
  });

  it('never refreshes from kills or positive meter gains', () => {
    const s = sim(); s.time = 7; s.addMeter(450);
    const end = s.player.perfectUntil;
    for (const time of [8, 20, 36.999]) { s.time = time; kill(s); s.addMeter(500); expect(s.player.perfectUntil).toBe(end); }
    expect(s.stats.perfectKills).toBe(3); expect(s.perfectRemaining()).toBeCloseTo(.001);
  });

  it.each([[29.999, true], [30, false], [30.001, false]])('grades the expiry boundary at %s seconds', (time, perfect) => {
    const s = sim(); s.addMeter(450); s.time = time;
    const e = kill(s, 'magic', 'burn');
    expect(s.stats.perfectKills).toBe(perfect ? 1 : 0);
    expect(s.stats.valorEarned).toBe(perfect ? 90 : 60);
    expect(s.drain()).toContainEqual(expect.objectContaining({ t: 'enemyDeath', e, perfect }));
  });

  it('survives damage and an accepted ultimate without restarting', () => {
    const s = sim(); s.addMeter(450); s.time = 3;
    s.hitPlayer(null, 1, { fromX: s.playerTf.x, fromZ: s.playerTf.z - 2, unblockable: true });
    expect(s.player.meter).toBe(337.5); expect(s.perfectRemaining()).toBe(27);
    s.addMeter(450); s.player.state = 'free';
    stepPlayer(s, 0, { ...emptyCommand(), ultimate: true });
    expect(s.player.meter).toBe(0); expect(s.player.tier).toBe(0);
    expect(s.player.ultT).toBeGreaterThan(0); expect(s.player.perfectUntil).toBe(30);
    kill(s); expect(s.stats.perfectKills).toBe(1);
  });

  it('requires a below-tier-III meter after expiry before another window', () => {
    const s = sim(); s.addMeter(450); s.time = 5;
    s.addMeter(-100); s.addMeter(100); // a dip/refill during the window cannot rearm it
    s.time = 30; s.addMeter(1000); kill(s); s.addMeter(0);
    expect(s.perfectRemaining()).toBe(0); expect(s.stats.perfectKills).toBe(0);
    s.addMeter(-1); expect(s.player.perfectArmed).toBe(true);
    s.addMeter(1); expect(s.player.perfectUntil).toBe(60); expect(s.perfectRemaining()).toBe(30);
  });

  it('can rearm at expiry if an ultimate left the meter below tier III', () => {
    const s = sim(); s.addMeter(450);
    stepPlayer(s, 0, { ...emptyCommand(), ultimate: true });
    s.time = 30; s.addMeter(450);
    expect(s.player.perfectUntil).toBe(60);
  });

  it('uses simulation time, including slow motion and hitstop, and freezes without stepping', () => {
    const s = sim(); s.addMeter(450); const end = s.player.perfectUntil;
    s.timeScale = .5; s.step(2, emptyCommand());
    expect(s.time).toBe(1); expect(s.perfectRemaining()).toBe(29);
    s.hitstop = .5; s.step(.25); expect(s.perfectRemaining()).toBe(29);
    s.step(.25); expect(s.perfectRemaining()).toBe(29);
    s.step(0); expect(s.perfectRemaining()).toBe(29);
    s.phase = 'over'; s.step(100); expect(s.perfectRemaining()).toBe(29);
    expect(s.player.perfectUntil).toBe(end);
  });
});

describe('Perfect scoring', () => {
  it.each([
    ['melee', 'light', false, 60], ['gun', 'gun', false, 60], ['magic', 'spell', false, 60],
    ['magic', 'burn', false, 60], ['other', 'trap', false, 60], ['melee', 'heavy', false, 90],
    ['melee', 'finisher', false, 130], ['magic', 'burn', true, 250],
  ] as const)('adds 50%% to %s/%s (elite=%s, base=%s) without changing its technique', (source, kind, elite, base) => {
    const s = sim(); s.addMeter(450);
    const e = target(s, elite);
    if (kind === 'finisher') {
      s.round = 1; // Isolate the finisher reward from the later-wave pressure award.
      const enemy = s.world.get(e, 'enemy')!, position = s.world.get(e, 'tf')!;
      enemy.state = 'knockdown'; enemy.finisherT = 1;
      position.x = s.playerTf.x; position.z = s.playerTf.z + 1;
      s.rebuildHash();
      stepPlayer(s, 0, { ...emptyCommand(), interactPress: true });
    } else s.killEnemy(e, source, kind);
    expect(s.stats.valorEarned).toBe(base * 1.5); expect(s.stats.perfectBonusValor).toBe(base * .5);
    expect(s.stats.perfectKills).toBe(1); expect(s.stats.kills).toBe(1);
    expect(s.stats.gunKills).toBe(source === 'gun' ? 1 : 0);
    expect(s.stats.magicKills).toBe(source === 'magic' ? 1 : 0);
    expect(s.stats.meleeKills).toBe(source !== 'gun' && source !== 'magic' ? 1 : 0);
    expect(s.roundFinishers).toBe(kind === 'finisher' ? 1 : 0);
    s.killEnemy(e, source, kind); expect(s.stats.perfectKills).toBe(1); expect(s.stats.valorEarned).toBe(base * 1.5);
  });

  it('records the actual rounded bonus after existing Valor modifiers', () => {
    const s = sim(); s.opts.persistentBonus.valorMul = 1.15; s.opts.persistentBonus.valorFinisher = 3;
    s.player.lamps.push('eastern'); s.player.showman = 7; s.addMeter(450);
    kill(s, 'melee', 'finisher');
    const normal = Math.round(133 * 1.32), bonus = Math.round(normal * .5);
    expect(s.stats.valorEarned).toBe(normal + bonus); expect(s.stats.perfectBonusValor).toBe(bonus);
    expect(s.player.perfectBonusValor).toBe(bonus);
  });

  it('does not increase hit, objective, or round bonuses, Silver, or loot', () => {
    const plain = sim(), perfect = sim(); perfect.addMeter(450);
    const a = target(plain), b = target(perfect);
    const pressure = plain.world.get(a, 'actor')!.maxHp * 0.7;
    plain.damageEnemy(a, pressure, { source: 'gun' }); perfect.damageEnemy(b, pressure, { source: 'gun' });
    expect(plain.stats.valorEarned).toBe(10); expect(perfect.stats.valorEarned).toBe(10);
    plain.addValor(100, 0, 0); perfect.addValor(100, 0, 0);
    plain.killEnemy(a, 'gun', 'gun'); perfect.killEnemy(b, 'gun', 'gun');
    expect(perfect.silverEarned).toEqual(plain.silverEarned); expect(perfect.pack).toEqual(plain.pack);
    expect(perfect.stats.valorEarned - plain.stats.valorEarned).toBe(30);
    plain.endRound(); perfect.endRound();
    expect(perfect.lastRoundSummary?.bonus).toBe(plain.lastRoundSummary?.bonus);
    expect(perfect.lastRoundSummary).toMatchObject({ perfectKills: 1, perfectBonusValor: 30, valor: 200, bonus: 200, points: 400 });
    perfect.startRound(); expect(perfect.roundPerfectKills).toBe(0); expect(perfect.roundPerfectBonusValor).toBe(0);
    expect(perfect.stats.perfectKills).toBe(1);
  });

  it('grades a Consumed hero kill but never reports a bonus that was not paid', () => {
    const s = sim(); s.player.hero = 'wayward'; s.addMeter(450); s.player.consumed = true;
    kill(s); expect(s.stats.perfectKills).toBe(1); expect(s.stats.perfectBonusValor).toBe(0); expect(s.stats.valorEarned).toBe(0);
  });

  it('cannot count or pay a Perfect kill twice through a currency callback', () => {
    const s = sim(); s.addMeter(450); const e = target(s);
    s.onSilverDrop = () => s.killEnemy(e, 'magic', 'burn');
    s.killEnemy(e, 'melee', 'light');
    expect(s.stats.perfectKills).toBe(1); expect(s.stats.perfectBonusValor).toBe(30);
    expect(s.stats.valorEarned).toBe(90); expect(s.stats.kills).toBe(1);
  });
});

describe('Perfect ownership', () => {
  it('companion kills cannot fill P1 meter or borrow P1 Perfect or Showman', () => {
    const s = sim(); spawnCompanions(s, [{ hero: 'natalie', level: 1, human: true }]); s.world.flush();
    const c = s.companions[0]; s.addMeter(440); s.player.showman = 15;
    s.damageEnemy(target(s), 10000, { source: 'magic', companion: c.slot });
    expect(s.player.meter).toBe(440); expect(c.meter).toBe(10); expect(s.stats.perfectKills).toBe(0);
    expect(s.stats.valorEarned).toBe(70); // normal kill plus bounded half-health pressure reward
    expect(s.player.killsNoHit).toBe(0);
    s.addMeter(10); s.damageEnemy(target(s), 10000, { source: 'magic', companion: c.slot });
    expect(s.stats.perfectKills).toBe(0); expect(c.meter).toBe(20); expect(s.player.perfectKills).toBe(0);
  });

  it('P2 earns their own Perfect, independent even when both players use the same hero', () => {
    const s = sim(); spawnCompanions(s, [{ hero: 'christian', level: 1, human: true }]); s.world.flush();
    const c = s.companions[0]; s.addMeter(440, c.hero, c.slot);
    s.damageEnemy(target(s), 10000, { source: 'magic', companion: c.slot });
    expect(c.tier).toBe(3); expect(s.player.meter).toBe(0); expect(s.stats.perfectKills).toBe(0);
    s.time = 4; s.damageEnemy(target(s), 10000, { source: 'magic', companion: c.slot });
    expect(c.perfectKills).toBe(1); expect(c.perfectBonusValor).toBe(30); expect(c.perfectUntil).toBe(30);
    expect(s.perfectRemaining()).toBe(0); expect(s.perfectRemaining(c.hero, c.slot)).toBe(26);
    kill(s); expect(s.stats.perfectKills).toBe(1); expect(s.player.perfectKills).toBe(0);
    hitCompanion(s, c, 1, compTf(s, c).x, compTf(s, c).z - 2);
    expect(c.meter).toBe(337.5); expect(c.perfectUntil).toBe(30);
    stepCompanions(s, 0, emptyCommand(), { ...emptyCommand(), ultimate: true });
    expect(c.ultCd).toBe(20); expect(c.perfectUntil).toBe(30);
  });

  it('AI companions can earn Perfect with their own kills', () => {
    const s = sim(); spawnCompanions(s, [{ hero: 'edmund', level: 1 }]); s.world.flush();
    const c = s.companions[0]; s.addMeter(450, c.hero, c.slot);
    s.damageEnemy(target(s), 10000, { source: 'melee', companion: c.slot });
    expect(c.perfectKills).toBe(1); expect(s.stats.perfectBonusValor).toBe(30); expect(s.player.meter).toBe(0);
  });

  it('uses the last damage owner when another hero has an active window', () => {
    const s = sim(), e = target(s); s.addMeter(450);
    s.damageEnemy(e, 1, { source: 'magic' });
    spawnCompanions(s, [{ hero: 'natalie', level: 1 }]); s.world.flush();
    s.damageEnemy(e, 10000, { source: 'magic', companion: 0 });
    expect(s.stats.perfectKills).toBe(0); expect(s.companions[0].meter).toBe(10);
  });

  it.each([[29.9, true], [30, false]])('checks the original hero window when a burn kills at %ss after a switch', (time, perfect) => {
    const s = sim(); s.addMeter(450); const e = target(s), a = s.world.get(e, 'actor')!;
    s.damageEnemy(e, 1, { source: 'magic' }); a.hp = 1; s.applyBurn(e, 2, 100);
    s.player.hero = 'edmund'; s.time = time; s.stepStatus(.1);
    expect(s.stats.perfectKills).toBe(perfect ? 1 : 0); expect(s.player.meter).toBe(0);
    expect(s.perfectState('christian').meter).toBe(450); expect(s.damageOwners.has(e)).toBe(false);
  });

  it('a new hero window cannot grade damage from an earlier hero', () => {
    const s = sim(), e = target(s), a = s.world.get(e, 'actor')!;
    s.damageEnemy(e, 1, { source: 'magic' }); a.hp = 1; s.applyBurn(e, 2, 100);
    s.player.hero = 'edmund'; s.addMeter(450); s.stepStatus(.1);
    expect(s.stats.perfectKills).toBe(0); expect(s.perfectState('christian').meter).toBe(10);
  });

  it('preserves delayed companion ownership after removal and state after reconnecting', () => {
    const s = sim(); spawnCompanions(s, [{ hero: 'natalie', level: 1, human: true }]); s.world.flush();
    const c = s.companions[0]; s.addMeter(450, c.hero, c.slot);
    const e = target(s), a = s.world.get(e, 'actor')!;
    s.damageEnemy(e, 1, { source: 'magic', companion: c.slot }); a.hp = 1; s.applyBurn(e, 2, 100, { hero: c.hero, companion: c.slot });
    removeCompanion(s, c.slot); s.world.flush(); s.time = 10; s.stepStatus(.1);
    expect(s.stats.perfectKills).toBe(1); expect(s.player.meter).toBe(0);
    const again = joinCoopCompanion(s, { hero: 'natalie', level: 1 }, c.slot)!;
    expect(again.perfectKills).toBe(1); expect(again.perfectUntil).toBe(30);
  });

  it.each([true, false])('grades the burn owner independently of a subsequent direct attacker (original Perfect=%s)', originalPerfect => {
    const s = sim(), e = target(s), a = s.world.get(e, 'actor')!;
    if (originalPerfect) s.addMeter(450);
    s.applyBurn(e, 2, 100);
    s.player.hero = 'edmund'; if (!originalPerfect) s.addMeter(450);
    s.damageEnemy(e, 1, { source: 'other' }); a.hp = 1; s.stepStatus(.1);
    expect(s.stats.perfectKills).toBe(originalPerfect ? 1 : 0);
    expect(s.perfectState('christian').perfectKills).toBe(originalPerfect ? 1 : 0);
    expect(s.player.perfectKills).toBe(0);
  });
});

describe('campaign and Horde transitions', () => {
  it('selects each hero meter immediately on campaign switches and retains the original expiry', () => {
    const s = new CampaignSim({ hero: 'christian', seed: 73 });
    const original = s.player.hero, other: HeroId = original === 'edmund' ? 'christian' : 'edmund';
    s.addMeter(450); s.time = 8;
    (s as any).setHero(other); expect(s.player.meter).toBe(0); expect(s.perfectRemaining()).toBe(0);
    s.addMeter(100); (s as any).setHero(original);
    expect(s.player.meter).toBe(450); expect(s.perfectRemaining()).toBe(22);
    const index = ((s as any).scenes as { hero: HeroId }[]).findIndex(scene => scene.hero === other);
    if (index >= 0) { (s as any).setScene(index, false); expect(s.player.meter).toBe(100); }
    (s as any).setHero(original); expect(s.player.perfectUntil).toBe(30);
    s.time = 31; expect(s.perfectRemaining()).toBe(0); s.addMeter(100); expect(s.player.perfectUntil).toBe(30);
  });

  it('adds only kill Valor in Campaign and retains the normal XP receipt', () => {
    const s = new CampaignSim({ hero: 'christian', seed: 73 }); s.addMeter(450);
    const before = s.valor; kill(s);
    expect(s.valor - before).toBe(90); expect(s.stats.perfectBonusValor).toBe(30);
    expect(s.rewards.receipts.at(-1)).toMatchObject({ xp: 4, valor: 0 });
  });

  it('keeps Horde tier and timer across round summaries', () => {
    const s = new HordeTowerSim({ hero: 'christian', seed: 73, godMode: true });
    const plain = new HordeTowerSim({ hero: 'christian', seed: 73, godMode: true });
    plain.startRound(); kill(plain); const bonus = Math.round(plain.stats.valorEarned * .5);
    s.startRound(); s.addMeter(450); s.time = 10; kill(s); s.endRound();
    expect(s.lastRoundSummary).toMatchObject({ perfectKills: 1, perfectBonusValor: bonus });
    expect(s.perfectRemaining()).toBe(20); s.startRound(); expect(s.player.perfectUntil).toBe(30);
  });
});

describe('Perfect display and accepted spell events', () => {
  it('shows the remaining time and bonus compactly, hiding the exact expiry', () => {
    expect(perfectModeLabel(30)).toBe('PERFECT 30s · +50% kill Valor');
    expect(perfectModeLabel(29.1)).toBe('PERFECT 30s · +50% kill Valor');
    expect(perfectModeLabel(.001)).toBe('PERFECT 1s · +50% kill Valor');
    expect(perfectModeLabel(0)).toBe(''); expect(perfectModeLabel(-1)).toBe('');
  });

  it('emits player spell art only for accepted abilities and ultimates', () => {
    const s = sim(); s.player.hero = 'edmund'; s.player.focus = 0;
    stepPlayer(s, 0, { ...emptyCommand(), ability1: true, ultimate: true });
    expect(s.drain().some(e => e.t === 'spellFx')).toBe(false);
    s.player.focus = 100; stepPlayer(s, 0, { ...emptyCommand(), ability1: true });
    expect(s.drain()).toContainEqual({ t: 'spellFx', id: 'edmund:ability1', x: s.playerTf.x, y: s.playerTf.y + 1.2, z: s.playerTf.z });
    s.player.state = 'free'; s.addMeter(450); stepPlayer(s, 0, { ...emptyCommand(), ultimate: true });
    expect(s.drain()).toContainEqual(expect.objectContaining({ t: 'spellFx', id: 'edmund:ultimate' }));
  });

  it('emits the Mercy/Wrath slot and P2 primary, ultimate and ability slots', () => {
    const s = sim(); s.player.hero = 'wayward'; s.player.grief = 100;
    stepPlayer(s, 0, { ...emptyCommand(), ability2: true });
    expect(s.drain()).toContainEqual(expect.objectContaining({ t: 'spellFx', id: 'wayward:ability2' }));
    spawnCompanions(s, [{ hero: 'natalie', level: 1, human: true }]); s.world.flush();
    const c = s.companions[0]; c.abilityCd = 0;
    stepCompanions(s, 0, emptyCommand(), { ...emptyCommand(), firePress: true, ultimate: true, ability2: true });
    const ids = s.drain().filter(e => e.t === 'spellFx').map(e => e.id);
    expect(ids).toEqual(['natalie:primary', 'natalie:ability2', 'natalie:ultimate']);
    stepCompanions(s, 0, emptyCommand(), { ...emptyCommand(), firePress: true, ultimate: true, ability2: true });
    expect(s.drain().some(e => e.t === 'spellFx')).toBe(false);
  });
});
