// Enemy AI (§8, §21.9): flow-field navigation, attack tokens (§4.9), telegraphed attacks, roles, barricade breaching.
import type { Entity } from '../engine/ecs';
import { dist2, turnToward, wrapAngle } from '../engine/math';
import type { Sim } from './sim';
import type { Enemy, Actor, Transform } from './types';
import { MASKS } from './data/enemies';
import { ZONES } from './map';
import { enemyTarget, hitCompanion, compTf, targetable } from './companions';
import { tableTargeted, READING_TABLE } from './secrets';
import { zoneIndex } from './map';
import { absorbBarricadeSpellWard } from './spell-wards';
const tableTf: Transform = { x: READING_TABLE[0], y: 0, z: READING_TABLE[1] - 1.4, px: 0, py: 0, pz: 0, yaw: 0, vx: 0, vy: 0, vz: 0 };
let tableZone = -1; const TABLE_ZONE = () => (tableZone < 0 ? (tableZone = zoneIndex('ch')) : tableZone);

const MAX_MELEE_TOKENS = 3;
// Solo retains a two-threat ranged budget across the round-10 transition.
const rangedTokens = (sim: Sim) => sim.round > 10 && sim.companions.some(c => c.human && targetable(sim, c)) ? 3 : 2;
const dirTmp: [number, number] = [0, 0];
const near: number[] = [];

export function stepEnemies(sim: Sim, dt: number) {
  const pt = sim.playerTf; const pa = sim.playerActor;
  const circles = sim.hazards.filter(h => h.kind === 'circle');
  const ents = sim.world.query('enemy');
  for (const e of ents) {
    const a = sim.world.get(e, 'actor')!; const en = sim.world.get(e, 'enemy')!; const t = sim.world.get(e, 'tf')!;
    if (a.dead) { t.vx *= 0.9; t.vz *= 0.9; continue; }
    if (a.hitstop > 0) { a.hitstop -= dt; continue; } // target-only hitstop (guns)
    if (en.disarmed) en.disarmed = Math.max(0, en.disarmed - dt);
    en.animT += dt; en.knockbackT = Math.max(0, en.knockbackT - dt); en.ripostable = Math.max(0, en.ripostable - dt); en.guardBroken = Math.max(0, en.guardBroken - dt); en.lostTarget = Math.max(0, en.lostTarget - dt);
    let mvx = 0, mvz = 0, followingRoute = false;
    // §7: the player, or a companion when one is closer (sticky; no rng, so solo runs are unchanged)
    let ti = enemyTarget(sim, e, t, dt); const tc = ti >= 0 ? sim.companions[ti] : null; let tt = tc ? compTf(sim, tc) : pt;
    // §17.2 Flight from the Flames: a third of the melee host goes for the reading table
    if (tableTargeted(sim) && e % 3 === 0 && !tc && en.def.role !== 'ranged' && en.def.role !== 'caster' && en.def.role !== 'boss' && sim.arena.grid.zoneAt(t.x, t.z) === TABLE_ZONE()) { ti = -2; tt = tableTf; }
    const dx = tt.x - t.x, dz = tt.z - t.z; const d = Math.hypot(dx, dz); const toP = Math.atan2(dx, dz);
    const inCircle = circles.some(c => dist2(c.x, c.z, t.x, t.z) < c.r * c.r) || circles.some(c => dist2(c.x, c.z, tt.x, tt.z) < c.r * c.r && d > 2.5);
    const storyHidden = d > 2.5 && sim.isConcealed(tt.x, tt.z);
    const blind = en.lostTarget > 0 || inCircle || storyHidden;
    if (storyHidden && (en.state === 'windup' || en.state === 'aim')) { en.state = 'chase'; en.t = 0.6; sim.releaseTokens(e); }
    const speed = en.speed * (a.chill > 0 ? 0.7 : 1) * (ZONES[sim.arena.grid.zoneAt(t.x, t.z)]?.chill ? 0.85 : 1);
    const playerDown = tc ? !targetable(sim, tc) : !sim.primaryInPlay || sim.player.state === 'down' || sim.player.state === 'dead';
    const stunned = a.stun > 0 || a.bound > 0;
    if (stunned && en.state !== 'knockdown' && en.state !== 'emerge' && en.state !== 'breach') { if (en.state === 'windup' || en.state === 'aim') { en.state = 'chase'; sim.releaseTokens(e); } en.anim = 'hit'; }
    en.t -= dt;
    if (!stunned) switch (en.state) {
      case 'emerge': en.anim = 'idle'; if (en.t <= 0) { const th = sim.arena.thresholds[en.threshold]; en.state = th && th.segments > 0 ? 'breach' : 'chase'; en.t = 1.2; } break;
      case 'breach': {
        const th = sim.arena.thresholds[en.threshold]; en.anim = 'attack';
        if (!th || th.segments <= 0) { en.state = 'chase'; break; }
        const bx = (th.barricade[0] + th.barricade[2]) / 2, bz = (th.barricade[1] + th.barricade[3]) / 2;
        t.yaw = turnToward(t.yaw, Math.atan2(bx - t.x, bz - t.z), 8 * dt);
        const near = dist2(t.x, t.z, bx, bz) <= 1.6 * 1.6;
        if (!near) {
          const l = Math.hypot(bx - t.x, bz - t.z);
          mvx = ((bx - t.x) / l) * speed * 0.6; mvz = ((bz - t.z) / l) * speed * 0.6;
          followingRoute = sim.personalValor;
        }
        if (en.t <= 0 && (near || !sim.personalValor)) {
          en.t = 1.5;
          if (!absorbBarricadeSpellWard(sim, th)) {
            sim.setBarricade(en.threshold, th.segments - 1);
            if (th.segments <= 0) sim.barricadeFell = true;
            sim.emit({ t: 'barricade', ti: en.threshold, segments: th.segments, repaired: false });
          }
        }
        break;
      }
      case 'chase': case 'circle': {
        en.anim = 'run';
        const travel = sim.enemyTravelTarget(e);
        if (travel) {
          const dx = travel.x - t.x, dz = travel.z - t.z, length = Math.hypot(dx, dz);
          if (en.state === 'circle') en.state = 'chase';
          sim.releaseTokens(e);
          if (length > 1e-5) {
            const pace = Math.min(speed, length / dt);
            mvx = dx / length * pace; mvz = dz / length * pace;
            t.yaw = turnToward(t.yaw, Math.atan2(dx, dz), 9 * dt);
            followingRoute = sim.personalValor;
          }
          break;
        }
        if (playerDown || blind) { // wander
          if (dist2(t.x, t.z, en.wanderX, en.wanderZ) < 1 || en.t < -3) { en.wanderX = t.x + sim.rng.range(-4, 4); en.wanderZ = t.z + sim.rng.range(-4, 4); en.t = 0; }
          const wx = en.wanderX - t.x, wz = en.wanderZ - t.z; const l = Math.hypot(wx, wz) || 1; mvx = (wx / l) * speed * 0.4; mvz = (wz / l) * speed * 0.4; sim.releaseTokens(e); break;
        }
        // Hook-Blade Elite: "kill the witness if possible, corrupt the record if not" (§8.2 v0.6)
        if (en.def.id === 'hook_blade' && d > 6) { const r = recordTarget(sim, t); if (r) {
          const rx = r.x - t.x, rz = r.z - t.z; const rl = Math.hypot(rx, rz);
          if (rl > 1.8) { mvx = (rx / rl) * speed; mvz = (rz / rl) * speed; t.yaw = turnToward(t.yaw, Math.atan2(rx, rz), 8 * dt); en.recordT = 0;
            // playtest soft-lock: it walked straight at a record behind a pillar forever; give up after 6 s and hunt the witness
            en.recordWalk = (en.recordWalk ?? 0) + dt; if (en.recordWalk > 6) { en.recordWalk = 0; sim.recordCd[r.id] = sim.time + 40; } }
          else { en.anim = 'attack'; en.recordT = (en.recordT ?? 0) + dt; if (en.recordT >= 3) { en.recordT = 0; sim.recordCd[r.id] = sim.time + 40; sim.corruptRecord(r.id, r.x, r.z); } }
          break;
        } }
        const role = en.def.role; const mask = en.mask ? MASKS[en.mask] : null;
        // the last two of a round stop kiting and come to blades (no endless back-pedal soft-lock)
        const ranged = (role === 'ranged' || role === 'caster' || (mask?.ranged && d > 5)) && !(sim.fewLeft && role !== 'boss');
        // Cultist Invoker draws a rite circle where it stands (one per invoker area); doused with carried water (§26.12)
        if (en.def.id === 'cultist_invoker' && !en.hordeSpecialist && sim.round >= 5 && sim.rng.chance(dt * 0.08) && !sim.hazards.some(h => h.kind === 'rite' && Math.hypot(h.x - t.x, h.z - t.z) < 10)) {
          sim.hazards.push({ kind: 'rite', x: t.x, z: t.z, r: 3, life: 25, maxLife: 25, dps: 0, team: 1 }); sim.emit({ t: 'message', text: 'A Cultist rite circle burns: douse it with water (hold Interact)', kind: 'warn' });
        }
        if (ranged) {
          const los = sim.arena.grid.los(t.x, t.z, tt.x, tt.z, 1.5);
          const range = en.def.range ?? 14;
          if (los && d < range && d > 3.5) {
            // hold position (kite slightly) and request a ranged token
            if (d < 8 && role !== 'boss') { mvx = (-dx / d) * speed * 0.6; mvz = (-dz / d) * speed * 0.6; }
            if (en.t <= 0 && (sim.tokens.ranged.size < rangedTokens(sim) || en.token === 2)) {
              sim.tokens.ranged.add(e); en.token = 2; en.state = 'aim'; en.t = en.def.windup; en.telegraphKind = 'yellow';
              startSpecialistAttack(sim, e, en, t, tt);
              sim.emit({ t: 'telegraph', e, kind: 'yellow', x: t.x, z: t.z });
            }
          } else if (d <= 3.5 && role !== 'boss' && (los || !sim.personalValor)) {
            // Overlapping actors back away from the current facing instead of normalizing zero.
            mvx = -(d > 1e-5 ? dx / d : Math.sin(t.yaw)) * speed;
            mvz = -(d > 1e-5 ? dz / d : Math.cos(t.yaw)) * speed;
          }
          else if (sim.flow.direction(t.x, t.z, dirTmp)) { mvx = dirTmp[0] * speed; mvz = dirTmp[1] * speed; }
          if (role !== 'boss' || d > 5) {
            if (!en.specialistTarget || en.state !== 'aim') t.yaw = turnToward(t.yaw, d < range ? toP : Math.atan2(mvx, mvz), 8 * dt);
            break;
          }
        }
        const reach = en.def.reach;
        const engage = reach + 3.0;
        const hasToken = en.token === 1;
        // only engage what can actually be reached: close as the crow flies but walled off (Aseel seed 1051 R5: hounds in
        // a dead-end alcove 2 m behind a wall from the player) means follow the path instead of pushing into the wall
        if (d < engage && ((!sim.personalValor && d < 1.5) || sim.arena.grid.los(t.x, t.z, tt.x, tt.z))) {
          if (!hasToken && (sim.tokens.melee.size < MAX_MELEE_TOKENS + (en.def.id === 'masked_eight' ? 2 : 0) || en.def.role === 'sapper')) { sim.tokens.melee.add(e); en.token = 1; }
          if (en.token === 1) {
            if (d > reach * 0.85) { mvx = (dx / d) * speed; mvz = (dz / d) * speed; }
            else if (en.t <= 0) {
              en.state = 'windup'; en.t = en.def.windup * (en.elite ? 1.15 : 1); en.telegraphKind = en.def.unblockable ? 'red' : 'white';
              if (en.def.id === 'masked_eight' && en.mask === 'bull' && sim.rng.chance(0.35)) en.telegraphKind = 'red';
              startSpecialistAttack(sim, e, en, t, tt);
              sim.emit({ t: 'telegraph', e, kind: en.telegraphKind, x: t.x, z: t.z });
            }
          } else {
            // circle / posture at a ring around the player (others wait their turn)
            en.state = 'circle'; const ring = 4.2; const length = d || 1;
            const tang = [dz / length * en.strafeDir, -dx / length * en.strafeDir];
            const radial = (d - ring) * 1.2; mvx = (dx / length) * radial + tang[0] * speed * 0.45; mvz = (dz / length) * radial + tang[1] * speed * 0.45;
            if (sim.rng.chance(dt * 0.3)) en.strafeDir *= -1;
          }
          if (!en.specialistTarget || en.state !== 'windup') t.yaw = turnToward(t.yaw, toP, 10 * dt);
        } else {
          en.state = 'chase';
          if (sim.flow.direction(t.x, t.z, dirTmp)) { mvx = dirTmp[0] * speed; mvz = dirTmp[1] * speed; }
          else if (d > 0.1) { mvx = (dx / d) * speed; mvz = (dz / d) * speed; }
          if (Math.hypot(mvx, mvz) > 0.1) t.yaw = turnToward(t.yaw, Math.atan2(mvx, mvz), 9 * dt);
        }
        break;
      }
      case 'windup': {
        en.anim = 'attack';
        if (!en.specialistTarget) t.yaw = turnToward(t.yaw, toP, (en.def.role === 'runner' ? 6 : 3.5) * dt);
        if (en.t <= 0) { en.state = 'strike'; en.t = en.def.strikeTime; strike(sim, e, en, t, d, toP, ti); }
        break;
      }
      case 'strike': {
        en.anim = 'attack';
        if (en.def.role === 'runner' || en.def.role === 'flanker' || en.def.id === 'masked_eight') { mvx = Math.sin(t.yaw) * speed * 2.2; mvz = Math.cos(t.yaw) * speed * 2.2; }
        if (en.t <= 0) { en.state = 'recover'; en.t = en.def.recover * (0.85 + sim.rng.next() * 0.3); }
        break;
      }
      case 'aim': {
        en.anim = 'cast';
        if (!en.specialistTarget) t.yaw = turnToward(t.yaw, toP, 6 * dt);
        if (en.t <= 0) {
          const target = en.specialistTarget ? { ...tt, ...en.specialistTarget, vx: 0, vz: 0 } : tt;
          if (en.specialistAlly !== undefined) finishRootTether(sim, en.specialistAlly, t);
          else if (sim.arena.grid.los(t.x, t.z, target.x, target.z, 1.5)) fireEnemyProjectile(sim, e, en, t, target);
          en.state = 'recover'; en.t = en.def.recover;
        }
        break;
      }
      case 'recover': en.anim = 'idle'; if (en.t <= 0) { sim.releaseTokens(e); en.state = 'chase'; en.t = 0.3 + sim.rng.next() * 0.6; } break;
      case 'stagger': en.anim = 'hit'; if (en.t <= 0) { en.state = 'chase'; en.t = 0.3; } break;
      case 'knockdown': en.anim = 'downed'; en.finisherT = Math.max(0, en.t); if (en.t <= 0) { en.state = 'chase'; en.finisherT = 0; en.t = 0.5; } break;
    }
    // integrate
    integrate(sim, e, a, t, mvx, mvz, dt, followingRoute);
  }
  void pa;
}

function startSpecialistAttack(sim: Sim, e: Entity, en: Enemy, tf: Transform, target: Transform) {
  const id = en.hordeSpecialist;
  if (!id || id === 'ash_sentry') return;
  delete en.specialistAlly;
  if (id === 'root_tender') {
    const ally = sim.world.query('enemy').find(candidate => {
      if (candidate === e) return false;
      const other = sim.world.get(candidate, 'enemy')!, loc = sim.world.get(candidate, 'tf')!, body = sim.world.get(candidate, 'actor')!;
      return !body.dead && Math.abs(loc.y - tf.y) < 2 && dist2(loc.x, loc.z, tf.x, tf.z) < 64
        && !other.hordeSpecialist && other.def.id !== 'masked_eight' && other.def.faction === en.def.faction
        && (other.specialistBoostUntil ?? 0) <= sim.time && sim.arena.grid.los(tf.x, tf.z, loc.x, loc.z, 1.4);
    });
    if (ally !== undefined) {
      const loc = sim.world.get(ally, 'tf')!;
      en.specialistAlly = ally; target = loc;
    }
  }
  if (en.state === 'aim') {
    en.specialistTarget = { x: target.x, y: target.y, z: target.z };
  } else {
    const dx = target.x - tf.x, dz = target.z - tf.z, length = Math.hypot(dx, dz) || 1;
    const reach = en.def.reach + .5;
    en.specialistTarget = { x: tf.x + dx / length * reach, y: tf.y, z: tf.z + dz / length * reach };
  }
  tf.yaw = Math.atan2(target.x - tf.x, target.z - tf.z);
  if (id === 'crown_standard_bearer') {
    en.specialistBeat = (en.specialistBeat ?? 0) + 1;
    en.telegraphKind = en.specialistBeat % 2 === 0 ? 'red' : 'white';
    if (en.telegraphKind === 'red') en.t += .18;
  }
}

function finishRootTether(sim: Sim, ally: Entity, tf: Transform) {
  const target = sim.world.get(ally, 'enemy'), body = sim.world.get(ally, 'actor'), loc = sim.world.get(ally, 'tf');
  if (!target || !body || body.dead || !loc || Math.abs(loc.y - tf.y) > 2 || dist2(tf.x, tf.z, loc.x, loc.z) > 100
    || !sim.arena.grid.los(tf.x, tf.z, loc.x, loc.z, 1.4)) return;
  target.specialistBoostUntil = sim.time + 4;
  sim.emit({ t: 'ping', x: loc.x, z: loc.z, e: ally });
  sim.emit({ t: 'cast', kind: 'enemy_chain', x: tf.x, y: tf.y + 1.4, z: tf.z });
}

function strike(sim: Sim, e: Entity, en: Enemy, t: Transform, d: number, toP: number, ti = -1) {
  if (ti === -2) return; // the reading table takes its damage in stepSecret
  const tc = ti >= 0 ? sim.companions[ti] : null;
  if (en.def.role === 'sapper') { // Borrowed Courier: flameless black-oil burst (unblockable)
    sim.emit({ t: 'explosion', x: t.x, z: t.z, r: 3, color: [0.15, 0.1, 0.1] });
    sim.hazards.push({ kind: 'fire', x: t.x, z: t.z, r: 2.8, life: 4, maxLife: 4, dps: 12, team: 1 });
    if (d < 3.2) { if (tc) hitCompanion(sim, tc, en.dmg, t.x, t.z, 1.5, { attacker: e, unblockable: true }); else sim.hitPlayer(e, en.dmg, { unblockable: true, fromX: t.x, fromZ: t.z, knock: 1.5 }); }
    for (const c of sim.companions) if (c !== tc && targetable(sim, c)) { const ct = compTf(sim, c); if (dist2(ct.x, ct.z, t.x, t.z) < 3.2 * 3.2) hitCompanion(sim, c, en.dmg, t.x, t.z, 1.5, { attacker: e, unblockable: true }); }
    sim.damageEnemy(e, 99999, { source: 'other', noValor: true });
    return;
  }
  const lane = en.hordeSpecialist === 'vow_lancer' || en.hordeSpecialist === 'keystone_breaker' || en.hordeSpecialist === 'margin_hound';
  const angle = Math.abs(wrapAngle(toP - t.yaw));
  const laneWidth = en.hordeSpecialist === 'keystone_breaker' ? .88 : .62;
  const facing = lane ? angle < Math.PI / 2 && Math.sin(angle) * d < laneWidth : angle < 1.2;
  const reach = en.def.reach + 0.5;
  const target = tc ? compTf(sim, tc) : sim.playerTf;
  if (d < reach && facing && sim.arena.grid.los(t.x, t.z, target.x, target.z, 1.2)) {
    const dmg = en.dmg * ((en.disarmed ?? 0) > 0 ? 0.3 : 1) * ((en.specialistBoostUntil ?? 0) > sim.time ? 1.2 : 1);
    if (tc) { hitCompanion(sim, tc, dmg, t.x, t.z, en.def.weight >= 2 ? 1.2 : 0.5, { attacker: e, guardBreak: en.def.guardBreak, unblockable: en.telegraphKind === 'red' }); return; }
    const r = sim.hitPlayer(e, dmg, { guardBreak: en.def.guardBreak, unblockable: en.telegraphKind === 'red', fromX: t.x, fromZ: t.z, knock: en.def.weight >= 2 ? 1.2 : 0.5 });
    if (r === 'perfect' || r === 'parried') { en.state = 'stagger'; }
  }
}

function fireEnemyProjectile(sim: Sim, e: Entity, en: Enemy, t: Transform, pt: Transform = sim.playerTf) { const kind = en.def.projKind ?? 'arrow';
  const speed = en.def.projSpeed ?? 20; const h = t.y + (kind === 'sphere' ? 1.5 : 1.6);
  // lead the target slightly
  const dist = Math.hypot(pt.x - t.x, pt.z - t.z); const lead = dist / speed * 0.5;
  const tx = pt.x + pt.vx * lead, tz = pt.z + pt.vz * lead, ty = pt.y + 1.1;
  let dx = tx - t.x, dy = ty - h, dz = tz - t.z; const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
  const p = sim.world.create();
  sim.world.add(p, 'tf', { x: t.x + dx * 0.6, y: h, z: t.z + dz * 0.6, px: t.x, py: h, pz: t.z, yaw: Math.atan2(dx, dz), vx: dx * speed, vy: dy * speed, vz: dz * speed });
  sim.world.add(p, 'proj', { team: 1, kind, dmg: en.dmg * ((en.specialistBoostUntil ?? 0) > sim.time ? 1.2 : 1), life: 3, radius: kind === 'sphere' ? 0.45 : 0.25, pierce: 0, hitList: [], homing: kind === 'sphere' && !en.hordeSpecialist ? (pt === sim.playerTf ? sim.player.e : (sim.companions.find(c => compTf(sim, c) === pt)?.e ?? -1)) : -1, turn: kind === 'sphere' ? 35 : 0, reflectable: kind === 'sphere' || kind === 'knife', absorbable: kind === 'sphere', owner: e, gravity: 0, knock: 0.4, stun: 0, dispel: false, eatsProjectiles: false, color: kind === 'sphere' ? [0.5, 0.05, 0.4] : kind === 'chain' ? [0.25, 0.1, 0.4] : kind === 'bead' ? [0.9, 0.75, 0.3] : [0.2, 0.15, 0.1] });
  sim.emit({ t: 'cast', kind: 'enemy_' + kind, x: t.x, y: h, z: t.z });
}

/** nearest uncorrupted record object in the elite's current zone */
function recordTarget(sim: Sim, t: Transform): { id: string; x: number; z: number } | null {
  const zi = sim.arena.grid.zoneAt(t.x, t.z); let best: { id: string; x: number; z: number } | null = null; let bd = Infinity;
  for (const pr of sim.arena.props) { if (!pr.record || (sim.recordCd[pr.record] ?? 0) > sim.time) continue;
    const x = (pr.rect[0] + pr.rect[2]) / 2, z = (pr.rect[1] + pr.rect[3]) / 2; if (sim.arena.grid.zoneAt(x, z + 1.5) !== zi && sim.arena.grid.zoneAt(x, z - 1.5) !== zi) continue;
    const dd = dist2(x, z, t.x, t.z); if (dd < bd) { bd = dd; best = { id: pr.record, x, z: z + (pr.rect[3] - pr.rect[1]) / 2 + 0.9 }; } }
  return best;
}
const colOut = { x: 0, z: 0, hit: false };
function integrate(sim: Sim, e: Entity, a: Actor, t: Transform, mvx: number, mvz: number, dt: number, followingRoute: boolean) {
  const kd = Math.exp(-7 * dt); a.knockX *= kd; a.knockZ *= kd;
  if (a.bound > 0 || (a.stun > 0 && sim.world.get(e, 'enemy')!.state !== 'emerge')) { mvx = 0; mvz = 0; }
  // separation (crowd)
  let sx = 0, sz = 0;
  sim.hash.query(t.x, t.z, 1.4, near);
  for (const o of near) {
    if (o === e) continue; const ot = sim.world.get(o, 'tf'); const oa = sim.world.get(o, 'actor'); if (!ot || !oa || oa.dead || sim.personalValor && Math.abs(t.y - ot.y) >= 1.8) continue;
    const dx = t.x - ot.x, dz = t.z - ot.z; const d2 = dx * dx + dz * dz; const md = a.radius + oa.radius;
    if (d2 < md * md && d2 > 1e-6) { const d = Math.sqrt(d2); const f = (md - d) / md; sx += (dx / d) * f; sz += (dz / d) * f; }
  }
  // keep off the player
  const pt = sim.playerTf; const pdx = t.x - pt.x, pdz = t.z - pt.z; const pd = Math.hypot(pdx, pdz); const pmd = a.radius + 0.45;
  if (sim.primaryInPlay && (!sim.personalValor || Math.abs(t.y - pt.y) < 1.8) && pd < pmd && pd > 1e-4) { sx += (pdx / pd) * 2; sz += (pdz / pd) * 2; }
  for (const c of sim.companions) { if (c.state === 'out' || !sim.inLocalPlay(c.e)) continue; const ct = compTf(sim, c); if (sim.personalValor && Math.abs(t.y - ct.y) >= 1.8) continue; const cdx = t.x - ct.x, cdz = t.z - ct.z; const cd = Math.hypot(cdx, cdz); if (cd < pmd && cd > 1e-4) { sx += (cdx / cd) * 2; sz += (cdz / cd) * 2; } }
  const desired = Math.hypot(mvx, mvz);
  if (followingRoute && desired > 1e-5) {
    // A crowd can make room, but it cannot pin a pathing enemy against the
    // corner of a breach or reverse its progress through a narrow doorway.
    const dx = mvx / desired, dz = mvz / desired, along = sx * dx + sz * dz;
    const forward = Math.max(-desired / 8, Math.min(desired / 8, along));
    sx = (sx - dx * along) * .2 + dx * forward;
    sz = (sz - dz * along) * .2 + dz * forward;
  }
  let walkX = mvx + sx * 4, walkZ = mvz + sz * 4;
  const enemy = sim.world.get(e, 'enemy')!;
  if (sim.personalValor && (enemy.state === 'chase' || enemy.state === 'circle')) {
    const speed = enemy.speed * (a.chill > 0 ? .7 : 1), magnitude = Math.hypot(walkX, walkZ);
    if (magnitude > speed) { walkX *= speed / magnitude; walkZ *= speed / magnitude; }
  }
  const vx = walkX + a.knockX, vz = walkZ + a.knockZ;
  t.vx = vx; t.vz = vz;
  const knockSpeed = Math.hypot(a.knockX, a.knockZ);
  sim.arena.grid.collide(t.x + vx * dt, t.z + vz * dt, a.radius, colOut, t.y + 0.05);
  // Remembered Road / closed doors are handled by grid + hazards; wall slam = stun (Sheet of Force)
  if (colOut.hit && knockSpeed > 9) { a.stun = Math.max(a.stun, 1.0); a.knockX = a.knockZ = 0; sim.damageEnemy(e, 10, { source: 'magic', noValor: true }); sim.emit({ t: 'explosion', x: colOut.x, z: colOut.z, r: 0.8, color: [0.6, 0.7, 1] }); }
  t.x = colOut.x; t.z = colOut.z;
  t.y = sim.arena.terrainHeight?.(t.x, t.z) ?? 0; t.vy = 0;
}
