import type { Player } from './types';
// Interactables (§10, §11): doors, War-Spoil Racks / Arsenal racks, Paper-Bird Catalogue, Storm-Tempering Font,
// Lothen Lamps, traps, barricade repair, Catalogue Slip, Scouting Slip, Witness-Copy Desk, extraction.
// v0.6 §26.3: one Interact action, hold 0.4s to confirm every purchase and repair; not available while aiming.
import { onRepair } from './talents';
import { dist2 } from '../engine/math';
import type { Arena, Interactable } from './map';
import { ZONES } from './map';
import type { Sim } from './sim';
import type { PlayerCommand } from './types';
import { WEAPONS, SPOIL_COMMON, SPOIL_RARE, wonderPool, FONT_TIERS } from './data/weapons';
import { secretPrompts } from './secrets';
import { LAMPS, type LampId } from './data/lamps';
import { giveWeapon, purchaseWeapon, meleeProfile } from './player';
import { refillGun } from './guns';
import { INTERACT_HOLD } from '../engine/input/actions';
import { compTf, reviveCompanion, REVIVE_TIME } from './companions';
import { HEROES } from './data/heroes';
import { roomStockPreview } from './horde-floor-content';
import { previewHordeExtraction } from './meta/progression';
import { hasteReloadPreview, heldShopGun, liveShopContext, rackPreview, temperPreview } from './shop-previews';

import { extractAtBronzeDoors, hordeExtractionOffer } from './horde-extraction';
import { nearestFullHordeLoot, requestFullHordeLoot } from './horde-loot-choice';

export const HOLD_TIME = INTERACT_HOLD;
export function makeDoorInteractables(a: Arena): Interactable[] {
  return a.doors.flatMap((d, i) => {
    if (d.auto) return [];
    const [x0, z0, x1, z1] = d.rect;
    // Center-based prompts must reach past both faces of thick annex gates.
    const radius = Math.max(3.4, Math.min(x1 - x0, z1 - z0) / 2 + 1.4);
    return [{ id: 'door_' + i, kind: 'door' as const, x: (x0 + x1) / 2, z: (z0 + z1) / 2, radius, zone: d.zones[0], ref: String(i) }];
  });
}
export const TRAP_NAMES: Record<string, string> = { chains: 'Catalog Chains', closes_ranks: 'The Library Closes Ranks', charred_shelves: 'Toppling Charred Shelves' };
export function fontGate(rank: number) { return { tiers12: rank >= 4, tier3: rank >= 18 }; }

interface Prompt { id: string; text: string; cost: number; hold: boolean; run: () => void; repeat?: number }

function heldWeapon(p: Player) {
  const gun = heldShopGun(p);
  if (gun?.gun) return { name: gun.def.name, tier: gun.tier, spoil: gun, set: (t: number) => { gun.tier = t; gun.gun!.tier = t; gun.gun!.reserve = Math.round(gun.gun!.reserve * 1.5); gun.gun!.mag = gun.def.gun!.mag; } };
  const mp = meleeProfile(p);
  const spoil = p.meleeSlot >= 0 ? p.spoils[p.meleeSlot] : undefined;
  if (spoil && !spoil.gun) return { name: mp.name, tier: mp.tier, melee: mp, set: (t: number) => { spoil.tier = t; } };
  return { name: mp.name, tier: mp.tier, melee: mp, set: (t: number) => { p.signatureTier = t; } };
}

function promptFor(sim: Sim, it: Interactable, p: Player): Prompt | null {
  const owner = sim.ownerForPlayer(p); const eastern = p.lamps.includes('eastern') ? 0.75 : 1;
  if (it.kind === 'tower') return sim.towerPrompt(it, p);
  switch (it.kind) {
    case 'door': {
      const di = Number(it.ref); const d = sim.arena.doors[di]; if (d.open) return null;
      const reachable = sim.zoneOpen(sim.zoneIndex(d.zones[0])) || sim.zoneOpen(sim.zoneIndex(d.zones[1])); if (!reachable) return null;
      if (d.requires === 'slip' && !p.hasSlip) return { id: it.id, text: `${d.name} — sealed. Deliver the Catalogue Slip (free, once per run, in the Paper-Bird Loft)`, cost: d.cost, hold: false, run: () => sim.emit({ t: 'denied', reason: 'The door wants a Catalogue Slip' }) };
      const floor = sim.arena.hordeFloor;
      const stock = floor === undefined ? '' : roomStockPreview(floor, d.zones[1], sim.valorFor(owner) - d.cost);
      return { id: it.id, text: `Open ${d.name}${stock ? ` · ${stock}` : ''}`, cost: d.cost, hold: true, run: () => { if (sim.spend(d.cost, owner)) { if (d.requires === 'slip') p.hasSlip = false; sim.openDoor(di); sim.emit({ t: 'purchase', what: d.name, cost: d.cost }); sim.emit({ t: 'bark', trigger: 'door_open', speaker: p.hero }); } } };
    }
    case 'rack': {
      const w = WEAPONS[it.ref!]; const owned = p.spoils.find(s => s?.def.id === w.id);
      if (owned) {
        if (!owned.gun) return { id: it.id, text: `${w.name} (carried)`, cost: 0, hold: false, run: () => {} };
        const full = owned.gun.reserve >= w.gun!.reserve && owned.gun.mag >= w.gun!.mag; if (full) return { id: it.id, text: `${w.name}: ammo full`, cost: 0, hold: false, run: () => {} };
        return { id: it.id, text: `Buy ammo: ${w.name}`, cost: w.refill ?? 300, hold: true, run: () => { if (sim.spend(w.refill ?? 300, owner)) { refillGun(owned.gun!); sim.emit({ t: 'purchase', what: 'ammo', cost: w.refill ?? 300 }); } } };
      }
      const preview = w.gun ? rackPreview(liveShopContext(sim), w) : '';
      return { id: it.id, text: `Buy ${w.name}${w.gun && !w.gun.projectile ? ' [firearm]' : ''}${preview ? ' · ' + preview : ''}`, cost: w.cost, hold: true, run: () => { if (sim.canReceiveWeapon?.(p) === false) { sim.emit({ t: 'denied', reason: 'Carry full: no weapon purchased or Valor spent.' }); return; } if (purchaseWeapon(sim, p, w.id, w.cost)) { sim.emit({ t: 'purchase', what: w.name, cost: w.cost }); sim.emit({ t: 'bark', trigger: 'buy', speaker: p.hero }); } } };
    }
    case 'catalogue': {
      if (sim.catalogue.desk !== it.id) return null; const c = sim.catalogue;
      if (c.owner && sim.valorPool(c.owner) !== sim.valorPool(owner)) return { id: it.id, text: 'A companion has reserved this catalogue delivery', cost: 0, hold: false, run: () => {} };
      if (c.state === 'rolling') return { id: it.id, text: 'A paper bird is on its way…', cost: 0, hold: false, run: () => {} };
      if (c.state === 'ready') return { id: it.id, text: `Take ${WEAPONS[c.weapon].name}${sim.onWeaponPickup && !c.paid ? ' · 950 Valor (refunded reservation)' : ''}`, cost: sim.onWeaponPickup && !c.paid ? 950 : 0, hold: false, run: () => {
        const paid = c.paid; let accepted = false;
        try {
          accepted = sim.onWeaponPickup && !paid ? purchaseWeapon(sim, p, c.weapon, 950, { source: 'catalogue' }) : giveWeapon(sim, p, c.weapon, { source: 'catalogue' });
          if (accepted) { sim.emit({ t: 'catalogue', stage: 'taken', weapon: c.weapon, x: it.x, z: it.z }); c.state = 'idle'; c.paid = 0; c.owner = undefined; }
        } finally { if (!accepted && paid) { sim.refundValor(paid, c.owner); c.paid = 0; c.t = Infinity; } }
      } };
      return { id: it.id, text: 'Send for a weapon: the Paper-Bird Catalogue', cost: 950, hold: true, run: () => { if (sim.canReceiveWeapon?.(p) === false) { sim.emit({ t: 'denied', reason: 'Carry full: make space before ordering.' }); return; } if (sim.spend(950, owner)) { c.paid = 950; c.owner = owner; c.state = 'rolling'; c.t = 2.6; c.uses++; sim.emit({ t: 'catalogue', stage: 'roll', x: it.x, z: it.z }); sim.emit({ t: 'purchase', what: 'Catalogue', cost: 950 }); } } };
    }
    case 'font': {
      const gate = fontGate(sim.opts.rank);
      if (!gate.tiers12) return { id: it.id, text: 'Storm-Tempering Font — requires Warden Rank 4', cost: 0, hold: false, run: () => sim.emit({ t: 'denied', reason: 'Requires Warden Rank 4' }) };
      const w = heldWeapon(p); if (w.tier >= 3) return { id: it.id, text: `${w.name} is Lothen-Lit`, cost: 0, hold: false, run: () => {} };
      const tier = FONT_TIERS[w.tier];
      if (w.tier === 2 && !gate.tier3) return { id: it.id, text: 'Lothen-Lit tempering — requires Warden Rank 18', cost: 0, hold: false, run: () => sim.emit({ t: 'denied', reason: 'Requires Warden Rank 18' }) };
      const preview = temperPreview(liveShopContext(sim), w.spoil, w.melee);
      return { id: it.id, text: `Temper ${w.name}: ${tier.name}${preview ? ' · ' + preview : ''}`, cost: tier.cost, hold: true, run: () => {
        if (sim.fontChannel || !sim.spend(tier.cost, owner)) return;
        p.state = 'font'; p.t = 0;
        const apply = () => { w.set(w.tier + 1); sim.emit({ t: 'purchase', what: tier.name, cost: tier.cost }); sim.emit({ t: 'message', text: `${w.name}: ${tier.name}!`, kind: 'big' }); };
        if (w.tier === 2) { // Tier III relight: 3s vulnerable channel, 4 enemies spawn around the Font (§10.5, §26.6)
          sim.fontChannel = { t: 0, dur: 3, cost: tier.cost, apply, buyer: p, owner };
          for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2; const x = it.x + Math.sin(a) * 6, z = it.z + Math.cos(a) * 6; if (sim.arena.grid.solidAt(x, z) <= 0) sim.spawnEnemy(sim.factionGrunt(i), x, z); }
          sim.emit({ t: 'message', text: 'Relight the Lothen: keep holding Interact for 3 seconds!', kind: 'warn' });
        } else { apply(); p.state = 'free'; }
      } };
    }
    case 'lamp': {
      const id = it.ref as LampId; const L = LAMPS[id]; if (p.lamps.includes(id)) return { id: it.id, text: `${L.name} burns for you`, cost: 0, hold: false, run: () => {} };
      const max = (sim.opts.rank >= 18 ? 5 : 4) + sim.opts.persistentBonus.lampSlots;
      if (p.lamps.length >= max) return { id: it.id, text: `${L.name} — you can carry ${max} lamps`, cost: 0, hold: false, run: () => {} };
      const preview = id === 'haste' ? hasteReloadPreview(liveShopContext(sim)) : '';
      return { id: it.id, text: `Relight ${L.name}: ${L.desc}${preview ? ' · ' + preview : ''}`, cost: L.cost, hold: true, run: () => { if (sim.spend(L.cost, owner)) { p.lamps.push(id); sim.emit({ t: 'lamp', id }); sim.emit({ t: 'purchase', what: L.name, cost: L.cost }); } } };
    }
    case 'trap': {
      const cost = Math.round((it.cost ?? 1000) * eastern); const cd = sim.trapCd[it.id] ?? 0;
      if (cd > sim.time) return { id: it.id, text: `Trap resetting (${Math.ceil(cd - sim.time)}s)`, cost: 0, hold: false, run: () => {} };
      const name = TRAP_NAMES[it.ref ?? ''] ?? 'Trap';
      return { id: it.id, text: `Trigger ${name}`, cost, hold: true, run: () => { if (!sim.spend(cost, owner)) return; sim.trapCd[it.id] = sim.time + 30;
        if (it.ref === 'chains') { // Catalog Chains: binds at most 3 (§26.20)
          const near = sim.enemiesNear(it.x, it.z, 8).filter(e => { const en = sim.world.get(e, 'enemy')!; return !en.elite && en.def.role !== 'boss'; })
            .sort((a, b) => { const ta = sim.world.get(a, 'tf')!, tb = sim.world.get(b, 'tf')!; return dist2(ta.x, ta.z, it.x, it.z) - dist2(tb.x, tb.z, it.x, it.z); }).slice(0, 3);
          for (const e of near) sim.world.get(e, 'actor')!.bound = 4;
          sim.hazards.push({ kind: 'chains', x: it.x, z: it.z, r: 8, life: 4, maxLife: 4, dps: 0, team: 0 });
        } else if (it.ref === 'closes_ranks') { // The Library Closes Ranks: seals a corridor for 8s, no crush (§26.20)
          const yaw = sim.cmd.camYaw; sim.hazards.push({ kind: 'ranks', x: it.x, z: it.z, r: 6, life: 8, maxLife: 8, dps: 0, team: 0, yaw, len: 10 });
        } else { // Toppling Charred Shelves: crush, Burned Wing only
          for (const e of sim.enemiesNear(it.x, it.z, 7)) {
            const en = sim.world.get(e, 'enemy')!;
            const resistant = en.elite || en.def.role === 'boss';
            sim.damageEnemy(e, resistant ? 200 : 99999, { source: 'other', heavy: true, kind: 'trap', playerTrap: true });
          }
          sim.emit({ t: 'explosion', x: it.x, z: it.z, r: 7, color: [0.3, 0.2, 0.1] });
        }
        sim.emit({ t: 'purchase', what: name, cost }); } };
    }
    case 'slip': if (p.hasSlip || (sim as any).slipTaken) return null; return { id: it.id, text: 'Take the Catalogue Slip', cost: 0, hold: false, run: () => { p.hasSlip = true; (sim as any).slipTaken = true; sim.emit({ t: 'message', text: 'Catalogue Slip: deliver it to the Ember-Rain Hollow door in the Burned Wing', kind: 'info' }); } };
    case 'rubble': if (p.hero !== 'christian' || p.rubble >= 6) return null; return { id: it.id, text: 'Gather rubble', cost: 0, hold: false, run: () => { p.rubble = 6; } };
    case 'extract': {
      if (!sim.extractOpen || sim.phase !== 'intermission') return null;
      const { xp, silver } = sim.extractionBonusPreview?.() ?? previewHordeExtraction({ rounds: sim.stats.roundsSurvived, kills: sim.stats.kills, difficulty: sim.opts.difficulty });
      const offer = hordeExtractionOffer(sim)[0];
      const prize = offer ? offer.round === 5
        ? ' · Choose Uncommon gear, or clear Wave 10 for Rare gear'
        : ' · Choose Rare gear' : '';
      return { id: it.id, text: `Extract through the Bronze Doors · +${xp} XP and +${silver} Silver on top of ordinary banking${prize}`, cost: 0, hold: true,
        run: () => extractAtBronzeDoors(sim) };
    }
    case 'scouting': { // replaces the Vision Pool (§26.10): a paper bird names the next special round. Once per round (v0.7)
      const cost = it.cost ?? 500;
      if (sim.scoutingRound === sim.round) return { id: it.id + '_done', text: 'Scouting Slip: already bought this round (once per round)', cost: 0, hold: false, run: () => sim.emit({ t: 'denied', reason: 'One Scouting Slip per round' }) };
      return { id: it.id, text: 'Buy a Scouting Slip (a paper bird names the next special round)', cost, hold: true, run: () => { if (sim.scoutingRound === sim.round || !sim.spend(cost, owner)) return; sim.scoutingRound = sim.round;
        const nx = sim.nextSpecialRound(); sim.emit({ t: 'purchase', what: 'Scouting Slip', cost });
        sim.emit({ t: 'message', text: nx ? `A paper bird whispers: round ${nx.round} brings ${nx.name}` : 'The paper bird finds nothing ahead', kind: 'big' }); } };
    }
    case 'water': { // barrels and hoses: a carryable pail (one at a time) for dousing Cultist rite circles (§26.12)
      const w = p.belt.find(b => b.id === 'water'); if (!w || w.n >= 1) return null;
      return { id: it.id, text: 'Fill a water pail', cost: 0, hold: false, run: () => { w.n = 1; sim.emit({ t: 'message', text: 'Water pail: hold Interact at a rite circle to douse it', kind: 'info' }); } };
    }
    case 'witness_desk': { // Witness-Copy Desk: nameless custodian, rare spoils at 2× price, Kayfa's Silver Blade guaranteed first (§26.9)
      const have = new Set(p.spoils.map(s => s?.def.id));
      const wid = !have.has('silver_blade') ? 'silver_blade' : (SPOIL_RARE.find(id => !have.has(id) && !WEAPONS[id].gun) ?? 'warden_sword'); const w = WEAPONS[wid];
      return { id: it.id, text: `Witness-Copy Desk: ${w.name} (2× price)`, cost: w.cost * 2, hold: true, run: () => { if (sim.canReceiveWeapon?.(p) === false) { sim.emit({ t: 'denied', reason: 'Carry full: no weapon purchased or Valor spent.' }); return; } if (purchaseWeapon(sim, p, wid, w.cost * 2)) sim.emit({ t: 'purchase', what: w.name, cost: w.cost * 2 }); } };
    }
  }
  return null;
}

export function stepInteract(sim: Sim, dt: number, cmd: PlayerCommand, p: Player | null = sim.player) {
  const c = sim.catalogue;
  // A floor ticks its catalogue once even when only the guest occupies it.
  if (!p || p === sim.player) {
    if (c.state === 'rolling') { c.t -= dt; if (c.t <= 0) rollCatalogue(sim); }
    else if (c.state === 'ready' && sim.canReceiveWeapon?.(sim.player) !== false) {
      c.t -= dt;
      if (c.t <= 0) { c.state = 'idle'; c.paid = 0; c.owner = undefined; sim.emit({ t: 'message', text: 'The paper bird flew off with your weapon' }); }
    }
  }
  if (!p) return;
  const t = sim.world.get(p.e, 'tf')!, owner = sim.ownerForPlayer(p);
  const onStairs = sim.onStairs(p.e);
  // find best prompt
  let best: Prompt | null = null; let bd = Infinity;
  if ((p.state === 'free' || p.state === 'attack') && !p.aiming) { // not available while aiming (§26.3)
    if (!onStairs) for (const it of sim.interactables) {
      const r = it.radius; const d2 = dist2(t.x, t.z, it.x, it.z); if (d2 > r * r || d2 >= bd) continue;
      if (it.kind !== 'door' && !sim.zoneOpen(sim.zoneIndex(it.zone))) continue;
      const pr = promptFor(sim, it, p); if (pr) { best = pr; bd = d2; }
    }
    // douse a Cultist rite circle: hold Interact while carrying water (§26.12, v0.7)
    const ground = nearestFullHordeLoot(sim, p);
    if (ground && ground.d2 < bd) {
      bd = ground.d2;
      best = { id: `full_loot_${ground.e}`, text: `Carry full · ${ground.item.name} · Swap or salvage`, cost: 0, hold: true, run: () => { requestFullHordeLoot(sim, p, ground.e); } };
    }
    const water = p.belt.find(b => b.id === 'water');
    if (!onStairs && water && water.n > 0) for (const h of sim.hazards) {
      if (h.kind !== 'rite') continue; const d2 = dist2(t.x, t.z, h.x, h.z); if (d2 > (h.r + 1) * (h.r + 1) || d2 >= bd) continue;
      const hz = h; best = { id: 'douse_' + Math.round(h.x * 10) + '_' + Math.round(h.z * 10), text: 'Douse the rite circle', cost: 0, hold: true, run: () => { hz.life = 0; water.n = 0; sim.emit({ t: 'douse', x: hz.x, z: hz.z }); sim.emit({ t: 'message', text: 'The rite drowns: the circle goes dark', kind: 'info' }); sim.addValor(50, hz.x, hz.z, '', owner); } }; bd = d2;
    }
    // §17.2 Map Secrets (reading-table trail, the hidden slips, Caiaphas's Strip)
    if (p === sim.player && !onStairs && sim.legacyLibraryObjectives()) for (const { p: sp, d2 } of secretPrompts(sim)) if (d2 < bd) { best = sp; bd = d2; }
    // §7: revive a downed companion (hold Interact 3 s beside them)
    for (const c of sim.companions) {
      if (!sim.inLocalPlay(c.e)) continue; const ct = compTf(sim, c); const d2 = dist2(t.x, t.z, ct.x, ct.z); if (d2 > 2.2 * 2.2 || d2 >= bd || Math.abs(t.y - ct.y) > 1.25) continue;
      if (c.state === 'downed') {
        best = { id: 'revive_' + c.slot, text: `Revive ${HEROES[c.hero].name} (${Math.ceil(c.downT)} s)`, cost: 0, hold: true, repeat: REVIVE_TIME, run: () => reviveCompanion(sim, c, 0.5) }; bd = d2;
      } else if (sim.personalValor && !onStairs && !c.human && c.state === 'active') {
        const follow = c.order !== 'follow';
        best = { id: 'talk_' + c.slot, text: `Tell ${HEROES[c.hero].name} to ${follow ? 'follow' : 'explore'}`, cost: 0, hold: true, run: () => {
          c.order = follow ? 'follow' : 'explore';
          sim.emit({ t: 'message', text: `${HEROES[c.hero].name} will ${follow ? 'follow the party leader' : 'explore independently'}`, kind: 'info' });
        } }; bd = d2;
      }
    }
    // barricade repair (Interact, hold)
    if (!onStairs) sim.arena.thresholds.forEach((th, ti) => {
      if (th.segments >= th.maxSegments || !sim.zoneOpen(sim.zoneIndex(th.zone))) return;
      const d2 = dist2(t.x, t.z, th.inner[0], th.inner[1]); if (d2 > 2.4 * 2.4 || d2 >= bd) return;
      best = { id: 'bar_' + ti, text: `Repair barricade (${th.segments}/${th.maxSegments})`, cost: 0, hold: true, repeat: p.hero === 'edmund' ? 0.2 : 0.6, run: () => {
        if (!sim.canRepairBarricade(ti)) { sim.emit({ t: 'denied', reason: 'An enemy is blocking this barricade.' }); return; }
        sim.setBarricade(ti, th.segments + 1); sim.stats.repairs++; if (p === sim.player) onRepair(sim); sim.emit({ t: 'barricade', ti, segments: th.segments, repaired: true });
        if (sim.repairValorRound < 400) { sim.repairValorRound += 20; sim.addValor(20, t.x, t.z, '', owner); }
      } }; bd = d2;
    });
  }
  const pb = best as Prompt | null;
  if (p === sim.player) {
    sim.promptId = pb?.id ?? null; sim.promptText = pb?.text ?? ''; sim.promptCost = pb?.cost ?? 0; sim.promptHold = !!pb?.hold;
  } else sim.guestPrompt = pb ? { id: pb.id, text: pb.text, cost: pb.cost, hold: pb.hold } : null;
  if (!pb) { p.interactT = 0; p.interactTarget = null; return; }
  if (p.interactTarget !== pb.id) { p.interactT = 0; p.interactTarget = pb.id; }
  if (!pb.hold) { if (cmd.interactPress) pb.run(); return; }
  if (cmd.interactHeld) {
    const need = pb.repeat ?? HOLD_TIME;
    p.interactT += dt; if (cmd.interactPrimed && p.interactT >= 0) p.interactT = Math.max(p.interactT, Math.min(need, HOLD_TIME));
    if (p.interactT >= need) { if (pb.cost > sim.valorFor(owner)) { sim.emit({ t: 'denied', reason: 'Not enough Valor' }); p.interactT = -0.6; } else { pb.run(); p.interactT = pb.repeat ? 0 : -9999; } }
  } else p.interactT = 0;
}

function rollCatalogue(sim: Sim) {
  const c = sim.catalogue; const it = sim.interactable(c.desk)!; const r = sim.rng.next();
  if (r < 0.03) { // Wrong Century: refund 50%, relocate (§10.4)
    sim.refundValor(475, c.owner); sim.emit({ t: 'catalogue', stage: 'wrong', x: it.x, z: it.z });
    sim.emit({ t: 'message', text: 'Wrong Century! A decree abolishing a nation that never existed. The Catalogue moves.', kind: 'warn' });
    const other = sim.interactables.filter(i => i.kind === 'catalogue' && i.id !== c.desk);
    if (other.length) c.desk = other[0].id; c.state = 'idle'; c.paid = 0; c.owner = undefined; return;
  }
  const pool = r < 0.58 ? SPOIL_COMMON : r < 0.88 ? SPOIL_RARE : wonderPool([...sim.opts.secretsDone, ...sim.stats.secrets]);
  const buyer = c.owner?.companion !== undefined && c.owner.companion >= 0 ? sim.companions.find(caster => caster.rewardProfile === c.owner?.profileId)?.nativeCaster : sim.player;
  const have = new Set((buyer ?? sim.player).spoils.map(s => s?.def.id)); let w = sim.rng.pick(pool); for (let i = 0; i < 5 && have.has(w); i++) w = sim.rng.pick(pool);
  c.weapon = w; c.state = 'ready'; c.t = 9; sim.emit({ t: 'catalogue', stage: 'reveal', weapon: w, x: it.x, z: it.z });
  void ZONES;
}
