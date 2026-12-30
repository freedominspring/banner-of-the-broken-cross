import { afterEach, describe, expect, it, vi } from 'vitest';
// Tests share the browser tsconfig. Keep Node-only helpers local, as in
// sprites.test.ts, without adding Node globals to production browser types.
const { readFileSync } = await import('node:' + 'fs') as {
  readFileSync(path: string | URL, encoding: 'utf8'): string;
  readFileSync(path: string | URL): { readUInt32BE(offset: number): number };
};
const { join } = await import('node:' + 'path') as { join(...paths: string[]): string };
import { SpriteLibrary, planSpriteLoad, type ManifestChar, type SpriteManifest, type SpriteLoadProgress } from '../src/engine/render/sprites';
import { ARCHIVE_SPRITE_ACTIONS, archiveSpriteIds } from '../src/game/hub/sprite-loading';
import { ACCESSORY_SPRITE_IDS } from '../src/game/render/equipment-layers';

afterEach(() => vi.unstubAllGlobals());
const clip = (image: string) => ({ image, frames: 2, directions: 8 });
const body: ManifestChar = { frameWidth: 16, frameHeight: 24, unarmed: true,
  animations: { idle: clip('idle.png'), run: clip('run.png'), talk: clip('talk.png'), heavy: clip('combat.png') },
  animationAliases: { idle_unarmed:'idle', run_unarmed:'run', talk_unarmed:'talk', charge:'heavy' } };
const prop: ManifestChar = { frameWidth:16, frameHeight:24, jointLayer:true, grip:{x:.5,y:.5}, animations:{idle:clip('prop.png')} };
function fixture(manifest: SpriteManifest, decode = vi.fn(async (_src: string) => {})) {
  const fetch = vi.fn(async () => ({ ok:true, json:async () => manifest })); vi.stubGlobal('fetch', fetch);
  vi.stubGlobal('Image', class { width=96; height=192; src=''; decode() {return decode(this.src);} });
  const make=vi.fn(() => ({} as WebGLTexture)), lib=new SpriteLibrary(make);return { lib,decode,fetch,make };
}

describe('scene-scoped sprite loading', () => {
  it('decodes only selected identities and the concrete alias targets used by that scene', async () => {
    const {lib,decode,make}=fixture({characters:{hero:body,unused:{...body,animations:{idle:clip('missing.png')}}}});
    await lib.load('http://fixture.test/sprites/manifest.json',['hero'],{characters:['hero'],animations:ARCHIVE_SPRITE_ACTIONS});
    expect(lib.ready).toBe(true);expect([...lib.chars.keys()]).toEqual(['hero']);
    expect([...lib.get('hero').anims.keys()]).toEqual(['idle','run','talk']);
    expect(decode.mock.calls.map(([url]) => url.split('/').at(-1))).toEqual(['idle.png','run.png','talk.png']);
    expect(make).not.toHaveBeenCalled();
    for(const action of ['idle','run','talk'])expect(lib.animation(lib.get('hero'),action,{unarmed:true})).toBe(action);
  });
  it('keeps full-roster and all-clips loading unchanged when no scope is supplied', async () => {
    const {lib,decode}=fixture({characters:{hero:body,unused:body},attachments:{unusedProp:prop}});
    await lib.load();expect(lib.chars.size).toBe(2);expect(lib.get('hero').anims.has('heavy')).toBe(true);
    expect(lib.attachments.has('unusedProp')).toBe(true);expect(decode).toHaveBeenCalledTimes(5);
  });
  it('includes default, aliased, offhand, recursive and explicit inventory equipment dependencies', async () => {
    const hero:ManifestChar={...body,equipmentSlots:{weapon:{x:.5,y:.5}},jointAttachment:'signature',
      equipmentLayers:[{id:'signature',slot:'weapon'}],attachmentAliases:{signature:'sword'},
      jointLoadouts:{knives:[{id:'knife',slot:'weapon'},{id:'offhand',slot:'weapon_left'}]}};
    const sword={...prop,attachmentAliases:{support:'support'}},attachments={sword,knife:prop,offhand:prop,support:prop,accessory:prop,unused:prop};
    const {lib}=fixture({characters:{hero,enemy:body},attachments});
    await lib.load('http://fixture.test/sprites/manifest.json',['hero'],{characters:['hero'],animations:ARCHIVE_SPRITE_ACTIONS,attachments:['accessory']});
    expect([...lib.attachments.keys()].sort()).toEqual(['accessory','knife','offhand','support','sword']);
    expect(lib.animation(lib.get('hero'),'idle',{unarmed:true})).toBe('idle');
  });
  it('reports monotonic unique-image decoding progress, including clothing masks', async () => {
    const shared={...body,animationAliases:{idle_unarmed:'idle',run_unarmed:'run',talk_unarmed:'talk'},
      animations:{idle:{...clip('shared.png'),recolorMask:'mask.png'},run:clip('./shared.png'),talk:clip('shared.png')}};
    const {lib}=fixture({characters:{hero:shared}});const progress:SpriteLoadProgress[]=[];
    await lib.load('http://fixture.test/sprites/manifest.json',[],{characters:['hero'],animations:ARCHIVE_SPRITE_ACTIONS,onProgress:p=>progress.push(p)});
    expect(progress).toEqual([{loaded:0,total:2},{loaded:1,total:2},{loaded:2,total:2}]);
    expect(lib.progress).toEqual({loaded:2,total:2});
  });
  it('never silently omits a required identity or a referenced attachment', async () => {
    const a=fixture({characters:{hero:body}});await expect(a.lib.load(undefined,['hero'],{characters:[]})).rejects.toThrow('Missing required character sprite: hero');
    expect(a.decode).not.toHaveBeenCalled();
    const b=fixture({characters:{hero:{...body,jointAttachment:'absent'}}});
    await expect(b.lib.load(undefined,['hero'],{characters:['hero']})).rejects.toThrow('Missing sprite attachment: absent');
  });
  it('still validates declared alias and joint-family targets in a scoped identity', async () => {
    const {lib}=fixture({characters:{hero:{...body,animationAliases:{...body.animationAliases,charge:'absent'}}}});
    await expect(lib.load(undefined,['hero'],{characters:['hero'],animations:ARCHIVE_SPRITE_ACTIONS})).rejects.toThrow('missing alias target for charge');
    expect(lib.ready).toBe(false);
  });
  it('still rejects missing or malformed selected artwork instead of using replacement people', async () => {
    const decode=vi.fn(async(src:string)=>{if(src.endsWith('idle.png'))throw Error('Image decode failed');});
    const {lib}=fixture({characters:{hero:body}},decode);
    await expect(lib.load(undefined,['hero'],{characters:['hero'],animations:ARCHIVE_SPRITE_ACTIONS})).rejects.toThrow('Image decode failed');
    expect(lib.ready).toBe(false);expect(lib.chars.has('hero')).toBe(false);
  });
});

describe('loading cancellation', () => {
  it('aborts a manifest request without reporting false missing characters', async () => {
    vi.stubGlobal('fetch',vi.fn((_url:string,options:RequestInit)=>new Promise((_resolve,reject)=>options.signal?.addEventListener('abort',()=>reject(Error('aborted'))))));
    const lib=new SpriteLibrary(()=>({} as WebGLTexture));const pending=lib.load(undefined,['hero']);lib.dispose();
    await expect(pending).resolves.toBeUndefined();expect(lib.errors).toEqual([]);expect(lib.ready).toBe(false);expect(lib.chars.size).toBe(0);
  });
  it('cancels pending image decodes without repopulating a disposed library or creating textures', async () => {
    vi.stubGlobal('fetch',vi.fn(async()=>({ok:true,json:async()=>({characters:{hero:body,other:body}})})));
    const pendingImages: {src:string;cancel():void}[]=[];
    vi.stubGlobal('Image',class {
      width=96;height=192;private value='';private reject?: (error:Error)=>void;
      get src(){return this.value;} set src(value:string){this.value=value;if(!value)this.reject?.(Error('decode cancelled'));}
      decode(){pendingImages.push({src:this.src,cancel:()=>this.reject?.(Error('decode cancelled'))});return new Promise<void>((_resolve,reject)=>{this.reject=reject;});}
    });
    const make=vi.fn(()=>({} as WebGLTexture)),lib=new SpriteLibrary(make),progress=vi.fn();
    const pending=lib.load(undefined,['hero'],{onProgress:progress});await vi.waitFor(()=>expect(pendingImages.length).toBeGreaterThan(0));
    lib.dispose();await expect(pending).resolves.toBeUndefined();expect(lib.errors).toEqual([]);expect(lib.chars.size).toBe(0);expect(lib.attachments.size).toBe(0);
    expect(progress).toHaveBeenCalledTimes(1);expect(make).not.toHaveBeenCalled();
  });
  it('does not start another fetch when a library was already disposed', async () => {
    const {lib,fetch}=fixture({characters:{hero:body}});lib.dispose();await lib.load();expect(fetch).not.toHaveBeenCalled();
  });
});

describe('actual Archive asset budget', () => {
  const manifest=JSON.parse(readFileSync(new URL('../assets/sprites/manifest.json',import.meta.url),'utf8')) as SpriteManifest;
  it('keeps all ten selectable heroes and all four NPCs without loading enemies or combat/vision atlases', () => {
    const ids=archiveSpriteIds('natalie',['salome','kayfa','nicanor','copyist']);expect(ids[0]).toBe('natalie');expect(ids.length).toBe(13);
    const plan=planSpriteLoad(manifest,{characters:ids,animations:ARCHIVE_SPRITE_ACTIONS,attachments:ACCESSORY_SPRITE_IDS});
    expect(plan.filter(e=>!e.attachment).map(e=>e.id)).toEqual(ids);expect(plan.some(e=>e.id==='orc_grunt')).toBe(false);
    expect(plan.filter(e=>!e.attachment).every(e=>Object.keys(e.animations).every(a=>/^(idle|run|talk)(_unarmed)?$/.test(a)))).toBe(true);
    for(const id of ACCESSORY_SPRITE_IDS)expect(plan.some(e=>e.id===id&&e.attachment)).toBe(true);
    const paths=(entries:ReturnType<typeof planSpriteLoad>)=>new Set(entries.flatMap(e=>Object.values(e.animations).flatMap(a=>a.recolorMask?[a.image,a.recolorMask]:[a.image])));
    const scene=paths(plan),all=paths(planSpriteLoad(manifest));expect(scene.size).toBeLessThan(all.size/4);
    const rgba=(paths:Set<string>)=>[...paths].reduce((sum,path)=>{const b=readFileSync(join('assets/sprites',path));return sum+b.readUInt32BE(16)*b.readUInt32BE(20)*4;},0);
    expect(rgba(scene)).toBeLessThan(rgba(all)/4);
  });
});
