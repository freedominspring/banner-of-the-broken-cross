/** Physical canvas coordinates: DPR is already represented by W/H. Do not
 * multiply by DPR again or a 200% Windows display creates an oversized HUD. */
export function hudScale(W: number, H: number, setting: number) {
  return Math.min(W / 1600, H / 900) * 1.25 * setting;
}
export function campaignHudLayout(W: number, H: number, scale: number, split = false) {
  const S = Math.min(scale, W / 820, H / 540), pad = 18 * S, size = 128 * S;
  return { S, pad, headerY: (split ? 90 : 28) * S,
    objective: { x: pad, y: 112 * S, w: Math.min(360 * S, W * (split ? .22 : .38)), h: 68 * S },
    map: { x: W - size - pad, y: (split ? 154 : 90) * S, w: size, h: size },
    party: { x: pad, y: 192 * S, w: 220 * S, h: 58 * S },
    notices: { x: W - Math.min(270 * S, W * .28) - pad, y: (split ? 298 : 234) * S, w: Math.min(270 * S, W * .28) },
  };
}
