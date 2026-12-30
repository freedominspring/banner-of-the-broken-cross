// Procedural canvas ornaments for the in-run HUD (original designs): filigree portrait frame with an arched
// health bar, tiered perfection gauge, gold-trimmed enemy bars, engraved boss plate, glyph chips.
import { FONTS } from './theme';
type G = CanvasRenderingContext2D;
export function perfectModeLabel(seconds: number) {
  return seconds > 0 ? `PERFECT ${Math.min(30, Math.ceil(seconds))}s · +50% kill Valor` : '';
}
export const TIER_COLORS = [
  { core: '#b49a6a', glow: 'rgba(180,154,106,0.0)', name: 'Fair' },
  { core: '#9fd06a', glow: 'rgba(150,220,90,0.55)', name: 'Good' },
  { core: '#6ab8ff', glow: 'rgba(90,170,255,0.7)', name: 'Excellent' },
  { core: '#ffe08a', glow: 'rgba(255,214,110,0.95)', name: 'Perfect' },
];
export function goldGrad(g: G, x0: number, y0: number, x1: number, y1: number) { const gr = g.createLinearGradient(x0, y0, x1, y1); gr.addColorStop(0, '#f8e2a2'); gr.addColorStop(0.35, '#b8863c'); gr.addColorStop(0.6, '#6a4416'); gr.addColorStop(1, '#e8c47a'); return gr; }
/** a filigree scroll (spiral) at x,y */
export function scroll(g: G, x: number, y: number, r: number, a0: number, dir: number, w: number) {
  g.beginPath(); for (let i = 0; i <= 28; i++) { const t = i / 28; const a = a0 + dir * t * Math.PI * 3; const rr = r * (1 - 0.8 * t); const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr; if (i) g.lineTo(px, py); else g.moveTo(px, py); } g.lineWidth = w; g.stroke();
}
export interface PortraitOpts { hp: number; chip: number; stamina: number; res: number; resCol: string; low: boolean; time: number; img?: HTMLImageElement | null; initial: string; hurt: number }
/** top-left cluster: portrait medallion in a filigree ring, health as an arch over it, stamina + resource as slim lower arcs */
export function drawPortraitCluster(g: G, cx: number, cy: number, S: number, o: PortraitOpts) {
  const R = 40 * S, AR = 54 * S, AW = 10 * S; const a0 = Math.PI * 0.82, a1 = Math.PI * 2.18; // arch over the top, from lower-left to lower-right
  g.save();
  // backing disc + shadow
  g.shadowColor = 'rgba(0,0,0,0.8)'; g.shadowBlur = 12 * S; g.fillStyle = '#120a05'; g.beginPath(); g.arc(cx, cy, AR + AW * 0.9, 0, Math.PI * 2); g.globalAlpha = 0.55; g.fill(); g.globalAlpha = 1; g.shadowBlur = 0;
  // health arch: dark channel, chip, fill
  g.lineCap = 'butt'; g.lineWidth = AW; g.strokeStyle = 'rgba(20,6,4,0.9)'; g.beginPath(); g.arc(cx, cy, AR, a0, a1); g.stroke();
  const span = a1 - a0; if (o.chip > o.hp) { g.strokeStyle = '#f0dcae'; g.beginPath(); g.arc(cx, cy, AR, a0 + span * o.hp, a0 + span * o.chip); g.stroke(); }
  const hg = g.createLinearGradient(cx - AR, cy - AR, cx + AR, cy + AR); hg.addColorStop(0, o.low ? '#ff5a3a' : '#d8402a'); hg.addColorStop(1, o.low ? '#a01408' : '#7a140c');
  g.strokeStyle = hg; g.beginPath(); g.arc(cx, cy, AR, a0, a0 + span * Math.max(0, o.hp)); g.stroke();
  if (o.low) { g.strokeStyle = `rgba(255,80,40,${0.25 + 0.25 * Math.sin(o.time * 7)})`; g.lineWidth = AW + 6 * S; g.beginPath(); g.arc(cx, cy, AR, a0, a0 + span * o.hp); g.stroke(); }
  // filigree trim: outer + inner gold rims with ticks, scroll terminals
  const gold = goldGrad(g, cx - AR, cy - AR, cx + AR, cy + AR); g.strokeStyle = gold;
  g.lineWidth = 2.2 * S; g.beginPath(); g.arc(cx, cy, AR + AW / 2 + 1.5 * S, a0 - 0.05, a1 + 0.05); g.stroke(); g.beginPath(); g.arc(cx, cy, AR - AW / 2 - 1.5 * S, a0 - 0.05, a1 + 0.05); g.stroke();
  for (let i = 1; i < 10; i++) { const a = a0 + span * i / 10; const c = Math.cos(a), s = Math.sin(a); g.lineWidth = 1.2 * S; g.beginPath(); g.moveTo(cx + c * (AR + AW / 2 + 1.5 * S), cy + s * (AR + AW / 2 + 1.5 * S)); g.lineTo(cx + c * (AR + AW / 2 + 5 * S), cy + s * (AR + AW / 2 + 5 * S)); g.stroke(); }
  for (const [a, dir] of [[a0, -1], [a1, 1]] as const) { const c = Math.cos(a), s = Math.sin(a); const ex = cx + c * AR, ey = cy + s * AR; g.lineWidth = 2 * S; scroll(g, ex + c * 2 * S - dir * s * 6 * S, ey + s * 2 * S + dir * c * 6 * S, 7 * S, a + (dir > 0 ? Math.PI / 2 : -Math.PI / 2), dir, 2 * S); }
  // crown leaf at the apex
  g.fillStyle = gold; g.beginPath(); const ty = cy - AR - AW / 2 - 4 * S; g.moveTo(cx, ty - 9 * S); g.quadraticCurveTo(cx + 7 * S, ty - 2 * S, cx, ty + 3 * S); g.quadraticCurveTo(cx - 7 * S, ty - 2 * S, cx, ty - 9 * S); g.fill(); g.strokeStyle = '#2a1806'; g.lineWidth = 1 * S; g.stroke();
  // lower arcs: stamina (left) and resource (right) under the portrait
  const LR = R + 8 * S; g.lineWidth = 4 * S; g.lineCap = 'round';
  g.strokeStyle = 'rgba(0,0,0,0.7)'; g.beginPath(); g.arc(cx, cy, LR, Math.PI * 0.55, Math.PI * 0.95); g.stroke(); g.beginPath(); g.arc(cx, cy, LR, Math.PI * 0.05, Math.PI * 0.45); g.stroke();
  g.strokeStyle = '#d8c070'; g.beginPath(); g.arc(cx, cy, LR, Math.PI * 0.95 - Math.PI * 0.4 * o.stamina, Math.PI * 0.95); g.stroke();
  g.strokeStyle = o.resCol; g.beginPath(); g.arc(cx, cy, LR, Math.PI * 0.05, Math.PI * 0.05 + Math.PI * 0.4 * o.res); g.stroke();
  // portrait medallion
  g.save(); g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.clip();
  const bg = g.createRadialGradient(cx, cy - R * 0.3, 2, cx, cy, R); bg.addColorStop(0, '#5a3418'); bg.addColorStop(1, '#140a04'); g.fillStyle = bg; g.fillRect(cx - R, cy - R, R * 2, R * 2);
  if (o.img && o.img.complete && o.img.naturalWidth) g.drawImage(o.img, 0, 0, o.img.naturalWidth, o.img.naturalHeight, cx - R * 1.05, cy - R * 0.95, R * 2.1, R * 2.1);
  else { g.fillStyle = '#e8d6a8'; g.font = `${Math.round(46 * S)}px ${FONTS.black}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(o.initial, cx, cy + 3 * S); g.textBaseline = 'alphabetic'; }
  if (o.hurt > 0) { g.fillStyle = `rgba(160,10,0,${0.5 * o.hurt})`; g.fillRect(cx - R, cy - R, R * 2, R * 2); }
  g.restore();
  g.strokeStyle = gold; g.lineWidth = 3.5 * S; g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.stroke(); g.strokeStyle = '#1a0e05'; g.lineWidth = 1 * S; g.beginPath(); g.arc(cx, cy, R - 2.5 * S, 0, Math.PI * 2); g.stroke();
  for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + i * Math.PI / 2; g.fillStyle = gold; g.beginPath(); g.arc(cx + Math.cos(a) * R, cy + Math.sin(a) * R, 3 * S, 0, Math.PI * 2); g.fill(); }
  g.restore();
}
/** vertical perfection gauge that glows through its tiers; pulse (0..1) on tier change, steady shimmer at Perfect */
export function drawPerfection(g: G, x: number, y: number, h: number, S: number, fill: number, tier: number, pulse: number, time: number, marks: number[], label?: [number, number]) {
  const w = 12 * S; const tc = TIER_COLORS[tier] ?? TIER_COLORS[0];
  g.save();
  g.fillStyle = 'rgba(14,8,4,0.85)'; roundRect(g, x - w / 2, y, w, h, w / 2); g.fill();
  const glowAmt = (tier > 0 ? 0.5 + 0.5 * pulse : 0) + (tier === 3 ? 0.35 + 0.25 * Math.sin(time * 5) : 0);
  if (glowAmt > 0) { g.shadowColor = tc.glow; g.shadowBlur = (10 + 18 * glowAmt) * S; }
  const fh = h * Math.min(1, fill); const lg = g.createLinearGradient(0, y + h, 0, y); lg.addColorStop(0, '#5a3a18'); lg.addColorStop(0.5, tc.core); lg.addColorStop(1, '#fff6d8');
  g.fillStyle = lg; roundRect(g, x - w / 2 + 2 * S, y + h - fh, w - 4 * S, fh, (w - 4 * S) / 2); g.fill(); g.shadowBlur = 0;
  // tier notches + gold trim
  g.strokeStyle = goldGrad(g, x - w, y, x + w, y + h); g.lineWidth = 2 * S; roundRect(g, x - w / 2, y, w, h, w / 2); g.stroke();
  for (const m of marks) { const my = y + h - h * m; g.beginPath(); g.moveTo(x - w / 2 - 4 * S, my); g.lineTo(x + w / 2 + 4 * S, my); g.lineWidth = 1.5 * S; g.stroke(); }
  // finial
  g.fillStyle = goldGrad(g, x - 8 * S, y - 12 * S, x + 8 * S, y); g.beginPath(); g.moveTo(x, y - 12 * S); g.lineTo(x + 6 * S, y - 2 * S); g.lineTo(x, y + 2 * S); g.lineTo(x - 6 * S, y - 2 * S); g.closePath(); g.fill();
  // tier name
  const k = 1 + pulse * 0.35; g.font = `700 ${Math.round(14 * S * k)}px ${FONTS.title}`; g.textAlign = 'left';
  const [lx, ly] = label ?? [x + w + 6 * S, y + h - h * Math.min(1, fill) + 5 * S];
  g.fillStyle = 'rgba(0,0,0,0.75)'; g.fillText(tc.name.toUpperCase(), lx + S, ly + S);
  if (tier > 0) { g.shadowColor = tc.glow; g.shadowBlur = 10 * S * (0.6 + pulse); } g.fillStyle = tc.core; g.fillText(tc.name.toUpperCase(), lx, ly);
  g.restore();
}
export function roundRect(g: G, x: number, y: number, w: number, h: number, r: number) { r = Math.min(r, w / 2, h / 2); g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
/** thin dark enemy bar with gold trim */
export function drawEnemyBar(g: G, x: number, y: number, w: number, S: number, f: number, chip: number, elite: boolean) {
  const h = (elite ? 5 : 3.5) * S; g.fillStyle = 'rgba(8,4,2,0.85)'; g.fillRect(x - 1 * S, y - 1 * S, w + 2 * S, h + 2 * S);
  if (chip > f) { g.fillStyle = 'rgba(240,220,170,0.85)'; g.fillRect(x + w * f, y, w * (chip - f), h); }
  g.fillStyle = elite ? '#d0902a' : '#a8241c'; g.fillRect(x, y, w * Math.max(0, f), h);
  g.strokeStyle = elite ? '#f0cf86' : 'rgba(200,160,90,0.85)'; g.lineWidth = 1 * S; g.strokeRect(x - 1 * S, y - 1 * S, w + 2 * S, h + 2 * S);
  if (elite) { g.fillStyle = '#f0cf86'; for (const sx of [x - 3 * S, x + w + 3 * S]) { g.beginPath(); g.moveTo(sx, y - 2 * S); g.lineTo(sx + (sx < x ? -3 : 3) * S, y + h / 2); g.lineTo(sx, y + h + 2 * S); g.fill(); } }
}
/** engraved boss plate: bronze bevel, filigree end caps, serif name, 50% marker, pips */
export function drawBossBar(g: G, cx: number, y: number, w: number, S: number, f: number, chip: number, name: string, marker: number | null, pips: { n: number; alive: number } | null) {
  const h = 14 * S, x = cx - w / 2; g.save();
  // plate
  const plate = g.createLinearGradient(0, y - 8 * S, 0, y + h + 8 * S); plate.addColorStop(0, '#5a3c1a'); plate.addColorStop(0.5, '#2a1a0a'); plate.addColorStop(1, '#4a3014');
  g.fillStyle = plate; roundRect(g, x - 18 * S, y - 7 * S, w + 36 * S, h + 14 * S, 6 * S); g.fill(); g.strokeStyle = goldGrad(g, x, y - 8 * S, x + w, y + h + 8 * S); g.lineWidth = 2 * S; g.stroke();
  // engraved channel
  g.fillStyle = '#0c0603'; g.fillRect(x, y, w, h); g.strokeStyle = 'rgba(255,230,170,0.25)'; g.lineWidth = 1 * S; g.beginPath(); g.moveTo(x, y + h + 0.5 * S); g.lineTo(x + w, y + h + 0.5 * S); g.stroke();
  if (chip > f) { g.fillStyle = '#e8d2a0'; g.fillRect(x + w * f, y + 2 * S, w * (chip - f), h - 4 * S); }
  const fg = g.createLinearGradient(0, y, 0, y + h); fg.addColorStop(0, '#d8402a'); fg.addColorStop(0.5, '#8a1410'); fg.addColorStop(1, '#4a0806'); g.fillStyle = fg; g.fillRect(x, y + 2 * S, w * Math.max(0, f), h - 4 * S);
  // incised hatch for the engraved look
  g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 1 * S; for (let hx = x; hx < x + w * f; hx += 6 * S) { g.beginPath(); g.moveTo(hx, y + h - 2 * S); g.lineTo(hx + 4 * S, y + 2 * S); g.stroke(); }
  if (marker !== null) { g.fillStyle = '#ffd88a'; const mx = x + w * marker; g.beginPath(); g.moveTo(mx, y - 6 * S); g.lineTo(mx + 4 * S, y - 1 * S); g.lineTo(mx, y + h + 6 * S); g.lineTo(mx - 4 * S, y - 1 * S); g.closePath(); g.fill(); }
  // end caps: scrolls
  g.strokeStyle = goldGrad(g, x - 30 * S, y, x + w + 30 * S, y + h); for (const [ex, dir] of [[x - 18 * S, -1], [x + w + 18 * S, 1]] as const) { scroll(g, ex + dir * 6 * S, y + h / 2, 8 * S, dir > 0 ? Math.PI : 0, dir, 2.2 * S); }
  // name
  g.font = `700 ${Math.round(18 * S)}px ${FONTS.title}`; g.textAlign = 'center'; g.fillStyle = '#120802'; g.fillText(name, cx + 1.5 * S, y - 12 * S + 1.5 * S);
  const ng = g.createLinearGradient(0, y - 30 * S, 0, y - 10 * S); ng.addColorStop(0, '#fff1c4'); ng.addColorStop(0.6, '#d9b26a'); ng.addColorStop(1, '#8a5a22'); g.fillStyle = ng; g.fillText(name, cx, y - 12 * S);
  if (pips) for (let i = 0; i < pips.n; i++) { const px = x + w * (i + 0.5) / pips.n, py = y + h + 14 * S; g.fillStyle = i < pips.alive ? '#e8d6a8' : '#2a1a0a'; g.strokeStyle = '#8a6a32'; g.lineWidth = 1 * S; g.beginPath(); g.moveTo(px, py - 5 * S); g.lineTo(px + 4 * S, py); g.lineTo(px, py + 5 * S); g.lineTo(px - 4 * S, py); g.closePath(); g.fill(); g.stroke(); }
  g.restore();
}
/** a key/button glyph chip (keyboard: rounded rect, pad face buttons: circles) */
export function glyphChip(g: G, x: number, y: number, label: string, S: number, round = false): number {
  g.save(); g.font = `700 ${Math.round(12 * S)}px ${FONTS.body}`; const tw = g.measureText(label).width; const w = Math.max(20 * S, tw + 10 * S), h = 20 * S;
  const gr = g.createLinearGradient(0, y - h / 2, 0, y + h / 2); gr.addColorStop(0, '#f2dfb0'); gr.addColorStop(1, '#a8824a'); g.fillStyle = gr;
  if (round || /^[ABXY✕○□△]$/.test(label)) { g.beginPath(); g.arc(x + h / 2, y, h / 2, 0, Math.PI * 2); g.fill(); g.fillStyle = '#2a1406'; g.textAlign = 'center'; g.fillText(label, x + h / 2, y + 4 * S); g.restore(); return h; }
  roundRect(g, x, y - h / 2, w, h, 4 * S); g.fill(); g.strokeStyle = '#3a2008'; g.lineWidth = 1 * S; g.stroke(); g.fillStyle = '#2a1406'; g.textAlign = 'center'; g.fillText(label, x + w / 2, y + 4 * S); g.restore(); return w;
}
