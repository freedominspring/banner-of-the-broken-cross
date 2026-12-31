import { canonicalSpeaker, voiceTextKey, type VoiceManifest, type VoiceManifestLine } from '../game/voice-catalog';

export type VoiceFinishReason = 'ended' | 'failed' | 'cancelled';
export type VoiceState = 'loading' | 'playing' | 'paused' | VoiceFinishReason;
export interface VoicePosition { x: number; y: number; z: number }
export interface VoiceFinish { reason: VoiceFinishReason }
export interface VoiceHandle {
  readonly key: string;
  readonly speaker: string;
  readonly text: string;
  readonly required: boolean;
  readonly state: VoiceState;
  /** Actual decoded duration and AudioContext-clock playback, in seconds. */
  readonly duration: number;
  readonly elapsed: number;
  readonly progress: number;
  readonly error: string | undefined;
  /** Always resolves, including missing/blocked/failed recordings. Never rejects. */
  readonly finished: Promise<VoiceFinish>;
  pause(): void;
  resume(): void;
  stop(): void;
}
export interface VoiceStartOptions {
  /** Omit/return undefined for narration or offstage speech. Providers are
   * evaluated by update() for moving actors. Invalid coordinates are silent. */
  position?: VoicePosition | (() => VoicePosition | undefined);
  /** A required story line can replace a bark, never another required line. */
  required?: boolean;
  volume?: number;
}
export interface VoiceAudioHost {
  getVoiceOutput(): { context: AudioContext; output: AudioNode } | null;
  readonly listener: VoicePosition;
  readonly mono: boolean;
  focusDialogue?(voice: object, playing: boolean): void;
}
export interface VoiceEngineOptions {
  /** Paths in the manifest are relative to this URL, not the page or SFX base. */
  manifestUrl?: string;
  fetcher?: typeof fetch;
  maxCacheBytes?: number;
  maxCacheEntries?: number;
  maxClipBytes?: number;
  maxDecodedBytes?: number;
  maxClipSeconds?: number;
  loadTimeoutMs?: number;
}

/** The same 3D attenuation applies with or without stereo/HRTF panning. The
 * final 20 metres fade smoothly to silence instead of snapping at max range. */
export function voiceDistanceGain(position: VoicePosition, listener: VoicePosition): number {
  const distance = Math.hypot(position.x - listener.x, position.y - listener.y, position.z - listener.z);
  if (!Number.isFinite(distance)) return 0;
  const inverse = distance <= 2 ? 1 : 2 / (2 + 1.2 * (distance - 2));
  return inverse * Math.max(0, Math.min(1, (60 - distance) / 20));
}

/** Lift quiet recordings toward -22 dBFS RMS without pushing boosted peaks
 * above -2 dBFS. Only use the signal review bound to the verified recording. */
type ReviewedVoiceLine = VoiceManifestLine & {
  review?: { acceptedForRelease?: boolean; audioSha256?: string; signal?: { rms?: number; peak?: number } };
};

export function reviewedVoiceGain(line: ReviewedVoiceLine): number {
  const review = line.review, rms = review?.signal?.rms, peak = review?.signal?.peak;
  if (!line.sha256 || !review?.acceptedForRelease || review.audioSha256 !== line.sha256
    || typeof rms !== 'number' || typeof peak !== 'number' || !Number.isFinite(rms) || !Number.isFinite(peak)
    || rms <= 0 || peak < rms) return 1;
  return Math.max(1, Math.min(10 ** (16 / 20), 10 ** (-22 / 20) / rms, 10 ** (-2 / 20) / peak));
}

function checkAbort(signal: AbortSignal): void {
  if (signal.aborted) throw new Error(typeof signal.reason === 'string' ? signal.reason : 'Voice load cancelled');
}

/** Fetch implementations and decodeAudioData cannot all be physically aborted.
 * Detach their result promptly; a late resolution never starts cancelled speech. */
function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(new Error('Voice load cancelled'));
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => { signal.removeEventListener('abort', onAbort); reject(new Error(typeof signal.reason === 'string' ? signal.reason : 'Voice load cancelled')); };
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(value => { signal.removeEventListener('abort', onAbort); resolve(value); }, error => { signal.removeEventListener('abort', onAbort); reject(error); });
  });
}

function positive(value: number | undefined, fallback: number): number {
  return value === undefined || !Number.isFinite(value) ? fallback : Math.max(0, value);
}

export class VoiceEngine {
  private readonly url: string;
  private readonly fetcher: typeof fetch;
  private readonly maxCacheBytes: number;
  private readonly maxCacheEntries: number;
  private readonly maxClipBytes: number;
  private readonly maxDecodedBytes: number;
  private readonly maxClipSeconds: number;
  private readonly loadTimeoutMs: number;
  private manifest: VoiceManifest | null = null;
  private cache = new Map<string, { buffer: AudioBuffer; bytes: number }>();
  private cacheBytes = 0;
  /** At most one unabortable browser decode, even when barks are pre-empted. */
  private decoding: Promise<void> | null = null;
  private current: RecordedVoice | null = null;
  private paused = false;
  private disposed = false;

  constructor(private readonly audio: VoiceAudioHost, options: VoiceEngineOptions = {}) {
    const base = globalThis.document?.baseURI ?? globalThis.location?.href ?? 'http://localhost/';
    this.url = new URL(options.manifestUrl ?? './audio/voices/manifest.json', base).href;
    this.fetcher = options.fetcher ?? ((...args) => globalThis.fetch(...args));
    this.maxCacheBytes = positive(options.maxCacheBytes, 8 * 1024 * 1024);
    this.maxCacheEntries = Math.floor(positive(options.maxCacheEntries, 4));
    this.maxClipBytes = positive(options.maxClipBytes, 8 * 1024 * 1024);
    this.maxDecodedBytes = positive(options.maxDecodedBytes, 64 * 1024 * 1024);
    this.maxClipSeconds = positive(options.maxClipSeconds, 300);
    this.loadTimeoutMs = Math.max(1, positive(options.loadTimeoutMs, 20000));
  }

  get active(): VoiceHandle | null { return this.current; }
  get progress(): { state: VoiceState; elapsed: number; duration: number; fraction: number } | null {
    const voice = this.current;
    return voice ? { state: voice.state, elapsed: voice.elapsed, duration: voice.duration, fraction: voice.progress } : null;
  }
  get cacheStats(): { entries: number; bytes: number } { return { entries: this.cache.size, bytes: this.cacheBytes }; }

  /** Returns immediately with a cancellable loading handle; never awaits the
   * recording. One speech channel avoids overlapping/indefinitely queued lines.
   * Callers must stop a required line explicitly on scene exit, not on advance. */
  async start(speaker: string, text: string, options: VoiceStartOptions = {}): Promise<VoiceHandle> {
    const voice = new RecordedVoice(voiceTextKey(speaker, text), speaker, text, options, () => {
      if (this.current === voice) this.current = null;
    });
    if (this.disposed) { voice.fail('Voice engine disposed'); return voice; }
    const existing = this.current;
    if (existing) {
      if (options.required && !existing.required) existing.stop();
      else { voice.fail('Voice channel busy'); return voice; }
    }
    this.current = voice;
    const output = this.audio.getVoiceOutput();
    if (!output || output.context.state !== 'running') { voice.fail('Audio is not unlocked'); return voice; }
    if (this.paused) voice.pause();
    void this.prepare(voice, output);
    return voice;
  }

  pause(): void { this.paused = true; this.current?.pause(); }
  resume(): void { this.paused = false; this.current?.resume(); }
  stopAll(): void { this.current?.stop(); }
  /** Call once per game frame, including paused frames, for moving emitters,
   * listener distance and live mono accessibility changes. */
  update(): void {
    const voice = this.current;
    try { voice?.updateSpatial(this.audio); }
    catch (error) { voice?.fail(error instanceof Error ? error.message : 'Voice spatial audio failed'); }
  }
  clearCache(): void { this.cache.clear(); this.cacheBytes = 0; }
  private warming?: { controller: AbortController; task: Promise<VoiceManifest> };
  /** Load the local index during scene preparation. Never unlock, decode or
   * play audio on behalf of the player. Playback can retry a failed prefetch. */
  async warmManifest(): Promise<boolean> {
    if (this.disposed) return false;
    if (this.manifest) return true;
    if (!this.warming) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), Math.min(2500, this.loadTimeoutMs));
      const task = this.loadManifest(controller.signal).finally(() => {
        clearTimeout(timeout);
        if (this.warming?.controller === controller) this.warming = undefined;
      });
      this.warming = { controller, task };
    }
    try { await this.warming.task; return !this.disposed; }
    catch { return false; }
  }
  dispose(): void { this.disposed = true; this.warming?.controller.abort(); this.stopAll(); this.clearCache(); this.manifest = null; }

  private async prepare(voice: RecordedVoice, output: { context: AudioContext; output: AudioNode }): Promise<void> {
    const signal = voice.abort.signal;
    const timeout = setTimeout(() => voice.fail('Voice loading timed out'), this.loadTimeoutMs);
    try {
      if (this.warming) {
        try { await abortable(this.warming.task, signal); } catch { checkAbort(signal); }
      }
      const manifest = await this.loadManifest(signal);
      checkAbort(signal);
      const line = Object.hasOwn(manifest.lines, voice.key) ? manifest.lines[voice.key] : undefined;
      if (!line || line.text !== voice.text || canonicalSpeaker(line.speaker) !== canonicalSpeaker(voice.speaker)
        || voiceTextKey(line.speaker, line.text) !== voice.key) throw new Error('No matching recorded dialogue');
      voice.setDuration(line.duration);
      const url = this.clipUrl(line.path);
      // Include identity/hash so changed audio at the same path cannot reuse an old buffer.
      const cacheKey = `${voice.key}\u0000${url}\u0000${line.sha256 ?? ''}`;
      let cached = this.cache.get(cacheKey);
      if (cached) { this.cache.delete(cacheKey); this.cache.set(cacheKey, cached); }
      if (!cached) {
        if (this.decoding) await abortable(this.decoding, signal);
        checkAbort(signal);
        const response = await abortable(this.fetcher(url, { signal }), signal);
        if (!response.ok) throw new Error(`Voice fetch failed (${response.status})`);
        const bytes = await this.readLimited(response, this.maxClipBytes, signal);
        if (line.sha256) {
          if (!globalThis.crypto?.subtle) throw new Error('Voice integrity verification unavailable');
          const hash = await abortable(globalThis.crypto.subtle.digest('SHA-256', bytes), signal);
          const actual = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
          if (actual !== line.sha256.toLowerCase()) throw new Error('Voice recording hash mismatch');
        }
        checkAbort(signal);
        const decoding = output.context.decodeAudioData(bytes);
        const pending = decoding.then(() => {}, () => {});
        this.decoding = pending;
        void pending.then(() => { if (this.decoding === pending) this.decoding = null; });
        const buffer = await abortable(decoding, signal);
        checkAbort(signal);
        const size = buffer.length * buffer.numberOfChannels * 4;
        if (!Number.isFinite(buffer.duration) || buffer.duration <= 0 || buffer.duration > this.maxClipSeconds
          || !Number.isFinite(size) || size <= 0 || size > this.maxDecodedBytes) throw new Error('Decoded voice exceeds playback limits');
        cached = { buffer, bytes: size };
        this.remember(cacheKey, cached);
      }
      checkAbort(signal);
      voice.play(cached.buffer, output, this.audio, reviewedVoiceGain(line));
    } catch (error) {
      voice.fail(error instanceof Error ? error.message : 'Voice recording failed');
    } finally { clearTimeout(timeout); }
  }

  private async loadManifest(signal: AbortSignal): Promise<VoiceManifest> {
    if (this.manifest) return this.manifest;
    const response = await abortable(this.fetcher(this.url, { signal }), signal);
    if (!response.ok) throw new Error(`Voice manifest unavailable (${response.status})`);
    const bytes = await this.readLimited(response, 4 * 1024 * 1024, signal);
    const value = JSON.parse(new TextDecoder().decode(bytes)) as Partial<VoiceManifest>;
    if (value?.version !== 1 || !value.lines || typeof value.lines !== 'object' || Array.isArray(value.lines)) throw new Error('Invalid voice manifest');
    const lines: VoiceManifest['lines'] = Object.create(null);
    for (const [key, candidate] of Object.entries(value.lines)) {
      const line = candidate as VoiceManifestLine | null;
      if (!line || typeof line.path !== 'string' || typeof line.text !== 'string' || typeof line.speaker !== 'string'
        || !Number.isFinite(line.duration) || line.duration <= 0 || line.duration > this.maxClipSeconds
        || (line.sha256 !== undefined && (typeof line.sha256 !== 'string' || !/^[a-f\d]{64}$/i.test(line.sha256)))) continue;
      try { this.clipUrl(line.path); } catch { continue; }
      if (key !== voiceTextKey(line.speaker, line.text)) continue;
      lines[key] = line;
    }
    checkAbort(signal);
    this.manifest = { version: 1, lines };
    return this.manifest;
  }

  private clipUrl(path: string): string {
    // Packaged local assets only. Refuse remote hosts, traversal and URL tricks.
    let decoded: string;
    try { decoded = decodeURIComponent(path); } catch { throw new Error('Invalid recording path'); }
    if (!decoded || decoded.trim() !== decoded || /^[\/\\]/.test(decoded) || /[:?#\\\u0000]/.test(decoded)
      || decoded.split('/').some(part => part === '..' || part === '.')) throw new Error('Unsafe recording path');
    const root = new URL('.', this.url), clip = new URL(path, root);
    if (clip.origin !== root.origin || !clip.pathname.startsWith(root.pathname)) throw new Error('Unsafe recording path');
    return clip.href;
  }

  private async readLimited(response: Response, limit: number, signal: AbortSignal): Promise<ArrayBuffer> {
    const length = Number(response.headers?.get('content-length'));
    if (Number.isFinite(length) && length > limit) throw new Error('Voice download exceeds size limit');
    if (!response.body) {
      const bytes = await abortable(response.arrayBuffer(), signal);
      if (bytes.byteLength > limit) throw new Error('Voice download exceeds size limit');
      checkAbort(signal); return bytes;
    }
    const reader = response.body.getReader(), chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const next = await abortable(reader.read(), signal);
        if (next.done) break;
        size += next.value.byteLength;
        if (size > limit) throw new Error('Voice download exceeds size limit');
        chunks.push(next.value);
      }
      checkAbort(signal);
      const bytes = new Uint8Array(size); let offset = 0;
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
      return bytes.buffer;
    } finally {
      // Also releases/cancels failed or custom streams that ignore fetch's signal.
      void reader.cancel().catch(() => {}); reader.releaseLock();
    }
  }

  private remember(key: string, cached: { buffer: AudioBuffer; bytes: number }): void {
    if (cached.bytes > this.maxCacheBytes || this.maxCacheEntries === 0) return;
    this.cache.set(key, cached); this.cacheBytes += cached.bytes;
    while (this.cache.size > this.maxCacheEntries || this.cacheBytes > this.maxCacheBytes) {
      const oldest = this.cache.keys().next().value!;
      this.cacheBytes -= this.cache.get(oldest)!.bytes; this.cache.delete(oldest);
    }
  }
}

class RecordedVoice implements VoiceHandle {
  readonly required: boolean;
  readonly abort = new AbortController();
  readonly finished: Promise<VoiceFinish>;
  private finish!: (result: VoiceFinish) => void;
  private phase: VoiceState = 'loading';
  private length = 0;
  private offset = 0;
  private startedAt = 0;
  private settled = false;
  private paused = false;
  private buffer: AudioBuffer | null = null;
  private source: AudioBufferSourceNode | null = null;
  private gain: GainNode | null = null;
  private panner: PannerNode | null = null;
  private panning = false;
  private output: { context: AudioContext; output: AudioNode } | null = null;
  private host: VoiceAudioHost | null = null;
  private failure: string | undefined;
  private readonly contextState = () => { if (this.output?.context.state === 'closed') this.fail('Audio context closed'); };

  private recordingGain = 1;

  constructor(readonly key: string, readonly speaker: string, readonly text: string,
    private readonly options: VoiceStartOptions, private readonly onFinish: () => void) {
    this.required = !!options.required;
    this.finished = new Promise(resolve => { this.finish = resolve; });
  }

  get state(): VoiceState { return this.phase; }
  get duration(): number { return this.length; }
  get elapsed(): number {
    const delta = this.phase === 'playing' && this.output ? Math.max(0, this.output.context.currentTime - this.startedAt) : 0;
    return Math.min(this.length, this.offset + delta);
  }
  get progress(): number { return this.phase === 'ended' ? 1 : this.length > 0 ? this.elapsed / this.length : 0; }
  get error(): string | undefined { return this.failure; }
  setDuration(duration: number): void { if (!this.settled) this.length = duration; }

  play(buffer: AudioBuffer, output: { context: AudioContext; output: AudioNode }, host: VoiceAudioHost, recordingGain: number): void {
    if (this.settled) return;
    if (output.context.state === 'closed') { this.fail('Audio context closed'); return; }
    this.buffer = buffer; this.length = buffer.duration; this.output = output; this.host = host; this.recordingGain = recordingGain;
    output.context.addEventListener('statechange', this.contextState);
    if (!this.paused) this.begin();
  }

  private begin(): void {
    if (this.settled || !this.buffer || !this.output || !this.host || this.source) return;
    if (this.output.context.state === 'closed') { this.fail('Audio context closed'); return; }
    if (this.offset >= this.length) { this.settle('ended'); return; }
    try {
      const context = this.output.context, source = context.createBufferSource();
      this.source = source; source.buffer = this.buffer;
      this.gain = context.createGain(); this.gain.gain.value = 0; source.connect(this.gain);
      this.panning = false; this.gain.connect(this.output.output);
      this.phase = 'playing'; this.startedAt = context.currentTime;
      this.updateSpatial(this.host);
      source.onended = () => { if (this.source === source && !this.paused) this.settle('ended'); };
      source.start(0, this.offset);
      if (this.required) this.host.focusDialogue?.(this, true);
    } catch (error) { this.fail(error instanceof Error ? error.message : 'Voice playback failed'); }
  }

  pause(): void {
    if (this.settled || this.paused) return;
    this.offset = this.elapsed; this.paused = true; this.phase = 'paused'; this.releaseSource();
  }
  resume(): void {
    if (this.settled || !this.paused) return;
    this.paused = false; this.phase = 'loading'; this.begin();
  }
  stop(): void { this.settle('cancelled'); }
  fail(message: string): void { if (!this.settled) { this.failure = message; this.settle('failed'); } }

  updateSpatial(host: VoiceAudioHost): void {
    if (!this.output || !this.gain || this.settled) return;
    let position: VoicePosition | undefined, invalidPosition = false;
    try { position = typeof this.options.position === 'function' ? this.options.position() : this.options.position; } catch { invalidPosition = true; }
    const valid = position && [position.x, position.y, position.z].every(Number.isFinite);
    const volume = Math.min(2, positive(this.options.volume, 1));
    let attenuation = invalidPosition ? 0 : position === undefined ? 1 : valid ? voiceDistanceGain(position!, host.listener) : 0;
    // Keep required dialogue intelligible in wide shots and across the map.
    if (this.required) attenuation = valid ? Math.max(0.8, attenuation) : 1;
    this.gain.gain.setTargetAtTime(volume * this.recordingGain * attenuation, this.output.context.currentTime, 0.025);
    const pan = !!valid && !host.mono;
    if (pan !== this.panning) {
      this.gain.disconnect(); this.panner?.disconnect();
      if (pan) {
        const panner = this.panner ?? this.output.context.createPanner(); this.panner = panner;
        panner.panningModel = 'HRTF'; panner.distanceModel = 'inverse';
        panner.rolloffFactor = 0; // distance already applied above, including mono
        this.gain.connect(panner); panner.connect(this.output.output);
      } else this.gain.connect(this.output.output);
      this.panning = pan;
    }
    if (pan && this.panner) {
      this.panner.positionX.value = position!.x; this.panner.positionY.value = position!.y; this.panner.positionZ.value = position!.z;
    }
  }

  private releaseSource(): void {
    const source = this.source; this.source = null;
    if (source && this.required) this.host?.focusDialogue?.(this, false);
    if (source) { source.onended = null; try { source.stop(); } catch { /* already ended */ } source.disconnect(); }
    this.gain?.disconnect(); this.panner?.disconnect(); this.gain = null; this.panner = null; this.panning = false;
  }
  private settle(reason: VoiceFinishReason): void {
    if (this.settled) return;
    this.offset = reason === 'ended' ? this.length : this.elapsed;
    this.settled = true; this.phase = reason;
    this.abort.abort(); this.releaseSource(); this.buffer = null;
    this.output?.context.removeEventListener('statechange', this.contextState);
    this.output = null; this.host = null;
    this.onFinish(); this.finish({ reason });
  }
}
