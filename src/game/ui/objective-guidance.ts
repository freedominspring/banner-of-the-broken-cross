import type { Sim } from '../sim';
import type { Grid } from '../../engine/grid';
import type { Mat4 } from '../../engine/math';
import { worldToScreen } from '../render/camera';
import { guidanceWaypoint, type ObjectiveGuidance, type ObjectivePoint } from '../objectives';
import { roundRect } from './hud-ornaments';
import type { CampaignSim } from '../campaign-sim';
import { HUNT_ACTIONS, HUNT_ENCOUNTERS } from '../mission-two-hunt';
import { CAMPAIGN_DISCOVERIES } from '../campaign-expansion';
import { CAMPAIGN_SHOPS } from './character-inventory';
import { campaignHudLayout } from './campaign-hud-layout';
import { fieldPerkForRef, INACTIVE_FIREARM_BENCH } from '../horde-field-perks';

const mapBases = new WeakMap<Grid, HTMLCanvasElement>();
const GOLD = '#ffd36b';
export interface ObjectiveHudView { vp: Mat4; yaw: number; x: number; width: number; from: ObjectivePoint; guidance: ObjectiveGuidance | null }

/** Shared collision-accurate map: both the live minimap and M/View map use the
 * same route, player position, gold destination and open/locked doors. */
export function drawObjectiveMap(g: CanvasRenderingContext2D, sim: Sim, guidance: ObjectiveGuidance | null, x: number, y: number, size: number, labels = false, yaw = sim.playerTf.yaw) {
  if (!('storyBeat' in sim)) guidance = null;
  const grid = sim.arena.grid, span = Math.max(grid.w, grid.h), scale = (size - 20) / span;
  const X = (wx: number) => x + 10 + (wx - grid.x0 + (span - grid.w) / 2) * scale;
  const Z = (wz: number) => y + 10 + (wz - grid.z0 + (span - grid.h) / 2) * scale;
  let base = mapBases.get(grid);
  if (!base) {
    const pixels = grid.w * grid.h > 50000 ? 1 : 4;
    base = document.createElement('canvas'); base.width = grid.w * pixels; base.height = grid.h * pixels;
    const bg = base.getContext('2d')!; bg.fillStyle = '#141c20'; bg.fillRect(0, 0, base.width, base.height);
    // Merge same-colour horizontal runs: precise cells without hundreds of
    // thousands of draw calls or an oversized country-map backing canvas.
    const color = (i: number) => grid.navCost[i] <= 0 && grid.tag[i] < 0 ? '' : grid.zone[i] % 2 === 0 ? '#777463' : '#676956';
    for (let row=0;row<grid.h;row++) for(let col=0;col<grid.w;) {
      const start=col,c=color(row*grid.w+col++);while(col<grid.w&&color(row*grid.w+col)===c)col++;
      if(c){bg.fillStyle=c;bg.fillRect(start*pixels,row*pixels,(col-start)*pixels,pixels);}
    }
    mapBases.set(grid, base);
  }
  g.save(); g.fillStyle = 'rgba(8,13,17,.93)'; roundRect(g, x, y, size, size, 7); g.fill();
  g.strokeStyle = '#9c7b3e'; g.lineWidth = 1.5; g.stroke();
  g.imageSmoothingEnabled = false; g.drawImage(base, X(grid.x0), Z(grid.z0), grid.w * scale, grid.h * scale);
  if (labels) {
    g.font = '13px Georgia,serif'; g.textAlign = 'center'; g.fillStyle = '#f1e3bf';
    for (const zone of sim.zones) { const [a, b, c, d] = zone.rect; g.fillText(zone.name.replace(/^The /, ''), X((a + c) / 2), Z((b + d) / 2), (c - a) * scale); }
  }
  for (const door of sim.arena.doors) {
    const [a, b, c, d] = door.rect;
    g.fillStyle = door.open ? '#8fcf8e' : '#e17158'; g.fillRect(X(a), Z(b), Math.max(3, (c - a) * scale), Math.max(3, (d - b) * scale));
    if (labels && !door.open) { g.font = '12px Georgia,serif'; g.fillText(door.cost ? `${door.cost} Valor` : 'Locked', X((a + c) / 2), Z((b + d) / 2) - 8); }
  }
  if ('floorState' in sim && !sim.arena.hordeStair) {
    const tower = sim as import('../horde-tower').HordeTowerSim;
    for (const it of sim.interactables.filter(i => i.kind === 'tower')) {
      const perk = fieldPerkForRef(it.ref);
      if (it.ref === INACTIVE_FIREARM_BENCH || tower.floorState.claimed.has(it.id) || perk && tower.hordeFieldPerks?.bonus(tower.valorPool(), perk.id)) continue;
      g.fillStyle = perk ? '#9de1d2' : it.ref === 'up' || it.ref === 'down' ? '#b9a4ff' : '#d8c6a0';
      g.font = labels ? '15px Georgia,serif' : '11px Georgia,serif'; g.textAlign = 'center';
      g.fillText(perk ? '◇' : it.ref === 'up' ? '↑' : it.ref === 'down' ? '↓' : it.ref === 'rune' ? '◆' : it.ref === 'vendor' ? '$' : '✦', X(it.x), Z(it.z));
    }
  }
  if (sim.arena.campaignCell && 'party' in sim) {
    const story = sim as CampaignSim;
    if (sim.arena.campaignCell === 'm2-marches') {
      for (const a of HUNT_ACTIONS) {
        if(story.hunt.actions.has(a.id))continue;
        g.fillStyle=a.id.includes('vial')?'#e98f80':'#d8bd71';g.beginPath();g.arc(X(a.x),Z(a.z),labels?3:2,0,7);g.fill();
        if(labels){g.font='10px Georgia,serif';g.textAlign='center';g.fillText(a.title,X(a.x),Z(a.z)-7);}
      }
      for(const e of HUNT_ENCOUNTERS)if(story.hunt.cleared.has(e.id)){g.fillStyle='#a5d8a3';g.font='12px Georgia,serif';g.fillText('✓',X(e.x),Z(e.z));}
      g.strokeStyle=story.hunt.wardBroken&&story.hunt.signalsStopped?'#a5d8a3':'#c58cef';g.lineWidth=3;g.beginPath();g.moveTo(X(12),Z(550));g.lineTo(X(48),Z(550));g.stroke();
    }
    // New authored cells need not use Mission One's supplemental discoveries.
    // Their real quest targets still draw; an absent optional list is empty.
    for (const d of CAMPAIGN_DISCOVERIES[sim.arena.campaignCell] ?? []) {
      if (story.discoveries.has(`${story.storyScene.id}:discovery:${d.id}`)) continue;
      g.strokeStyle = '#b9d8b3'; g.lineWidth = 1.5; g.strokeRect(X(d.x) - 2, Z(d.z) - 2, 4, 4);
      if (labels) { g.font = '11px Georgia,serif'; g.fillStyle = '#c9e2be'; g.fillText(`Explore: ${d.name}`, X(d.x), Z(d.z) - 6); }
    }
    for (const shop of CAMPAIGN_SHOPS.filter(s => s.cell === sim.arena.campaignCell)) { g.fillStyle = '#f5d092'; g.font = labels ? '15px Georgia,serif' : '11px Georgia,serif'; g.fillText('$', X(shop.x), Z(shop.z)); if (labels) { g.font = '11px Georgia,serif'; g.fillText(shop.name, X(shop.x), Z(shop.z) + 13); } }
    for (const friend of story.party.friends) { g.fillStyle = friend.concealed ? '#add9f1' : '#ecaa8d'; g.beginPath(); g.arc(X(friend.x), Z(friend.z), 2.5, 0, 7); g.fill(); }
  }
  if (guidance?.route.length) {
    g.strokeStyle = GOLD; g.lineWidth = labels ? 3 : 2; g.setLineDash(labels ? [7, 4] : [4, 3]); g.beginPath();
    guidance.route.forEach((p, i) => i ? g.lineTo(X(p.x), Z(p.z)) : g.moveTo(X(p.x), Z(p.z))); g.stroke(); g.setLineDash([]);
  }
  const target = guidance?.objective.target;
  if (target) {
    const tx = X(target.x), ty = Z(target.z);
    g.shadowColor = GOLD; g.shadowBlur = 8; g.fillStyle = GOLD;
    g.beginPath(); g.moveTo(tx, ty - 6); g.lineTo(tx + 5, ty); g.lineTo(tx, ty + 6); g.lineTo(tx - 5, ty); g.closePath(); g.fill(); g.shadowBlur = 0;
    g.strokeStyle = GOLD; g.lineWidth = 1; g.beginPath(); g.arc(tx, ty, Math.max(7, target.radius * scale), 0, Math.PI * 2); g.stroke();
  }
  const p = sim.playerTf;
  g.save(); g.translate(X(p.x), Z(p.z)); g.rotate(-yaw); g.fillStyle = '#a4e4ff'; g.strokeStyle = '#08131b'; g.lineWidth = 1.5;
  g.beginPath(); g.moveTo(0, 8); g.lineTo(-5, -5); g.lineTo(5, -5); g.closePath(); g.fill(); g.stroke(); g.restore();
  for (const c of sim.companions) {
    if (!c.human || c.state === 'out') continue;
    const tf = sim.world.get(c.e, 'tf'); if (!tf) continue;
    g.fillStyle = '#b4f4bc'; g.beginPath(); g.arc(X(tf.x), Z(tf.z), 4, 0, 7); g.fill();
    if (labels) { g.font = '12px Georgia,serif'; g.fillText('P2', X(tf.x), Z(tf.z) - 8); }
  }
  if (sim.player.pingT > 0) { g.strokeStyle = '#ff9b5b'; g.beginPath(); g.arc(X(sim.player.pingX), Z(sim.player.pingZ), 8, 0, 7); g.stroke(); }
  g.fillStyle = '#e4d7b2'; g.font = '11px Georgia,serif'; g.textAlign = 'right'; g.fillText('N ↑', x + size - 8, y + 14); g.restore();
}

function wrap(g: CanvasRenderingContext2D, text: string, max: number) {
  const lines: string[] = []; let line = '';
  for (const word of text.split(' ')) { const next = line ? `${line} ${word}` : word; if (line && g.measureText(next).width > max) { lines.push(line); line = word; } else line = next; }
  if (line) lines.push(line); return lines;
}

function arrow(g: CanvasRenderingContext2D, x: number, y: number, angle: number, scale: number) {
  g.save(); g.translate(x, y); g.rotate(angle); g.scale(scale, scale);
  g.shadowColor = GOLD; g.shadowBlur = 12; g.fillStyle = GOLD; g.strokeStyle = '#56350d'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(0, -21); g.lineTo(15, 0); g.lineTo(6, 0); g.lineTo(6, 15); g.lineTo(-6, 15); g.lineTo(-6, 0); g.lineTo(-15, 0); g.closePath(); g.fill(); g.stroke(); g.restore();
}

export function drawObjectiveHud(g: CanvasRenderingContext2D, sim: Sim, guidance: ObjectiveGuidance | null, vp: Mat4, yaw: number, W: number, H: number, S: number, glyphs: { map: string; confirm: string }, views?: ObjectiveHudView[]) {
  if (!('storyBeat' in sim) || sim.phase === 'over' || !guidance && !sim.arena.campaignCell) return;
  const story = 'storyBeat' in sim ? sim as CampaignSim : null;
  const layout = campaignHudLayout(W, H, S, !!views);
  const navigating = !!story && !!guidance?.objective.target && ['place', 'item'].includes(guidance.objective.target.kind) && sim.aliveEnemies().length === 0;
  const size = story ? layout.map.w : 205 * S, mx = story ? layout.map.x : W - size - 28 * S, my = story ? layout.map.y : 142 * S;
  const showMap = !sim.omen.noMap && (!story || navigating);
  if (story) { g.canvas.dataset.minimap = String(showMap); g.canvas.dataset.objectiveCard = navigating ? 'compact' : 'hidden'; }
  if (showMap) drawObjectiveMap(g, sim, guidance, mx, my, size, false, yaw);
  g.save(); g.font = `${12 * S}px Georgia,serif`; g.textAlign = 'right'; g.fillStyle = '#ecd9ac';
  if (!story) g.fillText(sim.omen.noMap ? 'The Forgetting · map unavailable' : `${glyphs.map} · full map / gold = objective`, W - 28 * S, sim.omen.noMap ? my : my + size + 18 * S);
  else if (showMap) g.fillText(`${glyphs.map} · map / journal`, W - layout.pad, my + size + 15 * S);
  if (!guidance) { g.restore(); return; }
  if (story) {
    if (navigating) {
      const { x, y, w, h } = layout.objective;
      const bg = g.createLinearGradient(x, 0, x + w, 0); bg.addColorStop(0, 'rgba(8,10,10,.55)'); bg.addColorStop(1, 'rgba(8,10,10,0)');
      g.fillStyle = bg; g.fillRect(x - 7 * S, y - 19 * S, w + 14 * S, h);
      g.font = `600 ${14 * S}px Georgia,serif`; g.textAlign = 'left'; g.fillStyle = GOLD;
      const lines = wrap(g, guidance.objective.title, w).slice(0, 2);
      lines.forEach((line, i) => g.fillText(line, x, y + i * 19 * S));
      g.font = `${12 * S}px Georgia,serif`; g.fillStyle = guidance.objective.reached ? '#bde3ac' : '#d1c4a2';
      g.fillText(guidance.objective.reached ? 'Destination reached' : guidance.blocked ? `Route blocked · ${glyphs.map} details` : `${Math.ceil(guidance.distance)} m · follow gold`, x, y + lines.length * 19 * S + 2 * S);
    }
  } else {
  const objective = guidance.objective, width = 330 * S, x = 28 * S, y = Math.max(H * 0.25, 200 * S);
  g.font = `600 ${16 * S}px Georgia,serif`; const titleLines = wrap(g, objective.title, width - 26 * S);
  const instruction = guidance.blocked ? 'Route blocked. Check locked doors on the full map.' : objective.instruction;
  g.font = `${13 * S}px Georgia,serif`; const bodyLines = wrap(g, instruction, width - 26 * S);
  const height = (66 + titleLines.length * 21 + bodyLines.length * 17) * S;
  g.fillStyle = 'rgba(12,12,10,.84)'; roundRect(g, x, y, width, height, 6 * S); g.fill(); g.strokeStyle = '#a47e39'; g.lineWidth = S; g.stroke();
  g.textAlign = 'left'; g.fillStyle = '#c4ae79'; g.font = `${11 * S}px Georgia,serif`; g.fillText('CURRENT OBJECTIVE', x + 13 * S, y + 20 * S);
  let ty = y + 43 * S; g.fillStyle = GOLD; g.font = `600 ${16 * S}px Georgia,serif`;
  for (const line of titleLines) { g.fillText(line, x + 13 * S, ty); ty += 21 * S; }
  g.fillStyle = '#efe7ce'; g.font = `${13 * S}px Georgia,serif`;
  for (const line of bodyLines) { g.fillText(line, x + 13 * S, ty); ty += 17 * S; }
  g.fillStyle = objective.reached ? '#bceaa2' : '#c4ae79'; g.font = `${12 * S}px Georgia,serif`;
  const vision = 'vision' in sim && (sim as CampaignSim).vision.active;
  const status = objective.reached ? 'At destination' : objective.target ? guidance.blocked ? 'No open route' : `${Math.ceil(guidance.distance)} m via ${vision ? 'swimming' : 'walkable'} route` : vision ? 'Scripted vision' : 'Story dialogue';
  g.fillText(`${status} · ${vision ? 'continues automatically' : sim.arena.campaignCell ? glyphs.confirm + ' continue' : glyphs.map + ' map'}`, x + 13 * S, ty + 9 * S);
  }
  for (const view of views ?? [{ vp, yaw, x: 0, width: W, from: sim.playerTf, guidance }]) {
    const guide = view.guidance, target = guide?.objective.target;
    if (target && (!story || target.kind !== 'person')) {
      const waypoint = guidanceWaypoint(guide, sim.arena.grid);
      // A camera-relative navigation arrow stays visible if the floating marker
      // is off-screen/behind the camera. It follows the next doorway, not a wall.
      if (waypoint && !guide.objective.reached && (!story || navigating)) {
        const ang = Math.atan2(waypoint.x - view.from.x, waypoint.z - view.from.z) - view.yaw;
        arrow(g, view.x + view.width / 2, H * 0.12, -ang, S * (story ? .48 : .78));
        if (!story) { g.textAlign = 'center'; g.fillStyle = GOLD; g.font = `${12 * S}px Georgia,serif`; g.fillText('Follow the gold route', view.x + view.width / 2, H * 0.12 + 33 * S); }
      }
      // Gold downward arrow floats above the real target (also visible over
      // props); the route arrow remains the navigation authority around walls.
      const [vx, sy, visible] = worldToScreen(view.vp, target.x, target.y + 2.9 + Math.sin(sim.time * 3) * 0.16, target.z, view.width, H), sx = view.x + vx;
      if (visible && vx > 30 * S && vx < view.width - 30 * S && sy > 60 * S && sy < H * (story ? .72 : .62) && !(showMap && sx > mx - 20 * S && sy < my + size)) {
        arrow(g, sx, sy, Math.PI, S * (story ? .42 : .72));
        if (!story) { g.fillStyle = GOLD; g.font = `${12 * S}px Georgia,serif`; g.textAlign = 'center'; g.fillText(target.kind === 'person' ? 'SPEAKER' : target.kind === 'enemy' ? 'ATTACKER' : 'OBJECTIVE', sx, sy - 26 * S); }
      }
    }
  }
  g.restore();
}
