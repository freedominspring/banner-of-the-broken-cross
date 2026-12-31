import { afterEach, describe, expect, it, vi } from 'vitest';
import { AudioEngine } from '../src/engine/audio';
import { VoiceEngine, reviewedVoiceGain, voiceDistanceGain, type VoiceAudioHost, type VoiceHandle } from '../src/engine/voice';
import { voiceTextKey, type VoiceManifest, type VoiceManifestLine } from '../src/game/voice-catalog';

class Param {
  value = 0;
  setTargetAtTime(value: number, _time: number, _constant: number) { this.value = value; }
}
class Node {
  connections = new Set<Node>();
  connect(output: Node) { this.connections.add(output); }
  disconnect() { this.connections.clear(); }
}
class Gain extends Node { gain = new Param(); }
class Panner extends Node {
  positionX = new Param(); positionY = new Param(); positionZ = new Param();
  panningModel = ''; distanceModel = ''; rolloffFactor = 1;
}
class Source extends Node {
  buffer: AudioBuffer | null = null;
  onended: (() => void) | null = null;
  starts: { when: number; offset: number }[] = [];
  stopped = 0;
  throwOnStart = false;
  start(when: number, offset: number) {
    if (this.throwOnStart) throw new Error('Device rejected playback');
    this.starts.push({ when, offset });
  }
  stop() { this.stopped++; this.onended?.(); }
  end() { this.onended?.(); }
}
function buffer(duration = 4, channels = 1): AudioBuffer {
  return { duration, length: duration * 8, numberOfChannels: channels, sampleRate: 8 } as AudioBuffer;
}
class Context {
  currentTime = 0;
  state: AudioContextState = 'running';
  sources: Source[] = []; gains: Gain[] = []; panners: Panner[] = [];
  stateListeners = new Set<() => void>();
  decodeAudioData = vi.fn(async (_bytes: ArrayBuffer) => buffer());
  listener = Object.fromEntries(['positionX', 'positionY', 'positionZ', 'forwardX', 'forwardY', 'forwardZ', 'upX', 'upY', 'upZ'].map(name => [name, new Param()]));
  throwOnStart = false;
  createBufferSource() { const source = new Source(); source.throwOnStart = this.throwOnStart; this.sources.push(source); return source; }
  createGain() { const gain = new Gain(); this.gains.push(gain); return gain; }
  createPanner() { const panner = new Panner(); this.panners.push(panner); return panner; }
  addEventListener(_event: string, listener: () => void) { this.stateListeners.add(listener); }
  removeEventListener(_event: string, listener: () => void) { this.stateListeners.delete(listener); }
  close() { this.state = 'closed'; for (const listener of [...this.stateListeners]) listener(); }
}
function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
const lines: VoiceManifestLine[] = [
  { speaker: 'Christian', text: 'The way is open.', path: 'christian/open.ogg', duration: 4 },
  { speaker: 'Natalie', text: 'Stay close to me.', path: 'natalie/stay.ogg', duration: 4 },
  { speaker: 'Wayward Prince', text: 'Then we go together.', path: 'wayward/together.ogg', duration: 4 },
];
function manifest(entries = lines): VoiceManifest {
  return { version: 1, lines: Object.fromEntries(entries.map(line => [voiceTextKey(line.speaker, line.text), line])) };
}
function fixture(options: ConstructorParameters<typeof VoiceEngine>[1] = {}, entries = lines) {
  const context = new Context(), output = new Node();
  const host: VoiceAudioHost = {
    listener: { x: 0, y: 0, z: 0 }, mono: false,
    getVoiceOutput: () => ({ context: context as unknown as AudioContext, output: output as unknown as AudioNode }),
  };
  const fetcher = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit): Promise<Response> => {
    if (String(input).endsWith('/manifest.json')) return new Response(JSON.stringify(manifest(entries)));
    return new Response(new Uint8Array([1, 2, 3]));
  });
  const engine = new VoiceEngine(host, { fetcher: fetcher as typeof fetch, ...options });
  return { engine, context, host, output, fetcher };
}
async function flush() { for (let i = 0; i < 30; i++) await Promise.resolve(); }
async function say(engine: VoiceEngine, index = 0, options: Parameters<VoiceEngine['start']>[2] = {}) {
  const line = lines[index], handle = await engine.start(line.speaker, line.text, options);
  await flush(); return handle;
}
function end(context: Context) { context.sources.at(-1)!.end(); }

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('recorded dialogue clarity', () => {
  it('raises only reviewed quiet clips and limits the boost by peak headroom and review identity', () => {
    const sha256 = 'f'.repeat(64);
    const line = (rms: number, peak: number, audioSha256 = sha256) => ({
      ...lines[0], sha256, review: { acceptedForRelease: true, audioSha256, signal: { rms, peak } },
    });
    expect(reviewedVoiceGain(line(0.02, 0.13))).toBeCloseTo(10 ** (-22 / 20) / 0.02);
    expect(reviewedVoiceGain(line(0.02, 0.6))).toBeCloseTo(10 ** (-2 / 20) / 0.6);
    expect(reviewedVoiceGain(line(0.12, 0.95))).toBe(1);
    expect(reviewedVoiceGain(line(0.005, 0.04))).toBeCloseTo(10 ** (16 / 20));
    expect(reviewedVoiceGain(line(0.02, 0.13, 'wrong'))).toBe(1);
    expect(reviewedVoiceGain(line(0.02, Number.NaN))).toBe(1);
  });

  it('keeps required distant dialogue audible and focuses the mix only while it plays', async () => {
    const f = fixture();
    f.host.focusDialogue = vi.fn();
    const position = { x: 80, y: 0, z: 0 };
    const voice = await say(f.engine, 0, { required: true, position });
    expect(voice.state).toBe('playing');
    expect(f.context.gains[0].gain.value).toBeCloseTo(0.8);
    expect(f.context.panners.length).toBe(1);
    expect(f.host.focusDialogue).toHaveBeenCalledExactlyOnceWith(voice, true);
    voice.pause();
    expect(f.host.focusDialogue).toHaveBeenLastCalledWith(voice, false);
    voice.resume();
    expect(f.host.focusDialogue).toHaveBeenLastCalledWith(voice, true);
    end(f.context);
    expect(f.host.focusDialogue).toHaveBeenLastCalledWith(voice, false);
    expect(await voice.finished).toEqual({ reason: 'ended' });
    await say(f.engine, 1, { position });
    expect(f.context.gains.at(-1)?.gain.value).toBe(0);
    expect(f.host.focusDialogue).toHaveBeenCalledTimes(4);
  });
});

describe('lazy recorded voice playback', () => {
  it('does not fetch or decode until requested; only loads that line and uses the VO output', async () => {
    const f = fixture();
    expect(f.fetcher).not.toHaveBeenCalled(); expect(f.context.decodeAudioData).not.toHaveBeenCalled();
    const voice = await say(f.engine);
    expect(f.fetcher.mock.calls.map(call => String(call[0]))).toEqual([
      'http://localhost/audio/voices/manifest.json', 'http://localhost/audio/voices/christian/open.ogg',
    ]);
    expect(f.context.decodeAudioData).toHaveBeenCalledTimes(1);
    expect(voice.state).toBe('playing'); expect(f.context.gains[0].connections.has(f.output)).toBe(true);
    expect(f.engine.active).toBe(voice);
    end(f.context); expect(await voice.finished).toEqual({ reason: 'ended' }); expect(f.engine.active).toBeNull();
  });

  it('gates completion on onended, not guessed metadata or a wall-clock timer', async () => {
    const entry = { ...lines[0], duration: 0.1 }, f = fixture({}, [entry]);
    f.context.decodeAudioData.mockResolvedValue(buffer(6));
    const voice = await say(f.engine);
    let finished = false; void voice.finished.then(() => { finished = true; });
    expect(voice.duration).toBe(6);
    f.context.currentTime = 3; expect(voice.elapsed).toBe(3); expect(voice.progress).toBe(0.5);
    expect(f.engine.progress).toEqual({ state: 'playing', elapsed: 3, duration: 6, fraction: 0.5 });
    f.context.currentTime = 100; await flush();
    expect(finished).toBe(false); expect(voice.state).toBe('playing');
    end(f.context); expect(await voice.finished).toEqual({ reason: 'ended' });
    expect(voice.progress).toBe(1); expect(voice.elapsed).toBe(6); expect(f.context.stateListeners.size).toBe(0);
  });

  it('preserves the exact pause offset and ignores stopped/stale source end events', async () => {
    const f = fixture(), voice = await say(f.engine), first = f.context.sources[0], oldEnd = first.onended;
    f.context.currentTime = 1.25; voice.pause(); voice.pause();
    expect(voice.state).toBe('paused'); expect(voice.elapsed).toBe(1.25); expect(first.stopped).toBe(1);
    oldEnd?.(); expect(voice.state).toBe('paused');
    f.context.currentTime = 50; expect(voice.elapsed).toBe(1.25);
    voice.resume(); voice.resume();
    expect(f.context.sources).toHaveLength(2); expect(f.context.sources[1].starts).toEqual([{ when: 0, offset: 1.25 }]);
    expect(voice.state).toBe('playing'); f.context.currentTime = 51;
    expect(voice.elapsed).toBe(2.25); oldEnd?.(); expect(voice.state).toBe('playing');
    end(f.context); expect(await voice.finished).toEqual({ reason: 'ended' });
    expect(f.context.gains.every(gain => gain.connections.size === 0)).toBe(true);
  });

  it('can pause during decoding or before start and never starts audio until resumed', async () => {
    const f = fixture(), decoding = deferred<AudioBuffer>();
    f.context.decodeAudioData.mockImplementation(() => decoding.promise);
    f.engine.pause(); const voice = await f.engine.start(lines[0].speaker, lines[0].text);
    await flush(); expect(voice.state).toBe('paused');
    decoding.resolve(buffer()); await flush(); expect(f.context.sources).toHaveLength(0);
    expect(voice.duration).toBe(4); f.engine.resume();
    expect(voice.state).toBe('playing'); expect(f.context.sources).toHaveLength(1);
    f.engine.stopAll(); expect(await voice.finished).toEqual({ reason: 'cancelled' });
    voice.resume(); expect(f.context.sources).toHaveLength(1);
  });

  it('returns a loading handle immediately and cancels pending fetch without late playback', async () => {
    const pending = deferred<Response>(), fetcher = vi.fn<typeof fetch>(() => pending.promise), f = fixture({ fetcher });
    const voice = await f.engine.start(lines[0].speaker, lines[0].text);
    expect(voice.state).toBe('loading'); const signal = fetcher.mock.calls[0]?.[1]?.signal;
    voice.stop(); voice.stop(); expect(await voice.finished).toEqual({ reason: 'cancelled' });
    expect(signal?.aborted).toBe(true); expect(f.engine.active).toBeNull();
    pending.resolve(new Response(JSON.stringify(manifest()))); await flush();
    expect(f.context.sources).toHaveLength(0); expect(f.context.decodeAudioData).not.toHaveBeenCalled();
  });

  it('bounds unabortable decodes, discards cancelled results and leaves a newer line active', async () => {
    const f = fixture(), pending = deferred<AudioBuffer>();
    f.context.decodeAudioData.mockImplementationOnce(() => pending.promise);
    const first = await say(f.engine); expect(first.state).toBe('loading');
    const second = await say(f.engine, 1, { required: true });
    expect(await first.finished).toEqual({ reason: 'cancelled' }); expect(f.context.decodeAudioData).toHaveBeenCalledTimes(1);
    expect(f.engine.active).toBe(second); expect(f.fetcher).toHaveBeenCalledTimes(2);
    pending.resolve(buffer()); await flush();
    expect(f.context.decodeAudioData).toHaveBeenCalledTimes(2); expect(f.context.sources).toHaveLength(1);
    expect(second.state).toBe('playing'); expect(f.engine.active).toBe(second);
    expect(f.engine.cacheStats.entries).toBe(1); end(f.context); await second.finished;
  });

  it('required speech pre-empts a bark, while neither barks nor another required line can skip it', async () => {
    const f = fixture(), bark = await say(f.engine), required = await say(f.engine, 1, { required: true });
    expect(await bark.finished).toEqual({ reason: 'cancelled' });
    const blockedBark = await say(f.engine, 2), blockedStory = await say(f.engine, 2, { required: true });
    expect(await blockedBark.finished).toEqual({ reason: 'failed' }); expect(blockedBark.error).toBe('Voice channel busy');
    expect(await blockedStory.finished).toEqual({ reason: 'failed' }); expect(f.engine.active).toBe(required);
    expect(f.context.sources).toHaveLength(2); end(f.context); expect(await required.finished).toEqual({ reason: 'ended' });
  });

  it('does not interrupt an incidental line with another incidental line', async () => {
    const f = fixture(), first = await say(f.engine), second = await say(f.engine, 1);
    expect(await second.finished).toEqual({ reason: 'failed' }); expect(f.engine.active).toBe(first);
    f.engine.dispose(); expect(await first.finished).toEqual({ reason: 'cancelled' });
    expect(f.engine.cacheStats).toEqual({ entries: 0, bytes: 0 });
    const later = await say(f.engine); expect(await later.finished).toEqual({ reason: 'failed' });
    expect(later.error).toBe('Voice engine disposed');
  });
});

describe('voice load failures never synthesize or strand a story gate', () => {
  it('matches explicit speaker aliases but never normalizes the authored text', async () => {
    const f = fixture(), matched = await f.engine.start('Christian', lines[0].text);
    await flush(); end(f.context); await matched.finished;
    const changed = await f.engine.start('Christian', lines[0].text + ' '); await flush();
    expect(await changed.finished).toEqual({ reason: 'failed' }); expect(changed.error).toBe('No matching recorded dialogue');
    const alias = await f.engine.start('The Wayward Prince', lines[2].text); await flush();
    expect(alias.state).toBe('playing'); end(f.context); await alias.finished;
    expect(f.context.sources).toHaveLength(2);
  });

  it.each(['missing', 'wrong-speaker', 'wrong-text', 'bad-key', 'bad-version', 'bad-json', 'null'])('fails safely for %s metadata', async kind => {
    let data: unknown = manifest();
    if (kind === 'missing') data = manifest([]);
    if (kind === 'wrong-speaker') data = { version: 1, lines: { [voiceTextKey(lines[0].speaker, lines[0].text)]: { ...lines[0], speaker: 'Natalie' } } };
    if (kind === 'wrong-text') data = { version: 1, lines: { [voiceTextKey(lines[0].speaker, lines[0].text)]: { ...lines[0], text: 'Different words' } } };
    if (kind === 'bad-key') data = { version: 1, lines: { wrong: lines[0] } };
    if (kind === 'bad-version') data = { ...manifest(), version: 99 };
    if (kind === 'null') data = null;
    const fetcher = vi.fn(async () => new Response(kind === 'bad-json' ? '{broken' : JSON.stringify(data)));
    const f = fixture({ fetcher }), voice = await say(f.engine);
    expect(await voice.finished).toEqual({ reason: 'failed' }); expect(f.engine.active).toBeNull();
    expect(f.context.sources).toHaveLength(0); expect(f.context.decodeAudioData).not.toHaveBeenCalled(); expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it.each(['../escape.ogg', '%2e%2e/escape.ogg', 'https://elsewhere/clip.ogg', '//elsewhere/clip.ogg', '/clip.ogg', 'x\\clip.ogg', 'clip.ogg?remote=1', ' clip.ogg', '%zz.ogg'])('rejects unsafe recording path %s', async path => {
    const f = fixture({}, [{ ...lines[0], path }]), voice = await say(f.engine);
    expect(await voice.finished).toEqual({ reason: 'failed' }); expect(f.fetcher).toHaveBeenCalledTimes(1);
  });

  it.each(['manifest-http', 'clip-http', 'network', 'decode', 'start'])('resolves failed for %s instead of substituting a tone', async kind => {
    const f = fixture();
    if (kind === 'manifest-http') f.fetcher.mockResolvedValue(new Response('', { status: 404 }));
    if (kind === 'clip-http') f.fetcher.mockImplementation(async input => String(input).endsWith('/manifest.json')
      ? new Response(JSON.stringify(manifest())) : new Response('', { status: 404 }));
    if (kind === 'network') f.fetcher.mockRejectedValue(new Error('Offline'));
    if (kind === 'decode') f.context.decodeAudioData.mockRejectedValue(new Error('Unsupported codec'));
    if (kind === 'start') f.context.throwOnStart = true;
    const voice = await say(f.engine);
    expect(await voice.finished).toEqual({ reason: 'failed' }); expect(f.engine.active).toBeNull();
    expect(f.context.stateListeners.size).toBe(0); expect(f.context.sources.every(source => source.connections.size === 0)).toBe(true);
  });

  it('shares scene preparation with playback without starting audio or blocking retry', async () => {
    const f = fixture();
    const ready = Promise.all([f.engine.warmManifest(), f.engine.warmManifest()]);
    expect(f.context.sources).toHaveLength(0);
    const voice = await say(f.engine);
    expect(await ready).toEqual([true, true]);
    expect(f.fetcher).toHaveBeenCalledTimes(2); // one index, one actual clip
    expect(voice.state).toBe('playing'); end(f.context); await voice.finished;
    const retry = fixture();
    retry.fetcher.mockRejectedValueOnce(new Error('transient'));
    expect(await retry.engine.warmManifest()).toBe(false);
    expect(await retry.engine.warmManifest()).toBe(true);
    const left = fixture();
    const pending = left.engine.warmManifest(); left.engine.dispose();
    expect(await pending).toBe(false);
  });

  it('times out a stalled load, aborts it and can retry the manifest', async () => {
    vi.useFakeTimers();
    const never = deferred<Response>(), fetcher = vi.fn<typeof fetch>().mockImplementationOnce(() => never.promise)
      .mockImplementation(async input => String(input).endsWith('/manifest.json') ? new Response(JSON.stringify(manifest())) : new Response(new Uint8Array([1, 2, 3])));
    const f = fixture({ fetcher, loadTimeoutMs: 25 }), voice = await f.engine.start(lines[0].speaker, lines[0].text);
    await vi.advanceTimersByTimeAsync(26);
    expect(await voice.finished).toEqual({ reason: 'failed' }); expect(voice.error).toBe('Voice loading timed out');
    const next = await say(f.engine); expect(next.state).toBe('playing'); end(f.context); await next.finished;
    never.resolve(new Response(JSON.stringify(manifest()))); await flush(); expect(f.context.sources).toHaveLength(1);
  });

  it('fails without unlocking/resuming audio behind the user and detects device closure', async () => {
    const f = fixture(); f.context.state = 'suspended';
    const blocked = await say(f.engine); expect(await blocked.finished).toEqual({ reason: 'failed' }); expect(f.fetcher).not.toHaveBeenCalled();
    f.context.state = 'running'; const voice = await say(f.engine); f.context.currentTime = 1; f.context.close();
    expect(await voice.finished).toEqual({ reason: 'failed' }); expect(voice.error).toBe('Audio context closed');
    expect(voice.elapsed).toBe(1); expect(f.context.stateListeners.size).toBe(0);
    const noAudio = fixture(); noAudio.host.getVoiceOutput = () => null;
    const missing = await say(noAudio.engine); expect(await missing.finished).toEqual({ reason: 'failed' }); expect(noAudio.fetcher).not.toHaveBeenCalled();
  });

  it('verifies optional SHA-256 against the actual encoded file', async () => {
    const goodHash = '039058c6f2c0cb492c533b0a4d14ef77cc0f78abccced5287d84a1a2011cfb81'; // bytes [1,2,3]
    const valid = fixture({}, [{ ...lines[0], sha256: goodHash.toUpperCase() }]);
    const voice = await say(valid.engine);
    await vi.waitFor(() => expect(voice.state).toBe('playing'), { interval: 1, timeout: 1000 });
    end(valid.context); await voice.finished;
    const invalid = fixture({}, [{ ...lines[0], sha256: '0'.repeat(64) }]), failed = await say(invalid.engine);
    expect(await failed.finished).toEqual({ reason: 'failed' }); expect(failed.error).toBe('Voice recording hash mismatch');
    expect(invalid.context.decodeAudioData).not.toHaveBeenCalled();
  });

  it('fails safely if verification is unavailable rather than playing unverified audio', async () => {
    vi.stubGlobal('crypto', undefined);
    const f = fixture({}, [{ ...lines[0], sha256: '0'.repeat(64) }]), voice = await say(f.engine);
    expect(await voice.finished).toEqual({ reason: 'failed' }); expect(voice.error).toBe('Voice integrity verification unavailable');
    expect(f.context.decodeAudioData).not.toHaveBeenCalled();
  });
});

describe('bounded voice memory', () => {
  it('uses an LRU cache bounded independently by entries and decoded bytes', async () => {
    const f = fixture({ maxCacheBytes: 256, maxCacheEntries: 2 });
    for (const index of [0, 1, 0, 2, 1]) {
      const voice = await say(f.engine, index); expect(voice.state).toBe('playing');
      expect(f.engine.cacheStats.entries).toBeLessThanOrEqual(2); expect(f.engine.cacheStats.bytes).toBeLessThanOrEqual(256);
      end(f.context); await voice.finished;
    }
    expect(f.context.decodeAudioData).toHaveBeenCalledTimes(4);
    const natalieFetches = f.fetcher.mock.calls.filter(call => String(call[0]).endsWith('/natalie/stay.ogg'));
    expect(natalieFetches).toHaveLength(2); expect(f.engine.cacheStats).toEqual({ entries: 2, bytes: 256 });
    f.engine.clearCache(); expect(f.engine.cacheStats).toEqual({ entries: 0, bytes: 0 });
  });

  it('does not cache a single oversized clip, and zero cache entries disables retention', async () => {
    const f = fixture({ maxCacheBytes: 64 });
    for (let i = 0; i < 2; i++) { const voice = await say(f.engine); expect(voice.state).toBe('playing'); end(f.context); await voice.finished; }
    expect(f.context.decodeAudioData).toHaveBeenCalledTimes(2); expect(f.engine.cacheStats).toEqual({ entries: 0, bytes: 0 });
    const none = fixture({ maxCacheEntries: 0 }), voice = await say(none.engine);
    expect(none.engine.cacheStats.entries).toBe(0); end(none.context); await voice.finished;
  });

  it.each(['encoded', 'header', 'decoded', 'duration', 'empty'])('rejects %s clips outside the configured limits', async kind => {
    const f = fixture(kind === 'encoded' || kind === 'header' ? { maxClipBytes: 2 } : { maxDecodedBytes: 100, maxClipSeconds: 5 });
    if (kind === 'header') f.fetcher.mockImplementation(async input => String(input).endsWith('/manifest.json')
      ? new Response(JSON.stringify(manifest())) : new Response(new Uint8Array([1]), { headers: { 'content-length': '100000000' } }));
    if (kind === 'duration') f.context.decodeAudioData.mockResolvedValue(buffer(6));
    if (kind === 'empty') f.context.decodeAudioData.mockResolvedValue(buffer(0));
    const voice = await say(f.engine); expect(await voice.finished).toEqual({ reason: 'failed' });
    expect(f.context.sources).toHaveLength(0); expect(f.engine.cacheStats.entries).toBe(0);
  });
});

describe('spatial speech and shared AudioEngine integration', () => {
  it('fails open if a live spatial update is rejected, releasing the required speech channel', async () => {
    const f = fixture(); Object.assign(f.host, { mono: true });
    const voice = await say(f.engine, 0, { required: true, position: { x: 3, y: 12, z: 0 } });
    vi.spyOn(f.context, 'createPanner').mockImplementationOnce(() => { throw new Error('Spatial device unavailable'); });
    Object.assign(f.host, { mono: false });
    expect(() => f.engine.update()).not.toThrow();
    expect(await voice.finished).toEqual({ reason: 'failed' });
    expect(voice.error).toBe('Spatial device unavailable'); expect(f.engine.active).toBeNull();
    expect(f.context.sources[0].stopped).toBe(1); expect(f.context.stateListeners.size).toBe(0);
    const next = await say(f.engine, 1, { required: true });
    expect(next.state).toBe('playing'); end(f.context); await next.finished;
  });

  it('uses all three dimensions and fades monotonically to silence', () => {
    const origin = { x: 0, y: 0, z: 0 };
    expect(voiceDistanceGain(origin, origin)).toBe(1);
    expect(voiceDistanceGain({ x: 0, y: 12, z: 0 }, origin)).toBeCloseTo(voiceDistanceGain({ x: 12, y: 0, z: 0 }, origin));
    expect(voiceDistanceGain({ x: 0, y: 24, z: 0 }, origin)).toBeLessThan(voiceDistanceGain({ x: 0, y: 12, z: 0 }, origin));
    expect(voiceDistanceGain({ x: 60, y: 0, z: 0 }, origin)).toBe(0);
    expect(voiceDistanceGain({ x: Number.NaN, y: 0, z: 0 }, origin)).toBe(0);
  });

  it('retains distance attenuation in mono, updates moving sources and switches stereo without double gain', async () => {
    const f = fixture(); let position = { x: 3, y: 12, z: 0 };
    const voice = await say(f.engine, 0, { position: () => position }), gain = f.context.gains[0], panner = f.context.panners[0];
    const originalGain = voiceDistanceGain(position, f.host.listener);
    expect(gain.gain.value).toBeCloseTo(originalGain); expect(panner.rolloffFactor).toBe(0);
    expect(panner.positionY.value).toBe(12); expect(gain.connections.has(panner)).toBe(true);
    Object.assign(f.host, { mono: true }); f.engine.update();
    expect(gain.gain.value).toBeCloseTo(originalGain); expect(gain.connections.has(f.output)).toBe(true);
    expect(panner.connections.size).toBe(0); expect(gain.connections.size).toBe(1);
    position = { x: 3, y: 24, z: 0 }; f.engine.update(); expect(gain.gain.value).toBeLessThan(originalGain);
    Object.assign(f.host.listener, position); f.engine.update(); expect(gain.gain.value).toBe(1);
    Object.assign(f.host, { mono: false }); f.engine.update();
    expect(f.context.panners).toHaveLength(1); expect(gain.connections.has(panner)).toBe(true); expect(panner.positionY.value).toBe(24);
    end(f.context); await voice.finished; expect(panner.connections.size).toBe(0);
  });

  it('keeps narration/offstage providers non-spatial but invalid actor coordinates silent', async () => {
    const f = fixture(), narrator = await say(f.engine);
    expect(f.context.panners).toHaveLength(0); expect(f.context.gains[0].gain.value).toBe(1); end(f.context); await narrator.finished;
    let position: { x: number; y: number; z: number } | undefined = { x: 0, y: 0, z: 0 };
    const actor = await say(f.engine, 1, { position: () => position });
    position = undefined; f.engine.update(); expect(f.context.gains[1].gain.value).toBe(1);
    expect(f.context.gains[1].connections.has(f.output)).toBe(true);
    position = { x: Number.NaN, y: 0, z: 0 }; f.engine.update(); expect(f.context.gains[1].gain.value).toBe(0);
    end(f.context); await actor.finished;
  });

  it('stores listener changes before unlock and exposes only the already-created VO bus', () => {
    const audio = new AudioEngine(); expect(audio.getVoiceOutput()).toBeNull();
    audio.updateListener(2, 8, 3, -1, 0); expect(audio.listener).toEqual({ x: 2, y: 8, z: 3, fx: -1, fz: 0 });
    const context = new Context(), output = new Node(); audio.ctx = context as unknown as AudioContext;
    (audio as unknown as { buses: Map<string, AudioNode> }).buses.set('vo', output as unknown as AudioNode);
    expect(audio.getVoiceOutput()).toEqual({ context, output });
    audio.updateListener(4, 16, 5, 1, 0); expect(context.listener.positionY.value).toBe(16); expect(audio.listener.y).toBe(16);
    context.close(); expect(audio.getVoiceOutput()).toBeNull();
  });
});
