// Engraved world plaques and painted artwork for their live price labels.
import type { MeshBuilder } from '../../engine/render/mesh';
import { purchaseIconShapes, type HordePurchaseIcon, type HordeSignMount, type SignInk, type SignPoint, type SignPolygon } from '../horde-wall-signs';

const inks: Record<SignInk, [number, number, number]> = { ivory: [.96, .91, .75], brass: [.85, .61, .26], accent: [.08, .08, .12] };
const border: SignPolygon = [[-1, -.72], [-.8, -.94], [.8, -.94], [1, -.72], [1, .72], [.8, .94], [-.8, .94], [-1, .72]];
const ART_TILE = 112;
const artGlyphs = [
  'broken-haft', 'pilgrim-staff', 'sledge', 'cleaver',
  'short-sword', 'bell-lance', 'spiked-maul', 'silver-blade',
  'great-bow', 'throwing-knives', 'oil-flasks', 'arc-repeater',
  'pistol', 'smg', 'shotgun', 'carbine',
  'fire-word', 'chains', 'stone-dagger', 'coat',
  'hood', 'gloves', 'boots', 'ring',
  'name-stone', 'cloak', 'crystal-wrap', 'coin',
  'seal', 'lesson', 'anvil', 'paper-bird',
  'heart', 'veil', 'haste', 'waking-song',
  'bread', 'lightning', 'scouting', 'copy-scroll',
  'closing-ranks', 'falling-shelves', 'up-stairs', 'down-stairs',
  'gate', 'ammo', 'eye', 'lamp',
] as const;
const artIndices = new Map<string, number>(artGlyphs.map((glyph, index) => [glyph, index]));
let artwork: HTMLImageElement | undefined;

export function hordePurchaseArtCell(glyph: string) {
  const index = artIndices.get(glyph);
  return index === undefined ? undefined : { x: index % 4 * ART_TILE, y: Math.floor(index / 4) * ART_TILE, size: ART_TILE };
}

export function preloadHordePurchaseArt() {
  if (!artwork && typeof Image === 'function') {
    artwork = new Image();
    artwork.src = './ui/horde-wall-buys.webp';
  }
  return artwork;
}
const cross = (a: SignPoint, b: SignPoint, c: SignPoint) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
/** Ear clipping preserves concave silhouettes (coats, cleavers, heart, flame),
 * unlike a triangle fan that would fill their recognizable cutouts. */
export function signTriangles(points: SignPolygon): [SignPoint, SignPoint, SignPoint][] {
  let area = 0; for (let i = 0; i < points.length; i++) { const a = points[i], b = points[(i + 1) % points.length]; area += a[0] * b[1] - b[0] * a[1]; }
  const remaining = points.map((_, i) => i); if (area < 0) remaining.reverse();
  const triangles: [SignPoint, SignPoint, SignPoint][] = [];
  while (remaining.length > 3) {
    let found = false;
    for (let i = 0; i < remaining.length; i++) {
      const a = points[remaining[(i + remaining.length - 1) % remaining.length]], b = points[remaining[i]], c = points[remaining[(i + 1) % remaining.length]];
      if (cross(a, b, c) <= 1e-10) continue;
      const inside = remaining.some(index => {
        const p = points[index]; if (p === a || p === b || p === c) return false;
        return cross(a, b, p) >= -1e-10 && cross(b, c, p) >= -1e-10 && cross(c, a, p) >= -1e-10;
      });
      if (inside) continue;
      triangles.push([a, b, c]); remaining.splice(i, 1); found = true; break;
    }
    if (!found) throw new Error('Invalid/self-intersecting purchase-sign silhouette');
  }
  if (remaining.length === 3) triangles.push(remaining.map(i => points[i]) as [SignPoint, SignPoint, SignPoint]);
  return triangles;
}

/** Eye-level, depth-tested world geometry, not a screen-space billboard. */
export function buildHordePurchaseSign(mesh: MeshBuilder, mount: HordeSignMount, icon: HordePurchaseIcon, accent: number[]) {
  const { x, z, nx, nz } = mount, tx = -nz, tz = nx, size = .97;
  const face = (points: SignPolygon, color: number[], depth: number, material: number) => {
    const at = ([u, v]: SignPoint) => [x + u * size * tx + nx * depth, 2.1 + v * size, z + u * size * tz + nz * depth];
    for (const [a, b, c] of signTriangles(points)) mesh.quad(at(a), at(c), at(b), at(b), [nx, 0, nz], color, material);
  };
  face(border, [.64, .43, .18], .012, 4);
  face(border.map(([u, v]): SignPoint => [u * .93, v * .92]), [.075, .08, .105], .024, 1);
  face([[-.63, .78], [.63, .78], [.63, .81], [-.63, .81]], accent, .027, 9);
  for (const shape of purchaseIconShapes(icon)) face(shape.points, inks[shape.ink], .04, 9);
  // Visible brackets/supports attach an enamel sign to existing architecture or
  // its authored interior service stand. They never add collision to the map.
  if (!mount.wall) for (const u of [-.63, .63]) {
    face([[u - .045, -1.5], [u + .045, -1.5], [u + .045, -.78], [u - .045, -.78]], [.64, .43, .18], .006, 4);
  }
}

export function drawHordePurchaseIcon(ctx: CanvasRenderingContext2D, icon: HordePurchaseIcon, x: number, y: number, radius: number) {
  const image = preloadHordePurchaseArt(), cell = hordePurchaseArtCell(icon.glyph);
  const drawnArtwork = !!image?.complete && image.naturalWidth === ART_TILE * 4 && image.naturalHeight === ART_TILE * 12 && !!cell;
  if (drawnArtwork) ctx.drawImage(image, cell.x, cell.y, cell.size, cell.size, x - radius, y - radius, radius * 2, radius * 2);
  for (const shape of purchaseIconShapes(icon, !drawnArtwork)) {
    ctx.beginPath(); shape.points.forEach(([u, v], i) => { const px = x + u * radius, py = y - v * radius; if (!i) ctx.moveTo(px, py); else ctx.lineTo(px, py); });
    ctx.closePath(); const ink = inks[shape.ink]; ctx.fillStyle = `rgb(${ink.map(c => Math.round(c * 255)).join(',')})`; ctx.fill();
  }
}
