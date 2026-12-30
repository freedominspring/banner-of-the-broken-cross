// Client-side juice (§4.3 / §20): particles, tracers, muzzle flashes, dynamic lights, decals and camera trauma.
// Driven by SimEvents; never affects the simulation.
import type { SimEvent } from '../types';
import type { Renderer, LightU } from '../../engine/render/renderer';
import { spellVisual } from '../data/spell-visuals';
import type { SpellBurst } from './spell-sprites';

interface P { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; size: number; grow: number; r: number; g: number; b: number; a: number; drag: number; grav: number; add: boolean; streak: number; /** ambient motes: 0 bounce on floor (default), 1 die at floor, 2 ignore floor (fall into the abyss) */ floorMode?: number; sway?: number }
interface Dl { x: number; y: number; z: number; r: number; c: [number, number, number]; i: number; life: number; max: number }
interface Decal { x: number; z: number; s: number; yaw: number; r: number; g: number; b: number; a: number; life: number; max: number; kind: number }
export interface FxSettings { shake: number; flashes: boolean; gore: boolean; particles: number }

export class Fx {
  parts: P[] = []; lights: Dl[] = []; decals: Decal[] = [];
  spells: SpellBurst[] = [];
  trauma = 0; kick = { pitch: 0, yaw: 0 }; fovPunch = 0; vignette = 0; flash = 0;
  settings: FxSettings = { shake: 1, flashes: true, gore: true, particles: 1 };
  private add(p: Partial<P> & { x: number; y: number; z: number }) {
    if (this.parts.length >= Math.round(3500*Math.min(1,Math.max(0,this.settings.particles)))) return; const life = p.life ?? 0.5;
    this.parts.push({ vx: 0, vy: 0, vz: 0, size: 0.1, grow: 0, r: 1, g: 1, b: 1, a: 1, drag: 2, grav: 0, add: true, streak: 0, ...p, life, max: life });
  }
  burst(x: number, y: number, z: number, n: number, o: Partial<P> & { speed?: number; up?: number; spread?: number }) {
    n = Math.round(n * this.settings.particles); const sp = o.speed ?? 4;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, e = (Math.random() - 0.3) * (o.spread ?? 1.6), v = sp * (0.4 + Math.random() * 0.8);
      this.add({ ...o, x, y, z, vx: Math.cos(a) * Math.cos(e) * v, vy: Math.sin(e) * v + (o.up ?? 1.5), vz: Math.sin(a) * Math.cos(e) * v, life: (o.life ?? 0.5) * (0.6 + Math.random() * 0.8), size: (o.size ?? 0.1) * (0.6 + Math.random() * 0.8) });
    }
  }
  light(x: number, y: number, z: number, r: number, c: [number, number, number], i: number, life: number) { if (!this.settings.flashes) i *= 0.4; this.lights.push({ x, y, z, r, c, i, life, max: life }); if (this.lights.length > 8) this.lights.shift(); }
  decal(x: number, z: number, s: number, c: [number, number, number, number], life: number, kind = 0) { this.decals.push({ x, z, s, yaw: Math.random() * 6.28, r: c[0], g: c[1], b: c[2], a: c[3], life, max: life, kind }); if (this.decals.length > 220) this.decals.shift(); }
  addTrauma(t: number) { this.trauma = Math.min(1, this.trauma + t); }
  tracer(ox: number, oy: number, oz: number, ex: number, ey: number, ez: number, c: [number, number, number]) {
    const dx = ex - ox, dy = ey - oy, dz = ez - oz; const L = Math.hypot(dx, dy, dz) || 1; const n = Math.min(24, Math.ceil(L / 1.2));
    for (let i = 0; i < n; i++) { const t = (i + Math.random()) / n; this.add({ x: ox + dx * t, y: oy + dy * t, z: oz + dz * t, life: 0.06 + t * 0.05, size: 0.05, r: c[0], g: c[1], b: c[2], a: 1, drag: 0, streak: 1 }); }
  }
  handle(ev: SimEvent) {
    const localCamera = !('companionSlot' in ev) || ev.companionSlot === undefined;
    switch (ev.t) {
      case 'spellFx': {
        const v=spellVisual(ev.id); if(!v) break;
        // Bound bursts independently of optional particles (especially beam spam).
        if(this.spells.length>=96) this.spells.shift();
        this.spells.push({id:v.id,x:ev.x,y:ev.y,z:ev.z,age:0,duration:ev.phase==='impact'?.32:v.duration,scale:ev.scale??1,phase:ev.phase??'cast'});
        break;
      }
      case 'hit': {
        const c: [number, number, number] = ev.mat === 'flesh' ? [0.55, 0.05, 0.03] : ev.mat === 'metal' ? [1, 0.85, 0.5] : [0.25, 0.22, 0.28];
        if (ev.mat === 'metal' || ev.blocked) this.burst(ev.x, ev.y, ev.z, 10, { r: 1, g: 0.8, b: 0.4, size: 0.06, speed: 6, life: 0.25, grav: 9, streak: 1 });
        else if (ev.mat === 'smoke') this.burst(ev.x, ev.y, ev.z, 10, { r: 0.12, g: 0.1, b: 0.14, a: 0.7, size: 0.35, grow: 1.2, speed: 1.4, life: 0.8, add: false, up: 0.6 });
        else if (this.settings.gore) { this.burst(ev.x, ev.y, ev.z, ev.heavy || ev.crit ? 14 : 7, { r: c[0], g: c[1], b: c[2], size: 0.08, speed: 3.5, life: 0.45, grav: 12, add: false }); if (Math.random() < 0.5) this.decal(ev.x + (Math.random() - 0.5), ev.z + (Math.random() - 0.5), 0.5 + Math.random() * 0.6, [0.25, 0.02, 0.02, 0.75], 20); }
        else this.burst(ev.x, ev.y, ev.z, 6, { r: 0.9, g: 0.9, b: 0.9, size: 0.06, speed: 3, life: 0.2 });
        if (ev.source === 'melee' && localCamera) this.addTrauma(ev.heavy ? 0.25 : 0.12);
        if (ev.crit || ev.weak) this.burst(ev.x, ev.y, ev.z, 6, { r: 1, g: 0.9, b: 0.3, size: 0.07, speed: 5, life: 0.2 });
        break;
      }
      case 'parry': this.burst(ev.x, 1.3, ev.z, ev.perfect ? 28 : 14, { r: 1, g: 0.95, b: 0.7, size: 0.06, speed: 7, life: 0.3, grav: 6, streak: 1 }); this.light(ev.x, 1.4, ev.z, 6, [1, 0.9, 0.6], ev.perfect ? 4 : 2, 0.15); if (localCamera) { this.addTrauma(0.2); if (ev.perfect) this.flash = 0.25; } break;
      case 'block': this.burst(ev.x, 1.2, ev.z, 8, { r: 1, g: 0.8, b: 0.4, size: 0.05, speed: 5, life: 0.2, grav: 8, streak: 1 }); if (localCamera) this.addTrauma(ev.broke ? 0.45 : 0.15); break;
      case 'hurt':
        if (localCamera) { this.addTrauma(Math.min(0.6, 0.2 + ev.dmg / 60)); this.vignette = Math.min(1, this.vignette + 0.5 + ev.dmg / 50); }
        break;
      case 'shot': {
        const [x, y, z] = ev.muzzle ?? [ev.ox, ev.oy, ev.oz];
        this.light(x, y, z, 7, [1, 0.75, 0.4], 3, 0.06);
        if (!ev.muzzle) {
          this.burst(x, y, z, 5, { r: 1, g: 0.7, b: 0.3, size: 0.12, speed: 2, life: 0.06, up: 0 });
          this.burst(x, y, z, 2, { r: 0.4, g: 0.4, b: 0.42, a: 0.35, size: 0.2, grow: 1, speed: 0.6, life: 0.6, add: false, up: 0.4 });
        }
        if (ev.tracer) this.tracer(x, y, z, ev.ex, ev.ey, ev.ez, ev.color);
        this.burst(ev.ex, ev.ey, ev.ez, 4, { r: 0.9, g: 0.8, b: 0.6, size: 0.04, speed: 3, life: 0.15, grav: 8 });
        for (const pellet of ev.extraPellets ?? []) {
          if (pellet.tracer) this.tracer(x, y, z, pellet.x, pellet.y, pellet.z, ev.color);
          this.burst(pellet.x, pellet.y, pellet.z, 4, { r: 0.9, g: 0.8, b: 0.6, size: 0.04, speed: 3, life: 0.15, grav: 8 });
        }
        if (localCamera) { this.addTrauma(ev.trauma); this.fovPunch = Math.max(this.fovPunch, ev.trauma * 0.6); }
        break;
      }
      case 'recoil': if (localCamera) { this.kick.pitch += ev.pitch; this.kick.yaw += ev.yaw; } break;
      case 'draw': if (ev.gun && ev.first) { this.kick.pitch += 0.02; this.addTrauma(0.08); } break;
      case 'cast': {
        const blue = ev.kind.includes('natalie') || ev.kind.includes('thread') || ev.kind.includes('seeker'); const c: [number, number, number] = blue ? [0.35, 0.6, 1] : ev.kind.includes('christian') || ev.kind.includes('ember') ? [1, 0.55, 0.15] : ev.kind.includes('wayward') ? [0.9, 0.2, 0.25] : [0.7, 0.5, 1];
        this.burst(ev.x, ev.y, ev.z, ev.kind.startsWith('impact') ? 16 : 10, { r: c[0], g: c[1], b: c[2], size: 0.1, speed: ev.kind.startsWith('impact') ? 5 : 2.5, life: 0.35 });
        this.light(ev.x, ev.y, ev.z, 6, c, 2.5, 0.2); break;
      }
      case 'telegraph': { const c: [number, number, number] = ev.kind === 'red' ? [1, 0.1, 0.05] : ev.kind === 'yellow' ? [1, 0.8, 0.1] : [1, 1, 1]; this.burst(ev.x, 2.0, ev.z, 6, { r: c[0], g: c[1], b: c[2], size: 0.12, speed: 1, life: 0.3, up: 0.5 }); this.light(ev.x, 2, ev.z, 3.5, c, 2, 0.35); break; }
      case 'enemyDeath':
        if (ev.bodyless) this.burst(ev.x, 1.1, ev.z, 30, { r: 0.08, g: 0.07, b: 0.1, a: 0.85, size: 0.45, grow: 1.5, speed: 1.6, life: 1.4, add: false, up: 1.2 });
        else { this.burst(ev.x, 1, ev.z, 12, { r: 0.35, g: 0.3, b: 0.25, a: 0.6, size: 0.3, grow: 1, speed: 1.2, life: 0.8, add: false }); if (this.settings.gore) this.decal(ev.x, ev.z, 1.1, [0.22, 0.02, 0.02, 0.8], 40); }
        break;
      case 'explosion': this.burst(ev.x, 0.8, ev.z, 50, { r: ev.color[0], g: ev.color[1], b: ev.color[2], size: 0.22, speed: ev.r * 2.2, life: 0.55, grav: 3 }); this.burst(ev.x, 0.6, ev.z, 18, { r: 0.15, g: 0.13, b: 0.12, a: 0.8, size: 0.7, grow: 2, speed: 2, life: 1.6, add: false, up: 1.5 }); this.light(ev.x, 1.5, ev.z, ev.r * 3, ev.color, 6, 0.35); this.addTrauma(0.5); this.decal(ev.x, ev.z, ev.r * 0.9, [0.05, 0.04, 0.03, 0.85], 45, 1); break;
      case 'finisher': {
        if (ev.riposte) break;
        if (localCamera) { this.addTrauma(0.4); this.flash = 0.2; }
        this.burst(ev.x, 1.2, ev.z, 26, { r: 1, g: 0.85, b: 0.5, size: 0.08, speed: 6, life: 0.35, grav: 6, streak: 1 });
        break;
      }
      case 'riposte': {
        this.burst(ev.x, ev.y, ev.z, 24, { r: 0.65, g: 0.88, b: 1, size: 0.08, speed: 10, life: 0.28, grav: 2, streak: 1 });
        this.light(ev.x, ev.y, ev.z, 5, [0.65, 0.88, 1], 5, 0.18);
        if (localCamera) { this.addTrauma(0.32); this.flash = 0.23; }
        break;
      }
      case 'heroTechnique': {
        const color: [number, number, number] = ev.kind === 'blue_chain' ? [0.35, 0.65, 1] : [1, 0.5, 0.24];
        this.burst(ev.x, ev.y, ev.z, ev.kind === 'blue_chain' ? 22 : 10, { r: color[0], g: color[1], b: color[2], size: 0.075, speed: 5, life: 0.32, grav: 4, streak: 1 });
        this.light(ev.x, ev.y, ev.z, 4, color, 3, 0.15);
        break;
      }
      case 'ability': this.addTrauma(0.2); this.fovPunch = 0.05; break;
      case 'barricade': if (!ev.repaired) this.addTrauma(0.1); break;
      case 'playerDown': this.addTrauma(0.7); this.vignette = 1; break;
      case 'tier': if (ev.tier > 0) this.flash = 0.1; break;
      default: break;
    }
  }
  update(dt: number) {
    for(let i=this.spells.length-1;i>=0;i--) { this.spells[i].age+=dt; if(this.spells[i].age>=this.spells[i].duration) this.spells.splice(i,1); }
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i]; p.life -= dt; if (p.life <= 0) { this.parts[i] = this.parts[this.parts.length - 1]; this.parts.pop(); continue; }
      const k = Math.exp(-p.drag * dt); p.vx *= k; p.vz *= k; p.vy = p.vy * k - p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.size += p.grow * dt;
      if (p.sway) { p.x += Math.sin(p.life * 1.7 + p.sway) * p.sway * 0.12 * dt; p.z += Math.cos(p.life * 1.3 + p.sway) * p.sway * 0.12 * dt; }
      if (p.y < 0.02 && !p.floorMode) { p.y = 0.02; p.vy *= -0.3; p.vx *= 0.5; p.vz *= 0.5; }
      else if (p.y < 0.02 && p.floorMode === 1) { p.life = 0; }
    }
    for (let i = this.lights.length - 1; i >= 0; i--) { this.lights[i].life -= dt; if (this.lights[i].life <= 0) this.lights.splice(i, 1); }
    for (let i = this.decals.length - 1; i >= 0; i--) { this.decals[i].life -= dt; if (this.decals[i].life <= 0) this.decals.splice(i, 1); }
    this.trauma = Math.max(0, this.trauma - dt * 1.6); this.fovPunch = Math.max(0, this.fovPunch - dt * 0.5); this.vignette = Math.max(0, this.vignette - dt * 1.2); this.flash = Math.max(0, this.flash - dt * 2.5);
    // recoil returns 80% of the kick
    const ret = 1 - Math.exp(-dt * 9); this.kick.pitch -= this.kick.pitch * ret * 0.8; this.kick.yaw -= this.kick.yaw * ret * 0.8;
  }
  /** zone weather: drifting pages everywhere ("pages moved through the air without wind"), embers and rain
   *  "from no visible sky" in the burned wing and Ember-Rain Hollow, rain on stone in the Extinct Kingdoms */
  ambientAcc = 0; ambientZone = '';
  ambient(dt: number, ex: number, ey: number, ez: number, zone: string, library = true) {
    this.ambientZone = zone; const q = this.settings.particles; if (q <= 0) return;
    const burned = library && (zone === 'bw' || zone === 'eh'); const rain = burned || zone === 'ek' || zone === 'wr' || zone.startsWith('alley');
    this.ambientAcc += dt * q; const R = 22;
    while (this.ambientAcc > 0.02) {
      this.ambientAcc -= 0.02; const rx = () => ex + (Math.random() - 0.5) * 2 * R, rz = () => ez + (Math.random() - 0.5) * 2 * R;
      if (library && Math.random() < 0.18) { // a drifting page belongs to the Library, not every campaign scene
        const a = Math.random() * 6.28; this.add({ x: rx(), y: 3 + Math.random() * 14, z: rz(), vx: Math.cos(a) * 0.4, vy: -0.25 - Math.random() * 0.3, vz: Math.sin(a) * 0.4, life: 7 + Math.random() * 5, size: 0.09, r: 0.85, g: 0.8, b: 0.66, a: 0.75, drag: 0, add: false, streak: 0, floorMode: 1, sway: 2 + Math.random() * 3 });
      }
      if (Math.random() < 0.12) { // dust motes catching lantern light
        this.add({ x: rx(), y: 0.5 + Math.random() * 6, z: rz(), vx: (Math.random() - 0.5) * 0.1, vy: 0.03, vz: (Math.random() - 0.5) * 0.1, life: 4 + Math.random() * 3, size: 0.03, r: 0.5, g: 0.42, b: 0.28, a: 0.6, drag: 0, sway: 1, floorMode: 2 });
      }
      if (burned) for (let k = 0; k < 2; k++) this.add({ x: rx(), y: Math.random() * 3, z: rz(), vx: (Math.random() - 0.5) * 0.6, vy: 0.8 + Math.random() * 1.4, vz: (Math.random() - 0.5) * 0.6, life: 2.5 + Math.random() * 2.5, size: 0.04 + Math.random() * 0.04, r: 1, g: 0.42 + Math.random() * 0.2, b: 0.08, a: 1, drag: 0.2, sway: 1.5, floorMode: 2 });
      if (rain) for (let k = 0; k < (burned ? 5 : 3); k++) this.add({ x: rx(), y: 14 + Math.random() * 6, z: rz(), vx: 0.6, vy: -16, vz: 0.25, life: 1.4, size: 0.012, r: 0.45, g: 0.5, b: 0.6, a: 0.55, drag: 0, streak: 1, add: true, floorMode: 1 });
      if (burned && Math.random() < 0.08) this.add({ x: rx(), y: 15 + Math.random() * 3, z: rz(), vx: 0.3, vy: 0, vz: 0.1, life: 8, size: 4 + Math.random() * 3, grow: 0.2, r: 0.06, g: 0.05, b: 0.05, a: 0.3, drag: 0, add: false, floorMode: 2 }); // smoke layering the ceiling
    }
  }
  /** god-ray light shafts falling from the dark: long, faint additive streaks re-emitted every frame */
  shafts: { x: number; z: number; w: number; tint: [number, number, number] }[] = [];
  emitShafts(r: Renderer, time: number) {
    if(this.settings.particles<=0)return;
    for (const s of this.shafts) {
      const fl = 0.75 + 0.25 * Math.sin(time * 0.3 + s.x); const a = 0.09 * fl * Math.min(1, this.settings.particles + 0.4);
      r.particles.push(s.x + 3, 22, s.z + 1.5, s.w, s.tint[0], s.tint[1], s.tint[2], a, 0.14, -1, 0.07, 46);
    }
  }
  shake(t: number): [number, number, number] { const s = this.trauma * this.trauma * this.settings.shake; return [Math.sin(t * 37.1) * 0.035 * s, Math.sin(t * 41.7 + 1) * 0.03 * s, Math.sin(t * 29.3 + 2) * 0.02 * s]; }
  emit(r: Renderer, lights: LightU[]) {
    for (const p of this.parts) {
      const f = p.life / p.max; const a = p.a * Math.min(1, f * 2.5); const buf = p.add ? r.particles : r.particlesAlpha;
      // layout: pos.xyz size | color rgba | vel.xyz streak
      const st = p.streak ? Math.max(0.12, Math.hypot(p.vx, p.vy, p.vz) * 0.035) : 0; buf.push(p.x, p.y, p.z, p.size, p.r, p.g, p.b, a, p.vx || 0.001, p.vy, p.vz, st);
    }
    for (const d of this.decals) { const a = d.a * Math.min(1, d.life / 2); r.decals.push(d.x, 0.015, d.z, d.s, d.r, d.g, d.b, a, 6 + d.kind, d.s, d.yaw, 0); }
    for (const l of this.lights) { const f = l.life / l.max; lights.push({ x: l.x, y: l.y, z: l.z, r: l.r, cr: l.c[0], cg: l.c[1], cb: l.c[2], i: l.i * f }); }
  }
}
