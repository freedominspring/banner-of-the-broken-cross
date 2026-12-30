import type { CampaignSim } from './campaign-sim';
import type { StoryActor } from './campaign-story';

export const LOTHEN_RADIUS = 7;
export const LOTHEN_SHELTERS = [{ x: -27, z: 212 }, { x: 25, z: 175 }, { x: -26, z: 175 }];
const FRIEND_IDS = ['basement_machinist', 'basement_elder', 'basement_youth', 'basement_friend'];

/** Authored cast, not Horde combat companions. They can be perceived by patrols
 * but never silently acquire hero kits, attack enemies or award companion XP. */
export class CampaignParty {
  charge = 100; suspicion = 0; revealT = 0; carrying = false; following = false; dismissed = false; alarmRaised = false;
  private switchLock = false;
  get active() { return this.sim.storyScene.zone === 'basement'; }
  constructor(private sim: CampaignSim) {}
  get simYaw() { return this.sim.playerTf.yaw; }
  get friends() { return this.sim.storyActors.filter(a => FRIEND_IDS.includes(a.id)); }
  get lothen() { return this.sim.storyActors.find(a => a.id === 'lothen'); }
  get lit() { return !!this.lothen?.lit && this.charge > 0; }
  get shelter() { return LOTHEN_SHELTERS.some(s => Math.hypot(this.sim.playerTf.x - s.x, this.sim.playerTf.z - s.z) < 4.5); }
  reset() { this.charge = 100; this.suspicion = this.revealT = 0; this.carrying = this.dismissed = this.alarmRaised = false; this.following = this.active; this.switchLock = false; }
  controls(actor: StoryActor) { return !actor.target && this.following && (this.active && FRIEND_IDS.includes(actor.id) || this.sim.storyScene.zone === 'alley' && actor.id === 'thomas'); }
  action(action?: string) {
    const l = this.lothen;
    if (action === 'party-follow') this.following = true;
    if (action === 'party-stop') this.following = false;
    if (action === 'lothen-carry' && l) { this.carrying = this.following = l.lit = true; }
    if (action === 'lothen-place' && l) { this.carrying = false; l.x = 0; l.z = 166; l.lit = true; this.charge = Math.max(65, this.charge); }
    if (action === 'lothen-on' && l) l.lit = true;
    if (action === 'lothen-off' && l) { l.lit = false; this.carrying = true; }
    if (action === 'party-dismiss') {
      this.following = false; this.dismissed = true;
      this.friends.forEach((a, i) => a.target = [i % 2 ? 13 : -13, 191 - Math.floor(i / 2) * 2]);
    }
  }
  concealed(x: number, z: number) {
    const l = this.lothen;
    return this.active && this.lit && this.revealT <= 0 && !!l && Math.hypot(x - l.x, z - l.z) <= LOTHEN_RADIUS && this.sim.arena.grid.los(l.x, l.z, x, z, 0.1);
  }
  ready(requireConcealment = false) {
    return !this.active || this.friends.every(a => Math.hypot(a.x - this.sim.playerTf.x, a.z - this.sim.playerTf.z) <= 6.2 && (!requireConcealment || this.concealed(a.x, a.z))) && (!requireConcealment || this.concealed(this.sim.playerTf.x, this.sim.playerTf.z));
  }
  step(dt: number) {
    const s = this.sim, l = this.lothen;
    this.revealT = Math.max(0, this.revealT - dt);
    // Deliberate chord keeps all ordinary combat/interaction bindings intact.
    const switching = this.active && this.carrying && s.cmd.blockHeld && s.cmd.interactPress;
    if (switching && !this.switchLock && l) {
      if (!l.lit && this.charge <= 1) s.emit({ t: 'message', text: 'The Lothen needs a blue-lit shelter to recover.', kind: 'warn' });
      else { l.lit = !l.lit; s.emit({ t: 'message', text: l.lit ? 'Lothen lit · stay inside the pale circle' : 'Lothen extinguished · you can be seen', kind: 'info' }); }
      s.cmd.interactPress = false; s.cmd.jump = false;
    }
    this.switchLock = switching;
    if (this.active && l) {
      if (this.carrying) { l.x = s.playerTf.x; l.z = s.playerTf.z; }
      if (s.cmd.light || s.cmd.heavyPress || s.cmd.fireHeld || s.cmd.ability1 || s.cmd.ability2 || s.cmd.ultimate) this.revealT = 3;
      // Do not penalize reading speed. Charge only drains during spatial tasks
      // and combat, and the placed book-reading circle is always stable.
      if (this.shelter) { this.charge = Math.min(100, this.charge + 14 * dt); if (this.carrying && this.charge >= 20) l.lit = true; }
      else if (l.lit && this.carrying && (s.storyBeat.visit || s.aliveEnemies().length)) this.charge = Math.max(0, this.charge - 0.7 * dt);
      if (this.charge <= 0) l.lit = false;
    }
    for (const a of s.storyActors) {
      if (a.id === 'lothen') continue;
      if (this.controls(a)) {
        const anchor = this.active && !this.carrying && l ? l : s.playerTf;
        const index = this.active ? FRIEND_IDS.indexOf(a.id) : 0, angle = Math.PI * 0.6 + index * Math.PI * 0.47;
        const x = anchor.x + Math.sin(angle) * 2.2, z = anchor.z + Math.cos(angle) * 2.2;
        s.npcs.walk(a, x, z, Math.hypot(a.x - anchor.x, a.z - anchor.z) > 4 ? 6.8 : 3.8, dt);
      }
      a.y = s.arena.terrainHeight?.(a.x, a.z) ?? 0; a.concealed = this.concealed(a.x, a.z);
    }
    if (this.active && this.following && !this.dismissed && this.carrying && s.playerTf.z >= 194) this.detect(dt);
    else this.suspicion = Math.max(0, this.suspicion - 25 * dt);
  }
  private detect(dt: number) {
    const s = this.sim, points = [s.playerTf, ...this.friends], patrols = s.storyActors.filter(a => a.id.startsWith('patrol-'));
    const visible = patrols.some(p => points.some(t => {
      const dx = t.x - p.x, dz = t.z - p.z, d = Math.hypot(dx, dz);
      return d < 19 && !this.concealed(t.x, t.z) && (d < 4 || (dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw)) / Math.max(0.1, d) > 0.2) && s.arena.grid.los(p.x, p.z, t.x, t.z, 1.2);
    }));
    this.suspicion = Math.max(0, Math.min(100, this.suspicion + (visible ? 22 : -18) * dt));
    if (this.suspicion >= 100 && !this.alarmRaised) {
      this.alarmRaised = true;
      s.spawnStorySearch();
      s.emit({ t: 'message', text: 'The watchers saw someone! A search party is coming. Regroup inside the Lothen field.', kind: 'warn' });
    }
  }
}
