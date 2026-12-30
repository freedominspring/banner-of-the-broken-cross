import { clamp, lerp, mat4, mul, perspective, smoothstep, type Mat4, type Vec3 } from '../../engine/math';
import { MeshBuilder } from '../../engine/render/mesh';
import { decodeModel, type ModelAsset } from '../../engine/render/models';
import type { FirstPersonPass } from '../../engine/render/renderer';
import type { GunState, Player } from '../types';
import firearmModels from '../data/firearm-models.json';

export interface FirstPersonWeaponFrame {
  player: Player;
  time: number;
  dt: number;
  movement?: number;
  look?: readonly [number, number];
  fov?: number;
  hiddenEntity?: number;
}

type Firearm = keyof typeof firearmModels;
const firearmKinds = Object.keys(firearmModels) as Firearm[];
type Part = 'body' | 'magazine' | 'action' | 'coils';
type ModelParts = Partial<Record<Part, Float32Array>>;
type GpuPart = { vao: WebGLVertexArrayObject; buffer: WebGLBuffer; count: number };
type ViewState = { gun?: GunState; reload: number; chamberEnd: number; chamberDuration: number; vent: number; ventDuration: number; stride: number; sway: [number, number] };
const metal = [.23, .24, .23], lightMetal = [.47, .44, .37], grip = [.17, .12, .084];
const arm = [.21, .15, .108], skin = [.60, .39, .26];

export function firstPersonFirearm(gun: GunState | undefined): Firearm | undefined {
  if (gun?.def.cls !== 'gun' || !gun.def.gun) return;
  const kind = gun.def.gun.cls ?? gun.def.gun.sound;
  return kind === 'lmg' ? 'rifle' : firearmKinds.find(id => id === kind);
}

/** Progress comes from the simulation. No animation grants or spends ammo. */
export function firstPersonWeaponMotion(gun: GunState, time: number, ventDuration: number, chamberProgress = 1) {
  const kind = firstPersonFirearm(gun), stats = gun.def.gun!;
  const reloading = gun.reloadT > 0 && gun.reloadDur > 0;
  const phase = reloading ? clamp(1 - gun.reloadT / gun.reloadDur, 0, 1) : 1;
  const age = gun.shotIndex > 0 ? Math.max(0, time - gun.lastShot) : Infinity;
  const recoil = Math.pow(1 - clamp(age / .20, 0, 1), 2) * clamp(.35 + stats.recoil * .37, 0, 1.25);
  const removal = smoothstep(.07, .23, phase);
  const seat = kind === 'pistol' ? .55 : .60;
  const insertion = smoothstep(.33, seat, phase);
  const magazine: Vec3 = !reloading || gun.magIn ? [0, 0, 0] : phase < .30
    ? [-.06 * removal, -.31 * removal, .06 * removal]
    : [-.23 * (1 - insertion), -.35 * (1 - insertion), .11 * (1 - insertion)];
  const settling = reloading ? Math.sin(phase * Math.PI) : 0;
  const chamber = kind === 'shotgun' ? chamberProgress > 0 && chamberProgress < 1 ? Math.sin(chamberProgress * Math.PI) : 0
    : gun.reloadEmpty && reloading ? smoothstep(seat + .12, .78, phase) * (1 - smoothstep(.82, 1, phase)) : 0;
  const cycle = kind === 'shotgun' ? smoothstep(.10, .23, age) * (1 - smoothstep(.24, .49, age)) : 0;
  const ventPhase = gun.overheat > 0 ? clamp(1 - gun.overheat / Math.max(ventDuration, .001), 0, 1) : 1;
  const vent = gun.overheat > 0 ? smoothstep(0, .18, ventPhase) * (1 - smoothstep(.80, 1, ventPhase)) : 0;
  return {
    phase, reloading, recoil, settling, magazine, magazineVisible: !reloading || gun.magIn || phase < .24 || phase >= .33,
    chamber: Math.max(chamber, cycle), shell: reloading && !!stats.perShell && phase > .12 && phase < .86,
    shellTravel: smoothstep(.16, .77, phase), vent, flash: age < .045 ? 1 - age / .045 : 0,
  };
}

/** Decode the shipped attachment in the artist's rest pose. The original
 * detachable magazine, pistol slide, shotgun fore-end and energy coils are
 * mesh components and use their existing art for movement in first person. */
export function splitFirstPersonFirearm(asset: ModelAsset, kind: Firearm): ModelParts {
  const stride = asset.meta.vertexStride ?? 48;
  const raw = new DataView(asset.vertices.buffer, asset.vertices.byteOffset, asset.vertices.byteLength);
  const output: Partial<Record<Part, number[]>> = {};
  for (let triangle = 0; triangle < asset.meta.vertices; triangle += 3) {
    const part = triangle < 324 && kind !== 'pistol' ? 'magazine'
      : kind === 'pistol' && triangle < 648 ? 'action'
      : kind === 'shotgun' && triangle >= 1104 && triangle < 1428 ? 'action'
      : kind === 'energy' && triangle >= 324 && triangle < 1944 ? 'coils' : 'body';
    if (kind === 'shotgun' && part === 'magazine') continue;
    const vertices = output[part] ??= [];
    for (let v = triangle; v < triangle + 3; v++) {
      const i = v * stride;
      // The Blender rest attachment points down the character's local Y.
      // Rotate it to camera forward (-Z) around the original right grip.
      vertices.push(.52 - raw.getFloat32(i, true), raw.getFloat32(i + 8, true) - .07, raw.getFloat32(i + 4, true) - .84,
        -raw.getFloat32(i + 12, true), raw.getFloat32(i + 20, true), raw.getFloat32(i + 16, true),
        raw.getUint8(i + 24) / 255, raw.getUint8(i + 25) / 255, raw.getUint8(i + 26) / 255,
        raw.getFloat32(i + 36, true), raw.getFloat32(i + 40, true), raw.getFloat32(i + 44, true));
    }
  }
  return Object.fromEntries(Object.entries(output).map(([key, value]) => [key, new Float32Array(value)]));
}

const VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec3 aColor;
layout(location=3) in vec3 aSurface;
uniform mat4 uProjection, uModel;
out vec3 vPos, vNormal, vColor, vSurface;
void main(){
  vec4 p = uModel * vec4(aPos,1.0);
  vPos=p.xyz; vNormal=mat3(uModel)*aNormal; vColor=aColor; vSurface=aSurface;
  gl_Position=uProjection*p;
}`;
const FS = `#version 300 es
precision highp float;
in vec3 vPos, vNormal, vColor, vSurface;
uniform vec3 uTint;
uniform float uGlow;
out vec4 outColor;
void main(){
  vec3 normal=normalize(vNormal), eye=normalize(-vPos), main=normalize(vec3(-.32,.78,.53));
  vec3 pigment=vColor*uTint;
  float diffuse=max(0.0,dot(normal,main)), rim=pow(1.0-max(0.0,dot(normal,eye)),2.0);
  vec3 halfVector=normalize(main+eye);
  float highlight=pow(max(0.0,dot(normal,halfVector)),mix(60.0,9.0,vSurface.x));
  vec3 shade=pigment*(vec3(.66,.69,.74)+vec3(.70,.59,.44)*diffuse+rim*.15+vSurface.z*.56+uGlow);
  shade+=mix(vec3(.17),pigment,vSurface.y*.75)*highlight*(.18+vSurface.y*.65);
  outColor=vec4(shade,1.0);
}`;

function program(gl: WebGL2RenderingContext): WebGLProgram | undefined {
  const p = gl.createProgram();
  if (!p) return;
  for (const [type, source] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]] as const) {
    const shader = gl.createShader(type);
    if (!shader) { gl.deleteProgram(p); return; }
    gl.shaderSource(shader, source); gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) { gl.deleteShader(shader); gl.deleteProgram(p); return; }
    gl.attachShader(p, shader); gl.deleteShader(shader);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { gl.deleteProgram(p); return; }
  return p;
}

function meshData(mesh: MeshBuilder, roughness = .82, metallic = .0, glow = 0) {
  const data = new Float32Array(mesh.count * 12);
  for (let i = 0; i < mesh.count; i++) {
    data.set(mesh.data.slice(i * 11, i * 11 + 9), i * 12);
    data.set([roughness, metallic, glow], i * 12 + 9);
  }
  return data;
}

function taper(mesh: MeshBuilder, a: Vec3, b: Vec3, ra: number, rb: number, color: number[]) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], norm = Math.hypot(dx, dy, dz);
  const across = Math.hypot(dz, dy);
  const tangent: Vec3 = across > 1e-5 ? [0, dz / across, -dy / across] : [0, 1, 0];
  const up: Vec3 = [(dy * tangent[2] - dz * tangent[1]) / norm, -dx * tangent[2] / norm, dx * tangent[1] / norm];
  const radial = (angle: number) => tangent.map((v, i) => v * Math.cos(angle) + up[i] * Math.sin(angle));
  const point = (p: Vec3, r: number, n: number[]) => p.map((v, i) => v + r * n[i]);
  for (let side = 0; side < 8; side++) {
    const angle = side * Math.PI / 4, n0 = radial(angle), n1 = radial(angle + Math.PI / 4);
    mesh.quad(point(a, ra, n0), point(b, rb, n0), point(b, rb, n1), point(a, ra, n1), radial(angle + Math.PI / 8), color, 0);
  }
}

function handGeometry(side: number) {
  const mesh = new MeshBuilder();
  taper(mesh, [side * .16, -.28, .37], [side * .035, -.063, .085], .093, .058, arm);
  taper(mesh, [side * .045, -.077, .10], [side * .025, -.044, .046], .061, .054, grip);
  taper(mesh, [side * .030, -.047, .064], [side * .020, -.026, -.023], .052, .038, skin);
  for (let i = 0; i < 4; i++) {
    const z = -.043 + .027 * i;
    taper(mesh, [side * .025, -.013, z], [-side * .026, .008, z], .016, .014, skin);
    taper(mesh, [-side * .026, .008, z], [-side * .035, -.027, z], .014, .010, skin);
  }
  taper(mesh, [side * .033, -.016, .027], [side * .004, .027, .012], .021, .014, skin);
  return meshData(mesh);
}

function pose(out: Mat4, x: number, y: number, z: number, pitch: number, yaw: number, roll: number, size = 1) {
  const cx = Math.cos(pitch), sx = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw), cz = Math.cos(roll), sz = Math.sin(roll);
  // Yaw around the eye's vertical axis, then pitch and wrist roll.
  out.set([(cy * cz + sy * sx * sz) * size, cx * sz * size, (-sy * cz + cy * sx * sz) * size, 0,
    (-cy * sz + sy * sx * cz) * size, cx * cz * size, (sy * sz + cy * sx * cz) * size, 0,
    sy * cx * size, -sx * size, cy * cx * size, 0, x, y, z, 1]);
}

export class FirstPersonWeapon {
  private readonly firearmParts = new Map<Firearm, Partial<Record<Part, GpuPart>>>();
  private readonly buffers: GpuPart[] = [];
  private readonly states = new WeakMap<Player, ViewState>();
  private readonly projection = mat4();
  private readonly mount = mat4();
  private readonly local = mat4();
  private readonly transform = mat4();
  private loading?: Promise<void>;
  private disposed = false;
  private shader?: WebGLProgram;
  private uniforms?: Record<'projection' | 'model' | 'tint' | 'glow', WebGLUniformLocation | null>;
  private builtins?: { right: GpuPart; left: GpuPart; pistolMag: GpuPart; bolt: GpuPart; tube: GpuPart; shell: GpuPart; valve: GpuPart; flash: GpuPart };

  constructor(private readonly gl: WebGL2RenderingContext) {}

  get ready() { return this.firearmParts.size === firearmKinds.length; }

  preload(): Promise<void> {
    if (this.disposed) return Promise.resolve();
    return this.loading ??= Promise.all(firearmKinds.map(async kind => {
      try {
        const response = await fetch(`./models/${firearmModels[kind]}`);
        if (!response.ok || this.disposed) return;
        const asset = decodeModel(await response.arrayBuffer());
        if (this.disposed || asset.meta.id !== `weapon_${kind}`) return;
        const parts = splitFirstPersonFirearm(asset, kind);
        const gpu: Partial<Record<Part, GpuPart>> = {};
        for (const [part, data] of Object.entries(parts) as [Part, Float32Array][]) gpu[part] = this.upload(data);
        if (gpu.body) this.firearmParts.set(kind, gpu);
      } catch (error) {
        if (!this.disposed) console.warn(`First-person ${kind} model unavailable`, error);
      }
    })).then(() => undefined);
  }

  pass(frame: FirstPersonWeaponFrame): FirstPersonPass {
    return { hideEntity: frame.hiddenEntity ?? frame.player.e, draw: (width, height) => this.draw(frame, width, height) };
  }

  private upload(data: Float32Array): GpuPart | undefined {
    if (this.disposed || this.gl.isContextLost() || !data.length) return;
    const gl = this.gl, buffer = gl.createBuffer(), vao = gl.createVertexArray();
    if (!buffer || !vao) { if (buffer) gl.deleteBuffer(buffer); if (vao) gl.deleteVertexArray(vao); return; }
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    for (let i = 0; i < 4; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 48, i * 12); }
    gl.bindVertexArray(null);
    const part = { vao, buffer, count: data.length / 12 }; this.buffers.push(part);
    return part;
  }

  private setup() {
    if (this.builtins && this.uniforms) return true;
    const gl = this.gl;
    this.shader ??= program(gl);
    if (!this.shader) return false;
    const uniform = (name: string) => gl.getUniformLocation(this.shader!, name);
    this.uniforms = { projection: uniform('uProjection'), model: uniform('uModel'), tint: uniform('uTint'), glow: uniform('uGlow') };
    const block = (min: Vec3, max: Vec3, color: number[], light = 0) => {
      const m = new MeshBuilder(); m.box(...min, ...max, color, 0, [1, 1, 1, 1, 1, 1]);
      return this.upload(meshData(m, .65, .62, light));
    };
    const right = this.upload(handGeometry(1)), left = this.upload(handGeometry(-1));
    const pistolMag = block([-.026, -.13, -.033], [.026, -.103, .023], metal);
    const bolt = block([.050, .005, -.205], [.088, .041, -.123], metal);
    const valve = block([-.069, .002, -.234], [-.051, .042, -.154], lightMetal);
    const tube = new MeshBuilder(); taper(tube, [0, -.045, -.22], [0, -.045, -.78], .025, .020, metal);
    const tubePart = this.upload(meshData(tube, .65, .62));
    const shell = new MeshBuilder();
    taper(shell, [0, 0, -.028], [0, 0, .010], .016, .016, [.60, .15, .08]);
    taper(shell, [0, 0, .010], [0, 0, .022], .017, .017, [.74, .51, .22]);
    const shellPart = this.upload(meshData(shell, .66, .33));
    const flash = new MeshBuilder();
    taper(flash, [0, 0, .012], [0, 0, -.095], .035, .005, [1, .66, .24]);
    const flashPart = this.upload(meshData(flash, .99, 0, 1.8));
    if (!right || !left || !pistolMag || !bolt || !tubePart || !shellPart || !valve || !flashPart) return false;
    this.builtins = { right, left, pistolMag, bolt, tube: tubePart, shell: shellPart, valve, flash: flashPart };
    return true;
  }

  private draw(frame: FirstPersonWeaponFrame, width: number, height: number) {
    if (this.disposed || this.gl.isContextLost() || width <= 0 || height <= 0 || !this.setup()) return 0;
    const player = frame.player;
    if (player.state === 'down' || player.state === 'dead') return 0;
    const weapon = player.mode === 'gun' ? player.spoils[player.gunSlot]?.gun : undefined, kind = firstPersonFirearm(weapon);
    const motion = this.states.get(player) ?? { reload: 0, chamberEnd: -1, chamberDuration: 1, vent: 0, ventDuration: 1, stride: 0, sway: [0, 0] };
    this.states.set(player, motion);
    if (motion.gun !== weapon) { motion.gun = weapon; motion.reload = 0; motion.chamberEnd = -1; motion.vent = 0; }
    if (weapon) {
      if (kind === 'shotgun' && motion.reload > 0 && weapon.reloadT <= 0 && weapon.reloadEmpty && weapon.cooldown > 0) {
        motion.chamberDuration = weapon.cooldown; motion.chamberEnd = frame.time + weapon.cooldown;
      }
      if (weapon.overheat > motion.vent + .001) motion.ventDuration = weapon.overheat;
      motion.reload = weapon.reloadT; motion.vent = weapon.overheat;
    }
    const move = clamp(frame.movement ?? 0, 0, 1), dt = clamp(frame.dt, 0, .10);
    const aim = kind ? smoothstep(0, 1, player.adsT) : 0;
    motion.stride = (motion.stride + 8 * dt * move) % (2 * Math.PI);
    const damping = 1 - Math.exp(-dt * 17), input = frame.look ?? [0, 0];
    for (const axis of [0, 1] as const) motion.sway[axis] = lerp(motion.sway[axis], clamp(input[axis], -.18, .18) * .18, damping);
    const action = weapon && kind ? firstPersonWeaponMotion(weapon, frame.time, motion.ventDuration,
      1 - clamp((motion.chamberEnd - frame.time) / motion.chamberDuration, 0, 1)) : undefined;
    const busy = Math.max(action?.settling ?? 0, action?.vent ?? 0);
    const steady = (1 - aim * .85) * (1 - busy * .3);
    const bobX = Math.sin(motion.stride) * move * .018 * steady, bobY = Math.cos(motion.stride * 2) * move * .012 * steady;
    const swing = player.state === 'dodge' || player.state === 'hit' ? .21 : player.state === 'attack' ? .13 : 0;
    const drawDown = smoothstep(0, .45, player.swapT) * .24 + swing;
    const recoil = action?.recoil ?? 0;
    const aspect = width / height, aspectShift = Math.min(1, aspect / 1.5);
    const pitch = .03 * (1 - aim) + recoil * .14 - busy * .24 + motion.sway[1] * steady;
    pose(this.mount, lerp(.24 * aspectShift, 0, aim) + bobX - motion.sway[0] * steady,
      lerp(-.25, -.088, aim) + bobY + recoil * .018 - busy * .07 - drawDown,
      lerp(-.53, -.48, aim) + recoil * .095, pitch, -motion.sway[0] * steady * 1.4,
      lerp(-.055, 0, aim) + busy * .39 + swing);

    const gl = this.gl, parts = this.builtins!, u = this.uniforms!, art = kind && this.firearmParts.get(kind);
    gl.useProgram(this.shader!);
    perspective(this.projection, clamp(frame.fov ?? 66, 48, 94) * Math.PI / 180, aspect, .035, 4);
    gl.uniformMatrix4fv(u.projection, false, this.projection);
    let draws = 0;
    const part = (gpu: GpuPart | undefined, offset: Vec3 = [0, 0, 0], spin = 0, glow = 0, tint: Vec3 = [1, 1, 1], scale = 1) => {
      if (!gpu) return;
      pose(this.local, ...offset, 0, 0, spin, scale); mul(this.transform, this.mount, this.local);
      gl.uniformMatrix4fv(u.model, false, this.transform); gl.uniform3fv(u.tint, tint); gl.uniform1f(u.glow, glow);
      gl.bindVertexArray(gpu.vao); gl.drawArrays(gl.TRIANGLES, 0, gpu.count); draws++;
    };
    const offX = action?.magazine[0] ?? 0, offY = action?.magazine[1] ?? 0, offZ = action?.magazine[2] ?? 0;
    if (action && art && kind) {
      part(art.body);
      if (kind === 'pistol') part(art.action, [0, 0, .095 * action.chamber]);
      else if (kind === 'shotgun') {
        part(parts.tube); part(art.action, [0, 0, .19 * action.chamber]);
        if (action.shell) part(parts.shell, [lerp(-.16, 0, action.shellTravel), lerp(-.29, -.063, action.shellTravel), -.19]);
      } else if (kind === 'energy') {
        part(art.magazine); part(art.coils, [0, .023 * action.vent, .05 * action.vent], 0, action.vent * .33 + recoil * .38);
        part(parts.valve, [-.033 * action.vent, 0, .06 * action.vent], action.vent * .6, action.vent * .20);
      } else part(parts.bolt, [0, 0, .12 * action.chamber]);
      if ((kind === 'pistol' || kind === 'smg' || kind === 'rifle') && action.magazineVisible) {
        part(kind === 'pistol' ? parts.pistolMag : art.magazine, [offX, offY, offZ], offY * .60);
      }
      if (action.flash > .01) part(parts.flash,
        [0, 0, kind === 'pistol' ? -.38 : kind === 'smg' ? -.68 : -.98], 0, action.flash, kind === 'energy' ? [.55, .88, 1.85] : [1, 1, 1], .72 + action.flash * .28);
    }
    part(parts.right, [kind ? .026 : .03, kind ? -.082 : -.21, .025], -.12);
    const support: Vec3 = kind === 'pistol' ? [-.057, -.090, -.022] : [-.04, -.085, kind ? -.42 : .01];
    if (action && (kind === 'pistol' || kind === 'rifle' || kind === 'smg') && action.reloading) {
      const magZ = kind === 'pistol' ? .012 : -.154;
      const gripTravel = smoothstep(.06, .19, action.phase) * (1 - smoothstep(.72, 1, action.phase));
      support[0] = lerp(support[0], offX - .032, gripTravel);
      support[1] = lerp(support[1], offY - .14, gripTravel);
      support[2] = lerp(support[2], magZ + offZ, gripTravel);
      support[2] += action.chamber * .105;
    } else if (action && kind === 'shotgun') {
      if (action.shell) {
        support[0] = lerp(-.18, -.019, action.shellTravel);
        support[1] = lerp(-.29, -.10, action.shellTravel);
        support[2] = -.19;
      } else support[2] += .19 * action.chamber;
    } else if (action && kind === 'energy') {
      support[0] -= .034 * action.vent; support[1] += .07 * action.vent; support[2] += .16 * action.vent;
    }
    part(parts.left, support, .17 + busy * .30);
    return draws;
  }

  dispose() {
    this.disposed = true;
    for (const part of this.buffers) { this.gl.deleteVertexArray(part.vao); this.gl.deleteBuffer(part.buffer); }
    if (this.shader) this.gl.deleteProgram(this.shader);
    this.shader = undefined; this.builtins = undefined; this.buffers.length = 0; this.firearmParts.clear();
  }
}
