/** Presentation-only speech ownership. A pending fetch counts as live speech;
 * stale async completions can never unlock or speak over a newer scene. */
export type SpeechPosition = { x: number; y: number; z: number };
export type SpeechResult = { reason: 'ended' | 'failed' | 'cancelled' };
export interface SpeechHandle {
  finished: Promise<SpeechResult>;
  readonly progress?: number;
  readonly error?: string;
  pause(): void;
  resume(): void;
  stop(): void;
}
export interface SpeechEngine {
  start(speaker: string, text: string, options: { position?: SpeechPosition | (() => SpeechPosition | undefined); required?: boolean }): Promise<SpeechHandle>;
}
export interface SpeechCue {
  key: string;
  speaker: string;
  text: string;
  required?: boolean;
  position?: () => SpeechPosition | undefined;
}

/** One lane, no automatic retries and no unbounded decoded-audio queue. The
 * engine supplies actual ended/failed results; the active-clock watchdog is a
 * last resort for a broken browser/transport, and never advances while paused. */
export class VoiceLineSession {
  key: string | null = null;
  pending = false;
  private token = 0;
  private handle: SpeechHandle | null = null;
  private cue: SpeechCue | null = null;
  private age = 0;
  private paused = false;
  private settle?: (result: SpeechResult) => void;
  finished: Promise<SpeechResult> = Promise.resolve({ reason: 'ended' });
  constructor(private engine: SpeechEngine, private onFailure?: (cue: SpeechCue, error?: string) => void, private beforeStart?: () => Promise<unknown>) {}
  get progress() { return this.handle?.progress ?? 0; }

  sync(cue: SpeechCue | null): Promise<SpeechResult> {
    if (cue?.key === this.key) { this.cue = cue; return this.finished; }
    this.clear();
    if (!cue?.text.trim()) { this.key = cue?.key ?? null; return this.finished; }
    const token = this.token;
    this.key = cue.key; this.cue = cue; this.pending = true;
    this.finished = new Promise(resolve => { this.settle = resolve; });
    const finish = (result: SpeechResult, error?: string) => {
      if (token !== this.token) return;
      this.pending = false; this.settle?.(result); this.settle = undefined;
      if (result.reason === 'failed') this.onFailure?.(cue, error ?? this.handle?.error);
    };
    // Promise.resolve also catches synchronous engine failures without turning
    // an unavailable recording into a stuck interact/vision gate.
    void Promise.resolve().then(async () => {
      if (token !== this.token) return null;
      await this.beforeStart?.();
      if (token !== this.token) return null;
      return this.engine.start(cue.speaker, cue.text, { position: cue.position, required: cue.required });
    }).then(handle => {
      if (!handle) return;
      if (token !== this.token) { handle.stop(); return; }
      this.handle = handle; this.age = 0;
      if (this.paused) handle.pause();
      void handle.finished.then(finish, () => finish({ reason: 'failed' }));
    }, error => finish({ reason: 'failed' }, error instanceof Error ? error.message : undefined));
    return this.finished;
  }
  ready(key: string | null | undefined) { return !key || this.key === key && !this.pending; }
  retry() { if (this.pending) return this.finished; const cue = this.cue; this.clear(); return this.sync(cue); }
  setPaused(paused: boolean) {
    if (paused === this.paused) return;
    this.paused = paused;
    if (paused) this.handle?.pause(); else this.handle?.resume();
  }
  update(dt: number, paused = false) {
    this.setPaused(paused);
    if (paused || !this.pending) return;
    this.age += Math.max(0, dt);
    const timeout = this.handle ? Math.max(120, Math.min(1800, (this.cue?.text.length ?? 0) * .3 + 30)) : 35;
    if (this.age < timeout) return;
    // Invalidate an unresolved start too. If it eventually yields a handle,
    // the stale-token branch stops it before it can remain in the next scene.
    this.token++; this.handle?.stop(); this.handle = null;
    this.pending = false; this.settle?.({ reason: 'failed' }); this.settle = undefined;
    if (this.cue) this.onFailure?.(this.cue, 'Voice playback timed out');
  }
  clear() {
    this.token++; this.handle?.stop(); this.handle = null;
    this.settle?.({ reason: 'cancelled' }); this.settle = undefined;
    this.key = null; this.pending = false; this.cue = null; this.age = 0;
    this.finished = Promise.resolve({ reason: 'cancelled' });
  }
}
