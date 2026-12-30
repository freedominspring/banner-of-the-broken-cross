import { afterEach, describe, expect, it, vi } from 'vitest';
import { VoiceLineSession, type SpeechHandle, type SpeechResult, type SpeechEngine } from '../src/game/voice-playback';
import { campaignSpeechCue, campaignSpeakerPosition } from '../src/game/campaign-speech';
import { CampaignSim } from '../src/game/campaign-sim';
import { emptyCommand } from '../src/game/types';
import { BarkDirector } from '../src/game/barks';
import type { Sim } from '../src/game/sim';
import { CinematicPlayer, type Slide } from '../src/game/cinematic/intro';
import { ENEMY_VOICE_BARKS } from '../src/game/voice-catalog';
import { VoiceAudioNotice, waitForVoiceAudio } from '../src/game/voice-status';
import type { AudioEngine } from '../src/engine/audio';

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(r => { resolve = r; }); return { promise, resolve }; }
function recording() {
  const finish = deferred<SpeechResult>();
  const handle: SpeechHandle = { finished: finish.promise, progress: .5, pause: vi.fn(), resume: vi.fn(), stop: vi.fn(() => finish.resolve({ reason: 'cancelled' })) };
  return { handle, finish };
}
const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };
const cue = (key = 'one') => ({ key, speaker: 'Christian', text: 'A complete spoken line.', required: true });

describe('recorded dialogue ownership', () => {
  it('locks immediately while loading, unlocks only at actual end, and never repeats a finished beat', async () => {
    const clip = recording(), loading = deferred<SpeechHandle>(), start = vi.fn(() => loading.promise);
    const session = new VoiceLineSession({ start });
    const result = session.sync(cue()); expect(session.ready('one')).toBe(false);
    session.update(20); expect(session.ready('one')).toBe(false);
    loading.resolve(clip.handle); await flush(); session.update(20);
    expect(session.ready('one')).toBe(false); expect(session.progress).toBe(.5);
    clip.finish.resolve({ reason: 'ended' }); expect(await result).toEqual({ reason: 'ended' });
    expect(session.ready('one')).toBe(true); void session.sync(cue()); await flush(); expect(start).toHaveBeenCalledTimes(1);
  });
  it('pauses a handle that arrives after a menu opens and does not count paused time toward timeouts', async () => {
    const clip = recording(), loading = deferred<SpeechHandle>();
    const session = new VoiceLineSession({ start: () => loading.promise });
    void session.sync(cue()); session.setPaused(true); session.update(500, true);
    loading.resolve(clip.handle); await flush(); expect(clip.handle.pause).toHaveBeenCalledOnce();
    session.update(500, true); expect(session.pending).toBe(true);
    session.setPaused(false); expect(clip.handle.resume).toHaveBeenCalledOnce();
  });
  it('stops stale loading completions after scene/load/exit rather than letting them speak in the new scene', async () => {
    const old = recording(), newer = recording(), oldLoad = deferred<SpeechHandle>();
    const start = vi.fn<SpeechEngine['start']>().mockImplementationOnce(() => oldLoad.promise).mockResolvedValue(newer.handle);
    const session = new VoiceLineSession({ start });
    const cancelled = session.sync(cue()); await flush();
    const current = session.sync(cue('two')); await flush(); oldLoad.resolve(old.handle); await flush();
    expect(await cancelled).toEqual({ reason: 'cancelled' }); expect(old.handle.stop).toHaveBeenCalledOnce();
    expect(session.ready('two')).toBe(false); expect(session.ready('one')).toBe(false);
    session.clear(); expect(await current).toEqual({ reason: 'cancelled' }); expect(newer.handle.stop).toHaveBeenCalledOnce();
  });
  it('does not even start a scene that was replaced in the same fixed-step frame', async () => {
    const clip = recording(), start = vi.fn<SpeechEngine['start']>().mockResolvedValue(clip.handle), session = new VoiceLineSession({ start });
    void session.sync(cue()); session.clear(); await flush(); expect(start).not.toHaveBeenCalled();
  });
  it('fails open on missing/corrupt audio, rejected starts, empty text and a hung transport', async () => {
    const notice = vi.fn(), bad = new VoiceLineSession({ start: async () => { throw Error('missing clip'); } }, notice);
    await expect(bad.sync(cue())).resolves.toEqual({ reason: 'failed' }); expect(bad.ready('one')).toBe(true);
    expect(notice).toHaveBeenCalledExactlyOnceWith(cue(), 'missing clip'); void bad.sync(cue()); await flush(); expect(notice).toHaveBeenCalledOnce();
    await bad.sync({ ...cue('empty'), text: '' }); expect(bad.ready('empty')).toBe(true);
    const clip = recording(), loading = deferred<SpeechHandle>();
    const hung = new VoiceLineSession({ start: () => loading.promise }), result = hung.sync(cue()); await flush();
    hung.update(36); expect(await result).toEqual({ reason: 'failed' }); expect(hung.ready('one')).toBe(true);
    loading.resolve(clip.handle); await flush(); expect(clip.handle.stop).toHaveBeenCalledOnce();
  });
  it('passes a live world-height provider to the engine, not a camera-relative/floor-zero source', async () => {
    const clip = recording(), start = vi.fn<SpeechEngine['start']>().mockResolvedValue(clip.handle), session = new VoiceLineSession({ start });
    const at = { x: 2, y: 49.5, z: 4 }, position = () => ({ ...at });
    void session.sync({ ...cue(), position }); await flush();
    const options = start.mock.calls[0][2]; expect(options.position).toBe(position);
    at.y = -22.5; expect((options.position as typeof position)()).toEqual(at);
  });
  it('cancels an old line while waiting for audio unlock, and retry never interrupts live required speech', async () => {
    const unlock = deferred<void>(), clip = recording(), start = vi.fn<SpeechEngine['start']>().mockResolvedValue(clip.handle);
    const session = new VoiceLineSession({ start }, undefined, () => unlock.promise);
    void session.sync(cue('old')); await flush(); void session.sync(cue('new')); await flush();
    unlock.resolve(); await flush(); expect(start).toHaveBeenCalledOnce(); expect(start.mock.calls[0][1]).toBe(cue().text);
    void session.retry(); expect(clip.handle.stop).not.toHaveBeenCalled(); expect(session.pending).toBe(true);
  });
});

describe('campaign recording gates', () => {
  it('gates confirm, choices, automatic encounter/choreography and vision completion, without pausing the simulation', () => {
    const sim = new CampaignSim({ hero: 'bard', seed: 71 });
    sim.storyBeatIndex = sim.storyScene.beats.findIndex(b => !b.visit && !b.encounter && !b.choice && !b.sequence && !b.vision);
    const first = sim.storyBeatIndex; sim.canAdvanceSpeech = () => false;
    sim.advanceStory(); expect(sim.storyBeatIndex).toBe(first);
    const cmd = emptyCommand(); cmd.moveY = 1;
    sim.step(.1, cmd); expect(sim.time).toBeGreaterThan(0); expect(sim.storyBeatIndex).toBe(first);
    expect((sim as any).directorOwnsControl()).toBe(false);
    sim.choreography.start('water-cup', sim.beatKey); sim.choreography.step(6);
    expect(sim.choreography.active).toBe(true);
    sim.canAdvanceSpeech = () => true; sim.choreography.step(0); expect(sim.storyBeatIndex).toBe(first + 1);

    const choice = sim.storyScene.beats.findIndex(b => b.choice);
    expect(choice).toBeGreaterThanOrEqual(0); sim.storyBeatIndex = choice;
    sim.canAdvanceSpeech = () => false; expect(sim.chooseStoryOption(0)).toBe(false); expect(sim.pendingChoice).toBeTruthy();
    sim.canAdvanceSpeech = () => true; expect(sim.chooseStoryOption(0)).toBe(true);

    const encounter = sim.storyScene.beats.findIndex(b => b.encounter);
    if (encounter >= 0) {
      sim.storyBeatIndex = encounter; (sim as any).activeStoryFight = encounter;
      sim.canAdvanceSpeech = () => false; sim.stepDirector(0); expect(sim.storyBeatIndex).toBe(encounter);
      sim.canAdvanceSpeech = () => true; sim.stepDirector(0); expect(sim.storyBeatIndex).toBe(encounter + 1);
    }
    (sim as any).setScene(2, false);
    sim.storyBeatIndex = sim.storyScene.beats.findIndex(b => b.vision === 'teacher');
    expect(campaignSpeechCue(sim)).toBeNull(); // Parent-caption narration never double-plays.
    sim.canAdvanceSpeech = () => false; sim.step(0, emptyCommand());
    const teacher = campaignSpeechCue(sim)!; expect(teacher.key).toContain(':vision:teacher:0');
    expect(teacher.text).toBe(sim.vision.stage.text); expect(teacher.speaker).toBe('Narrator');
    sim.vision.elapsed = 20; sim.vision.step(0, emptyCommand()); expect(sim.vision.stageIndex).toBe(0);
    sim.canAdvanceSpeech = () => true; sim.vision.step(0, emptyCommand()); expect(sim.vision.stageIndex).toBe(1);
    sim.vision.start('natalie'); expect(campaignSpeechCue(sim)!.key).not.toBe(teacher.key);
    expect(campaignSpeechCue(sim)!.key).toContain(':vision:natalie:0');
  });
  it('uses the real speaking NPC/player height and keeps narration non-spatial', () => {
    const sim = { player: { hero: 'christian' }, playerTf: { x: 1, y: 60, z: 3 }, storyActors: [{ name: 'Natalie', x: 8, y: -24, z: 4 }, { name: 'Tomas', x: 9, y: 7, z: 10 }], arena: {} } as CampaignSim;
    expect(campaignSpeakerPosition(sim, 'Christian')).toEqual({ x: 1, y: 61.5, z: 3 });
    expect(campaignSpeakerPosition(sim, 'Natalie')).toEqual({ x: 8, y: -22.5, z: 4 });
    expect(campaignSpeakerPosition(sim, 'Tomas')).toEqual({ x: 9, y: 8.5, z: 10 });
    expect(campaignSpeakerPosition(sim, 'Narrator')).toBeUndefined();
    expect(campaignSpeakerPosition(sim, 'Brother Tomas')).toBeUndefined();
  });
});

describe('bounded voiced combat chatter', () => {
  it('keeps subtitles/live voice past the old estimated timer, waits for actual end and bounds the queue', async () => {
    const finish = deferred<void>(), barks = new BarkDirector('christian', () => .1, () => finish.promise);
    barks.trigger('round_start', 'christian', true); const first = barks.current;
    barks.update(10, 1); expect(barks.current).toBe(first);
    barks.trigger('low_health', 'christian', true); barks.trigger('door_open', 'christian', true); barks.trigger('buy', 'christian', true);
    expect(barks.current).toBe(first); expect(barks.queue.length).toBeLessThanOrEqual(2);
    finish.resolve(); await flush(); barks.update(.3, 1); expect(barks.current?.line.trigger).toBe('low_health');
    barks.stop(); expect(barks.current).toBeNull(); expect(barks.queue).toEqual([]);
  });
  it('routes the new distinct Orc lines from real actors at upper/lower floor heights and suppresses distant speakers', () => {
    const at = { x: 2, y: 48, z: 3 }, actor = { dead: false }, enemy = { def: { id: 'orc_spearman', faction: 'orc', height: 2.2 } };
    const sim = { playerTf: { x: 0, y: 48, z: 0 }, arena: {}, world: { get: (_e: number, key: string) => key === 'tf' ? at : key === 'actor' ? actor : enemy } } as unknown as Sim;
    const barks = new BarkDirector('christian', () => 0);
    barks.handleEnemy({ t: 'spawn', e: 4, id: 'orc_spearman' }, sim);
    expect(barks.current?.speaker).toBe('orc_spearman'); expect(ENEMY_VOICE_BARKS.some(line => line.text === barks.current?.line.text)).toBe(true);
    expect(barks.current?.position?.()?.y).toBeCloseTo(49.76); at.y = -24; expect(barks.current?.position?.()?.y).toBeCloseTo(-22.24);
    actor.dead = true; barks.update(.1, 1); expect(barks.current).toBeNull();
    actor.dead = false; barks.update(10, 1); barks.handleEnemy({ t: 'spawn', e: 4, id: 'orc_spearman' }, sim); expect(barks.current).toBeNull();
  });
});

describe('voiced introduction', () => {
  it('does not start music after exiting before the first frame', () => {
    const music = vi.fn(), end = vi.fn();
    const player = new CinematicPlayer([{ image: 'one', durationMs: 1000, transition: 'cut', pan: { from: [.5, .5, 1], to: [.5, .5, 1] }, sfx: [] }], { sfx() {}, music, end });
    player.cancel(); player.update(16, false);
    expect(music.mock.calls).toEqual([[null]]); expect(end).toHaveBeenCalledExactlyOnceWith(true);
    expect(player.done).toBe(true); expect(player.started).toBe(false);
  });

  it('holds the current slide and readable caption until actual end and cannot hold-skip future unheard lines', () => {
    const slides: Slide[] = ['one', 'two'].map(text => ({ image: text, durationMs: 1000, transition: 'cut', pan: { from: [.5, .5, 1], to: [.5, .5, 1] }, sfx: [], subtitle: { speaker: 'Narrator', text } }));
    let ready = false;
    const player = new CinematicPlayer(slides, { sfx() {}, canAdvance: () => ready, allowSkip: false });
    player.update(0, false); player.update(100000, true);
    expect(player.frame().index).toBe(0); expect(player.done).toBe(false); expect(player.frame().skip).toBe(0); expect(player.frame().subtitleAlpha).toBe(1);
    ready = true; player.update(100000, true); expect(player.frame().index).toBe(1); expect(player.done).toBe(false);
    ready = false; player.update(100000, true); expect(player.done).toBe(false); expect(player.frame().mix).toBe(1);
    ready = true; player.update(1, false); expect(player.done).toBe(true); expect(player.skipped).toBe(false);
    const exit = new CinematicPlayer(slides, { sfx() {}, canAdvance: () => false, allowSkip: false }); exit.cancel(); expect(exit.skipped).toBe(true);
  });
});

describe('audio unlock readiness and clear failure status', () => {
  class Context extends EventTarget { state = 'suspended'; }
  it('waits for the gesture-triggered AudioContext resume before voice start', async () => {
    const context = new Context(), audio = { ctx: context as AudioContext };
    const ready = waitForVoiceAudio(audio); let settled = false; void ready.then(() => { settled = true; });
    await flush(); expect(settled).toBe(false);
    context.state = 'running'; context.dispatchEvent(new Event('statechange')); expect(await ready).toBe(true);
  });
  it('has a bounded autoplay failure wait and handles unavailable/closed audio without a lock', async () => {
    vi.useFakeTimers(); const context = new Context();
    const ready = waitForVoiceAudio({ ctx: context as AudioContext }, 15);
    await vi.advanceTimersByTimeAsync(16); expect(await ready).toBe(false); expect(vi.getTimerCount()).toBe(0);
    expect(await waitForVoiceAudio({ ctx: null })).toBe(false);
    context.state = 'closed'; expect(await waitForVoiceAudio({ ctx: context as AudioContext })).toBe(false);
  });
  it('renders one dismissible Enable-audio status, preserves muted settings and permits a safe retry', async () => {
    class Element {
      style: Record<string, string> = {}; children: Element[] = []; parent?: Element; id = ''; textContent = ''; disabled = false; onclick?: () => void;
      attributes = new Map<string, string>();
      setAttribute(name: string, value: string) { this.attributes.set(name, value); }
      addEventListener() {}
      append(...items: Element[]) { for (const item of items) { item.parent = this; this.children.push(item); } }
      appendChild(item: Element) { this.append(item); return item; }
      remove() { if (this.parent) this.parent.children = this.parent.children.filter(item => item !== this); }
    }
    vi.stubGlobal('document', { createElement: () => new Element() });
    const context = new Context(); context.state = 'running';
    const parent = new Element(), audio = { ctx: context, busGain: { master: 1, vo: 0 }, unlock: vi.fn() } as unknown as AudioEngine;
    const retry = vi.fn(async (): Promise<SpeechResult> => ({ reason: 'ended' }));
    const notice = new VoiceAudioNotice(parent as unknown as HTMLElement, audio, retry);
    notice.show(cue(), 'Audio is not unlocked'); notice.show(cue('other'), 'Missing clip');
    expect(parent.children).toHaveLength(1); const root = parent.children[0]; expect(root.attributes.get('role')).toBe('status');
    root.children[1].onclick?.(); await flush(); expect(audio.unlock).toHaveBeenCalledOnce(); expect(retry).not.toHaveBeenCalled();
    expect(root.children[0].textContent).toContain('muted'); expect(audio.busGain.vo).toBe(0);
    audio.busGain.vo = .8; root.children[1].onclick?.(); await flush(); expect(retry).toHaveBeenCalledOnce(); expect(parent.children).toHaveLength(0);
    notice.show(cue('later')); expect(parent.children).toHaveLength(0); notice.dispose();
  });
});
