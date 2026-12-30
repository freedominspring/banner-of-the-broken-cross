// Blender-authored meshes + skeletal actions; shared by Campaign, Horde and Archive.
// B3D versions 1/2: padded metadata, 48-byte legacy or 56-byte UV vertices.
import { mat4, mul, type Mat4 } from '../math';

export interface ModelBone { name: string; parent: number; inverseBind: number[]; rest: number[] }
export interface ModelMeta { id: string; rig: string; height: number; clips: string; vertices: number; bounds: number[][]; bones: ModelBone[]; vertexStride?: number; artRevision?: string }
export interface ModelAsset { meta: ModelMeta; vertices: Uint8Array }
export interface ModelClip { duration: number; loop: boolean; frames: number; samples: number[] }
export interface ClipLibrary { bones: string[]; clips: Record<string, ModelClip> }
export interface ModelDraw { mesh: GpuModel; palette: Float32Array; matrix: Mat4; tint: number[]; flash: number; emissive: number; unarmed: boolean; cameraFade: boolean }
export interface GpuModel { vao: WebGLVertexArrayObject; buffer: WebGLBuffer; count: number; meta: ModelMeta }
interface Roster { format: number; texture?: string; characters: Record<string, { mesh: string; clips: string; height: number; rig: string; weapon: string; vertices: number }>; attachments?: Roster['characters']; clips: Record<string, string> }
interface Motion { id: string; anim: string; token: string; time: number; age: number; pose: Float32Array; from: Float32Array; palette: Float32Array; globals: Float32Array; seen: number; trail?: { p: number[]; time: number }[] }
export interface ModelPoseOptions { phase?: number; token?: string; speed?: number; height?: number; unarmed?: boolean; recolor?: (pixels: Uint8Array) => void; skin?: string; attachment?: string; cameraFade?: boolean; freeze?: boolean; trail?: boolean }

/** Compatible humanoid rigs share weapon-specific motion, including spoils.
 * Story actors with hidden weapons should not mime holding a sword. */
export function motionLibrary(meta: Pick<ModelMeta, 'rig' | 'clips'>, options: ModelPoseOptions) {
  if (meta.rig !== 'humanoid') return meta.clips;
  if (options.unarmed) return 'humanoid-unarmed';
  const style = options.attachment?.replace('weapon_', '');
  // Gun carry variants share the same rigs, but impact reactions must not
  // inherit the melee blade's reversed grip socket.
  if (style && ['pistol','smg','rifle','shotgun','lmg','energy'].includes(style)) return 'humanoid-unarmed';
  if (style) return `humanoid-${['maul','staff','spear','bow'].includes(style) ? style : 'sword'}`;
  return meta.clips;
}
export function modelAction(anim: string, options: ModelPoseOptions) {
  return options.attachment && /^weapon_(pistol|smg|rifle|shotgun|lmg|energy)$/.test(options.attachment) && ['idle','ready','run'].includes(anim) ? anim + '_gun' : anim;
}
export function motionBlend(anim: string, age: number, phase?: number) {
  const attack = anim.startsWith('light') || ['heavy','attack','finisher'].includes(anim);
  // Finish blending before authoritative contact even under extreme haste.
  const progress = attack ? Math.max(age / .045, (phase ?? 0) / .32) : age / (['hit','knockback','parry'].includes(anim) ? .035 : .14);
  const f = Math.max(['hit','knockback'].includes(anim) ? .65 : 0, Math.min(1, progress));
  return f * f * (3 - 2 * f);
}

export function decodeModel(data: ArrayBuffer): ModelAsset {
  if (data.byteLength < 16) throw new Error('Truncated Blender model');
  const head = new DataView(data);
  const version = head.getUint32(4, true), stride = version === 2 ? 56 : 48;
  if (head.getUint32(0, true) !== 0x31443342 || ![1, 2].includes(version)) throw new Error('Unsupported Blender model');
  const size = head.getUint32(8, true), count = head.getUint32(12, true);
  if (size % 4 || size > 1048576 || count < 3 || count % 3 || data.byteLength !== 16 + size + count * stride) throw new Error('Invalid Blender mesh size');
  const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 16, size))) as ModelMeta;
  if (meta.vertexStride !== undefined && meta.vertexStride !== stride) throw new Error('Invalid Blender vertex layout');
  meta.vertexStride = stride;
  if (!meta.bones.length || meta.bones.length > 48 || meta.vertices !== count || !(meta.height > 0)) throw new Error('Invalid Blender skeleton');
  meta.bones.forEach((b, i) => { if (b.parent >= i || b.parent < -1 || b.rest.length !== 10 || b.inverseBind.length !== 16 || ![...b.rest, ...b.inverseBind].every(Number.isFinite)) throw new Error('Invalid bone hierarchy'); });
  const vertices = new Uint8Array(data, 16 + size);
  const dv = new DataView(data, 16 + size);
  for (let v = 0; v < count; v++) {
    const at = v * stride;
    for (let j = 0; j < 6; j++) if (!Number.isFinite(dv.getFloat32(at + j * 4, true))) throw new Error('Invalid vertex');
    if (version === 2 && ![48,52].every(o => Number.isFinite(dv.getFloat32(at + o, true)))) throw new Error('Invalid texture coordinates');
    if (vertices[at + 32] + vertices[at + 33] + vertices[at + 34] + vertices[at + 35] !== 255) throw new Error('Unnormalized skin weights');
    for (let j = 0; j < 4; j++) if (vertices[at + 28 + j] >= meta.bones.length) throw new Error('Invalid skin joint');
  }
  return { meta, vertices };
}

/** Quaternion interpolation follows the shortest arc, including q/-q endpoints. */
export function mixPose(out: Float32Array, a: ArrayLike<number>, ai: number, b: ArrayLike<number>, bi: number, t: number, bones: number) {
  for (let n = 0; n < bones; n++) {
    const o = n * 10, x = ai + o, y = bi + o;
    for (const k of [0, 1, 2, 7, 8, 9]) out[o + k] = a[x + k] + (b[y + k] - a[x + k]) * t;
    let dot = 0; for (let k = 3; k < 7; k++) dot += a[x + k] * b[y + k];
    const sign = dot < 0 ? -1 : 1; dot = Math.min(1, Math.abs(dot));
    const angle = Math.acos(dot), sin = Math.sin(angle);
    const wa = sin > .001 ? Math.sin((1 - t) * angle) / sin : 1 - t;
    const wb = (sin > .001 ? Math.sin(t * angle) / sin : t) * sign;
    let len = 0;
    for (let k = 3; k < 7; k++) { const v = a[x + k] * wa + b[y + k] * wb; out[o + k] = v; len += v * v; }
    const inv = 1 / (Math.sqrt(len) || 1); for (let k = 3; k < 7; k++) out[o + k] *= inv;
  }
}

export function sampleClip(out: Float32Array, clip: ModelClip, time: number, bones: number, phase?: number) {
  let p = phase === undefined ? time / clip.duration : phase;
  p = clip.loop && phase === undefined ? ((p % 1) + 1) % 1 : Math.max(0, Math.min(1, p));
  const f = p * (clip.frames - 1), a = Math.floor(f), b = Math.min(clip.frames - 1, a + 1);
  mixPose(out, clip.samples, a * bones * 10, clip.samples, b * bones * 10, f - a, bones);
}

export function composePose(out: Float32Array, at: number, pose: ArrayLike<number>, p: number) {
  const x = pose[p + 3], y = pose[p + 4], z = pose[p + 5], w = pose[p + 6];
  const sx = pose[p + 7], sy = pose[p + 8], sz = pose[p + 9], x2 = x + x, y2 = y + y, z2 = z + z;
  out[at] = (1 - y * y2 - z * z2) * sx; out[at + 1] = (x * y2 + w * z2) * sx; out[at + 2] = (x * z2 - w * y2) * sx; out[at + 3] = 0;
  out[at + 4] = (x * y2 - w * z2) * sy; out[at + 5] = (1 - x * x2 - z * z2) * sy; out[at + 6] = (y * z2 + w * x2) * sy; out[at + 7] = 0;
  out[at + 8] = (x * z2 + w * y2) * sz; out[at + 9] = (y * z2 - w * x2) * sz; out[at + 10] = (1 - x * x2 - y * y2) * sz; out[at + 11] = 0;
  out[at + 12] = pose[p]; out[at + 13] = pose[p + 1]; out[at + 14] = pose[p + 2]; out[at + 15] = 1;
}

const bindCache = new WeakMap<ModelMeta, Float32Array[]>();
export function skinPalette(meta: ModelMeta, pose: Float32Array, out: Float32Array, globals: Float32Array = new Float32Array(meta.bones.length * 16)) {
  let binds = bindCache.get(meta); if (!binds) { binds = meta.bones.map(b => new Float32Array(b.inverseBind)); bindCache.set(meta, binds); }
  const local = mat4(), world = mat4();
  meta.bones.forEach((bone, i) => {
    composePose(local, 0, pose, i * 10);
    if (bone.parent < 0) world.set(local); else mul(world, globals.subarray(bone.parent * 16, bone.parent * 16 + 16), local);
    globals.set(world, i * 16);
    mul(local, world, binds![i]); out.set(local, i * 16);
  });
  return out;
}

export function modelMatrix(x: number, y: number, z: number, yaw: number, scale: number): Mat4 {
  const m = mat4(), c = Math.cos(yaw) * scale, s = Math.sin(yaw) * scale;
  m[0] = c; m[2] = -s; m[5] = scale; m[8] = s; m[10] = c; m[12] = x; m[13] = y; m[14] = z; return m;
}

/** A point on the actual animated weapon, in world space (not a guessed arc). */
export function skinnedPoint(p: number[], palette: Float32Array, joint: number, model: Mat4) {
  const j = joint * 16;
  const x = palette[j] * p[0] + palette[j+4] * p[1] + palette[j+8] * p[2] + palette[j+12];
  const y = palette[j+1] * p[0] + palette[j+5] * p[1] + palette[j+9] * p[2] + palette[j+13];
  const z = palette[j+2] * p[0] + palette[j+6] * p[1] + palette[j+10] * p[2] + palette[j+14];
  return [model[0]*x+model[4]*y+model[8]*z+model[12], model[1]*x+model[5]*y+model[9]*z+model[13], model[2]*x+model[6]*y+model[10]*z+model[14]];
}

export class ModelLibrary {
  ready = false; manifestLoaded = false; errors: string[] = []; roster?: Roster;
  texture?: WebGLTexture;
  assets = new Map<string, ModelAsset>(); clips = new Map<string, ClipLibrary>(); meshes = new Map<string, GpuModel>(); draws: ModelDraw[] = [];
  trails: { a: number[]; b: number[]; alpha: number }[] = [];
  private motions = new Map<number, Motion>(); private clock = 0; private dt = 0; private serial = 0; private disposed = false;
  constructor(private gl: WebGL2RenderingContext) {}
  async load(url = './models/manifest.json', characters?: readonly string[]) {
    const base = new URL('.', new URL(url, location.href));
    const get = async (file: string) => { const r = await fetch(new URL(file, base), { cache: 'no-cache' }); if (!r.ok) throw new Error(`3D asset ${file}: HTTP ${r.status}`); return r; };
    try {
      const response = await fetch(url, { cache: 'no-cache' }); if (!response.ok) throw new Error(`3D roster: HTTP ${response.status}`);
      const m = await response.json() as Roster;
      if (m.format !== 1) throw new Error('Unsupported character roster'); this.roster = m;
      const entries = characters ? characters.map(id => {
        const entry = m.characters[id];
        if (!Object.hasOwn(m.characters, id)) throw new Error(`Character has no Blender model: ${id}`);
        return [id, entry] as const;
      }) : Object.entries({ ...m.characters, ...m.attachments });
      const clipIds = characters ? [...new Set(entries.map(([, entry]) => entry.clips))] : Object.keys(m.clips);
      if (m.texture) {
        const blob = await (await get(m.texture)).blob();
        let bitmap = await createImageBitmap(blob, { imageOrientation: 'flipY' });
        try {
          if (!this.disposed) {
            const gl = this.gl, limit = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
            if (bitmap.width > limit || bitmap.height > limit) {
              const ratio=Math.min(limit/bitmap.width,limit/bitmap.height), smaller=await createImageBitmap(blob,{imageOrientation:'flipY',resizeWidth:Math.max(1,Math.floor(bitmap.width*ratio)),resizeHeight:Math.max(1,Math.floor(bitmap.height*ratio)),resizeQuality:'high'});
              bitmap.close(); bitmap=smaller;
            }
            if (this.disposed) return;
            const texture = gl.createTexture(); if (!texture) throw new Error('Cannot allocate character texture');
            this.texture = texture; gl.bindTexture(gl.TEXTURE_2D, texture);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, 5); gl.generateMipmap(gl.TEXTURE_2D);
          }
        } finally { bitmap.close(); }
      } else if (!this.disposed) {
        // Legacy rosters still need a complete sampler binding even though
        // their 48-byte geometry does not sample UV textures.
        const gl=this.gl;this.texture=gl.createTexture() ?? undefined;
        if (!this.texture) throw new Error('Cannot allocate legacy character texture');
        gl.bindTexture(gl.TEXTURE_2D,this.texture);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([255,255,255,255]));
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      }
      await Promise.all(clipIds.map(async id => {
        const file = m.clips[id];
        if (!file) throw new Error(`Missing animation library: ${id}`);
        const c = await (await get(file)).json() as ClipLibrary;
        for (const clip of Object.values(c.clips)) if (clip.frames < 2 || clip.duration <= 0 || clip.samples.length !== clip.frames * c.bones.length * 10 || !clip.samples.every(Number.isFinite)) throw new Error(`Invalid animation ${id}`);
        this.clips.set(id, c);
      }));
      // Bound parallel fetch/decode work on both browser and WebView2.
      let cursor = 0;
      await Promise.all(Array.from({ length: Math.min(4, entries.length) }, async () => {
        while (cursor < entries.length) {
          const [id, entry] = entries[cursor++]; const asset = decodeModel(await (await get(entry.mesh)).arrayBuffer());
          const library = this.clips.get(entry.clips);
          if (asset.meta.id !== id || !library || library.bones.join('|') !== asset.meta.bones.map(b => b.name).join('|')) throw new Error(`Skeleton mismatch: ${id}`);
          if (!this.disposed) this.assets.set(id, asset);
        }
      }));
      if (!this.disposed) this.ready = this.manifestLoaded = true;
    } catch (e) { this.errors.push(String(e)); throw e; }
  }
  has(id: string) { return this.assets.has(id); }
  begin(time: number) {
    this.dt = Math.max(0, Math.min(.1, time - this.clock)); this.clock = time; this.serial++; this.draws.length = 0; this.trails.length = 0;
    for (const [id, m] of this.motions) if (this.serial - m.seen > 120) this.motions.delete(id);
  }
  clear() { this.motions.clear(); this.draws.length = this.trails.length = 0; }
  forget(entity: number) { this.motions.delete(entity); }
  private gpu(id: string, options: ModelPoseOptions): GpuModel {
    const key = id + (options.skin ? ':' + options.skin : ''), found = this.meshes.get(key); if (found) return found;
    const asset = this.assets.get(id); if (!asset) throw new Error(`Character has no Blender model: ${id}`);
    const vertices = new Uint8Array(asset.vertices);
    const stride = asset.meta.vertexStride ?? 48;
    if (options.recolor) for (let v = 0; v < vertices.length; v += stride) if (vertices[v + 27] === 255) options.recolor(vertices.subarray(v + 24, v + 28));
    const gl = this.gl, vao = gl.createVertexArray()!, buffer = gl.createBuffer()!;
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    for (const [loc, size, type, norm, offset] of [[0, 3, gl.FLOAT, 0, 0], [1, 3, gl.FLOAT, 0, 12], [2, 4, gl.UNSIGNED_BYTE, 1, 24], [4, 4, gl.UNSIGNED_BYTE, 1, 32], [5, 3, gl.FLOAT, 0, 36]]) {
      gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, type, !!norm, stride, offset);
    }
    gl.enableVertexAttribArray(3); gl.vertexAttribIPointer(3, 4, gl.UNSIGNED_BYTE, stride, 28);
    if (stride === 56) { gl.enableVertexAttribArray(6); gl.vertexAttribPointer(6, 2, gl.FLOAT, false, stride, 48); }
    else { gl.disableVertexAttribArray(6); gl.vertexAttrib2f(6, -1, -1); }
    gl.bindVertexArray(null);
    const mesh = { vao, buffer, count: asset.meta.vertices, meta: asset.meta }; this.meshes.set(key, mesh); return mesh;
  }
  actor(entity: number, id: string, anim: string, yaw: number, x: number, y: number, z: number, tint = [1, 1, 1, 1], flash = 0, scale = 1, emissive = 0, options: ModelPoseOptions = {}) {
    if (!this.ready || this.disposed) return;
    const mesh = this.gpu(id, options), meta = mesh.meta, libraryId = motionLibrary(meta, options), library = this.clips.get(libraryId)!;
    anim = modelAction(anim, options);
    const clip = library.clips[anim]; if (!clip) throw new Error(`Missing ${id} animation: ${anim}`);
    const n = meta.bones.length, token = `${libraryId}:${options.token ?? ''}`;
    let state = this.motions.get(entity);
    if (!state || state.id !== id) {
      const pose = new Float32Array(meta.bones.flatMap(b => b.rest));
      state = { id, anim, token, time: 0, age: 1, pose, from: pose.slice(), palette: new Float32Array(n * 16), globals: new Float32Array(n * 16), seen: this.serial }; this.motions.set(entity, state);
    }
    if (state.anim !== anim || state.token !== token) { state.from.set(state.pose); state.anim = anim; state.token = token; state.time = state.age = 0; state.trail = undefined; }
    else if (!options.freeze) { state.time += this.dt * (options.speed ?? 1); state.age += this.dt; }
    sampleClip(state.pose, clip, state.time, n, options.phase);
    const blend = motionBlend(anim, state.age, options.phase);
    if (blend < 1) mixPose(state.pose, state.from, 0, state.pose, 0, blend, n);
    skinPalette(meta, state.pose, state.palette, state.globals); state.seen = this.serial;
    const naturalHeight = meta.rig === 'humanoid' ? 1.963 : meta.rig === 'hound' ? 1.62 : meta.height;
    const draw: ModelDraw = { mesh, palette: state.palette, matrix: modelMatrix(x, y, z, yaw, scale * (options.height ?? meta.height) / naturalHeight), tint, flash, emissive, unarmed: !!options.unarmed || !!options.attachment, cameraFade: !!options.cameraFade };
    this.draws.push(draw);
    if (options.attachment) this.draws.push({ ...draw, mesh: this.gpu(options.attachment, {}), unarmed: false });
    const style = options.attachment?.replace('weapon_', '') ?? this.roster?.characters[id]?.weapon;
    const lengths: Record<string, number> = { sword: 1.11, flame: 1.11, rapier: 1.11, short: .74, knives: .74, hook: 1.1, maul: .48, staff: 1.45, spear: 1.55, chain: .5 };
    const joint = meta.bones.findIndex(b => b.name === 'weapon');
    if (options.trail && joint >= 0 && style && lengths[style]) {
      const p = skinnedPoint([.52, .84 + lengths[style], .07], state.palette, joint, draw.matrix);
      state.trail ??= []; state.trail = state.trail.filter(s => this.clock - s.time < .075);
      if (!state.trail.length || state.trail[state.trail.length - 1].time !== this.clock) state.trail.push({ p, time: this.clock });
      for (let i = 1; i < state.trail.length; i++) { const a = state.trail[i-1], b = state.trail[i]; if (Math.hypot(...a.p.map((v,k) => v-b.p[k])) < 3.5) this.trails.push({ a: a.p, b: b.p, alpha: .5 * (1 - (this.clock - a.time) / .075) }); }
    } else state.trail = undefined;
  }
  dispose() { this.disposed = true; this.ready = false; if (this.texture) this.gl.deleteTexture(this.texture); this.texture = undefined; for (const m of this.meshes.values()) { this.gl.deleteVertexArray(m.vao); this.gl.deleteBuffer(m.buffer); } this.meshes.clear(); this.motions.clear(); this.assets.clear(); this.clips.clear(); this.draws.length = this.trails.length = 0; }
}
