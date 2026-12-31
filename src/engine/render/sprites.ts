// Custom sprite sheets only; no generated people or substitute identities.
import { DIRS, rowFor, dirIndexHyst, gaitDirection, directionOrder, viewCount } from './direction';
import { stepSpriteMotion, type SpriteMotionState, type SpriteMotionPose } from './sprite-motion';
import { resolveSpriteResolution, validateSpriteResolutionIndex, validateSpriteResolutionImage, spriteResolutionIndexPayload,
  type SpriteResolution, type SpriteResolutionIndex } from './sprite-resolution';

export type FrameRect = [number, number, number, number];
/** Normalized coordinates from the frame's top-left; radians clockwise from +X. */
export interface SpriteGrip { x: number; y: number; rotation?: number }
export interface SpriteAnchor extends SpriteGrip { behind?: boolean; scale?: number }
export type SpriteAnchorTrack = (SpriteAnchor | null)[][];
export interface SpriteLayerOptions {
  id: string; slot: string; kind?: 'weapon' | 'accessory'; animation?: string;
  tint?: [number, number, number, number]; scale?: number; showWhenUnarmed?: boolean;
  /** Weapon storage for idle/ready/run/walk; slot remains the held grip. */
  stowedSlot?: string;
  /** Logical action or concrete clip names whose art already contains this prop. */
  hideAnimations?: string[];
}
export interface EquipmentMetadata {
  /** Single anchor or directional rows in identity directionOrder; null hides a view. */
  equipmentSlots?: Record<string, SpriteAnchor | (SpriteAnchor | null)[]>;
  equipmentLayers?: SpriteLayerOptions[];
  /** Default signature weapon when the caller supplies no attachment. Opt-in only. */
  jointAttachment?: string;
  /** Explicit same-identity painted pose overrides by prop family and logical action. */
  jointAnimations?: Record<string, Record<string, string>>;
  /** Complete selected weapon layers; replace canonical offhands, not accessories. */
  jointLoadouts?: Record<string, SpriteLayerOptions[]>;
  /** Independent tight-cropped joint layers; legacy fullFrame remains separate. */
  jointLayer?: boolean; grip?: SpriteGrip;
  attachmentFamily?: string;
  /** Artist-approved individual prop usable on either limb; clients still draw two anchors. */
  pairable?: boolean;
}
export interface LocomotionMetadata {
  /** World distance per complete gait cycle, at actor scale 1. */
  strideLength?: number;
  /** Stable planted-foot phases in [0, 1); defaults to [0, .5]. */
  footContacts?: number[];
}
export interface ManifestAnimation extends LocomotionMetadata {
  image: string; frames: number; fps?: number; loop?: boolean; directions?: number; rows?: number;
  frameWidth?: number; frameHeight?: number; sourceRow?: number; sourceColumn?: number;
  rowOffset?: number; columnOffset?: number; frameRects?: FrameRect[][]; hitFrame?: number; mirrorFacing?: boolean;
  /** Draw metrics for this clip's viewport; omitted values inherit the identity. */
  pivot?: [number, number]; worldHeight?: number;
  /** Clip-local rows/frames, unaffected by sourceRow/sourceColumn atlas offsets. */
  anchors?: Record<string, SpriteAnchorTrack>; grip?: SpriteGrip; grips?: SpriteGrip[][];
  /** Atlas-sized PNG: alpha coverage limits skin recoloring to clothing. */
  recolorMask?: string;
  /** Explicit authored order for this clip; permits mixed 16-view movement / 8-view combat. */
  directionOrder?: string[];
}
export interface ManifestChar extends LocomotionMetadata, EquipmentMetadata {
  frameWidth: number; frameHeight: number; pivot?: [number, number]; worldHeight?: number; worldWidth?: number;
  mirror?: boolean; directionOrder?: string[]; unarmed?: boolean;
  weaponAnchor?: [number, number]; fullFrame?: boolean;
  animations: Record<string, ManifestAnimation>; animationAliases?: Record<string, string>;
  attachmentAliases?: Record<string, string>;
}
export interface SpriteManifest {
  characters: Record<string, ManifestChar>; attachments?: Record<string, ManifestChar>;
}
export interface SpriteLoadProgress { loaded: number; total: number }
export interface SpriteLoadOptions {
  /** Explicit scene scope. Omit to retain the complete gameplay roster. */
  characters?: readonly string[];
  /** Concrete clips or aliases; only their actual source clips are decoded. */
  animations?: readonly string[];
  /** Additional live equipment, beyond each selected identity's dependencies. */
  attachments?: readonly string[];
  onProgress?: (progress: SpriteLoadProgress) => void;
  resolution?: SpriteResolution;
}
export interface SpriteLoadEntry {
  id: string; character: ManifestChar; attachment: boolean;
  animations: Record<string, ManifestAnimation>;
}
/** Scope image decoding, not artwork or identity. Full-roster loading remains the default. */
export function planSpriteLoad(manifest: SpriteManifest, options: SpriteLoadOptions = {}): SpriteLoadEntry[] {
  if (!manifest.characters || !Object.keys(manifest.characters).length) throw new Error('Empty sprite manifest');
  const entries: SpriteLoadEntry[] = [], attachments = new Set<string>();
  const addDependencies = (c: ManifestChar) => {
    const add = (id: string) => attachments.add(c.attachmentAliases?.[id] ?? id);
    Object.values(c.attachmentAliases ?? {}).forEach(id => attachments.add(id));
    c.equipmentLayers?.forEach(layer => add(layer.id));
    if (c.jointAttachment) add(c.jointAttachment);
    Object.values(c.jointLoadouts ?? {}).forEach(layers => layers.forEach(layer => add(layer.id)));
  };
  for (const id of new Set(options.characters ?? Object.keys(manifest.characters))) {
    const c = manifest.characters[id];
    if (!c) throw new Error('Missing required character sprite: ' + id);
    let animations = c.animations;
    if (options.animations) {
      const names = new Set(options.animations.map(name => resolveAnim(n => !!c.animations[n], name, c.animationAliases)).filter(Boolean));
      animations = Object.fromEntries(Object.entries(c.animations).filter(([name]) => names.has(name)));
      if (!Object.keys(animations).length) throw new Error(id + ': empty scene animation scope');
    }
    entries.push({ id, character: c, attachment: false, animations });
    if(options.characters)addDependencies(c);
  }
  if (!options.characters) Object.keys(manifest.attachments ?? {}).forEach(id => attachments.add(id));
  options.attachments?.forEach(id => attachments.add(id));
  // Set iteration includes recursively discovered dependencies exactly once.
  for (const id of attachments) {
    const c = manifest.attachments?.[id];
    if (!c) throw new Error('Missing sprite attachment: ' + id);
    entries.push({ id, character: c, attachment: true, animations: c.animations });
    if(options.characters)addDependencies(c);
  }
  return entries;
}
export interface AnimSheet extends LocomotionMetadata {
  tex: WebGLTexture; img?: HTMLImageElement; frames: number; fps: number; loop: boolean;
  rows: number; fw: number; fh: number; w: number; h: number;
  sourceRow?: number; sourceColumn?: number; frameRects?: FrameRect[][]; hitFrame?: number; mirrorFacing?: boolean;
  pivot?: [number, number]; worldHeight?: number;
  anchors?: Record<string, SpriteAnchorTrack>; grip?: SpriteGrip; grips?: SpriteGrip[][];
  recolorMask?: HTMLImageElement;
  directionOrder?: readonly string[];
  /** Virtual source coordinates stay unchanged at lower texture resolution. */
  baseLevelOnly?: boolean;
}
export interface CharSprites extends LocomotionMetadata, EquipmentMetadata {
  id: string; anims: Map<string, AnimSheet>; aliases: Record<string, string>; pivot: [number, number];
  worldHeight: number; worldWidth?: number; aspect: number; mirror: boolean; order: readonly string[]; unarmed: boolean; procedural: false;
  weaponAnchor?: [number, number]; fullFrame?: boolean; attachmentAliases?: Record<string, string>;
}
export interface SpritePoseOptions {
  phase?: number; token?: string; speed?: number; height?: number; unarmed?: boolean;
  recolor?: (pixels: Uint8Array) => void; skin?: string; attachment?: string;
  cameraFade?: boolean; freeze?: boolean; trail?: boolean;
  /** Supporting surface height; excludes jumping/bobbing from gait distance. */
  groundY?: number;
  /** Explicit slots override identity defaults; attachment replaces the weapon slot. */
  layers?: SpriteLayerOptions[];
}
export interface SpriteDraw {
  entity: number; id: string; anim: string; sheet: AnimSheet; character: CharSprites; frame: number;
  yaw: number; x: number; y: number; z: number; tint: number[]; flash: number; scale: number;
  emissive: number; cameraFade: boolean; directions: Map<string, number>; attachmentTo?: SpriteDraw;
  jointTo?: SpriteDraw; layer?: SpriteLayerOptions;
  /** One actor-wide presentation transform, shared by equipment and cameras. */
  motionPose?: SpriteMotionPose;
}
interface SpriteFacing {
  dir: number; count: number; row: number; flip: boolean;
}
interface PreparedPose {
  name: string; layers: SpriteLayerOptions[]; canonical?: AnimSheet;
  overlays: { layer: SpriteLayerOptions; attachment: CharSprites; clip: string; sheet: AnimSheet }[];
}
type SpriteViewJob =
  | { draw: SpriteDraw; facing?: SpriteFacing; anchor?: undefined }
  | { draw: SpriteDraw; facing?: undefined; anchor: SpriteAnchor; depth: number; bodyFacing: SpriteFacing };
interface Motion {
  id: string; anim: string; action: string; token: string; time: number; frame: number; seen: number;
  directions: Map<string, number>; trail?: { p: number[]; time: number }[];
  x: number; y: number; z: number; gait: number; gaitDirection: 1 | -1; walking: boolean;
  contacts: readonly number[];
  posePhase?: number;
  presentation?: SpriteMotionState;
}
export interface SpriteSink {
  spriteVisible?(x:number,y:number,z:number,w:number,h:number,pivotX:number,pivotY:number,rotation:number):boolean;
  sprite(tex: WebGLTexture, x: number, y: number, z: number, w: number, h: number,
    u0: number, v0: number, u1: number, v1: number, r: number, g: number, b: number,
    a: number, flash: number, pivotY: number, emis?: number, pivotX?: number, rotation?: number): void;
}
function spriteMetrics(c: CharSprites, s: AnimSheet) {
  return { pivot:s.pivot ?? c.pivot, worldHeight:s.worldHeight ?? c.worldHeight };
}
function validGrip(a: SpriteGrip) {
  return !!a && typeof a==='object' && [a.x,a.y].every(v=>Number.isFinite(v)&&v>=0&&v<=1)
    && (a.rotation===undefined || Number.isFinite(a.rotation));
}
function validAnchor(a: SpriteAnchor | null) {
  return a===null || validGrip(a) && (a.behind===undefined || typeof a.behind==='boolean')
    && (a.scale===undefined || Number.isFinite(a.scale)&&a.scale>0);
}
function validateLayer(id: string, layer: SpriteLayerOptions) {
  if(!layer || typeof layer.id!=='string' || !layer.id || typeof layer.slot!=='string' || !layer.slot
    || layer.kind!==undefined && !['weapon','accessory'].includes(layer.kind)
    || layer.animation!==undefined && (typeof layer.animation!=='string' || !layer.animation)
    || layer.stowedSlot!==undefined && (typeof layer.stowedSlot!=='string' || !layer.stowedSlot)
    || layer.hideAnimations!==undefined && (!Array.isArray(layer.hideAnimations)
      || layer.hideAnimations.some(name=>typeof name!=='string'||!name))
    || layer.scale!==undefined && !(Number.isFinite(layer.scale)&&layer.scale>0)
    || layer.showWhenUnarmed!==undefined && typeof layer.showWhenUnarmed!=='boolean'
    || layer.tint!==undefined && (!Array.isArray(layer.tint) || layer.tint.length!==4
      || !layer.tint.every(v=>Number.isFinite(v)&&v>=0) || layer.tint[3]>1))
    throw new Error(id+': invalid sprite equipment layer');
}
function validateEquipment(id: string, c: ManifestChar) {
  if(c.jointLayer!==undefined && typeof c.jointLayer!=='boolean' || c.jointLayer && c.fullFrame
    || c.grip!==undefined && !validGrip(c.grip))throw new Error(id+': invalid joint layer metadata');
  if(c.jointAttachment!==undefined && (typeof c.jointAttachment!=='string' || !c.jointAttachment)
    || c.attachmentFamily!==undefined && (typeof c.attachmentFamily!=='string' || !c.attachmentFamily))throw new Error(id+': invalid joint attachment/family');
  if(c.pairable!==undefined && typeof c.pairable!=='boolean')throw new Error(id+': invalid pairable equipment metadata');
  if(c.jointLoadouts!==undefined) {
    if(!c.jointLoadouts || typeof c.jointLoadouts!=='object' || Array.isArray(c.jointLoadouts))throw new Error(id+': invalid joint loadouts');
    for(const [attachment,layers] of Object.entries(c.jointLoadouts)) {
      if(!attachment || !Array.isArray(layers) || !layers.length)throw new Error(id+': invalid joint loadout');
      const slots=new Set<string>();
      for(const layer of layers) {
        validateLayer(id,layer);
        if(layer.kind==='accessory' || slots.has(layer.slot))throw new Error(id+': invalid weapon loadout slot');slots.add(layer.slot);
      }
    }
  }
  if(c.jointAnimations!==undefined) {
    if(!c.jointAnimations || typeof c.jointAnimations!=='object' || Array.isArray(c.jointAnimations))throw new Error(id+': invalid joint animations');
    for(const [family,actions] of Object.entries(c.jointAnimations)) {
      if(!family || !actions || typeof actions!=='object' || Array.isArray(actions))throw new Error(id+': invalid joint animation family');
      for(const [action,clip] of Object.entries(actions))
        if(!action || typeof clip!=='string' || !clip || /(?:_equipped|_weapon_.+)$/.test(clip))throw new Error(id+': invalid painted joint animation '+family+'/'+action);
    }
  }
  if(c.equipmentSlots!==undefined) {
    if(!c.equipmentSlots || typeof c.equipmentSlots!=='object' || Array.isArray(c.equipmentSlots))throw new Error(id+': invalid equipment slots');
    for(const [slot,a] of Object.entries(c.equipmentSlots))
      if(!slot || (Array.isArray(a)?![1,5,8,16,32].includes(a.length)||a.length===5&&!c.mirror||!a.every(validAnchor):!a||!validAnchor(a)))throw new Error(id+': invalid equipment slot '+slot);
  }
  if(c.equipmentLayers!==undefined) {
    if(!Array.isArray(c.equipmentLayers))throw new Error(id+': invalid equipment layers');
    const slots=new Set<string>();
    for(const layer of c.equipmentLayers) {validateLayer(id,layer);if(slots.has(layer.slot))throw new Error(id+': duplicate equipment slot '+layer.slot);slots.add(layer.slot);}
  }
}
function validateLocomotion(id: string, meta: LocomotionMetadata) {
  if (meta.strideLength !== undefined && !(Number.isFinite(meta.strideLength) && meta.strideLength > 0)
    || meta.footContacts !== undefined && (!Array.isArray(meta.footContacts) || !meta.footContacts.length
      || meta.footContacts.some(p => !Number.isFinite(p) || p < 0 || p >= 1)
      || new Set(meta.footContacts).size !== meta.footContacts.length))
    throw new Error(id + ': invalid sprite locomotion metadata');
}
const cycle = (phase: number) => ((phase % 1) + 1) % 1;
function plantedPhase(phase: number, contacts: readonly number[]) {
  return contacts.reduce((best, contact) =>
    Math.abs(cycle(contact - phase + .5) - .5) < Math.abs(cycle(best - phase + .5) - .5) ? contact : best);
}
// Equivalent legacy combat clips can share art. Movement/death/story actions
// require authored sheets, and identity resolution is always exact.
const COMBAT_ALIASES: Record<string, readonly string[]> = {
  light2: ['light1'], light3: ['light1'], light4: ['light1'], light5: ['light1'],
  light1: ['attack'], attack: ['light1'], finisher: ['heavy'], ready: ['idle'],
  shoot: ['ranged'], ranged: ['cast'], cast: ['ranged'], aim: ['ranged', 'cast', 'attack'],
  charge: ['cast', 'heavy'], font: ['cast', 'ranged'], ability1: ['cast', 'ranged'], ability2: ['cast', 'ranged'], ultimate: ['cast', 'heavy'],
  parry: ['block'], downed: ['hit'], knockback: ['hit'],
};
const STORY_ACTIONS = new Set(['talk','interact','repair','reach','swim','roll','cough','pour','offer',
  'apple','knead','measure','ladle','write','injured','sit','mourn','direct','gate_lift']);
const COMBAT_ACTION = /^(light[1-5]|attack|heavy|cast|ranged|shoot|reload|charge|font|ability[12]|ultimate|finisher|block|parry|aim)$/;
// Free the palms for the shoulder roll; pose-specific stow tracks keep the
// selected weapon on the same painted body rather than in a floating fist.
const STOWED_ACTION = /^(idle|ready|run|walk|dodge)$/;
export function resolveAnim(have: (n: string) => boolean, name: string, aliases: Record<string, string> = {}): string {
  const explicit = (n: string, seen = new Set<string>()): string => {
    if (seen.has(n)) throw new Error('Cyclic sprite animation alias: ' + n);
    seen.add(n);
    if (aliases[n] !== undefined) {
      const target = aliases[n];
      if (STORY_ACTIONS.has(name.replace(/_unarmed$/, '')) && COMBAT_ACTION.test(target.replace(/_(unarmed|weapon_.+)$/, '')))
        throw new Error('Story gesture cannot alias a combat animation: ' + name + ' -> ' + target);
      return explicit(target, seen);
    }
    return have(n) ? n : '';
  };
  const exact = explicit(name);
  if (exact || aliases[name] !== undefined) return exact;
  for (const other of COMBAT_ALIASES[name] ?? []) { const found = explicit(other); if (found) return found; }
  return '';
}
/** Simulation contact .38–.48 maps onto the sheet's actual hit frame. */
export function spriteFrame(s: Pick<AnimSheet, 'frames'|'fps'|'loop'|'hitFrame'>, time: number, phase?: number, contact = false) {
  if (phase !== undefined) {
    const p = Math.max(0, Math.min(1, phase));
    if (contact && s.hitFrame !== undefined) {
      const hit = s.hitFrame, end = Math.min(s.frames - 1, hit + 1);
      const f = p < .38 ? p / .38 * hit : p < .48 ? hit + (p - .38) / .1 * (end - hit) : end + (p - .48) / .52 * (s.frames - 1 - end);
      return Math.min(s.frames - 1, Math.floor(f + 1e-7));
    }
    return Math.min(s.frames - 1, Math.floor(p * s.frames));
  }
  const f = Math.floor(Math.max(0, time) * s.fps + 1e-7);
  return s.loop ? f % s.frames : Math.min(s.frames - 1, f);
}
export function frameUV(s: AnimSheet, t: number, dirIdx: number, order: readonly string[], mirror: boolean, frame = spriteFrame(s,t), indexCount = 8): [number,number,number,number] {
  const [row, rowFlip] = rowFor(dirIdx, s.directionOrder ?? order, mirror, s.rows,indexCount);
  return sampledUV(s,row,frame,rowFlip || singleFrameFlip(s,dirIdx));
}
function singleFrameFlip(s: AnimSheet,dir: number) {
  return s.rows===1 && !!s.mirrorFacing && (dir===5 || dir===6 || dir===7);
}
function sampledUV(s: AnimSheet,row: number,frame: number,flip: boolean): [number,number,number,number] {
  const rect=s.frameRects?.[row]?.[frame];
  const x=rect?rect[0]:((s.sourceColumn ?? 0)+frame)*s.fw,y=rect?rect[1]:((s.sourceRow ?? 0)+row)*s.fh;
  const u0=x/s.w,u1=(x+(rect?rect[2]:s.fw))/s.w,v0=y/s.h,v1=(y+(rect?rect[3]:s.fh))/s.h;
  return flip ? [u1,v0,u0,v1] : [u0,v0,u1,v1];
}
export function validateSheet(id: string, a: ManifestAnimation, c: ManifestChar, w: number, h: number) {
  validateLocomotion(id, a);
  const fw=a.frameWidth ?? c.frameWidth, fh=a.frameHeight ?? c.frameHeight, rows=a.rows ?? a.directions ?? 8;
  const sr=a.sourceRow ?? a.rowOffset ?? 0, sc=a.sourceColumn ?? a.columnOffset ?? 0;
  if(a.grip!==undefined && !validGrip(a.grip))throw new Error(id+': invalid sprite grip');
  if(a.anchors!==undefined && (!a.anchors || typeof a.anchors!=='object' || Array.isArray(a.anchors)))throw new Error(id+': invalid sprite anchors');
  for(const [slot,track] of Object.entries(a.anchors ?? {}))
    if(!slot || !Array.isArray(track) || track.length!==rows || track.some(row=>!Array.isArray(row)||row.length!==a.frames||!row.every(validAnchor)))
      throw new Error(id+': invalid sprite anchor track '+slot);
  if(a.grips!==undefined && (!Array.isArray(a.grips) || a.grips.length!==rows
    || a.grips.some(row=>!Array.isArray(row)||row.length!==a.frames||!row.every(validGrip))))throw new Error(id+': invalid sprite grip track');
  if(a.recolorMask!==undefined && (typeof a.recolorMask!=='string' || !a.recolorMask))throw new Error(id+': invalid sprite recolor mask');
  if (![fw,fh,a.frames,rows].every(n=>Number.isInteger(n)&&n>0) || ![sr,sc].every(n=>Number.isInteger(n)&&n>=0)
    || !(a.fps===undefined || Number.isFinite(a.fps)&&a.fps>0)
    || a.hitFrame!==undefined && (!Number.isInteger(a.hitFrame)||a.hitFrame<0||a.hitFrame>=a.frames))
    throw new Error(id+': invalid sprite frame metadata');
  if (a.pivot!==undefined && (!Array.isArray(a.pivot) || a.pivot.length!==2 || !a.pivot.every(n=>Number.isFinite(n)&&n>=0&&n<=1))
    || a.worldHeight!==undefined && !(Number.isFinite(a.worldHeight)&&a.worldHeight>0))
    throw new Error(id+': invalid sprite animation size/pivot');
  if (rows!==1 && !([8,16,32].includes(rows) && (!c.mirror || rows===8) || c.mirror&&rows===5)) throw new Error(id+': expected 1, 8, 16, 32 or mirrored 5 directions');
  if (a.frameRects) {
    if (a.frameRects.length!==rows || a.frameRects.some(r=>r.length!==a.frames)) throw new Error(id+': incomplete frameRects');
    for (const row of a.frameRects) for (const r of row)
      if (r.length!==4 || !r.every(Number.isFinite) || r[0]<0 || r[1]<0 || r[2]<=0 || r[3]<=0 || r[0]+r[2]>w || r[1]+r[3]>h)
        throw new Error(id+': frame rectangle outside atlas');
  } else if ((sc+a.frames)*fw>w || (sr+rows)*fh>h) throw new Error(id+': frame grid outside atlas');
  const order:readonly string[]=a.directionOrder ?? c.directionOrder ?? directionOrder(viewCount(rows));
  const dirs=directionOrder(viewCount(rows));
  if (rows>1 && (new Set(order).size!==order.length || dirs.some((d,i)=>rowFor(i,order,!!c.mirror,rows,dirs.length)[0]>=rows || !order.includes(c.mirror&&['NE','E','SE'].includes(d)?({NE:'NW',E:'W',SE:'SW'} as Record<string,string>)[d]:d))))
    throw new Error(id+': incomplete directionOrder');
  return {fw,fh,rows,sourceRow:sr,sourceColumn:sc,pivot:a.pivot,worldHeight:a.worldHeight,strideLength:a.strideLength,footContacts:a.footContacts,
    anchors:a.anchors,grip:a.grip,grips:a.grips,directionOrder:order};
}
// Palette/source metadata retained for archive tools; never creates runtime art.
export interface Look { body: string; accent: string; skin: string; kind: 'hero' | 'orc' | 'robe' | 'hound' | 'masked' | 'boss'; weapon: 'maul' | 'sword' | 'flame' | 'rapier' | 'short' | 'spear' | 'shield' | 'bow' | 'staff' | 'hook' | 'chain' | 'beads' | 'none' | 'knives' | 'oil'; scale: number; glow?: string; hair?: string }
export const LOOKS: Record<string, Look> = {
  christian: { body: '#7a4428', accent: '#c9792e', skin: '#d9a77f', kind: 'hero', weapon: 'flame', scale: 1, hair: '#2a1a10', glow: 'rgba(255,140,40,0.6)' },
  wayward: { body: '#2f4aa8', accent: '#b8202a', skin: '#e0b48e', kind: 'hero', weapon: 'rapier', scale: 1, hair: '#6b4a2a' },
  bard: { body: '#5a2a66', accent: '#9ac8ff', skin: '#e0b48e', kind: 'hero', weapon: 'sword', scale: 1, hair: '#c9c2b0', glow: 'rgba(140,190,255,0.55)' },
  aseel: { body: '#4a3a5e', accent: '#b98aff', skin: '#c48a64', kind: 'hero', weapon: 'short', scale: 0.98, hair: '#1a1210', glow: 'rgba(200,200,230,0.5)' },
  kayfa: { body: '#5e5232', accent: '#9ad8ff', skin: '#b07850', kind: 'hero', weapon: 'staff', scale: 1, hair: '#2a2a2a', glow: 'rgba(150,215,255,0.6)' },
  stone: { body: '#3e4250', accent: '#4a7aff', skin: '#d8b090', kind: 'hero', weapon: 'sword', scale: 0.97, hair: '#d8d8d8', glow: 'rgba(70,120,255,0.6)' },
  amara: { body: '#1f1f26', accent: '#8a8a9a', skin: '#a8724e', kind: 'hero', weapon: 'knives', scale: 0.95, hair: '#0e0c0c' },
  walter: { body: '#2c3440', accent: '#c89aff', skin: '#e2bc98', kind: 'hero', weapon: 'short', scale: 1, hair: '#5a4632', glow: 'rgba(200,150,255,0.5)' },
  edmund: { body: '#4a3e34', accent: '#d9a040', skin: '#d6a27c', kind: 'hero', weapon: 'maul', scale: 1.05, hair: '#5a5550' },
  natalie: { body: '#3b4a5e', accent: '#e06a2a', skin: '#efc6a6', kind: 'hero', weapon: 'short', scale: 0.95, hair: '#b2421c', glow: 'rgba(90,160,255,0.7)' },
  // Mission 01 palette bible retained for offline archive tools only. Runtime
  // identity art always comes from that identity's validated manifest sheets.
  thomas: { body: '#40352e', accent: '#76604a', skin: '#d5a37f', kind: 'hero', weapon: 'none', scale: 0.98, hair: '#68452f' },
  king_charles: { body: '#263b2c', accent: '#c5a45a', skin: '#d5ad8a', kind: 'hero', weapon: 'none', scale: 1.02, hair: '#ded4bd' },
  egyptian_queen: { body: '#e0d2aa', accent: '#398aa0', skin: '#9c6044', kind: 'hero', weapon: 'none', scale: 0.96, hair: '#191313' },
  arabian_king: { body: '#d7c59f', accent: '#40578d', skin: '#aa7657', kind: 'hero', weapon: 'none', scale: 1, hair: '#27201b' },
  english_lord: { body: '#454047', accent: '#7b2636', skin: '#d7ab89', kind: 'hero', weapon: 'none', scale: 1.02, hair: '#30231e' },
  councilor: { body: '#766d59', accent: '#c4b58d', skin: '#d5b193', kind: 'robe', weapon: 'staff', scale: 0.98, hair: '#b9b2a3' },
  tomas: { body: '#55504a', accent: '#827264', skin: '#b98767', kind: 'hero', weapon: 'none', scale: 1.04, hair: '#554538' },
  dominion_guard: { body: '#191a1d', accent: '#9c2022', skin: '#353033', kind: 'masked', weapon: 'spear', scale: 1.06 },
  magisterium_priest: { body: '#29232a', accent: '#8e2027', skin: '#d1a084', kind: 'robe', weapon: 'none', scale: 1, hair: '#352a25' },
  basement_machinist: { body: '#34485a', accent: '#b08a4a', skin: '#68442e', kind: 'hero', weapon: 'none', scale: 1.02, hair: '#181514' },
  basement_elder: { body: '#665044', accent: '#a35f41', skin: '#ad785d', kind: 'hero', weapon: 'none', scale: 0.96, hair: '#d4c8b1' },
  basement_youth: { body: '#355453', accent: '#5c8f87', skin: '#bd8e70', kind: 'hero', weapon: 'none', scale: 0.9, hair: '#211b19' },
  basement_friend: { body: '#55513c', accent: '#96804e', skin: '#c39371', kind: 'hero', weapon: 'none', scale: 0.98, hair: '#211916' },
  teacher: { body: '#ddd3bd', accent: '#a99875', skin: '#c89b7e', kind: 'hero', weapon: 'none', scale: 1.03, hair: '#30251f', glow: 'rgba(245,225,175,0.45)' },
  disciple_peter: { body: '#46535a', accent: '#82715a', skin: '#a87456', kind: 'hero', weapon: 'none', scale: 1.02, hair: '#30231d' },
  disciple_john: { body: '#66705c', accent: '#c2ad86', skin: '#c59170', kind: 'hero', weapon: 'none', scale: 0.96, hair: '#211a17' },
  disciple_andrew: { body: '#73513e', accent: '#59604b', skin: '#b98261', kind: 'hero', weapon: 'none', scale: 1.01, hair: '#463126' },
  disciple_james: { body: '#66583e', accent: '#9c7745', skin: '#bf8c69', kind: 'hero', weapon: 'none', scale: 1.0, hair: '#2f221b' },
  disciple_philip: { body: '#aa9975', accent: '#465d70', skin: '#ad795a', kind: 'hero', weapon: 'none', scale: 0.98, hair: '#392820' },
  disciple_matthew: { body: '#57434f', accent: '#a27e58', skin: '#b77d5e', kind: 'hero', weapon: 'none', scale: 1.0, hair: '#2b211e' },
  disciple_thomas: { body: '#394f50', accent: '#798078', skin: '#9c6c52', kind: 'hero', weapon: 'none', scale: 0.99, hair: '#211a17' },
  disciple_mary: { body: '#675044', accent: '#844b4d', skin: '#d0a083', kind: 'hero', weapon: 'none', scale: 0.96, hair: '#59362c' },
  dream_crowd_1: { body: '#777064', accent: '#b0a78f', skin: '#c59b7d', kind: 'hero', weapon: 'none', scale: 0.94, hair: '#42342b' },
  dream_crowd_2: { body: '#515a58', accent: '#908c75', skin: '#9e6d50', kind: 'hero', weapon: 'none', scale: 0.95, hair: '#211917' },
  dream_crowd_3: { body: '#6b5144', accent: '#b69461', skin: '#d1a27f', kind: 'hero', weapon: 'none', scale: 0.96, hair: '#504033' },
  dream_crowd_4: { body: '#76614f', accent: '#9b815f', skin: '#d5a280', kind: 'hero', weapon: 'none', scale: 0.95, hair: '#49392d' },
  dream_crowd_5: { body: '#59534b', accent: '#88745b', skin: '#c99876', kind: 'hero', weapon: 'none', scale: 0.95, hair: '#41352c' },
  tavern_drunk: { body: '#684332', accent: '#9a612f', skin: '#c78667', kind: 'hero', weapon: 'none', scale: 1.02, hair: '#4c3026' },
  tavern_watchman: { body: '#344337', accent: '#8d7953', skin: '#cea27f', kind: 'hero', weapon: 'spear', scale: 1.02, hair: '#3e3027' },
  tavern_seamstress: { body: '#665a45', accent: '#a38c68', skin: '#d8ad8e', kind: 'hero', weapon: 'none', scale: 0.95, hair: '#5b4436' },
  merchant: { body: '#54464d', accent: '#a48958', skin: '#c99d79', kind: 'hero', weapon: 'none', scale: 1.0, hair: '#40352d' },
  lothen: { body: '#421a1c', accent: '#ff493d', skin: '#19151a', kind: 'masked', weapon: 'none', scale: 0.62, glow: 'rgba(255,36,24,0.8)' },
  orc_grunt: { body: '#5b6430', accent: '#8a4a22', skin: '#6f7a3a', kind: 'orc', weapon: 'sword', scale: 1.05 },
  orc_spearman: { body: '#4f5a2b', accent: '#9a9a9e', skin: '#677236', kind: 'orc', weapon: 'spear', scale: 1.05 },
  orc_shieldbearer: { body: '#4a5228', accent: '#7a5532', skin: '#646e33', kind: 'orc', weapon: 'shield', scale: 1.12 },
  orc_archer: { body: '#6a6a3a', accent: '#2a201a', skin: '#707b3b', kind: 'orc', weapon: 'bow', scale: 1.0 },
  cultist_invoker: { body: '#8a1414', accent: '#2a0606', skin: '#d7a184', kind: 'robe', weapon: 'staff', scale: 1, glow: 'rgba(160,20,120,0.6)' },
  masked_servant: { body: '#141418', accent: '#b8853a', skin: '#222', kind: 'masked', weapon: 'knives', scale: 1.05 },
  gray_hound: { body: '#6e7078', accent: '#a02020', skin: '#6e7078', kind: 'hound', weapon: 'none', scale: 1 },
  borrowed_courier: { body: '#9a1818', accent: '#111', skin: '#9aa08a', kind: 'hero', weapon: 'oil', scale: 1 },
  hooded_servant: { body: '#19171c', accent: '#7a777e', skin: '#111', kind: 'robe', weapon: 'sword', scale: 1 },
  hook_blade: { body: '#121014', accent: '#b4b8c2', skin: '#111', kind: 'robe', weapon: 'hook', scale: 1.15 },
  shadow_binder: { body: '#1c1824', accent: '#5a3a8a', skin: '#111', kind: 'robe', weapon: 'chain', scale: 1, glow: 'rgba(90,50,160,0.6)' },
  bead_thrower: { body: '#231e18', accent: '#d8b04a', skin: '#111', kind: 'robe', weapon: 'beads', scale: 0.98 },
  masked_eight: { body: '#141016', accent: '#d9c8a0', skin: '#111', kind: 'boss', weapon: 'knives', scale: 1.1 },
};

export const DEFAULT_WORLD_H: Record<string, number> = {christian:2.2,wayward:2.2,natalie:2.2,edmund:2.25,bard:2.2,aseel:2.15,kayfa:2.2,stone:2.15,amara:2.1,walter:2.2,gray_hound:1.4,masked_eight:2.5,masked_servant:2.3,hooded_servant:2.3,hook_blade:2.6,shadow_binder:2.3,bead_thrower:2.3};
interface SpriteImageAsset {
  img: HTMLImageElement; sourceWidth: number; sourceHeight: number; baseLevelOnly: boolean;
  texture: ()=>WebGLTexture;
}
export class SpriteLibrary {
  chars=new Map<string,CharSprites>(); attachments=new Map<string,CharSprites>();
  /** Per-match cumulative work, including both eyes when playing co-op. */
  readonly stats={textureUploads:0,warmUploads:0,warmBytes:0,intermissionUploads:0,intermissionBytes:0,submitted:0,culled:0,poseHits:0};
  private warmed=false;
  private readonly uploaded = new WeakSet<object>();
  private readonly upcoming: AnimSheet[] = [];
  private decoding?: { sheet: AnimSheet; img: HTMLImageElement; bytes: number; ready: boolean };
  private readonly poses=new WeakMap<CharSprites,Map<string,PreparedPose>>();
  ready=false; manifestLoaded=false; errors:string[]=[]; draws:SpriteDraw[]=[];
  trails:{a:number[];b:number[];alpha:number}[]=[];
  private readonly jointChildren = new Map<SpriteDraw, SpriteDraw[]>();
  private motions=new Map<number,Motion>(); private clock?:number; private dt=0; private motionDt=0; private serial=0;
  private disposed=false; private textures=new Set<WebGLTexture>();
  private loadAbort=new AbortController(); private pendingImages=new Set<HTMLImageElement>();
  progress: SpriteLoadProgress={loaded:0,total:0};
  resolution: SpriteResolution='original'; resolutionError='';
  private desiredResolution: SpriteResolution='original'; private resolutionSerial=0;
  private imageAssets=new Map<string,SpriteImageAsset>(); private imageBase?: URL;
  private manifestText=''; private resolutionIndex?: Promise<SpriteResolutionIndex>;
  private outfitVariants=new Map<string,{owner:string;seen:number;textures:Set<WebGLTexture>}>();
  constructor(private makeTex:(src:TexImageSource,baseLevelOnly?:boolean)=>WebGLTexture, private deleteTex:(tex:WebGLTexture)=>void=()=>{}) {}
  private lazyTexture(source:()=>TexImageSource,baseLevelOnly:()=>boolean=()=>false,owned?:Set<WebGLTexture>) {
    let tex:WebGLTexture|undefined;
    return ()=>{
      if(this.disposed)throw new Error('Sprite library disposed');
      if(!tex) {const pixels=source();tex=this.makeTex(pixels,baseLevelOnly());this.uploaded.add(pixels);this.stats.textureUploads++;this.textures.add(tex);owned?.add(tex);}
      return tex;
    };
  }
  private async decodeImage(src: string) {
    const img=new Image();this.pendingImages.add(img);img.src=src;
    try {await img.decode();} finally {this.pendingImages.delete(img);}
    if(this.disposed)throw new Error('Sprite load cancelled');
    return img;
  }
  private async detailIndex() {
    if(!this.imageBase)throw new Error('Sprite manifest has not loaded');
    if(!this.resolutionIndex) {
      this.resolutionIndex=(async()=>{
        const response=await fetch(new URL('resolution/index.json',this.imageBase),{cache:'no-cache',signal:this.loadAbort.signal});
        if(!response.ok)throw new Error('Sprite resolution index: HTTP '+response.status);
        const index=validateSpriteResolutionIndex(await response.json());
        // Bind variants to the exact manifest and sidecar, including equipment
        // registration. Never load an unrelated/stale image as a lower setting.
        const sha=async(value:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))).map(v=>v.toString(16).padStart(2,'0')).join('');
        validateSpriteResolutionIndex(index,await sha(this.manifestText));
        if(await sha(spriteResolutionIndexPayload(index))!==index.indexSha256)throw new Error('Sprite resolution index checksum mismatch');
        return index;
      })();
    }
    return this.resolutionIndex;
  }
  /** Swap all active source images transactionally; keep gait, poses, cameras
   * and the previous textures alive until the requested level is complete. */
  async setResolution(level: SpriteResolution) {
    if(!['lowest','low','original'].includes(level))throw new Error('Invalid sprite resolution: '+level);
    if(this.disposed || this.desiredResolution===level)return;
    this.desiredResolution=level;
    if(!this.ready)return;
    const serial=++this.resolutionSerial;
    if(this.resolution===level)return;
    try {
      const index=await this.detailIndex(),entries=[...this.imageAssets.entries()],staged=new Map<string,HTMLImageElement>();
      let cursor=0;
      await Promise.all(Array.from({length:4},async()=>{
        while(cursor<entries.length && !this.disposed && serial===this.resolutionSerial) {
          const [path]=entries[cursor++],variant=resolveSpriteResolution(index,path,level);
          const img=await this.decodeImage(new URL(variant.image,this.imageBase).href);
          validateSpriteResolutionImage(variant,img.naturalWidth ?? img.width,img.naturalHeight ?? img.height);
          staged.set(path,img);
        }
      }));
      if(this.disposed || serial!==this.resolutionSerial)return;
      for(const [path,asset] of entries) {
        asset.img=staged.get(path)!;asset.baseLevelOnly=level!=='original';
        asset.texture=this.lazyTexture(()=>asset.img,()=>asset.baseLevelOnly);
      }
      // Skin textures are derived from their current body/mask image. Clearing
      // only cached skins cannot change ownership, chosen skin or actor identity.
      for(const id of this.chars.keys())if(id.includes('@'))this.chars.delete(id);
      this.outfitVariants.clear();
      for(const tex of this.textures)this.deleteTex(tex);this.textures.clear();
      this.cancelUpcoming();
      this.resolution=level;this.resolutionError='';
    } catch(error) {
      if(this.disposed || serial!==this.resolutionSerial)return;
      // Stop sibling workers from decoding the rest of a failed staging set.
      // Permit retry even when it was the shared resolution index that failed.
      this.resolutionSerial++;
      this.resolutionIndex=undefined;
      this.resolutionError=String(error);this.desiredResolution=this.resolution;
      throw error;
    }
  }
  async load(url='./sprites/manifest.json', required:readonly string[]=[], options:SpriteLoadOptions={}) {
    const images=new Map<string,Promise<SpriteImageAsset>>();
    try {
      if(this.disposed)return;
      const response=await fetch(url,{cache:'no-cache',signal:this.loadAbort.signal});
      if(this.disposed)return;
      if(!response.ok) throw new Error('Sprite manifest: HTTP '+response.status);
      // Existing test fixtures can provide JSON directly. Production binds the
      // original text bytes (including formatting) to the packed sidecar hash.
      this.manifestText=typeof response.text==='function'?await response.text():JSON.stringify(await response.json());
      const manifest=JSON.parse(this.manifestText) as SpriteManifest;
      if(this.disposed)return;
      const base=new URL('.',new URL(url,globalThis.location?.href ?? 'http://localhost/'));
      this.imageBase=base;const level=options.resolution ?? this.desiredResolution;
      this.desiredResolution=level;
      const index=level==='original'?undefined:await this.detailIndex();
      const entries=planSpriteLoad(manifest,options);
      for(const id of required)if(!entries.some(entry=>!entry.attachment&&entry.id===id))throw new Error('Missing required character sprite: '+id);
      const paths=new Set(entries.flatMap(entry=>Object.values(entry.animations).flatMap(a=>a.recolorMask?[a.image,a.recolorMask]:[a.image])).map(path=>new URL(path,base).href));
      this.progress={loaded:0,total:paths.size};
      const report=()=>{if(!this.disposed)options.onProgress?.({...this.progress});}; report();
      const imageFor=(path:string)=>{
        const src=new URL(path,base).href;
        let image=images.get(src);
        if(!image) {
          image=(async()=>{
            const variant=index?resolveSpriteResolution(index,path,level):undefined;
            const img=await this.decodeImage(variant?new URL(variant.image,base).href:src);
            if(variant)validateSpriteResolutionImage(variant,img.naturalWidth ?? img.width,img.naturalHeight ?? img.height);
            this.progress.loaded++;report();
            const asset:SpriteImageAsset={img,sourceWidth:variant?.sourceWidth ?? img.width,sourceHeight:variant?.sourceHeight ?? img.height,baseLevelOnly:level!=='original',texture:()=>{throw new Error('Uninitialized sprite texture');}};
            asset.texture=this.lazyTexture(()=>asset.img,()=>asset.baseLevelOnly);this.imageAssets.set(path,asset);
            return asset;
          })();images.set(src,image);
        }
        return image;
      };
      let cursor=0;
      await Promise.all(Array.from({length:4},async()=>{
        while(cursor<entries.length && !this.disposed) {
          const entry=entries[cursor++], {id,character:c}=entry, target=entry.attachment?this.attachments:this.chars;
          try {
            validateLocomotion(id,c);
            validateEquipment(id,c);
            const anims=new Map<string,AnimSheet>();
            for(const [name,a] of Object.entries(entry.animations)) {
              const asset=await imageFor(a.image),layout=validateSheet(id+'/'+name,a,c,asset.sourceWidth,asset.sourceHeight);
              if(this.disposed)return;
              const maskAsset=a.recolorMask?await imageFor(a.recolorMask):undefined;
              if(this.disposed)return;
              if(maskAsset && (maskAsset.sourceWidth!==asset.sourceWidth || maskAsset.sourceHeight!==asset.sourceHeight))throw new Error(id+'/'+name+': recolor mask must match atlas dimensions');
              // Preserve the shared getter: destructuring/spreading asset.tex
              // here would upload the entire roster before its first draw.
              anims.set(name,{get img(){return asset.img;},get recolorMask(){return maskAsset?.img;},get tex(){return asset.texture();},get baseLevelOnly(){return asset.baseLevelOnly;},...layout,frames:a.frames,fps:a.fps ?? 12,loop:a.loop ?? ['idle','run','block'].includes(name),
                w:asset.sourceWidth,h:asset.sourceHeight,frameRects:a.frameRects,hitFrame:a.hitFrame,mirrorFacing:a.mirrorFacing});
            }
            // A scene subset retains the identity's complete alias/family policy;
            // validate its declared targets without decoding unused combat art.
            const declared=(n:string)=>options.animations&&!entry.attachment?!!c.animations[n]:anims.has(n);
            const aliases=c.animationAliases ?? {};
            for(const alias of Object.keys(aliases)) if(!resolveAnim(declared,alias,aliases)) throw new Error(id+': missing alias target for '+alias);
            const legacy=/(?:_equipped|_weapon_.+)$/;
            const paintedAliases=Object.fromEntries(Object.entries(aliases).filter(([key,value])=>!legacy.test(key)&&!legacy.test(value)));
            for(const [family,actions] of Object.entries(c.jointAnimations ?? {}))for(const [action,clip] of Object.entries(actions))
              if(!resolveAnim(n=>declared(n)&&!legacy.test(n),action,clip===action?paintedAliases:{...paintedAliases,[action]:clip}))throw new Error(id+': missing joint animation '+family+'/'+action+' -> '+clip);
            if(!resolveAnim(n=>anims.has(n),'idle',aliases)) throw new Error(id+': missing idle sheet');
            if(c.pivot && (c.pivot.length!==2 || !c.pivot.every(n=>Number.isFinite(n)&&n>=0&&n<=1))
              || c.worldHeight!==undefined && !(Number.isFinite(c.worldHeight)&&c.worldHeight>0)
              || c.worldWidth!==undefined && !(Number.isFinite(c.worldWidth)&&c.worldWidth>0)
              || c.weaponAnchor && (c.weaponAnchor.length!==2 || !c.weaponAnchor.every(n=>Number.isFinite(n)&&n>=0&&n<=1))) throw new Error(id+': invalid sprite size/pivot');
            target.set(id,{id,anims,aliases,pivot:c.pivot ?? [.5,.92],worldHeight:c.worldHeight ?? DEFAULT_WORLD_H[id] ?? 2.3,
              worldWidth:c.worldWidth,aspect:c.frameWidth/c.frameHeight,mirror:!!c.mirror,order:c.directionOrder ?? DIRS,unarmed:!!c.unarmed,procedural:false,
              weaponAnchor:c.weaponAnchor,fullFrame:c.fullFrame,attachmentAliases:c.attachmentAliases,
              strideLength:c.strideLength,footContacts:c.footContacts,equipmentSlots:c.equipmentSlots,equipmentLayers:c.equipmentLayers,
              jointLayer:c.jointLayer,grip:c.grip,jointAttachment:c.jointAttachment,jointAnimations:c.jointAnimations,jointLoadouts:c.jointLoadouts,attachmentFamily:c.attachmentFamily,pairable:c.pairable});
          } catch(error) {if(this.disposed)return;this.errors.push(id+': '+String(error));}
        }
      }));
      if(this.disposed)return;
      for(const c of this.chars.values()) for(const [name,id] of Object.entries(c.attachmentAliases ?? {}))
        if(!this.attachments.has(id)) this.errors.push(c.id+': missing attachment alias '+name+' -> '+id);
      for(const c of this.chars.values()) for(const layer of c.equipmentLayers ?? []) {
        const id=c.attachmentAliases?.[layer.id] ?? layer.id;
        if(!this.attachments.get(id)?.jointLayer)this.errors.push(c.id+': missing joint equipment layer '+id);
      }
      for(const c of this.chars.values())if(c.jointAttachment) {
        const id=c.attachmentAliases?.[c.jointAttachment] ?? c.jointAttachment;
        if(!this.attachments.get(id)?.jointLayer)this.errors.push(c.id+': missing default joint attachment '+id);
      }
      for(const c of this.chars.values())for(const layers of Object.values(c.jointLoadouts ?? {}))for(const layer of layers) {
        const id=c.attachmentAliases?.[layer.id] ?? layer.id;
        if(!this.attachments.get(id)?.jointLayer)this.errors.push(c.id+': missing joint loadout layer '+id);
      }
      for(const id of required) if(!this.chars.has(id)) this.errors.push('Missing required character sprite: '+id);
      if(this.errors.length) throw new Error(this.errors.join('\n'));
      if(!this.disposed) {
        this.resolution=level;this.ready=this.manifestLoaded=true;
        const desired=this.desiredResolution;
        if(desired!==level){this.desiredResolution=level;await this.setResolution(desired);}
      }
    } catch(error) {this.ready=false;if(this.disposed)return;if(!this.errors.length)this.errors.push(String(error));throw error;}
  }
  has(id:string) {return this.chars.has(id);}
  get(id:string):CharSprites {
    const c=this.chars.get(id); if(!c) throw new Error('Missing required character sprite: '+id); return c;
  }
  private layers(c:CharSprites,options:SpritePoseOptions):SpriteLayerOptions[] {
    const layers=new Map<string,SpriteLayerOptions>();
    const add=(layer:SpriteLayerOptions)=>{validateLayer(c.id,layer);layers.set(layer.slot,{...layer,id:c.attachmentAliases?.[layer.id] ?? layer.id});};
    for(const layer of c.equipmentLayers ?? [])add(layer);
    const selected=options.attachment ?? c.jointAttachment;
    if(selected) {
      const id=c.attachmentAliases?.[selected] ?? selected;
      if(this.attachments.get(id)?.jointLayer) {
        const weapon=[...layers.values()].find(layer=>(layer.kind ?? 'weapon')==='weapon');
        const loadout=c.jointLoadouts?.[selected] ?? c.jointLoadouts?.[id];
        if(loadout) {
          for(const [slot,layer] of layers)if((layer.kind ?? 'weapon')==='weapon')layers.delete(slot);
          for(const layer of loadout)add(layer);
        } else add({...weapon,id,slot:weapon?.slot ?? 'weapon',kind:'weapon',stowedSlot:weapon?.stowedSlot ?? (c.jointAttachment?'waist':undefined)});
      }
    }
    if(options.layers!==undefined && !Array.isArray(options.layers))throw new Error(c.id+': invalid pose equipment layers');
    for(const layer of options.layers ?? [])add(layer);
    for(const layer of layers.values())if(!this.attachments.get(layer.id)?.jointLayer)throw new Error('Missing joint equipment layer: '+layer.id);
    if((layers.size || c.jointAttachment) && options.attachment && !options.unarmed
      && !this.attachments.get(c.attachmentAliases?.[options.attachment] ?? options.attachment)?.jointLayer
      && !(options.layers ?? []).some(layer=>(layer.kind ?? 'weapon')==='weapon'))
      throw new Error('Cannot attach a legacy full-frame weapon to a joint-layer body: '+options.attachment);
    return [...layers.values()];
  }
  private familyPose(c:CharSprites,anim:string,options:SpritePoseOptions,layers:SpriteLayerOptions[]) {
    if(options.unarmed || STORY_ACTIONS.has(anim.replace(/_unarmed$/,'')))return;
    const weapon=layers.find(layer=>(layer.kind ?? 'weapon')==='weapon');
    if(!weapon)return;
    const attachment=this.attachments.get(weapon.id)!;
    const actions=c.jointAnimations?.[attachment.attachmentFamily ?? weapon.id];
    const action=[anim,...(COMBAT_ALIASES[anim] ?? [])].find(action=>actions?.[action]);
    return action?{action,clip:actions![action]}:undefined;
  }
  animation(c:CharSprites,anim:string,options:SpritePoseOptions={}) {
    return this.bodyAnimation(c,anim,options,this.layers(c,options));
  }
  private bodyAnimation(c:CharSprites,anim:string,options:SpritePoseOptions,layers:SpriteLayerOptions[]) {
    const have=(n:string)=>c.anims.has(n);
    if(layers.length || c.jointAttachment) {
      // A joint-equipped actor stays on its own painted, weapon-free body.
      // Legacy aliases may still exist during migration, but cannot route
      // this path back into model-derived _equipped/weapon-specific bodies.
      const legacy=/(?:_equipped|_weapon_.+)$/;
      const aliases=Object.fromEntries(Object.entries(c.aliases).filter(([key,target])=>!legacy.test(key)&&!legacy.test(target)));
      const painted=(n:string)=>have(n)&&!legacy.test(n);
      const family=this.familyPose(c,anim,options,layers);
      if(family) {
        // Only the explicit family table opts into new painted variants;
        // never infer a retained model-body variant from its filename.
        const name=resolveAnim(painted,anim,family.clip===anim?aliases:{...aliases,[anim]:family.clip});
        if(!name)throw new Error('Missing painted joint-family body animation: '+c.id+'/'+anim+' -> '+family.clip);
        return name;
      }
      const bare=resolveAnim(painted,anim+'_unarmed',aliases);
      const name=bare || resolveAnim(painted,anim,aliases);
      if(!name)throw new Error('Missing painted joint-layer body animation: '+c.id+'/'+anim);
      return name;
    }
    const weaponClip=!options.unarmed && options.attachment && resolveAnim(have,anim+'_'+options.attachment,c.aliases);
    if(weaponClip)return weaponClip;
    if(options.attachment && !options.unarmed) {
      // Equipment bakes must not replace the peaceful AI idle/run sheets.
      for(const action of [anim,...(COMBAT_ALIASES[anim] ?? [])]) {
        const equipped=resolveAnim(have,action+'_equipped',c.aliases); if(equipped)return equipped;
      }
    }
    if(options.unarmed || options.attachment) {
      const bare=resolveAnim(have,anim+'_unarmed',c.aliases); if(bare)return bare;
      for (const equivalent of COMBAT_ALIASES[anim] ?? []) {
        const clip=resolveAnim(have,equivalent+'_unarmed',c.aliases); if(clip)return clip;
      }
      if(options.unarmed && !c.unarmed && !STORY_ACTIONS.has(anim)) throw new Error('Missing unarmed sprite animation: '+c.id+'/'+anim+'_unarmed');
    }
    const name=resolveAnim(have,anim,c.aliases);
    if(!name)throw new Error('Missing required sprite animation: '+c.id+'/'+anim);
    return name;
  }
  /** Share only immutable, manifest-defined poses. Player loadouts, unarmed
   * scenes and custom layers are resolved from their current options. Frame,
   * motion, hit timing and view-specific facing never enter this cache. */
  private preparePose(c:CharSprites,anim:string,options:SpritePoseOptions):PreparedPose {
    const cacheable=this.manifestLoaded && !options.unarmed && !options.skin
      && options.attachment===undefined && options.layers===undefined;
    let cache=cacheable?this.poses.get(c):undefined;
    const prior=cache?.get(anim);
    if(prior){this.stats.poseHits++;return prior;}
    const layers=this.layers(c,options),name=this.bodyAnimation(c,anim,options,layers);
    const canonical=anim==='run'||anim==='walk'?c.anims.get(resolveAnim(n=>c.anims.has(n),anim,c.aliases)):undefined;
    const overlays:PreparedPose['overlays']=[];
    for(const layer of layers) {
      const weapon=(layer.kind ?? 'weapon')==='weapon';
      if(weapon && (STORY_ACTIONS.has(anim.replace(/_unarmed$/,'')) || STORY_ACTIONS.has(name.replace(/_unarmed$/,'')) || options.unarmed && !layer.showWhenUnarmed)
        || layer.hideAnimations?.some(action=>action===anim || action===name || action===name.replace(/_unarmed$/,'')))continue;
      const attachment=this.attachments.get(layer.id)!;
      const clip=resolveAnim(n=>attachment.anims.has(n),layer.animation ?? anim,attachment.aliases)
        || (!layer.animation?resolveAnim(n=>attachment.anims.has(n),'idle',attachment.aliases):'');
      if(!clip)throw new Error('Missing joint equipment animation: '+layer.id+'/'+(layer.animation ?? anim));
      const posedLayer=weapon && (STOWED_ACTION.test(anim) || STOWED_ACTION.test(name.replace(/_unarmed$/,''))) && layer.stowedSlot?{...layer,slot:layer.stowedSlot}:layer;
      overlays.push({layer:posedLayer,attachment,clip,sheet:attachment.anims.get(clip)!});
    }
    const pose={layers,name,canonical,overlays};
    if(cacheable){
      if(!cache)this.poses.set(c,cache=new Map());
      cache.set(anim,pose);
    }
    return pose;
  }
  /** Called once on the loading screen. Resolve the likely opening enemies'
   * actual body and gear getters without creating actors or advancing time.
   * Everything outside the upload budget stays lazy, including large atlases. */
  warmFirstView(ids:readonly string[]):number {
    if(this.warmed || this.disposed || !this.ready)return 0;
    this.warmed=true;
    const roster=new Set<CharSprites>(),seen=new Set<HTMLImageElement>();
    for(const id of ids){
      const character=this.chars.get(id);
      if(character && !id.includes('@'))roster.add(character);
      if(roster.size===3)break;
    }
    const warm=(sheet:AnimSheet)=>{
      const img=sheet.img;
      if(!img || seen.has(img) || this.stats.warmUploads>=6)return;
      seen.add(img);
      let w=img.naturalWidth??img.width,h=img.naturalHeight??img.height,bytes=0;
      if(!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<=0||h<=0)return;
      // Budget RGBA8 plus all potential mip levels at original detail.
      for(;;) {
        bytes+=w*h*4;
        if(sheet.baseLevelOnly || (w===1&&h===1))break;
        w=Math.max(1,Math.floor(w/2));h=Math.max(1,Math.floor(h/2));
      }
      if(bytes+this.stats.warmBytes>32*1024*1024)return;
      const before=this.stats.textureUploads;
      void sheet.tex;
      if(this.stats.textureUploads>before){this.stats.warmBytes+=bytes;this.stats.warmUploads++;}
    };
    for(const anim of ['run','idle','attack'])for(const c of roster) {
      if(this.stats.warmUploads>=6)return this.stats.warmUploads;
      if(!resolveAnim(n=>c.anims.has(n),anim,c.aliases))continue;
      const pose=this.preparePose(c,anim,{});
      warm(c.anims.get(pose.name)!);
      for(const overlay of pose.overlays)warm(overlay.sheet);
    }
    return this.stats.warmUploads;
  }
  /** During a quiet intermission, decode off the draw path. Only the next
   * eligible frame may upload one small image. Skip larger original sheets. */
  cancelUpcoming() {
    this.upcoming.length = 0;
    this.decoding = undefined;
  }
  planUpcoming(actors: readonly {id:string; attack:string}[]) {
    this.cancelUpcoming();
    if (this.disposed || !this.ready || this.stats.intermissionBytes >= 12 * 1024 * 1024) return;
    const seen = new Set<HTMLImageElement>();
    const include = (sheet: AnimSheet) => {
      const img = sheet.img;
      if (!img || seen.has(img) || this.uploaded.has(img)) return;
      seen.add(img);
      this.upcoming.push(sheet);
    };
    for (const action of ['run', 'idle', 'attack', 'hit']) for (const actor of actors) {
      const c = this.chars.get(actor.id), anim = action === 'attack' ? actor.attack : action;
      if (!c || !resolveAnim(n => c.anims.has(n), anim, c.aliases)) continue;
      const pose = this.preparePose(c, anim, {});
      include(c.anims.get(pose.name)!);
      for (const layer of pose.overlays) include(layer.sheet);
    }
  }
  prepareNextSheet() {
    if (this.disposed || !this.ready) return;
    const job = this.decoding;
    if (job) {
      if (!job.ready) return;
      this.decoding = undefined;
      if (job.sheet.img !== job.img || this.uploaded.has(job.img)) return;
      const start = performance.now();
      void job.sheet.tex;
      this.stats.intermissionUploads++;
      this.stats.intermissionBytes += job.bytes;
      // Never force more speculative uploads this break after a slow driver call.
      if (performance.now() - start > 3) this.cancelUpcoming();
      return;
    }
    const sheet = this.upcoming.shift(), img = sheet?.img;
    if (!sheet || !img || this.uploaded.has(img)) return;
    const pixels = (img.naturalWidth ?? img.width) * (img.naturalHeight ?? img.height);
    // Upper bound with mip levels, including a one-pixel-wide atlas.
    const bytes = pixels * (sheet.baseLevelOnly ? 4 : 8);
    if (!(bytes > 0 && bytes <= 1024 * 1024 && bytes + this.stats.intermissionBytes <= 12 * 1024 * 1024)) return;
    const task = this.decoding = { sheet, img, bytes, ready: false as boolean };
    // A decode may have been discarded since loading. Never upload in this
    // callback. Combat, cancellation, a new detail level or disposal may win.
    void img.decode().then(() => { task.ready = true; }, () => {
      if (this.decoding === task) this.decoding = undefined;
    });
  }
  skin(id:string,skinId:string,recolor:(px:Uint8ClampedArray)=>void):string {
    if(!skinId || skinId==='default')return id;
    const key=id+'@'+skinId;
    const fitted=skinId.includes(':outfit:');
    if(fitted && this.outfitVariants.has(key))this.outfitVariants.get(key)!.seen=this.serial;
    if(this.chars.has(key))return key;
    const owned=fitted?new Set<WebGLTexture>():undefined;
    if(owned)this.outfitVariants.set(key,{owner:id,seen:this.serial,textures:owned});
    const base=this.get(id),anims=new Map<string,AnimSheet>(),done=new Map<HTMLImageElement,Map<HTMLImageElement|undefined,()=>WebGLTexture>>();
    // Modular identities opt into semantic garment-only skins, even before
    // their first mask/default layer lands. Retained special actions without
    // a reviewed mask must never fall back to whole-image face recoloring.
    const garmentOnly=base.equipmentSlots!==undefined || base.equipmentLayers!==undefined
      || base.jointAttachment!==undefined || base.jointAnimations!==undefined || base.jointLoadouts!==undefined
      || [...base.anims.values()].some(a=>a.recolorMask!==undefined || a.anchors!==undefined);
    for(const [name,a] of base.anims) {
      if(garmentOnly && !a.recolorMask) {anims.set(name,a);continue;}
      if(!a.img)throw new Error('Cannot recolor missing sprite image: '+id+'/'+name);
      const masks=done.get(a.img) ?? new Map<HTMLImageElement|undefined,()=>WebGLTexture>();
      let texture=masks.get(a.recolorMask);
      if(!texture) {
        const {img,recolorMask}=a;
        texture=this.lazyTexture(()=>{
          const w=img.naturalWidth ?? img.width,h=img.naturalHeight ?? img.height;
          const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
          const g=canvas.getContext('2d',{willReadFrequently:true});if(!g)throw new Error('Cannot recolor character sprite');
          g.drawImage(img,0,0);const data=g.getImageData(0,0,w,h);
          const original=recolorMask?new Uint8ClampedArray(data.data):undefined;
          recolor(data.data);
          if(recolorMask && original) {
            g.clearRect(0,0,w,h);g.drawImage(recolorMask,0,0);
            const mask=g.getImageData(0,0,w,h).data;
            for(let i=0;i<data.data.length;i+=4) {
              const coverage=mask[i+3]/255;
              for(let channel=0;channel<3;channel++)data.data[i+channel]=original[i+channel]+(data.data[i+channel]-original[i+channel])*coverage;
              data.data[i+3]=original[i+3];
            }
          }
          g.putImageData(data,0,0);
          return canvas;
        },()=>!!a.baseLevelOnly,owned);
        masks.set(recolorMask,texture);done.set(img,masks);
      }
      // Object spread would invoke the base texture getter. Copy descriptors
      // instead, and recolor/upload only the skin atlas actually emitted.
      const descriptors=Object.getOwnPropertyDescriptors(a);
      descriptors.tex={enumerable:true,configurable:true,get:texture};
      anims.set(name,Object.create(Object.getPrototypeOf(a),descriptors));
    }
    this.chars.set(key,{...base,id:key,anims});return key;
  }
  begin(time:number,motionDt?:number) {
    this.dt=this.clock===undefined?0:Math.max(0,Math.min(.1,time-this.clock));this.clock=time;
    // Interpolated movement may advance between fixed simulation ticks. Its
    // sampling clock is independent of authoritative action/contact timing.
    this.motionDt=Math.max(0,Math.min(.1,motionDt ?? this.dt));
    this.serial++;this.draws.length=this.trails.length=0;this.jointChildren.clear();
    // Keep four recent material variants per identity. Never evict this/last
    // frame's co-op draw, and actually release replaced GPU textures.
    if(this.outfitVariants.size>4)for(const owner of new Set([...this.outfitVariants.values()].map(v=>v.owner))) {
      const variants=[...this.outfitVariants].filter(([,v])=>v.owner===owner).sort((a,b)=>a[1].seen-b[1].seen);
      let count=variants.length;
      for(const [key,entry] of variants)if(count>4 && entry.seen<this.serial-1) {
        for(const tex of entry.textures){this.deleteTex(tex);this.textures.delete(tex);}
        this.chars.delete(key);this.outfitVariants.delete(key);count--;
      }
    }
    for(const [id,state] of this.motions)if(this.serial-state.seen>120)this.motions.delete(id);
  }
  clear() {this.motions.clear();this.jointChildren.clear();this.draws.length=this.trails.length=0;this.clock=undefined;}
  forget(entity:number) {this.motions.delete(entity);}
  actor(entity:number,id:string,anim:string,yaw:number,x:number,y:number,z:number,tint=[1,1,1,1],flash=0,scale=1,emissive=0,options:SpritePoseOptions={}) {
    if(!this.ready || this.disposed)return;
    const identity=id;
    if(options.skin && options.recolor)id=this.skin(id,options.skin,px=>options.recolor!(new Uint8Array(px.buffer,px.byteOffset,px.byteLength)));
    const character=this.get(id),{layers,name,canonical,overlays}=this.preparePose(character,anim,options),sheet=character.anims.get(name)!;
    const {pivot,worldHeight}=spriteMetrics(character,sheet);
    const token=options.token ?? '';let state=this.motions.get(entity);
    const groundY=options.groundY ?? y;
    if(!state || state.id!==identity) {
      state={id:identity,anim:name,action:anim,token,time:0,frame:0,seen:0,directions:new Map(),
        x,y:groundY,z,gait:0,gaitDirection:1,walking:false,contacts:[]};this.motions.set(entity,state);
    }
    const locomotion=/^(run|walk)$/.test(anim) && options.phase===undefined;
    const contacts=sheet.footContacts ?? canonical?.footContacts ?? character.footContacts ?? [0,.5];
    if(locomotion) {
      if(!state.contacts.length)state.gait=contacts[0];
      state.contacts=contacts;
    }
    if(state.seen!==this.serial) {
      const dx=x-state.x,dy=groundY-state.y,dz=z-state.z,horizontal=Math.hypot(dx,dz);
      const distance=horizontal>1e-5?Math.hypot(dx,dy,dz):0;
      const continuous=state.seen===this.serial-1;
      const actorScale=scale*(options.height===undefined?1:options.height/worldHeight);
      const discontinuous=!continuous || distance>Math.max(.25,30*this.motionDt)*actorScale;
      const baseAction=anim.replace(/_unarmed$/,'');
      const natural=/^(idle|ready|run|walk)$/.test(baseAction);
      state.presentation=stepSpriteMotion(state.presentation,{
        yaw,dt:this.motionDt,freeze:options.freeze,
        teleport:discontinuous || !options.freeze && this.motionDt<=0 && !natural,
        velocityX:this.motionDt>0?dx/this.motionDt:0,velocityZ:this.motionDt>0?dz/this.motionDt:0,
        referenceSpeed:Math.max(.1,character.worldHeight*2.5*actorScale),
        mode:COMBAT_ACTION.test(baseAction)?'combat':baseAction==='talk'?'talk':natural?'natural':'authored',
        snapFacing:!natural,
      });
      if(!options.freeze && this.motionDt>0) {
        if(locomotion) {
          // Equipment/unarmed clips inherit the canonical gait calibration;
          // viewport padding must not change an actor's stride.
          const actorScale=scale*(options.height===undefined?1:options.height/worldHeight);
          const stride=(sheet.strideLength ?? canonical?.strideLength ?? character.strideLength ?? character.worldHeight*1.25)*actorScale;
          // Reappearing actors and teleports rebase their position without
          // turning a discontinuity into several fast invisible footsteps.
          const moved=continuous && distance>1e-5 && distance<=Math.max(.25,30*this.motionDt)*actorScale;
          if(moved) {
            state.gaitDirection=gaitDirection(yaw,dx,dz,state.gaitDirection);
            state.gait=cycle(state.gait+state.gaitDirection*distance/stride);
          } else if(state.walking && continuous && distance<=1e-5)state.gait=plantedPhase(state.gait,contacts);
          state.walking=moved;
        } else {
          if(state.walking && /^(idle|ready)$/.test(anim))state.gait=plantedPhase(state.gait,state.contacts);
          state.walking=false;
        }
      }
      // Consume frozen displacement too, so resume never catches up hitstop.
      state.x=x;state.y=groundY;state.z=z;
    }
    const changed=state.anim!==name || state.action!==anim || state.token!==token;
    if(changed) {state.anim=name;state.action=anim;state.token=token;state.time=0;state.trail=undefined;}
    else if(!options.freeze && state.seen && state.seen!==this.serial)state.time+=this.dt*(options.speed ?? 1);
    // Legacy signature weapons without a dedicated charge/cast sheet use their
    // own heavy windup. Hold before contact: charging must never play the strike.
    const chargingHeavy=anim==='charge' && (/^heavy(?:_(unarmed|equipped))?$/.test(name)
      || this.familyPose(character,anim,options,layers)?.action==='heavy');
    const phase=chargingHeavy ? .30*Math.min(1,state.time/.25) : options.phase;
    const contact=chargingHeavy || /^(light[1-5]|heavy|attack|finisher|cast|ranged|shoot)$/.test(anim);
    if(!options.freeze || state.seen===0 || changed) {
      state.frame=locomotion ? Math.floor(state.gait*sheet.frames+1e-7)%sheet.frames : spriteFrame(sheet,state.time,phase,contact);
      state.posePhase=locomotion?state.gait:phase ?? (sheet.loop?cycle(state.time*sheet.fps/sheet.frames):Math.min(1,state.time*sheet.fps/sheet.frames));
    }
    state.seen=this.serial;
    const draw:SpriteDraw={entity,id,anim:name,sheet,character,frame:state.frame,yaw:state.presentation?.visualYaw ?? yaw,x,y,z,tint,flash,
      scale:scale*(options.height===undefined?1:options.height/worldHeight),emissive,cameraFade:!!options.cameraFade,directions:state.directions};
    draw.motionPose=state.presentation?.pose;
    this.draws.push(draw);
    let jointChildren: SpriteDraw[] | undefined;
    for(const {layer,attachment,clip,sheet:overlay} of overlays) {
      const child: SpriteDraw = {...draw,id:layer.id,anim:clip,character:attachment,sheet:overlay,jointTo:draw,layer,
        frame:locomotion?Math.floor((state.posePhase ?? 0)*overlay.frames+1e-7)%overlay.frames:spriteFrame(overlay,0,state.posePhase,contact),
        scale:draw.scale*(layer.scale ?? 1),emissive:0,
        tint:layer.tint?draw.tint.map((value,i)=>value*layer.tint![i]):draw.tint};
      this.draws.push(child);
      (jointChildren ??= []).push(child);
    }
    if (jointChildren) this.jointChildren.set(draw, jointChildren);
    const equipment=options.unarmed?undefined:options.attachment;
    const equippedClip=equipment && !layers.length && resolveAnim(n=>character.anims.has(n),anim+'_'+equipment,character.aliases);
    if(equipment && !equippedClip && !layers.length) {
      const attachmentId=character.attachmentAliases?.[equipment] ?? equipment;
      const attachment=this.attachments.get(attachmentId);
      if(!attachment)throw new Error('Missing equipped weapon sprite: '+attachmentId);
      const action=attachment.fullFrame?name.replace(/_(unarmed|equipped)$/,''):anim;
      const clip=resolveAnim(n=>attachment.anims.has(n),action,attachment.aliases)||(!attachment.fullFrame?'idle':'');
      if(!clip)throw new Error('Missing aligned weapon animation: '+attachmentId+'/'+action);
      const overlay=attachment.anims.get(clip)!;
      const {pivot:overlayPivot,worldHeight:overlayHeight}=spriteMetrics(attachment,overlay);
      if(attachment.fullFrame && (overlay.frames!==sheet.frames || overlay.rows!==sheet.rows || attachment.mirror!==character.mirror
        || attachment.order.join()!==character.order.join() || Math.abs(overlayHeight-worldHeight)>1e-6
        || attachment.worldWidth!==character.worldWidth || Math.abs(overlay.fw/overlay.fh-sheet.fw/sheet.fh)>1e-6
        || overlayPivot.some((v,i)=>Math.abs(v-pivot[i])>1e-6)))
        throw new Error('Misaligned full-frame weapon sprite: '+character.id+'/'+name+' + '+attachmentId+'/'+clip);
      // Legacy combat keeps its native painted weapon. Real cutouts show the
      // selected spoil; authored full-frame replacement clips can supersede it.
      this.draws.push({...draw,id:attachmentId,anim:clip,character:attachment,sheet:overlay,
        frame:attachment.fullFrame?state.frame:spriteFrame(overlay,state.time,options.phase,true),emissive:0,attachmentTo:attachment.fullFrame?undefined:draw});
    }
    if(options.trail && !options.freeze && !options.unarmed) {
      const p=options.phase ?? state.frame/Math.max(1,sheet.frames-1),angle=yaw+(p-.42)*5,height=worldHeight*draw.scale;
      const tip=[x+Math.sin(angle)*height*.65,y+height*.6,z+Math.cos(angle)*height*.65];
      state.trail=(state.trail ?? []).filter(s=>this.clock!-s.time<.075);
      if(!state.trail.length || state.trail[state.trail.length-1].time!==this.clock)state.trail.push({p:tip,time:this.clock!});
      for(let i=1;i<state.trail.length;i++) {
        const a=state.trail[i-1],b=state.trail[i];
        if(Math.hypot(...a.p.map((v,k)=>v-b.p[k]))<3.5)this.trails.push({a:a.p,b:b.p,alpha:.5*(1-(this.clock!-a.time)/.075)});
      }
    } else if(!options.freeze)state.trail=undefined;
  }
  /** Animation is sampled once; direction hysteresis and fade belong to each view. */
  private facing(draw: SpriteDraw, camYaw: number, view: string): SpriteFacing {
    const count = viewCount(draw.sheet.rows), key = count === 8 ? view : `${view}:${count}`;
    const dir = dirIndexHyst(draw.yaw, camYaw, draw.directions.get(key) ?? -1, undefined, count);
    draw.directions.set(key, dir);
    const order = draw.sheet.directionOrder ?? draw.character.order;
    const [row,rowFlip]=rowFor(dir,order,draw.character.mirror,draw.sheet.rows,count);
    return {dir,count,row,flip:rowFlip || singleFrameFlip(draw.sheet,dir)};
  }

  /** Map a point on this camera's sampled sprite frame into the world. */
  framePoint(entity: number, camYaw: number, camRight: readonly number[], view: string,
    point: (draw: SpriteDraw, row: number) => readonly [number, number] | undefined): [number, number, number] | undefined {
    const draw = this.draws.find(candidate => candidate.entity === entity && !candidate.jointTo && !candidate.attachmentTo);
    if (!draw) return;
    const { row,flip } = this.facing(draw, camYaw, view);
    const anchor = point(draw, row);
    if (!anchor) return;
    const c = draw.character, s = draw.sheet, rect = s.frameRects?.[row]?.[draw.frame];
    const { pivot, worldHeight } = spriteMetrics(c, s);
    const height = worldHeight * draw.scale;
    const width = c.worldWidth === undefined ? height * (rect ? rect[2] / rect[3] : s.fw / s.fh) : c.worldWidth * draw.scale;
    const side = (anchor[0] - pivot[0]) * width * (flip ? -1 : 1);
    const up = (pivot[1] - anchor[1]) * height * (draw.motionPose?.scaleY ?? 1);
    const lean = draw.motionPose ? draw.motionPose.leanX * camRight[0] + draw.motionPose.leanZ * camRight[2] : 0;
    const across = Math.cos(lean) * side + Math.sin(lean) * up;
    return [draw.x + camRight[0] * across - Math.sin(camYaw) * .04,
      draw.y - Math.sin(lean) * side + Math.cos(lean) * up,
      draw.z + camRight[2] * across - Math.cos(camYaw) * .04];
  }

  emit(sink:SpriteSink,camYaw:number,eye:readonly number[],view='main',camRight:readonly number[]=[-Math.cos(camYaw),0,Math.sin(camYaw)],hideEntity?:number) {
    const facing = (draw: SpriteDraw) => this.facing(draw, camYaw, view);
    const sinYaw=Math.sin(camYaw),cosYaw=Math.cos(camYaw);
    // The actor pass groups equipment once. Each eye still resolves anchors,
    // facing, visibility and draw order using its own camera.
    const jobs: SpriteViewJob[] = [],front: SpriteViewJob[] = [];
    for (const draw of this.draws) {
      if (draw.jointTo || draw.entity === hideEntity || draw.attachmentTo?.entity === hideEntity && hideEntity !== undefined) continue;
      const children = this.jointChildren.get(draw);
      if (!children) {
        jobs.push({ draw });
        continue;
      }
      const bodyFacing = facing(draw);
      const { dir, count, row } = bodyFacing;
      front.length=0;
      for (let index = 0; index < children.length; index++) {
        const layer = children[index];
        const slot=layer.layer!.slot,track=draw.sheet.anchors?.[slot],fallback=draw.character.equipmentSlots?.[slot];
        const slotRow=Array.isArray(fallback)?rowFor(dir,draw.character.order,draw.character.mirror,fallback.length,count)[0]:0;
        const anchor=track?track[row]?.[draw.frame]:Array.isArray(fallback)?fallback[slotRow]:fallback;
        if (anchor === null) continue;
        if (!anchor) throw new Error('Missing joint equipment anchor: '+draw.id+'/'+draw.anim+'/'+slot+' row '+row+' frame '+draw.frame);
        const job = { draw: layer, anchor, depth: .025 + index * .002, bodyFacing };
        (anchor.behind ? jobs : front).push(job);
      }
      jobs.push({ draw, facing: bodyFacing }, ...front);
    }
    for (const job of jobs) {
      const { draw } = job;
      const c=draw.character,s=draw.sheet,{row,flip}=job.facing ?? facing(draw);
      const rect=s.frameRects?.[row]?.[draw.frame];
      const {pivot,worldHeight}=spriteMetrics(c,s);
      let height=worldHeight*draw.scale*(job.anchor?.scale ?? 1);
      const aspect=c.worldWidth===undefined?(rect?rect[2]/rect[3]:s.fw/s.fh):c.worldWidth/worldHeight;
      let x=draw.x,y=draw.y,z=draw.z,px=flip?1-pivot[0]:pivot[0],py=pivot[1],rotation=0;
      if (draw.jointTo && job.anchor) {
        const { anchor, depth, bodyFacing } = job;
        const body=draw.jointTo,bc=body.character,bs=body.sheet;
        const br=bs.frameRects?.[bodyFacing.row]?.[body.frame];
        const metrics=spriteMetrics(bc,bs),bh=metrics.worldHeight*body.scale,bw=bc.worldWidth===undefined?bh*(br?br[2]/br[3]:bs.fw/bs.fh):bc.worldWidth*body.scale;
        const bodyFlip=bodyFacing.flip;
        const side=((bodyFlip?1-anchor.x:anchor.x)-(bodyFlip?1-metrics.pivot[0]:metrics.pivot[0]))*bw;
        x+=camRight[0]*side;z+=camRight[2]*side;y+=(metrics.pivot[1]-anchor.y)*bh;
        const grip=s.grips?.[row]?.[draw.frame] ?? s.grip ?? c.grip ?? {x:pivot[0],y:pivot[1]};
        px=flip?1-grip.x:grip.x;py=grip.y;
        rotation=(bodyFlip?Math.PI-(anchor.rotation ?? 0):anchor.rotation ?? 0)
          -(flip?Math.PI-(grip.rotation ?? 0):grip.rotation ?? 0);
        const offset=(anchor.behind?1:-1)*depth;
        x+=sinYaw*offset;z+=cosYaw*offset;
      } else if(draw.attachmentTo) {
        const body=draw.attachmentTo, bc=body.character, bs=body.sheet;
        const bodyFacing=facing(body),br=bs.frameRects?.[bodyFacing.row]?.[body.frame];
        const bodyMetrics=spriteMetrics(bc,bs),bh=bodyMetrics.worldHeight*body.scale,bw=bc.worldWidth===undefined?bh*(br?br[2]/br[3]:bs.fw/bs.fh):bc.worldWidth*body.scale;
        const anchor=bc.weaponAnchor ?? [.68,.59],flip=bodyFacing.flip;
        const side=((flip?1-anchor[0]:anchor[0])-(flip?1-bodyMetrics.pivot[0]:bodyMetrics.pivot[0]))*bw;
        x+=camRight[0]*side;z+=camRight[2]*side;y+=(bodyMetrics.pivot[1]-anchor[1])*bh;
        // Move slightly toward this view to avoid coplanar body/cutout fighting.
        x-=sinYaw*.025;z-=cosYaw*.025;
      }
      const root=draw.jointTo ?? draw.attachmentTo ?? draw,pose=root.motionPose;
      let width=height*aspect;
      if(pose) {
        // Project the actor-wide tilt into this billboard view. Both body and
        // registered gear rotate around the planted root, never separate palms.
        const lean=pose.leanX*camRight[0]+pose.leanZ*camRight[2];
        const cosine=Math.cos(lean),sine=Math.sin(lean);
        const dx=x-root.x,dz=z-root.z,side=dx*camRight[0]+dz*camRight[2],up=(y-root.y)*pose.scaleY;
        const movedSide=cosine*side+sine*up;
        x+=camRight[0]*(movedSide-side);z+=camRight[2]*(movedSide-side);
        y=root.y-sine*side+cosine*up;
        height*=pose.scaleY;rotation+=lean;
      }
      // Resolve the actual rotated, anchored quad before touching the lazy GPU
      // texture. Per-view culling never changes sampled gait or authored art.
      if(sink.spriteVisible && !sink.spriteVisible(x,y,z,width,height,px,py,rotation)){this.stats.culled++;continue;}
      this.stats.submitted++;
      const uv=sampledUV(s,row,draw.frame,flip);
      const fade=draw.cameraFade?Math.max(.12,Math.min(1,(Math.hypot(eye[0]-draw.x,eye[2]-draw.z)-.6)/1.35)):1;
      const rotate:[]|[number]=draw.jointTo || rotation!==0?[rotation]:[];
      sink.sprite(s.tex,x,y,z,width,height,...uv,draw.tint[0],draw.tint[1],draw.tint[2],draw.tint[3]*fade,draw.flash,py,draw.emissive,px,...rotate);
    }
  }
  dispose() {
    this.cancelUpcoming();
    this.disposed=true;this.ready=false;this.loadAbort.abort();
    for(const img of this.pendingImages) {
      if(typeof img.removeAttribute==='function')img.removeAttribute('src');else img.src='';
    }
    this.pendingImages.clear();
    for(const tex of this.textures)this.deleteTex(tex);
    this.textures.clear();this.outfitVariants.clear();this.imageAssets.clear();this.chars.clear();this.attachments.clear();this.clear();
  }
}
