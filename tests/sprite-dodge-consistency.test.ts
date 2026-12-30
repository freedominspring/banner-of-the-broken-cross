import { afterAll, describe, expect, it, vi } from 'vitest';
import { DIRS } from '../src/engine/render/direction';
import { SpriteLibrary, frameUV, resolveAnim, spriteFrame, validateSheet,
  type ManifestAnimation, type ManifestChar, type SpritePoseOptions } from '../src/engine/render/sprites';
import { HERO_IDS } from '../src/game/data/heroes';
import { stepPlayer } from '../src/game/player';
import { playerModelMotion } from '../src/game/render/model-motion';
import { Sim } from '../src/game/sim';
import { emptyCommand } from '../src/game/types';

// Match the existing sprite asset helpers: tests compile without Node ambient types.
const { readFileSync, existsSync } = await import('node:' + 'fs');
const { inflateSync } = await import('node:' + 'zlib');
const { createHash } = await import('node:' + 'crypto');
const { Buffer: Bytes } = await import('node:' + 'buffer');
const json = (path: string) => JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
const manifest = json('assets/sprites/manifest.json') as {
  characters: Record<string, ManifestChar>; attachments: Record<string, ManifestChar>;
};
const models = json('assets/models/manifest.json') as { characters: Record<string, { height: number }> };
const DODGERS = ['christian', 'wayward', 'natalie', 'edmund', 'bard', 'aseel', 'kayfa',
  'stone', 'amara', 'walter', 'masked_eight', 'masked_eight_hare'] as const;
const FAMILIES = ['short', 'sword', 'maul', 'staff', 'spear', 'bow', 'knives', 'oil',
  'pistol', 'smg', 'rifle', 'shotgun', 'lmg', 'energy'] as const;
const rowsOf = (a: ManifestAnimation) => a.rows ?? a.directions ?? 8;
const resolve = (c: ManifestChar, action: string) => resolveAnim(n => Object.hasOwn(c.animations, n), action, c.animationAliases);
const imageFor = (id: string) => `directional/${id}-dodge.png`;
const asset = (image: string) => 'assets/sprites/' + image;
const dimensions = new Map<string, [number, number]>();
function pngSize(image: string): [number, number] {
  if (!dimensions.has(image)) {
    const b = readFileSync(asset(image));
    expect([...b.subarray(0, 8)], image).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    expect(b.toString('ascii', 12, 16), image).toBe('IHDR');
    dimensions.set(image, [b.readUInt32BE(16), b.readUInt32BE(20)]);
  }
  return dimensions.get(image)!;
}

// Only dodge atlases (12 new + retained body/equipment baselines) are decoded.
// Retain small fingerprints, never a roster-sized collection of RGBA buffers.
function pixels(image: string) {
  const b = readFileSync(asset(image)), [width, height] = pngSize(image), chunks = [];
  expect([...b.subarray(24, 29)], image + ': authored noninterlaced RGBA8').toEqual([8, 6, 0, 0, 0]);
  let ended = false;
  for (let at = 8; at < b.length;) {
    const length = b.readUInt32BE(at), type = b.toString('ascii', at + 4, at + 8);
    expect(at + length + 12, image + ': complete PNG chunk').toBeLessThanOrEqual(b.length);
    if (type === 'IDAT') chunks.push(b.subarray(at + 8, at + 8 + length));
    at += length + 12;
    if (type === 'IEND') { ended = true; break; }
  }
  expect(ended, image + ': IEND').toBe(true);
  const raw = inflateSync(Bytes.concat(chunks)), stride = width * 4, rgba = Bytes.alloc(stride * height);
  expect(raw.length, image + ': decoded dimensions').toBe((stride + 1) * height);
  const paeth = (a: number, b: number, c: number) => {
    const p = a + b - c, da = Math.abs(p - a), db = Math.abs(p - b), dc = Math.abs(p - c);
    return da <= db && da <= dc ? a : db <= dc ? b : c;
  };
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    expect(filter, image + ': PNG filter').toBeLessThanOrEqual(4);
    for (let x = 0; x < stride; x++) {
      const at = y * stride + x, left = x >= 4 ? rgba[at - 4] : 0;
      const up = y ? rgba[at - stride] : 0, corner = y && x >= 4 ? rgba[at - stride - 4] : 0;
      rgba[at] = (raw[y * (stride + 1) + x + 1]
        + [0, left, up, Math.floor((left + up) / 2), paeth(left, up, corner)][filter]) & 255;
    }
  }
  // Neither changed transparent RGB nor added padding constitutes new body art.
  for (let at = 0; at < rgba.length; at += 4) if (rgba[at + 3] <= 8) rgba.fill(0, at, at + 4);
  return { width, height, rgba };
}
function poseHashes(image: string, c: ManifestChar, a: ManifestAnimation) {
  const raster = pixels(image), [w, h] = pngSize(image);
  const sheet = { ...validateSheet(image, a, c, w, h), tex: {} as WebGLTexture,
    frames: a.frames, fps: a.fps ?? 12, loop: false, w, h, frameRects: a.frameRects };
  const hashes: string[] = [];
  for (let row = 0; row < sheet.rows; row++) for (let frame = 0; frame < a.frames; frame++) {
    const [u0, v0, u1, v1] = frameUV(sheet, 0, row, c.directionOrder ?? DIRS, false, frame);
    const [x0, y0, x1, y1] = [u0 * w, v0 * h, u1 * w, v1 * h].map(Math.round);
    let left = x1, right = x0 - 1, top = y1, bottom = y0 - 1;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (raster.rgba[(y * w + x) * 4 + 3]) {
      left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
    expect(right >= left && bottom >= top, `${image}/${row}/${frame}: real visible body cell`).toBe(true);
    const hash = createHash('sha256').update(`${right - left + 1}:${bottom - top + 1}:`);
    for (let y = top; y <= bottom; y++) hash.update(raster.rgba.subarray((y * w + left) * 4, (y * w + right + 1) * 4));
    hashes.push(hash.digest('hex'));
  }
  return hashes;
}
let oldPoses: Set<string> | undefined;
function legacyPoses() {
  if (!oldPoses) {
    const hashes = new Set<string>();
    // Exactly 12 retained character atlases and 10 hero equipment body bakes;
    // missing references must not silently weaken the old-art rejection gate.
    const images = [...DODGERS.map(id => ({ image: `${id}/dodge.png`, frames: 6 })),
      // The retained equipment-bake receipt records four 96px frames per row.
      ...HERO_IDS.map(id => ({ image: `equipment/${id}-dodge.png`, frames: 4 }))];
    for (const { image, frames } of images) {
      expect(existsSync(asset(image)), image + ': preserved rejection reference').toBe(true);
      const [w, h] = pngSize(image);
      const c: ManifestChar = { frameWidth: w / frames, frameHeight: h / 8, animations: {} };
      for (const hash of poseHashes(image, c, { image, frames, directions: 8 })) hashes.add(hash);
    }
    oldPoses = hashes;
  }
  return oldPoses;
}

// Load only these real identities, plus real attachment descriptors. Read PNG
// headers for browser Image.decode; resolution/skins never need texture uploads.
async function library() {
  vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => ({
    characters: Object.fromEntries(DODGERS.map(id => [id, manifest.characters[id]])),
    attachments: manifest.attachments,
  }) }));
  vi.stubGlobal('Image', class {
    width = 0; height = 0; src = '';
    async decode() {
      const image = decodeURIComponent(new URL(this.src).pathname).replace(/^\/sprites\//, '');
      [this.width, this.height] = pngSize(image);
    }
  });
  const lib = new SpriteLibrary(() => { throw new Error('Dodge resolution tests must not upload GPU textures'); });
  try { await lib.load('http://localhost/sprites/manifest.json', DODGERS); return lib; }
  catch (error) { lib.dispose(); throw error; }
  finally { vi.unstubAllGlobals(); }
}
let loaded: Promise<SpriteLibrary> | undefined;
const runtime = () => loaded ??= library();
afterAll(async () => { if (loaded) await loaded.then(lib => lib.dispose(), () => {}); });

describe('complete painted dodge identity contract', () => {
  it('covers exactly the ten heroes and both dodging Masked Eight identities', () => {
    expect(HERO_IDS).toHaveLength(10);
    expect([...DODGERS].sort()).toEqual([...HERO_IDS, 'masked_eight', 'masked_eight_hare'].sort());
    const actual = Object.entries(manifest.characters).filter(([, c]) => resolve(c, 'dodge')).map(([id]) => id);
    expect(actual.sort()).toEqual([...DODGERS].sort());
    expect(actual).toHaveLength(12);
    expect(FAMILIES).toHaveLength(14);
    for (const family of FAMILIES) expect(manifest.attachments[`weapon_${family}`], family)
      .toMatchObject({ jointLayer: true, attachmentFamily: family });
  });

  it('audits all 22 retained dodge body atlases for rejection of renamed or repadded copies', () => {
    expect(legacyPoses().size, 'real visible legacy reference cells').toBeGreaterThan(0);
  });

  it.each(DODGERS)('%s declares a dedicated six-frame eight-row clip with explicit draw metrics', id => {
    const c = manifest.characters[id], a = c.animations.dodge;
    expect(a.image, id + ': canonical atlas, not a legacy/equipment/other identity body').toBe(imageFor(id));
    expect(c.animationAliases?.dodge).toBeUndefined();
    expect(c.animationAliases?.dodge_unarmed, id + ': one canonical body').toBe('dodge');
    expect(c.animations.dodge_unarmed, id + ': no separate unarmed body').toBeUndefined();
    expect(resolve(c, 'dodge_unarmed')).toBe('dodge');
    expect(a.frames).toBe(6);
    expect(a.rows ?? a.directions, id + ': explicit real rows').toBe(8);
    expect(c.directionOrder).toEqual([...DIRS]);
    expect(c.mirror ?? false).toBe(false); expect(a.mirrorFacing ?? false).toBe(false);
    expect(a.loop, id + ': roll cannot loop').toBe(false);
    for (const n of [a.frameWidth, a.frameHeight]) expect(Number.isInteger(n) && n! > 0, id + ': explicit frame size').toBe(true);
    expect(Number.isFinite(a.fps) && a.fps! > 0, id + ': explicit playback rate').toBe(true);
    expect(Number.isFinite(a.worldHeight) && a.worldHeight! > 0, id + ': explicit padded viewport height').toBe(true);
    expect(a.pivot, id + ': explicit root pivot').toHaveLength(2);
    expect(a.pivot!.every(n => Number.isFinite(n) && n >= 0 && n <= 1)).toBe(true);
    expect([a.sourceRow ?? 0, a.rowOffset ?? 0, a.sourceColumn ?? 0, a.columnOffset ?? 0]).toEqual([0, 0, 0, 0]);
    expect(a.frameRects, id + ': dedicated regular atlas').toBeUndefined();
    const [w, h] = pngSize(a.image), layout = validateSheet(id + '/dodge', a, c, w, h);
    expect([w, h]).toEqual([a.frameWidth! * 6, a.frameHeight! * 8]);
    expect(layout).toMatchObject({ rows: 8, fw: a.frameWidth, fh: a.frameHeight, pivot: a.pivot, worldHeight: a.worldHeight });
    const s = { ...layout, tex: {} as WebGLTexture, frames: 6, fps: a.fps!, loop: false, w, h };
    for (let row = 0; row < 8; row++) for (let frame = 0; frame < 6; frame++)
      expect(frameUV(s, 0, row, c.directionOrder!, false, frame)).toEqual([frame / 6, row / 8, (frame + 1) / 6, (row + 1) / 8]);
    expect(spriteFrame(s, 100)).toBe(5);
  });

  it.each(DODGERS)('%s selects the identical painted body for defaults, all weapons, unarmed and skins', async id => {
    const lib = await runtime(), base = lib.get(id), canonical = base.anims.get('dodge')!;
    expect(canonical.img!.src).toBe(`http://localhost/sprites/${imageFor(id)}`);
    const recolor = vi.fn(), skin = lib.get(lib.skin(id, 'dodge-regression', recolor));
    const selections: SpritePoseOptions[] = [{}, { unarmed: true },
      ...FAMILIES.flatMap(family => [{ attachment: `weapon_${family}` }, { attachment: `weapon_${family}`, unarmed: true }])];
    for (const c of [base, skin]) for (const options of selections) {
      const name = lib.animation(c, 'dodge', options), s = c.anims.get(name)!;
      expect(name, `${c.id}/${JSON.stringify(options)}: production route`).toBe('dodge');
      expect(lib.animation(c, 'dodge_unarmed', options)).toBe('dodge');
      expect(s.img, c.id + ': same source even for recolored sheets').toBe(canonical.img);
      expect([s.frames, s.rows, s.fw, s.fh, s.worldHeight, s.pivot])
        .toEqual([6, 8, canonical.fw, canonical.fh, canonical.worldHeight, canonical.pivot]);
      lib.begin(0);
      lib.actor(1, id, 'dodge', 0, 0, 0, 0, undefined, 0, 1, 0, {
        ...options, phase: .5, ...(c === skin ? { skin: 'dodge-regression', recolor } : {}),
      });
      const draw=lib.draws[0];
      // Match the lazy sheet by identity, without deep-matcher enumeration of
      // its GPU texture getter (which would upload/recolor during this test).
      expect([draw.id,draw.anim,draw.frame,draw.scale]).toEqual([c.id,'dodge',3,1]);
      expect(draw.character).toBe(c);expect(draw.sheet).toBe(s);
      for(const child of lib.draws.filter(d=>d.jointTo && (d.layer!.kind??'weapon')==='weapon')){
        expect(child.jointTo).toBe(draw);
        expect(['weapon_waist','weapon_back','offhand_waist']).toContain(child.layer!.slot);
      }
    }
    expect(recolor, 'resolution is lazy and cannot repaint or replace identity').not.toHaveBeenCalled();
  });

  it.each(DODGERS)('%s contains 48 nonempty cells and does not reuse retained dodge body pixels', id => {
    const a = manifest.characters[id].animations.dodge;
    expect(a.image).toBe(imageFor(id));
    const hashes = poseHashes(a.image, manifest.characters[id], a), old = legacyPoses();
    expect(hashes).toHaveLength(48);
    expect(hashes.some(hash => old.has(hash)), id + ': copying old art with new padding/names is still old art').toBe(false);
    // Semantic facing, new-source uniqueness, anatomy, anchors and garment masks
    // remain main's independent review; nonempty addressed cells do not certify them.
  });

  it.each(DODGERS)('%s calibrates standing recovery height independently of atlas padding', id => {
    const a = manifest.characters[id].animations.dodge;
    expect(a.image).toBe(imageFor(id));
    const report = json('art-source/dodge-sprites/packing-report.json');
    const bookPath = 'art-source/book-cover-sprites/packing-report.json';
    const book = existsSync(bookPath) ? json(bookPath) : undefined;
    const records = report.images.map((r: any) => {
      if (!book || !['christian', 'natalie'].includes(r.character)) return r;
      const current = book.images.find((p: any) => p.id === r.id && p.character === r.character && p.kind === 'dodge');
      if (!current) throw new Error('Missing current book-cover dodge record: ' + r.id);
      return current;
    }) as Array<{ character: string; image: string; sha256: string;
      frameWidth: number; frameHeight: number; normalizedStandingBodyHeight?: number; normalizedIdleBodyHeight?: number }>;
    expect(records.map(r => r.character).sort()).toEqual([...DODGERS].sort());
    const rec = records.find(r => r.character === id)!;
    expect(rec.image).toBe(imageFor(id));
    expect([rec.frameWidth, rec.frameHeight]).toEqual([a.frameWidth, a.frameHeight]);
    expect(createHash('sha256').update(readFileSync(asset(a.image))).digest('hex')).toBe(rec.sha256);
    // The directional packer's existing normalizedIdleBodyHeight field may be
    // reused for the median standing recovery calibration in this NEW receipt.
    // This ratio is measured body pixels / padded frame height, not viewport height.
    const fraction = rec.normalizedStandingBodyHeight ?? rec.normalizedIdleBodyHeight;
    expect(Number.isFinite(fraction) && fraction! > 0 && fraction! < 1, id + ': measured standing recovery fraction').toBe(true);
    expect(a.worldHeight! * fraction!, id + ': actor height at scale 1').toBeCloseTo(models.characters[id].height, 6);
    // Idle already has its own padding/calibration; comparing raw worldHeight
    // between idle and dodge would reject correctly calibrated padded viewports.
  });

  it.each(DODGERS)('%s keeps the native playback rate and pose-aware equipment/clothing metadata', id => {
    const a=manifest.characters[id].animations.dodge;
    expect(a.fps).toBe(id.startsWith('masked_eight')?16:14);
    expect(a.recolorMask).toBe(`garment-masks/${id}-dodge.png`);
    expect(pngSize(a.recolorMask!)).toEqual(pngSize(a.image));
    for(const slot of ['weapon','offhand','weapon_waist','weapon_back','offhand_waist']){
      const rows=a.anchors![slot];expect(rows).toHaveLength(8);
      for(const row of rows){expect(row).toHaveLength(6);for(const point of row){
        if(slot==='weapon'||slot==='offhand')expect(point).toBeNull();
        else{expect(point).not.toBeNull();expect([point!.x,point!.y,point!.rotation].every(Number.isFinite)).toBe(true);}
      }}
    }
  });
});

describe('sprite changes preserve authoritative dodge simulation', () => {
  it.each(HERO_IDS)('%s retains the .55s roll, six-frame phase and .03–.30s invulnerability', hero => {
    const sim = new Sim({ hero, seed: 73 }), p = sim.player;
    stepPlayer(sim, 0, { ...emptyCommand(), dodge: true });
    expect(p.state).toBe('dodge'); expect(p.t).toBe(0); expect(p.stamina).toBe(80);
    expect(sim.drain()).toContainEqual({ t: 'dodge', perfect: false });
    p.perfectDodgeCd = 99; // Test protection without perfect-dodge talent/slowmo side effects.
    const sheet = { tex: {} as WebGLTexture, frames: 6, fps: 12, loop: false, rows: 8, fw: 1, fh: 1, w: 6, h: 8 };
    for (const elapsed of [.029, .03, .15, .22, .30, .321, .40, .549, .55]) {
      stepPlayer(sim, elapsed - p.t, emptyCommand());
      expect(p.t).toBeCloseTo(elapsed, 8);
      expect(p.state).toBe(elapsed < .55 ? 'dodge' : 'free');
      const protectedNow = elapsed >= .03 && elapsed <= .30;
      expect(p.iframes > 0, hero + ': simulation invulnerability at ' + elapsed).toBe(protectedNow);
      if (elapsed < .55) {
        const motion = playerModelMotion(p, false);
        expect(motion.anim).toBe('dodge'); expect(motion.options.phase).toBeCloseTo(elapsed / .55, 8);
        expect(spriteFrame(sheet, 999, motion.options.phase)).toBe(Math.min(5, Math.floor(elapsed / .55 * 6)));
      }
      if (protectedNow) {
        const hp = sim.playerActor.hp, state = p.state, time = p.t;
        expect(sim.hitPlayer(null, 1, { unblockable: true, fromX: sim.playerTf.x, fromZ: sim.playerTf.z })).toBe('dodged');
        expect([sim.playerActor.hp, p.state, p.t]).toEqual([hp, state, time]);
      }
    }
    const hp = sim.playerActor.hp;
    expect(sim.hitPlayer(null, 1, { unblockable: true, fromX: sim.playerTf.x, fromZ: sim.playerTf.z })).toBe('hit');
    expect(sim.playerActor.hp).toBeLessThan(hp);
  });
});
