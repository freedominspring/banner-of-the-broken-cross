// Ranged combat (§4.10–4.12, §10.9–10.10): hitscan firearms with ADS, bloom, recoil patterns, active reloads,
// heat venting, and per-hero magic projectiles with acquisition-cone homing.
import { onRepair } from './talents';
import { isRecruitKit, recruitMagic, recruitAlt } from './recruits';
import type { Entity } from '../engine/ecs';
import { clamp, dist2 } from '../engine/math';
import { isFirearm, WEAPONS } from './data/weapons';
import { FIRST_PERSON_EYE_HEIGHT } from './render/camera';
import { emptyChamberSeconds, gunBaseDamage, gunFalloff, manualVentSeconds, reloadStartSeconds, shellInsertSeconds, weaponHandling } from './gun-tuning';
import type { GunState, Player, PlayerCommand, SimEvent, Spoil } from './types';
import type { Sim } from './sim';
import { applyNatalieOverload, gainResource, playerDamageMul, spendResource, tierMul, chainLightning } from './player';
import { snapshotCombatDamage } from './combat-stats';
import { COMBAT_BUFFER_SECONDS, SPRINT_TO_FIRE_SECONDS } from './combat-timing';
import { equippedSpell, type SpellSlot } from './meta/combat-loadout';
import { arcanaSpellCost, nativeSpellPrice, THREAD_CHARGE_COST, THREAD_CHARGE_TIME } from './data/spell-variants';
import { castMasterySpell } from './spell-variants';
import { beginHealingCast } from './healing';

const DEG = Math.PI / 180;
export function handlingFor(sim: Sim, p: Player, gunId: string) {
  return weaponHandling(WEAPONS[gunId], p.hero, sim.opts.rank, sim.opts.persistentBonus.gunnery);
}
/** while a ranged action is in progress the face buttons don't start melee */
export function rangedBusy(p: Player, cmd: PlayerCommand) { return cmd.aim && cmd.device === 'pad'; }

/** Ranged spoils also include bows, throws and Wonders. Only firearms use the eye-level view. */
function selectedFirearm(p?: Pick<Player, 'lastRanged' | 'gunSlot' | 'spoils'> | null): Spoil | undefined {
  if (p?.lastRanged !== 'gun') return;
  const spoil = p.spoils[p.gunSlot];
  if (spoil?.gun && isFirearm(spoil.def.id)) return spoil;
}
export function firearmInHand(p?: Pick<Player, 'mode' | 'lastRanged' | 'gunSlot' | 'spoils'> | null): Spoil | undefined {
  return p?.mode === 'gun' ? selectedFirearm(p) : undefined;
}
export function canDrawPadFirearm(p?: Player | null) {
  return p?.mode === 'melee' && p.state === 'free' && !!selectedFirearm(p);
}

export function aimDir(cmd: PlayerCommand): [number, number, number] {
  const cp = Math.cos(cmd.camPitch); return [Math.sin(cmd.camYaw) * cp, -Math.sin(cmd.camPitch), Math.cos(cmd.camYaw) * cp];
}
export function muzzle(sim: Sim, p: Player, cmd: PlayerCommand): [number, number, number] {
  const t = sim.playerTf; const r: [number, number] = [-Math.cos(cmd.camYaw), Math.sin(cmd.camYaw)]; const f = [Math.sin(cmd.camYaw), Math.cos(cmd.camYaw)];
  return [t.x + r[0] * 0.35 * p.shoulder + f[0] * 0.5, t.y + 1.45, t.z + r[1] * 0.35 * p.shoulder + f[1] * 0.5];
}

interface RayHit { e: Entity; t: number; weak: boolean }
/** hitscan against capsule hurtboxes + weak-spot (head) spheres; walls stop the ray */
export function raycastEnemies(sim: Sim, o: [number, number, number], d: [number, number, number], range: number, ignore?: Set<Entity>, nearestOnly = false): { hits: RayHit[]; wallT: number } {
  const ex = o[0] + d[0] * range, ez = o[2] + d[2] * range;
  const wallFrac = sim.arena.grid.raycast(o[0], o[2], ex, ez, 1.2);
  // also floor
  let wallT = wallFrac * range;
  if (sim.arena.campaignCell && sim.arena.terrainHeight) {
    // Undulating campaign terrain can intercept even a level shot. Horde's
    // floor-local fast path remains unchanged inside its vertical wrapper.
    wallT = range;
    for (let distance = 0; distance <= range; distance += .25) {
      const x = o[0] + d[0] * distance, z = o[2] + d[2] * distance, y = o[1] + d[1] * distance, solid = sim.arena.grid.solidAt(x, z);
      if (solid !== 0 && solid > y || y <= sim.arena.terrainHeight(x, z) + .02) { wallT = distance; break; }
    }
  } else if (d[1] < -1e-3) wallT = Math.min(wallT, (o[1] - 0.02) / -d[1]);
  const hits: RayHit[] = [];
  // The camera and non-piercing pellets only consume the nearest hit. Equal
  // distances retain the first hit, matching a stable sort. A piercing round
  // still uses the complete list, and every pellet sees earlier kills.
  const record = (e: Entity, t: number, weak: boolean) => {
    if (!nearestOnly) hits.push({ e, t, weak });
    else if (!hits.length || t < hits[0].t) hits[0] = { e, t, weak };
  };
  const hlen = Math.hypot(d[0], d[2]) || 1e-6;
  for (const e of sim.aliveEnemies()) {
    const t = sim.world.get(e, 'tf')!; const a = sim.world.get(e, 'actor')!; if (ignore?.has(e)) continue;
    const en = sim.world.get(e, 'enemy')!; if (en.state === 'emerge' && en.threshold >= 0 && sim.arena.thresholds[en.threshold].segments > 0) continue;
    // weak spot (head)
    const hy = t.y + a.height - 0.32; const hr = en.def.id === 'gray_hound' ? 0.32 : 0.3;
    const hx = t.x + (en.def.id === 'gray_hound' ? Math.sin(t.yaw) * 0.5 : 0), hz = t.z + (en.def.id === 'gray_hound' ? Math.cos(t.yaw) * 0.5 : 0);
    const cx = hx - o[0], cy = hy - o[1], cz = hz - o[2]; const th = cx * d[0] + cy * d[1] + cz * d[2];
    if (th > 0 && th < wallT) { const px = o[0] + d[0] * th - hx, py = o[1] + d[1] * th - hy, pz = o[2] + d[2] * th - hz; if (px * px + py * py + pz * pz < hr * hr) { record(e, th, true); continue; } }
    // body: vertical capsule (closest approach in XZ)
    const bx = t.x - o[0], bz = t.z - o[2]; const tb = (bx * d[0] + bz * d[2]) / (hlen * hlen);
    if (tb <= 0 || tb > wallT) continue;
    const qx = o[0] + d[0] * tb - t.x, qz = o[2] + d[2] * tb - t.z; const y = o[1] + d[1] * tb;
    if (qx * qx + qz * qz < a.radius * a.radius * 1.1 && y > t.y && y < t.y + a.height - 0.1) record(e, tb, false);
  }
  if (hits.length > 1) hits.sort((a, b) => a.t - b.t);
  return { hits, wallT };
}
/** aim point from the camera ray (parallax fix) */
function aimPoint(sim: Sim, p: Player, cmd: PlayerCommand): [number, number, number] {
  const d = aimDir(cmd);
  const eye: [number, number, number] = isFinite(cmd.eyeX) ? [cmd.eyeX, cmd.eyeY, cmd.eyeZ] : muzzle(sim, p, cmd);
  const r = raycastEnemies(sim, eye, d, 80, undefined, true); const tt = r.hits.length ? r.hits[0].t : r.wallT;
  return [eye[0] + d[0] * tt, eye[1] + d[1] * tt, eye[2] + d[2] * tt];
}
function spreadDir(sim: Sim, base: [number, number, number], deg: number): [number, number, number] {
  if (deg <= 0) return base;
  const ang = sim.rng.next() * Math.PI * 2, rad = Math.sqrt(sim.rng.next()) * deg * DEG;
  // build orthonormal basis
  const up = Math.abs(base[1]) < 0.95 ? [0, 1, 0] : [1, 0, 0];
  let rx = base[1] * up[2] - base[2] * up[1], ry = base[2] * up[0] - base[0] * up[2], rz = base[0] * up[1] - base[1] * up[0]; const rl = Math.hypot(rx, ry, rz); rx /= rl; ry /= rl; rz /= rl;
  const ux = ry * base[2] - rz * base[1], uy = rz * base[0] - rx * base[2], uz = rx * base[1] - ry * base[0];
  const c = Math.cos(ang) * Math.tan(rad), s = Math.sin(ang) * Math.tan(rad);
  const x = base[0] + rx * c + ux * s, y = base[1] + ry * c + uy * s, z = base[2] + rz * c + uz * s; const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
}

export function currentSpread(sim: Sim, p: Player, g: GunState, cmd: PlayerCommand) {
  const gs = g.def.gun!; const hs = handlingFor(sim, p, g.def.id);
  const moving = Math.hypot(cmd.moveX, cmd.moveY) > 0.2;
  let s = gs.adsSpread + (gs.hipSpread * 3 - gs.adsSpread) * (1 - p.adsT) * 0.5; // hip ≈ ×3 aimed base
  if (moving) s *= 1.5; if (p.state === 'dodge') s *= 2;
  s += g.bloom;
  if (p.adsT >= 1 && g.bloom < 0.05 && !moving && gs.pellets === 1) s = 0; // first-shot accuracy while aiming
  if (p.adsT > 0.5) s += hs.sway * 0.15;
  return s * (sim.hordeLessons?.spread(sim.valorPool(sim.ownerForPlayer(p)), sim.time) ?? 1);
}

export function wantsGunShot(p: Player, cmd: PlayerCommand, now: number) {
  const gun = p.lastRanged === 'gun' ? p.spoils[p.gunSlot]?.gun : undefined;
  return !!gun && (cmd.firePress || !!gun.def.gun?.auto && cmd.fireHeld || gun.burstLeft > 0 || (gun.fireBufferedUntil ?? -1) >= now);
}

export function stepRanged(sim: Sim, p: Player, dt: number, cmd: PlayerCommand, options: { guns?: boolean; weaponReady?: boolean; tickSpellCooldowns?: boolean; onSpellCast?: () => void } = {}) {
  if (options.tickSpellCooldowns !== false) { p.fireCd -= dt; p.altCd -= dt; }
  const canAct = options.weaponReady !== false && (p.state === 'free' || p.state === 'charge');
  const queuedShot = p.spoils[p.gunSlot]?.gun?.fireBufferedUntil;
  if (canAct && options.guns !== false && cmd.device === 'pad' && canDrawPadFirearm(p)
    && !cmd.weaponRadial && !cmd.companionRadial && !cmd.quickMelee && !cmd.dodge
    && (cmd.aim || cmd.firePress || cmd.fireHeld || (queuedShot ?? -1) >= sim.time)) {
    p.mode = 'gun';
    // A trigger edge may arrive via the fixed-step latch after the render
    // input has released it. In that case start the shot at the actor's eye.
    if (!cmd.firstPerson) cmd = { ...cmd, firstPerson: true, eyeX: NaN, eyeY: NaN, eyeZ: NaN };
  }
  const wantAim = cmd.aim && canAct && p.state !== 'charge';
  p.aiming = wantAim;
  const selected = options.guns !== false && p.lastRanged === 'gun' ? p.spoils[p.gunSlot] : null;
  const sp = selected && !(sim.opts.noHordeFirearms && isFirearm(selected.def.id)) ? selected : null;
  const g = sp?.gun ?? null;
  const adsTime = g ? (g.def.gun!.cls === 'pistol' ? 0.10 : g.def.gun!.cls === 'shotgun' || g.def.gun!.cls === 'rifle' ? 0.16 : 0.13) * handlingFor(sim, p, g.def.id).adsTimeMul : 0.12;
  p.adsT = clamp(p.adsT + (p.aiming ? dt / adsTime : -dt / 0.1), 0, 1);
  if (cmd.shoulderSwap && p.aiming) p.shoulder = p.shoulder === 1 ? -1 : 1;
  // tick every gun (heat cools, bloom recovers, reload progresses only for the one in hand)
  const sprinting = canAct && cmd.sprint && !wantAim && !wantsGunShot(p, cmd, sim.time) && Math.hypot(cmd.moveX, cmd.moveY) > 0.3;
  p.sprintToFire = sprinting ? SPRINT_TO_FIRE_SECONDS : Math.max(0, (p.sprintToFire ?? 0) - dt);
  if (options.guns !== false) for (const s of p.spoils) if (s?.gun) {
    tickGun(sim, p, s, dt, s === sp);
    if (s !== sp || p.mode === 'melee' && cmd.device !== 'pad' && !cmd.firePress && !cmd.fireHeld) {
      delete s.gun.fireBufferedUntil; s.gun.burstLeft = 0;
    }
  }
  if (g && cmd.firePress) g.fireBufferedUntil = sim.time + COMBAT_BUFFER_SECONDS;
  if (g?.fireBufferedUntil !== undefined && g.fireBufferedUntil < sim.time) delete g.fireBufferedUntil;
  if (!canAct) {
    cancelSpellCharge(p);
    if (p.state === 'dodge' && g && g.reloadT > 0 && !g.magIn) g.reloadT = 0;
    return;
  }
  // Reload or vent. Legacy pad commands can still use Light while aiming.
  const reloadPress = cmd.reload || (cmd.device === 'pad' && cmd.aim && cmd.light);
  if (reloadPress && g) startOrActiveReload(sim, p, sp!);
  if (stepSpellInputs(sim, p, dt, cmd, p.lastRanged === 'magic' || options.guns === false)) options.onSpellCast?.();
  // fire
  if (!g) return;
  const gs = g.def.gun!;
  const press = g.fireBufferedUntil !== undefined;
  const continuingBurst = g.burstLeft > 0;
  if (!press && !continuingBurst && !(gs.auto && cmd.fireHeld)) return;
  if (p.swapT > 0 || (p.sprintToFire ?? 0) > 0 || g.cooldown > 0 || g.overheat > 0) return;
  if (g.reloadT > 0) {
    if (!gs.perShell || g.mag <= 0 || !press) return;
    g.reloadT = 0; // loaded tube can interrupt between shell insertions
  }
  if (continuingBurst && g.mag <= 0) { g.burstLeft = 0; return; }
  if (!continuingBurst) {
    delete g.fireBufferedUntil;
    if (gs.burst) g.burstLeft = gs.burst;
  }
  const interval = 60 / gs.rpm;
  const heldCadence = continuingBurst || !!gs.auto && !!cmd.fireHeld && !press;
  const carry = heldCadence && sim.time - g.lastShot <= interval + dt + 1e-6 ? Math.max(-dt, Math.min(0, g.cooldown)) : 0;
  fireGun(sim, p, sp!, cmd, carry);
}

export function cancelSpellCharge(p: Player) { p.castCharge = 0; delete p.castChargeSlot; }

function stepSpellInputs(sim: Sim, p: Player, dt: number, cmd: PlayerCommand, mainActive: boolean) {
  const healing = mainActive && p.magicSelection === 'healing';
  if (healing && cmd.firePress && p.swapT <= 0 && beginHealingCast(sim, p)) return true;
  const inputs = [
    { slot: 'alternate', active: true, pressed: cmd.alt || (cmd.device === 'pad' && cmd.aim && cmd.heavyPress), held: !!cmd.altHeld },
    { slot: 'main', active: mainActive && !healing, pressed: cmd.firePress, held: cmd.fireHeld },
  ] as const;
  const thread = inputs.find(input => input.active && equippedSpell(sim.opts.combatLoadout, p.hero, input.slot, sim.opts.heroLevel).id === 'natalie:primary');
  if (p.castChargeSlot !== thread?.slot || p.swapT > 0) cancelSpellCharge(p);
  if (p.swapT > 0) return false;
  let cast = false;
  for (const input of inputs) {
    if (!input.active) continue;
    if (input === thread) {
      if (input.held) {
        p.castChargeSlot = input.slot;
        p.castCharge += dt;
      } else if (p.castChargeSlot === input.slot) {
        const charged = p.castCharge >= THREAD_CHARGE_TIME;
        cancelSpellCharge(p);
        cast = castEquippedSpell(sim, p, cmd, input.slot, charged) || cast;
      } else if (input.pressed) cast = castEquippedSpell(sim, p, cmd, input.slot) || cast;
    } else if (input.pressed) cast = castEquippedSpell(sim, p, cmd, input.slot) || cast;
  }
  return cast;
}

function tickGun(sim: Sim, p: Player, s: Spoil, dt: number, inHand: boolean) {
  const g = s.gun!; const gs = s.def.gun!; const hs = handlingFor(sim, p, s.def.id);
  g.cooldown -= dt;
  if (sim.time - g.lastShot > 0.1) g.bloom = Math.max(0, g.bloom - 9 * hs.bloomRecovery * dt);
  if (sim.time - g.lastShot > 0.5) g.shotIndex = 0;
  if (gs.heat) {
    if (g.overheat > 0) { g.overheat -= dt; g.heat = Math.max(0, g.heat - 60 * dt); if (g.overheat <= 0) { g.heat = 0; sim.emit({ t: 'reload', stage: 'vent', gun: s.def.id }); } }
    else if (sim.time - g.lastShot > 0.35) g.heat = Math.max(0, g.heat - 35 * dt);
  }
  if (!inHand || g.reloadT <= 0) return;
  g.reloadT -= dt; const prog = 1 - g.reloadT / g.reloadDur;
  if (gs.perShell) {
    if (g.reloadT <= 0) {
      if (g.reserve > 0 && g.mag < gs.mag) { g.mag++; g.reserve--; sim.emit({ t: 'reload', stage: 'shell', gun: s.def.id }); }
      if (g.mag < gs.mag && g.reserve > 0) { g.reloadT = g.reloadDur = shellInsertSeconds(hs.reloadMul, false); } else { g.reloadT = 0; if (g.reloadEmpty) { g.cooldown = emptyChamberSeconds(hs.reloadMul); sim.emit({ t: 'reload', stage: 'chamber', gun: s.def.id }); } }
    }
    return;
  }
  const magInAt = gs.cls === 'pistol' ? 0.55 : 0.6;
  if (!g.magIn && prog >= 0.18 && prog - dt / g.reloadDur < 0.18) sim.emit({ t: 'reload', stage: 'magout', gun: s.def.id });
  if (!g.magIn && prog >= magInAt) { g.magIn = true; const need = gs.mag - g.mag; const take = Math.min(need, g.reserve); g.mag += take; g.reserve -= take; sim.emit({ t: 'reload', stage: 'magin', gun: s.def.id }); }
  if (g.reloadT <= 0) { g.reloadT = 0; if (g.reloadEmpty) sim.emit({ t: 'reload', stage: 'chamber', gun: s.def.id }); }
}

/** the active-reload sweet spot as fractions of the reload (shown on the ammo bar) */
export function activeWindow(sim: Sim, p: Player, g: GunState): [number, number] {
  const hs = handlingFor(sim, p, g.def.id); const start = 0.32; return [start, Math.min(0.9, start + hs.activeWindow / Math.max(0.3, g.reloadDur))];
}
function startOrActiveReload(sim: Sim, p: Player, s: Spoil) {
  const g = s.gun!; const gs = s.def.gun!; const hs = handlingFor(sim, p, s.def.id);
  if (gs.heat) { // vent
    if (g.overheat <= 0 && g.heat > 5) { g.overheat = manualVentSeconds(hs.reloadMul); sim.emit({ t: 'reload', stage: 'vent', gun: s.def.id }); }
    return;
  }
  if (g.reloadT > 0) {
    if (gs.perShell || g.activeTried) return;
    g.activeTried = true; const prog = 1 - g.reloadT / g.reloadDur; const [a, b] = activeWindow(sim, p, g);
    if (prog >= a && prog <= b) {
      const take = Math.min(gs.mag - g.mag, g.reserve);
      g.mag += take; g.reserve -= take; g.reloadT = 0; g.magIn = true; g.dmgBuff = 1.1;
      sim.emit({ t: 'reload', stage: 'active', gun: s.def.id });
      if (take > 0 && sim.hordeLessons?.reload(sim.valorPool(sim.ownerForPlayer(p)), sim.time)) sim.noteHordeLesson('quiet_pane');
    }
    else { g.reloadT += 0.4; g.reloadDur += 0.4; sim.emit({ t: 'reload', stage: 'activeFail', gun: s.def.id }); }
    return;
  }
  if (g.mag >= gs.mag || g.reserve <= 0) return;
  g.reloadEmpty = g.mag === 0; g.magIn = false; g.activeTried = false; g.dmgBuff = 1;
  g.reloadDur = g.reloadT = reloadStartSeconds(gs, hs.reloadMul, g.reloadEmpty, p.lamps.includes('haste'));
  sim.emit({ t: 'reload', stage: 'start', gun: s.def.id });
}

function firstPersonShotOrigin(sim: Sim, cmd: PlayerCommand): [number, number, number] {
  const t = sim.playerTf;
  const height = t.y + FIRST_PERSON_EYE_HEIGHT;
  const { eyeX: x, eyeY: y, eyeZ: z } = cmd;
  // A rendered pose can lag a movement or a floor cut. Reject a stale eye
  // beyond the current actor or across a newly obstructed route to its head.
  if (Math.hypot(x - t.x, y - height, z - t.z) <= .8 && sim.arena.grid.raycast(t.x, t.z, x, z, 1.2) >= 1) return [x, y, z];
  return [t.x, height, t.z];
}

function firstPersonWorldMuzzle(sim: Sim, p: Player, cmd: PlayerCommand, eye: [number, number, number]): [number, number, number] {
  const at = muzzle(sim, p, cmd);
  const clear = sim.arena.grid.raycast(eye[0], eye[2], at[0], at[2], Math.min(eye[1], at[1]));
  const fraction = clear === 1 ? 1 : Math.max(0, clear - .08);
  return [eye[0] + (at[0] - eye[0]) * fraction, eye[1] + (at[1] - eye[1]) * fraction, eye[2] + (at[2] - eye[2]) * fraction];
}

function fireGun(sim: Sim, p: Player, s: Spoil, cmd: PlayerCommand, cadenceCarry: number) {
  const g = s.gun!; const gs = s.def.gun!; const hs = handlingFor(sim, p, s.def.id);
  if (gs.heat) { if (g.heat >= 100) { g.overheat = 2.0; sim.emit({ t: 'reload', stage: 'overheat', gun: s.def.id }); return; } }
  else if (g.mag <= 0) { sim.emit({ t: 'dryfire' }); g.cooldown = 0.25; g.burstLeft = 0; if (g.reserve > 0) startOrActiveReload(sim, p, s); return; }
  const interval = 60 / gs.rpm; g.cooldown = (gs.burst && g.burstLeft <= 1 ? interval * 3.5 : interval) + cadenceCarry;
  if (g.burstLeft > 0) g.burstLeft--;
  if (gs.heat) g.heat = Math.min(100, g.heat + 3.2); else if (!sim.rng.chance(hs.freeShot)) g.mag--;
  const t = sim.playerTf;
  const firstPerson = cmd.firstPerson && isFirearm(s.def.id);
  const mz = firstPerson ? firstPersonShotOrigin(sim, cmd) : muzzle(sim, p, cmd);
  let bd = aimDir(cmd);
  if (!firstPerson) {
    const ap = aimPoint(sim, p, cmd);
    bd = [ap[0] - mz[0], ap[1] - mz[1], ap[2] - mz[2]];
    const length = Math.hypot(...bd) || 1;
    bd = [bd[0] / length, bd[1] / length, bd[2] / length];
  }
  // controller bullet-bend ≤1° toward centre mass (§22.6)
  if (cmd.device === 'pad') bd = bendToward(sim, mz, bd, 1.0);
  const spread = currentSpread(sim, p, g, cmd);
  const dmgBase = gunBaseDamage(gs, s.tier, hs.damageMul) * g.dmgBuff * playerDamageMul(sim, p);
  if (gs.projectile) { // thrown spoils & the Great-Bow travel (§4.11 responsiveness rules)
    const kind = gs.projectile === 'arrow' ? 'garrow' : gs.projectile === 'knife' ? 'gknife' : 'oil';
    const d0 = spreadDir(sim, bd, currentSpread(sim, p, g, cmd)); const dd: [number, number, number] = kind === 'oil' ? [d0[0], d0[1] + 0.15, d0[2]] : d0;
    spawnProj(sim, mz, dd, kind === 'garrow' ? 55 : kind === 'gknife' ? 40 : 18, { kind, dmg: dmgBase, headMult: gs.headMult + hs.weakBonus, radius: 0.3, pierce: gs.pierce ?? 0, gravity: kind === 'oil' ? 14 : kind === 'gknife' ? 2 : 1, knock: 0.8, color: gs.tracer });
    sim.emit({ t: 'shot', gun: s.def.id, sound: gs.sound, ox: mz[0], oy: mz[1], oz: mz[2], ex: mz[0], ey: mz[1], ez: mz[2], tracer: false, color: gs.tracer, trauma: 0.03, ads: p.adsT > 0.5, mag: g.mag, magMax: gs.mag });
    g.lastShot = sim.time; p.fireCd = 0; t.yaw = cmd.camYaw; if (g.mag === 0 && g.reserve > 0) startOrActiveReload(sim, p, s); return;
  }
  let anyHit = false;
  let firstPellet: { x: number; y: number; z: number; tracer: boolean } | undefined;
  const extraPellets: NonNullable<Extract<SimEvent, { t: 'shot' }>['extraPellets']> = [];
  for (let k = 0; k < gs.pellets; k++) {
    const d = spreadDir(sim, bd, spread); const r = raycastEnemies(sim, mz, d, gs.range * 1.6, undefined, !gs.pierce);
    let pierce = gs.pierce ?? 0; let endT = r.wallT;
    for (const h of r.hits) {
      const fall = gunFalloff(gs.range, h.t);
      const dmg = dmgBase * fall * (h.weak ? gs.headMult + hs.weakBonus : 1);
      const ha = sim.world.get(h.e, 'actor')!;
      const impact = (gs.impact ?? 0.25) / gs.pellets;
      sim.damageEnemy(h.e, dmg, { source: 'gun', weak: h.weak, crit: h.weak, knock: impact * 1.2, fromX: t.x, fromZ: t.z, hitstop: gs.cls === 'shotgun' ? 0.04 : 0.025, y: mz[1] + d[1] * h.t, kind: 'gun' });
      if (gs.shock && sim.rng.chance(0.2)) chainLightning(sim, h.e, dmg * 0.4, 2);
      if (s.def.id === 'catalog_chains') ha.bound = Math.max(ha.bound, 5);
      if (s.def.id === 'word_of_heat') sim.applyBurn(h.e, 4, 10, { hero: p.hero, companion: -1 }, 'gun');
      anyHit = true; if (h.weak) sim.stats.headshots++;
      if (pierce-- <= 0) { endT = h.t; break; }
    }
    const tracer = gs.pellets > 1 ? k < 3 : gs.cls === 'smg' || gs.cls === 'energy' ? g.shotIndex % 3 === 0 : true;
    const pellet = { x: mz[0] + d[0] * endT, y: mz[1] + d[1] * endT, z: mz[2] + d[2] * endT, tracer };
    if (k === 0) firstPellet = pellet; else extraPellets.push(pellet);
  }
  if (firstPellet) sim.emit({ t: 'shot', gun: s.def.id, sound: gs.sound, ox: mz[0], oy: mz[1], oz: mz[2],
    ex: firstPellet.x, ey: firstPellet.y, ez: firstPellet.z, tracer: firstPellet.tracer, color: gs.tracer,
    trauma: (gs.trauma ?? 0.05) * (p.adsT > 0.5 ? 0.5 : 1), ads: p.adsT > 0.5,
    mag: gs.heat ? Math.round(100 - g.heat) : g.mag, magMax: gs.heat ? 100 : gs.mag,
    ...(firstPerson ? { muzzle: firstPersonWorldMuzzle(sim, p, cmd, mz) } : {}),
    ...(extraPellets.length ? { extraPellets } : {}) });
  sim.stats.shots++; if (anyHit) sim.stats.shotsHit++;
  // bloom + learnable recoil pattern: climb for the first 6 shots with a gun-specific drift, then a narrow sway
  g.bloom = Math.min(8, g.bloom + gs.recoil * 0.35 * hs.bloomMul); g.lastShot = sim.time;
  const i = g.shotIndex++; const seed = s.def.id.length;
  const climb = gs.recoil * 0.55 * hs.recoilMul * (i < 6 ? 1 : 0.35);
  const drift = gs.recoil * 0.22 * hs.recoilMul * (i < 6 ? Math.sin(seed + i * 0.35) * 0.6 + 0.4 * Math.sign(Math.sin(seed)) : Math.sin(i * 1.7 + seed));
  sim.emit({ t: 'recoil', pitch: climb * DEG * (cmd.device === 'pad' ? 0.85 : 1), yaw: drift * DEG * (cmd.device === 'pad' ? 0.85 : 1) });
  p.fireCd = 0; p.idleT = 0; t.yaw = cmd.camYaw;
  if (!gs.heat && g.mag === 0 && g.reserve > 0) startOrActiveReload(sim, p, s); // auto-reload on empty
}

function bendToward(sim: Sim, o: [number, number, number], d: [number, number, number], maxDeg: number): [number, number, number] {
  let best: [number, number, number] | null = null, ba = maxDeg * DEG;
  for (const e of sim.aliveEnemies()) {
    const t = sim.world.get(e, 'tf')!; const a = sim.world.get(e, 'actor')!; const cx = t.x - o[0], cy = t.y + a.height * 0.5 - o[1], cz = t.z - o[2]; const l = Math.hypot(cx, cy, cz); if (l > 40) continue;
    const ang = Math.acos(clamp((cx * d[0] + cy * d[1] + cz * d[2]) / l, -1, 1)); if (ang < ba) { ba = ang; best = [cx / l, cy / l, cz / l]; }
  }
  if (!best) return d; const k = 0.5; const x = d[0] + (best[0] - d[0]) * k, y = d[1] + (best[1] - d[1]) * k, z = d[2] + (best[2] - d[2]) * k; const l = Math.hypot(x, y, z); return [x / l, y / l, z / l];
}

/** acquisition cone (2° mouse / 5° pad): target nearest the crosshair */
export function acquire(sim: Sim, p: Player, o: [number, number, number], d: [number, number, number], coneDeg: number): Entity {
  if (p.lockTarget >= 0 && sim.world.isAlive(p.lockTarget)) return p.lockTarget;
  let best = -1, ba = coneDeg * DEG;
  for (const e of sim.aliveEnemies()) {
    const t = sim.world.get(e, 'tf')!; const a = sim.world.get(e, 'actor')!; const cx = t.x - o[0], cy = t.y + a.height * 0.55 - o[1], cz = t.z - o[2]; const l = Math.hypot(cx, cy, cz); if (l > 45) continue;
    const ang = Math.acos(clamp((cx * d[0] + cy * d[1] + cz * d[2]) / l, -1, 1)); if (ang < ba) { ba = ang; best = e; }
  }
  return best;
}

export function spawnProj(sim: Sim, o: [number, number, number], d: [number, number, number], speed: number, pr: Partial<import('./types').Projectile> & { kind: import('./types').Projectile['kind']; dmg: number }) {
  const e = sim.world.create();
  sim.world.add(e, 'tf', { x: o[0], y: o[1], z: o[2], px: o[0], py: o[1], pz: o[2], yaw: Math.atan2(d[0], d[2]), vx: d[0] * speed, vy: d[1] * speed, vz: d[2] * speed });
  const thrown=['rubble','tankard','wrench','palm'].includes(pr.kind);
  const magical=!['garrow','gknife','oil','arrow','garrow','gknife'].includes(pr.kind);
  const spell = pr.spell ?? (magical ? `${sim.player.hero}:${thrown ? 'alternate' : 'primary'}` : undefined);
  const rebate = pr.team !== 1 && (pr.kind === 'ember' && spell === 'christian:primary' || pr.kind === 'bolt' && spell === 'bard:primary');
  const slot = pr.ownerCompanion ?? sim.companions.find(c => c.e === pr.owner)?.slot ?? -1;
  const reward = sim.rewardOwner(pr.ownerHero, slot, pr.ownerProfile);
  const caster = reward.companion >= 0 ? sim.companions.find(c => c.human && c.slot === reward.companion && c.hero === reward.hero && c.rewardProfile === reward.profileId) : undefined;
  const combatSnapshot = caster?.combatOptions && snapshotCombatDamage(caster.combatOptions);
  sim.world.add(e, 'proj', { team: 0, life: 2.5, radius: 0.35, pierce: 0, hitList: [], homing: -1, turn: 0, reflectable: false, absorbable: false, owner: sim.player.e,
    ...((pr.kind === 'garrow' || pr.kind === 'gknife') ? { launchOrigin: { x: o[0], z: o[2] } } : {}),
    ...(spell ? { spell } : {}),
    ...(rebate ? { spellRebate: pr.spellRebate ?? { claimed: false } } : {}),
    gravity: 0, knock: 0.5, stun: 0, dispel: false, eatsProjectiles: false, color: [1, 1, 1], ...pr,
    ownerHero: reward.hero, ownerCompanion: reward.companion, ownerProfile: reward.profileId ?? null,
    ...(combatSnapshot ? { combatSnapshot } : {}) } as import('./types').Projectile);
  return e;
}

/** Inputs follow equipped slots; cooldowns, charge and ammunition follow the spell. */
export function castEquippedSpell(sim: Sim, p: Player, cmd: PlayerCommand, slot: SpellSlot, charged = false): boolean {
  const spell = equippedSpell(sim.opts.combatLoadout, p.hero, slot, sim.opts.heroLevel);
  const physicalThrow = spell.nativeSlot === 'alternate' && (p.hero === 'christian' || p.hero === 'wayward' || p.hero === 'edmund');
  if (!physicalThrow && sim.silenced()) {
    sim.emit({ t: 'denied', reason: 'Silenced by a shadow chain: move toward the binder' });
    return false;
  }
  if (spell.mastery) {
    const { origin, direction, point } = spellAim(sim, p, cmd);
    return castMasterySpell(sim, p, cmd, spell.mastery, origin, direction, point);
  }
  if (spell.nativeSlot === 'alternate') return p.altCd <= 0 && castAlt(sim, p, cmd);
  return p.fireCd <= 0 && (spell.id === 'natalie:primary' ? castThread(sim, p, cmd, charged) : castMagic(sim, p, cmd));
}

export function payNativeSpell(sim: Sim, p: Player, slot: 'primary' | 'alternate', charged = false) {
  const cost = charged ? THREAD_CHARGE_COST : arcanaSpellCost(nativeSpellPrice(p.hero, slot), sim.opts.heroAttributes.magic);
  return spendResource(sim, p, cost, !charged);
}

function spellAim(sim: Sim, p: Player, cmd: PlayerCommand) {
  const origin = muzzle(sim, p, cmd), point = aimPoint(sim, p, cmd);
  origin[1] = sim.playerTf.y + 1.35;
  const [dx, dy, dz] = [point[0] - origin[0], point[1] - origin[1], point[2] - origin[2]];
  const length = Math.hypot(dx, dy, dz);
  const direction: [number, number, number] = length > 1e-6 ? [dx / length, dy / length, dz / length] : aimDir(cmd);
  return { origin, direction, point };
}

export function castMagic(sim: Sim, p: Player, cmd: PlayerCommand): boolean {
  const { origin: o, direction: d } = spellAim(sim, p, cmd);
  const cone = cmd.device === 'pad' ? 5 : 2; const tgt = acquire(sim, p, o, aimDir(cmd), cone);
  const locked = tgt >= 0 && tgt === p.lockTarget; const lockMul = locked ? 0.9 : 1; const dm = playerDamageMul(sim, p) * lockMul;
  const t = sim.playerTf;
  if (p.hero === 'christian') {
    if (!payNativeSpell(sim, p, 'primary')) return false; p.fireCd = 0.32;
    spawnProj(sim, o, d, 24, { kind: 'ember', dmg: 20 * (1 + 0.18 * p.flame) * dm * tierMul(p.signatureTier), radius: 0.35 + 0.08 * p.flame, homing: tgt, turn: locked ? 360 : 60, eatsProjectiles: true, color: [1, 0.55, 0.15], knock: 0.6 });
  } else if (p.hero === 'wayward') {
    if (!payNativeSpell(sim, p, 'primary')) return false; p.fireCd = 0.5;
    spawnProj(sim, o, d, 15, { kind: 'crescent', dmg: 24 * dm * tierMul(p.signatureTier), radius: 1.25, pierce: 99, dispel: true, eatsProjectiles: true, color: [0.9, 0.9, 1], homing: locked ? tgt : -1, turn: locked ? 200 : 0, knock: 1.0, life: 1.6 });
  } else if (p.hero === 'edmund') { // Rivet Sparks: a short spray that also repairs a barricade it is aimed through
    if (!payNativeSpell(sim, p, 'primary')) return false; p.fireCd = 0.4; const yaw = Math.atan2(d[0], d[2]);
    for (let i = -2; i <= 2; i++) { const a2 = yaw + i * 0.12; spawnProj(sim, o, [Math.sin(a2), d[1], Math.cos(a2)], 30, { kind: 'spark', dmg: 8 * dm * tierMul(p.signatureTier), radius: 0.3, life: 0.28, knock: 0.3, color: [1, 0.75, 0.3] }); }
    let best = -1, bd = 25; sim.arena.thresholds.forEach((th, ti) => { const d2 = dist2(th.inner[0], th.inner[1], t.x, t.z); if (th.segments < th.maxSegments && d2 < bd) { bd = d2; best = ti; } });
    if (best >= 0 && (p.shotsSinceRepair = (p.shotsSinceRepair ?? 0) + 1) >= 3) { p.shotsSinceRepair = 0; const th = sim.arena.thresholds[best]; sim.setBarricade(best, th.segments + 1); sim.stats.repairs++; onRepair(sim); sim.emit({ t: 'barricade', ti: best, segments: th.segments, repaired: true }); }
  } else if (isRecruitKit(p.hero)) { if (!recruitMagic(sim, p, cmd, o, d, tgt, dm * tierMul(p.signatureTier))) return false; }
  else return castThread(sim, p, cmd, false);
  t.yaw = cmd.camYaw; p.idleT = 0;
  sim.emit({ t: 'cast', kind: p.hero, x: o[0], y: o[1], z: o[2] });
  sim.emit({t:'spellFx',id:p.hero+':primary',x:o[0],y:o[1],z:o[2]});
  sim.emit({ t: 'shot', gun: 'magic_' + p.hero, sound: 'magic', ox: o[0], oy: o[1], oz: o[2], ex: o[0], ey: o[1], ez: o[2], tracer: false, color: [0.5, 0.7, 1], trauma: 0.05 * (p.adsT > 0.5 ? 0.5 : 1), ads: p.adsT > 0.5, mag: 0, magMax: 0 });
  return true;
}

/** Natalie's Thread of Blue Light (§5.3 v0.6): slow (1.2/s), precise; severs revealed bindings and tethers.
 *  Charged: one seeking thread. Overload above 100 Radiance: +50% power for 2% HP (v0.9; never below half health). */
export const THREAD = { rate: 1.2, cost: nativeSpellPrice('natalie', 'primary'), chargedCost: THREAD_CHARGE_COST, dmg: 34, chargedDmg: 70, severMul: 2.5 };
export function castThread(sim: Sim, p: Player, cmd: PlayerCommand, charged: boolean): boolean {
  const { origin: o, direction: d } = spellAim(sim, p, cmd);
  const cone = cmd.device === 'pad' ? 5 : 2; const tgt = acquire(sim, p, o, aimDir(cmd), charged ? 12 : cone);
  const locked = tgt >= 0 && tgt === p.lockTarget; const dm = playerDamageMul(sim, p) * (locked ? 0.9 : 1);
  const radianceBeforeCast = p.radiance;
  if (!payNativeSpell(sim, p, 'primary', charged)) return false;
  const over = applyNatalieOverload(sim, p, radianceBeforeCast);
  p.fireCd = 1 / THREAD.rate; const t = sim.playerTf; t.yaw = cmd.camYaw; p.idleT = 0;
  spawnProj(sim, o, d, charged ? 22 : 46, { kind: charged ? 'seeker' : 'thread', dmg: (charged ? THREAD.chargedDmg : THREAD.dmg) * over * dm * tierMul(p.signatureTier), radius: charged ? 0.4 : 0.22, pierce: charged ? 0 : 1,
    homing: charged ? tgt : locked ? tgt : -1, turn: charged ? 540 : locked ? 360 : 0, color: [0.4, 0.7, 1], knock: 0.4, life: charged ? 3 : 1.6 });
  sim.emit({ t: 'cast', kind: charged ? 'natalie_seeker' : 'natalie', x: o[0], y: o[1], z: o[2] });
  sim.emit({t:'spellFx',id:'natalie:primary',x:o[0],y:o[1],z:o[2],scale:charged?1.45:1});
  sim.emit({ t: 'shot', gun: 'magic_natalie', sound: 'magic', ox: o[0], oy: o[1], oz: o[2], ex: o[0], ey: o[1], ez: o[2], tracer: false, color: [0.5, 0.7, 1], trauma: (charged ? 0.1 : 0.06) * (p.adsT > 0.5 ? 0.5 : 1), ads: p.adsT > 0.5, mag: 0, magMax: 0 });
  return true;
}

function castAlt(sim: Sim, p: Player, cmd: PlayerCommand): boolean {
  const o = muzzle(sim, p, cmd); o[1] = sim.playerTf.y + 1.5; const d = aimDir(cmd); const dm = playerDamageMul(sim, p);
  if (p.hero === 'christian') {
    if (p.rubble <= 0) { sim.emit({ t: 'denied', reason: 'No rubble: refill at a rubble pile' }); p.altCd = 0.3; return false; }
    p.rubble--; p.altCd = 0.6; const dd: [number, number, number] = [d[0], d[1] + 0.18, d[2]];
    spawnProj(sim, o, dd, 20, { kind: 'rubble', dmg: 38 * dm, radius: 0.5, gravity: 14, knock: 2.5, stun: 0.8, color: [0.4, 0.38, 0.35] });
  } else if (p.hero === 'wayward') {
    if (p.tankards <= 0) { sim.emit({ t: 'denied', reason: 'Out of tankards' }); p.altCd = 0.3; return false; }
    p.tankards--; p.altCd = 0.45; const dd: [number, number, number] = [d[0], d[1] + 0.12, d[2]];
    spawnProj(sim, o, dd, 22, { kind: 'tankard', dmg: 12 * dm, radius: 0.4, gravity: 12, stun: 1.6, color: [0.7, 0.5, 0.25] });
  } else if (isRecruitKit(p.hero)) { if (!recruitAlt(sim, p, cmd, dm)) return false;
  } else if (p.hero === 'edmund') { // thrown wrench: seeks and bounces through up to 3 enemies
    p.altCd = 1.1; const tgt = acquire(sim, p, o, d, 20);
    spawnProj(sim, o, d, 24, { kind: 'wrench', dmg: 26 * dm, radius: 0.45, pierce: 2, homing: tgt, turn: 420, stun: 0.6, knock: 1.4, life: 1.4, color: [0.6, 0.6, 0.65] });
  } else {
    const radianceBeforeCast = p.radiance;
    if (!payNativeSpell(sim, p, 'alternate')) { p.altCd = 0.3; return false; } p.altCd = 0.9;
    const over = applyNatalieOverload(sim, p, radianceBeforeCast);
    spawnProj(sim, o, d, 26, { kind: 'palm', dmg: 34 * dm * over, radius: 1.1, life: 0.3, pierce: 6, knock: 7, stun: 1.0, color: [0.5, 0.75, 1] });
    sim.hitstop = Math.max(sim.hitstop, 0.05);
  }
  sim.emit({ t: 'cast', kind: 'alt_' + p.hero, x: o[0], y: o[1], z: o[2] });
  sim.emit({t:'spellFx',id:p.hero+':alternate',x:sim.playerTf.x,y:sim.playerTf.y+1.25,z:sim.playerTf.z});
  p.idleT = 0;
  void gainResource; void dist2;
  return true;
}

/** buy ammo at a rack (half-ish price) */
export function refillGun(g: GunState) { const gs = g.def.gun!; g.reserve = Math.max(g.reserve, gs.reserve); g.mag = gs.mag; g.heat = 0; g.overheat = 0; }
