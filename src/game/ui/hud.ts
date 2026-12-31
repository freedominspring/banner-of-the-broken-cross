import { omenMul } from '../meta/omens';
import { SLIPS, READING_TABLE, currentSlip } from '../secrets';
import { WAVES, LEDGE_GRACE } from '../setpieces';
// In-run HUD (§4.3, §21, v0.6): 2D canvas overlay. Crosshair + spread, hitmarkers by type, damage numbers,
// enemy bars with chip, boss bar (Masked Eight shared HP, crash marker at 50%), combo counter, Valor popups,
// kill confirms, Valor meter tiers, HP / stamina / resource, round + remaining, ammo + active reload window,
// mode, prompts with device glyphs and hold rings, toasts, damage-direction arcs, off-screen attack warnings,
// low-health vignette. Subtitles are DOM (ui/subtitles.ts).
import type { Sim } from '../sim';
import type { CombatFeedbackOwner, GunState, PlayerCommand, SimEvent } from '../types';
import { companionGunHud } from '../companions';
import { worldToScreen } from '../render/camera';
import type { Mat4 } from '../../engine/math';
import { nativeAndroid } from '../../engine/native-android';
import { INTERACT_HOLD } from '../../engine/input/actions';
import { resource } from '../player';
import { HEROES } from '../data/heroes';
import { HERO_MAGIC_SCHOOLS, MAGIC_SCHOOLS } from '../data/magic';
import { spellHudReadout, type SpellHudOwner } from './spell-hud';
import { getExecutionStatus } from '../execution';
import { activeWindow, currentSpread } from '../guns';
import { FONTS } from './theme';
import { drawPortraitCluster, drawPerfection, drawEnemyBar, drawBossBar, glyphChip, roundRect, TIER_COLORS, perfectModeLabel } from './hud-ornaments';
import { CONSUMABLES } from '../data/consumables';
import type { ObjectiveGuidance } from '../objectives';
import type { ObjectiveHudView } from './objective-guidance';
import type { CampaignSim } from '../campaign-sim';
import type { HordeTowerSim } from '../horde-tower';
import { CONTRACT_NAMES, FLOOR_TRAITS } from '../horde-tower';
import { hordeWallOfferForPrompt } from '../horde-prices';
import { drawAndroidHordePurchase } from '../render/horde-tower';
import { floorLabel, towerPressure } from '../horde-tower-map';
import { drawCampaignHud, wrappedHudText } from './campaign-hud';
import { hudScale } from './campaign-hud-layout';
import { hordePurchaseHudBounds, touchAmmoAnchor, type CanvasRect } from './hud-placement';
import { SilverCoinFeedback, type SilverCoinView } from './silver-coins';
import { actorPortraitPath } from '../render/actor-portrait';
import { interactionPromptText } from './interaction-prompt';

export const TIER_NAMES = ['Fair', 'Good', 'Excellent', 'Perfect'];
const TIER_FILL = [0, 100, 250, 450];
interface Float { x: number; y: number; z: number; text: string; color: string; t: number; size: number; vy: number }
interface Marker { t: number; owner: CombatFeedbackOwner; kind: 'body' | 'weak' | 'kill' | 'armor' }
interface Toast { text: string; t: number; kind: string }
interface EBar { shown: number; chip: number; t: number }
export interface HudSettings { damageNumbers: boolean; hitmarkers: boolean; scale: number; crosshair: 'dot' | 'cross' | 'circle' }
export interface CampaignHud { id: number; title: string; subtitle: string; stages: readonly { name: string; objective: string }[] }

export class Hud {
  private readonly warningEnemies: number[] = [];
  readonly silverCoins = new SilverCoinFeedback();
  silverViews?: SilverCoinView[];
  objectiveGuidance: ObjectiveGuidance | null = null;
  objectiveViews?: ObjectiveHudView[];
  guestSpellOwner?: SpellHudOwner & { slot: number };
  private guestSpellDenial?: { slot: number; reason: string; expires: number };
  storyConfirm = 'A';
  merchantHint = '';
  campaign: CampaignHud | null = null;
  radials: import('./radial').RadialMenu[] = [];
  guestWeaponRadial?: import('./radial').RadialMenu;
  guestWeaponGlyph = '';
  guestExecutionGlyph = '';
  guestInteractGlyph = 'X';
  drawRadials(width: number, height: number, scale: number) {
    const split = this.silverViews?.length === 2;
    const radius = Math.min(150 * scale, width * (split ? .16 : .32));
    for (const radial of this.radials) radial.draw(this.g, width * (split ? .25 : .5), height / 2, radius, this.glyphFor(radial.kind === 'weapon' ? 'weaponRadial' : 'companionRadial'));
    if (split) this.guestWeaponRadial?.draw(this.g, width * .75, height / 2, radius, this.guestWeaponGlyph);
  }
  hpChip?: number; bossChip?: number; lastTier?: number; tierPulse = 0; belt: string[] = []; beltCycle = ''; beltUse = '';
  private portraits = new Map<string, HTMLImageElement | null>();
  /** Current painted hero identity; retained portraits for other characters. */
  portrait(hero: string): HTMLImageElement | null {
    if (!this.portraits.has(hero)) { const img = new Image(); this.portraits.set(hero, null); img.onload = () => this.portraits.set(hero, img); img.src = actorPortraitPath(hero); }
    return this.portraits.get(hero) ?? null;
  }
  cv: HTMLCanvasElement; g: CanvasRenderingContext2D; floats: Float[] = []; markers: Marker[] = []; toasts: Toast[] = []; bars = new Map<number, EBar>();
  noticeHistory: string[] = [];
  combo = 0; comboT = 0; hurtArcs: { ang: number; t: number }[] = []; tierFlash = 0; roundBanner: { text: string; sub: string; t: number } | null = null;
  settings: HudSettings = { damageNumbers: true, hitmarkers: true, scale: 1, crosshair: 'cross' };
  prompt: { text: string; glyph: string; hold: number; cost: number; afford: boolean } | null = null;
  glyphFor: (a: string) => string = a => a; padHold = 0; vignette = 0; flash = 0; fps = 0; debug = false;
  drawDelta = 1 / 60;
  constructor(parent: HTMLElement) {
    this.cv = document.createElement('canvas'); this.cv.id = 'hud'; Object.assign(this.cv.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none' });
    parent.appendChild(this.cv); this.g = this.cv.getContext('2d')!;
  }
  handle(ev: SimEvent, sim: Sim) {
    switch (ev.t) {
      case 'hit':
        if (this.settings.damageNumbers && !ev.blocked) this.floats.push({ x: ev.x, y: ev.y + 0.4, z: ev.z, text: String(Math.round(ev.dmg)), color: ev.crit || ev.weak ? '#ffd23a' : ev.mat === 'metal' ? '#b8c0cc' : '#ffffff', t: 0, size: ev.crit || ev.weak ? 26 : ev.heavy ? 22 : 17, vy: 1.4 });
        if (ev.feedback) {
          if (!ev.killed) this.markers.push({ t: 0, owner: ev.feedback, kind: ev.weak || ev.crit ? 'weak' : ev.mat === 'metal' || ev.blocked ? 'armor' : 'body' });
          if (ev.feedback.seat === 'primary') { this.combo++; this.comboT = 2.2; }
        }
        break;
      case 'enemyDeath':
        if (ev.feedback) this.markers.push({ t: 0, owner: ev.feedback, kind: 'kill' });
        if (ev.perfect) this.floats.push({ x: ev.x, y: 2.9, z: ev.z, text: 'PERFECT', color: '#ffe08a', t: 0, size: 19, vy: 1 });
        break;
      case 'silver': this.silverCoins.show(ev, sim.arena.terrainHeight?.(ev.x, ev.z) ?? sim.playerTf.y); break;
      case 'valor': {
        if (ev.amount <= 0 || this.campaign) break;
        const payoff = ev.reason === 'parry' ? 'Parry' : ev.reason === 'guard' ? 'Guard break' : ev.reason === 'weak' ? 'Weak point' : '';
        this.floats.push({ x: ev.x, y: 2.4, z: ev.z, text: `${payoff ? `${payoff} ` : ''}+${ev.amount} Valor`, color: payoff ? '#c5f7ff' : '#90dded', t: 0, size: 18, vy: .9 });
        break;
      }
      case 'hurt': {
        if ((ev.companionSlot ?? -1) < 0) {
          const t = sim.playerTf;
          const a = Math.atan2(ev.fromX - t.x, ev.fromZ - t.z) - this.camYaw;
          this.hurtArcs.push({ ang: a, t: 0 }); this.combo = 0;
        }
        break;
      }
      case 'parry': if (ev.perfect && (ev.companionSlot ?? -1) < 0) this.toast('Perfect parry · Riposte opening', 'big'); break;
      case 'riposte':
        this.floats.push({ x: ev.x, y: ev.y + .85, z: ev.z, text: 'Riposte', color: '#ffd884', t: 0, size: 22, vy: 1.3 });
        break;
      case 'heroTechnique': {
        const blue = ev.kind === 'blue_chain';
        const label = blue ? `Blue Chain${ev.radiance ? ` +${Math.round(ev.radiance)} Radiance` : ''}` : 'Flank Shot';
        this.floats.push({ x: ev.x, y: ev.y + .85, z: ev.z, text: label, color: blue ? '#87ddff' : '#ffd884', t: 0, size: 21, vy: 1.3 });
        break;
      }
      case 'tier': this.tierFlash = 1; if (ev.tier > 0) this.toast(TIER_NAMES[ev.tier] + '!', 'tier'); break;
      case 'message': this.toast(ev.text, ev.kind ?? 'info'); break;
      case 'denied':
        if (ev.companionSlot !== undefined && ev.companionSlot >= 0) this.guestSpellDenial = { slot: ev.companionSlot, reason: ev.reason, expires: sim.time + 1.5 };
        else this.toast(ev.reason, 'warn');
        break;
      case 'purchase': this.toast(`${ev.what}  −${ev.cost}`, 'buy'); break;
      case 'roundStart': { const stage = this.campaign?.stages[Math.max(0, ev.round - 1)]; this.roundBanner = { text: stage?.name.toUpperCase() ?? (ev.special === 'masked_eight' ? 'THE MASKED EIGHT' : ev.special === 'hound_night' ? 'HOUND NIGHT' : `ROUND ${ev.round}`), sub: stage?.objective ?? (ev.special === 'masked_eight' ? 'Eight masks. One life between them.' : ev.special ? 'Something hunts the stacks.' : 'Hold the Library.'), t: 0 }; break; }
      case 'roundEnd': this.roundBanner = { text: this.campaign ? `STAGE ${ev.round} COMPLETE` : `ROUND ${ev.round} SURVIVED`, sub: ev.bonus ? `+${ev.bonus} Valor` : '', t: 0 }; break;
      case 'lamp': this.toast('Lothen Lamp relit', 'buy'); break;
      default: break;
    }
  }
  camYaw = 0;
  toast(text: string, kind: string) { this.toasts.push({ text, t: 0, kind }); if (this.toasts.length > 5) this.toasts.shift(); if (this.noticeHistory.at(-1) !== text) this.noticeHistory.push(text); if (this.noticeHistory.length > 20) this.noticeHistory.shift(); }
  update(dt: number, paused = false) {
    this.silverCoins.update(dt, paused);
    for (const f of this.floats) { f.t += dt; f.y += f.vy * dt; } this.floats = this.floats.filter(f => f.t < 0.9);
    for (const m of this.markers) m.t += dt; this.markers = this.markers.filter(m => m.t < 0.3);
    for (const t of this.toasts) t.t += dt; this.toasts = this.toasts.filter(t => t.t < 3.2);
    for (const h of this.hurtArcs) h.t += dt; this.hurtArcs = this.hurtArcs.filter(h => h.t < 1.1);
    this.tierPulse = Math.max(0, this.tierPulse - dt * 1.5); this.comboT -= dt; if (this.comboT <= 0) this.combo = 0; this.tierFlash = Math.max(0, this.tierFlash - dt * 2);
    if (this.roundBanner) { this.roundBanner.t += dt; if (this.roundBanner.t > 3.2) this.roundBanner = null; }
  }
  draw(sim: Sim, vp: Mat4, cmd: PlayerCommand, dt = 1 / 60, guestAiming = false, guestCmd?: PlayerCommand) {
    this.drawDelta = Math.max(0, Math.min(.1, dt));
    const cv = this.cv, dpr = Math.min(2, window.devicePixelRatio || 1); const W = Math.floor(cv.clientWidth * dpr), H = Math.floor(cv.clientHeight * dpr);
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const g = this.g; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); const S = hudScale(W, H, this.settings.scale); g.scale(1, 1);
    const p = sim.player, a = sim.playerActor, hero = HEROES[p.hero]; const font = (px: number, b = false) => `${b ? '600 ' : ''}${Math.round(px * S)}px ${FONTS.body}`;
    const text = (s: string, x: number, y: number, px: number, col: string, align: CanvasTextAlign = 'left', b = false) => { g.font = font(px, b); g.textAlign = align; g.fillStyle = 'rgba(0,0,0,0.7)'; g.fillText(s, x + 1.5 * S, y + 1.5 * S); g.fillStyle = col; g.fillText(s, x, y); };
    const bar = (x: number, y: number, w: number, h: number, f: number, col: string, back = 'rgba(0,0,0,0.55)', chip?: number) => { g.fillStyle = back; g.fillRect(x, y, w, h); if (chip !== undefined && chip > f) { g.fillStyle = '#f0e0b0'; g.fillRect(x + w * f, y, w * (chip - f), h); } g.fillStyle = col; g.fillRect(x, y, w * Math.max(0, Math.min(1, f)), h); g.strokeStyle = 'rgba(255,255,255,0.25)'; g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1); };
    if ('vision' in sim && (sim as CampaignSim).vision.active) {
      drawCampaignHud(this, sim as CampaignSim, vp, W, H, S);
      return;
    }
    // ---- vignette / low health / flash
    const hpF = a.hp / a.maxHp; const lowV = hpF < 0.35 ? (0.35 - hpF) / 0.35 * (0.6 + 0.2 * Math.sin(sim.time * 6)) : 0; const vig = Math.max(this.vignette, lowV);
    if (vig > 0.01) { const rg = g.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.8); rg.addColorStop(0, 'rgba(120,0,0,0)'); rg.addColorStop(1, `rgba(120,0,0,${0.55 * vig})`); g.fillStyle = rg; g.fillRect(0, 0, W, H); }
    if (this.flash > 0.01) { g.fillStyle = `rgba(255,248,230,${this.flash * 0.35})`; g.fillRect(0, 0, W, H); }
    cv.dataset.silverCoins = String(this.silverCoins.draw(g, this.silverViews ?? [{ vp, x: 0, width: W, height: H, scale: S, hero: p.hero, companion: -1 }]));
    // Reuse the floor and state checks for threats but draw them above damage text.
    const warnings = this.warningEnemies;
    warnings.length = 0;
    // ---- enemy bars, damage numbers
    for (const e of sim.world.query('enemy')) {
      if ('isEntityOnVisibleFloor' in sim && !(sim as HordeTowerSim).isEntityOnVisibleFloor(e)) continue;
      const ac = sim.world.get(e, 'actor')!; const tf = sim.world.get(e, 'tf')!; const en = sim.world.get(e, 'enemy')!; let b = this.bars.get(e);
      const f = ac.hp / ac.maxHp; if (!b) { b = { shown: f, chip: f, t: 0 }; this.bars.set(e, b); }
      if (f < b.shown - 1e-4) { b.t = 2.5; b.shown = f; } b.chip = Math.max(f, b.chip - 0.5 * this.drawDelta); b.t -= this.drawDelta;
      if (ac.dead) { this.bars.delete(e); continue; }
      if (en.state === 'windup' || en.hordeSpecialist && en.state === 'aim') warnings.push(e);
      const opening = en.ripostable > 0 || en.finisherT > 0 || en.guardBroken > 0;
      const signatureAttack = en.hordeSpecialist && (en.state === 'windup' || en.state === 'aim');
      const isBoss = en.def.id === 'masked_eight'; const show = opening || b.t > 0 || en.elite || signatureAttack || p.lockTarget === e;
      if (!show || isBoss && !opening && !en.elite && b.t <= 0) continue;
      const [sx, sy, vis] = worldToScreen(vp, tf.x, tf.y + ac.height + 0.35, tf.z, W, H); if (!vis) continue;
      if (signatureAttack && en.specialistTarget) {
        const linked = en.specialistAlly === undefined ? undefined : sim.world.get(en.specialistAlly, 'tf');
        const target = linked ?? en.specialistTarget;
        const [x1, y1, v1] = worldToScreen(vp, tf.x, tf.y + .12, tf.z, W, H);
        const [x2, y2, v2] = worldToScreen(vp, target.x, linked ? linked.y + .12 : tf.y + .12, target.z, W, H);
        if (v1 && v2) {
          g.save(); g.lineCap = 'round'; g.setLineDash([8 * S, 5 * S]); g.lineWidth = 2.5 * S;
          g.strokeStyle = linked ? '#caffaa' : en.telegraphKind === 'red' ? '#ff745b' : '#ffdb8a';
          g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); g.restore();
        }
      }
      const bw = (en.elite ? 84 : 56) * S; g.globalAlpha = Math.min(1, b.t > 0 ? b.t * 2 : 1);
      drawEnemyBar(g, sx - bw / 2, sy, bw, S, f, b.chip, !!en.elite);
      if (en.elite || signatureAttack) { g.font = `600 ${Math.round(12 * S)}px ${FONTS.title}`; g.textAlign = 'center'; g.fillStyle = 'rgba(0,0,0,0.8)'; g.fillText(en.def.name, sx + S, sy - 5 * S + S); g.fillStyle = '#f0cf86'; g.fillText(en.def.name, sx, sy - 5 * S); }
      if (opening) {
        g.globalAlpha = 1;
        const action = en.ripostable > 0 ? 'RIPOSTE' : en.finisherT > 0 ? 'FINISH' : null;
        const label = action ? `${this.glyphFor('finisher')}  ${action}` : 'GUARD BROKEN';
        text(label, sx, sy - (en.elite ? 23 : 10) * S, 15, '#ffe9a0', 'center', true);
      }
      g.globalAlpha = 1;
    }
    for (const fl of this.floats) { const [sx, sy, vis] = worldToScreen(vp, fl.x, fl.y, fl.z, W, H); if (!vis) continue; g.globalAlpha = Math.min(1, (0.9 - fl.t) * 3); const pop = 1 + Math.max(0, 0.15 - fl.t) * 3; text(fl.text, sx, sy, fl.size * pop, fl.color, 'center', true); g.globalAlpha = 1; }
    // ---- off-screen threats (telegraphing enemies outside the view)
    for (const e of warnings) {
      const en = sim.world.get(e, 'enemy')!; const tf = sim.world.get(e, 'tf')!;
      const [sx, sy, vis] = worldToScreen(vp, tf.x, tf.y + 1.2, tf.z, W, H); if (vis && sx > 0 && sx < W && sy > 0 && sy < H) continue;
      const ang = Math.atan2(tf.x - sim.playerTf.x, tf.z - sim.playerTf.z) - this.camYaw; const r = Math.min(W, H) * 0.32; const cx = W / 2 - Math.sin(ang) * r, cy = H / 2 - Math.cos(ang) * r;
      g.save(); g.translate(cx, cy); g.rotate(-ang); g.fillStyle = en.telegraphKind === 'red' ? '#ff3020' : en.telegraphKind === 'yellow' ? '#ffd030' : '#ffffff'; g.beginPath(); g.moveTo(0, -16 * S); g.lineTo(11 * S, 6 * S); g.lineTo(-11 * S, 6 * S); g.fill(); g.restore();
    }
    // ---- damage direction arcs
    for (const h of this.hurtArcs) { g.save(); g.translate(W / 2, H / 2); g.rotate(-h.ang); g.strokeStyle = `rgba(255,40,30,${0.8 * (1 - h.t / 1.1)})`; g.lineWidth = 7 * S; g.beginPath(); g.arc(0, 0, Math.min(W, H) * 0.22, -Math.PI / 2 - 0.35, -Math.PI / 2 + 0.35); g.stroke(); g.restore(); }
    // ---- crosshair
    const split = this.silverViews?.length === 2;
    const cx = split ? W / 4 : W / 2, cy = H / 2;
    const reticle = (x: number, spread: number) => {
      const gap = (6 + spread * 260) * S; g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 2 * S;
      if (this.settings.crosshair !== 'dot') for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g.beginPath(); g.moveTo(x + dx * gap, cy + dy * gap); g.lineTo(x + dx * (gap + 9 * S), cy + dy * (gap + 9 * S)); g.stroke(); }
      if (this.settings.crosshair === 'circle') { g.beginPath(); g.arc(x, cy, gap, 0, Math.PI * 2); g.stroke(); }
      g.fillStyle = '#fff'; g.fillRect(x - 1.5 * S, cy - 1.5 * S, 3 * S, 3 * S);
    };
    const guest = split ? sim.companions.find(c => c.human && !c.spectator && c.state === 'active' && c.slot === this.silverViews?.[1].companion) : undefined;
    const held = p.lastRanged === 'gun' ? p.spoils[p.gunSlot]?.gun : undefined;
    const guestGun = guest && guestCmd ? companionGunHud(sim, guest, guestCmd) : undefined;
    if ((cmd.aim || cmd.firstPerson) && dt > 0) reticle(cx, held ? currentSpread(sim, p, held, cmd) : 0.02);
    if (split && dt > 0 && (guestAiming || guestCmd?.firstPerson)) reticle(W * 3 / 4, guestGun?.spread ?? 0.02);
    if (this.settings.hitmarkers) for (const m of this.markers) {
      const markerActor = m.owner.seat === 'primary' ? p.e : guest?.e;
      if (m.owner.actor !== markerActor) continue;
      const mx = m.owner.seat === 'primary' ? cx : W * 3 / 4;
      const k = 1 - m.t / 0.3; const col = m.kind === 'kill' ? '#ff3a2a' : m.kind === 'weak' ? '#ffd23a' : m.kind === 'armor' ? '#9aa4b0' : '#ffffff'; const s0 = (m.kind === 'kill' ? 9 : 6) * S, s1 = (m.kind === 'kill' ? 20 : 14) * S;
      g.strokeStyle = col; g.globalAlpha = k; g.lineWidth = (m.kind === 'kill' ? 3.5 : 2.5) * S; for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { g.beginPath(); g.moveTo(mx + dx * s0, cy + dy * s0); g.lineTo(mx + dx * s1, cy + dy * s1); g.stroke(); } g.globalAlpha = 1;
    }
    const drawReload = (x: number, gun: GunState, window: [number, number], reloadGlyph?: string) => {
      if (gun.overheat > 0) { text('Venting', x, cy + 79 * S, 12, '#ffaa5b', 'center'); return; }
      if (gun.reloadT <= 0) return;
      const bw = Math.min(220 * S, W * (split ? 0.27 : 0.55)), bx = x - bw / 2, by = cy + 60 * S;
      bar(bx, by, bw, 8 * S, 1 - gun.reloadT / gun.reloadDur, '#e9d9b0');
      const shell = !!gun.def.gun?.perShell;
      if (!shell && !gun.activeTried) {
        g.fillStyle = 'rgba(90,200,255,0.75)'; g.fillRect(bx + bw * window[0], by - 2 * S, bw * (window[1] - window[0]), 12 * S);
      }
      const reload = gun.activeTried ? 'Active reload missed' : shell ? 'Loading shells' : gun.reloadEmpty ? 'Empty reload' : 'Tactical reload';
      text(reloadGlyph && !shell && !gun.activeTried ? `${reload} · ${reloadGlyph} in blue` : reload, x, by + 24 * S, 12, '#cfc4a8', 'center');
    };
    if (held && (cmd.aim || p.mode === 'gun')) drawReload(cx, held, activeWindow(sim, p, held), this.glyphFor('reload'));
    if (guestGun) drawReload(W * 3 / 4, guestGun.gun, guestGun.window);
    const B = H - 30 * S;
    const R = W - 28 * S, primaryRight = split ? W / 2 - 18 * S : R;
    const usingMagic = (owner: SpellHudOwner) => owner.player.mode === 'magic' || (owner.player.aiming && owner.player.lastRanged === 'magic');
    const drawSpells = (owner: SpellHudOwner, right: number) => {
      const school = MAGIC_SCHOOLS[HERO_MAGIC_SCHOOLS[owner.player.hero]];
      const main = spellHudReadout(owner, sim.time, 'main'), alternate = spellHudReadout(owner, sim.time, 'alternate');
      const line = (slot: string, row: typeof main) => `${slot} · ${row.name} · ${row.status || row.cost}`;
      text(`MAGIC · ${owner.player.magicSelection === 'healing' ? 'Healing' : school.name}`, right, B - 70 * S, 13, '#cfc4a8', 'right', true);
      text(line('Main', main), right, B - 48 * S, 14, '#b6d6ff', 'right');
      text(line('Alt', alternate), right, B - 27 * S, 13, '#9ac4ff', 'right');
      return { main: main.id, alternate: alternate.id };
    };
    const spellOwner = { player: p, loadout: sim.opts.combatLoadout, level: sim.opts.heroLevel, arcana: sim.opts.heroAttributes.magic };
    const primaryMagic = usingMagic(spellOwner);
    cv.dataset.mainSpell = cv.dataset.alternateSpell = cv.dataset.guestMainSpell = cv.dataset.guestAlternateSpell = '';
    if (primaryMagic) {
      const spells = drawSpells(spellOwner, primaryRight);
      cv.dataset.mainSpell = spells.main; cv.dataset.alternateSpell = spells.alternate;
    }
    const magicGuest = this.guestSpellOwner;
    if (split && magicGuest && usingMagic(magicGuest)) {
      const spells = drawSpells(magicGuest, R);
      cv.dataset.guestMainSpell = spells.main; cv.dataset.guestAlternateSpell = spells.alternate;
    }
    if (split && magicGuest && this.guestSpellDenial?.slot === magicGuest.slot && this.guestSpellDenial.expires > sim.time) {
      text(this.guestSpellDenial.reason, R, B - 92 * S, 12, '#ffd491', 'right', true);
    }
    const drawExecution = (player: typeof p, level: number, x: number, glyph: string) => {
      const status = getExecutionStatus(player, level);
      if (!status.unlocked || !dt || player.state === 'down' || player.state === 'dead') return '';
      const label = status.ready
        ? `Execution ready · ${glyph} · ${status.maxTargets} ${status.maxTargets === 1 ? 'target' : 'targets'}`
        : `Execution · ${status.kills}/${status.requiredKills}`;
      text(label, x, B - 103 * S, 14, status.ready ? '#ffd585' : '#c5b89b', 'center', status.ready);
      return label;
    };
    cv.dataset.executionStatus = drawExecution(p, sim.opts.heroLevel, cx, this.glyphFor('execution'));
    cv.dataset.guestExecutionStatus = guest?.nativeCaster ? drawExecution(guest.nativeCaster, guest.level, W * .75, this.guestExecutionGlyph) : '';
    if ('storyBeat' in sim) {
      drawCampaignHud(this, sim as CampaignSim, vp, W, H, S);
      if (this.merchantHint) text(this.merchantHint, W / 2, H * .76, 16, '#f3d48e', 'center', true);
      return;
    }
    // ---- top-left cluster: portrait in a filigree ring, arched health, perfection gauge, abilities (kept compact)
    const res = resource(p);
    this.hpChip = Math.max(hpF, (this.hpChip ?? hpF) - 0.4 * this.drawDelta); if (hpF > this.hpChip) this.hpChip = hpF;
    const PX = 84 * S, PY = 86 * S;
    const perfectLabel = perfectModeLabel(sim.perfectRemaining()); cv.dataset.perfectMode = perfectLabel;
    if (perfectLabel) text(perfectLabel, 28 * S, 183 * S, 12, '#ffe08a', 'left', true);
    drawPortraitCluster(g, PX, PY, S, { hp: hpF, chip: this.hpChip, stamina: p.stamina / 100, res: res / (hero.resource === 'radiance' ? p.radianceMax : p.focusMax), resCol: hero.resource === 'radiance' ? '#6ab8ff' : '#e08a2a', low: hpF < 0.35, time: sim.time, img: this.portrait(p.hero), initial: hero.name[0], hurt: Math.min(1, this.vignette) });
    const gx = PX + 82 * S, gy = PY - 52 * S, gh = 104 * S; const mf = Math.min(1, p.meter / 450);
    if (p.tier !== this.lastTier) { this.tierPulse = p.tier > (this.lastTier ?? 0) ? 1 : 0.4; this.lastTier = p.tier; }
    g.font = `600 ${Math.round(15 * S)}px ${FONTS.title}`; g.textAlign = 'left'; g.fillStyle = 'rgba(0,0,0,0.7)'; g.fillText(hero.name, PX + 104 * S + S, PY - 38 * S + S); g.fillStyle = '#e8d6a8'; g.fillText(hero.name, PX + 104 * S, PY - 38 * S);
    text(`${Math.ceil(a.hp)} / ${a.maxHp}`, PX + 104 * S, PY - 18 * S, 13, hpF < 0.35 ? '#ff8a6a' : '#cfc4a8');
    g.font = `400 ${Math.round(13 * S)}px ${FONTS.body}`; const hpW = g.measureText(`${Math.ceil(a.hp)} / ${a.maxHp}`).width;
    drawPerfection(g, gx, gy, gh, S, mf, p.tier, Math.max(this.tierPulse, this.tierFlash), sim.time, TIER_FILL.slice(1).map(v => v / 450), [PX + 104 * S + hpW + 14 * S, PY - 18 * S]);
    hero.abilities.forEach((ab, i) => { const ok = res >= ab.cost && !sim.silenced(); const yy = PY + 4 * S + i * 24 * S; g.globalAlpha = ok ? 1 : 0.45; const cw = glyphChip(g, PX + 104 * S, yy, this.glyphFor(i ? 'ability2' : 'ability1'), S); text(`${ab.name}`, PX + 110 * S + cw, yy + 5 * S, 13, '#e9d9b0'); g.globalAlpha = 1; });
    if (p.tier >= 3) { const yy = PY + 52 * S; const cw = glyphChip(g, PX + 104 * S, yy, this.glyphFor('ultimate'), S); g.save(); g.shadowColor = 'rgba(255,214,110,0.9)'; g.shadowBlur = 10 * S * (0.6 + 0.4 * Math.sin(sim.time * 5)); text(hero.ultimate.name, PX + 110 * S + cw, yy + 5 * S, 14, '#ffe08a', 'left', true); g.restore(); }
    if (sim.silenced()) text('SILENCED: sever the chain', PX + 104 * S, PY + 76 * S, 14, '#b080ff', 'left', true);
    text(`MASTERY ${sim.opts.heroLevel} · Carry ${sim.pack.length}/${sim.packMax} · Inventory`, 28 * S, 164 * S, 12, '#c4d2df');
    // ---- consumable belt (bottom centre-left, small)
    { const bx0 = 28 * S, by0 = B - 4 * S; p.belt.forEach((bs, i) => { const x = bx0 + i * 46 * S; const sel = i === p.beltSel; g.fillStyle = 'rgba(14,8,4,0.75)'; roundRect(g, x, by0 - 34 * S, 40 * S, 34 * S, 5 * S); g.fill(); g.strokeStyle = sel ? '#ffcf7a' : 'rgba(184,134,60,0.7)'; g.lineWidth = (sel ? 2 : 1) * S; g.stroke();
      g.globalAlpha = bs.n > 0 ? 1 : 0.35; text(CONSUMABLES[bs.id].name.split(' ').map(w => w[0]).join(''), x + 20 * S, by0 - 15 * S, 13, '#e8d6a8', 'center', true); text(`${bs.n}`, x + 34 * S, by0 - 4 * S, 11, '#cfc4a8', 'right'); g.globalAlpha = 1;
      const gl = this.belt[i] ?? ''; if (gl) { g.save(); g.globalAlpha = 0.8; glyphChip(g, x + 2 * S, by0 - 40 * S, gl, S * 0.75); g.restore(); } });
      if (this.beltCycle) { glyphChip(g, bx0, by0 - 52 * S, this.beltCycle, S * 0.8); text(`${this.beltUse} use`, bx0 + 24 * S, by0 - 47 * S, 11, '#b8a27a'); } }
    // ---- bottom-right: mode, weapon, ammo, active reload
    const gun = p.spoils[p.gunSlot]?.gun;
    const compactHorde = 'floorState' in sim && !!nativeAndroid();
    let ammoBounds: CanvasRect | undefined;
    if (!primaryMagic && p.mode === 'gun' && gun) {
      const { x, y, align } = touchAmmoAnchor(cv, primaryRight, B, S);
      const left = align === 'left';
      if (compactHorde) ammoBounds = { x: left ? x : x - 210 * S, y: y - 86 * S, width: 210 * S, height: 100 * S };
      text('GUN', x, y - 70 * S, 13, '#cfc4a8', align, true);
      text(gun.def.name, x, y - 48 * S, 17, '#e9d9b0', align);
      text(`${gun.mag}`, x - (left ? 0 : 70 * S), y, 40, gun.mag <= Math.max(1, (gun.def.gun?.mag ?? 1) * 0.25) ? '#ff5a3a' : '#ffffff', align, true);
      text(`/ ${gun.reserve}`, x + (left ? 70 * S : 0), y, 22, '#cfc4a8', align);
      if (gun.heat > 0 || gun.overheat > 0) bar(x - (left ? 0 : 200 * S), y + 8 * S, 200 * S, 5 * S, gun.overheat > 0 ? 1 : gun.heat, gun.overheat > 0 ? '#ff3a1a' : '#ffa040');
    } else if (!primaryMagic) {
      text(p.mode === 'gun' ? 'GUN' : 'MELEE', primaryRight, B - 70 * S, 13, '#cfc4a8', 'right', true);
      const weapon = p.meleeSlot >= 0 ? p.spoils[p.meleeSlot]?.def.name : hero.signature;
      text(weapon ?? hero.signature, primaryRight, B - 48 * S, 17, '#e9d9b0', 'right');
    }
    // ---- top: round and remaining
    // enemies left this round = not yet spawned + alive (the round's total minus kills, robust to summons and herding)
    const remaining = sim.enemiesLeft();
    g.font = `600 ${Math.round(16 * S)}px ${FONTS.title}`; const rt = this.campaign ? `Mission ${String(this.campaign.id).padStart(2, '0')} · Stage ${Math.min(this.campaign.stages.length, Math.max(1, sim.round))}/${this.campaign.stages.length}` : `Round ${Math.max(1, sim.round)}`; // endless: just the round (the intermission countdown read like 'round 1 of 6')
    text(rt, W - 28 * S, 80 * S, 16, '#e9d9b0', 'right', true);
    const roundStatus = sim.phase === 'combat' ? `Enemies left ${remaining}` : `Next round in ${Math.ceil(sim.phaseT)}s · automatic`;
    cv.dataset.roundStatus = roundStatus;
    text(roundStatus, W - 28 * S, 98 * S, 13, '#cfc4a8', 'right');
    text(`Kills ${sim.kills.toLocaleString('en-US')}`, W - 28 * S, 115 * S, 13, '#d9b26a', 'right');
    if (sim.opts.omens.length) text(`${sim.omen.hardcore ? 'Hardcore · ' : ''}Omens ${sim.opts.omens.length} · ×${omenMul(sim.opts.omens).toFixed(2)}`, W - 28 * S, 131 * S, 11, '#b89ad8', 'right');
    if (this.combo >= 3) { const k = 1 + Math.min(0.5, this.combo / 40), yy = (this.objectiveGuidance || this.campaign ? 393 : 150) * S; g.save(); g.shadowColor = 'rgba(255,140,40,0.8)'; g.shadowBlur = 8 * S; text(`${this.combo}`, W - 28 * S, yy, 30 * k, '#fff1c4', 'right', true); g.restore(); text('HIT COMBO', W - 28 * S, yy + 16 * S, 11, '#d9b26a', 'right'); }
    // ---- §7 companion status: name, health, order (downed: bleed-out timer), plus a bar over each companion
    sim.companions.forEach((c, i) => {
      const ca = sim.world.get(c.e, 'actor')!, ct = sim.world.get(c.e, 'tf')!; const ch = HEROES[c.hero]; const cf = Math.max(0, ca.hp / ca.maxHp);
      const y = H * (this.objectiveGuidance ? 0.54 : 0.4) + i * 44 * S; const down = c.state === 'downed', out = c.state === 'out';
      text(`${ch.name.split(' ')[0]} · ${out ? 'bled out (next round)' : down ? `DOWN ${Math.ceil(c.downT)} s` : c.order.replace('barricade', 'defend barricade')}`, 28 * S, y, 13, down ? '#ff8a6a' : out ? '#8a8070' : '#e9d9b0');
      bar(28 * S, y + 6 * S, 150 * S, 6 * S, out ? 0 : cf, down ? '#ff5a3a' : '#c8402a');
      const perfect = perfectModeLabel(sim.perfectRemaining(c.hero, c.slot));
      if (perfect || c.human) text(`${c.human ? 'P2 · ' : ''}${perfect || `${TIER_NAMES[c.tier]} · ${Math.round(c.meter)}/450`}`, 28 * S, y + 27 * S, 11, perfect ? '#ffe08a' : '#c5b89b');
      if (out) return; const [sx, sy, vis] = worldToScreen(vp, ct.x, ct.y + ca.height + 0.3, ct.z, W, H); if (!vis) return;
      if (down) text(`${this.glyphFor('interact')} REVIVE ${Math.ceil(c.downT)}`, sx, sy, 14, '#ffb08a', 'center', true);
      else { bar(sx - 26 * S, sy, 52 * S, 4 * S, cf, '#6ad06a'); }
    });
    // ---- §6 recruitment set piece: Aseel's Last Stand
    if (sim.setPiece.phase === 'active') { const sp = sim.setPiece; const y = H * 0.27; text(`Aseel's Last Stand · wave ${Math.min(WAVES, sp.wave + 1)}/${WAVES} · hold the basalt ledge`, 28 * S, y, 13, '#c8b0ff');
      if (sp.offT > 0.05) { text(`Off the ledge: ${(LEDGE_GRACE - sp.offT).toFixed(1)} s`, 28 * S, y + 16 * S, 12, '#ff8a6a'); } }
    // ---- §17.2 Map Secret objective: citation trail / return / defend the reading table
    if (sim.legacyLibraryObjectives()) { const s = sim.secret; const y = H * 0.33;
      if (s.phase === 'trail') { const sl = currentSlip(s)!; text(`Restoration · slip ${s.slip + 1}/${SLIPS.length}`, 28 * S, y, 13, '#e8d9a0'); text(`"${sl.citation}"`, 28 * S, y + 16 * S, 11, '#cfc4a8'); }
      else if (s.phase === 'return') { text('Restoration · return the slips to the reading table', 28 * S, y, 13, '#e8d9a0'); }
      else if (s.phase === 'defend') { text('Flight from the Flames · protect the reading table', 28 * S, y, 13, '#ffb07a'); bar(28 * S, y + 6 * S, 200 * S, 7 * S, Math.max(0, s.tableHp / s.tableMax), '#e0a040');
        const [sx, sy, vis] = worldToScreen(vp, READING_TABLE[0], 1.6, READING_TABLE[1], W, H); if (vis) bar(sx - 30 * S, sy, 60 * S, 5 * S, Math.max(0, s.tableHp / s.tableMax), '#e0a040'); } }
    // boss bar
    if ('floorState' in sim) {
      const tower = sim as HordeTowerSim, pr = tower.pressure, bw = Math.min(W * .38, 400 * S), x = W / 2 - bw / 2, y = 16 * S;
      g.fillStyle = 'rgba(8,8,14,.88)'; g.fillRect(x - 10 * S, y - 10 * S, bw + 20 * S, 82 * S);
      text(tower.onStairs(p.e) ? `STAIRS · ${floorLabel(tower.floor)}` : floorLabel(tower.floor), W / 2, y + 4 * S, 13, '#f3dfb8', 'center', true);
      for (let i = -4; i <= 4; i++) {
        const pp = towerPressure(i), col = ['#72bd9a', '#b2c96d', '#e1b75e', '#e5804f', '#e4434c'][pp.distance], xx = x + (i + 4) * bw / 9;
        g.globalAlpha = i === tower.floor ? 1 : .35; g.fillStyle = col; g.fillRect(xx + 2 * S, y + 14 * S, bw / 9 - 4 * S, 9 * S); g.globalAlpha = 1;
        text(`${i > 0 ? '+' : ''}${i}`, xx + bw / 18, y + 37 * S, 11, i === tower.floor ? '#fff' : '#9c96a2', 'center', i === tower.floor);
      }
      text(`${pr.label.toUpperCase()} · You AND enemies: x${pr.damage} damage`, W / 2, y + 53 * S, 12, pr.distance >= 3 ? '#ff9c79' : '#e9d6a8', 'center');
      text(`Rewards x${pr.reward} · horizontal distance has no effect`, W / 2, y + 68 * S, 10, '#b5c4bc', 'center');
      const rx = W - 28 * S; let yy = H * .53;
      text(`OPTIONAL CONTRACTS · ${tower.bonusXp} bonus XP`, rx, yy, 12, '#f1d68b', 'right', true); yy += 18 * S;
      if (!tower.stair) {
        for (const c of tower.floorState.contracts) { text(`${c.done ? '✓ ' : ''}${CONTRACT_NAMES[c.kind]} · ${tower.contractProgress(c)}/${c.target}`, rx, yy, 12, c.done ? '#a5dba1' : '#d9cdb4', 'right'); yy += 17 * S; }
        const route = tower.routeProgress();
        text(`${route.done ? '✓ ' : ''}${route.name} · ${route.progress}/${route.target}`, rx, yy, 11, route.done ? '#a5dba1' : '#b6c3cf', 'right'); yy += 15 * S;
        text(`Runes ${tower.floorState.runes.size}/3 · caches ${[...tower.floorState.claimed].filter(id => id.includes('cache')).length}/5`, rx, yy, 11, '#b6c3cf', 'right'); yy += 18 * S;
        text(FLOOR_TRAITS[tower.floorState.trait], rx, yy, 10, '#c4b3d4', 'right'); yy += 20 * S;
      }
      if (tower.guideVisible) {
        const lines = sim.phase === 'intermission' ? ['Rounds start automatically · no objectives required', 'Hold Interact at doors or stairs to unlock', 'Pause → Field Guide: progression and library tips'] : ['Bank XP on death / Exit Match / extraction', 'Inventory → Training: spend attribute points', 'Archive → Wardens’ Gallery: buy hero skills'];
        for (const line of lines) { text(line, rx, yy, 11, '#e1d3b2', 'right'); yy += 17 * S; }
      }
    }
    if (sim.bossMax > 0 && sim.bossAlive > 0) { const bw = Math.min(W * 0.46, 680 * S); const bf = sim.bossTotal / sim.bossMax; this.bossChip = Math.max(bf, (this.bossChip ?? bf) - 0.25 * this.drawDelta);
      drawBossBar(g, W / 2, ('floorState' in sim ? 120 : 44) * S, bw, S, bf, this.bossChip, 'The Masked Eight', sim.crashDone ? null : 0.5, { n: 8, alive: sim.bossAlive }); }
    // round banner
    if (this.roundBanner) { const t = this.roundBanner.t; const al = Math.min(1, t * 3, (3.2 - t) * 2); g.globalAlpha = al; text(this.roundBanner.text, W / 2, H * 0.3, 46, '#e9d9b0', 'center', true); text(this.roundBanner.sub, W / 2, H * 0.3 + 34 * S, 18, '#cfc4a8', 'center'); g.globalAlpha = 1; }
    // toasts
    this.toasts.forEach((t, i) => { const al = Math.min(1, t.t * 4, (3.2 - t.t) * 2); g.globalAlpha = al; text(t.text, W / 2, H * 0.2 + i * 24 * S, 17, t.kind === 'warn' ? '#ff8a6a' : t.kind === 'big' ? '#ffe9a0' : t.kind === 'tier' ? '#ffd23a' : '#e9d9b0', 'center', t.kind === 'big'); g.globalAlpha = 1; });
    let compactPurchase = false;
    if (compactHorde) {
      const tower = sim as HordeTowerSim, prompt = this.prompt, guestBuyer = guest?.nativeCaster;
      const guestPrompt = dt > 0 && guestBuyer && !guestAiming ? tower.guestPrompt : null;
      const offer = prompt ? hordeWallOfferForPrompt(tower, tower.promptId) : null;
      const playerOffer = dt > 0 && !cmd.aim ? offer : null;
      const guestOffer = guestPrompt && guestBuyer ? hordeWallOfferForPrompt(tower, guestPrompt.id, guestBuyer) : null;
      compactPurchase = !!offer;
      if (playerOffer || guestOffer) {
        const reserved = hordePurchaseHudBounds(cv);
        if (ammoBounds) reserved.push(ammoBounds);
        const scale = W / Math.max(1, cv.clientWidth), top = Math.min(H * .18, Math.max(88 * S, 44 * scale));
        const half = split ? Math.floor(W / 2) : W;
        const viewport = { x: 0, y: top, width: half, height: H - top };
        if (playerOffer && prompt) drawAndroidHordePurchase(g, playerOffer, {
          viewport, reserved, scale, cost: prompt.cost, balance: tower.valor, glyph: prompt.glyph,
          hold: tower.promptHold, progress: prompt.hold,
        });
        if (guestOffer && guestPrompt && guestBuyer) drawAndroidHordePurchase(g, guestOffer, {
          viewport: { ...viewport, x: half, width: W - half }, reserved, scale,
          cost: guestPrompt.cost, balance: tower.valorFor(tower.ownerForPlayer(guestBuyer)), glyph: this.guestInteractGlyph,
          hold: guestPrompt.hold, progress: guestBuyer.interactT / INTERACT_HOLD,
        });
      }
    }
    // prompt with hold ring
    if (this.prompt && !compactPurchase) {
      const pr = this.prompt, label = interactionPromptText(pr.text, pr.cost);
      const py = H * .68, lineHeight = 22 * S;
      g.font = font(18);
      const lines = wrappedHudText(g, label, Math.min(W - 104 * S, 830 * S), Infinity);
      const tw = Math.max(0, ...lines.map(line => g.measureText(line).width)), gx = cx - tw / 2 - 26 * S;
      const extraHeight = Math.max(0, lines.length - 1) * lineHeight, firstY = py - extraHeight / 2;
      g.fillStyle = 'rgba(20,12,6,0.78)'; roundRect(g, cx - tw / 2 - 52 * S, firstY - 24 * S, tw + 80 * S, 36 * S + extraHeight, 6 * S); g.fill(); g.strokeStyle = 'rgba(217,178,106,0.7)'; g.lineWidth = 1.2 * S; g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.25)'; g.lineWidth = 3 * S; g.beginPath(); g.arc(gx, py - 6 * S, 13 * S, 0, Math.PI * 2); g.stroke();
      if (pr.hold > 0) { g.strokeStyle = '#e8b45a'; g.beginPath(); g.arc(gx, py - 6 * S, 13 * S, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, pr.hold)); g.stroke(); }
      text(pr.glyph, gx, py - 1 * S, 13, '#fff', 'center', true);
      lines.forEach((line, index) => text(line, cx + 8 * S, firstY + index * lineHeight, 18, pr.afford ? '#e9d9b0' : '#ff8a6a', 'center'));
    }
    // ping marker
    if (p.pingT > 0) { const [sx, sy, vis] = worldToScreen(vp, p.pingX, 2.6, p.pingZ, W, H); if (vis) { const k = 1 + 0.15 * Math.sin(sim.time * 8); g.strokeStyle = '#ff9a3a'; g.lineWidth = 2.5 * S; g.beginPath(); g.moveTo(sx, sy - 14 * S * k); g.lineTo(sx + 10 * S * k, sy); g.lineTo(sx, sy + 14 * S * k); g.lineTo(sx - 10 * S * k, sy); g.closePath(); g.stroke(); } }
    this.drawRadials(W, H, S);
    if (this.debug) text(`${this.fps.toFixed(0)} fps · enemies ${sim.aliveEnemies().length}`, 28 * S, H * 0.5, 12, '#8f8');
  }
}
