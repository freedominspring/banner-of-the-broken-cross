import { afterEach, describe, expect, it, vi } from 'vitest';
import { newProfile } from '../src/game/meta/save';
import { grantCharacterXp } from '../src/game/meta/progression';
import { EndLevelProgression, ATTRIBUTE_CHOICES, levelUpSounds } from '../src/game/meta/end-level-progression';
import { CampaignRewards } from '../src/game/meta/campaign-rewards';
import { bankRun } from '../src/game/meta/rewards';
import { announceLevelUps } from '../src/game/ui/level-up-audio';
import { AudioEngine } from '../src/engine/audio';
import { Sim } from '../src/game/sim';
afterEach(() => vi.useRealTimers());
describe('end-of-match progression', () => {
  it('counts multiple levels even if points were spent during play', () => {
    const p = newProfile(1), l = new EndLevelProgression(); l.register(p, 'christian'); grantCharacterXp(p, 'christian', 2100);
    p.heroes.christian.attributePoints--; p.heroes.christian.attributes.hp++;
    expect(l.report().characters[0]).toMatchObject({ from: 1, level: 4, gained: 3, remaining: 2 });
    expect(levelUpSounds(l.report()).filter(id => id === 'ui.levelUp')).toHaveLength(3); expect(l.canContinue()).toBe(false);
  });
  it('includes all campaign heroes without awarding end XP twice', () => {
    const p = newProfile(1), l = new EndLevelProgression(), rewards = new CampaignRewards(p); l.register(p, 'bard');
    rewards.award('tavern', 'bard', 'Tavern', 1300); rewards.award('camp', 'christian', 'Camp', 600); rewards.award('friends', 'natalie', 'Friends', 600);
    const levels = Object.values(p.heroes).map(h => h.level); rewards.finish('christian', true, [], 0); rewards.finish('christian', true, [], 0);
    expect(Object.values(p.heroes).map(h => h.level)).toEqual(levels); expect(l.pending().map(c => c.hero).sort()).toEqual(['bard', 'christian', 'natalie']);
    expect(levelUpSounds(l.report()).filter(id => id === 'ui.levelUp')).toHaveLength(4);
  });
  it('includes horde companion levels only after XP is banked at match end', () => {
    const p = newProfile(1), l = new EndLevelProgression(); l.register(p, 'christian'); expect(l.canContinue()).toBe(true);
    bankRun(p, { hero: 'christian', companions: ['natalie'], rounds: 6, kills: 100, extracted: false, difficulty: 'warden', bestCombo: 0, pack: [], salvaged: 0 });
    expect(l.pending().map(c => c.hero)).toContain('natalie'); expect(l.canContinue()).toBe(false);
  });
  it('retains disconnected P2 and deduplicates rejoin', () => {
    const p1 = newProfile(1), p2 = newProfile(2), l = new EndLevelProgression(); l.register(p1, 'christian'); l.register(p2, 'natalie'); grantCharacterXp(p2, 'natalie', 1300);
    l.register(JSON.parse(JSON.stringify(p2)), 'natalie'); expect(l.profile(p2.profileId)).toBe(p2);
    expect(l.pending()).toEqual([expect.objectContaining({ player: 'Player 2', hero: 'natalie', gained: 2 })]); expect(p1.heroes.natalie.level).toBe(1);
  });
  it('deduplicates a shared profile but tracks both characters', () => {
    const p = newProfile(1), l = new EndLevelProgression(); l.register(p, 'christian'); l.register(p, 'natalie'); grantCharacterXp(p, 'christian', 500); grantCharacterXp(p, 'natalie', 500);
    expect(l.report().profiles).toHaveLength(1); expect(l.pending()).toHaveLength(2);
  });
  it('requires old participant points without false chimes or unrelated obligations', () => {
    const p = newProfile(1); p.heroes.christian.attributePoints = 2; p.heroes.walter.attributePoints = 9;
    const l = new EndLevelProgression(); l.register(p, 'christian'); expect(l.pending()).toHaveLength(1); expect(levelUpSounds(l.report())).toEqual([]);
  });
  it.each(ATTRIBUTE_CHOICES)('spends/saves one $name point without changing Marks or Gold', ({ key }) => {
    const p = newProfile(1), l = new EndLevelProgression(), save = vi.fn(); p.heroes.christian.attributePoints = 1; l.register(p, 'christian');
    const marks = p.heroes.christian.marks, gold = p.silver; expect(l.spend(p.profileId, 'christian', key, save)).toBe(true);
    expect(save).toHaveBeenCalledExactlyOnceWith(p); expect(p.heroes.christian.attributes[key]).toBe(1); expect(l.canContinue()).toBe(true);
    expect(p.heroes.christian.marks).toBe(marks); expect(p.silver).toBe(gold); expect(l.spend(p.profileId, 'christian', key, save)).toBe(false);
  });
  it('rejects unrelated characters, unknown profiles and invalid attributes', () => {
    const p = newProfile(1), l = new EndLevelProgression(), save = vi.fn(); p.heroes.natalie.attributePoints = 1; l.register(p, 'christian');
    expect(l.spend(p.profileId, 'natalie', 'hp', save)).toBe(false); expect(l.spend('unknown', 'christian', 'hp', save)).toBe(false);
    expect(l.spend(p.profileId, 'christian', 'bad' as any, save)).toBe(false); expect(save).not.toHaveBeenCalled();
  });
  it('rolls back failed saves and keeps the gate locked', () => {
    const p = newProfile(1), l = new EndLevelProgression(); p.heroes.christian.attributePoints = 1; l.register(p, 'christian');
    expect(() => l.spend(p.profileId, 'christian', 'hp', () => { throw Error('quota'); })).toThrow('quota');
    expect(p.heroes.christian.attributes.hp).toBe(0); expect(p.heroes.christian.attributePoints).toBe(1); expect(l.canContinue()).toBe(false);
  });
  it('does not invent levels at cap or attributes for profile-only levels', () => {
    const p = newProfile(1); p.rank = 50; p.heroes.christian.level = 30; const l = new EndLevelProgression(); l.register(p, 'christian'); grantCharacterXp(p, 'christian', 999999);
    expect(l.report().characters[0].gained).toBe(0); expect(l.canContinue()).toBe(true); expect(levelUpSounds(l.report()).every(id => id === 'ui.profileLevelUp')).toBe(true);
  });
  it('plays one chime per earned character/profile level and cancels on teardown', () => {
    vi.useFakeTimers(); const p = newProfile(1), l = new EndLevelProgression(), sound = vi.fn(); l.register(p, 'christian'); grantCharacterXp(p, 'christian', 2100);
    const sequence = announceLevelUps(l.report(), sound); vi.runAllTimers(); expect(sound.mock.calls.flat()).toEqual(levelUpSounds(l.report())); sequence.stop();
    sound.mockClear(); const abandoned = announceLevelUps(l.report(), sound); abandoned.stop(); abandoned.stop(); vi.runAllTimers(); expect(sound).not.toHaveBeenCalled();
  });
  it.each(['ui.levelUp', 'ui.profileLevelUp'])('%s synthesizes three rising notes on the UI bus', id => {
    const audio: any = new AudioEngine(); audio.ctx = {}; audio.noise = {}; audio.tone = vi.fn(); expect(audio.synth(id, { delay: .1 })).toBe(true);
    expect(audio.tone).toHaveBeenCalledTimes(3); const calls = audio.tone.mock.calls;
    expect(calls[0][0]).toBeLessThan(calls[1][0]); expect(calls[1][0]).toBeLessThan(calls[2][0]); expect(calls.map((c: any[]) => c[5])).toEqual(['ui', 'ui', 'ui']); expect(calls[2][4].delay).toBeCloseTo(.28);
  });
  it('abandoning is not extraction and a second finish is ignored', () => {
    const sim = new Sim({ hero: 'christian' }); sim.finish('abandoned'); expect(sim.phase).toBe('over'); expect(sim.stats.extracted).toBe(false);
    expect(sim.drain()).toContainEqual({ t: 'runOver', reason: 'abandoned' }); sim.finish('extracted'); expect(sim.outcome).toBe('abandoned');
  });
});
