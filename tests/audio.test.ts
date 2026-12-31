import { describe, it, expect, vi } from 'vitest';
import manifestJson from '../assets/audio/audio-manifest.json';
import { AudioDirector, VOLUME_OVERRIDES } from '../src/game/audio-director';
import { AudioEngine, loudnessCorrection, fileAllowed, type AudioManifest } from '../src/engine/audio';
import { Sim } from '../src/game/sim';
import { makeDoors } from '../src/game/map';
import { giveWeapon } from '../src/game/player';
import { stepRanged } from '../src/game/guns';
import { emptyCommand } from '../src/game/types';

const manifest = manifestJson as any;
function fakeEngine() { const played: string[] = []; return { played, volumeOverride: {}, play: (id: string) => { played.push(id); return true; }, loop: async () => {}, duck: () => {}, attach: (_k: string, id: string) => { played.push(id); }, detach: () => {}, sfxLowpass: () => {}, stopSounds: () => {} } as any; }

const ballisticEvents = ['gun.pistol.fire', 'gun.smg.fire', 'gun.rifle.fire', 'gun.shotgun.fire'];
const otherRangedEvents = ['gun.energy.fire', 'gun.bow.fire'];

describe('audio director (docs/audio-integration.md §5)', () => {
  it.each([
    ['flesh',false,false,'melee','melee.hit.flesh'],['flesh',true,false,'melee','melee.hit.flesh.heavy'],
    ['metal',false,false,'melee','melee.hit.armor'],['smoke',false,false,'melee','melee.hit.smoke'],
    ['flesh',false,true,'melee','melee.hit.blocked'],['flesh',false,false,'magic','gun.hitmarker'],
  ])('existing %s / heavy %s / blocked %s / %s hits request playable impact audio', (mat,heavy,blocked,source,id) => {
    const eng=fakeEngine(),director=new AudioDirector(eng),sim=new Sim({hero:'christian'});
    director.handle({t:'hit',x:0,y:1,z:0,dmg:10,crit:false,weak:false,killed:false,mat,heavy,blocked,source,feedback:{ actor:sim.player.e, seat:'primary' }} as any,sim);
    expect(eng.played).toContain(id);
    expect(manifest.events[id].files.length).toBeGreaterThan(0);
  });
  it('every eventId the director can emit exists in the manifest', () => {
    const eng = fakeEngine(); const d = new AudioDirector(eng); const sim = new Sim({ hero: 'wayward', seed: 2, godMode: true, startRound: 9 });
    const cmd = emptyCommand(); cmd.firePress = true; cmd.light = true;
    for (let i = 0; i < 60 * 90 && sim.phase !== 'over'; i++) { cmd.light = i % 20 === 0; cmd.heavyPress = i % 97 === 0; cmd.blockPress = i % 53 === 0; cmd.dodge = i % 71 === 0; sim.step(1 / 60, cmd); for (const e of sim.drain()) d.handle(e, sim); d.update(1 / 60, sim); }
    const synthetic: any[] = [
      { t: 'shot', gun: 'ration_smg', mag: 2, magMax: 30 }, { t: 'shot', gun: 'checkpoint_shotgun', mag: 5, magMax: 6 }, { t: 'shot', gun: 'arc_repeater', mag: 5, magMax: 6 }, { t: 'shot', gun: 'great_bow', mag: 1, magMax: 1 },
      ...['start', 'magout', 'magin', 'chamber', 'active', 'activeFail', 'shell', 'vent', 'overheat'].map(stage => ({ t: 'reload', stage, gun: 'x' })),
      ...['roll', 'reveal', 'wrong', 'taken'].map(stage => ({ t: 'catalogue', stage, x: 0, z: 0 })), { t: 'dryfire' }, { t: 'draw', weapon: 'service_pistol', gun: true, first: true },
      ...makeDoors().map(dd => ({ t: 'door', id: dd.id, name: dd.name, material: dd.material, open: true })), { t: 'lamp', id: 'ward' }, { t: 'playerDown' }, { t: 'playerRevive' }, { t: 'runOver', reason: 'dead' }, { t: 'runOver', reason: 'extracted' },
      { t: 'hit', x: 0, y: 1, z: 0, dmg: 5, crit: true, weak: true, mat: 'metal', killed: true, source: 'gun', heavy: false }, { t: 'tier', tier: 0 }, { t: 'tier', tier: 2 },
    ];
    for (const e of synthetic) d.handle(e, sim);
    const missing = [...new Set(eng.played as string[])].filter(id => !manifest.events[id]);
    expect(missing).toEqual([]);
    expect(eng.played.length).toBeGreaterThan(50);
  });
  it.each([
    ['service_pistol', 'gun.pistol.fire'], ['ration_smg', 'gun.smg.fire'],
    ['magisterium_carbine', 'gun.rifle.fire'], ['checkpoint_shotgun', 'gun.shotgun.fire'],
    ['arc_repeater', 'gun.energy.fire'], ['great_bow', 'gun.bow.fire'],
    ['throwing_knives', 'gun.throw'], ['word_of_heat', 'gun.zap'],
  ])('routes an actual %s shot to its %s cue', (weapon, cue) => {
    const engine = fakeEngine(), director = new AudioDirector(engine);
    const sim = new Sim({ hero: 'christian', seed: 73 });
    expect(giveWeapon(sim, sim.player, weapon)).toBe(true);
    sim.player.swapT = 0;
    stepRanged(sim, sim.player, 0, { ...emptyCommand(), firePress: true });
    const shot = sim.drain().find(event => event.t === 'shot');
    expect(shot).toBeDefined();
    director.handle(shot!, sim);
    expect(engine.played[0]).toBe(cue);
  });
  it('doors carry a material and every door.open.<material> exists', () => {
    for (const d of makeDoors()) { expect(['wood', 'stone', 'gate']).toContain(d.material); expect(manifest.events['door.open.' + d.material]).toBeTruthy(); }
  });
  it('volume overrides target real events; loudness correction lifts quiet files', () => {
    for (const id of Object.keys(VOLUME_OVERRIDES)) expect(manifest.events[id], id).toBeTruthy();
    const smg = manifest.events['gun.smg.fire'].files[0]; expect(loudnessCorrection(smg)).toBeGreaterThan(1);
  });
  it('license allowlist: CC0, CC-BY-3.0, CC-BY-4.0; every shipped file passes', () => {
    expect(fileAllowed({ path: 'a', license: 'CC0-1.0', credits: [{ license: 'CC0-1.0' }] })).toBe(true);
    expect(fileAllowed({ path: 'a', license: 'CC-BY-4.0' })).toBe(true); expect(fileAllowed({ path: 'a', license: 'CC-BY-3.0', credits: [{ license: 'CC-BY-3.0' }] })).toBe(true);
    expect(fileAllowed({ path: 'a', license: 'CC-BY-NC-4.0' })).toBe(false); expect(fileAllowed({ path: 'a', license: 'CC-BY-SA-4.0' })).toBe(false); expect(fileAllowed({ path: 'a', license: 'GPL-3.0' })).toBe(false);
    for (const e of Object.values(manifest.events) as any[]) for (const f of e.files) expect(fileAllowed(f), f.path).toBe(true);
    expect(manifest.events['orc.death'].files.some((f: any) => f.license === 'CC-BY-3.0')).toBe(true);
  });
});

class TestSource extends EventTarget {
  buffer: AudioBuffer | null = null;
  loop = false;
  onended: (() => void) | null = null;
  playbackRate = { value: 1 };
  connect = vi.fn();
  start = vi.fn();
  stop = vi.fn();
}

function testContext() {
  const engine = new AudioEngine();
  const sources: TestSource[] = [];
  const gain = () => ({ gain: { value: 1, cancelScheduledValues: vi.fn(), setTargetAtTime: vi.fn() }, connect: vi.fn() });
  engine.ctx = {
    state: 'running', currentTime: 12, createGain: gain, createBufferSource() {
      const source = new TestSource(); sources.push(source); return source;
    },
  } as unknown as AudioContext;
  const data = engine as unknown as { buffers: Map<string, AudioBuffer>; buses: Map<string, GainNode>; loadFile(file: { path: string }): Promise<void> };
  const sound = {} as AudioBuffer;
  for (const bus of ['sfx', 'music', 'ambience', 'ui']) data.buses.set(bus, gain() as unknown as GainNode);
  return { engine, data, sources, sound };
}

describe('startup effect preloads', () => {
  it('loads UI first, then warms each effect once with bounded concurrency after scene readiness', async () => {
    const { engine, data, sound } = testContext();
    Object.assign(engine.ctx!, { decodeAudioData: vi.fn(async () => sound) });
    const pending = new Map<string, () => void>();
    const requested: string[] = [];
    let peak = 0;
    const manifest: AudioManifest = { events: {
      'melee.hit': { files: [{ path: 'hit-a' }, { path: 'hit-b' }, { path: 'hit-c' }] },
      'melee.heavy': { files: [{ path: 'hit-a' }] },
      'ui.hover': { files: [{ path: 'hover' }] },
      'ui.confirm': { files: [{ path: 'confirm' }] },
      'music.title': { files: [{ path: 'music' }] },
    } };
    vi.stubGlobal('fetch', vi.fn((url: string) => {
      if (url.endsWith('audio-manifest.json')) return Promise.resolve(Response.json(manifest));
      const file = url.split('/').at(-1)!;
      requested.push(file);
      return new Promise<Response>(resolve => {
        pending.set(file, () => { pending.delete(file); resolve(new Response('data')); });
        peak = Math.max(peak, pending.size);
      });
    }));
    try {
      await engine.loadManifest();
      await vi.waitFor(() => expect(requested).toEqual(['hover', 'confirm']));
      engine.warmEffects();
      engine.warmEffects();
      expect(requested).toEqual(['hover', 'confirm']);
      pending.get('hover')!();
      pending.get('confirm')!();
      await vi.waitFor(() => expect(requested).toEqual(['hover', 'confirm', 'hit-a', 'hit-b']));
      const duplicate = data.loadFile({ path: 'hit-a' });
      pending.get('hit-a')!();
      await duplicate;
      await vi.waitFor(() => expect(requested).toEqual(['hover', 'confirm', 'hit-a', 'hit-b', 'hit-c']));
      pending.get('hit-b')!();
      pending.get('hit-c')!();
      await vi.waitFor(() => expect(engine.loaded).toBe(5));
      expect(peak).toBe(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('required dialogue mix', () => {
  it('applies a separate trim across overlapping speech and respects live Voice mute', () => {
    const { engine, data } = testContext();
    const mix = (engine as unknown as { dialogueMix: Map<string, GainNode> }).dialogueMix;
    const music = engine.ctx!.createGain(), ambience = engine.ctx!.createGain(), sfx = engine.ctx!.createGain();
    mix.set('music', music); mix.set('ambience', ambience); mix.set('sfx', sfx);
    const first = {}, second = {};
    engine.focusDialogue(first, true);
    expect(music.gain.setTargetAtTime).toHaveBeenLastCalledWith(0.4, 12, 0.04);
    expect(ambience.gain.setTargetAtTime).toHaveBeenLastCalledWith(0.5, 12, 0.04);
    expect(sfx.gain.setTargetAtTime).toHaveBeenLastCalledWith(0.7, 12, 0.04);
    expect(data.buses.get('music')?.gain.setTargetAtTime).not.toHaveBeenCalled();
    engine.focusDialogue(second, true);
    engine.focusDialogue(first, false);
    expect(music.gain.setTargetAtTime).toHaveBeenCalledTimes(1);
    engine.busGain.vo = 0; engine.applyBusGains();
    expect(music.gain.setTargetAtTime).toHaveBeenLastCalledWith(1, 12, 0.22);
    engine.busGain.vo = 0.6; engine.applyBusGains();
    expect(music.gain.setTargetAtTime).toHaveBeenLastCalledWith(0.4, 12, 0.04);
    engine.focusDialogue(second, false);
    expect(music.gain.setTargetAtTime).toHaveBeenLastCalledWith(1, 12, 0.22);
    expect(engine.busGain.vo).toBe(0.6);
  });
});

describe('ballistic reports', () => {
  it('plays each recorded family through its own body and crack filters', () => {
    const signatures = new Set<string>();
    for (const id of [...ballisticEvents, ...otherRangedEvents]) {
      const { engine, data, sources, sound } = testContext();
      const filters: { type: string; frequency: { value: number }; gain: { value: number } }[] = [];
      Object.assign(engine.ctx!, { createBiquadFilter: () => {
        const filter = { type: '', frequency: { value: 0 }, gain: { value: 0 }, Q: { value: 0 }, connect: vi.fn() };
        filters.push(filter);
        return filter;
      } });
      engine.manifest = { events: { [id]: { files: [{ path: id }] } } };
      data.buffers.set(id, sound);
      expect(engine.play(id, { sweeten: true })).toBe(true);
      expect(sources[0].start).toHaveBeenCalledOnce();
      expect(filters.at(-1)?.type).toBe('lowshelf');
      const shaped = filters.slice(0, -1);
      if (ballisticEvents.includes(id)) {
        expect(shaped.map(filter => filter.type)).toEqual(['peaking', 'peaking']);
        signatures.add(JSON.stringify(shaped.map(filter => [filter.frequency.value, filter.gain.value])));
      } else expect(shaped).toHaveLength(0);
    }
    expect(signatures.size).toBe(ballisticEvents.length);
  });

  it('keeps distinct cracks and tails in the synthesized fallback', () => {
    const { engine, sound } = testContext();
    const internals = engine as unknown as { noise: AudioBuffer; noiseBurst(...args: unknown[]): void; tone(...args: unknown[]): void };
    internals.noise = sound;
    const noise = vi.spyOn(internals, 'noiseBurst').mockImplementation(() => {});
    const tone = vi.spyOn(internals, 'tone').mockImplementation(() => {});
    const signatures = new Set<string>();
    for (const id of ballisticEvents) {
      expect(engine.play(id)).toBe(true);
      expect(noise.mock.calls).toHaveLength(2);
      expect(tone.mock.calls).toHaveLength(1);
      signatures.add(JSON.stringify([noise.mock.calls.map(call => call.slice(0, 2)), tone.mock.calls[0].slice(0, 2)]));
      noise.mockClear(); tone.mockClear();
    }
    expect(signatures.size).toBe(ballisticEvents.length);
  });
});

describe('audio source lifecycle', () => {
  it('plays a loopable recording once and stops only the sounds owned by the departing scene', () => {
    const { engine, data, sources, sound } = testContext();
    engine.manifest = manifestJson as AudioManifest;
    const deep = engine.manifest.events['amb.library.deep'].files[0].path;
    data.buffers.set(deep, sound);
    for (const menu of engine.manifest.events['ui.hover'].files) data.buffers.set(menu.path, sound);
    const scope = {};
    expect(engine.play('amb.library.deep', { scope })).toBe(true);
    expect(sources[0].loop).toBe(false);
    expect(engine.play('ui.hover')).toBe(true);
    engine.stopSounds(scope);
    expect(sources[0].stop).toHaveBeenCalledOnce();
    expect(sources[1].stop).not.toHaveBeenCalled();
  });

  it('ignores superseded decodes and cancels an in-flight loop on leaving the scene', async () => {
    const { engine, data, sources, sound } = testContext();
    engine.manifest = { events: { old: { files: [{ path: 'old' }] }, next: { files: [{ path: 'next' }] }, left: { files: [{ path: 'left' }] } } };
    const resolves = new Map<string, () => void>();
    vi.spyOn(data, 'loadFile').mockImplementation(file => new Promise<void>(resolve => {
      resolves.set(file.path, () => { data.buffers.set(file.path, sound); resolve(); });
    }));
    const old = engine.loop('music', 'old');
    const next = engine.loop('music', 'next');
    resolves.get('next')!(); await next;
    resolves.get('old')!(); await old;
    expect(sources).toHaveLength(1);
    expect(sources[0].loop).toBe(true);
    const left = engine.loop('music', 'left', .5);
    expect(sources[0].stop).toHaveBeenCalledWith(12.5);
    await engine.loop('music', null, 0);
    resolves.get('left')!(); await left;
    expect(sources).toHaveLength(1);
  });

  it('uses one heartbeat slot across health changes and clears gameplay audio at results', () => {
    const engine = fakeEngine();
    const loop = vi.spyOn(engine, 'loop');
    const filter = vi.spyOn(engine, 'sfxLowpass');
    const detach = vi.spyOn(engine, 'detach');
    const stop = vi.spyOn(engine, 'stopSounds');
    const director = new AudioDirector(engine);
    const sim = new Sim({ hero: 'christian' });
    sim.interactables.push({ kind: 'font', x: 2, z: 2 } as Sim['interactables'][number]);
    sim.playerActor.hp = sim.playerActor.maxHp * .25;
    director.startRun(); director.update(1, sim); director.update(1, sim);
    expect(loop.mock.calls.filter(([slot]) => slot === 'heartbeat')).toEqual([['heartbeat', 'player.lowhealth.heartbeat', .08]]);
    expect(engine.played.filter((id: string) => id.includes('heartbeat'))).toEqual([]);
    sim.playerActor.hp = sim.playerActor.maxHp * .1;
    director.update(1, sim);
    expect(loop).toHaveBeenCalledWith('heartbeat', 'player.lowhealth.heartbeatFast', .08);
    sim.playerActor.hp = sim.playerActor.maxHp;
    director.update(1, sim);
    expect(loop).toHaveBeenCalledWith('heartbeat', null, .08);
    expect(filter.mock.calls).toEqual([[true], [false]]);
    sim.finish('abandoned');
    director.update(1, sim);
    expect(stop).toHaveBeenCalledWith(director);
    expect(detach).toHaveBeenCalledWith('font', 0);
    expect(loop).toHaveBeenCalledWith('amb', null, 0);
    const last = engine.played.length;
    director.update(60, sim);
    director.handle({ t: 'runOver', reason: 'abandoned' }, sim);
    expect(engine.played).toHaveLength(last);
    director.stop(); director.stop();
    expect(stop).toHaveBeenCalledTimes(2);
    expect(loop).toHaveBeenCalledWith('music', null, 0);
  });
});

it('has paired reward, gear, combat and tally effects with limits on rapid repeats', () => {
  for (const name of ['silver', 'gold', 'loot', 'form', 'page', 'purchase', 'tally.tick.low', 'tally.tick.mid', 'tally.tick.high', 'tally.complete']) {
    const event = manifest.events['ui.' + name];
    expect(event.bus).toBe('ui');
    expect(event.cooldownMs).toBeGreaterThan(0);
    expect(event.maxVoices).toBeLessThanOrEqual(2);
    for (const file of event.files) {
      expect(file.path).toMatch(/\.ogg$/);
      expect(file.fallback).toBe(file.path.replace(/\.ogg$/, '.mp3'));
      expect(fileAllowed(file)).toBe(true);
    }
  }
});
