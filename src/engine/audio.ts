// Audio engine: loads assets/audio/audio-manifest.json (eventId → files, volume, pitchVariance, bus, spatial, loop)
// and plays eventIds through Web Audio buses. Any eventId without a playable file falls back to a procedural
// Web Audio synth, so the game is never silent (and works with no assets at all).
// License allowlist: only files whose license (and every layered credit) is in ALLOWED_LICENSES are played.
// Project rule (CEO ruling, Oct 4 2026): CC0, or CC BY 3.0 / 4.0 with attribution (CREDITS-AUDIO.md, in-game Credits, NOTICE). Anything else (NC, ND, SA, GPL, unknown) is skipped.

export const ALLOWED_LICENSES = new Set(['CC0-1.0', 'CC-BY-3.0', 'CC-BY-4.0', 'OWN']);
export type Bus = 'master' | 'music' | 'sfx' | 'ui' | 'vo' | 'ambience';
const DIALOGUE_MIX: Partial<Record<Bus, number>> = { music: 0.4, ambience: 0.5, sfx: 0.7 };
interface AFile { path: string; fallback?: string; license?: string; credits?: { license: string }[]; duration?: number; loudness?: { target: number; measured: number; gainDb: number } }
interface AEvent { bus?: Bus; files: AFile[]; volume?: number; pitchVariance?: number; loop?: boolean; spatial?: boolean; maxVoices?: number; cooldownMs?: number }
export interface AudioManifest { basePath?: string; buses?: Partial<Record<Bus, number>>; events: Record<string, AEvent> }

/** per-file loudness correction: some files landed short of their bus target after the build's gain (e.g. SMG −21.9 vs −16 LUFS).
 *  Correct the residual (target − (measured + gainDb)), clamped to [−6, +9] dB. */
export function loudnessCorrection(f: AFile): number {
  const l = f.loudness; if (!l) return 1; const resid = l.target - (l.measured + l.gainDb); const db = Math.max(-6, Math.min(9, resid)); return Math.pow(10, db / 20);
}
export function fileAllowed(f: AFile) { return ALLOWED_LICENSES.has(f.license ?? 'OWN') && (f.credits ?? []).every(c => ALLOWED_LICENSES.has(c.license)); }

export interface PlayOpts { x?: number; y?: number; z?: number; stereoPan?: number; volume?: number; rate?: number; delay?: number; scope?: object; /** player's own gunshot: skip spatialization, +4 dB low shelf at 90 Hz (§3) */ sweeten?: boolean }
interface LoopPlayback { src: Pick<AudioScheduledSourceNode, 'stop'>; gain: GainNode }
export const GLOBAL_SFX_VOICES = 48;
interface BallisticReport {
  bodyHz: number;
  bodyDb: number;
  crackHz: number;
  crackDb: number;
  crackSeconds: number;
  tailSeconds: number;
}
const BALLISTIC_REPORTS = new Map<string, BallisticReport>([
  ['gun.pistol.fire', { bodyHz: 220, bodyDb: 1.6, crackHz: 3250, crackDb: 3.4, crackSeconds: .034, tailSeconds: .095 }],
  ['gun.smg.fire', { bodyHz: 390, bodyDb: 1.3, crackHz: 1880, crackDb: 2.8, crackSeconds: .019, tailSeconds: .058 }],
  ['gun.rifle.fire', { bodyHz: 305, bodyDb: 2.8, crackHz: 2520, crackDb: 3.1, crackSeconds: .047, tailSeconds: .158 }],
  ['gun.shotgun.fire', { bodyHz: 128, bodyDb: 4.1, crackHz: 1090, crackDb: 2, crackSeconds: .057, tailSeconds: .216 }],
]);
const TALLY_TICK_PITCHES = new Map([
  ['ui.tally.tick.low', 293.66],
  ['ui.tally.tick.mid', 349.23],
  ['ui.tally.tick.high', 440],
]);

export class AudioEngine {
  ctx: AudioContext | null = null; private buses = new Map<Bus, GainNode>(); private comp: DynamicsCompressorNode | null = null;
  manifest: AudioManifest | null = null; private buffers = new Map<string, AudioBuffer>(); private lastFile = new Map<string, number>();
  private voices = new Map<string, { src: AudioScheduledSourceNode; t: number }[]>(); private lastPlay = new Map<string, number>();
  private loops = new Map<string, LoopPlayback>();
  private pendingLoops = new Map<string, object>();
  private scopedSounds = new Map<object, Set<AudioScheduledSourceNode>>();
  /** per-event volume overrides (multiplied on top of manifest volume), set by the game layer */
  volumeOverride: Record<string, number> = {};
  busGain: Record<Bus, number> = { master: 0.8, music: 0.55, sfx: 1, ui: 0.8, vo: 1, ambience: 0.7 };
  listener = { x: 0, y: 0, z: 0, fx: 0, fz: 1 };
  blocked: string[] = []; loaded = 0; failed = 0; private base = './audio/'; private ext: 'path' | 'fallback' = 'path';
  private noise: AudioBuffer | null = null;
  private pendingBuffers = new Map<string, Promise<void>>();
  private preloadQueue: Promise<void> = Promise.resolve();
  private preloadStage = 0;
  private effectsReady = false;
  private dialogueMix = new Map<Bus, GainNode>();
  private dialogueVoices = new Set<object>();
  private dialogueDucked = false;
  /** accessibility: no panning */
  mono = false; private sfxFilter: BiquadFilterNode | null = null; private allVoices: { src: AudioScheduledSourceNode; bus: Bus }[] = [];
  private attached = new Map<string, { src: AudioScheduledSourceNode; gain: GainNode; pan: PannerNode | null }>();
  /** must be called from a user gesture (autoplay policy) */
  unlock() {
    if (!this.ctx) {
      const AC = (window as any).AudioContext || (window as any).webkitAudioContext; if (!AC) return;
      this.ctx = new AC() as AudioContext; const c = this.ctx;
      this.comp = c.createDynamicsCompressor(); this.comp.threshold.value = -10; this.comp.ratio.value = 4; this.comp.connect(c.destination);
      const master = c.createGain(); master.connect(this.comp); this.buses.set('master', master);
      for (const b of ['music', 'sfx', 'ui', 'vo', 'ambience'] as const) {
        const gain = c.createGain(); this.buses.set(b, gain);
        let output = master;
        if (DIALOGUE_MIX[b] !== undefined) {
          const mix = c.createGain(); mix.connect(master); this.dialogueMix.set(b, mix); output = mix;
        }
        if (b === 'sfx') {
          const filter = c.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 20000; filter.Q.value = 0.5;
          gain.connect(filter); filter.connect(output); this.sfxFilter = filter;
        } else gain.connect(output);
      }
      this.applyBusGains();
      const n = c.createBuffer(1, c.sampleRate, c.sampleRate); const d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; this.noise = n;
      this.ext = new Audio().canPlayType('audio/ogg; codecs="vorbis"') ? 'path' : 'fallback';
      this.preload();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }
  applyBusGains() {
    for (const [bus, node] of this.buses) node.gain.value = this.busGain[bus] * (this.manifest?.buses?.[bus] ?? 1);
    this.applyDialogueMix();
  }
  /** Dialogue trim stages are independent of player volume and temporary
   * stinger/combat ducking on the normal buses. */
  focusDialogue(voice: object, playing: boolean) {
    if (playing) this.dialogueVoices.add(voice);
    else this.dialogueVoices.delete(voice);
    this.applyDialogueMix();
  }
  private applyDialogueMix() {
    const context = this.ctx;
    const active = this.dialogueVoices.size > 0 && this.busGain.vo > 0 && this.busGain.master > 0;
    if (!context || active === this.dialogueDucked) return;
    this.dialogueDucked = active;
    for (const [bus, node] of this.dialogueMix) {
      node.gain.cancelScheduledValues(context.currentTime);
      node.gain.setTargetAtTime(active ? DIALOGUE_MIX[bus]! : 1, context.currentTime, active ? 0.04 : 0.22);
    }
  }
  /** Recorded dialogue uses its own lazy cache/lifecycle, but shares the user's
   * VO/master volume. Never creates or resumes a context outside unlock(). */
  getVoiceOutput(): { context: AudioContext; output: AudioNode } | null {
    const output = this.buses.get('vo');
    return this.ctx && this.ctx.state !== 'closed' && output ? { context: this.ctx, output } : null;
  }
  async loadManifest(url = './audio/audio-manifest.json') {
    try {
      const r = await fetch(url); if (!r.ok) throw new Error(String(r.status)); this.manifest = await r.json() as AudioManifest;
      this.base = './' + (this.manifest.basePath ?? 'audio/');
      for (const [id, e] of Object.entries(this.manifest.events)) { const ok = e.files.filter(fileAllowed); if (ok.length < e.files.length) this.blocked.push(`${id} (${e.files.length - ok.length} file(s) with a license outside the allowlist skipped)`); e.files = ok; }
      this.preloadStage = 0;
      this.preload();
    } catch { this.manifest = null; /* procedural fallback for everything */ }
  }
  /** Start background effect loading once the first playable scene has its assets. */
  warmEffects() {
    this.effectsReady = true;
    this.preload();
  }
  private preload() {
    const manifest = this.manifest, context = this.ctx;
    const stage = this.effectsReady ? 2 : 1;
    if (!manifest || !context || stage <= this.preloadStage) return;
    const firstStage = this.preloadStage;
    this.preloadStage = stage;
    const files = new Map<string, AFile>();
    for (const [id, event] of Object.entries(manifest.events)) {
      if (id.startsWith('music.') || id.startsWith('amb.')) continue;
      const ui = event.bus === 'ui' || id.startsWith('ui.');
      if ((stage === 1 && !ui) || (firstStage === 1 && ui)) continue;
      for (const file of event.files) files.set(this.filePath(file), file);
    }
    this.preloadQueue = this.preloadQueue.then(async () => {
      const pending = files.values();
      const worker = async () => {
        for (const file of pending) {
          if (this.manifest !== manifest || this.ctx !== context || context.state === 'closed') return;
          await this.loadFile(file);
        }
      };
      await Promise.all([worker(), worker()]);
    });
  }
  private filePath(file: AFile) {
    return this.ext === 'fallback' && file.fallback ? file.fallback : file.path;
  }
  private async loadFile(file: AFile) {
    const path = this.filePath(file), context = this.ctx;
    if (this.buffers.has(path) || !context) return;
    const pending = this.pendingBuffers.get(path);
    if (pending) return pending;
    const task = this.fetchBuffer(path, context);
    this.pendingBuffers.set(path, task);
    try { await task; } finally { this.pendingBuffers.delete(path); }
  }
  private async fetchBuffer(path: string, context: AudioContext) {
    try {
      const response = await fetch(this.base + path);
      if (!response.ok) throw Error('Audio asset unavailable');
      this.buffers.set(path, await context.decodeAudioData(await response.arrayBuffer()));
      this.loaded++;
    } catch { this.failed++; }
  }
  has(id: string) { return !!this.manifest?.events[id]?.files.length; }
  /** Play one clip, with procedural fallback. Sustained events use loop() or attach(). */
  play(id: string, o: PlayOpts = {}): boolean {
    const c = this.ctx; if (!c || c.state !== 'running') return false;
    const e = this.manifest?.events[id]; const now = performance.now();
    if (e?.cooldownMs && now - (this.lastPlay.get(id) ?? -1e9) < e.cooldownMs) return false; this.lastPlay.set(id, now);
    if (e && e.files.length) {
      let i = Math.floor(Math.random() * e.files.length); if (e.files.length > 1 && i === this.lastFile.get(id)) i = (i + 1) % e.files.length; this.lastFile.set(id, i);
      const f = e.files[i]; const buf = this.buffers.get(this.filePath(f));
      if (!buf) { void this.loadFile(f).then(() => { /* next play will have it */ }); return this.synth(id, o); }
      const src = c.createBufferSource(); src.buffer = buf;
      src.playbackRate.value = (o.rate ?? 1) * (1 + (Math.random() * 2 - 1) * (e.pitchVariance ?? 0));
      const g = c.createGain(); g.gain.value = Math.min(2.5, (e.volume ?? 1) * (this.volumeOverride[id] ?? 1) * loudnessCorrection(f) * (o.volume ?? 1));
      let head: AudioNode = g; src.connect(g);
      const report = BALLISTIC_REPORTS.get(id);
      if (report) {
        const bands = [[report.bodyHz, report.bodyDb, .8], [report.crackHz, report.crackDb, 1.15]];
        for (const [frequency, gain, q] of bands) {
          const band = c.createBiquadFilter();
          band.type = 'peaking'; band.frequency.value = frequency; band.gain.value = gain; band.Q.value = q;
          head.connect(band); head = band;
        }
      }
      if (o.sweeten) { const ls = c.createBiquadFilter(); ls.type = 'lowshelf'; ls.frequency.value = 90; ls.gain.value = 4; head.connect(ls); head = ls; }
      const bus = e.bus ?? 'sfx'; this.route(head, bus, o.stereoPan !== undefined || e.spatial && !o.sweeten && o.x !== undefined ? o : null);
      src.start(c.currentTime + (o.delay ?? 0)); this.track(id, src, e.maxVoices ?? 8); this.capVoices(src, bus);
      this.trackScope(o.scope, src);
      return true;
    }
    return this.synth(id, o);
  }
  private trackScope(scope: object | undefined, source: AudioScheduledSourceNode) {
    if (!scope) return;
    const sounds = this.scopedSounds.get(scope) ?? new Set<AudioScheduledSourceNode>();
    this.scopedSounds.set(scope, sounds);
    sounds.add(source);
    source.addEventListener('ended', () => {
      sounds.delete(source);
      if (!sounds.size && this.scopedSounds.get(scope) === sounds) this.scopedSounds.delete(scope);
    }, { once: true });
  }
  stopSounds(scope: object) {
    const sounds = this.scopedSounds.get(scope);
    if (!sounds) return;
    this.scopedSounds.delete(scope);
    for (const source of sounds) this.stopSource(source);
  }
  private stopSource(source: LoopPlayback['src'], when?: number) {
    try { source.stop(when); } catch { /* the audio context or source has already ended */ }
  }
  private retireLoop(loop: LoopPlayback, now: number, fade: number) {
    if (fade > 0) {
      loop.gain.gain.cancelScheduledValues(now);
      loop.gain.gain.setTargetAtTime(0, now, fade / 3);
    }
    this.stopSource(loop.src, now + Math.max(0, fade));
  }
  /** Start or clear a named loop, superseding pending decodes for that slot. */
  async loop(slot: string, id: string | null, fade = 1.5) {
    this.pendingLoops.delete(slot);
    const c = this.ctx;
    if (!c || c.state === 'closed') return;
    const old = this.loops.get(slot);
    if (old) {
      this.loops.delete(slot);
      this.retireLoop(old, c.currentTime, fade);
    }
    if (!id) return;
    const event = this.manifest?.events[id];
    if (!event?.files.length) { if (slot === 'music') this.droneLoop(slot, id); return; }
    const file = event.files[Math.floor(Math.random() * event.files.length)];
    const request = {};
    this.pendingLoops.set(slot, request);
    await this.loadFile(file);
    if (this.pendingLoops.get(slot) !== request) return;
    this.pendingLoops.delete(slot);
    if ((c as BaseAudioContext).state === 'closed') return;
    const buffer = this.buffers.get(this.filePath(file));
    if (!buffer) return;
    const src = c.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const gain = c.createGain();
    const target = (event.volume ?? 1) * (this.volumeOverride[id] ?? 1) * loudnessCorrection(file);
    gain.gain.value = fade > 0 ? 0 : target;
    if (fade > 0) gain.gain.setTargetAtTime(target, c.currentTime, fade / 3);
    src.connect(gain); this.route(gain, event.bus ?? 'music', null); src.start();
    this.loops.set(slot, { src, gain });
  }
  private droneLoop(slot: string, id: string) { // procedural music fallback: low choir-ish drone
    const c = this.ctx!; const g = c.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(0.08, c.currentTime, 0.6);
    const base = id.includes('combat') || id.includes('boss') ? 55 : 73.4; const osc: OscillatorNode[] = [];
    for (const m of [1, 1.5, 2, 3]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = base * m; o.detune.value = (Math.random() - 0.5) * 12; const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 600; o.connect(lp); lp.connect(g); o.start(); osc.push(o); }
    this.route(g, 'music', null);
    this.loops.set(slot, { src: { stop: when => osc.forEach(source => this.stopSource(source, when)) }, gain: g });
  }
  private route(node: AudioNode, bus: Bus, pos: PlayOpts | null) {
    const c = this.ctx!; const out = this.buses.get(bus) ?? this.buses.get('sfx')!;
    if (pos?.stereoPan !== undefined && !this.mono && typeof c.createStereoPanner === 'function') {
      const pan = c.createStereoPanner(); pan.pan.value = pos.stereoPan; node.connect(pan); pan.connect(out);
    } else if (pos && pos.x !== undefined && !this.mono) {
      const p = c.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 2; p.maxDistance = 40; p.rolloffFactor = 1.2;
      p.positionX.value = pos.x; p.positionY.value = pos.y ?? 1; p.positionZ.value = pos.z ?? 0; node.connect(p); p.connect(out);
    } else node.connect(out);
  }
  private track(id: string, src: AudioScheduledSourceNode, max: number) {
    const v = this.voices.get(id) ?? []; v.push({ src, t: performance.now() }); while (v.length > max) { const o = v.shift()!; try { o.src.stop(); } catch { /* */ } }
    this.voices.set(id, v); src.onended = () => { const a = this.voices.get(id); if (a) { const i = a.findIndex(x => x.src === src); if (i >= 0) a.splice(i, 1); } };
  }
  /** global SFX voice cap (§2.6): steal the oldest sfx voice */
  private capVoices(src: AudioScheduledSourceNode, bus: Bus) {
    if (bus !== 'sfx') return; this.allVoices.push({ src, bus }); const prev = src.onended;
    src.onended = ev => { const i = this.allVoices.findIndex(v => v.src === src); if (i >= 0) this.allVoices.splice(i, 1); if (prev) (prev as (e: Event) => void).call(src, ev); };
    while (this.allVoices.length > GLOBAL_SFX_VOICES) { const o = this.allVoices.shift()!; try { o.src.stop(); } catch { /* */ } }
  }
  /** low-pass the sfx bus (~2.5 kHz while the low-health heartbeat plays, §2.8) */
  sfxLowpass(on: boolean) { const c = this.ctx, f = this.sfxFilter; if (!c || !f) return; f.frequency.setTargetAtTime(on ? 2500 : 20000, c.currentTime, on ? 0.05 : 0.3); }
  /** attach a looping spatial source under a key (magic travel loops, Font idle, lamp hum); call again to move it */
  attach(key: string, id: string, x: number, y: number, z: number, vol = 1) {
    const c = this.ctx; if (!c || c.state !== 'running') return; const a = this.attached.get(key);
    if (a) { if (a.pan) { a.pan.positionX.value = x; a.pan.positionY.value = y; a.pan.positionZ.value = z; } return; }
    const e = this.manifest?.events[id]; if (!e || !e.files.length) return; const f = e.files[Math.floor(Math.random() * e.files.length)];
    const buf = this.buffers.get(this.filePath(f)); if (!buf) { void this.loadFile(f); return; }
    const src = c.createBufferSource(); src.buffer = buf; src.loop = true; const g = c.createGain(); g.gain.value = 0; g.gain.setTargetAtTime((e.volume ?? 1) * vol * loudnessCorrection(f), c.currentTime, 0.05);
    src.connect(g); let pan: PannerNode | null = null; const out = this.buses.get(e.bus ?? 'sfx')!;
    if (!this.mono) { pan = c.createPanner(); pan.panningModel = 'HRTF'; pan.distanceModel = 'inverse'; pan.refDistance = 2; pan.maxDistance = 40; pan.rolloffFactor = 1.2; pan.positionX.value = x; pan.positionY.value = y; pan.positionZ.value = z; g.connect(pan); pan.connect(out); } else g.connect(out);
    src.start(); this.attached.set(key, { src, gain: g, pan });
  }
  detach(key: string, fade = 0.08) {
    const c = this.ctx, playback = this.attached.get(key);
    if (!c || !playback) return;
    this.attached.delete(key);
    this.retireLoop(playback, c.currentTime, fade);
  }
  attachedKeys() { return [...this.attached.keys()]; }
  /** duck a bus by dB for a duration (stingers, low health) */
  duck(bus: Bus, db: number, dur: number) {
    const c = this.ctx; const g = this.buses.get(bus); if (!c || !g) return; const base = this.busGain[bus] * (this.manifest?.buses?.[bus] ?? 1);
    g.gain.cancelScheduledValues(c.currentTime); g.gain.setTargetAtTime(base * Math.pow(10, -db / 20), c.currentTime, 0.08); g.gain.setTargetAtTime(base, c.currentTime + dur, 0.4);
  }
  updateListener(x: number, y: number, z: number, fx: number, fz: number) {
    this.listener = { x, y, z, fx, fz };
    const c = this.ctx; if (!c) return; const L = c.listener;
    if (L.positionX) { L.positionX.value = x; L.positionY.value = y; L.positionZ.value = z; L.forwardX.value = fx; L.forwardY.value = 0; L.forwardZ.value = fz; L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0; }
  }
  // ------------------------------------------------------------------ procedural fallback synth
  private env(g: GainNode, t: number, a: number, peak: number, d: number) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  private tone(freq: number, dur: number, type: OscillatorType, vol: number, o: PlayOpts, bus: Bus, slideTo?: number) {
    const c = this.ctx!; const t = c.currentTime + (o.delay ?? 0); const osc = c.createOscillator(); osc.type = type; osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur); const g = c.createGain(); this.env(g, t, 0.005, vol * (o.volume ?? 1), dur); osc.connect(g); this.route(g, bus, o); osc.start(t); osc.stop(t + dur + 0.05); this.trackScope(o.scope, osc);
  }
  private noiseBurst(dur: number, freq: number, q: number, vol: number, o: PlayOpts, bus: Bus, type: BiquadFilterType = 'bandpass', sweepTo?: number) {
    const c = this.ctx!; const t = c.currentTime + (o.delay ?? 0); const s = c.createBufferSource(); s.buffer = this.noise; s.loop = dur > 1; s.playbackRate.value = 0.7 + Math.random() * 0.6;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur); f.Q.value = q;
    const g = c.createGain(); this.env(g, t, 0.004, vol * (o.volume ?? 1), dur); s.connect(f); f.connect(g); this.route(g, bus, o); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05); this.trackScope(o.scope, s);
  }
  synth(id: string, o: PlayOpts): boolean {
    if (!this.ctx || !this.noise) return false; const [cat] = id.split('.');
    const tallyPitch = TALLY_TICK_PITCHES.get(id);
    const report = BALLISTIC_REPORTS.get(id);
    if (report) {
      const volume = Math.min(1.5, (o.volume ?? 1) * (this.volumeOverride[id] ?? 1));
      if (volume <= 0) return true;
      const cue = { ...o, volume };
      const { bodyHz, crackHz, crackSeconds, tailSeconds } = report;
      // A fast crack, short textured decay, and lower body track each recording family.
      this.noiseBurst(crackSeconds, crackHz, .78, .58, cue, 'sfx', 'bandpass', crackHz * .55);
      this.noiseBurst(tailSeconds, bodyHz * 4, .62, .28, cue, 'sfx', 'lowpass', bodyHz);
      this.tone(bodyHz / 2, tailSeconds * .7, 'sine', .28, cue, 'sfx', bodyHz * .27);
    }
    else if (id === 'vision.thunder') { this.noiseBurst(3.5, 450, 0.6, 0.6, o, 'ambience', 'lowpass', 45); this.tone(44, 2.8, 'sine', 0.18, o, 'ambience', 24); }
    else if (id === 'vision.water' || id === 'amb.wind') this.noiseBurst(3.8, 1100, 0.5, 0.28, o, 'ambience', 'lowpass', 300);
    else if (id === 'vision.leviathan') { this.tone(56, 3.8, 'sawtooth', 0.14, o, 'ambience', 22); this.tone(83, 3.4, 'triangle', 0.16, o, 'ambience', 31); this.noiseBurst(3.5, 190, 1, 0.45, o, 'ambience', 'lowpass', 60); }
    else if (id.startsWith('melee.swing')) this.noiseBurst(id.includes('heavy') ? 0.28 : 0.16, 900, 1.2, 0.35, o, 'sfx', 'bandpass', 3200);
    else if (id.startsWith('melee.hit')) { this.noiseBurst(0.09, id.includes('armor') ? 2400 : 500, 1, 0.6, o, 'sfx', 'lowpass'); this.tone(id.includes('armor') ? 900 : 120, 0.12, id.includes('armor') ? 'square' : 'sine', 0.5, o, 'sfx', 50); }
    else if (id.startsWith('melee.parry')) { this.tone(id.includes('perfect') ? 1800 : 1200, 0.35, 'triangle', 0.4, o, 'sfx'); this.tone(2700, 0.25, 'sine', 0.2, o, 'sfx'); }
    else if (id.startsWith('melee.block')) this.tone(500, 0.15, 'square', 0.25, o, 'sfx', 300);
    else if (id === 'melee.finisher') { this.tone(80, 0.4, 'sine', 0.8, o, 'sfx', 30); this.noiseBurst(0.3, 400, 0.7, 0.6, o, 'sfx', 'lowpass'); }
    else if (cat === 'gun' && id.endsWith('.fire')) { const big = id.includes('shotgun') || id.includes('rifle'); this.noiseBurst(big ? 0.35 : 0.18, big ? 1200 : 2200, 0.5, 0.9, o, 'sfx', 'lowpass', 300); this.tone(big ? 60 : 90, 0.18, 'sine', 0.8, o, 'sfx', 35); if (id.includes('energy')) this.tone(1400, 0.15, 'sawtooth', 0.2, o, 'sfx', 400); }
    else if (id.startsWith('gun.hitmarker')) this.tone(id.includes('kill') ? 1500 : id.includes('weak') ? 2200 : 3000, id.includes('kill') ? 0.12 : 0.04, 'square', 0.12, o, 'ui');
    else if (id.startsWith('gun.reload') || id === 'gun.draw' || id.startsWith('gun.casing')) this.noiseBurst(0.05, id.includes('casing') ? 5000 : 2500, 4, 0.3, o, 'sfx');
    else if (id === 'gun.dryfire') this.tone(2500, 0.03, 'square', 0.2, o, 'sfx');
    else if (id === 'gun.lowammo') this.tone(2600, 0.06, 'sine', 0.15, o, 'ui');
    else if (id === 'magic.cast.healing') {
      // A soft breath under a rising bell phrase. The tail ends before the next cast can resolve.
      this.noiseBurst(.17, 1850, 1.25, .045, o, 'sfx', 'bandpass', 720);
      this.tone(293.66, .36, 'triangle', .18, o, 'sfx');
      const lift = { ...o, delay: (o.delay ?? 0) + .09 };
      this.tone(440, .39, 'sine', .19, lift, 'sfx');
      this.tone(880, .21, 'sine', .055, lift, 'sfx');
      this.tone(587.33, .32, 'sine', .105, { ...o, delay: (o.delay ?? 0) + .17 }, 'sfx');
    }
    else if (cat === 'magic') { const b = id.includes('christian') || id.includes('ember') ? 300 : id.includes('wayward') || id.includes('crescent') ? 600 : 900; this.tone(b, 0.3, 'sine', 0.3, o, 'sfx', b * (id.includes('impact') ? 0.4 : 2)); this.noiseBurst(0.2, b * 3, 2, 0.15, o, 'sfx'); }
    else if (id === 'round.start' || id === 'round.special') { this.tone(110, 1.6, 'sawtooth', 0.25, o, 'ui', 98); this.tone(165, 1.6, 'sawtooth', 0.15, o, 'ui', 147); }
    else if (id === 'round.end') { this.tone(523, 2.0, 'sine', 0.25, o, 'ui'); this.tone(784, 2.0, 'sine', 0.12, o, 'ui'); }
    else if (id === 'ui.levelUp' || id === 'ui.profileLevelUp') {
      // Distinct, authored rising triads; no downloaded asset or new license.
      const base = id === 'ui.levelUp' ? 523.25 : 349.23;
      [1, 1.25, 1.5].forEach((ratio, i) => this.tone(base * ratio, .22, 'sine', .2,
        { ...o, delay: (o.delay ?? 0) + i * .09 }, 'ui'));
    }
    else if (tallyPitch !== undefined || id === 'ui.tally.complete') {
      const cue = { volume: o.volume, delay: o.delay, scope: o.scope };
      if ((cue.volume ?? 1) <= 0) return true;
      if (tallyPitch !== undefined) {
        // A soft mallet attack, damped wooden body, and short brass resonance.
        this.noiseBurst(.026, 710 + tallyPitch * .7, 1.35, .06, cue, 'ui');
        this.tone(tallyPitch, .105, 'triangle', .14, cue, 'ui');
        this.tone(tallyPitch * 2.37, .061, 'sine', .043, cue, 'ui');
      } else {
        // A single struck bell with a low hum and faster-decaying upper modes.
        const strike = 587.33;
        this.tone(strike / 2, .37, 'sine', .085, cue, 'ui');
        this.tone(strike, .43, 'sine', .16, cue, 'ui');
        this.tone(strike * 2.42, .19, 'sine', .045, cue, 'ui');
        this.tone(strike * 3.11, .09, 'sine', .025, cue, 'ui');
      }
    }
    else if (id.startsWith('ui.') || id === 'valor.gain' || id.startsWith('buy')) this.tone(id.includes('error') || id.includes('denied') ? 200 : id === 'valor.gain' ? 1320 : 880, 0.06, 'triangle', 0.15, o, 'ui');
    else if (id.startsWith('player.hurt')) this.noiseBurst(0.18, 300, 0.8, 0.5, o, 'sfx', 'lowpass');
    else if (id.startsWith('player.dodge')) this.noiseBurst(0.22, 600, 0.8, 0.25, o, 'sfx', 'bandpass', 200);
    else if (id === 'combat.explosion') { this.noiseBurst(0.6, 800, 0.5, 0.9, o, 'sfx', 'lowpass', 80); this.tone(50, 0.5, 'sine', 0.9, o, 'sfx', 25); }
    else if (cat === 'orc' || cat === 'hound' || cat === 'servant' || cat === 'cultist' || cat === 'boss') this.tone(cat === 'servant' ? 140 : 90, 0.25, 'sawtooth', 0.12, o, 'sfx', 60);
    else if (cat === 'door' || cat === 'barricade') this.noiseBurst(0.5, 200, 0.6, 0.5, o, 'sfx', 'lowpass');
    else this.tone(660, 0.05, 'sine', 0.08, o, 'ui');
    return true;
  }
}
