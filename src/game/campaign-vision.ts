import { FlowField } from '../engine/grid';
import { moveWorld } from './player';
import { buildCampaignCell } from './campaign-cells';
import type { CampaignSim } from './campaign-sim';
import type { PlayerCommand, Transform } from './types';

export type VisionKind = 'teacher' | 'natalie';
export type VisionPhase = 'flood' | 'blackout' | 'swim' | 'leviathan' | 'woman' | 'separation' | 'portal';
type Stage = { phase: VisionPhase; seconds: number; title: string; text: string; target?: [number, number]; instruction?: string };
const TEACHER: Stage[] = [
  { phase: 'flood', seconds: 16, title: 'The room is filling', text: 'Exhaustion carries Christian into sleep. A thread of water appears beneath the window. Then the sea presses through both frames. The door will not open; the room is becoming the dream.', instruction: 'You are inside the dream. Watch the water rise in the sealed room; no escape interaction is required.' },
  { phase: 'blackout', seconds: 1.2, title: 'The walls disappear', text: 'The candle goes out. For a breath there is only darkness—and thunder.' },
  { phase: 'swim', seconds: 8, title: 'Swim through the Storm', text: 'No shore. No camp. Only mighty waves beneath a sky torn open by lightning. Christian swims; each stroke carries him through a sea between worlds.', target: [0, 22] },
  { phase: 'leviathan', seconds: 10, title: 'Pass the island-sized back', text: 'What looked like an island begins to move. An immense serpent rises out of the water, its armored back trailing through the swells. Another shape answers from beyond it. Christian is a swimmer, not their conqueror.', target: [-12, 52] },
  { phase: 'portal', seconds: 8, title: 'Reach the hillside opening', text: 'Lightning opens a view of grass, a sea wind, and people gathering on a hill. Swim toward the steady gold light. The opening will remain long enough to reach it.', target: [0, 94] },
  { phase: 'blackout', seconds: 1.2, title: 'Beyond the waves', text: 'Thunder recedes. Christian passes into the hillside vision.' },
];
const NATALIE: Stage[] = [
  { phase: 'blackout', seconds: 1.2, title: 'Another night', text: 'Later, after another day’s labor, sleep opens the shoreless sea again. This is a separate dream, not the Teacher’s hillside.' },
  { phase: 'swim', seconds: 8, title: 'A figure in the waves', text: 'Christian swims beneath the lightning. Farther out, red hair breaks through the spray. The woman is real within the dream—not a portrait suspended over the water.', target: [0, 20] },
  { phase: 'woman', seconds: 12, title: 'Approach the red-haired woman', text: 'She swims toward him through the same towering waves: fiery red hair, green eyes, a blue-gray work coat. They see one another. Neither knows the other’s name. A gigantic serpent lifts its head beyond them.', target: [2, 42] },
  { phase: 'separation', seconds: 10, title: 'Follow her through the spray', text: 'A swell passes between the dreamers. Christian reaches toward her; she reaches back. The Storm carries them apart, but it cannot make either forget what they have seen.', target: [8, 68] },
  { phase: 'portal', seconds: 8, title: 'Carry the memory home', text: 'Her shape disappears into spray. For an instant, lightning reveals a factory in another city. Christian follows the last opening, carrying the memory of a fellow prisoner—not a promise that another person must save him.', target: [0, 94] },
  { phase: 'blackout', seconds: 1.2, title: 'Two witnesses', text: 'The dream ends. In New York, the woman prepares for another dangerous day.' },
];

/** Shared by buoyancy and the ocean's vertex shader. Mean water height is zero;
 * offshore swells grow taller, while the readable swimming route remains gentle. */
export function stormHeight(x: number, z: number, time: number) {
  const far = Math.max(0, Math.min(1, (Math.hypot(x * 1.3, z - 35) - 70) / 130));
  return (Math.sin(x * 0.08 + z * 0.065 - time * 1.1) * 1.3 + Math.sin(z * 0.15 - time * 1.5) * 0.7 + Math.sin(x * 0.25 - z * 0.13 + time * 0.8) * 0.35) * (1 + far * 4);
}

/** A pause-safe, fixed-step performance. Confirm cannot skip water/monster
 * reveals; swimming is player-controlled and has no drowning/resource tax. */
export class CampaignVision {
  active = false;
  kind: VisionKind = 'teacher';
  stageIndex = 0;
  elapsed = 0;
  age = 0;
  completedKey = '';
  private stages: Stage[] = TEACHER;
  private cue = -1;
  constructor(private sim: CampaignSim) {}
  get stage() { return this.stages[this.stageIndex]; }
  get voiceKey() { return `${this.sim.beatKey}:vision:${this.kind}:${this.stageIndex}`; }
  get phase() { return this.stage.phase; }
  get swimming() { return this.active && this.sim.arena.campaignCell === 'storm'; }
  get black() { return this.active && this.phase === 'blackout'; }
  get waterLevel() { return this.phase === 'flood' ? Math.max(0.015, Math.pow(Math.min(1, this.elapsed / 16), 1.55) * 3.5) : 0; }
  get target() { const t = this.stage.target; return t ? { x: t[0], z: t[1], radius: 4, y: stormHeight(t[0], t[1], this.sim.time) } : null; }
  get ready() { const t = this.target; return this.elapsed >= this.stage.seconds && (!t || Math.hypot(this.sim.playerTf.x - t.x, this.sim.playerTf.z - t.z) <= t.radius); }
  get instruction() {
    if (this.stage.instruction) return this.stage.instruction;
    if (!this.target) return 'Scripted transition · the vision continues automatically.';
    if (this.elapsed < this.stage.seconds) return 'Swim with WASD / left stick. Follow the gold light as the vision unfolds.';
    return 'Swim into the gold light to continue. No button press or monster kill is required.';
  }
  get woman() {
    if (!this.swimming || this.kind !== 'natalie' || !['woman', 'separation'].includes(this.phase)) return null;
    const f = Math.min(1, this.elapsed / this.stage.seconds);
    const x = this.phase === 'woman' ? 10 - f * 8 : 2 + f * 10;
    const z = this.phase === 'woman' ? 56 - f * 10 : 46 + f * 29;
    return { x, z, y: stormHeight(x, z, this.sim.time), yaw: this.phase === 'woman' ? Math.PI : 0, reaching: this.phase === 'separation' && f < 0.35 };
  }
  get lightning() {
    // One broad illumination every eight seconds, never a strobing effect.
    const p = this.age % 8;
    return p < 0.7 ? Math.sin(p / 0.7 * Math.PI) : 0;
  }
  reset() { this.active = false; this.elapsed = this.age = 0; this.completedKey = ''; this.cue = -1; }
  start(kind: VisionKind) {
    this.kind = kind; this.stages = kind === 'teacher' ? TEACHER : NATALIE;
    this.stageIndex = 0; this.elapsed = this.age = 0; this.cue = -1; this.active = true;
    this.sim.player.attack = null; this.sim.player.state = 'free'; this.sim.player.mode = 'melee';
    this.sim.player.flame = this.sim.player.ultT = this.sim.player.hasteT = this.sim.player.stealthT = 0;
    this.sim.player.lockTarget = -1;
    this.installCell(kind === 'teacher' ? 'dream-room' : 'storm');
  }
  private installCell(id: 'dream-room' | 'storm') {
    const s = this.sim;
    s.arena = buildCampaignCell(id); s.opts.arena = s.arena;
    if (id === 'storm') s.arena.terrainHeight = (x, z) => stormHeight(x, z, s.time);
    s.flow = new FlowField(s.arena.grid); s.hash.clear(); s.storyActors = [];
    s.interactables = []; s.promptId = null; s.promptText = ''; s.hazards.length = 0;
    const [x, z] = s.arena.startPos!, t = s.playerTf;
    t.x = t.px = x; t.z = t.pz = z; t.y = t.py = id === 'storm' ? stormHeight(x, z, s.time) : 0;
    t.vx = t.vy = t.vz = 0; t.yaw = id === 'dream-room' ? Math.PI / 2 : 0;
    for (const c of s.companions) {
      const ct = s.world.get(c.e, 'tf'); if (!ct) continue;
      Object.assign(ct, { x: x + 1, px: x + 1, z, pz: z, y: t.y, py: t.y, vx: 0, vy: 0, vz: 0, yaw: t.yaw });
    }
  }
  step(dt: number, command: PlayerCommand, humanCommand?: PlayerCommand) {
    this.elapsed += dt; this.age += dt;
    if (this.phase === 'flood') {
      this.move(this.sim.playerTf, command, dt, false);
      this.sim.playerTf.y = this.sim.playerTf.py = Math.max(0, this.waterLevel - 1.15);
    } else if (this.swimming && !this.black) this.move(this.sim.playerTf, command, dt, true);
    for (const c of this.sim.companions) {
      const ct = this.sim.world.get(c.e, 'tf'); if (!ct) continue;
      if (!this.black) this.move(ct, humanCommand ?? command, dt, this.swimming);
      if (this.phase === 'flood') ct.y = ct.py = Math.max(0, this.waterLevel - 1.15);
    }
    // Sound cues are simulation events, so pause, re-entry and reduced flashes
    // never spawn overlapping timers or replay a cue every display frame.
    const cue = Math.floor(this.age / 8);
    if (cue !== this.cue) { this.cue = cue; this.sim.emit({ t: 'visionSound', kind: this.phase === 'flood' ? 'water' : 'thunder' }); }
    if (['leviathan', 'woman'].includes(this.phase) && this.elapsed - dt < 2 && this.elapsed >= 2) this.sim.emit({ t: 'visionSound', kind: 'leviathan' });
    if (!this.ready || !this.sim.canAdvanceSpeech()) return;
    this.stageIndex++; this.elapsed = 0;
    if (this.stageIndex >= this.stages.length) {
      this.stageIndex = this.stages.length - 1; this.completedKey = this.sim.beatKey; this.active = false;
      this.sim.completeVision(); return;
    }
    if (this.sim.arena.campaignCell === 'dream-room' && this.phase === 'swim') this.installCell('storm');
  }
  private move(t: Transform, cmd: PlayerCommand, dt: number, swimming: boolean) {
    t.px = t.x; t.py = t.y; t.pz = t.z;
    const [dx, dz] = moveWorld(cmd), length = Math.max(1, Math.hypot(dx, dz)), speed = swimming ? 5 : 2.3;
    t.vx = dx / length * speed; t.vz = dz / length * speed; t.vy = 0;
    t.x = Math.max(swimming ? -74 : -4.4, Math.min(swimming ? 74 : 4.4, t.x + t.vx * dt));
    t.z = Math.max(swimming ? -38 : 112.9, Math.min(swimming ? 122 : 115.4, t.z + t.vz * dt));
    if (Math.hypot(dx, dz) > 0.1) t.yaw = Math.atan2(dx, dz);
    if (swimming) t.y = stormHeight(t.x, t.z, this.sim.time);
  }
}
