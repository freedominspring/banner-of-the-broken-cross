// Recruitment set pieces (§6, v0.9).
// "Aseel's Last Stand" (Rank 16): hold a basalt ledge against an 11-sword Orc line, a set piece inspired by B2 ch40 (not a
// story beat). Signed up for at the Bronze Doors; the run opens with three waves of the line (11 Orcs abreast, then 11
// with spears and shields, then 11 with an elite at the centre) marching on the ledge in the Burned Wing. Step off the
// ledge for more than LEDGE_GRACE seconds in a wave and the line breaks the trial (the run goes on as a normal run).
// Survive the third wave on the ledge and Aseel comes to the Bronze Doors. [INVENTED] wave makeup and numbers [TUNING].
import type { Sim } from './sim';
import type { EnemyId } from './data/enemies';
export type SetPieceId = 'aseel_ledge';
export const LEDGE = { x: 0, z: -18, r: 3.5 };
export const LINE = 11, WAVES = 3, LEDGE_GRACE = 5;
export interface SetPieceState { id: SetPieceId | ''; phase: 'idle' | 'active' | 'done' | 'failed'; wave: number; offT: number }
export const newSetPiece = (id: SetPieceId | '' = ''): SetPieceState => ({ id, phase: id ? 'active' : 'idle', wave: 0, offT: 0 });
const waveIds = (w: number): EnemyId[] => Array.from({ length: LINE }, (_, i) => (w === 0 ? 'orc_grunt' : i % 3 === 1 ? 'orc_shieldbearer' : i % 3 === 2 ? 'orc_spearman' : 'orc_grunt'));
export const onLedge = (sim: Sim) => Math.hypot(sim.playerTf.x - LEDGE.x, sim.playerTf.z - LEDGE.z) <= LEDGE.r;
/** called at the start of each round: while the trial runs, the round is the Orc line instead of the director's host */
export function setPieceRoundStart(sim: Sim) {
  const s = sim.setPiece; if (s.phase !== 'active') return;
  const ids = waveIds(s.wave); sim.toSpawn = sim.spawned = LINE; s.offT = 0;
  ids.forEach((id, i) => sim.spawnEnemy(id, LEDGE.x - 10 + i * 2, -3, { elite: s.wave === 2 && i === 5 }));
  sim.emit({ t: 'message', text: s.wave === 0 ? "Aseel's Last Stand: an eleven-sword Orc line. Hold the basalt ledge" : `The line re-forms (${s.wave + 1}/${WAVES}). Hold the ledge`, kind: 'big' });
}
export function stepSetPiece(sim: Sim, dt: number) {
  const s = sim.setPiece; if (s.phase !== 'active' || sim.phase !== 'combat') return;
  if (onLedge(sim)) s.offT = Math.max(0, s.offT - dt * 0.5); else s.offT += dt;
  if (s.offT > LEDGE_GRACE) { s.phase = 'failed'; sim.emit({ t: 'message', text: 'The line is through. The ledge is lost: the trial is over, the run goes on', kind: 'warn' }); }
}
export function setPieceRoundEnd(sim: Sim) {
  const s = sim.setPiece; if (s.phase !== 'active') return; s.wave++;
  if (s.wave >= WAVES) { s.phase = 'done'; sim.stats.setPieces.push(s.id); sim.addValor(1500, LEDGE.x, LEDGE.z); sim.emit({ t: 'message', text: "The ledge holds. Aseel's Last Stand is answered: the Steward will come to the Bronze Doors", kind: 'big' }); }
}
