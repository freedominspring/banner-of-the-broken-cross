import type { CharSprites, SpriteDraw } from '../../engine/render/sprites';

/** Hold the lifted hand at the peak of the existing cast during the wind-up. */
export function healingBodyPose(character: CharSprites | undefined, progress: number) {
  const anim = character?.anims.has('cast') ? 'cast' : 'ranged';
  const frames = character?.anims.get(anim)?.frames ?? 2;
  const peak = frames >= 6 ? .49 : .96;
  return { anim, phase: Math.min(peak, progress * peak * 1.9) };
}

// Native six-frame cast body sheets share the same rig. These points follow the
// free palm in the two lift frames where no registered weapon anchor is present.
const palms: readonly (readonly [number, number])[][] = [
  [[.60,.32], [.57,.29], [.35,.31], [.31,.26], [.38,.17], [.52,.17], [.66,.22], [.69,.27]],
  [[.43,.18], [.48,.20], [.55,.17], [.58,.20], [.58,.23], [.51,.23], [.55,.25], [.42,.20]],
];

export function healingHandPoint(draw: SpriteDraw, row: number): readonly [number, number] | undefined {
  if (draw.sheet.frames >= 6) return palms[draw.frame - 1]?.[row];
  const hands = ['hands_right', 'hands_left', 'weapon', 'offhand']
    .map(slot => draw.sheet.anchors?.[slot]?.[row]?.[draw.frame]).filter(anchor => !!anchor);
  const hand = hands.reduce<(typeof hands)[number] | undefined>((top, anchor) => !top || anchor.y < top.y ? anchor : top, undefined);
  return hand ? [hand.x, hand.y] : [.51, .42];
}
