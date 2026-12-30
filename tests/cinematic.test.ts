import { describe, it, expect } from 'vitest';
import introJson from '../assets/cinematics/intro/intro.json';
import manifest from '../assets/audio/audio-manifest.json';
import { CinematicPlayer, validateIntro, panAt, SKIP_HOLD_MS, TRANSITION_MS, shouldPlayIntro, markIntroSeen, type Slide } from '../src/game/cinematic/intro';

const events = (manifest as any).events as Record<string, unknown>;
const mk = (n: number, tr: Slide['transition'][] = []): Slide[] => Array.from({ length: n }, (_, i) => ({ image: `f${i}.png`, durationMs: 2000, pan: { from: [0.4, 0.5, 1], to: [0.6, 0.5, 1.2] }, transition: tr[i] ?? 'fade', sfx: [{ eventId: 'ui.click', offsetMs: 500 }], subtitle: { speaker: 'N', text: 'line ' + i } }));
function run(p: CinematicPlayer, ms: number, held = false, step = 16) { let f = p.frame(); for (let t = 0; t < ms; t += step) f = p.update(step, held); return f; }

describe('intro cinematic', () => {
  it('shipped intro.json is valid, every narrated slide has a subtitle, and every sfx eventId exists in the audio manifest', () => {
    const { slides, errors } = validateIntro(introJson, id => id in events);
    expect(errors).toEqual([]); expect(slides.length).toBeGreaterThanOrEqual(6);
    for (const s of slides) { if (s.durationMs >= 1000) expect(s.subtitle?.text.length).toBeGreaterThan(0); // sub-second strike flashes carry no line
       expect(s.pan.from[2]).toBeGreaterThanOrEqual(1); }
    expect(events['music.hub']).toBeTruthy();
  });
  it('validation rejects malformed slides and unknown events', () => {
    expect(validateIntro({}).errors.length).toBe(1);
    const r = validateIntro([{ image: 'a', durationMs: 0, pan: { from: [0, 0, 1], to: [0, 0, 1] } }, { image: 'b', durationMs: 10, pan: { from: [0, 0], to: [0, 0, 1] } }, { image: 'c', durationMs: 10, pan: { from: [0, 0, 1], to: [0, 0, 1] }, transition: 'wipe', sfx: [{ eventId: 'nope', offsetMs: 0 }] }], id => id in events);
    expect(r.slides.length).toBe(1); expect(r.slides[0].transition).toBe('cut'); expect(r.errors.length).toBe(4);
  });
  it('Ken Burns pans ease from → to across the slide', () => {
    const s = mk(1)[0]; expect(panAt(s, 0)).toEqual([0.4, 0.5, 1]); const m = panAt(s, 1000); expect(m[0]).toBeCloseTo(0.5); expect(m[2]).toBeCloseTo(1.1); expect(panAt(s, 5000)).toEqual([0.6, 0.5, 1.2]);
  });
  it('plays through: slides advance, transitions mix, sfx fire once at their offsets, music starts and stops, subtitles always shown', () => {
    const sfx: string[] = [], music: (string | null)[] = []; let ended: boolean | null = null;
    const p = new CinematicPlayer(mk(3, ['cut', 'fade', 'flash']), { sfx: id => sfx.push(id), music: id => music.push(id), end: s => { ended = s; } });
    let f = p.update(0, false); expect(music).toEqual(['music.hub']); expect(f.index).toBe(0); expect(f.subtitle?.text).toBe('line 0');
    f = run(p, 600); expect(sfx.length).toBe(1);
    f = run(p, 1400 + 100); expect(f.index).toBe(1); expect(f.prev?.index).toBe(0); expect(f.mix).toBeGreaterThan(0); expect(f.mix).toBeLessThan(1);
    f = run(p, TRANSITION_MS.fade); expect(f.prev).toBeNull(); expect(f.mix).toBe(1); expect(f.subtitle?.text).toBe('line 1');
    f = run(p, 2000 - TRANSITION_MS.fade - 100 + 50); expect(f.index).toBe(2); expect(f.flash).toBeGreaterThan(0.5);
    f = run(p, 3000); expect(f.done).toBe(true); expect(f.skipped).toBe(false); expect(ended).toBe(false); expect(sfx.length).toBe(3); expect(music.at(-1)).toBeNull();
  });
  it('hold any input to skip: progress ring fills, a short tap does not skip, release resets', () => {
    const p = new CinematicPlayer(mk(4), { sfx() {} }); p.update(16, false);
    let f = run(p, SKIP_HOLD_MS * 0.5, true); expect(f.skip).toBeGreaterThan(0.4); expect(f.done).toBe(false);
    f = p.update(16, false); expect(f.skip).toBe(0);
    f = run(p, SKIP_HOLD_MS + 50, true); expect(f.done).toBe(true); expect(f.skipped).toBe(true);
  });
  it('input already held when the intro starts must be released before it can skip', () => {
    const p = new CinematicPlayer(mk(2), { sfx() {} }); const f = run(p, SKIP_HOLD_MS * 2, true); expect(f.done).toBe(false); expect(f.skip).toBe(0);
  });
  it('first launch only, replayable', () => {
    const store = new Map<string, string>(); const s = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    expect(shouldPlayIntro(s)).toBe(true); markIntroSeen(s); expect(shouldPlayIntro(s)).toBe(false);
  });
});
