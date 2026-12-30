import type { ActionId, Binding, BindingMap, DeviceKind, PadType } from './actions';
const KEYNAMES: Record<string, string> = { Space: 'Space', AltLeft: 'Alt', ShiftLeft: 'Shift', ShiftRight: 'R-Shift', ControlLeft: 'Ctrl', Escape: 'Esc', Tab: 'Tab', Enter: 'Enter', Backspace: 'Bksp', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' };
const PADNAMES: Record<PadType, string[]> = {
  xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'L3', 'R3', 'D↑', 'D↓', 'D←', 'D→', 'Xbox', 'Pad'],
  playstation: ['✕', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3', 'D↑', 'D↓', 'D←', 'D→', 'PS', 'Touchpad'],
  nintendo: ['B', 'A', 'Y', 'X', 'L', 'R', 'ZL', 'ZR', '−', '+', 'LS', 'RS', 'D↑', 'D↓', 'D←', 'D→', 'Home', 'Capture'],
  generic: ['1', '2', '3', '4', 'L1', 'R1', 'L2', 'R2', 'Sel', 'Start', 'LS', 'RS', 'D↑', 'D↓', 'D←', 'D→', 'Home', 'B17'],
};
export function bindingLabel(b: Binding, pad: PadType = 'xbox'): string {
  const base = baseLabel(b, pad); return b.hold !== undefined ? `Hold ${base}` : b.doubleTap !== undefined ? `${base}×2` : base;
}
function baseLabel(b: Binding, pad: PadType): string {
  switch (b.type) {
    case 'chord': return b.codes.map(c => KEYNAMES[c] ?? c.replace(/^Key|^Digit/, '')).join('+');
    case 'key': return KEYNAMES[b.code] ?? b.code.replace(/^Key|^Digit/, '');
    case 'mouse': return ['LMB', 'MMB', 'RMB', 'Mouse4', 'Mouse5'][b.button] ?? `Mouse${b.button}`;
    case 'wheel': return b.dir > 0 ? 'Wheel↓' : 'Wheel↑';
    case 'padButton': { const n = PADNAMES[pad]; const base = n[b.index] ?? `B${b.index}`; return b.mod !== undefined ? `${n[b.mod]}+${base}` : base; }
    case 'padAxis': return b.index < 0 ? PADNAMES[pad][6] : `Axis${b.index}${b.dir > 0 ? '+' : '−'}`;
  }
  return '?';
}
/** glyph for an action on a device (first binding) — used by every on-screen prompt */
export function glyph(map: BindingMap, action: ActionId, device: DeviceKind, pad: PadType = 'xbox'): string {
  if (device === 'touch') return ({ interact: 'Hold Interact', attackLight: 'Attack', attackHeavy: 'Heavy', execution: 'More → Execute', block: 'Block', dodge: 'Dodge', jump: 'Jump', sprint: 'Sprint', ability1: 'Skill 1', ability2: 'Skill 2', ultimate: 'Ultimate', fireRanged: 'Fire', aimRanged: 'Aim', reload: 'Reload', map: 'Map', pause: 'Menu', lockOn: 'Lock', consumableUse: 'Use item', consumableCycle: 'Item', weaponRadial: 'Weapons', companionRadial: 'Orders', uiConfirm: 'Tap', uiBack: 'Back' } as Partial<Record<ActionId, string>>)[action] ?? 'Tap';
  if (action === 'fireRanged' && device === 'kbm') return 'LMB';
  let list = map[action][device].filter(b => !(b.type === 'padAxis' && b.index < 0));
  if (device === 'pad') { const tp = list.filter(b => b.type === 'padButton' && b.index === 17); const rest = list.filter(b => !(b.type === 'padButton' && b.index === 17)); list = pad === 'playstation' ? [...tp, ...rest] : [...rest, ...tp]; }
  return list.length ? bindingLabel(list[0], pad) : '—';
}

/** Finishers are taps, and a controller uses its shared Light/finisher binding. */
export function finisherGlyph(map: BindingMap, device: DeviceKind, pad: PadType = 'xbox'): string {
  return device === 'touch' ? 'Tap Interact' : glyph(map, device === 'pad' ? 'attackLight' : 'interact', device, pad);
}
