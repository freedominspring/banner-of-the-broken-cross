// WebGL2 backend: world pass, instanced billboard sprite pass, decal pass, additive particle pass.
import { MAX_LIGHTS, WORLD_VS, WORLD_FS, WORLD_ROOM_WALL_FS, ROOM_WALL_ATLAS, MODEL_VS, MODEL_FS, SPRITE_TEXTURES, SPRITE_TEXTURE_UNITS, SPRITE_ATLAS_BOUNDS, SPRITE_FS, SPELL_VS, SPELL_FS, PARTICLE_VS, PARTICLE_FS, DECAL_VS, DECAL_FS } from './shaders';
import type { ModelLibrary } from './models';
import type { SpriteLibrary } from './sprites';
import type { Mat4 } from '../math';
import { CombatRenderScale, defaultGraphics, renderDimensions, type GraphicsOptions } from './graphics';
import { packWorldChunks, frustumPlanes, chunkVisible, type WorldChunk } from './world-chunks';
import { nativeDesktop } from '../native-desktop';

export interface LightU { x: number; y: number; z: number; r: number; cr: number; cg: number; cb: number; i: number }
export interface SceneU { sunDir: number[]; sunCol: number[]; skyCol: number[]; groundCol: number[]; fogCol: number[]; fogDensity: number; fogHeight: number; library?: boolean }
export interface RenderViewport { x: number; y: number; w: number; h: number; clear?: boolean; /** Stable camera identity across resolution changes. */ id?: string }
export interface FirstPersonPass { hideEntity: number; draw(width: number, height: number): number | void }

// Keep the existing 80-byte instance layout. Joint layers use the previously
// reserved extra.y for grip rotation and extra.z for the atlas texture slot.
const JOINT_SPRITE_VS = /* glsl */ `#version 300 es
layout(location=0) in vec2 aCorner;
layout(location=1) in vec4 iPosW;
layout(location=2) in vec4 iUV;
layout(location=3) in vec4 iTint;
layout(location=4) in vec4 iMisc;
layout(location=5) in vec4 iExtra;
uniform mat4 uViewProj; uniform vec3 uCamRight;
out vec2 vUV; out vec4 vTint; out float vFlash; out vec3 vPos; out float vEmis; flat out vec4 vBounds; flat out highp int vTextureSlot;
${SPRITE_TEXTURES}
${SPRITE_ATLAS_BOUNDS}
void main() {
  vec3 right = normalize(vec3(uCamRight.x, 0.0, uCamRight.z));
  vec2 q = vec2((aCorner.x + 0.5 - iExtra.x) * iPosW.w, (aCorner.y - (1.0 - iMisc.z)) * iMisc.x);
  float c = cos(iExtra.y), s = sin(iExtra.y);
  vec2 rotated = vec2(c * q.x + s * q.y, -s * q.x + c * q.y);
  vec3 p = iPosW.xyz + right * rotated.x + vec3(0.0, rotated.y, 0.0);
  vPos = p; vUV = mix(iUV.xy, iUV.zw, vec2(aCorner.x + 0.5, 1.0 - aCorner.y));
  vTint = iTint; vFlash = iMisc.y; vEmis = iMisc.w;
  vTextureSlot = int(iExtra.z);
  vBounds = spriteAtlasBounds(iUV, spriteAtlasSize(vTextureSlot));
  gl_Position = uViewProj * vec4(p, 1.0);
}`;

function compile(gl: WebGL2RenderingContext, vs: string, fs: string) {
  const mk = (t: number, src: string) => { const s = gl.createShader(t)!; gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) + '\n' + src.split('\n').map((l, i) => i + 1 + ': ' + l).join('\n')); return s; };
  const p = gl.createProgram()!; gl.attachShader(p, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
  for (const shader of gl.getAttachedShaders(p) ?? []) { gl.detachShader(p, shader); gl.deleteShader(shader); } return p;
}

export class InstanceBuffer {
  data: Float32Array; count = 0; buf: WebGLBuffer;
  constructor(private gl: WebGL2RenderingContext, public stride: number, public max: number) { this.data = new Float32Array(stride * max); this.buf = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW); }
  push(...v: number[]) { if (this.count >= this.max) return; this.data.set(v, this.count * this.stride); this.count++; }
  upload(data = this.data) { const gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, this.count * this.stride); }
}

export class Renderer {
  gl: WebGL2RenderingContext; w = 1; h = 1;
  graphics: GraphicsOptions = defaultGraphics();
  private combatRenderScale = new CombatRenderScale();
  /** Diagnostic reference path for pixel-identical culling regression checks. */
  worldCulling = true;
  spriteCulling = true;
  private viewPlanes: number[][] = [];
  private viewRightX=1; private viewRightZ=0;
  private viewPlaneRight = new Float64Array(6);
  private pendingDetail?: { library: SpriteLibrary; level: GraphicsOptions['spriteResolution']; rollback?: (level: GraphicsOptions['spriteResolution']) => void };
  private sentFrameLimit?: GraphicsOptions['frameLimit'];
  private worldChunks: WorldChunk[] = [];
  private locations = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>();
  private lightPositions = new Float32Array(MAX_LIGHTS * 4);
  private lightColors = new Float32Array(MAX_LIGHTS * 4);
  private textures = new Map<WebGLTexture, { nearest: boolean; mipmapped: boolean; quality?: string; baseLevelOnly?: boolean }>();
  private maxTextureSize = 8192;
  private anisotropy: EXT_texture_filter_anisotropic | null;
  private maxAnisotropy = 1;
  private dynamicData?: Float32Array;
  private dynamicCapacity = 4 * 11 * 6 * 6 * 200;
  private worldProg: WebGLProgram; private spriteProg: WebGLProgram; private partProg: WebGLProgram; private decalProg: WebGLProgram;
  private modelProg?: WebGLProgram;
  models?: ModelLibrary;
  characters?: SpriteLibrary;
  private worldVao: WebGLVertexArrayObject | null = null; private worldCount = 0;
  private worldBuf: WebGLBuffer | null = null;
  private roomWallAtlas?: WebGLTexture;
  private roomWallAtlasRequest = 0;
  private roomWallReady = false;
  private dynVao: WebGLVertexArrayObject; private dynBuf: WebGLBuffer; dynCount = 0;
  private dynamicOverlay?: { vao: WebGLVertexArrayObject; buffer: WebGLBuffer; capacity: number; count: number };
  private quadBuf: WebGLBuffer;
  private spriteVao: WebGLVertexArrayObject; sprites: InstanceBuffer;
  private spellProg: WebGLProgram; private spellVao: WebGLVertexArrayObject; spellSprites: InstanceBuffer;
  private spellOrder: { tex: WebGLTexture; start: number; x: number; y: number; z: number; depth: number }[] = [];
  private sortedSpellData: Float32Array;
  private partVao: WebGLVertexArrayObject; particles: InstanceBuffer; private partAlphaVao: WebGLVertexArrayObject; particlesAlpha: InstanceBuffer;
  private decalVao: WebGLVertexArrayObject; decals: InstanceBuffer;
  private spriteBatches: { textures: WebGLTexture[]; start: number; count: number }[] = [];
  lights: LightU[] = []; time = 0; worldTime?: number; stats = { draws: 0, tris: 0, worldVertices: 0, worldTotal: 0, worldChunks: 0 };
  constructor(public canvas: HTMLCanvasElement, options: { roomWallAtlas?: boolean; spriteQuality?: GraphicsOptions['spriteQuality'] } = {}) {
    // Filter textures correctly on the loading screen, including early uploads.
    if (options.spriteQuality) this.graphics.spriteQuality = options.spriteQuality;
    // Every rendered view clears its buffer. Retaining it and multisampling the
    // already scaled retro scene incurred extra bandwidth on integrated GPUs.
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 is not available in this browser');
    this.gl = gl;
    this.maxTextureSize = gl.getParameter(gl.MAX_RENDERBUFFER_SIZE);
    this.anisotropy = gl.getExtension('EXT_texture_filter_anisotropic');
    if (this.anisotropy) this.maxAnisotropy = gl.getParameter(this.anisotropy.MAX_TEXTURE_MAX_ANISOTROPY_EXT);
    this.worldProg = compile(gl, WORLD_VS, options.roomWallAtlas ? WORLD_ROOM_WALL_FS : WORLD_FS); this.spriteProg = compile(gl, JOINT_SPRITE_VS, SPRITE_FS);
    if (options.roomWallAtlas) {
      this.roomWallAtlas = gl.createTexture() ?? undefined;
      if (this.roomWallAtlas) {
        gl.bindTexture(gl.TEXTURE_2D, this.roomWallAtlas);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      }
    }
    this.spellProg = compile(gl, SPELL_VS, SPELL_FS);
    this.partProg = compile(gl, PARTICLE_VS, PARTICLE_FS); this.decalProg = compile(gl, DECAL_VS, DECAL_FS);
    this.quadBuf = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.5, 0, 0.5, 0, 0.5, 1, -0.5, 0, 0.5, 1, -0.5, 1]), gl.STATIC_DRAW);
    this.sprites = new InstanceBuffer(gl, 20, 2048); this.spriteVao = this.instVao(this.sprites, [4, 4, 4, 4, 4]);
    this.spellSprites = new InstanceBuffer(gl, 20, 256); this.spellVao = this.instVao(this.spellSprites, [4,4,4,4,4]);
    this.sortedSpellData = new Float32Array(this.spellSprites.data.length);
    this.particles = new InstanceBuffer(gl, 12, 4096); this.partVao = this.instVao(this.particles, [4, 4, 4]);
    this.particlesAlpha = new InstanceBuffer(gl, 12, 2048); this.partAlphaVao = this.instVao(this.particlesAlpha, [4, 4, 4]);
    this.decals = new InstanceBuffer(gl, 12, 512); this.decalVao = this.instVao(this.decals, [4, 4, 4]);
    this.dynVao = gl.createVertexArray()!; this.dynBuf = gl.createBuffer()!;
    gl.bindVertexArray(this.dynVao); gl.bindBuffer(gl.ARRAY_BUFFER, this.dynBuf); gl.bufferData(gl.ARRAY_BUFFER, 4 * 11 * 6 * 6 * 200, gl.DYNAMIC_DRAW); this.worldAttribs(); gl.bindVertexArray(null);
  }
  private instVao(ib: InstanceBuffer, sizes: number[]) {
    const gl = this.gl; const vao = gl.createVertexArray()!; gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, ib.buf); let off = 0;
    sizes.forEach((s, i) => { gl.enableVertexAttribArray(i + 1); gl.vertexAttribPointer(i + 1, s, gl.FLOAT, false, ib.stride * 4, off); gl.vertexAttribDivisor(i + 1, 1); off += s * 4; });
    gl.bindVertexArray(null); return vao;
  }
  private worldAttribs() {
    const gl = this.gl; const st = 11 * 4;
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, st, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, st, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, st, 24);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 1, gl.FLOAT, false, st, 40);
  }
  setWorld(data: Float32Array, count: number) {
    const gl = this.gl;
    const packed = packWorldChunks(data, count); this.worldChunks = packed.chunks;
    if (this.worldVao) gl.deleteVertexArray(this.worldVao);
    if (this.worldBuf) gl.deleteBuffer(this.worldBuf);
    this.worldVao = gl.createVertexArray()!; gl.bindVertexArray(this.worldVao);
    this.worldBuf = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, this.worldBuf); gl.bufferData(gl.ARRAY_BUFFER, packed.data, gl.STATIC_DRAW); this.worldAttribs(); gl.bindVertexArray(null); this.worldCount = count;
  }
  get roomWallAtlasReady() { return this.roomWallReady; }
  loadRoomWallAtlas(source: string): Promise<boolean> {
    if (!this.roomWallAtlas) return Promise.resolve(false);
    const request = ++this.roomWallAtlasRequest;
    const image = new Image();
    return new Promise(resolve => {
      image.onerror = () => resolve(false);
      image.onload = () => {
        const gl = this.gl, texture = this.roomWallAtlas;
        if (!texture || request !== this.roomWallAtlasRequest || gl.isContextLost()
          || image.naturalWidth !== ROOM_WALL_ATLAS.width || image.naturalHeight !== ROOM_WALL_ATLAS.height) { resolve(false); return; }
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
        // A cell's 16-pixel mirrored border is still one texel at this level.
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, ROOM_WALL_ATLAS.maxMip);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        this.roomWallReady = true;
        resolve(true);
      };
      image.src = source;
    });
  }
  /** dynamic world geometry (doors, barricades) rebuilt each frame */
  setDynamic(data: Float32Array, count: number, immutable = false) {
    if (immutable && this.dynamicData === data && this.dynCount === count) return;
    this.dynamicData = data; const gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, this.dynBuf);
    if (data.byteLength > this.dynamicCapacity) { this.dynamicCapacity = data.byteLength; gl.bufferData(gl.ARRAY_BUFFER, this.dynamicCapacity, gl.DYNAMIC_DRAW); }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data); this.dynCount = count;
  }
  /** Animated story geometry changes independently of the larger arena mesh. */
  setDynamicOverlay(data: Float32Array, count: number) {
    const gl = this.gl;
    if (!count) {
      if (this.dynamicOverlay) this.dynamicOverlay.count = 0;
      return;
    }
    if (!this.dynamicOverlay) {
      const vao = gl.createVertexArray()!, buffer = gl.createBuffer()!;
      gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      this.worldAttribs(); gl.bindVertexArray(null);
      this.dynamicOverlay = { vao, buffer, capacity: 0, count: 0 };
    }
    const overlay = this.dynamicOverlay;
    gl.bindBuffer(gl.ARRAY_BUFFER, overlay.buffer);
    if (data.byteLength > overlay.capacity) {
      overlay.capacity = data.byteLength;
      gl.bufferData(gl.ARRAY_BUFFER, overlay.capacity, gl.DYNAMIC_DRAW);
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, count * 11);
    overlay.count = count;
  }
  createTexture(src: TexImageSource, nearest = false, baseLevelOnly = false): WebGLTexture {
    const gl = this.gl; const t = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, nearest ? gl.NEAREST : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, nearest ? gl.NEAREST : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.textures.set(t, { nearest, mipmapped:false,baseLevelOnly }); this.filterTexture(t); return t;
  }
  deleteTexture(tex: WebGLTexture) {this.gl.deleteTexture(tex);this.textures.delete(tex);}
  private filterTexture(tex: WebGLTexture) {
    const record = this.textures.get(tex); if (!record || record.quality === this.graphics.spriteQuality) return;
    const gl = this.gl, nearest = record.nearest || this.graphics.spriteQuality === 'pixel';
    gl.bindTexture(gl.TEXTURE_2D, tex);
    // Lowest never samples mip levels: avoid their initial GPU work and 1/3
    // extra texture memory. Generate once if smooth/high is selected later.
    if(!nearest && !record.baseLevelOnly && !record.mipmapped){gl.generateMipmap(gl.TEXTURE_2D);record.mipmapped=true;}
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, nearest ? gl.NEAREST : record.baseLevelOnly ? gl.LINEAR : gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, nearest ? gl.NEAREST : gl.LINEAR);
    if (this.anisotropy) gl.texParameterf(gl.TEXTURE_2D, this.anisotropy.TEXTURE_MAX_ANISOTROPY_EXT, this.graphics.spriteQuality === 'high' && !nearest ? Math.min(8, this.maxAnisotropy) : 1);
    record.quality = this.graphics.spriteQuality;
  }
  applyGraphics(graphics: GraphicsOptions, rollback?: (level: GraphicsOptions['spriteResolution']) => void) {
    const previous = this.graphics;
    if (graphics.resolution !== previous.resolution || graphics.renderScale !== previous.renderScale ||
        graphics.frameLimit !== previous.frameLimit || graphics.adaptiveCombatResolution !== previous.adaptiveCombatResolution) {
      this.combatRenderScale.reset();
    }
    this.graphics = { ...graphics };
    // Audio and input controls also apply settings. Avoid re-querying every
    // WebGL texture or restarting native frame pacing on unrelated changes.
    if (graphics.spriteQuality !== previous.spriteQuality) {
      for (const tex of this.textures.keys()) { if (this.gl.isTexture(tex)) this.filterTexture(tex); else this.textures.delete(tex); }
    }
    this.resize();
    if (this.sentFrameLimit !== graphics.frameLimit) {
      const limit = this.sentFrameLimit = graphics.frameLimit;
      void nativeDesktop()?.invoke('set_game_frame_limit',{limit}).catch(()=>{if(this.sentFrameLimit===limit)this.sentFrameLimit=undefined;});
    }
    const characters=this.characters,level=graphics.spriteResolution;
    if(!characters || (this.pendingDetail?.library===characters && this.pendingDetail.level===level)
      || (!this.pendingDetail && characters.ready && characters.resolution===level))return;
    // A repeated change back to the current level still cancels an in-flight
    // decode. Only the latest request may change the saved preference.
    const request=this.pendingDetail={library:characters,level,rollback};
    const report=(message:string,error=false)=>{
      if(typeof window!=='undefined' && typeof window.dispatchEvent==='function')window.dispatchEvent(new CustomEvent('barbelo-sprite-resolution-status',{detail:{resolution:characters?.resolution,message,error}}));
    };
    if(characters.ready && characters.resolution!==level)report('Loading sprite textures… The current textures stay visible until ready.');
    void characters.setResolution(level).then(()=>{
      if(this.pendingDetail!==request)return;
      this.pendingDetail=undefined;
      if(this.characters===characters && characters.ready && characters.resolution===level)report(`Sprite textures ready · ${characters.resolution==='original'?'original detail':characters.resolution==='low'?'half resolution':'quarter resolution'}.`);
    },error=>{
      if(this.pendingDetail!==request || this.characters!==characters)return;
      this.pendingDetail=undefined;
      this.graphics.spriteResolution=characters.resolution;
      rollback?.(characters.resolution);
      console.error('Unable to change sprite resolution',error);
      report('Unable to load sprite textures: '+String(error)+'. The previous detail remains in use.',true);
    });
  }
  /** Exact support radius of the rotated billboard, including off-centre palms.
   * No centre-only culling: even a large weapon crossing a screen edge stays. */
  spriteVisible(x:number,y:number,z:number,w:number,h:number,px:number,py:number,rotation:number) {
    if(!this.spriteCulling)return true;
    const c=Math.cos(rotation),s=Math.sin(rotation),qx=(.5-px)*w,qy=(py-.5)*h;
    const side=c*qx+s*qy,cx=x+this.viewRightX*side,cy=y-s*qx+c*qy,cz=z+this.viewRightZ*side;
    for(let i=0;i<this.viewPlanes.length;i++) {
      const p=this.viewPlanes[i],right=this.viewPlaneRight[i];
      const radius=Math.abs(right*c-p[1]*s)*w*.5+Math.abs(right*s+p[1]*c)*h*.5;
      if(p[0]*cx+p[1]*cy+p[2]*cz+p[3]+radius<-.01)return false;
    }
    return true;
  }
  private U(p: WebGLProgram, name: string) {
    let cache = this.locations.get(p); if (!cache) { cache = new Map(); this.locations.set(p, cache); }
    if (!cache.has(name)) cache.set(name, this.gl.getUniformLocation(p, name));
    return cache.get(name)!;
  }
  /** Legacy ?rs=0.5 diagnostic override; normal play uses Settings › Graphics. */
  static resolutionScale = (() => { try { const v = Number(new URLSearchParams(location.search).get('rs')); return v > 0.2 && v <= 2 ? v : 1; } catch { return 1; } })();
  updateCombatResolution(gapMs: number, fighting: boolean) {
    if (this.graphics.adaptiveCombatResolution && Renderer.resolutionScale === 1) {
      this.combatRenderScale.sample(gapMs, this.graphics.frameLimit, fighting);
    }
  }
  resize() {
    const scale = Renderer.resolutionScale !== 1 ? Renderer.resolutionScale
      : this.graphics.renderScale * (this.graphics.adaptiveCombatResolution ? this.combatRenderScale.factor : 1);
    const [w, h] = renderDimensions(this.canvas.clientWidth, this.canvas.clientHeight, window.devicePixelRatio || 1,
      this.graphics, scale, this.maxTextureSize);
    if (w !== this.canvas.width || h !== this.canvas.height) { this.canvas.width = w; this.canvas.height = h; }
    this.w = w; this.h = h;
  }
  beginSprites() { this.sprites.count = 0; this.spriteBatches.length = 0; }
  beginSpells() { this.spellSprites.count = 0; this.spellOrder.length = 0; }
  spellSprite(tex: WebGLTexture, x: number, y: number, z: number, size: number, uv: readonly number[], alpha: number, angle = 0) {
    if(this.spellSprites.count >= this.spellSprites.max) return;
    this.spellOrder.push({ tex, start: this.spellSprites.count, x, y, z, depth: 0 });
    this.spellSprites.push(x,y,z,size,...uv,1,1,1,alpha,size,0,.5,1,.5,angle,0,0);
  }
  /** Preserve sprite and attachment submission order while sharing texture slots. */
  sprite(tex: WebGLTexture, x: number, y: number, z: number, w: number, h: number, u0: number, v0: number, u1: number, v1: number, r: number, g: number, b: number, a: number, flash: number, pivotY: number, emis = 0, pivotX = .5, rotation = 0) {
    if (this.sprites.count >= this.sprites.max) throw new Error('Character sprite capacity exceeded');
    let batch = this.spriteBatches[this.spriteBatches.length - 1];
    let slot = batch?.textures.indexOf(tex) ?? -1;
    if (!batch || (slot < 0 && batch.textures.length === SPRITE_TEXTURE_UNITS)) {
      batch = { textures: [], start: this.sprites.count, count: 0 };
      this.spriteBatches.push(batch);
    }
    if (slot < 0) {
      slot = batch.textures.length;
      batch.textures.push(tex);
    }
    this.sprites.push(x, y, z, w, u0, v0, u1, v1, r, g, b, a, h, flash, pivotY, emis, pivotX, rotation, slot, 0);
    batch.count++;
  }
  private uniforms(p: WebGLProgram, vp: Mat4, eye: number[], scene: SceneU) {
    const gl = this.gl; const U = (n: string) => this.U(p, n);
    gl.uniformMatrix4fv(U('uViewProj'), false, vp);
    gl.uniform3fv(U('uEye'), eye); gl.uniform1f(U('uTime'), this.worldTime ?? this.time);
    gl.uniform3fv(U('uSunDir'), scene.sunDir); gl.uniform3fv(U('uSunCol'), scene.sunCol); gl.uniform3fv(U('uSkyCol'), scene.skyCol); gl.uniform3fv(U('uGroundCol'), scene.groundCol);
    gl.uniform3fv(U('uFogCol'), scene.fogCol); gl.uniform1f(U('uFogDensity'), scene.fogDensity); gl.uniform1f(U('uFogHeight'), scene.fogHeight);
    gl.uniform1f(U('uLibraryWorld'), scene.library === false ? 0 : 1);
    gl.uniform1f(U('uSceneryDetail'), this.graphics.sceneryDetail==='low'?0:1);
    gl.uniform4fv(U('uLightPos'), this.lightPositions); gl.uniform4fv(U('uLightCol'), this.lightColors); gl.uniform1i(U('uLightCount'), Math.min(this.graphics.lights,this.lights.length));
  }
  render(vp: Mat4, eye: number[], camRight: number[], camUp: number[], camFwd: number[], scene: SceneU, viewport?: RenderViewport, firstPerson?: FirstPersonPass) {
    const gl = this.gl; this.stats.draws = 0; this.stats.worldVertices = 0; this.stats.worldTotal = this.worldCount; this.stats.worldChunks = this.worldChunks.length;
    const v = viewport ?? { x: 0, y: 0, w: this.w, h: this.h, clear: true };
    this.viewPlanes=frustumPlanes(vp);const rightLength=Math.hypot(camRight[0],camRight[2])||1;
    this.viewRightX=camRight[0]/rightLength;this.viewRightZ=camRight[2]/rightLength;
    for(let i=0;i<this.viewPlanes.length;i++){
      const p=this.viewPlanes[i];this.viewPlaneRight[i]=p[0]*this.viewRightX+p[2]*this.viewRightZ;
    }
    // All programs in this view use the same light selection.
    const lp=this.lightPositions,lc=this.lightColors,n=Math.min(this.graphics.lights,this.lights.length);
    lp.fill(0,n*4);lc.fill(0,n*4);
    for(let i=0;i<n;i++){
      const l=this.lights[i],j=i*4;
      lp[j]=l.x;lp[j+1]=l.y;lp[j+2]=l.z;lp[j+3]=l.r;
      lc[j]=l.cr;lc[j+1]=l.cg;lc[j+2]=l.cb;lc[j+3]=l.i;
    }
    if (this.characters) {
      this.beginSprites();
      this.characters.emit(this, Math.atan2(camFwd[0], camFwd[2]), eye, viewport?.id ?? `${v.x}:${v.y}`, camRight, firstPerson?.hideEntity);
    }
    gl.enable(gl.SCISSOR_TEST); gl.scissor(v.x, v.y, v.w, v.h); gl.viewport(v.x, v.y, v.w, v.h);
    if (v.clear !== false) { gl.clearColor(scene.fogCol[0], scene.fogCol[1], scene.fogCol[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); }
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND); gl.depthMask(true);
    // world
    gl.useProgram(this.worldProg); this.uniforms(this.worldProg, vp, eye, scene);
    if (this.roomWallAtlas) {
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.roomWallAtlas);
      gl.uniform1i(this.U(this.worldProg, 'uRoomWallAtlas'), 0);
      gl.uniform1i(this.U(this.worldProg, 'uRoomWallAtlasReady'), Number(this.roomWallReady));
    }
    if (this.worldVao && this.worldCount) {
      gl.bindVertexArray(this.worldVao); const planes = this.viewPlanes;
      let start = 0, count = 0;
      const flush = () => { if (count) { gl.drawArrays(gl.TRIANGLES, start, count); this.stats.draws++; this.stats.worldVertices += count; count = 0; } };
      for (const chunk of this.worldChunks) {
        if (this.worldCulling && !chunkVisible(chunk, planes)) { flush(); continue; }
        if (!count) start = chunk.start; count += chunk.count;
      }
      flush();
    }
    if (this.dynCount) { gl.bindVertexArray(this.dynVao); gl.drawArrays(gl.TRIANGLES, 0, this.dynCount); this.stats.draws++; }
    if (this.dynamicOverlay?.count) {
      gl.bindVertexArray(this.dynamicOverlay.vao);
      gl.drawArrays(gl.TRIANGLES, 0, this.dynamicOverlay.count); this.stats.draws++;
    }
    gl.disable(gl.CULL_FACE);
    // Opaque/dither-faded, depth-correct, genuinely skinned 3D characters.
    if (this.models?.draws.length) {
      const p=this.modelProg ??= compile(gl, MODEL_VS, MODEL_FS); gl.useProgram(p); this.uniforms(p,vp,eye,scene);
      const matrix=this.U(p,'uModel'), bones=this.U(p,'uBones[0]');
      const tint=this.U(p,'uTint'), flash=this.U(p,'uFlash'), emissive=this.U(p,'uEmissive'), unarmed=this.U(p,'uUnarmed');
      const textured=this.U(p,'uTextured');
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D,this.models.texture ?? null); gl.uniform1i(this.U(p,'uModelAtlas'),0);
      for(const draw of this.models.draws) {
        const m=draw.matrix, x=m[12], y=m[13]+1, z=m[14];
        const w=vp[3]*x+vp[7]*y+vp[11]*z+vp[15], cx=vp[0]*x+vp[4]*y+vp[8]*z+vp[12], cy=vp[1]*x+vp[5]*y+vp[9]*z+vp[13];
        // Keep the immense serpents; cull small actors outside each player's view.
        if(draw.mesh.meta.rig!=='serpent' && (w < -3 || Math.abs(cx)>Math.abs(w)+5 || Math.abs(cy)>Math.abs(w)+6)) continue;
        gl.uniformMatrix4fv(matrix,false,m);gl.uniformMatrix4fv(bones,false,draw.palette);
        gl.uniform1i(textured,this.models.texture && draw.mesh.meta.vertexStride===56 ? 1 : 0);
        // A wall-compressed camera must not be filled by the hero's solid back.
        // Evaluate per view so P2's camera never fades the wrong character.
        const nearFade=draw.cameraFade ? Math.max(.12,Math.min(1,(Math.hypot(eye[0]-x,eye[2]-z)-.6)/1.35)) : 1;
        gl.uniform4f(tint,draw.tint[0],draw.tint[1],draw.tint[2],draw.tint[3]*nearFade);gl.uniform1f(flash,draw.flash);gl.uniform1f(emissive,draw.emissive);gl.uniform1i(unarmed,draw.unarmed?1:0);
        gl.bindVertexArray(draw.mesh.vao);gl.drawArrays(gl.TRIANGLES,0,draw.mesh.count);this.stats.draws++;
      }
    }
    // decals (shadows, telegraphs) — blended, no depth write
    gl.enable(gl.BLEND); gl.depthMask(false);
    if (this.decals.count) { gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.useProgram(this.decalProg); this.uniforms(this.decalProg, vp, eye, scene); this.decals.upload(); gl.bindVertexArray(this.decalVao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.decals.count); this.stats.draws++; }
    // sprites (alpha-tested, depth write)
    gl.disable(gl.BLEND); gl.depthMask(true);
    if (this.sprites.count) {
      gl.useProgram(this.spriteProg); this.uniforms(this.spriteProg, vp, eye, scene); gl.uniform3fv(this.U(this.spriteProg, 'uCamRight'), camRight); gl.uniform3fv(this.U(this.spriteProg, 'uCamFwd'), camFwd);
      this.sprites.upload(); gl.bindVertexArray(this.spriteVao);
      for (let unit = 0; unit < SPRITE_TEXTURE_UNITS; unit++) gl.uniform1i(this.U(this.spriteProg, unit ? `uTex${unit}` : 'uTex'), unit);
      const stride = this.sprites.stride * Float32Array.BYTES_PER_ELEMENT;
      for (const batch of this.spriteBatches) {
        for (let unit = 0; unit < batch.textures.length; unit++) {
          gl.activeTexture(gl.TEXTURE0 + unit);
          gl.bindTexture(gl.TEXTURE_2D, batch.textures[unit]);
        }
        for (let loc = 1; loc <= 5; loc++) gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, stride, batch.start * stride + (loc - 1) * 16);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, batch.count); this.stats.draws++;
      }
      gl.activeTexture(gl.TEXTURE0);
    }
    // Transparent spell sprites, independently depth-sorted for each split-screen view.
    gl.enable(gl.BLEND); gl.depthMask(false);
    if(this.spellSprites.count) {
      gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA); gl.useProgram(this.spellProg); this.uniforms(this.spellProg,vp,eye,scene);
      gl.uniform3fv(this.U(this.spellProg,'uCamRight'),camRight); gl.uniform3fv(this.U(this.spellProg,'uCamUp'),camUp);
      const { data, stride } = this.spellSprites;
      const order = this.spellOrder, packed = this.sortedSpellData, byteStride = stride * Float32Array.BYTES_PER_ELEMENT;
      for (const spell of order) {
        spell.depth = (spell.x - eye[0]) * camFwd[0] + (spell.y - eye[1]) * camFwd[1] + (spell.z - eye[2]) * camFwd[2];
      }
      order.sort((a, b) => b.depth - a.depth || a.start - b.start);
      for (let i = 0; i < order.length; i++) {
        const src = order[i].start * stride, dst = i * stride;
        for (let j = 0; j < stride; j++) packed[dst + j] = data[src + j];
      }
      this.spellSprites.upload(packed); gl.bindVertexArray(this.spellVao); gl.activeTexture(gl.TEXTURE0); gl.uniform1i(this.U(this.spellProg,'uTex'),0);
      // Batch only adjacent atlas matches in the existing back-to-front order.
      // A different atlas between two spells must still blend between them.
      for (let start = 0; start < order.length;) {
        const { tex } = order[start];
        let end = start + 1;
        while (end < order.length && order[end].tex === tex) end++;
        gl.bindTexture(gl.TEXTURE_2D, tex);
        for (let loc = 1; loc <= 5; loc++) gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, byteStride, start * byteStride + (loc - 1) * 16);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, end - start); this.stats.draws++;
        start = end;
      }
    }
    // particles: alpha (smoke, blood) then additive (sparks, magic, flashes)
    gl.enable(gl.BLEND); gl.depthMask(false); gl.useProgram(this.partProg); this.uniforms(this.partProg, vp, eye, scene);
    gl.uniform3fv(this.U(this.partProg, 'uCamRight'), camRight); gl.uniform3fv(this.U(this.partProg, 'uCamUp'), camUp);
    if (this.particlesAlpha.count) { gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); this.particlesAlpha.upload(); gl.bindVertexArray(this.partAlphaVao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.particlesAlpha.count); this.stats.draws++; }
    if (this.particles.count) { gl.blendFunc(gl.ONE, gl.ONE); this.particles.upload(); gl.bindVertexArray(this.partVao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.particles.count); this.stats.draws++; }
    gl.depthMask(true); gl.disable(gl.BLEND);
    if (firstPerson) {
      // Preserve world color and the other player's viewport. The gun and its
      // hands still depth-test against one another in this viewport.
      gl.clear(gl.DEPTH_BUFFER_BIT);
      this.stats.draws += firstPerson.draw(v.w, v.h) ?? 0;
    }
    gl.bindVertexArray(null); gl.disable(gl.SCISSOR_TEST);
  }
  /** Mode changes reuse the canvas/context; release old GPU resources first. */
  dispose() {
    const pending=this.pendingDetail;
    this.pendingDetail=undefined;
    if(pending && pending.library===this.characters && pending.level!==pending.library.resolution)
      pending.rollback?.(pending.library.resolution);
    const gl = this.gl;
    if (this.roomWallAtlas) gl.deleteTexture(this.roomWallAtlas);
    this.roomWallAtlas = undefined; this.roomWallReady = false;
    for (const p of [this.worldProg,this.spriteProg,this.spellProg,this.partProg,this.decalProg,this.modelProg]) if(p)gl.deleteProgram(p);
    for (const vao of [this.worldVao,this.dynVao,this.spriteVao,this.spellVao,this.partVao,this.partAlphaVao,this.decalVao]) if(vao)gl.deleteVertexArray(vao);
    for (const buf of [this.worldBuf,this.dynBuf,this.quadBuf,this.sprites.buf,this.spellSprites.buf,this.particles.buf,this.particlesAlpha.buf,this.decals.buf]) if(buf)gl.deleteBuffer(buf);
    if (this.dynamicOverlay) {
      gl.deleteVertexArray(this.dynamicOverlay.vao);
      gl.deleteBuffer(this.dynamicOverlay.buffer);
      this.dynamicOverlay = undefined;
    }
    for (const tex of this.textures.keys()) gl.deleteTexture(tex); this.textures.clear(); this.locations.clear(); this.worldChunks = []; this.dynamicData = undefined;
  }
}
