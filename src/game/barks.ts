// Bark director (§20, v0.6 §26.7): picks lines from content/writing/barks.json for sim triggers and client-side
// conditions, with priority, per-trigger cooldowns and no-repeat. Recorded
// speech owns its lifetime; a bounded queue never interrupts a playing line.
import barksJson from '../../content/writing/barks.json';
import { normalizeWriting } from './writing';
import type { SimEvent } from './types';
import type { Sim } from './sim';
import type { SpeechPosition, SpeechResult } from './voice-playback';
import { ENEMY_VOICE_BARKS } from './voice-catalog';

export interface BarkLine { id: string; speaker?: string; trigger?: string; text: string }
export interface ActiveBark { line: BarkLine; t: number; dur: number; speaker: string; voicePending?: boolean; position?: () => SpeechPosition | undefined; valid?: () => boolean }
let LINES: BarkLine[] = normalizeWriting(barksJson, 'barks').lines;
/** swap in a new barks file at runtime (writing v3 drops) */
export function setBarkLines(raw: unknown) { LINES = normalizeWriting(raw, 'barks').lines; return LINES.length; }
const SPEAKER_ALIAS: Record<string, string> = { narration: 'narrator', 'the narrator': 'narrator', 'christian ehrlichman': 'christian', 'natalie gabler': 'natalie', 'wayward prince': 'wayward' };
/** sim trigger → writing trigger */
const ALIAS: Record<string, string> = { jest: 'taunt_jokes', round_hound_night: 'round_start', round_masked_eight: 'boss_intro_masked_eight', boss_masked_eight: 'boss_intro_masked_eight', sky_machine_crash: 'boss_phase_sky_machine_crash', tethered: 'shadow_chain_bound' };
const PRIORITY: Record<string, number> = { boss_intro_masked_eight: 5, boss_intro_ship_wrecked_soul: 5, low_health: 4, round_start: 3, door_open: 2, buy: 2, kill: 1, taunt_jokes: 1 };
const COOLDOWN: Record<string, number> = { kill: 9, taunt_jokes: 14, low_health: 25, buy: 6, door_open: 4, round_start: 0 };
const CHANCE: Record<string, number> = { kill: 0.18, taunt_jokes: 0.6 };
export const SPEAKER_NAMES: Record<string, string> = { christian: 'Christian', wayward: 'Wayward', natalie: 'Natalie', narrator: 'Narrator', orc_grunt: 'Orc Grunt', orc_spearman: 'Orc Spearman', orc_captain: 'Orc Captain' };
export const voDuration = (text: string) => 0.4 + 0.06 * text.length;

export class BarkDirector {
  queue: ActiveBark[] = []; current: ActiveBark | null = null; private cd: Record<string, number> = {}; private recent: string[] = []; private wasLow = false;
  log: BarkLine[] = [];
  private failed: ActiveBark | null = null;
  private playback: Promise<SpeechResult> | null = null;
  constructor(public hero: string, private rnd: () => number = Math.random, private onLine?: (b: ActiveBark) => unknown) {}
  pick(trigger: string, speaker: string): BarkLine | null {
    const sp = (l: BarkLine) => SPEAKER_ALIAS[l.speaker ?? ''] ?? l.speaker;
    const pool = LINES.filter(l => l.trigger === trigger && (sp(l) === speaker || (!l.speaker && speaker === 'narrator')));
    if (!pool.length) return null; const fresh = pool.filter(l => !this.recent.includes(l.id)); const from = fresh.length ? fresh : pool;
    return from[Math.floor(this.rnd() * from.length)];
  }
  trigger(raw: string, speaker = this.hero, force = false) {
    const trig = ALIAS[raw] ?? raw; if (!force) { if ((this.cd[trig] ?? 0) > 0) return; if (this.rnd() > (CHANCE[trig] ?? 1)) return; }
    const pr = PRIORITY[trig] ?? 0;
    if (trig === 'boss_intro_masked_eight' && speaker !== 'narrator') { this.say(this.pick(trig, 'narrator'), 'narrator', pr); }
    const line = this.pick(trig, speaker); if (!line) return; this.cd[trig] = COOLDOWN[trig] ?? 6; this.say(line, speaker, pr);
  }
  private say(line: BarkLine | null, speaker: string, pr: number, position?: ActiveBark['position'], valid?: ActiveBark['valid']) {
    if (!line) return;
    const b: ActiveBark = { line, t: 0, dur: voDuration(line.text) + 0.8, speaker, position, valid };
    if (!this.current) { this.current = b; this.start(b); }
    else {
      // Priorities order waiting speech only. Never cancel an audible line just
      // because a low-health/round message arrived in the same combat frame.
      const at = this.queue.findIndex(x => (PRIORITY[x.line.trigger ?? ''] ?? 0) < pr);
      if (at >= 0) this.queue.splice(at, 0, b); else if (this.queue.length < 2) this.queue.push(b); else return;
      this.queue.length = Math.min(2, this.queue.length);
    }
    this.recent.push(line.id); if (this.recent.length > 12) this.recent.shift();
  }
  private start(b: ActiveBark) {
    this.log.push(b.line); if (this.log.length > 200) this.log.splice(0, 100);
    this.playback = null;
    const done = (value: unknown): SpeechResult => {
      const reason = (value as SpeechResult | undefined)?.reason;
      const result: SpeechResult = { reason: reason === 'failed' || reason === 'cancelled' ? reason : 'ended' };
      b.voicePending = false; b.dur = b.t + .25;
      if (result.reason === 'failed' && this.current === b) this.failed = b;
      return result;
    };
    try {
      const playback = this.onLine?.(b);
      if (playback && typeof (playback as PromiseLike<unknown>).then === 'function') {
        b.voicePending = true;
        this.playback = Promise.resolve(playback).then(done, () => done({ reason: 'failed' }));
      }
    } catch { this.playback = Promise.resolve(done({ reason: 'failed' })); }
  }
  /** Restore one failed cue through ordinary bark ownership. The presentation
   * lane may have been cleared after failure; never retry that now-empty lane
   * directly or interrupt a different audible line. No automatic retry loop. */
  retryFailed(): Promise<SpeechResult> {
    if (this.current?.voicePending) return this.playback ?? Promise.resolve({ reason: 'cancelled' });
    const failed = this.failed; this.failed = null;
    if (!failed || failed.valid?.() === false) return Promise.resolve({ reason: 'cancelled' });
    this.current = { ...failed, t: 0, dur: voDuration(failed.line.text) + .8, voicePending: false };
    this.start(this.current);
    return this.playback ?? Promise.resolve({ reason: 'ended' });
  }
  stop() { this.current = null; this.queue.length = 0; this.failed = null; this.playback = null; }
  /** Original enemy speech shares the same bounded lane as hero barks. Spawn
   * and attack cues take the enemy's actual transform, including tower height. */
  handleEnemy(ev: SimEvent, sim: Sim) {
    if (ev.t !== 'spawn' && ev.t !== 'telegraph' || (this.cd.enemy_voice ?? 0) > 0) return;
    const enemy = sim.world.get(ev.e, 'enemy'), actor = sim.world.get(ev.e, 'actor'), t = sim.world.get(ev.e, 'tf');
    if (!enemy || !t || actor?.dead || enemy.def.faction !== 'orc') return;
    const player = sim.playerTf;
    if (Math.hypot(t.x - player.x, t.y - player.y, t.z - player.z) > 28 || this.rnd() > .45) return;
    const speaker = enemy.def.id === 'orc_spearman' ? 'orc_spearman' : ['orc_brute', 'orc_shieldbearer'].includes(enemy.def.id) ? 'orc_captain' : 'orc_grunt';
    const trigger = ev.t === 'spawn' ? 'spot' : 'attack';
    const inLibrary = !sim.arena.campaignCell || sim.arena.campaignCell.includes('library');
    const pool = ENEMY_VOICE_BARKS.filter(line => line.speaker === speaker && line.trigger === trigger && (inLibrary || !/shelves|books|stairs/i.test(line.text)));
    const fresh = pool.filter(line => !this.recent.includes(line.id)), from = fresh.length ? fresh : pool;
    const line = from[Math.floor(this.rnd() * from.length)]; if (!line) return;
    this.cd.enemy_voice = 9;
    this.say(line, speaker, 0, () => {
      const at = sim.world.get(ev.e, 'tf');
      return at ? { x: at.x, y: at.y + enemy.def.height * .8, z: at.z } : undefined;
    }, () => sim.world.get(ev.e, 'actor')?.dead === false);
  }
  handle(ev: SimEvent, sim?: Sim) {
    if (ev.t === 'bark') this.trigger(ev.trigger, ev.speaker ?? (ALIAS[ev.trigger] === 'boss_intro_masked_eight' ? this.hero : this.hero), ev.trigger.startsWith('round_') || ev.trigger.startsWith('boss_'));
    else if (ev.t === 'enemyDeath') this.trigger('kill');
    if (sim) this.handleEnemy(ev, sim);
  }
  update(dt: number, hpFrac: number) {
    for (const k in this.cd) this.cd[k] -= dt;
    const low = hpFrac > 0 && hpFrac < 0.3; if (low && !this.wasLow) this.trigger('low_health', this.hero, true); this.wasLow = low;
    if (this.current) {
      const b = this.current; b.t += dt;
      if (b.valid?.() === false || !b.voicePending && b.t >= b.dur || b.t > Math.max(45, voDuration(b.line.text) * 4)) {
        do { this.current = this.queue.shift() ?? null; } while (this.current?.valid?.() === false);
        if (this.current) this.start(this.current);
      }
    }
  }
}
