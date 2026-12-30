import type { Mat4 } from '../../engine/math';
import type { SimEvent } from '../types';
import { HEROES, type HeroId } from '../data/heroes';
import { worldToScreen } from '../render/camera';
import { FONTS } from './theme';

export const SILVER_COIN_LIFETIME = 1.2;
export const MAX_SILVER_BURSTS = 24;
export type SilverReceipt = Extract<SimEvent, { t: 'silver' }>;
export interface SilverBurst {
  x: number; y: number; z: number; amount: number; hero: HeroId;
  companion: number; profileId?: string | null; age: number;
}
export interface SilverCoinView {
  vp: Mat4; x: number; width: number; height: number; scale: number;
  hero: HeroId; companion: number; profileId?: string;
}

/** Decorative receipt, never a pickup or a second currency payout. */
export function silverCoinPose(age: number, index: number, count: number) {
  const t = Math.max(0, age - index * .035), fan = index - (count - 1) / 2;
  return {
    x: fan * (14 + t * 22), y: -18 - 115 * t + 55 * t * t,
    width: .18 + .82 * Math.abs(Math.cos(t * 14 + index * .9)),
    alpha: Math.max(0, Math.min(1, (SILVER_COIN_LIFETIME - age) / .3)),
    visible: age >= index * .035 && age < SILVER_COIN_LIFETIME,
  };
}

function drawSilverCoin(g: CanvasRenderingContext2D, x: number, y: number, size: number, width: number, glint: boolean) {
  g.save(); g.translate(x, y); g.scale(width, 1);
  // Thick milled edge, cool metallic face and inset rim; no Gold coloration.
  g.fillStyle = '#374753'; g.beginPath(); g.ellipse(2, 2, size, size * 1.15, 0, 0, Math.PI * 2); g.fill();
  const metal = g.createLinearGradient(-size, -size, size, size);
  metal.addColorStop(0, '#fff'); metal.addColorStop(.28, '#dbeaf1'); metal.addColorStop(.55, '#7c95a5'); metal.addColorStop(.8, '#e7f2f7'); metal.addColorStop(1, '#8096a3');
  g.fillStyle = metal; g.strokeStyle = '#f1f9ff'; g.lineWidth = Math.max(1, size * .12);
  g.beginPath(); g.ellipse(0, 0, size, size * 1.15, 0, 0, Math.PI * 2); g.fill(); g.stroke();
  g.strokeStyle = '#5e7788'; g.lineWidth = Math.max(1, size * .1);
  g.beginPath(); g.ellipse(0, 0, size * .74, size * .87, 0, 0, Math.PI * 2); g.stroke();
  g.fillStyle = '#466173'; g.font = `700 ${Math.round(size * 1.35)}px ${FONTS.body}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('S', 0, 1);
  g.restore();
  if (glint) {
    g.save(); g.translate(x + size * .7, y - size); g.strokeStyle = '#effaff'; g.lineWidth = 1.3;
    g.beginPath(); g.moveTo(-4, 0); g.lineTo(4, 0); g.moveTo(0, -4); g.lineTo(0, 4); g.stroke(); g.restore();
  }
}

export class SilverCoinFeedback {
  bursts: SilverBurst[] = [];
  show(receipt: SilverReceipt, ground = 0) {
    if (!Number.isSafeInteger(receipt.amount) || receipt.amount <= 0 || !HEROES[receipt.hero]) return;
    const y = receipt.y ?? ground;
    if (![receipt.x, y, receipt.z].every(Number.isFinite)) return;
    const companion = receipt.companion ?? -1;
    const recent = this.bursts.find(b => b.age < .15 && b.hero === receipt.hero && b.companion === companion && b.profileId === receipt.profileId && Math.abs(b.y - y) < .5 && Math.hypot(b.x - receipt.x, b.z - receipt.z) < 2.2);
    if (recent && Number.isSafeInteger(recent.amount + receipt.amount)) { recent.amount += receipt.amount; return; }
    this.bursts.push({ ...receipt, y, companion, age: 0 });
    if (this.bursts.length > MAX_SILVER_BURSTS) this.bursts.splice(0, this.bursts.length - MAX_SILVER_BURSTS);
  }
  clear() { this.bursts.length = 0; }
  update(dt: number, paused = false) {
    if (paused || !Number.isFinite(dt) || dt <= 0) return;
    for (const burst of this.bursts) burst.age += dt;
    this.bursts = this.bursts.filter(b => b.age < SILVER_COIN_LIFETIME);
  }
  /** Reproject once per camera, but advance time only once in Hud.update. */
  draw(g: CanvasRenderingContext2D, views: readonly SilverCoinView[]) {
    let drawn = 0;
    for (const view of views) {
      const S = Math.min(view.scale, view.width / 420), margin = 46 * S;
      g.save(); g.beginPath(); g.rect(view.x, 0, view.width, view.height); g.clip();
      let fallback = 0;
      for (const burst of this.bursts) {
        let [x, y, visible] = worldToScreen(view.vp, burst.x, burst.y + 1.5, burst.z, view.width, view.height);
        visible &&= x >= margin && x <= view.width - margin && y >= 90 * S && y <= view.height - 60 * S;
        if (!visible) {
          // A kill behind the camera still gets feedback for its actual owner.
          // Captured profile tokens keep delayed co-op kills out of a new purse.
          const own = burst.profileId ? burst.profileId === view.profileId : view.companion < 0;
          if (!own || fallback >= 3) continue;
          x = 64 * S; y = view.height * .46 + fallback++ * 58 * S;
        }
        x += view.x;
        const count = Math.min(4, Math.ceil(Math.sqrt(burst.amount)));
        for (let i = 0; i < count; i++) {
          const pose = silverCoinPose(burst.age, i, count); if (!pose.visible) continue;
          g.globalAlpha = pose.alpha;
          drawSilverCoin(g, x + pose.x * S, y + pose.y * S, 11 * S, pose.width, (burst.age * 8 + i) % 3 < .45);
          drawn++;
        }
        g.globalAlpha = Math.max(0, Math.min(1, (SILVER_COIN_LIFETIME - burst.age) / .3));
        g.font = `600 ${Math.round(14 * S)}px ${FONTS.body}`; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
        const label = `+${burst.amount.toLocaleString('en-US')} Silver`, labelY = y + 11 * S - burst.age * 18 * S;
        g.fillStyle = '#101923'; g.fillText(label, x + S, labelY + S); g.fillStyle = '#edf7ff'; g.fillText(label, x, labelY);
        // Name every receipt: AI, story switches and identical co-op heroes do
        // not make one character's purse look like somebody else's.
        const player = burst.profileId && burst.profileId === view.profileId ? 'You' : burst.companion < 0 || !burst.profileId ? 'P1' : 'P2';
        const owner = `${player} · ${HEROES[burst.hero].name}`;
        g.font = `${Math.round(10 * S)}px ${FONTS.body}`; g.fillStyle = '#d2e4ed'; g.fillText(owner, x, labelY + 14 * S);
      }
      g.restore();
    }
    return drawn;
  }
}
