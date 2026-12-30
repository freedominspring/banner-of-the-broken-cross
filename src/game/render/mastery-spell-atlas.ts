import { MASTERY_SPELLS, type SpellShape } from '../data/spell-variants';

export const MASTERY_SPELL_TILE = 96;
export const MASTERY_ATLAS_ROWS = MASTERY_SPELLS.length + 1;

/** Draw six authored timing frames for each glyph into one small transparent texture. */
export function makeMasterySpellAtlas(doc: Document): HTMLCanvasElement | undefined {
  const tile = MASTERY_SPELL_TILE, canvas = doc.createElement('canvas');
  canvas.width = tile * 6;
  canvas.height = tile * MASTERY_ATLAS_ROWS;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const glyphs = [...MASTERY_SPELLS, { shape: 'healing', color: '#a6f6ad' } as const];
  for (const [row, spell] of glyphs.entries()) for (let frame = 0; frame < 6; frame++) {
    const age = frame / 5;
    ctx.save();
    ctx.translate((frame + .5) * tile, (row + .5) * tile);
    const stretch = .53 + age * .44;
    ctx.scale(stretch, stretch);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = spell.color;
    ctx.strokeStyle = spell.color;
    ctx.shadowBlur = 7;
    ctx.lineWidth = 4.4 - age * 1.5;
    ctx.globalAlpha = 1 - age * .35;
    glyphPath(ctx, spell.shape, age);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.globalAlpha *= .78;
    ctx.lineWidth *= .28;
    ctx.strokeStyle = '#fff7e5';
    ctx.stroke();
    ctx.restore();
  }
  return canvas;
}

function glyphPath(ctx: CanvasRenderingContext2D, shape: SpellShape | 'healing', age: number) {
  const line = (ax: number, ay: number, bx: number, by: number) => { ctx.moveTo(ax, ay); ctx.lineTo(bx, by); };
  const ellipse = (x: number, y: number, rx: number, ry: number, from = 0, to = 2 * Math.PI) => {
    ctx.moveTo(x + Math.cos(from) * rx, y + Math.sin(from) * ry);
    ctx.ellipse(x, y, rx, ry, 0, from, to);
  };
  ctx.beginPath();
  switch (shape) {
    case 'ward':
      ctx.moveTo(0, -33); ctx.lineTo(29, -21); ctx.quadraticCurveTo(33, 13, 0, 33); ctx.quadraticCurveTo(-33, 13, -29, -21); ctx.closePath();
      ellipse(0, 2, 13, 17); line(-14, 1, 14, 1); line(0, -15, 0, 16);
      break;
    case 'fan':
      for (let i = 0; i < 4; i++) ellipse(0, 12 + i * 5, 20 + i * 5, 14 + i * 5, Math.PI * 1.04, Math.PI * 1.96);
      for (const x of [-29, 0, 29]) line(x, -12 - age * 7, x * 1.15, -25 - age * 7);
      break;
    case 'brand':
      ellipse(0, 6, 30, 24); ellipse(0, 6, 20, 15);
      ctx.moveTo(-11, 16); ctx.quadraticCurveTo(-17, 0, 4, -20); ctx.quadraticCurveTo(1, -6, 14, -2); ctx.quadraticCurveTo(14, 8, -1, 17);
      break;
    case 'needle':
      ctx.moveTo(0, -36); ctx.lineTo(11, -9); ctx.lineTo(0, 36); ctx.lineTo(-11, -9); ctx.closePath();
      line(-27, -3 - age * 8, -13, 9); line(27, -3 - age * 8, 13, 9); line(0, -28, 0, 22);
      break;
    case 'wave':
      for (let i = 0; i < 3; i++) ellipse(0, 9 + i * 3, 13 + i * 9, 5 + i * 7, Math.PI, 2 * Math.PI);
      for (const x of [-30, -15, 15, 30]) line(x, 8, x * 1.10, 23 + age * 5);
      break;
    case 'lattice':
      for (const size of [30, 18]) {
        ctx.moveTo(0, -size); ctx.lineTo(size, 0); ctx.lineTo(0, size); ctx.lineTo(-size, 0); ctx.closePath();
      }
      for (const x of [-19, 19]) for (const y of [-19, 19]) line(0, 0, x, y);
      break;
    case 'rivets':
      for (const x of [-21, 21]) for (const y of [-21, 21]) ellipse(x, y, 7, 7);
      line(-20, -20, 20, 20); line(20, -20, -20, 20);
      ellipse(0, 0, 12, 12);
      break;
    case 'healing':
      ellipse(0, 0, 27 + age * 5, 27 + age * 5);
      for (let petal = 0; petal < 4; petal++) {
        const angle = petal * Math.PI / 2 + age * .4;
        const x = Math.cos(angle) * 13, y = Math.sin(angle) * 13;
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(x - y * .8, y + x * .8, x * 1.85, y * 1.85);
        ctx.quadraticCurveTo(x + y * .8, y - x * .8, 0, 0);
      }
      break;
  }
}
