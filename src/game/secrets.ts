// §17.2 Map Secrets in the Library of Barbelo (v0.9).
// "Restoration by Dispersed Word": a paper bird at the reading table carries the first citation. Each citation names where
// the next hidden slip lies (the dispersed method, B1 ch7); the seven slips run deeper into the Library, door by door.
// Return them to the reading table between rounds and the next round is a Flight-from-the-Flames round: a fire front
// sweeps the hall and the hosts go for the table. If the table stands at the round's end, the secret is complete:
// the Bard-prophet's "Dispersed Word" skin, and Catalog Chains joins the Paper-Bird Catalogue for good.
// "Caiaphas's Strip" (meta-secret, Library part): a paper strip of five names hidden under the low statue in the
// Extinct Kingdoms. It can only be seen while revealed (Salt of Witness, or a Raise Their Lights line).
import { dist2, wrapAngle } from '../engine/math';
import type { Sim } from './sim';
import { ZONES, zoneIndex } from './map';

export interface SlipDef { zone: string; x: number; z: number; citation: string }
/** the seven slips, in citation order (each needs the next door: a natural run-long trail) */
export const SLIPS: SlipDef[] = [
  { zone: 'ts', x: -38.5, z: 0, citation: 'Theological Stacks: in the aisle between the first and second shelves, where the cold comes through.' },
  { zone: 'pl', x: 44, z: 12, citation: 'Paper-Bird Loft: the far corner the birds circle and never land in.' },
  { zone: 'ek', x: -44, z: 24, citation: 'Extinct Kingdoms Wing: by the door, under the drip of the rain that smells of stone.' },
  { zone: 'bq', x: 22, z: 56, citation: 'Banquet Hall: the far end of the table, where nobody was ever seated.' },
  { zone: 'os', x: 12, z: 52, citation: 'Open Stacks: at the foot of the stacks, beside the door the Eight came through.' },
  { zone: 'eh', x: 20, z: -27, citation: 'Ember-Rain Hollow: in the ash, out of the rain, behind the Witness-Copy Desk.' },
  { zone: 'wr', x: -20, z: 70, citation: 'Sky-Machine Wreck: under the last hull plate, where the cargo spilled.' },
];
export const READING_TABLE: [number, number] = [0, 26];
export const STRIP_POS: [number, number] = [-30.6, 38];
export const TABLE_HP = 600;
export type SecretPhase = 'idle' | 'trail' | 'return' | 'defend' | 'done' | 'failed';
export interface SecretState { phase: SecretPhase; slip: number; tableHp: number; tableMax: number; strip: boolean }
export const newSecretState = (): SecretState => ({ phase: 'idle', slip: 0, tableHp: TABLE_HP, tableMax: TABLE_HP, strip: false });

/** the slip the trail currently points at (null when not on the trail) */
export const currentSlip = (s: SecretState) => (s.phase === 'trail' ? SLIPS[s.slip] : null);
/** can the player see hidden writing right now (Salt of Witness, or standing on a Raise Their Lights line) */
export function revealing(sim: Sim, x: number, z: number) {
  if (sim.player.saltT > 0 && dist2(x, z, sim.playerTf.x, sim.playerTf.z) < 100) return true;
  const L = sim.revealLine; if (!L) return false; const ang = Math.abs(wrapAngle(Math.atan2(x - L.x, z - L.z) - L.yaw)); return ang < 0.35 && dist2(x, z, L.x, L.z) < 30 * 30;
}

interface P { id: string; text: string; cost: number; hold: boolean; run: () => void; repeat?: number }
/** prompts the secrets offer at the player's position (added to the interact candidates) */
export function secretPrompts(sim: Sim): { p: P; d2: number }[] {
  const out: { p: P; d2: number }[] = []; const t = sim.playerTf; const s = sim.secret;
  const near = (x: number, z: number, r: number) => { const d2 = dist2(t.x, t.z, x, z); return d2 <= r * r ? d2 : -1; };
  if (!sim.opts.secretsDone.includes('dispersed') && sim.zoneOpen(zoneIndex('ch'))) {
    const d = near(READING_TABLE[0], READING_TABLE[1], 2.4);
    if (d >= 0 && s.phase === 'idle') out.push({ d2: d, p: { id: 'secret_table', text: 'A paper bird circles the reading table: read its citation', cost: 0, hold: true, run: () => { s.phase = 'trail'; s.slip = 0; sim.emit({ t: 'message', text: `The first citation: ${SLIPS[0].citation}`, kind: 'big' }); sim.emit({ t: 'bark', trigger: 'secret_start' }); } } });
    if (d >= 0 && s.phase === 'return') out.push({ d2: d, p: { id: 'secret_return', text: sim.phase === 'intermission' ? 'Lay the seven slips on the reading table' : 'Lay the slips down between rounds', cost: 0, hold: true, run: () => {
      if (sim.phase !== 'intermission') { sim.emit({ t: 'denied', reason: 'Not while the round is on: wait for the lull' }); return; }
      s.phase = 'defend'; s.tableHp = s.tableMax = Math.round(TABLE_HP * (1 + 0.15 * Math.max(0, sim.round)) /* scales with the round about to be defended */);
      sim.emit({ t: 'message', text: 'The slips are laid out. The Library smells smoke: hold the reading table through the next round', kind: 'big' }); } } });
    const c = currentSlip(s);
    if (c && sim.zoneOpen(zoneIndex(c.zone))) { const dd = near(c.x, c.z, 1.8); if (dd >= 0) out.push({ d2: dd, p: { id: 'secret_slip_' + s.slip, text: `Take the hidden slip (${s.slip + 1}/7)`, cost: 0, hold: true, run: () => {
      s.slip++; sim.addValor(150, c.x, c.z); sim.emit({ t: 'catalogue', stage: 'taken', x: c.x, z: c.z });
      if (s.slip >= SLIPS.length) { s.phase = 'return'; sim.emit({ t: 'message', text: 'Seven slips. Carry them back to the reading table in the Central Reading Hall', kind: 'big' }); }
      else sim.emit({ t: 'message', text: `Slip ${s.slip}/7. The next citation: ${SLIPS[s.slip].citation}`, kind: 'info' });
    } } }); }
  }
  // Caiaphas's Strip: only while revealed
  if (!s.strip && !sim.opts.secretsDone.includes('strip_library') && sim.zoneOpen(zoneIndex('ek')) && revealing(sim, STRIP_POS[0], STRIP_POS[1])) {
    const d = near(STRIP_POS[0], STRIP_POS[1], 1.6);
    if (d >= 0) out.push({ d2: d, p: { id: 'secret_strip', text: 'Writing glows under the statue: lift the strip of names', cost: 0, hold: true, run: () => { s.strip = true; sim.stats.secrets.push('strip_library'); sim.emit({ t: 'message', text: "Caiaphas's Strip: five names. Four, and then Aseel, added though he did not know whether she lived", kind: 'big' }); } } });
  }
  return out;
}

/** round hooks: a Flight-from-the-Flames round while the table is defended */
export function secretRoundStart(sim: Sim) {
  const s = sim.secret; if (s.phase !== 'defend') return;
  const z = ZONES[zoneIndex('ch')].rect; sim.fireFront = { x: (z[0] + z[2]) / 2, z: z[3] - 1, dx: 0, dz: -1, t: 0, next: 0, width: z[2] - z[0] - 4 };
  sim.emit({ t: 'message', text: 'Flight from the Flames! Fire sweeps the hall: keep the reading table standing', kind: 'big' });
}
export function secretRoundEnd(sim: Sim) {
  const s = sim.secret; if (s.phase !== 'defend') return;
  s.phase = 'done'; sim.fireFront = null; sim.stats.secrets.push('dispersed'); sim.addValor(2000, READING_TABLE[0], READING_TABLE[1]);
  sim.emit({ t: 'message', text: 'Restoration by Dispersed Word: the table stands, and the slips read as one book', kind: 'big' });
}
/** while defending, enemies near the table tear at it (sappers, hook-blades and anyone pressed against it) */
export function stepSecret(sim: Sim, dt: number) {
  const s = sim.secret; if (s.phase !== 'defend' || sim.phase !== 'combat') return;
  let dps = 0; for (const e of sim.enemiesNear(READING_TABLE[0], READING_TABLE[1], 3)) { const en = sim.world.get(e, 'enemy')!; if (en.state === 'emerge' || en.state === 'breach') continue; dps += en.dmg * (en.def.id === 'hook_blade' ? 1.5 : 0.6); }
  if (sim.fireFront && Math.abs(sim.fireFront.z - READING_TABLE[1]) < 1.5) dps += 15;
  s.tableHp -= dps * dt;
  if (s.tableHp <= 0) { s.tableHp = 0; s.phase = 'failed'; sim.fireFront = null; sim.emit({ t: 'message', text: 'The reading table burns. The slips scatter: the secret is lost for this run', kind: 'warn' }); }
}
/** hostile pressure: in a defend round a share of each host is sent at the table (the doc's "goes for record objects") */
export const tableTargeted = (sim: Sim) => sim.secret.phase === 'defend' && sim.phase === 'combat';
