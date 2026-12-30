import { afterEach, describe, expect, it, vi } from 'vitest';
import { clothingMaterial, fittedClothingOptions, recolorClothing } from '../src/game/render/clothing';
import { itemAccessoryVisual } from '../src/game/render/equipment-layers';
import { SpriteLibrary, type CharSprites } from '../src/engine/render/sprites';
import { DIRS } from '../src/engine/render/direction';
import { newProfile } from '../src/game/meta/save';
import { GameplayInventory } from '../src/game/meta/gameplay-inventory';
import type { Item } from '../src/game/meta/loot';
afterEach(() => vi.unstubAllGlobals());
const gear = (name = 'Warden Leathers'): Item => ({ uid: 'outfit', name, slot: 'body', owner: 'christian', rarity: 'common', ilvl: 1, level: 0, affixes: [], rerolls: 0 });
describe('fitted animated clothing', () => {
  it.each(['Warden Leathers', 'Pilgrim Cloak', 'Copyist Robe', 'Patched Coat of Three Fabrics'])('does not draw %s as a floating accessory', name => {
    expect(itemAccessoryVisual(gear(name))).toBeUndefined();
    expect(clothingMaterial(gear(name))).toBeTruthy();
  });
  it.each(['Warden Hood', 'Pilgrim Cowl', 'Archivist Cap'])('never substitutes a collar icon for %s', name => {
    expect(itemAccessoryVisual({ slot: 'head', name })).toBeUndefined();
  });
  it('uses finite distinct material variants with painted shading and unchanged alpha', () => {
    const keys = new Set(), samples = new Set();
    for (const name of ['Warden Leathers', 'Pilgrim Cloak', 'Copyist Robe', 'Patched Coat of Three Fabrics']) {
      const p = newProfile(1), item = gear(name); p.stash.push(item); p.equipped.christian.body = item.uid;
      const options = fittedClothingOptions(p, 'christian', 'christian'); keys.add(options.skin);
      const pixels = new Uint8Array([50, 50, 50, 255, 140, 140, 140, 122, 0, 0, 0, 0]);
      options.recolor!(pixels); samples.add(pixels.slice(0, 3).join());
      expect([pixels[3], pixels[7], pixels[11]]).toEqual([255, 122, 0]);
      expect(pixels[4]).toBeGreaterThan(pixels[0]);
      item.uid = 'another-loot-item'; item.level = 20; p.equipped.christian.body = item.uid;
      expect(fittedClothingOptions(p, 'christian', 'christian').skin).toBe(options.skin);
    }
    expect(keys.size).toBe(4); expect(samples.size).toBe(4);
  });
  it('is ownership-safe, pure, and restores the selected skin immediately after unequip', () => {
    const p = newProfile(1), item = gear(); p.stash.push(item); p.equipped.christian.body = item.uid;
    const recolor = vi.fn(), original = { skin: 'christian_storm', recolor }, before = JSON.stringify(p);
    const worn = fittedClothingOptions(p, 'christian', 'christian', original);
    expect(worn.skin).toBe('christian_storm:outfit:leather');
    worn.recolor!(new Uint8Array([50, 50, 50, 255])); expect(recolor).toHaveBeenCalledOnce();
    expect(JSON.stringify(p)).toBe(before);
    expect(fittedClothingOptions(p, 'natalie', 'natalie', original)).toBe(original);
    expect(fittedClothingOptions(p, 'christian', 'copyist', original)).toBe(original);
    item.owner = 'natalie'; expect(fittedClothingOptions(p, 'christian', 'christian', original)).toBe(original);
    item.owner = 'christian'; item.hero = 'wayward'; expect(fittedClothingOptions(p, 'christian', 'christian', original)).toBe(original);
    delete item.hero; delete p.equipped.christian.body;
    expect(fittedClothingOptions(p, 'christian', 'christian', original)).toBe(original);
  });
  it('does not import Archive clothing into Campaign or unequipped bank gear into Horde', () => {
    const p = newProfile(1), item = gear(); p.stash.push(item); p.equipped.christian.body = item.uid;
    const story = new GameplayInventory({ profile: p, hero: 'christian', campaign: { mission: 1, start: 'beginning' }, save: () => {} });
    expect(fittedClothingOptions(story.visualProfile(p), 'christian', 'christian').skin).toBeUndefined();
    const horde = new GameplayInventory({ profile: p, hero: 'christian', runId: 'clothing-run', save: () => {} });
    expect(fittedClothingOptions(horde.visualProfile(p), 'christian', 'christian').skin).toContain(':outfit:');
    delete p.equipped.christian.body;
    expect(fittedClothingOptions(horde.visualProfile(p), 'christian', 'christian').skin).toBeUndefined();
  });
  it('applies fitted material only inside the authored mask, with no extra draw, and bounds cached GPU variants', () => {
    const original = new Uint8ClampedArray([198, 156, 120, 255, 60, 70, 80, 200, 12, 13, 14, 0]);
    const out: Uint8ClampedArray[] = [];
    vi.stubGlobal('document', { createElement: () => {
      let source: any;
      return { width: 0, height: 0, getContext: () => ({ drawImage: (im: any) => { source = im; }, clearRect() {},
        getImageData: () => ({ data: source.mask ? new Uint8ClampedArray([0, 0, 0, 0, 255, 255, 255, 255, 0, 0, 0, 0]) : new Uint8ClampedArray(original) }),
        putImageData: (data: ImageData) => out.push(data.data) }) };
    } });
    const img = { width: 3, height: 1 } as HTMLImageElement, mask = { ...img, mask: true } as unknown as HTMLImageElement;
    const made: WebGLTexture[] = [], deleted: WebGLTexture[] = [];
    const lib = new SpriteLibrary(() => { const tex = {} as WebGLTexture; made.push(tex); return tex; }, t => deleted.push(t));
    const body: CharSprites = { id: 'christian', pivot: [.5, .9], worldHeight: 2, aspect: 3, mirror: false, order: DIRS, unarmed: true, procedural: false, aliases: {},
      equipmentSlots: {}, anims: new Map([['idle', { img, recolorMask: mask, tex: {} as WebGLTexture, frames: 1, fps: 1, loop: true, rows: 1, fw: 3, fh: 1, w: 3, h: 1 }]]) };
    lib.chars.set('christian', body); lib.ready = true;
    for (let i = 0; i < 8; i++) {
      lib.begin(i); lib.actor(1, 'christian', 'idle', 0, 0, 0, 0, undefined, 0, 1, 0,
        { skin: `skin-${i}:outfit:leather`, recolor: px => recolorClothing(px, 'leather') });
      expect(lib.draws).toHaveLength(1); void lib.draws[0].sheet.tex;
      expect([...out.at(-1)!.slice(0, 4)]).toEqual([...original.slice(0, 4)]);
      expect([...out.at(-1)!.slice(8)]).toEqual([...original.slice(8)]);
      expect(out.at(-1)![7]).toBe(original[7]); expect(out.at(-1)![4]).not.toBe(original[4]);
    }
    lib.begin(9);
    expect([...lib.chars.keys()].filter(k => k.includes(':outfit:'))).toHaveLength(4);
    expect(deleted.length).toBe(4); lib.dispose(); expect(deleted.length).toBe(made.length);
  });
});
