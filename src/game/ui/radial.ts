import { COMPANION_ORDERS } from '../companions';
import { HEROES } from '../data/heroes';
import type { Player } from '../types';
// Radial menus (§22.8): weapon radial (Q hold / D-pad ↑ hold) and companion command radial (C hold / D-pad → hold).
// Selection follows the mouse direction from the centre or the right stick. Pure selection logic (testable) +
// a canvas draw used by the HUD. While the weapon radial is open the sim runs at 30% speed (off on Legend).
export interface Slice { id: string; label: string; enabled: boolean }

export function weaponSlices(player: Pick<Player, 'hero' | 'spoils'>): Slice[] {
  const melee = player.spoils.find(spoil => spoil && !spoil.gun);
  return [
    { id: 'sig', label: HEROES[player.hero].signature.split(' (')[0], enabled: true },
    { id: 'spoil', label: melee?.def.name ?? 'No spoil', enabled: !!melee },
    { id: 'g0', label: player.spoils[0]?.gun ? player.spoils[0].def.name : 'Gun A (empty)', enabled: !!player.spoils[0]?.gun },
    { id: 'g1', label: player.spoils[1]?.gun ? player.spoils[1].def.name : 'Gun B (empty)', enabled: !!player.spoils[1]?.gun },
    { id: 'magic', label: 'Destruction', enabled: true },
    { id: 'healing', label: 'Healing', enabled: true },
  ];
}
export class RadialMenu {
  open = false; vx = 0; vy = 0; sel = -1; t = 0;
  constructor(public kind: 'weapon' | 'companion', public slices: Slice[] = []) {}
  begin(slices: Slice[]) { this.open = true; this.slices = slices; this.vx = this.vy = 0; this.sel = -1; this.t = 0; }
  /** feed look deltas (mouse px-ish radians or stick); returns the hovered slice */
  feed(dx: number, dy: number, stick?: [number, number]) {
    if (stick && Math.hypot(stick[0], stick[1]) > 0.5) { this.vx = stick[0]; this.vy = stick[1]; }
    else { this.vx += dx; this.vy += dy; const m = Math.hypot(this.vx, this.vy); const cap = 0.25; if (m > cap) { this.vx *= cap / m; this.vy *= cap / m; } }
    const m = Math.hypot(this.vx, this.vy); if (m < 0.04 && !(stick && Math.hypot(stick[0], stick[1]) > 0.5)) return this.sel;
    const n = this.slices.length; const a = (Math.atan2(this.vx, -this.vy) + Math.PI * 2) % (Math.PI * 2); // 0 = up, clockwise
    this.sel = Math.round(a / (Math.PI * 2 / n)) % n; return this.sel;
  }
  /** close; returns the picked id ('' if nothing or disabled) */
  end(): string { this.open = false; const s = this.slices[this.sel]; return s && s.enabled ? s.id : ''; }
  draw(g: CanvasRenderingContext2D, cx: number, cy: number, R: number, glyph: string) {
    if (!this.open) return; const n = this.slices.length; g.save();
    g.fillStyle = 'rgba(8,6,4,0.55)'; g.beginPath(); g.arc(cx, cy, R * 1.35, 0, Math.PI * 2); g.fill();
    for (let i = 0; i < n; i++) {
      const a0 = (i - 0.5) * (Math.PI * 2 / n) - Math.PI / 2, a1 = (i + 0.5) * (Math.PI * 2 / n) - Math.PI / 2; const on = i === this.sel; const s = this.slices[i];
      g.beginPath(); g.arc(cx, cy, R * 1.25, a0 + 0.03, a1 - 0.03); g.arc(cx, cy, R * 0.45, a1 - 0.03, a0 + 0.03, true); g.closePath();
      g.fillStyle = on ? 'rgba(255,170,70,0.35)' : 'rgba(40,30,20,0.7)'; g.fill(); g.strokeStyle = on ? '#ffcf7a' : '#7a6236'; g.lineWidth = on ? 2.5 : 1.2; g.stroke();
      const am = (a0 + a1) / 2; g.fillStyle = s.enabled ? (on ? '#fff3d6' : '#e2d2ad') : '#6a6050'; g.font = `${Math.round(R * 0.16)}px "EB Garamond", Georgia, serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(s.label, cx + Math.cos(am) * R * 0.86, cy + Math.sin(am) * R * 0.86);
    }
    g.fillStyle = '#e2d2ad'; g.font = `${Math.round(R * 0.13)}px "Cinzel", Georgia, serif`; g.fillText(this.kind === 'weapon' ? 'Arms & Magic' : 'Companions', cx, cy - R * 0.08);
    g.font = `${Math.round(R * 0.11)}px "EB Garamond", Georgia, serif`; g.fillStyle = '#b8a27a'; g.fillText(`release ${glyph}`, cx, cy + R * 0.12); g.restore();
  }
}
// §7 commands: Follow · Hold Position · Focus Target · Defend Barricade · Regroup
export const COMPANION_SLICES: Slice[] = COMPANION_ORDERS.map(o => ({ id: o.id, label: o.label, enabled: true }));
export function companionSlices(mode: 'campaign' | 'horde'): Slice[] {
  return mode === 'horde' ? COMPANION_SLICES : COMPANION_SLICES.filter(o => o.id !== 'explore' && o.id !== 'doors');
}
