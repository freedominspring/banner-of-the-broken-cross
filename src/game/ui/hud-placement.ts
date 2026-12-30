export type CanvasRect = { x: number; y: number; width: number; height: number };
type ScreenRect = Pick<DOMRectReadOnly, 'left' | 'top' | 'width' | 'height'>;

export function canvasRect(rect: ScreenRect, bounds: ScreenRect, width: number, height: number): CanvasRect {
  const sx = width / Math.max(1, bounds.width), sy = height / Math.max(1, bounds.height);
  return { x: (rect.left - bounds.left) * sx, y: (rect.top - bounds.top) * sy, width: rect.width * sx, height: rect.height * sy };
}

/** Sample the actual controls only while a purchase card needs an edge slot. */
export function hordePurchaseHudBounds(canvas: HTMLCanvasElement): CanvasRect[] {
  const bounds = canvas.getBoundingClientRect();
  const targets = canvas.ownerDocument.querySelectorAll('.currency-hud__wallet, #mobile-controls :is(.mobile-button, .mobile-stick, .mobile-look-stick, .mobile-touch-toggle)');
  return [...targets].flatMap(target => {
    const rect = target.getBoundingClientRect();
    return rect.width && rect.height ? [canvasRect(rect, bounds, canvas.width, canvas.height)] : [];
  });
}

/** Keep the gun readout beside the real touch targets, through mirroring, scaling and safe-area changes. */
type AmmoAnchor = { x: number; y: number; align: 'left' | 'right' };

export function touchAmmoAnchor(canvas: HTMLCanvasElement, right: number, bottom: number, scale: number): AmmoAnchor {
  const desktop = { x: right, y: bottom, align: 'right' as const };
  const controls = canvas.ownerDocument.getElementById('mobile-controls');
  if (!controls || controls.hidden || controls.classList.contains('minimized') || controls.classList.contains('expanded')) return desktop;
  const combat = controls.querySelector('.mobile-button.block')?.getBoundingClientRect();
  const last = controls.querySelector('.mobile-button.use')?.getBoundingClientRect();
  if (!combat?.width || !last?.width) return desktop;

  const bounds = canvas.getBoundingClientRect();
  const toCanvas = (rect: ScreenRect) => canvasRect(rect, bounds, canvas.width, canvas.height);
  const block = toCanvas(combat), use = toCanvas(last);
  const left = controls.classList.contains('left-handed'), align = left ? 'left' : 'right';
  const gap = 12 * scale, width = 220 * scale;
  const x = left ? block.x + block.width + gap : Math.min(right, block.x - gap);
  if (controls.classList.contains('android-dual-stick')) {
    // On Android, Block and Use mark the two inner edges of the lower action groups.
    const room = left ? Math.min(right, use.x - gap) - x : x - use.x - use.width - gap;
    if (room >= width) return { x, y: Math.min(bottom, use.y + use.height - 14 * scale), align };
    const attack = controls.querySelector('.mobile-button.attack')?.getBoundingClientRect();
    if (!attack?.width) return desktop;
    const top = toCanvas(attack);
    const above = left ? top.x : Math.min(right, top.x + top.width);
    return { x: above, y: Math.min(bottom, top.y - gap - 14 * scale), align };
  }
  const opposite = controls.querySelector('.mobile-button.more')?.getBoundingClientRect();
  if (!opposite?.width) return desktop;
  const more = toCanvas(opposite);
  const available = left ? Math.min(right, more.x - gap) - x : x - more.x - more.width - gap;
  if (available >= width) return { x, y: Math.min(bottom, use.y + use.height - 14 * scale), align };
  const above = left ? Math.max(gap, Math.min(block.x - gap, right - width)) : right;
  return { x: above, y: Math.min(bottom, block.y - gap - 14 * scale), align };
}
