// Hero sprite sheets: every hero has a complete manifest entry whose PNGs exist at frames×128 by 8 directions×128,
// and player states map onto animations each sheet can resolve.
import { describe, it, expect } from 'vitest';
// node:fs without @types/node (the tsconfig covers tests for the browser build)
const { readFileSync, existsSync } = (await import('node:' + 'fs')) as { readFileSync(f: string, enc?: string): any; existsSync(f: string): boolean };
import { resolveAnim, validateSheet } from '../src/engine/render/sprites';
import { playerAnim } from '../src/game/render/anim-select';
import { ENEMIES } from '../src/game/data/enemies';
import { HERO_IDS, HEROES, STARTER_IDS } from '../src/game/data/heroes';
import { SpriteLibrary } from '../src/engine/render/sprites';
import { playerModelMotion } from '../src/game/render/model-motion';
import { Sim } from '../src/game/sim';
const man = JSON.parse(readFileSync('assets/sprites/manifest.json', 'utf8'));
const png = (f: string) => { const b = readFileSync(f); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
describe('hero sprite sheets', () => {
  // starters are required; recruit sheets are checked as soon as the art worker lands them in the manifest
  for (const hero of HERO_IDS.filter(h => STARTER_IDS.includes(h) || h in man.characters)) it(`${hero} sheets are complete`, () => {
    const c = man.characters[hero]; expect(c).toBeTruthy(); expect(c.aiGenerated).toBe(true); expect(c.model).toBeTruthy();
    for (const need of ['idle', 'run', 'light1', 'heavy', 'block', 'dodge', 'hit', 'death']) expect(resolveAnim(n => n in c.animations, need, c.animationAliases), `${hero}.${need}`).toBeTruthy();
    for (const [n, a] of Object.entries<any>(c.animations)) { const f = `assets/sprites/${a.image}`; expect(existsSync(f), f).toBe(true); const [w, h] = png(f); expect(() => validateSheet(`${hero}.${n}`, a, c, w, h)).not.toThrow(); }
    for (const s of ['light1', 'heavy', 'charge', 'cast', 'font', 'ranged', 'finisher', 'parry', 'downed']) {
      const clip = resolveAnim(n => n in c.animations, s, c.animationAliases);
      expect(clip, `${hero}.${s}`).toBeTruthy(); expect(clip).not.toBe('idle');
    }
  });
  it('player states pick distinct animations', () => {
    const base: any = { state: 'free', attack: null, blockHeld: false, mode: 'melee', aiming: false, fireCd: -9, parryT: 0 };
    expect(playerAnim(base, false)).toBe('idle'); expect(playerAnim(base, true)).toBe('run');
    expect(playerAnim({ ...base, state: 'attack', attack: { kind: 'light' } }, false)).toBe('light1');
    expect(playerAnim({ ...base, state: 'attack', attack: { kind: 'heavy' } }, false)).toBe('heavy');
    expect(playerAnim({ ...base, mode: 'gun', fireCd: 0 }, true)).toBe('ranged');
    expect(playerAnim({ ...base, blockHeld: true, parryT: 0.1 }, false)).toBe('parry');
    expect(playerAnim({ ...base, state: 'ability' }, false)).toBe('cast');
  });
  // enemy sheets land over time (orcs, the Masked Eight, the Soul's Servants): every one that has landed must be complete
  it('landed enemy sheets are complete and map onto enemy states', () => {
    const landed = Object.keys(man.characters).filter(id => id in ENEMIES || /^masked_eight_(hare|bull|owl|wolf|ram|serpent|raven|boar)$/.test(id)); expect(landed.length).toBeGreaterThan(0);
    for (const id of landed) { const c = man.characters[id]; const have = (n: string) => n in c.animations;
      for (const need of ['idle', 'run', 'death']) expect(have(need), `${id}.${need}`).toBe(true);
      for (const [n, a] of Object.entries<any>(c.animations)) { const f = `assets/sprites/${a.image}`; expect(existsSync(f), f).toBe(true); const [w, h] = png(f); expect(() => validateSheet(`${id}.${n}`, a, c, w, h)).not.toThrow(); }
      for (const st of ['attack', 'hit', 'knockback']) expect(resolveAnim(have, st), `${id}:${st}`).not.toBe('idle');
      if ((ENEMIES as any)[id.replace(/_(hare|bull|owl|wolf|ram|serpent|raven|boar)$/, '')].role === 'ranged') expect(resolveAnim(have, 'aim')).not.toBe('idle'); }
  });
});

describe('signature weapons use the production motion path', () => {
  for (const hero of HERO_IDS) it(`${hero} renders every default-weapon player state`, () => {
    const c = man.characters[hero], lib = new SpriteLibrary(() => ({}) as WebGLTexture);
    // Real manifest metadata; GPU decoding is covered by sprite-smoke.mjs.
    lib.chars.set(hero, { id:hero, anims:new Map(Object.entries<any>(c.animations).map(([name, a]) => [name, a])),
      aliases:c.animationAliases ?? {}, pivot:c.pivot, worldHeight:c.worldHeight, aspect:1,
      mirror:!!c.mirror, order:[], unarmed:!!c.unarmed, procedural:false });
    const sim = new Sim({ hero });
    expect(sim.player.meleeSlot).toBe(-1);
    for (const state of ['free','charge','ability','font','attack','finisher','dodge','hit','down','dead'] as const) {
      sim.player.state = state;
      if (state === 'attack') sim.player.attack = HEROES[hero].heavy;
      const motion = playerModelMotion(sim.player, false);
      expect(motion.options.attachment).toBeUndefined();
      const clip = lib.animation(lib.get(hero), motion.anim, motion.options);
      expect(c.animations[clip], `${hero}/${state}/${clip}`).toBeTruthy();
    }
  });
});

describe('manifest pickup', () => {
  it('loads a manifest identity without manufacturing replacement people', async () => {
    const g = globalThis as any; const oldF = g.fetch, oldI = g.Image;
    g.fetch = async () => ({ ok: true, json: async () => ({ characters: { walter: { frameWidth: 128, frameHeight: 128, animations: { idle: { image: 'walter/idle.png', frames: 6 }, run: { image: 'walter/run.png', frames: 8 } } } } }) });
    g.Image = class { width = 1024; height = 1024; src = ''; async decode() {} };
    try {
      const lib = new SpriteLibrary(() => ({}) as WebGLTexture); await lib.load();
      expect(lib.get('walter').procedural).toBe(false); expect(lib.get('walter').anims.has('run')).toBe(true);
    } finally { g.fetch = oldF; g.Image = oldI; }
  });
});
