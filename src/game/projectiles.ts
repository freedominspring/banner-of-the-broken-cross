// Projectiles: magic (player + enemy), thrown spoils, arrows. Reflection, absorption, dispel (§4.4, §4.12).
import { foldEnemy } from './recruits';
import { targetable, compTf, hitCompanion } from './companions';
import { dist2, clamp } from '../engine/math';
import type { Sim } from './sim';
import { masterySpell } from './data/spell-variants';

const DEG = Math.PI / 180;
export function stepProjectiles(sim: Sim, dt: number) {
  const pt = sim.playerTf; const p = sim.player;
  const projs = sim.world.query('proj');
  const circles = sim.hazards.filter(h => h.kind === 'circle');
  for (const e of projs) {
    // Interception is immediate even though ECS removal is deferred until flush.
    if (sim.world.isPendingDestroy(e)) continue;
    const pr = sim.world.get(e, 'proj')!; const t = sim.world.get(e, 'tf')!;
    pr.life -= dt; if (pr.life <= 0) { endProj(sim, e); continue; }
    // homing (turn rate in deg/s), horizontal + vertical
    if (pr.homing >= 0 && pr.turn > 0) {
      const ht = sim.world.get(pr.homing, 'tf'); const ha = sim.world.get(pr.homing, 'actor');
      if (ht && ha && !ha.dead && sim.inLocalPlay(pr.homing)) {
        const sp = Math.hypot(t.vx, t.vy, t.vz); const ty = ht.y + (pr.team === 1 ? 1.1 : ha.height * 0.55);
        let dx = ht.x - t.x, dy = ty - t.y, dz = ht.z - t.z; const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
        const cx = t.vx / sp, cy = t.vy / sp, cz = t.vz / sp; const ang = Math.acos(clamp(cx * dx + cy * dy + cz * dz, -1, 1));
        const maxA = pr.turn * DEG * dt; const k = ang > 1e-4 ? Math.min(1, maxA / ang) : 1;
        let nx = cx + (dx - cx) * k, ny = cy + (dy - cy) * k, nz = cz + (dz - cz) * k; const nl = Math.hypot(nx, ny, nz) || 1;
        t.vx = (nx / nl) * sp; t.vy = (ny / nl) * sp; t.vz = (nz / nl) * sp;
      }
    }
    if (pr.pending !== undefined && pr.pending > 0) { // Wayward deflect choice resolving
      pr.pending -= dt; const pp = sim.playerTf; t.x = pp.x + Math.sin(pp.yaw) * 0.9; t.z = pp.z + Math.cos(pp.yaw) * 0.9; t.y = pp.y + 1.4;
      if (pr.pending <= 0 || !sim.cmd.blockHeld) { resolveDeflect(sim, e, pr, t, sim.cmd.blockHeld); }
      continue;
    }
    t.vy -= pr.gravity * dt;
    t.x += t.vx * dt; t.y += t.vy * dt; t.z += t.vz * dt; t.yaw = Math.atan2(t.vx, t.vz);
    // walls / floor
    const solid = sim.arena.grid.solidAt(t.x, t.z);
    if (solid !== 0 && solid > t.y || t.y <= (sim.arena.terrainHeight?.(t.x, t.z) ?? 0) + 0.05) { endProj(sim, e, true); continue; }
    if (pr.team === 1) {
      // Lothen Circle: spells fizzle; Christian's ultimate consumes projectiles within 6m
      if (circles.some(c => dist2(c.x, c.z, t.x, t.z) < c.r * c.r) && pr.kind === 'sphere') { sim.world.destroy(e); sim.emit({ t: 'cast', kind: 'fizzle', x: t.x, y: t.y, z: t.z }); continue; }
      if (sim.primaryInPlay && p.hero === 'christian' && p.ultT > 0 && dist2(t.x, t.z, pt.x, pt.z) < 36) { sim.world.destroy(e); sim.emit({ t: 'cast', kind: 'devour', x: t.x, y: t.y, z: t.z }); p.flame = 4; continue; }
      const r = pr.radius + 0.45;
      // §7: enemy shots can strike a companion in the way
      const hitC = sim.companions.find(c => { const ct = compTf(sim, c); return targetable(sim, c) && dist2(ct.x, ct.z, t.x, t.z) < r * r && t.y < ct.y + 2.1 + pr.radius && t.y > ct.y - .2; });
      if (hitC && hitCompanion(sim, hitC, pr.dmg, t.x - t.vx * 0.1, t.z - t.vz * 0.1, pr.knock, { attacker: pr.owner }) !== 'dodged') {
        sim.world.destroy(e); continue;
      }
      if (sim.primaryInPlay && dist2(t.x, t.z, pt.x, pt.z) < r * r && t.y < pt.y + 2.1 + pr.radius && t.y > pt.y - 0.2) {
        const res = sim.hitPlayer(pr.owner, pr.dmg, { projectile: true, magic: pr.kind === 'sphere', fromX: t.x - t.vx * 0.1, fromZ: t.z - t.vz * 0.1, knock: pr.knock });
        if (res === 'dodged') continue;
        if (res === 'perfect' && pr.reflectable && p.hero === 'wayward' && pr.kind === 'sphere') {
          // §26.16 Turn Aside or Send Back: the spell hangs on the blade; keep holding parry to Send Back, release to Turn Aside
          pr.pending = 0.22; pr.team = 0; pr.ownerHero=p.hero; pr.ownerCompanion=-1; pr.ownerProfile=null; t.vx = t.vy = t.vz = 0; pr.homing = -1; pr.life = 3; continue;
        }
        if (res === 'perfect' && pr.reflectable && pr.kind === 'knife') {
          pr.team = 0; pr.ownerHero=p.hero; pr.ownerCompanion=-1; pr.ownerProfile=null; pr.dmg *= 1.5; pr.homing = pr.owner; pr.turn = 720; pr.life = 2; t.vx *= -1.4; t.vy = 0; t.vz *= -1.4; pr.color = [0.95, 0.95, 1];
          sim.emit({ t: 'message', text: 'Sent back!', kind: 'info' }); continue;
        }
        if (pr.kind === 'chain' && res === 'hit') sim.applyTether(pr.owner);
        if (pr.kind === 'bead') { sim.dropBeads(t.x, t.z); }
        sim.world.destroy(e); continue;
      }
    } else {
      // player projectiles: eat enemy spells they touch
      if (pr.eatsProjectiles) for (const o of projs) {
        if (o === e || sim.world.isPendingDestroy(o)) continue;
        const op = sim.world.get(o, 'proj');
        if (op?.team !== 1) continue;
        const ot = sim.world.get(o, 'tf');
        if (ot && dist2(ot.x, ot.z, t.x, t.z) < (pr.radius + 0.4) ** 2 && Math.abs(ot.y - t.y) < 1) {
          sim.world.destroy(o);
          sim.emit({ t: 'cast', kind: 'fizzle', x: ot.x, y: ot.y, z: ot.z });
        }
      }
      let done = false;
      for (const en of sim.enemiesNear(t.x, t.z, pr.radius + 0.2)) {
        if (pr.hitList.includes(en)) continue; const ea = sim.world.get(en, 'actor')!, et = sim.world.get(en, 'tf')!; if (t.y > et.y + ea.height + 0.3 || t.y < et.y - pr.radius) continue;
        const ee = sim.world.get(en, 'enemy')!; if (ee.state === 'emerge' && ee.threshold >= 0 && sim.arena.thresholds[ee.threshold].segments > 0) continue;
        pr.hitList.push(en);
        const weak = t.y > et.y + ea.height - 0.55;
        if (pr.dispel) { ee.guardBroken = Math.max(ee.guardBroken, 4); }
        const gun = pr.kind === 'garrow' || pr.kind === 'gknife';
        // Thread of Blue Light severs revealed bindings (servants are bindings, not bodies) and tethers (§26.17)
        const thread = pr.kind === 'thread' || pr.kind === 'seeker'; let sever = 1;
        if (thread && (ea.reveal > 0 || ea.bound > 0) && ee.def.bodyless) { sever = 2.5; sim.emit({ t: 'message', text: 'Binding severed', kind: 'info' }); }
        if (thread && ee.def.id === 'shadow_binder') sim.breakTether('severed');
        const kind = pr.spell && masterySpell(pr.spell) ? pr.spell : pr.kind;
        sim.damageEnemy(en, pr.dmg * sever * (weak && gun ? pr.headMult ?? 2 : 1), { source: gun ? 'gun' : 'magic', hero:pr.ownerHero, companion:pr.ownerCompanion, profileId:pr.ownerProfile, combatSnapshot:pr.combatSnapshot, weak: weak && gun, crit: (weak && gun) || sever > 1, knock: pr.knock, fromX: t.x - t.vx * 0.05, fromZ: t.z - t.vz * 0.05, launchOrigin: pr.launchOrigin, stun: pr.stun, guardBreak: pr.dispel, knockdown: pr.kind === 'rubble', y: t.y, kind });
        if(pr.spell && pr.pierce>0) sim.emit({t:'spellFx',id:pr.spell,x:t.x,y:t.y,z:t.z,phase:'impact',scale:1.1});
        { const x = pr as any; const ea = sim.world.get(en, 'actor'); // recruit projectile riders (§6/§7): mark / reveal / fold / chain
          if (ea && (x.mark || x.reveal)) ea.reveal = Math.max(ea.reveal, x.mark ?? x.reveal);
          if (x.fold && ea && !ea.dead) { const l = Math.hypot(t.vx, t.vz) || 1; foldEnemy(sim, en, t.vx / l, t.vz / l, x.fold); }
          if (x.chainTo > 0) { x.chainTo--; const et = sim.world.get(en, 'tf')!; const nxt = sim.enemiesNear(et.x, et.z, 6).find(o => o !== en && !pr.hitList.includes(o)); if (nxt !== undefined) { sim.damageEnemy(nxt, pr.dmg * 0.7, { source: 'magic', hero:pr.ownerHero, companion:pr.ownerCompanion, profileId:pr.ownerProfile, combatSnapshot:pr.combatSnapshot, fromX: et.x, fromZ: et.z, knock: 0.3 }); const nt=sim.world.get(nxt,'tf')!; sim.emit({ t: 'cast', kind: 'lightning', x: et.x, y: et.y + 1.4, z: et.z }); if(pr.spell)sim.emit({t:'spellFx',id:pr.spell,x:nt.x,y:nt.y+1.3,z:nt.z,phase:'impact'}); } } }
        if (pr.spellRebate && !pr.spellRebate.claimed) {
          pr.spellRebate.claimed = true;
          const caster = (pr.ownerCompanion ?? -1) < 0
            ? sim.player.hero === pr.ownerHero ? sim.player : undefined
            : sim.companions.find(c => c.human && targetable(sim, c) && c.slot === pr.ownerCompanion && c.hero === pr.ownerHero && (c.rewardProfile ?? null) === pr.ownerProfile)?.nativeCaster;
          if (caster && sim.time - (caster.lastSpellHitReturn ?? -Infinity) >= .3) {
            caster.lastSpellHitReturn = sim.time;
            caster.focus = Math.min(caster.focusMax, caster.focus + Math.min(1, caster.resGain));
          }
        }
        if (pr.pierce-- <= 0) { done = true; break; }
      }
      if (done) { endProj(sim, e, true); continue; }
    }
  }
}

function endProj(sim: Sim, e: number, impact = false) {
  const pr = sim.world.get(e, 'proj'); const t = sim.world.get(e, 'tf'); if (!pr || !t) return;
  if (impact) {
    if(pr.spell) sim.emit({t:'spellFx',id:pr.spell,x:t.x,y:t.y,z:t.z,phase:'impact',scale:1.15});
    if (pr.kind === 'bead' && pr.team === 1) sim.dropBeads(t.x, t.z);
    else if (pr.kind === 'oil') { sim.hazards.push({ ownerHero: pr.ownerHero, ownerCompanion: pr.ownerCompanion, ownerProfile: pr.ownerProfile, combatSnapshot: pr.combatSnapshot, kind: 'fire', x: t.x, z: t.z, r: 2.6, life: 5, maxLife: 5, dps: 18, team: 0 }); sim.emit({ t: 'explosion', x: t.x, z: t.z, r: 2.6, color: [1, 0.4, 0.1] }); }
    else if (pr.kind === 'rubble' || pr.kind === 'tankard') {
      for (const en of sim.enemiesNear(t.x, t.z, 1.8)) { if (pr.hitList.includes(en)) continue; sim.damageEnemy(en, pr.dmg * 0.5, { source: 'magic', hero:pr.ownerHero, companion:pr.ownerCompanion, profileId:pr.ownerProfile, combatSnapshot:pr.combatSnapshot, knock: pr.knock * 0.6, fromX: t.x, fromZ: t.z, stun: pr.stun * 0.6 }); }
      sim.emit({ t: 'explosion', x: t.x, z: t.z, r: 1.6, color: pr.kind === 'rubble' ? [0.5, 0.45, 0.4] : [0.8, 0.6, 0.3] });
    } else sim.emit({ t: 'cast', kind: 'impact_' + pr.kind, x: t.x, y: t.y, z: t.z });
  }
  sim.world.destroy(e);
}

/** Wayward's perfect parry vs magic (§5.2 v0.6). Turn Aside (default): aimable deflection along the camera, fills Mercy,
 *  +Valor, hits nothing behind. Send Back (held): returns to the caster ×2.5, fills Wrath, costs numbness (−20% attack speed 1s, 5% HP). */
export function resolveDeflect(sim: Sim, e: number, pr: import('./types').Projectile, t: import('./types').Transform, sendBack: boolean) {
  const p = sim.player; pr.pending = undefined; pr.color = [0.95, 0.95, 1];
  if (sendBack) {
    pr.dmg *= 2.5; pr.homing = pr.owner; pr.turn = 720; pr.life = 2;
    const ot = sim.world.get(pr.owner, 'tf'); const dx = ot ? ot.x - t.x : -Math.sin(sim.cmd.camYaw), dz = ot ? ot.z - t.z : -Math.cos(sim.cmd.camYaw); const l = Math.hypot(dx, dz) || 1;
    t.vx = (dx / l) * 22; t.vz = (dz / l) * 22; t.vy = 0;
    p.wrathPts = Math.min(100, p.wrathPts + 20); p.numbT = 1; p.sendBacks.push(sim.time); const a = sim.playerActor; a.hp = Math.max(1, a.hp - a.maxHp * 0.05);
    sim.emit({ t: 'message', text: 'Send Back: the old scar opens', kind: 'info' });
  } else {
    const cy = sim.cmd.camYaw, cp = sim.cmd.camPitch; const dx = Math.sin(cy) * Math.cos(cp), dy = -Math.sin(cp), dz = Math.cos(cy) * Math.cos(cp);
    pr.dmg *= 1.0; pr.homing = -1; pr.turn = 0; pr.life = 1.5; t.vx = dx * 24; t.vy = dy * 24; t.vz = dz * 24;
    p.mercyPts = Math.min(100, p.mercyPts + 20); sim.addValor(25, t.x, t.z, 'turn_aside');
    sim.emit({ t: 'message', text: 'Turn Aside', kind: 'info' });
  }
  void e;
}
