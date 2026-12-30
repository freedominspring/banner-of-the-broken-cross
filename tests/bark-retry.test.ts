import { describe, expect, it, vi } from 'vitest';
import { BarkDirector, type ActiveBark } from '../src/game/barks';
import { VoiceLineSession, type SpeechEngine, type SpeechHandle, type SpeechResult } from '../src/game/voice-playback';
import type { Sim } from '../src/game/sim';

function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };
const expire = (director: BarkDirector) => { director.update(.3, 1); expect(director.current).toBeNull(); };

function harness() {
  const starts: { bark: ActiveBark; playback: ReturnType<typeof deferred<SpeechResult>> }[] = [];
  let director!: BarkDirector;
  const onLine = vi.fn((bark: ActiveBark) => {
    expect(director.current).toBe(bark); // Retry must restore normal ownership before starting speech.
    const playback = deferred<SpeechResult>(); starts.push({ bark, playback });
    return playback.promise;
  });
  director = new BarkDirector('christian', () => 0, onLine);
  return { director, onLine, starts };
}

function enemyFixture() {
  const at = { x: 2, y: 48, z: 3 }, actor = { dead: false };
  const enemy = { def: { id: 'orc_spearman', faction: 'orc', height: 2.2 } };
  const components = new Map<string, object>([['tf', at], ['actor', actor], ['enemy', enemy]]);
  const sim = { playerTf: { x: 0, y: 48, z: 0 }, arena: {},
    world: { get: (_entity: number, key: string) => components.get(key) } } as unknown as Sim;
  return { sim, at, actor, components };
}

describe('bounded failed-bark retry', () => {
  it('recreates an expired cue after its voice session clears and awaits the actual recovered recording', async () => {
    const failed = deferred<SpeechResult>(), recovered = deferred<SpeechResult>();
    const handle = (finished: Promise<SpeechResult>): SpeechHandle => ({ finished, pause: vi.fn(), resume: vi.fn(), stop: vi.fn() });
    const start = vi.fn<SpeechEngine['start']>()
      .mockResolvedValueOnce(handle(failed.promise)).mockResolvedValueOnce(handle(recovered.promise));
    const session = new VoiceLineSession({ start });
    const onLine = vi.fn((bark: ActiveBark) => session.sync({ key: `horde:${bark.line.id}`,
      speaker: bark.speaker, text: bark.line.text, position: bark.position }));
    const director = new BarkDirector('christian', () => 0, onLine);
    director.trigger('round_start', 'christian', true); const original = director.current!;
    await flush(); expect(start).toHaveBeenCalledOnce();
    failed.resolve({ reason: 'failed' }); await flush(); expire(director);
    session.clear(); expect(session.key).toBeNull();

    const retry = director.retryFailed(), replay = director.current!;
    expect(replay).not.toBe(original); expect(replay.line).toBe(original.line);
    expect(replay.speaker).toBe(original.speaker); expect(replay.t).toBe(0);
    expect(onLine).toHaveBeenCalledTimes(2); expect(onLine.mock.calls[1][0]).toBe(replay);
    let settled = false; void retry.then(() => { settled = true; });
    await flush(); expect(start).toHaveBeenCalledTimes(2);
    expect(start.mock.calls[1]).toEqual(start.mock.calls[0]);
    director.update(5, 1); await flush();
    expect(director.current).toBe(replay); expect(settled).toBe(false);
    recovered.resolve({ reason: 'ended' }); await expect(retry).resolves.toEqual({ reason: 'ended' });
    expire(director); session.clear();
  });

  it('returns the same pending playback promise on repeated clicks without restarting or interrupting', async () => {
    const { director, starts, onLine } = harness();
    director.trigger('round_start', 'christian', true); const current = director.current;
    director.trigger('low_health', 'christian', true); const queued = [...director.queue];
    const first = director.retryFailed(), second = director.retryFailed();
    expect(second).toBe(first); expect(director.current).toBe(current);
    expect(director.queue).toEqual(queued); expect(onLine).toHaveBeenCalledOnce();
    director.update(5, 1); expect(director.current).toBe(current);
    starts[0].playback.resolve({ reason: 'ended' });
    await expect(first).resolves.toEqual({ reason: 'ended' });
    director.update(.3, 1); expect(starts[1].bark).toBe(queued[0]);
    starts[1].playback.resolve({ reason: 'ended' }); await flush(); expire(director);
  });

  it('does not interrupt a different live line to replay an older failure', async () => {
    const { director, starts, onLine } = harness();
    director.trigger('round_start', 'christian', true); const failedLine = director.current!.line;
    starts[0].playback.resolve({ reason: 'failed' }); await flush(); expire(director);
    director.trigger('low_health', 'christian', true); const live = director.current;
    const playback = director.retryFailed();
    expect(director.retryFailed()).toBe(playback); expect(director.current).toBe(live);
    expect(onLine).toHaveBeenCalledTimes(2);
    starts[1].playback.resolve({ reason: 'ended' });
    await expect(playback).resolves.toEqual({ reason: 'ended' }); expire(director);
    const retry = director.retryFailed(); expect(director.current!.line).toBe(failedLine);
    starts[2].playback.resolve({ reason: 'ended' });
    await expect(retry).resolves.toEqual({ reason: 'ended' }); expire(director);
  });

  it('stop discards an expired retained failure', async () => {
    const { director, starts, onLine } = harness();
    director.trigger('round_start', 'christian', true);
    starts[0].playback.resolve({ reason: 'failed' }); await flush(); expire(director);
    director.stop();
    await expect(director.retryFailed()).resolves.toEqual({ reason: 'cancelled' });
    expect(director.current).toBeNull(); expect(director.queue).toEqual([]);
    expect(onLine).toHaveBeenCalledOnce();
  });

  it.each(['failed result', 'rejection'] as const)('ignores a stale %s after stop, including during a newer playback', async outcome => {
    const { director, starts, onLine } = harness();
    director.trigger('round_start', 'christian', true); const stalePlayback = director.retryFailed();
    director.stop(); director.trigger('low_health', 'christian', true); const newer = director.current;
    if (outcome === 'rejection') starts[0].playback.reject(Error('stale missing recording'));
    else starts[0].playback.resolve({ reason: 'failed' });
    await expect(stalePlayback).resolves.toEqual({ reason: 'failed' });
    expect(director.current).toBe(newer); expect(newer!.voicePending).toBe(true);
    starts[1].playback.resolve({ reason: 'ended' }); await flush(); expire(director);
    await expect(director.retryFailed()).resolves.toEqual({ reason: 'cancelled' });
    expect(onLine).toHaveBeenCalledTimes(2); expect(director.current).toBeNull();
  });

  it('retains only the last failure, retries only on request, and consumes it after a successful replay', async () => {
    const { director, starts, onLine } = harness();
    const failedLines = [];
    for (let index = 0; index < 3; index++) {
      director.trigger('round_start', 'christian', true); failedLines.push(director.current!.line);
      starts[index].playback.resolve({ reason: 'failed' }); await flush(); expire(director);
      director.update(10, 1); await flush();
      expect(onLine).toHaveBeenCalledTimes(index + 1); expect(director.queue).toEqual([]);
    }
    expect(new Set(failedLines.map(line => line.id)).size).toBe(3);
    const firstRetry = director.retryFailed(); expect(director.current!.line).toBe(failedLines[2]);
    expect(director.retryFailed()).toBe(firstRetry); expect(onLine).toHaveBeenCalledTimes(4);
    starts[3].playback.resolve({ reason: 'failed' });
    await expect(firstRetry).resolves.toEqual({ reason: 'failed' }); expire(director);
    const secondRetry = director.retryFailed(); expect(director.current!.line).toBe(failedLines[2]);
    starts[4].playback.resolve({ reason: 'ended' });
    await expect(secondRetry).resolves.toEqual({ reason: 'ended' }); expire(director);
    await expect(director.retryFailed()).resolves.toEqual({ reason: 'cancelled' });
    expect(onLine).toHaveBeenCalledTimes(5); expect(director.queue).toEqual([]);
  });

  it.each(['throw', 'reject'] as const)('retains a %s from onLine as a failure and returns the recovered result', async mode => {
    const recovered = deferred<SpeechResult>();
    const onLine = vi.fn((_bark: ActiveBark): unknown => {
      if (onLine.mock.calls.length === 1) {
        if (mode === 'throw') throw Error('missing recording');
        return Promise.reject(Error('missing recording'));
      }
      return recovered.promise;
    });
    const director = new BarkDirector('christian', () => 0, onLine);
    director.trigger('round_start', 'christian', true); const original = director.current!;
    await flush(); expire(director);
    const retry = director.retryFailed(); expect(director.current!.line).toBe(original.line);
    expect(onLine).toHaveBeenCalledTimes(2); expect(director.current!.voicePending).toBe(true);
    recovered.resolve({ reason: 'ended' }); await expect(retry).resolves.toEqual({ reason: 'ended' });
    expire(director);
  });

  it('preserves the exact enemy line, speaker and live position/validity providers when retrying', async () => {
    const { director, starts } = harness(), { sim, at } = enemyFixture();
    director.handleEnemy({ t: 'spawn', e: 4, id: 'orc_spearman' }, sim); const original = director.current!;
    expect(original.valid?.()).toBe(true); expect(original.position?.()?.y).toBeCloseTo(49.76);
    starts[0].playback.resolve({ reason: 'failed' }); await flush(); expire(director);
    at.x = 6; at.y = -24; at.z = 8;
    const retry = director.retryFailed(), replay = director.current!;
    expect(replay.line).toBe(original.line); expect(replay.speaker).toBe('orc_spearman');
    expect(replay.position).toBe(original.position); expect(replay.valid).toBe(original.valid);
    expect(replay.position?.()).toEqual({ x: 6, y: -22.24, z: 8 });
    starts[1].playback.resolve({ reason: 'ended' });
    await expect(retry).resolves.toEqual({ reason: 'ended' }); expire(director);
  });

  it.each(['dead', 'despawned'] as const)('refuses retained enemy speech once its actor is %s', async lifetime => {
    const { director, starts, onLine } = harness(), { sim, actor, components } = enemyFixture();
    director.handleEnemy({ t: 'spawn', e: 4, id: 'orc_spearman' }, sim);
    starts[0].playback.resolve({ reason: 'failed' }); await flush(); expire(director);
    if (lifetime === 'dead') actor.dead = true;
    else components.delete('actor');
    await expect(director.retryFailed()).resolves.toEqual({ reason: 'cancelled' });
    expect(director.current).toBeNull(); expect(onLine).toHaveBeenCalledOnce();
    actor.dead = false; components.set('actor', actor);
    await expect(director.retryFailed()).resolves.toEqual({ reason: 'cancelled' });
    expect(onLine).toHaveBeenCalledOnce();
  });

  it.each(['ended', 'cancelled'] as const)('does not retain an ordinary %s playback as a failed cue', async reason => {
    const { director, starts, onLine } = harness();
    director.trigger('round_start', 'christian', true);
    starts[0].playback.resolve({ reason }); await flush(); expire(director);
    await expect(director.retryFailed()).resolves.toEqual({ reason: 'cancelled' });
    expect(onLine).toHaveBeenCalledOnce();
  });

  it.each([undefined, 7, { reason: 'failed' }])('keeps legacy timed behavior for non-promise callback result %j', async value => {
    const onLine = vi.fn(() => value), director = new BarkDirector('christian', () => 0, onLine);
    director.trigger('round_start', 'christian', true); const current = director.current!, duration = current.dur;
    await flush(); expect(current.voicePending).not.toBe(true);
    director.update(duration / 2, 1); expect(director.current).toBe(current);
    director.update(duration, 1); expect(director.current).toBeNull();
    await expect(director.retryFailed()).resolves.toEqual({ reason: 'cancelled' });
    expect(onLine).toHaveBeenCalledOnce();
  });

  it('keeps legacy void promises pending until resolution without retaining a fake failure', async () => {
    const finish = deferred<void>(), onLine = vi.fn(() => finish.promise);
    const director = new BarkDirector('christian', () => 0, onLine);
    director.trigger('round_start', 'christian', true); const current = director.current;
    const pending = director.retryFailed(); director.update(5, 1);
    expect(director.current).toBe(current); expect(current!.voicePending).toBe(true);
    finish.resolve(); await expect(pending).resolves.toEqual({ reason: 'ended' }); expire(director);
    await expect(director.retryFailed()).resolves.toEqual({ reason: 'cancelled' });
    expect(onLine).toHaveBeenCalledOnce();
  });
});
