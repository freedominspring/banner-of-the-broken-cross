// Headless playtest bot: plays the horde mode through the same PlayerCommand interface as a human.
import type { Sim } from './sim';
import { emptyCommand, type PlayerCommand } from './types';
import { dist2, wrapAngle } from '../engine/math';
import { zoneIndex, ZONES } from './map';
import { FlowField, type Grid } from '../engine/grid';
import type { Companion } from './companions';

export interface BotSkill { parry: number; dodge: number; aggression: number; shop: boolean; useRanged: boolean }
export const SKILLED: BotSkill = { parry: 0.7, dodge: 0.8, aggression: 1, shop: true, useRanged: true };
export const AVERAGE: BotSkill = { parry: 0.35, dodge: 0.5, aggression: 1, shop: true, useRanged: true };

export class PlaytestBot {
  private nav: FlowField | null = null; private navGrid?: Grid; private navGoal = ''; private navT = 0; private dirTmp: [number, number] = [0, 0];
  private t = 0; private nextAtk = 0; private shopTarget: string | null = null; private holdT = 0; private seqI = 0; private lastPos = [0, 0]; private stuckT = 0; private unstick = 0; private unstickDir = 0; private beltT = 0;
  constructor(public skill: BotSkill = AVERAGE) {}
  command(sim: Sim, dt: number, companion?: Companion): PlayerCommand {
    this.t += dt; const c = emptyCommand(); c.device = 'pad';
    const p = companion?.nativeCaster ?? sim.player;
    const pt = companion ? sim.world.get(companion.e, 'tf') : sim.playerTf;
    const pa = companion ? sim.world.get(companion.e, 'actor') : sim.playerActor;
    if (!pt || !pa || pa.dead) return c;
    if (this.navGrid !== sim.arena.grid) { this.navGrid = sim.arena.grid; this.nav = null; this.navGoal = ''; this.navT = 0; }
    const rng = sim.rng;
    // nearest reachable threat
    let best = -1, bd = Infinity;
    for (const e of sim.aliveEnemies()) { const en = sim.world.get(e, 'enemy')!; if (en.state === 'emerge') continue; const t = sim.world.get(e, 'tf')!; const d = sim.flow.distAt(t.x, t.z); const dd = !companion && Number.isFinite(d) ? d : Math.sqrt(dist2(t.x, t.z, pt.x, pt.z)) + (companion ? 0 : 50); if (dd < bd) { bd = dd; best = e; } }
    // defense: react to telegraphs
    for (const e of sim.enemiesNear(pt.x, pt.z, 3.6)) {
      const en = sim.world.get(e, 'enemy')!; if (en.state !== 'windup') continue;
      if (en.t < 0.14 && en.t > 0.02) {
        if (en.telegraphKind === 'red') { if (rng.chance(this.skill.dodge * 0.5)) c.dodge = true; }
        else if (rng.chance(this.skill.parry * 0.35)) { c.blockPress = true; const t = sim.world.get(e, 'tf')!; c.camYaw = Math.atan2(t.x - pt.x, t.z - pt.z); }
      }
    }
    for (const e of sim.world.query('proj')) { const pr = sim.world.get(e, 'proj')!; if (pr.team !== 1) continue; const t = sim.world.get(e, 'tf')!; if (dist2(t.x, t.z, pt.x, pt.z) < 4 && rng.chance(this.skill.dodge * 0.15)) c.dodge = true; }
    if (best >= 0) {
      const t = sim.world.get(best, 'tf')!; const d = Math.sqrt(dist2(t.x, t.z, pt.x, pt.z));
      const yaw = Math.atan2(t.x - pt.x, t.z - pt.z); if (!c.blockPress) c.camYaw = yaw;
      const ea = sim.world.get(best, 'actor')!; c.camPitch = Math.atan2(1.45 - ea.height * 0.55, Math.max(1, d));
      const los = sim.arena.grid.los(pt.x, pt.z, t.x, t.z, 1.4);
      if (d > 2.0 || !los) {
        c.moveY = 1; c.camYaw = yaw;
        // A shelf can leave a shot open while blocking the actor's feet.
        if (!sim.arena.grid.los(pt.x, pt.z, t.x, t.z, .05)) {
          if (!this.nav) this.nav = new FlowField(sim.arena.grid);
          this.navT -= dt; const key = 'e' + best;
          if (this.navGoal !== key || this.navT <= 0) { this.nav.build(t.x, t.z); this.navGoal = key; this.navT = 0.75; }
          if (this.nav.direction(pt.x, pt.z, this.dirTmp) && (this.dirTmp[0] || this.dirTmp[1])) c.camYaw = Math.atan2(this.dirTmp[0], this.dirTmp[1]);
        }
      }
      const gun = p.spoils[p.gunSlot]?.gun;
      const gunReady = !!gun && (gun.mag > 0 || gun.reserve > 0);
      const anyGunReady = p.spoils.some(s => s?.gun && (s.gun.mag > 0 || s.gun.reserve > 0));
      if (this.skill.useRanged && d > 5 && d < 22 && los) {
        if (p.lastRanged === 'gun' ? !gunReady : anyGunReady) c.cycleRanged = this.t % 1 < dt;
        const res = p.hero === 'natalie' ? p.radiance : p.focus;
        // Natalie: only Overload (2% HP a cast above 100 Radiance, v0.9) while healthy, as a player learns to
        const overOk = p.hero !== 'natalie' || p.radiance <= 100 || pa.hp > pa.maxHp * 0.7;
        if (p.lastRanged === 'gun' ? gunReady : (res > 30 && overOk)) {
          c.camYaw = yaw; c.aim = true; c.firePress = this.t >= this.nextAtk; c.fireHeld = true;
          if (c.firePress) this.nextAtk = this.t + 0.18;
          c.moveY = d > 10 ? 0.5 : 0;
        }
        if (gun?.mag === 0 && gun.reserve > 0) c.reload = true;
      } else if (d < 2.8 && los) {
        c.moveY = d > 1.6 ? 0.5 : 0;
        if (this.t >= this.nextAtk) { const s = this.seqI++ % 4; if (s === 3) c.heavyPress = true; else c.light = true; this.nextAtk = this.t + 0.16; }
        c.heavyHeld = false;
        if (p.tier >= 3) c.ultimate = true;
        const res = p.hero === 'natalie' ? p.radiance : p.focus;
        if (res > 70 && (p.hero !== 'natalie' || res < 60 || pa.hp > pa.maxHp * 0.7) && rng.chance(dt * 0.6)) { if (rng.chance(0.5)) c.ability1 = true; else c.ability2 = true; }
      }
      // finishers
      for (const e of sim.enemiesNear(pt.x, pt.z, 2.6)) { const en = sim.world.get(e, 'enemy')!; if ((en.state === 'knockdown' && en.finisherT > 0) || en.ripostable > 0) { c.interactPress = true; break; } }
      // Natalie's Lothen Circle is her escape: inside it enemies lose her (§6)
      if (p.hero === 'natalie' && p.radiance >= 40 && p.circle <= 0 && sim.enemiesNear(pt.x, pt.z, 4).length >= 3 && rng.chance(dt * 4)) c.ability1 = true;
      // surrounded: a skilled player rolls out of the pack instead of trading blows
      if (this.skill.parry > 0.5 && sim.enemiesNear(pt.x, pt.z, 2.6).length >= 3 && pa.hp < pa.maxHp * 0.6 && rng.chance(dt * 3)) { c.moveY = -1; c.dodge = true; }
      // with the last one or two left, fight (Amara seed 1017: endless back-pedal from a lone Invoker)
      if (pa.hp < pa.maxHp * 0.25 && d < 3 && !sim.fewLeft) { c.moveY = -1; if (rng.chance(0.05)) c.dodge = true; }
      // drink a Healing Draught when low (skilled players use the belt)
      if (pa.hp < pa.maxHp * (this.skill.parry > 0.5 ? 0.4 : 0.3) && p.healOverT <= 0) { const di = p.belt.findIndex(b => b.id === 'draught' && b.n > 0); if (di >= 0 && this.t >= this.beltT) { c.consumable = di; this.beltT = this.t + 2.5; } }
    } else if (this.skill.shop && !companion) this.shop(sim, c, dt);
    // stuck detection: strafe
    if (Math.hypot(pt.x - this.lastPos[0], pt.z - this.lastPos[1]) < 0.02 * 60 * dt && (c.moveY !== 0 || c.moveX !== 0)) this.stuckT += dt; else this.stuckT = 0;
    this.lastPos = [pt.x, pt.z];
    if (this.stuckT > 0.6) { this.unstick = 0.7; this.unstickDir = rng.chance(0.5) ? 1 : -1; this.stuckT = 0; }
    if (this.unstick > 0) { this.unstick -= dt; c.moveX = this.unstickDir; c.moveY = 0.3; }
    return c;
  }
  private shop(sim: Sim, c: PlayerCommand, dt: number) {
    const pt = sim.playerTf; const p = sim.player;
    // repair damaged barricades nearby first
    if (sim.promptId?.startsWith('bar_')) { c.interactHeld = true; return; }
    // choose cheapest affordable useful interactable
    if (!this.shopTarget || (sim.promptId === this.shopTarget && false)) this.shopTarget = null;
    const options: { id: string; x: number; z: number; cost: number; pri: number }[] = [];
    sim.arena.doors.forEach((d, i) => {
      if (d.open || d.auto) return; const za = zoneIndex(d.zones[0]), zb = zoneIndex(d.zones[1]); const from = sim.zoneOpen(za) ? za : sim.zoneOpen(zb) ? zb : -1;
      if (from < 0 || (d.requires === 'slip' && !p.hasSlip)) return;
      // stand on the open side of the door
      const cx = (d.rect[0] + d.rect[2]) / 2, cz = (d.rect[1] + d.rect[3]) / 2; const zr = ZONES[from].rect; const zx = (zr[0] + zr[2]) / 2, zz = (zr[1] + zr[3]) / 2;
      const vx = zx - cx, vz = zz - cz; const horiz = Math.abs(vx) > Math.abs(vz); // approach along the dominant axis (doors are 4x4 wall cuts)
      const sx = horiz ? cx + Math.sign(vx) * 2.4 : cx, sz = horiz ? cz : cz + Math.sign(vz) * 2.4;
      options.push({ id: 'door_' + i, x: sx, z: sz, cost: d.cost, pri: 1 + (d.cost >= 2500 ? 0.4 : 0) });
    });
    for (const it of sim.interactables) {
      if (!sim.zoneOpen(zoneIndex(it.zone))) continue;
      if (it.kind === 'lamp' && !p.lamps.includes(it.ref as any) && p.lamps.length < 4) options.push({ id: it.id, x: it.x, z: it.z, cost: 2500, pri: 1.2 });
      if (it.kind === 'rack' && !p.spoils.some(s => s?.def.id === it.ref)) { const gun = /pistol|smg|shotgun|carbine|arc/.test(it.ref!); options.push({ id: it.id, x: it.x, z: it.z, cost: gun ? 2000 : 1000, pri: gun ? 1.5 : 0.6 }); }
      if (it.kind === 'slip' && !p.hasSlip && !(sim as any).slipTaken) options.push({ id: it.id, x: it.x, z: it.z, cost: 0, pri: 3 });
    }
    const aff = options.filter(o => o.cost <= sim.valor).sort((a, b) => b.pri - a.pri || a.cost - b.cost || dist2(a.x, a.z, pt.x, pt.z) - dist2(b.x, b.z, pt.x, pt.z));
    const tgt = aff[0]; if (!tgt) return;
    const d = Math.sqrt(dist2(tgt.x, tgt.z, pt.x, pt.z));
    // navigate with a private flow field toward the shop target (walls, doors)
    if (!this.nav) this.nav = new FlowField(sim.arena.grid);
    this.navT -= dt; if (this.navGoal !== tgt.id || this.navT <= 0) { this.nav.build(tgt.x, tgt.z); this.navGoal = tgt.id; this.navT = 1; }
    let yaw = Math.atan2(tgt.x - pt.x, tgt.z - pt.z);
    if (d > 2.5 && this.nav.direction(pt.x, pt.z, this.dirTmp) && (this.dirTmp[0] || this.dirTmp[1])) yaw = Math.atan2(this.dirTmp[0], this.dirTmp[1]);
    c.camYaw = yaw; c.moveY = d > 0.5 && sim.promptId !== tgt.id ? 1 : 0;
    if (sim.promptId === tgt.id) { c.interactHeld = true; c.interactPress = !this.holdT; this.holdT += dt; } else this.holdT = 0;
    void wrapAngle;
  }
}

/** run a full headless session; returns summary */
export function simulateRun(o: { hero: 'christian' | 'wayward' | 'natalie'; seed: number; skill?: BotSkill; maxRounds?: number; maxTime?: number; rank?: number; godMode?: boolean; onProgress?: (sim: Sim, steps: number) => void }, SimCtor: new (o: any) => Sim) {
  const sim = new SimCtor({ hero: o.hero, seed: o.seed, rank: o.rank ?? 1, demo: true, godMode: !!o.godMode });
  const bot = new PlaytestBot(o.skill ?? AVERAGE); const dt = 1 / 60; const maxT = o.maxTime ?? 60 * 40;
  let steps = 0, lastTime = sim.time; let nanErr = '';
  while (sim.phase !== 'over' && sim.time < maxT && sim.round <= (o.maxRounds ?? 12)) {
    if (sim.phase === 'intermission' && sim.phaseT > 3 && !sim.aliveEnemies().length && sim.round > 0 && sim.time % 1 < dt && !bot.skill.shop) sim.skipIntermission();
    sim.step(dt, bot.command(sim, dt)); sim.drain(); steps++;
    if (!Number.isFinite(sim.time)) throw new Error('Non-finite simulation clock at step ' + steps);
    if (steps % 600 === 0) {
      o.onProgress?.(sim, steps);
      if (sim.time <= lastTime) throw new Error('Simulation clock stopped at step ' + steps);
      lastTime = sim.time;
      const t = sim.playerTf;
      if (!isFinite(t.x) || !isFinite(t.z) || !isFinite(sim.playerActor.hp)) { nanErr = 'player NaN'; break; }
    }
  }
  return { round: sim.round, outcome: sim.outcome, time: sim.time, kills: sim.kills, valor: sim.totalValor, doors: sim.arena.doors.filter(d => d.open).length, stats: sim.stats, nanErr, hp: sim.playerActor.hp };
}
