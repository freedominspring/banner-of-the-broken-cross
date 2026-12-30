// Slideshow cinematic model (pure, deterministic, unit-tested). Rendering lives in ./view.ts.
export type Transition = 'cut' | 'fade' | 'flash';
export interface Slide {
  image: string; durationMs: number;
  pan: { from: [number, number, number]; to: [number, number, number] };
  transition: Transition; sfx: { eventId: string; offsetMs: number }[];
  subtitle?: { speaker: string; text: string };
}
export const TRANSITION_MS: Record<Transition, number> = { cut: 0, fade: 900, flash: 450 };
/** hold any key/button this long to skip */
export const SKIP_HOLD_MS = 1000;

export function validateIntro(raw: unknown, knownEvents?: (id: string) => boolean): { slides: Slide[]; errors: string[] } {
  const errors: string[] = []; const slides: Slide[] = [];
  if (!Array.isArray(raw)) return { slides, errors: ['intro.json must be an array of slides'] };
  raw.forEach((s: any, i) => {
    const e = (m: string) => errors.push(`slide ${i}: ${m}`);
    if (!s || typeof s.image !== 'string') return e('image must be a string');
    if (!(s.durationMs > 0)) return e('durationMs must be > 0');
    const v3 = (a: any) => Array.isArray(a) && a.length === 3 && a.every((n: any) => typeof n === 'number');
    if (!s.pan || !v3(s.pan.from) || !v3(s.pan.to)) return e('pan.from/to must be [x, y, scale]');
    const tr: Transition = ['cut', 'fade', 'flash'].includes(s.transition) ? s.transition : (e(`unknown transition "${s.transition}", using cut`), 'cut');
    const sfx = Array.isArray(s.sfx) ? s.sfx.filter((x: any) => typeof x?.eventId === 'string' && x.offsetMs >= 0) : [];
    if (knownEvents) for (const x of sfx) if (!knownEvents(x.eventId)) e(`unknown sfx eventId ${x.eventId}`);
    const sub = s.subtitle && typeof s.subtitle.text === 'string' ? { speaker: String(s.subtitle.speaker ?? ''), text: s.subtitle.text } : undefined;
    slides.push({ image: s.image, durationMs: s.durationMs, pan: { from: [...s.pan.from] as [number, number, number], to: [...s.pan.to] as [number, number, number] }, transition: tr, sfx, subtitle: sub });
  });
  return { slides, errors };
}

const ease = (t: number) => t * t * (3 - 2 * t);
export interface Frame {
  index: number; t: number;               // slide index, ms into slide
  pan: [number, number, number];          // current Ken Burns focus + scale
  prev: { index: number; pan: [number, number, number] } | null; // outgoing slide during a fade
  mix: number;                            // 0..1 incoming opacity (fade)
  flash: number;                          // 0..1 white overlay (flash)
  subtitle: Slide['subtitle'] | null; subtitleAlpha: number;
  skip: number;                           // 0..1 hold-to-skip progress
  done: boolean; skipped: boolean;
}
export function panAt(s: Slide, t: number): [number, number, number] {
  const k = ease(Math.min(1, Math.max(0, t / s.durationMs))); const a = s.pan.from, b = s.pan.to;
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, Math.max(1, a[2] + (b[2] - a[2]) * k)];
}

export class CinematicPlayer {
  time = 0; private holdMs = 0; /** input held when the cinematic starts (e.g. the key that launched it) must be released before it can count toward a skip */ private armed = false; private fired = new Set<string>(); done = false; skipped = false; started = false;
  readonly total: number; private starts: number[] = [];
  constructor(public slides: Slide[], private hooks: { sfx(id: string): void; music?(id: string | null): void; end?(skipped: boolean): void; canAdvance?(index: number): boolean; allowSkip?: boolean } = { sfx() {} }, public music: string | null = 'music.hub') {
    let acc = 0; for (const s of slides) { this.starts.push(acc); acc += s.durationMs; } this.total = acc;
    if (!slides.length) this.done = true;
  }
  /** advance by dt ms; anyHeld = any key, mouse button or pad button currently held */
  update(dtMs: number, anyHeld: boolean): Frame {
    if (!this.started && !this.done) { this.started = true; this.hooks.music?.(this.music); }
    if (!this.done) {
      if (!anyHeld) this.armed = true;
      this.holdMs = this.hooks.allowSkip !== false && anyHeld && this.armed ? this.holdMs + dtMs : 0;
      if (this.holdMs >= SKIP_HOLD_MS) this.finish(true);
      else {
        const index = this.indexAt(this.time), end = this.starts[index] + (this.slides[index]?.durationMs ?? 0);
        if (this.hooks.canAdvance) {
          // At most one new slide per update, so a long frame cannot leap past
          // a recording whose loading handle has not yet been installed.
          const limit = this.hooks.canAdvance(index) ? end : Math.max(this.time, end - .001);
          this.time = Math.min(this.time + Math.max(0, dtMs), limit);
        } else this.time += dtMs;
        if (this.time >= this.total) { this.time = this.total; this.finish(false); }
      }
    }
    return this.frame();
  }
  private finish(skipped: boolean) { if (this.done) return; this.done = true; this.skipped = skipped; this.hooks.music?.(null); this.hooks.end?.(skipped); }
  /** Leaving the whole introduction remains possible without treating an
   * ordinary confirm/held movement button as permission to skip dialogue. */
  cancel() { this.finish(true); }
  indexAt(time: number) { let i = 0; while (i + 1 < this.slides.length && time >= this.starts[i + 1]) i++; return i; }
  frame(): Frame {
    const i = this.indexAt(Math.min(this.time, Math.max(0, this.total - 0.001))); const s = this.slides[i];
    if (!s) return { index: 0, t: 0, pan: [0.5, 0.5, 1], prev: null, mix: 1, flash: 0, subtitle: null, subtitleAlpha: 0, skip: 0, done: true, skipped: this.skipped };
    const t = this.time - this.starts[i];
    // sfx: fire every cue whose offset has passed (once each), including cues skipped over by a long frame
    if (!this.done) for (let j = 0; j <= i; j++) this.slides[j].sfx.forEach((c, k) => { const key = j + ':' + k; if (!this.fired.has(key) && this.time >= this.starts[j] + c.offsetMs) { this.fired.add(key); if (j === i) this.hooks.sfx(c.eventId); } });
    const tr = TRANSITION_MS[s.transition]; let mix = 1, flash = 0, prev: Frame['prev'] = null;
    if (s.transition === 'fade' && t < tr) { mix = ease(t / tr); if (i > 0) prev = { index: i - 1, pan: panAt(this.slides[i - 1], this.slides[i - 1].durationMs + t) }; }
    if (s.transition === 'flash' && t < tr) flash = 1 - t / tr;
    // a fade from black at the very start and to black at the very end
    if (i === 0 && s.transition !== 'flash') mix = Math.min(mix, ease(Math.min(1, t / 900)));
    const waitingForVoice = this.hooks.canAdvance?.(i) === false;
    const remain = this.total - this.time; if (remain < 700 && !waitingForVoice) mix = Math.min(mix, ease(remain / 700));
    const subA = s.subtitle ? Math.min(1, t / 250, waitingForVoice ? 1 : Math.max(0, (s.durationMs - t) / 250)) : 0;
    return { index: i, t, pan: panAt(s, t), prev, mix, flash, subtitle: s.subtitle ?? null, subtitleAlpha: subA, skip: Math.min(1, this.holdMs / SKIP_HOLD_MS), done: this.done, skipped: this.skipped };
  }
}

export const INTRO_SEEN_KEY = 'barbelo.introSeen.v1';
export function shouldPlayIntro(store: Pick<Storage, 'getItem'> | null): boolean { try { return !store || store.getItem(INTRO_SEEN_KEY) !== '1'; } catch { return true; } }
export function markIntroSeen(store: Pick<Storage, 'setItem'> | null) { try { store?.setItem(INTRO_SEEN_KEY, '1'); } catch { /* private mode */ } }
