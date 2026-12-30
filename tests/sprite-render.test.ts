import { afterEach, describe, expect, it, vi } from 'vitest';
import { DIRS } from '../src/engine/render/direction';
import { Renderer } from '../src/engine/render/renderer';
import { mat4 } from '../src/engine/math';
import { SpriteLibrary, frameUV, spriteFrame, resolveAnim, validateSheet,
  type AnimSheet, type ManifestChar, type ManifestAnimation, type SpriteSink } from '../src/engine/render/sprites';

const tex = {} as WebGLTexture;
const sheet: AnimSheet = { tex, frames: 6, fps: 10, loop: true, rows: 8, fw: 16, fh: 24, w: 96, h: 192 };
const character: ManifestChar = { frameWidth: 16, frameHeight: 24, worldHeight: 2, pivot: [.5, .9], animations: {
  idle: { image: 'atlas.png', frames: 6, fps: 10, loop: true },
  run: { image: 'atlas.png', frames: 6, fps: 10, loop: true },
  light1: { image: 'atlas.png', frames: 6, fps: 10, loop: false, hitFrame: 2 },
  hit: { image: 'atlas.png', frames: 6, fps: 10, loop: false },
  death: { image: 'atlas.png', frames: 6, fps: 10, loop: false },
  idle_unarmed: { image: 'atlas.png', frames: 6, fps: 10, loop: true, directions: 1, sourceRow: 1 },
  run_unarmed: { image: 'atlas.png', frames: 6, fps: 10, loop: true, directions: 1, sourceRow: 2 },
  talk: { image: 'atlas.png', frames: 6, fps: 10, loop: true, directions: 1, sourceRow: 3 },
} };
afterEach(() => vi.unstubAllGlobals());
async function library(c: ManifestChar = character, attachments?: Record<string, ManifestChar>, required: string[] = [], roster = { hero:c } as Record<string,ManifestChar>) {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ characters:roster, attachments }) })));
  const decode=vi.fn(async(src:string)=>{if(src.includes('missing'))throw new Error('Image decode failed');});
  vi.stubGlobal('Image', class { width = 96; height = 192; src = ''; decode() {return decode(this.src);} });
  const make = vi.fn((_source:TexImageSource) => ({} as WebGLTexture)), remove = vi.fn();
  const lib = new SpriteLibrary(make, remove); await lib.load('./sprites/manifest.json', required);
  return { lib, make, remove, decode };
}
function emit(lib: SpriteLibrary, yaw = 0, view = 'main', eye = [0, 0, -10]) {
  const calls: any[][] = [], sink = { sprite: (...args: any[]) => calls.push(args) } as SpriteSink;
  lib.emit(sink, yaw, eye, view); return calls;
}

describe('legacy directions and shared AI atlases', () => {
  it('skips invisible texture uploads without altering sampled pose or per-camera facing',async()=>{
    const {lib,make}=await library();lib.begin(0);lib.actor(1,'hero','run',0,0,0,0);
    const before=lib.draws[0].frame,sprite=vi.fn();lib.emit({spriteVisible:()=>false,sprite},0,[0,0,-10],'first');
    expect(make).not.toHaveBeenCalled();expect(sprite).not.toHaveBeenCalled();expect(lib.draws[0].frame).toBe(before);
    lib.emit({spriteVisible:()=>true,sprite},Math.PI,[0,0,10],'second');expect(make).toHaveBeenCalledTimes(1);expect(sprite).toHaveBeenCalledTimes(1);
    expect(lib.draws[0].directions.size).toBe(2);expect(lib.draws[0].frame).toBe(before);
  });
  it('keeps all eight existing directional rows and frame columns', () => {
    for (let dir = 0; dir < 8; dir++) expect(frameUV(sheet, .21, dir, DIRS, false)).toEqual([2/6, dir/8, 3/6, (dir+1)/8]);
  });
  it('addresses zero-based sourceRow and sourceColumn without dividing the whole atlas', () => {
    expect(frameUV({ ...sheet, rows: 1, sourceRow: 5, sourceColumn: 1 }, .11, 6, DIRS, false)).toEqual([2/6, 5/8, 3/6, 6/8]);
  });
  it('supports unequal pixel rectangles per direction/frame', () => {
    const a = { ...sheet, frames: 2, rows: 1, frameRects: [[[3, 7, 20, 30], [24, 40, 18, 22]]] } as AnimSheet;
    expect(frameUV(a, .11, 2, DIRS, false)).toEqual([24/96, 40/192, 42/96, 62/192]);
  });
  it('only mirrors fixed three-quarter art when explicitly declared', () => {
    const a = { ...sheet, rows: 1, mirrorFacing: true };
    expect(frameUV(a, 0, 2, DIRS, false)).toEqual([0, 0, 1/6, 1/8]);
    expect(frameUV(a, 0, 6, DIRS, false)).toEqual([1/6, 0, 0, 1/8]);
    expect(frameUV({ ...a, mirrorFacing: false }, 0, 6, DIRS, false)).toEqual([0, 0, 1/6, 1/8]);
  });
  it('validates offsets, direction coverage, hit frames, and atlas bounds', () => {
    const a: ManifestAnimation = { image: 'a.png', frames: 6, directions: 1, sourceRow: 7 };
    expect(validateSheet('npc/talk', a, character, 96, 192).rows).toBe(1);
    expect(() => validateSheet('npc/talk', { ...a, sourceRow: 8 }, character, 96, 192)).toThrow('outside atlas');
    expect(() => validateSheet('npc/talk', { ...a, hitFrame: 6 }, character, 96, 192)).toThrow('metadata');
    expect(() => validateSheet('npc/talk', { ...a, frames: 1, frameRects: [[[0, 0, 200, 24]]] }, character, 96, 192)).toThrow('outside atlas');
    expect(() => validateSheet('hero/idle', { ...a, sourceRow: 0, directions: 8 }, { ...character, directionOrder: ['S'] }, 96, 192)).toThrow('directionOrder');
  });
  it('clamps negative/finished non-looping time and loops looping time', () => {
    expect(spriteFrame(sheet, -.1)).toBe(0); expect(spriteFrame(sheet, .8)).toBe(2);
    expect(spriteFrame({ ...sheet, loop: false }, 10)).toBe(5);
  });
  it('maps authoritative startup/contact/recovery onto authored hitFrame', () => {
    const a = { ...sheet, hitFrame: 3 };
    expect(spriteFrame(a, 99, .379, true)).toBe(2);
    expect(spriteFrame(a, 99, .38, true)).toBe(3);
    expect(spriteFrame(a, 99, .48, true)).toBe(4);
    expect(spriteFrame(a, 99, 1, true)).toBe(5);
  });
  it('validates optional animation viewport height and normalized pivots', async () => {
    const a = { ...character.animations.idle, worldHeight:3.6, pivot:[.4,.8] as [number,number] };
    expect(validateSheet('hero/idle',a,character,96,192)).toMatchObject({worldHeight:3.6,pivot:[.4,.8]});
    for (const height of [0,-1,NaN,Infinity])
      expect(()=>validateSheet('hero/idle',{...a,worldHeight:height},character,96,192)).toThrow('animation size/pivot');
    for (const pivot of [[0],[-.1,.8],[.4,1.1],[NaN,.8],null])
      expect(()=>validateSheet('hero/idle',{...a,pivot:pivot as any},character,96,192)).toThrow('animation size/pivot');
    await expect(library({...character,animations:{idle:{...a,worldHeight:0}}})).rejects.toThrow('animation size/pivot');
  });
  it('loads generic stride/contact metadata and rejects malformed clip and identity calibration', async () => {
    const calibrated = { ...character, strideLength: 3, footContacts: [0, .5], animations: {
      ...character.animations, run_unarmed: { ...character.animations.run_unarmed, strideLength: 1.55, footContacts: [0, .5] },
    } };
    const { lib } = await library(calibrated);
    expect(lib.get('hero')).toMatchObject({ strideLength: 3, footContacts: [0, .5] });
    expect(lib.get('hero').anims.get('run_unarmed')).toMatchObject({ strideLength: 1.55, footContacts: [0, .5] });
    for (const strideLength of [0, -1, NaN, Infinity]) {
      expect(() => validateSheet('hero/run', { ...character.animations.run, strideLength }, character, 96, 192)).toThrow('locomotion metadata');
      await expect(library({ ...character, strideLength })).rejects.toThrow('locomotion metadata');
    }
    for (const footContacts of [[], [-.1], [1], [NaN], [Infinity], [0, 0], null])
      expect(() => validateSheet('hero/run', { ...character.animations.run, footContacts } as ManifestAnimation, character, 96, 192)).toThrow('locomotion metadata');
    await expect(library({ ...character, footContacts: [] })).rejects.toThrow('locomotion metadata');
  });
});

describe('identity and animation resolution', () => {
  it('resolves legacy signature charge/casting only to real same-identity combat art', () => {
    const have=(n:string)=>['heavy','ranged','idle'].includes(n);
    expect(resolveAnim(have,'charge')).toBe('heavy');
    for(const action of ['cast','font','ability1','ability2'])expect(resolveAnim(have,action)).toBe('ranged');
    expect(resolveAnim(n=>n==='idle','charge')).toBe('');
    expect(resolveAnim(n=>n==='idle','cast')).toBe('');
  });
  it('permits explicit same-identity aliases and rejects cycles and combat story gestures', () => {
    const have = (n: string) => ['idle', 'talk', 'light1'].includes(n);
    expect(resolveAnim(have, 'pour', { pour: 'offer', offer: 'talk' })).toBe('talk');
    expect(resolveAnim(have, 'pour')).toBe('');
    expect(resolveAnim(have, 'run')).toBe(''); expect(resolveAnim(have, 'death')).toBe('');
    expect(() => resolveAnim(have, 'pour', { pour: 'offer', offer: 'light1' })).toThrow('Story gesture');
    expect(() => resolveAnim(have, 'pour', { pour: 'offer', offer: 'pour' })).toThrow('Cyclic');
  });
  it('requires exact identities and real unarmed walking without generating placeholders', async () => {
    const { lib } = await library();
    expect(() => lib.get('unknown')).toThrow('Missing required character');
    expect(lib.animation(lib.get('hero'), 'run', { unarmed: true })).toBe('run_unarmed');
    expect(lib.animation(lib.get('hero'), 'ready', { unarmed: true })).toBe('idle_unarmed');
    expect(lib.animation(lib.get('hero'), 'talk', { unarmed: true })).toBe('talk');
    const { lib: armed } = await library({ ...character, animations: { idle: character.animations.idle } });
    expect(() => armed.animation(armed.get('hero'), 'idle', { unarmed: true })).toThrow('Missing unarmed');
  });
  it('fails visibly loadable validation for missing required identities/sheets/aliases', async () => {
    await expect(library(character, undefined, ['missing_person'])).rejects.toThrow('Missing required character');
    await expect(library({ ...character, animations: { idle: { image: 'missing.png', frames: 6 } } })).rejects.toThrow('decode failed');
    await expect(library({ ...character, animationAliases: { pour: 'light1' } })).rejects.toThrow('Story gesture');
    await expect(library({ ...character, animationAliases: { pour: 'absent' } })).rejects.toThrow('missing alias target');
  });
  it('decodes each shared atlas at load but uploads only on first texture access and disposes it once', async () => {
    const { lib, make, remove, decode } = await library(); expect(decode).toHaveBeenCalledTimes(1);expect(make).not.toHaveBeenCalled();
    expect(lib.ready).toBe(true);expect(lib.manifestLoaded).toBe(true);
    lib.begin(0);lib.actor(1,'hero','idle',0,0,0,0);expect(make).not.toHaveBeenCalled();emit(lib);
    expect(make).toHaveBeenCalledTimes(1);
    expect(lib.get('hero').anims.get('run')!.tex).toBe(lib.get('hero').anims.get('idle')!.tex);expect(make).toHaveBeenCalledTimes(1);
    lib.dispose(); lib.dispose(); expect(remove).toHaveBeenCalledTimes(1); expect(lib.ready).toBe(false);
  });
});

describe('lazy GPU residency with strict full-roster validation', () => {
  it('decodes every identity and attachment but uploads only atlases emitted by the scene', async () => {
    const hero={...character,animations:{idle:{...character.animations.idle,image:'idle.png'},run:{...character.animations.run,image:'run.png'}},animationAliases:{ready:'idle'}};
    const npc={...character,animations:{idle:{...character.animations.idle,image:'unseen.png'}}};
    const weapon={...character,worldHeight:.7,pivot:[.5,.5] as [number,number],animations:{idle:{image:'weapon.png',frames:1,directions:1}}};
    const {lib,make,remove,decode}=await library(hero,{weapon_maul:weapon},['hero','npc'],{hero,npc});
    expect(decode).toHaveBeenCalledTimes(4);expect(make).not.toHaveBeenCalled();expect(lib.ready).toBe(true);
    lib.begin(0);lib.actor(1,'hero','ready',0,0,0,0);expect(make).not.toHaveBeenCalled();emit(lib);expect(make).toHaveBeenCalledTimes(1);
    lib.begin(.1);lib.actor(1,'hero','run',0,0,0,0);emit(lib);expect(make).toHaveBeenCalledTimes(2);
    lib.begin(.2);lib.actor(1,'hero','idle',0,0,0,0,undefined,0,1,0,{attachment:'weapon_maul'});emit(lib);expect(make).toHaveBeenCalledTimes(3);
    expect(make.mock.calls.map(([source])=>(source as HTMLImageElement).src.split('/').at(-1))).toEqual(['idle.png','run.png','weapon.png']);
    lib.dispose();expect(remove).toHaveBeenCalledTimes(3);
  });
  it('shares one upload across identities, concrete clips, aliases, and weapon layers using the same image', async () => {
    const hero={...character,animationAliases:{pour:'talk'}};
    const weapon={...character,worldHeight:.7,animations:{idle:{image:'atlas.png',frames:1,directions:1}}};
    const {lib,make,decode}=await library(hero,{weapon_maul:weapon},[],{hero,npc:character});
    expect(decode).toHaveBeenCalledTimes(1);expect(make).not.toHaveBeenCalled();
    lib.begin(0);lib.actor(1,'hero','idle',0,0,0,0);lib.actor(2,'npc','run',0,1,0,0);lib.actor(3,'hero','pour',0,2,0,0);
    lib.actor(4,'hero','light1',0,3,0,0,undefined,0,1,0,{attachment:'weapon_maul'});
    emit(lib);emit(lib,Math.PI,'p2');expect(make).toHaveBeenCalledTimes(1);
  });
  it('disposes a never-drawn library without creating textures and rejects stale getter access', async () => {
    const {lib,make,remove}=await library();const sheet=lib.get('hero').anims.get('idle')!;
    lib.dispose();lib.dispose();expect(make).not.toHaveBeenCalled();expect(remove).not.toHaveBeenCalled();
    expect(()=>sheet.tex).toThrow('Sprite library disposed');expect(make).not.toHaveBeenCalled();
  });
  it.each(['missing','invalid'])('still rejects an unused %s sheet before ready without uploading anything', async kind => {
    const fixture=await library();fixture.lib.dispose();
    const bad={...character,animations:{idle:{...character.animations.idle,...(kind==='missing'?{image:'missing.png'}:{sourceRow:8})}}};
    vi.stubGlobal('fetch',vi.fn(async()=>({ok:true,json:async()=>({characters:{hero:character,unused:bad}})})));
    const make=vi.fn(()=>({} as WebGLTexture)),lib=new SpriteLibrary(make);
    await expect(lib.load()).rejects.toThrow(kind==='missing'?'decode failed':'outside atlas');
    expect(lib.ready).toBe(false);expect(lib.manifestLoaded).toBe(false);expect(make).not.toHaveBeenCalled();lib.dispose();
  });
});

describe('simulation-clock sprite presentation', () => {
  it('holds a signature heavy windup before contact until release, including pause/hitstop', async () => {
    const {lib}=await library({...character,animations:{...character.animations,heavy:{...character.animations.light1,hitFrame:3}}});
    let time=0;
    const charge=(freeze=false)=>{lib.begin(time);lib.actor(1,'hero','charge',0,0,0,0,undefined,0,1,0,{freeze});return lib.draws[0];};
    expect(charge()).toMatchObject({anim:'heavy',frame:0});
    for(let i=0;i<15;i++) {time+=.1;expect(charge().frame).toBeLessThan(3);}
    expect(charge().frame).toBe(2);
    expect(charge(true).frame).toBe(2);time+=.1;expect(charge(true).frame).toBe(2);
    lib.begin(time);lib.actor(1,'hero','heavy',0,0,0,0,undefined,0,1,0,{phase:.38});
    expect(lib.draws[0].frame).toBe(3);
    time+=.1;expect(charge().frame).toBe(0); // Next charge starts a new windup.
    expect(lib.trails).toHaveLength(0);
  });
  it('retains dedicated charge clips instead of substituting heavy or freezing their animation', async () => {
    const {lib}=await library({...character,animations:{...character.animations,charge:character.animations.idle}});
    lib.begin(0);lib.actor(1,'hero','charge',0,0,0,0);
    lib.begin(.1);lib.actor(1,'hero','charge',0,0,0,0);
    expect(lib.draws[0]).toMatchObject({anim:'charge',frame:1});
  });
  it('advances once, freezes behind pause/hitstop, and samples speed and tokens', async () => {
    const { lib } = await library();
    const actor = (options = {}) => lib.actor(1, 'hero', 'idle', 0, 0, 0, 0, undefined, 0, 1, 0, options);
    lib.begin(0); actor(); expect(lib.draws[0].frame).toBe(0);
    lib.begin(.1); actor(); expect(lib.draws[0].frame).toBe(1);
    actor(); expect(lib.draws[1].frame).toBe(1);
    lib.begin(.1); actor(); expect(lib.draws[0].frame).toBe(1);
    lib.begin(.2); actor({ freeze: true, phase: .9 }); expect(lib.draws[0].frame).toBe(1);
    lib.begin(.3); actor({ speed: 2 }); expect(lib.draws[0].frame).toBe(3);
    lib.begin(.4); actor({ token: 'new performance' }); expect(lib.draws[0].frame).toBe(0);
  });
  it('selects co-op rows independently without advancing the animation twice', async () => {
    const { lib } = await library(); lib.begin(0); lib.actor(1, 'hero', 'idle', 0, 0, 0, 0);
    const first = emit(lib, 0, 'p1'), second = emit(lib, Math.PI, 'p2');
    expect(first[0][7]).toBe(4/8); expect(second[0][7]).toBe(0);
    expect(lib.draws[0].frame).toBe(0);
    expect(lib.draws[0].directions.size).toBe(2);
  });
  it('restarts distinct story gestures that explicitly share one noncombat clip', async () => {
    const { lib } = await library({ ...character, animationAliases: { pour:'talk', offer:'talk' } });
    lib.begin(0); lib.actor(1,'hero','pour',0,0,0,0);
    lib.begin(.1); lib.actor(1,'hero','pour',0,0,0,0); expect(lib.draws[0].frame).toBe(1);
    lib.begin(.2); lib.actor(1,'hero','offer',0,0,0,0); expect(lib.draws[0].frame).toBe(0);
  });
  it('honors long creature dimensions and mirrored off-center pivots', async () => {
    const { lib } = await library({ ...character, worldHeight:7, worldWidth:76, pivot:[.2,.7],
      animations:{idle:{...character.animations.idle,directions:1,mirrorFacing:true}} });
    lib.begin(0);lib.actor(1,'hero','idle',-Math.PI/2,0,0,0,undefined,0,2.3);
    const call=emit(lib)[0];expect(call[4]).toBeCloseTo(76*2.3);expect(call[5]).toBeCloseTo(7*2.3);expect(call[17]).toBe(.8);
  });
  it('loads clip draw metrics without changing legacy defaults and applies explicit pose height last', async () => {
    const {lib}=await library({...character,worldHeight:2.718,pivot:[.5,.92],animations:{...character.animations,
      run:{...character.animations.run,worldHeight:3.6},
      talk:{...character.animations.talk,pivot:[.4,.8],mirrorFacing:true},
      light1_unarmed:{...character.animations.light1,worldHeight:3.6,pivot:[.4,.8]},
    }});
    const c=lib.get('hero');expect(c.worldHeight).toBe(2.718);expect(c.pivot).toEqual([.5,.92]);
    expect(c.anims.get('light1_unarmed')).toMatchObject({worldHeight:3.6,pivot:[.4,.8]});
    lib.begin(0);lib.actor(1,'hero','idle',0,0,0,0);
    let call=emit(lib)[0];expect(call[5]).toBe(2.718);expect(call[15]).toBe(.92);expect(call[17]).toBe(.5);
    lib.begin(0);lib.actor(1,'hero','run',0,0,0,0);
    call=emit(lib)[0];expect(call[5]).toBe(3.6);expect(call[15]).toBe(.92);
    lib.begin(0);lib.actor(1,'hero','talk',-Math.PI/2,0,0,0);
    call=emit(lib)[0];expect(call[5]).toBe(2.718);expect(call[15]).toBe(.8);expect(call[17]).toBe(.6);
    lib.begin(0);lib.actor(1,'hero','light1',0,0,0,0,undefined,0,1.5,0,{unarmed:true,height:2});
    call=emit(lib)[0];expect(call[5]).toBeCloseTo(3);expect(call[4]).toBeCloseTo(2);expect(call[15]).toBe(.8);expect(call[17]).toBe(.4);
  });
  it('keeps explicit world width and trails consistent with a clip height override', async () => {
    const {lib}=await library({...character,worldWidth:4,animations:{...character.animations,
      light1:{...character.animations.light1,worldHeight:3.6},
    }});
    lib.begin(0);lib.actor(1,'hero','light1',0,0,0,0,undefined,0,1,0,{phase:.3,trail:true});
    lib.begin(.03);lib.actor(1,'hero','light1',0,0,0,0,undefined,0,1,0,{phase:.45,trail:true});
    const call=emit(lib)[0];expect(call[4]).toBe(4);expect(call[5]).toBe(3.6);
    expect(lib.trails).toHaveLength(1);expect(lib.trails[0].a[1]).toBeCloseTo(3.6*.6);expect(lib.trails[0].b[1]).toBeCloseTo(3.6*.6);
  });
  it('passes concealment, flash, highlights, size/pivots and camera-specific fade', async () => {
    const { lib } = await library(); lib.begin(0);
    lib.actor(1, 'hero', 'idle', 0, 2, 3, 4, [1.2, .9, .8, .65], .7, 1.5, .2, { cameraFade: true });
    const far = emit(lib)[0], near = emit(lib, 0, 'near', [2, 3, 4])[0];
    expect(far.slice(1,6)).toEqual([2,3,4,2,3]); expect(far.slice(10,14)).toEqual([1.2,.9,.8,.65]);
    expect(far.slice(14)).toEqual([.7,.9,.2,.5]); expect(near[13]).toBeCloseTo(.65*.12);
  });
  it('holds a non-looping death frame and keeps knockback art distinct from idle', async () => {
    const { lib } = await library(); lib.begin(0);
    lib.actor(1, 'hero', 'death', 0, 0, 0, 0, undefined, 0, 1, 0, { phase: 1 });
    expect(lib.draws[0].frame).toBe(5);
    lib.actor(2, 'hero', 'knockback', 0, 0, 0, 0); expect(lib.draws[1].anim).toBe('hit');
  });
  it('emits and clears short attack trails on the simulation clock', async () => {
    const { lib } = await library();
    lib.begin(0); lib.actor(1,'hero','light1',0,0,0,0,undefined,0,1,0,{phase:.3,trail:true});
    lib.begin(.03); lib.actor(1,'hero','light1',0,0,0,0,undefined,0,1,0,{phase:.45,trail:true});
    expect(lib.trails).toHaveLength(1); expect(lib.trails[0].alpha).toBeGreaterThan(0);
    lib.begin(.06); lib.actor(1,'hero','light1',0,0,0,0,undefined,0,1,0,{phase:.45,trail:true,freeze:true});
    expect(lib.trails).toHaveLength(0);
    lib.clear(); expect(lib.draws).toHaveLength(0);
  });
  it('recolors the real image once per skin, including shared clips, then frees the texture', async () => {
    const { lib, make, remove } = await library();
    const pixels = new Uint8ClampedArray([100,80,60,255]);
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => ({ drawImage() {}, getImageData: () => ({ data: pixels }), putImageData() {} }) }) });
    const recolor = vi.fn((px: Uint8ClampedArray) => { px[0] = 220; });
    expect(lib.skin('hero','ash',recolor)).toBe('hero@ash'); lib.skin('hero','ash',recolor);
    expect(recolor).not.toHaveBeenCalled();expect(make).not.toHaveBeenCalled();
    expect(lib.get('hero@ash').anims.get('idle')!.tex).toBe(lib.get('hero@ash').anims.get('run')!.tex);
    expect(recolor).toHaveBeenCalledTimes(1);expect(make).toHaveBeenCalledTimes(1);
    expect(lib.get('hero@ash').anims.get('idle')!.tex).not.toBe(lib.get('hero').anims.get('idle')!.tex);
    expect(make).toHaveBeenCalledTimes(2);
    lib.dispose(); expect(remove).toHaveBeenCalledTimes(2);
  });
  it('uploads only emitted skin atlases without uploading their base images or other skin clips', async () => {
    const {lib,make,remove}=await library({...character,animations:{...character.animations,
      idle:{...character.animations.idle,worldHeight:3.6,pivot:[.4,.8]},
      run:{...character.animations.run,image:'run.png'},light1:{...character.animations.light1,image:'unused-attack.png'},
    }});
    const pixels=new Uint8ClampedArray([100,80,60,255]);
    vi.stubGlobal('document',{createElement:()=>({width:0,height:0,getContext:()=>({drawImage(){},getImageData:()=>({data:pixels}),putImageData(){}})})});
    const recolor=vi.fn();lib.skin('hero','ash',recolor);expect(make).not.toHaveBeenCalled();expect(recolor).not.toHaveBeenCalled();
    lib.begin(0);lib.actor(1,'hero','idle',0,0,0,0,undefined,0,1,0,{skin:'ash',recolor});expect(make).not.toHaveBeenCalled();
    const call=emit(lib)[0];expect(make).toHaveBeenCalledTimes(1);expect(recolor).toHaveBeenCalledTimes(1);
    expect(call[5]).toBe(3.6);expect(call[15]).toBe(.8);expect(call[17]).toBe(.4);
    lib.begin(.1);lib.actor(1,'hero','run',0,0,0,0,undefined,0,1,0,{skin:'ash',recolor});emit(lib);
    expect(make).toHaveBeenCalledTimes(2);expect(recolor).toHaveBeenCalledTimes(2);
    expect(make.mock.calls.every(([source])=>!('src' in (source as object)))).toBe(true);
    lib.dispose();expect(remove).toHaveBeenCalledTimes(2);
  });
});

describe('viewport sprite buffer integration', () => {
  it('rebuilds UVs for each view and submits distinct textures in one ordered batch', async () => {
    const { lib } = await library({ ...character, animations:{...character.animations,run:{...character.animations.run,image:'run.png'}} });
    const pointers:any[][]=[], draws:any[][]=[];
    const gl=new Proxy({}, {get:(_target,key)=> {
      if (key==='getShaderParameter' || key==='getProgramParameter') return ()=>true;
      if (key==='vertexAttribPointer') return (...args:any[])=>pointers.push(args);
      if (key==='drawArraysInstanced') return (...args:any[])=>draws.push(args);
      if (/^[A-Z_0-9]+$/.test(String(key))) return 1;
      if (String(key).startsWith('create') || key==='getUniformLocation') return ()=>({});
      return ()=>{};
    }}) as WebGL2RenderingContext;
    const renderer=new Renderer({getContext:()=>gl} as unknown as HTMLCanvasElement); renderer.characters=lib;
    lib.begin(0);lib.actor(1,'hero','idle',0,0,0,0);lib.actor(2,'hero','run',0,1,0,0);
    const scene={sunDir:[0,1,0],sunCol:[1,1,1],skyCol:[1,1,1],groundCol:[0,0,0],fogCol:[0,0,0],fogDensity:0,fogHeight:1};
    pointers.length=0;
    renderer.render(mat4(),[0,3,-10],[-1,0,0],[0,1,0],[0,0,1],scene,{x:0,y:0,w:100,h:100});
    expect(renderer.sprites.count).toBe(2);expect(renderer.sprites.data[5]).toBe(.5);
    expect(pointers.filter(a=>a[0]===5).map(a=>[a[4],a[5]])).toEqual([[80,64]]);
    expect(draws.map(draw=>draw[3])).toEqual([2]);
    expect([renderer.sprites.data[18],renderer.sprites.data[38]]).toEqual([0,1]);
    renderer.render(mat4(),[0,3,10],[1,0,0],[0,1,0],[0,0,-1],scene,{x:100,y:0,w:100,h:100});
    expect(renderer.sprites.data[5]).toBe(0);expect(lib.draws[0].frame).toBe(0);
  });
});

describe('real weapon spoil art', () => {
  const weapon: ManifestChar = { frameWidth:16, frameHeight:24, worldHeight:.7, pivot:[.5,.5], animations: {
    idle:{image:'atlas.png',frames:1,directions:1,mirrorFacing:true},
  } };
  it('keeps legacy directional combat valid with any supplied weapon cutout', async () => {
    const { lib } = await library(character, { weapon_maul: weapon }); lib.begin(0);
    lib.actor(1,'hero','light1',0,0,0,0,undefined,0,1,0,{phase:.38,attachment:'weapon_maul'});
    expect(lib.draws.map(d=>d.id)).toEqual(['hero','weapon_maul']); expect(lib.draws[0].anim).toBe('light1');
    const calls=emit(lib); expect(calls).toHaveLength(2); expect(calls[1][2]).toBeGreaterThan(0);
  });
  it('selects unarmed idle/run under cutouts and requires actual equipped art', async () => {
    const { lib } = await library(character, { weapon_maul: weapon }); lib.begin(0);
    lib.actor(1,'hero','run',0,0,0,0,undefined,0,1,0,{attachment:'weapon_maul'});
    expect(lib.draws[0].anim).toBe('run_unarmed');
    expect(()=>lib.actor(2,'hero','light1',0,0,0,0,undefined,0,1,0,{attachment:'weapon_missing'})).toThrow('Missing equipped weapon');
  });
  it('prefers a full weapon-specific action without doubling the equipped cutout', async () => {
    const { lib } = await library({ ...character, animations:{...character.animations,light1_weapon_maul:character.animations.light1} });
    lib.begin(0);lib.actor(1,'hero','light1',0,0,0,0,undefined,0,1,0,{attachment:'weapon_maul'});
    expect(lib.draws).toHaveLength(1);expect(lib.draws[0].anim).toBe('light1_weapon_maul');
  });
  it('hides selected equipment during explicitly unarmed story actions', async () => {
    const { lib } = await library(character, { weapon_maul: weapon }); lib.begin(0);
    lib.actor(1,'hero','idle',0,0,0,0,undefined,0,1,0,{unarmed:true,attachment:'weapon_maul'});
    expect(lib.draws).toHaveLength(1);expect(lib.draws[0].anim).toBe('idle_unarmed');
  });
  it('routes per-hero aligned layers and locks them to the unarmed body frame through hitstop', async () => {
    const body = { ...character, attachmentAliases:{weapon_maul:'hero_weapon_maul'}, animations:{...character.animations,
      light1_unarmed:character.animations.light1, idle_equipped:character.animations.idle, run_equipped:character.animations.run} };
    const layer = { ...character, fullFrame:true };
    const { lib } = await library(body, { hero_weapon_maul:layer });
    lib.begin(0);lib.actor(1,'hero','light3',0,0,0,0,undefined,0,1,0,{phase:.38,attachment:'weapon_maul'});
    expect(lib.draws.map(d=>[d.anim,d.frame])).toEqual([['light1_unarmed',2],['light1',2]]);
    expect(lib.draws[1].id).toBe('hero_weapon_maul');expect(lib.draws[1].attachmentTo).toBeUndefined();
    const calls=emit(lib);expect(calls[0].slice(1,10)).toEqual(calls[1].slice(1,10));
    lib.begin(.1);lib.actor(1,'hero','light3',0,0,0,0,undefined,0,1,0,{phase:.9,attachment:'weapon_maul',freeze:true});
    expect(lib.draws.map(d=>d.frame)).toEqual([2,2]);
    lib.begin(.2);lib.actor(1,'hero','run',0,0,0,0,undefined,0,1,0,{attachment:'weapon_maul'});
    expect(lib.draws[0].anim).toBe('run_equipped');
    lib.begin(.3);lib.actor(1,'hero','run',0,0,0,0,undefined,0,1,0,{attachment:'weapon_maul',unarmed:true});
    expect(lib.draws).toHaveLength(1);expect(lib.draws[0].anim).toBe('run_unarmed');
  });
  it('rejects missing or misaligned full-frame layers rather than displaying idle equipment', async () => {
    const body = { ...character, animations:{...character.animations,light1_unarmed:character.animations.light1} };
    const layer = { ...character, fullFrame:true, animations:{idle:character.animations.idle} };
    const { lib } = await library(body, {weapon_maul:layer});lib.begin(0);
    expect(()=>lib.actor(1,'hero','light1',0,0,0,0,undefined,0,1,0,{attachment:'weapon_maul'})).toThrow('Missing aligned weapon animation');
    const {lib:bad} = await library(body,{weapon_maul:{...layer,animations:character.animations,worldHeight:1}});bad.begin(0);
    expect(()=>bad.actor(1,'hero','light1',0,0,0,0,undefined,0,1,0,{attachment:'weapon_maul'})).toThrow('Misaligned full-frame');
    await expect(library({...body,attachmentAliases:{weapon_maul:'absent'}})).rejects.toThrow('missing attachment alias');
  });
  it('aligns all fourteen normalized weapon layers using clip metrics rather than legacy identity metrics', async () => {
    const baked={...character.animations.light1,worldHeight:3.6,pivot:[.4,.8] as [number,number]};
    const body={...character,worldHeight:2.718,pivot:[.5,.92] as [number,number],animations:{...character.animations,light1_unarmed:baked}};
    const layer:ManifestChar={...character,worldHeight:.7,pivot:[.2,.3],fullFrame:true,animations:{idle:character.animations.idle,light1:baked}};
    const styles=['short','sword','maul','staff','spear','bow','knives','oil','pistol','smg','rifle','shotgun','lmg','energy'];
    const {lib}=await library(body,Object.fromEntries(styles.map(style=>['weapon_'+style,layer])));
    for (const style of styles) {
      lib.begin(0);lib.actor(1,'hero','light1',0,0,0,0,undefined,0,1,0,{attachment:'weapon_'+style,phase:.38,height:5});
      const calls=emit(lib);expect(calls).toHaveLength(2);
      expect(calls[0].slice(1,10)).toEqual(calls[1].slice(1,10));
      expect(calls[0][5]).toBeCloseTo(5);expect(calls[1][5]).toBeCloseTo(5);
      expect(calls.map(call=>[call[15],call[17]])).toEqual([[.8,.4],[.8,.4]]);
      expect(lib.draws.map(d=>d.frame)).toEqual([2,2]);
    }
    expect(lib.get('hero').worldHeight).toBe(2.718);expect(lib.get('hero').pivot).toEqual([.5,.92]);
  });
  it('rejects mismatched full-frame animation overrides even when identity defaults match', async () => {
    const baked={...character.animations.light1,worldHeight:3.6,pivot:[.4,.8] as [number,number]};
    const body={...character,animations:{...character.animations,light1_unarmed:baked}};
    for (const override of [{worldHeight:3.7},{pivot:[.4,.7] as [number,number]}]) {
      const layer={...character,fullFrame:true,animations:{idle:character.animations.idle,light1:{...baked,...override}}};
      const {lib}=await library(body,{weapon_maul:layer});lib.begin(0);
      expect(()=>lib.actor(1,'hero','light1',0,0,0,0,undefined,0,1,0,{attachment:'weapon_maul'})).toThrow('Misaligned full-frame');
    }
  });
  it('anchors cutouts using body clip metrics and draws each cutout with its own clip metrics', async () => {
    const baked={...character.animations.light1,directions:1,mirrorFacing:true,worldHeight:3.6,pivot:[.25,.75] as [number,number]};
    const body={...character,animations:{...character.animations,light1_unarmed:baked}};
    const cutout={...weapon,animations:{idle:{...weapon.animations.idle,worldHeight:.9,pivot:[.2,.4] as [number,number]}}};
    const {lib}=await library(body,{weapon_maul:cutout});
    lib.begin(0);lib.actor(1,'hero','light1',0,0,0,0,undefined,0,1,0,{attachment:'weapon_maul'});
    let calls=emit(lib);expect(calls[1][1]).toBeCloseTo(-(.68-.25)*3.6*16/24);expect(calls[1][2]).toBeCloseTo((.75-.59)*3.6);
    expect(calls[1][5]).toBe(.9);expect(calls[1][15]).toBe(.4);expect(calls[1][17]).toBe(.2);
    lib.begin(0);lib.actor(1,'hero','light1',-Math.PI/2,0,0,0,undefined,0,1,0,{attachment:'weapon_maul'});
    calls=emit(lib);expect(calls[1][1]).toBeCloseTo((.68-.25)*3.6*16/24);expect(calls[1][2]).toBeCloseTo((.75-.59)*3.6);
    expect(calls[0][17]).toBe(.75);expect(calls[1][17]).toBe(.8);
  });
});
