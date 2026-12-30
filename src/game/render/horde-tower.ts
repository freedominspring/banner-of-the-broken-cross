import type { MeshBuilder } from '../../engine/render/mesh';
import type { Arena, Interactable } from '../map';
import { floorDesign, floorOffer } from '../horde-floor-content';
import { roomHazardPhase } from '../horde-floor-layout';
import { towerStairGateClosed } from '../horde-tower-map';
import type { HordeTowerSim } from '../horde-tower';
import type { HordeWallDisplay } from '../horde-prices';
import { hordePurchaseIcon, hordeSignMount } from '../horde-wall-signs';
import { buildHordePurchaseSign, drawHordePurchaseIcon } from './horde-wall-signs';
import { FIREARM_STATION_REF } from '../horde-firearm-upgrade';
import { fieldPerkForRef, INACTIVE_FIREARM_BENCH } from '../horde-field-perks';

export function towerStairMesh(m: MeshBuilder, a: Arena) {
  const up = a.hordeStair!.to > a.hordeStair!.from, stone = [.36, .34, .43], brass = [.7, .52, .25];
  m.floor(-3, 0, 3, 2, up ? 0 : 12, stone, 7);
  m.floor(-3, 30, 3, 34, up ? 12 : 0, stone, 7);
  for (let i = 0; i < 56; i++) {
    const z = 2 + i * .5, y = up ? (i + 1) * 12 / 56 : (56 - i) * 12 / 56;
    m.box(-3, -.2, z, 3, y + .015, z + .5, stone, 7);
    m.box(-3, y + .02, z, 3, y + .045, z + .06, brass, 4);
    for (const x of [-3, 3]) {
      m.box(x - .1, y, z, x + .1, y + 1.25, z + .12, brass, 4);
      m.box(x - .12, y + 1.2, z, x + .12, y + 1.3, z + .5, brass, 4);
    }
  }
  for (const x of [-5, 5]) for (let z = 0; z <= 32; z += 8) {
    const y = a.terrainHeight!(x, z);
    m.box(x - .6, -20, z - .6, x + .6, 25, z + .6, [.22, .2, .29], 3);
    m.box(x - .8, y + 2.5, z - .8, x + .8, y + 2.7, z + .8, [.55, .4, .8], 9);
  }
  m.box(-5, -22, -2, 5, -20, 36, [.1, .08, .14], 1);
}

export function towerFloorDressing(m: MeshBuilder, a: Arena, dynamic = false) {
  const f = a.hordeFloor ?? 0, design = floorDesign(f), c = design.accent, gold = [.78, .58, .24];
  if (dynamic) for (const it of a.interactables.filter(i => i.kind === 'tower')) {
    const { x, z } = it;
    if (it.ref === 'up' || it.ref === 'down') {
      for (const side of [-1, 1]) m.box(x + side * 1.5 - .15, 0, z - .3, x + side * 1.5 + .15, 3.7, z + .3, gold, 4);
      m.box(x - 1.7, 3.6, z - .3, x + 1.7, 4, z + .3, gold, 4);
      for (let i = 0; i < 6; i++) m.box(x - 1.2, 0, z + .3 + i * .22, x + 1.2, .08 + i * .12, z + .5 + i * .22, [.45, .4, .37], 7);
      const y = it.ref === 'up' ? 2.2 : 1.4;
      m.box(x - .13, y, z - .4, x + .13, y + .9, z - .3, [.9, .7, .25], 9);
      const tip = it.ref === 'up' ? y + .8 : y;
      m.box(x - .45, tip, z - .4, x + .45, tip + .18, z - .3, [.9, .7, .25], 9);
    } else if (it.ref === 'cache' || it.ref === 'sealed') {
      m.box(x - .75, 0, z - .45, x + .75, .8, z + .45, [.25, .14, .08], 2);
      if (it.active === false) m.box(x - .8, .7, z + .35, x + .8, 1.5, z + .5, [.4, .3, .16], 4);
      else m.box(x - .8, .7, z - .5, x + .8, .85, z + .5, gold, 4);
      m.box(x - .12, .3, z - .51, x + .12, .6, z - .47, it.active === false ? [.15, .13, .12] : c, it.active === false ? 1 : 9);
    } else if (it.ref === 'rune') {
      m.box(x - .3, 0, z - .3, x + .3, 1.8, z + .3, [.3, .3, .35], 7);
      m.box(x - .16, 1.2, z - .33, x + .16, 1.6, z + .33, it.active === false ? [.3, .3, .35] : c, it.active === false ? 7 : 9);
    } else if (it.ref === 'vendor') {
      m.box(x - 1, 0, z - .5, x + 1, .9, z + .5, [.3, .2, .12], 2);
      m.box(x - .4, .9, z - .3, x + .4, 1.5, z + .3, gold, 4);
    } else if (it.ref === 'room-secret') {
      // A readable architectural seal, not another actor/NPC placeholder.
      m.box(x - .65, .1, z - .25, x + .65, .3, z + .25, gold, 4);
      const strokes = f + 5;
      for (let k = 0; k < strokes; k++) m.box(x - .5 + k / strokes, .32, z - .18, x - .45 + k / strokes, .34, z + .18, it.active === false ? [.2, .2, .2] : c, 9);
    } else if (it.ref?.startsWith('offer:')) {
      const offer = floorOffer(f, it.ref)!;
      m.box(x - .8, 0, z - .45, x + .8, .8, z + .45, [.3, .2, .12], 2);
      if (offer.kind === 'lesson') {
        m.box(x - .45, .85, z - .25, x + .45, 1.05, z + .25, gold, 4);
        m.box(x - .08, 1.05, z - .22, x + .08, 1.5, z + .22, it.active === false ? [.25, .25, .25] : c, 9);
      } else {
        const width = offer.slot === 'body' ? .65 : offer.slot === 'feet' ? .4 : .3;
        m.box(x - width, .85, z - .18, x + width, offer.slot === 'body' ? 1.7 : 1.25, z + .18, it.active === false ? [.25, .25, .25] : c, 4);
      }
    }
  }
  const pricedKinds = ['rack', 'catalogue', 'font', 'lamp', 'trap', 'scouting', 'witness_desk'];
  const panelAnchors: Interactable[] = [...a.interactables.filter(i => pricedKinds.includes(i.kind) || i.ref === 'up' || i.ref === 'down' || i.ref === 'stock'
    || i.ref === FIREARM_STATION_REF || i.ref === INACTIVE_FIREARM_BENCH || fieldPerkForRef(i.ref) || i.ref?.startsWith('offer:')),
    ...a.doors.flatMap((d, index): Interactable[] => d.auto ? [] : [{ id: `door_${index}`, kind: 'door', ref: String(index), zone: d.zones[0], radius: 3,
      x: (d.rect[0] + d.rect[2]) / 2, z: (d.rect[1] + d.rect[3]) / 2 }])];
  if (!dynamic) for (const purchase of panelAnchors) {
    const icon = hordePurchaseIcon(purchase, f);
    if (icon) buildHordePurchaseSign(m, hordeSignMount(a, purchase), icon, c);
  }
  // Non-colliding elevated architecture leaves combat/navigation lanes clear.
  if (!dynamic && f) for (const z of a.zones ?? []) {
    const [x0, z0, x1, z1] = z.rect;
    for (const x of [x0 + 1, x1 - 1]) {
      m.box(x - .12, 6, z0 + 1, x + .12, 6.25, z1 - 1, c, 9);
      for (let zz = z0 + 2; zz < z1 - 1; zz += 6) m.box(x - .25, 4.8, zz - .25, x + .25, 6.8, zz + .25, c, f < 0 ? 8 : 9);
    }
    const x = (x0 + x1) / 2, zz = (z0 + z1) / 2;
    // Recognizable overhead silhouettes distinct even with colors disabled.
    switch (design.shape) {
      case 'cross': m.box(x - 5, 7, zz - .2, x + 5, 7.3, zz + .2, c, 4); m.box(x - .2, 7, zz - 5, x + .2, 7.3, zz + 5, c, 4); break;
      case 'basins': for (const dx of [-4, 4]) m.box(x + dx - .18, 5, zz - 3, x + dx + .18, 8, zz + 3, c, 8); break;
      case 'alcoves': for (let k = -3; k <= 3; k += 2) m.box(x + k, 6 + Math.abs(k) * .3, zz - 5, x + k + .4, 7.5 + Math.abs(k) * .3, zz + 5, c, 2); break;
      case 'buttresses': for (const dx of [-5, 5]) m.box(x + dx - .6, 4, zz - .6, x + dx + .6, 8.5, zz + .6, c, 1); break;
      case 'cloister': m.box(x - 6, 7.5, zz - 4, x + 6, 8, zz - 3.7, c, 7); m.box(x - 6, 7.5, zz + 3.7, x + 6, 8, zz + 4, c, 7); break;
      case 'orbits': for (let k = 0; k < 12; k++) { const angle = k * Math.PI / 6; m.box(x + Math.cos(angle) * 4 - .2, 6.2, zz + Math.sin(angle) * 4 - .2, x + Math.cos(angle) * 4 + .2, 6.6, zz + Math.sin(angle) * 4 + .2, c, 4); } break;
      case 'baffles': for (let k = -4; k <= 4; k += 2) m.box(x - 4, 6.5 + k * .1, zz + k, x + 4, 6.7 + k * .1, zz + k + .15, c, 7); break;
      case 'radial': for (let k = -3; k <= 3; k++) m.box(x + k - .12, 6.2 + (3 - Math.abs(k)) * .6, zz - 3 + Math.abs(k), x + k + .12, 6.5 + (3 - Math.abs(k)) * .6, zz + 3 - Math.abs(k), c, 4); break;
    }
  }
}

/** Replaces the old per-round bars in world-mesh's Horde dynamic branch.
 * Caller translates this local mesh to its arena's world elevation as before. */
export function towerStairFrames(m: MeshBuilder, a: Arena, activeX = 0) {
  for (const [x, direction] of [[8, 'up'], [-8, 'down']] as const) {
    for (const edge of [x - 3, x + 3]) m.box(edge - .12, 0, -26.2, edge + .12, 4, -25.8, [.62, .48, .24], 4);
    m.box(x - 3, 3.8, -26.2, x + 3, 4.1, -25.8, [.62, .48, .24], 4);
    if (x !== activeX && towerStairGateClosed(a, direction)) m.box(x - 3, 0, -26.2, x + 3, 3.8, -26, [.36, .34, .32], 1);
  }
}
export function towerFloorHazards(m: MeshBuilder, a: Arena, time: number) {
  for (const h of a.hordeHazards ?? []) {
    const phase = roomHazardPhase(h, time), c = phase === 'active' ? [1, .22, .12] : phase === 'warning' ? [1, .75, .2] : floorDesign(a.hordeFloor!).accent;
    m.floor(h.x - h.radius, h.z - h.radius, h.x + h.radius, h.z + h.radius, .025, c, phase === 'idle' ? 4 : 9);
    if (phase === 'active') for (let k = -1; k <= 1; k++) m.box(h.x + k * .5 - .08, .04, h.z - .08, h.x + k * .5 + .08, .4 + .3 * (1 + Math.sin(time * 5 + k)), h.z + .08, c, 9);
  }
}

export type HordeDisplayProjection = (x: number, y: number, z: number) => { x: number; y: number; visible?: boolean } | null;
type DisplayRect = { x: number; y: number; width: number; height: number };
type WallPanel = {
  width: number; height: number; title: string[]; description: string[]; status: string[];
  titleHeight: number; priceHeight: number; iconSize: number; titleFont: string; priceFont: string;
};
const priceInks = {
  available: { edge: '#e2b567', text: '#ffdf99', band: '#3f2d17' },
  unaffordable: { edge: '#d88171', text: '#ffc1ae', band: '#461f21' },
  owned: { edge: '#81b99c', text: '#b7eecd', band: '#1b372d' },
  locked: { edge: '#a68fa7', text: '#dec5dd', band: '#332539' },
  full: { edge: '#a68fa7', text: '#dec5dd', band: '#332539' },
  cooldown: { edge: '#9d9fc6', text: '#d9dcf6', band: '#2b2d47' },
} as const;
const bodyFont = '13px sans-serif', bodyLineHeight = 17, pad = 9;

function wrapWallText(ctx: CanvasRenderingContext2D, text: string, width: number) {
  const lines: string[] = [];
  let line = '';
  for (const word of text.trim().split(/\s+/)) {
    const next = line ? line + ' ' + word : word;
    if (line && ctx.measureText(next).width > width) { lines.push(line); line = word; }
    else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

function wallPanel(ctx: CanvasRenderingContext2D, display: HordeWallDisplay, width: number, compact: boolean, maxHeight: number): WallPanel {
  const titleFont = compact ? '600 13px sans-serif' : '700 16px sans-serif';
  const priceFont = compact ? '800 20px sans-serif' : '800 28px sans-serif';
  const iconSize = compact ? 30 : 50;
  const priceHeight = compact ? 29 : 39;
  const titleWidth = Math.max(1, width - iconSize - 3 * pad);
  ctx.save();
  ctx.font = titleFont;
  const title = wrapWallText(ctx, display.name, titleWidth);
  if (title.length > 2) title.splice(1, title.length - 1, title.slice(1).join(' '));
  const titleHeight = Math.max(iconSize + 2 * pad, title.length * bodyLineHeight + 2 * pad);
  ctx.font = bodyFont;
  const bodyWidth = Math.max(1, width - 2 * pad);
  const status = compact && display.status ? [display.status] : wrapWallText(ctx, display.status, bodyWidth);
  const description = compact ? [] : wrapWallText(ctx, display.description, bodyWidth);
  const available = Math.max(0, Math.floor((maxHeight - titleHeight - priceHeight - 2 * pad) / bodyLineHeight) - status.length);
  if (description.length > available) {
    description.splice(available);
    if (description.length) description[description.length - 1] += '…';
  }
  ctx.restore();
  const height = titleHeight + priceHeight + (description.length + status.length) * bodyLineHeight + 2 * pad;
  return { width, height, title, description, status, titleHeight, priceHeight, iconSize, titleFont, priceFont };
}

function drawWallPanel(ctx: CanvasRenderingContext2D, display: HordeWallDisplay, panel: WallPanel, rect: DisplayRect, scale: number) {
  const { width, height, title, description, status, titleHeight, priceHeight, iconSize, titleFont, priceFont } = panel;
  const ink = priceInks[display.state];
  ctx.save();
  ctx.translate(rect.x, rect.y);
  ctx.scale(scale, scale);
  ctx.fillStyle = 'rgba(19,16,23,.96)';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = ink.edge;
  ctx.strokeRect(.5, .5, width - 1, height - 1);
  drawHordePurchaseIcon(ctx, display.icon, pad + iconSize / 2, titleHeight / 2, iconSize / 2);
  const titleX = iconSize + 2 * pad;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = titleFont;
  ctx.fillStyle = '#fff1dc';
  title.forEach((line, i) => ctx.fillText(line, titleX, titleHeight / 2 + (i - (title.length - 1) / 2) * bodyLineHeight, width - titleX - pad));

  ctx.fillStyle = ink.band;
  ctx.fillRect(pad, titleHeight, width - 2 * pad, priceHeight);
  ctx.textAlign = 'center';
  ctx.font = priceFont;
  ctx.fillStyle = ink.text;
  ctx.fillText(display.price, width / 2, titleHeight + priceHeight / 2 + 1, width - 4 * pad);

  ctx.textAlign = 'left';
  ctx.font = bodyFont;
  let y = titleHeight + priceHeight + pad + bodyLineHeight / 2;
  ctx.fillStyle = '#e2dfeb';
  for (const line of description) { ctx.fillText(line, pad, y, width - 2 * pad); y += bodyLineHeight; }
  ctx.fillStyle = ink.text;
  for (const line of status) { ctx.fillText(line, pad, y, width - 2 * pad); y += bodyLineHeight; }
  ctx.restore();
}

function placeWallPanel(point: { x: number; y: number }, width: number, height: number, gap: number, occupied: DisplayRect[], viewport?: DisplayRect) {
  const fits = (rect: DisplayRect) => !occupied.some(other =>
    rect.x < other.x + other.width + gap && rect.x + rect.width + gap > other.x
      && rect.y < other.y + other.height + gap && rect.y + rect.height + gap > other.y);
  const limit = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
  const cx = point.x - width / 2, above = point.y - height - gap;
  const candidates: [number, number][] = [[cx, above], [cx, point.y + gap]];
  for (const other of occupied) candidates.push(
    [other.x - width - gap, above], [other.x + other.width + gap, above],
    [cx, other.y - height - gap], [cx, other.y + other.height + gap]);
  for (let [x, y] of candidates) {
    if (viewport) {
      x = limit(x, viewport.x + gap, viewport.x + viewport.width - width - gap);
      y = limit(y, viewport.y + gap, viewport.y + viewport.height - height - gap);
    }
    const rect = { x, y, width, height };
    if (fits(rect)) return rect;
  }
}

function drawWallAnchor(ctx: CanvasRenderingContext2D, point: { x: number; y: number }, rect: DisplayRect, color: string, scale: number) {
  const x = Math.max(rect.x, Math.min(point.x, rect.x + rect.width));
  const y = Math.max(rect.y, Math.min(point.y, rect.y + rect.height));
  if (x === point.x && y === point.y) return;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = scale;
  ctx.beginPath();
  ctx.moveTo(point.x, point.y);
  ctx.lineTo(x, y);
  ctx.stroke();
  ctx.restore();
}

/** Call once per viewport with that viewport's world-space camera projection. */
export function drawHordeWallDisplays(ctx: CanvasRenderingContext2D, sim: HordeTowerSim, project: HordeDisplayProjection,
  options: { origin?: { x: number; y: number; z: number }; buyer?: import('../types').Player; maxDistance?: number; width?: number; scale?: number; viewport?: DisplayRect; reserved?: readonly DisplayRect[] } = {}) {
  const origin = options.origin ?? sim.playerTf, scale = options.scale ?? 1, gap = 5 * scale;
  const viewport = options.viewport ?? (ctx.canvas ? { x: 0, y: 0, width: ctx.canvas.width, height: ctx.canvas.height } : undefined);
  const maxWidth = (viewport?.width ?? Infinity) - 2 * gap;
  const maxHeight = (viewport?.height ?? Infinity) - 2 * gap;
  if (maxWidth < 75 * scale || maxHeight < 100 * scale) return;
  const width = Math.min(maxWidth, Math.max(155 * scale, options.width ?? 310 * scale));
  const prompt = options.buyer && options.buyer !== sim.player ? sim.guestPrompt?.id : sim.promptId;
  const visible = sim.wallDisplays(options.buyer).flatMap(display => {
    const distance = Math.hypot(display.x - origin.x, display.y - origin.y, display.z - origin.z);
    if (distance > (options.maxDistance ?? 7)) return [];
    const point = project(display.x, display.y, display.z);
    return point && point.visible!==false ? [{display,point,distance}] : [];
  }).sort((a, b) => Number(b.display.id === prompt) - Number(a.display.id === prompt) || a.distance - b.distance);
  const occupied = [...options.reserved ?? []];
  for (const [index, { display, point }] of visible.entries()) {
    const compactOnly = index > 0 || width < 140 * scale;
    for (const compact of compactOnly ? [true] : [false, true]) {
      const w = compact ? Math.min(width, 185 * scale) : width;
      const panel = wallPanel(ctx, display, w / scale, compact, maxHeight / scale);
      const rect = placeWallPanel(point, w, panel.height * scale, gap, occupied, viewport);
      if (!rect || rect.height > maxHeight) continue;
      occupied.push(rect);
      drawWallAnchor(ctx, point, rect, priceInks[display.state].edge, scale);
      drawWallPanel(ctx, display, panel, rect, scale);
      break;
    }
  }
}
export function drawHordeWallDisplay(ctx: CanvasRenderingContext2D, display: HordeWallDisplay, x: number, y: number, width = 310, scale = 1) {
  const panel = wallPanel(ctx, display, width / scale, false, Infinity);
  const height = panel.height * scale;
  drawWallPanel(ctx, display, panel, { x: x - width / 2, y: y - height, width, height }, scale);
}

const compactValor = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

function androidPurchaseSpot(viewport: DisplayRect, reserved: readonly DisplayRect[], width: number, height: number, gap: number) {
  const left = viewport.x + gap, right = viewport.x + viewport.width - width - gap;
  const edge = viewport.y + viewport.height;
  const top = viewport.y + gap, bottom = edge - height - gap;
  if (left > right || top > bottom) return;
  const center = (left + right) / 2;
  const rows = [...new Set([bottom, top, ...reserved.flatMap(r => [r.y - height - gap, r.y + r.height + gap])])]
    .filter(y => y >= top && y <= bottom);
  // A cluster can cover the exact edge while leaving a gap beside its first or
  // last row. Search those gaps while keeping the middle of the view clear.
  const low = rows.filter(y => y >= edge * .71).sort((a, b) => b - a);
  const high = rows.filter(y => y + height <= edge * .42).sort((a, b) => a - b);
  for (const y of [...low, ...high]) {
    const blockers = reserved.filter(r => y < r.y + r.height + gap && y + height + gap > r.y);
    const columns = [center, left, right, ...blockers.flatMap(r => [r.x - width - gap, r.x + r.width + gap])];
    columns.sort((a, b) => Math.abs(a - center) - Math.abs(b - center));
    for (const x of columns) {
      if (x >= left && x <= right && blockers.every(r => x >= r.x + r.width + gap || x + width + gap <= r.x)) return { x, y, width, height };
    }
  }
}

function beginAndroidPurchaseCard(ctx: CanvasRenderingContext2D, rect: DisplayRect, scale: number, edge: string) {
  ctx.translate(rect.x, rect.y); ctx.scale(scale, scale);
  const width = rect.width / scale, height = rect.height / scale;
  ctx.fillStyle = 'rgba(19,16,23,.86)'; ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = edge; ctx.strokeRect(.5, .5, width - 1, height - 1);
  ctx.textBaseline = 'middle';
}

function drawPurchaseProgress(ctx: CanvasRenderingContext2D, width: number, height: number, progress: number, color: string) {
  if (progress <= 0) return;
  ctx.fillStyle = color; ctx.fillRect(1, height - 3, (width - 2) * Math.min(1, progress), 2);
}

/** Android uses a single interaction card in a viewport edge slot. Render in
 * CSS-sized units so high-density screens retain the same footprint and price size. */
export function drawAndroidHordePurchase(ctx: CanvasRenderingContext2D, display: HordeWallDisplay, options: {
  viewport: DisplayRect; reserved: readonly DisplayRect[]; scale: number; cost: number; balance: number;
  glyph: string; hold: boolean; progress: number;
}): DisplayRect | undefined {
  const { viewport, reserved, scale, cost, balance, glyph, hold, progress } = options;
  const state = hold || display.state === 'available' ? cost > balance ? 'unaffordable' : 'available' : display.state;
  // A co-op stair contribution can cost less than the quoted full unlock price.
  const price = cost > 0 ? `${compactValor.format(cost)} Valor` : state === 'available' ? 'Free' : display.price === 'Inactive' ? display.price : '';
  const action = `${hold ? 'Hold' : 'Tap'} ${glyph.replace(/^(?:hold|tap|press)\s+/i, '')}`;
  const detail = state === 'available' ? action : state === 'unaffordable' ? `Need ${compactValor.format(cost - balance)} more Valor` : display.status;
  const perk = display.icon.key.startsWith('tower:field-perk:') && state === 'available'
    ? display.description.split(' for this run.', 1)[0] : '';
  const ink = priceInks[state], inset = 7, icon = 24, titleFont = '700 14px sans-serif', priceFont = '800 20px sans-serif', detailFont = '600 12px sans-serif';
  const maxWidth = Math.min(246, viewport.width / scale - 12);
  const widths = maxWidth >= 142 ? new Set([maxWidth, Math.min(190, maxWidth), 142]) : [];
  ctx.save();
  for (const width of widths) {
    const content = width - 2 * inset, titleSpace = content - icon - inset;
    ctx.font = titleFont;
    const title = wrapWallText(ctx, display.name, titleSpace);
    if (title.length > 2) title.splice(1, title.length - 1, title.slice(1).join(' '));
    const titleHeight = Math.max(icon, title.length * 15);
    ctx.font = priceFont;
    const priceWidth = ctx.measureText(price).width;
    ctx.font = detailFont;
    const detailBeside = !price || priceWidth + ctx.measureText(detail).width + inset <= content;
    const detailHeight = detailBeside ? 0 : 15;
    const perkHeight = perk && ctx.measureText(perk).width <= content ? 14 : 0;
    const priceRow = price ? 24 : 17;
    const height = 2 * inset + titleHeight + priceRow + detailHeight + perkHeight;
    const rect = androidPurchaseSpot(viewport, reserved, width * scale, height * scale, 6 * scale);
    if (!rect) continue;
    beginAndroidPurchaseCard(ctx, rect, scale, ink.edge);
    drawHordePurchaseIcon(ctx, display.icon, inset + icon / 2, inset + titleHeight / 2, icon / 2);
    ctx.textAlign = 'left'; ctx.font = titleFont; ctx.fillStyle = '#fff1dc';
    title.forEach((line, index) => ctx.fillText(line, icon + 2 * inset, inset + titleHeight / 2 + (index - (title.length - 1) / 2) * 15, titleSpace));
    const rowTop = inset + titleHeight;
    if (price) {
      ctx.font = priceFont; ctx.fillStyle = ink.text;
      ctx.fillText(price, inset, rowTop + priceRow / 2, content);
    }
    const aligned = price && detailBeside;
    ctx.textAlign = aligned ? 'right' : 'left'; ctx.font = detailFont; ctx.fillStyle = state === 'available' ? '#e7d8bd' : ink.text;
    ctx.fillText(detail, aligned ? width - inset : inset, rowTop + (detailBeside ? priceRow / 2 : priceRow + detailHeight / 2), aligned ? content - priceWidth - inset : content);
    if (perkHeight) {
      ctx.textAlign = 'left'; ctx.fillStyle = '#e2dfeb';
      ctx.fillText(perk, inset, height - inset - perkHeight / 2, content);
    }
    if (hold) drawPurchaseProgress(ctx, width, height, progress, ink.edge);
    ctx.restore();
    return rect;
  }
  // Narrow gaps often have room for one readable line but no card with an icon
  // and a price row. Keep the exact price at the same size in that space.
  const quote = price || detail, quoteFont = price ? priceFont : detailFont, height = 27;
  ctx.font = quoteFont;
  const quoteWidth = Math.ceil(ctx.measureText(quote).width);
  for (const caption of price ? [`${display.name} · ${detail}`, display.name, ''] : [display.name, '']) {
    ctx.font = titleFont;
    const captionWidth = caption ? Math.ceil(ctx.measureText(caption).width) + inset : 0;
    const width = 2 * inset + quoteWidth + captionWidth;
    if (width > maxWidth) continue;
    const rect = androidPurchaseSpot(viewport, reserved, width * scale, height * scale, 6 * scale);
    if (!rect) continue;
    beginAndroidPurchaseCard(ctx, rect, scale, ink.edge);
    if (caption) {
      ctx.font = titleFont; ctx.fillStyle = '#fff1dc'; ctx.textAlign = 'left';
      ctx.fillText(caption, inset, height / 2, captionWidth - inset);
    }
    ctx.font = quoteFont; ctx.fillStyle = ink.text; ctx.textAlign = 'right';
    ctx.fillText(quote, width - inset, height / 2, quoteWidth);
    if (hold) drawPurchaseProgress(ctx, width, height, progress, ink.edge);
    ctx.restore();
    return rect;
  }
  ctx.restore();
}
