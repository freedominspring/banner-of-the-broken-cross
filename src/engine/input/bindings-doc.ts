// Renders docs/bindings.md from defaultBindings() (v0.7 §26: "regenerate bindings.md from defaultBindings() so the
// tests keep the doc and the code in agreement"). tests/bindings-doc.test.ts fails if the file drifts; run
// `UPDATE_BINDINGS=1 npx vitest run tests/bindings-doc.test.ts` to rewrite it.
import { defaultBindings, TAP_HOLD, VIEW_HOLD, INTERACT_HOLD, type ActionId, type BindingMap } from './actions';
import { bindingLabel } from './glyphs';

const ROWS: { a: ActionId; label: string; kbmNote?: string; padNote?: string; pad?: string }[] = [
  { a: 'attackLight', label: 'Light attack', kbmNote: 'Melee mode (LMB fires in Gun/Magic mode); J always melee', padNote: 'Not aiming. Shares X with Interact' },
  { a: 'attackHeavy', label: 'Heavy attack (hold to charge)', kbmNote: 'Melee mode (RMB aims in Gun/Magic mode)', padNote: 'Not aiming' },
  { a: 'execution', label: 'Melee streak execution', kbmNote: 'Melee mode; rebind in Settings', padNote: 'Press both together without aiming. Touch: More → Execute' },
  { a: 'block', label: 'Parry (tap) / Block (hold)' },
  { a: 'jump', label: 'Jump', kbmNote: 'Short hop (~1 m); Light in the air = downward strike' },
  { a: 'dodge', label: 'Dodge / Roll', kbmNote: "Alt's browser default suppressed in gameplay; double-tap direction optional" },
  { a: 'sprint', label: 'Sprint' },
  { a: 'aimRanged', label: 'Aim down sights / over the shoulder', pad: 'LT', kbmNote: 'RMB in Gun/Magic mode (game layer)', padNote: 'Trigger threshold 0.35' },
  { a: 'fireRanged', label: 'Fire', kbmNote: 'LMB in Gun/Magic mode (game layer)' },
  { a: 'reload', label: 'Reload / vent (again in the window = active reload)', padNote: 'Tap X with a firearm drawn or while aiming. Touch has a Reload button in Gun mode' },
  { a: 'altFire', label: 'Alt-fire', padNote: 'Y while aiming (game layer)' },
  { a: 'quickMelee', label: 'Quick melee', padNote: 'Release LT, then X' },
  { a: 'shoulderSwap', label: 'Shoulder swap', padNote: 'R3 while aiming (game layer)' },
  { a: 'cycleMode', label: 'Cycle combat mode (Melee → Gun → Magic)' },
  { a: 'quickSwap', label: 'Quick-swap Melee ↔ last ranged', kbmNote: `Tap (< ${TAP_HOLD} s)` },
  { a: 'weaponRadial', label: 'Weapon radial', kbmNote: 'Mouse direction picks; time slows to 30% (off on Legend)', padNote: 'Right stick picks; time slows to 30%' },
  { a: 'swapInMode', label: 'Swap within mode (Signature ↔ Spoil, Gun A ↔ Gun B)' },
  { a: 'cycleRanged', label: 'Cycle active ranged weapon (Gun A → Gun B → Magic)', padNote: `Tap (< ${TAP_HOLD} s)` },
  { a: 'swapMelee', label: 'Swap melee weapon' },
  { a: 'ability1', label: 'Ability 1' }, { a: 'ability2', label: 'Ability 2' },
  { a: 'ultimate', label: 'Ultimate', kbmNote: 'Only at Perfect tier. 1 + 2 together is the alternate' },
  { a: 'interact', label: 'Interact', kbmNote: `Hold ${INTERACT_HOLD} s to confirm every purchase and repair; finishers/ripostes are a tap`, padNote: `Hold X ${INTERACT_HOLD} s at a prompt; tap to Light attack or reload a drawn firearm (finisher prompt: tap = finisher). Available from the hip` },
  { a: 'lockOn', label: 'Lock-on / switch target' },
  { a: 'consumable1', label: 'Consumable belt slot 1' }, { a: 'consumable2', label: 'Consumable belt slot 2' }, { a: 'consumable3', label: 'Consumable belt slot 3' }, { a: 'consumable4', label: 'Consumable belt slot 4' },
  { a: 'consumableCycle', label: 'Cycle consumable belt', padNote: `Tap (< ${TAP_HOLD} s); holding D-pad → opens the companion radial` },
  { a: 'consumableUse', label: 'Use selected consumable' },
  { a: 'companionRadial', label: 'Companion command radial', kbmNote: 'Hold; mouse selects the slice', padNote: 'Hold; right stick selects' },
  { a: 'pingMarker', label: 'Ping / marker', padNote: 'RB double-tap, optional and off by default (Settings)' },
  { a: 'codex', label: 'Codex / journal', kbmNote: 'Works in gameplay and menus', padNote: `View/Select tap (Touchpad tap on PlayStation)` },
  { a: 'map', label: 'Map / landmarks', padNote: `View/Select hold ${VIEW_HOLD} s (Touchpad hold)` },
  { a: 'pause', label: 'Pause / Menu', kbmNote: 'P is the guaranteed fallback (not rebindable); Backspace goes back' },
];
const list = (m: BindingMap, a: ActionId, dev: 'kbm' | 'pad', pad: 'xbox' | 'playstation') => {
  const b = m[a][dev].filter(x => !(dev === 'pad' && x.type === 'padButton' && x.index === 17 && pad === 'xbox') && !(dev === 'pad' && x.type === 'padButton' && x.index === 8 && pad === 'playstation' && m[a][dev].some(y => y.type === 'padButton' && y.index === 17)));
  return b.length ? b.map(x => bindingLabel(x, pad)).join(' / ') : '—';
};
export function renderBindingsDoc(m: BindingMap = defaultBindings()): string {
  const out: string[] = [];
  out.push('# Default bindings (design doc v0.7, §22 is authoritative)', '',
    '<!-- GENERATED from src/engine/input/actions.ts defaultBindings() by src/engine/input/bindings-doc.ts. Do not edit by hand:',
    '     UPDATE_BINDINGS=1 npx vitest run tests/bindings-doc.test.ts -->', '',
    'Context rules live in `src/game/command.ts` (`CommandResolver`). Settings lets you rebind gameplay inputs (§22.4), including the execution key. The controller execution chord is fixed. **P / Menu opens Pause. Backspace goes back. Escape belongs to fullscreen/pointer lock.**',
    'Draw any firearm to switch to first person. Look with the mouse, right stick or a touch swipe, and hold Aim for the sights. Stow it to return to the third-person follow camera. On Windows and in a desktop browser, click the game to capture the mouse and move it to look in either view. The right stick also turns either camera. Aim bows and magic over the shoulder. Mouse or stick direction selects radial options.',
    `Gestures: **Tap** fires on release before ${TAP_HOLD} s; **Hold** fires once held ${TAP_HOLD} s (View/Select: ${VIEW_HOLD} s); **×2** is a double-tap.`, '',
    '| Action | KB+M | Xbox | PlayStation | Notes |', '|---|---|---|---|---|');
  for (const r of ROWS) {
    const notes = [r.kbmNote && `KB+M: ${r.kbmNote}`, r.padNote && `Pad: ${r.padNote}`].filter(Boolean).join('. ');
    out.push(`| ${r.label} | ${list(m, r.a, 'kbm', 'xbox')} | ${list(m, r.a, 'pad', 'xbox')} | ${list(m, r.a, 'pad', 'playstation')} | ${notes} |`);
  }
  out.push('', '## Menus', '| Action | KB+M | Xbox | PlayStation |', '|---|---|---|---|');
  for (const [a, l] of [['uiConfirm', 'Confirm'], ['uiBack', 'Back'], ['uiTabL', 'Tab left'], ['uiTabR', 'Tab right'], ['uiUp', 'Up'], ['uiDown', 'Down']] as [ActionId, string][]) out.push(`| ${l} | ${list(m, a, 'kbm', 'xbox')} | ${list(m, a, 'pad', 'xbox')} | ${list(m, a, 'pad', 'playstation')} |`);
  out.push('', '## Intentional shared bindings (not reported as conflicts)',
    '- Pad X: Light + Interact (tap vs hold) and Light + Reload while aiming.',
    '- Pad B + Y: a quick chord sends one execution input. Release both buttons to use it again. B still dodges and Y still performs a heavy attack when pressed alone.',
    '- Q: Quick-swap (tap) + Weapon radial (hold). D-pad ↑: Cycle ranged (tap) + Weapon radial (hold). D-pad →: Cycle belt (tap) + Companion radial (hold). View/Touchpad: Codex (tap) + Map (hold).',
    '- 1 / 2: Abilities, and the 1 + 2 chord is the Ultimate alternate. An ability key waits up to 90 ms (or until it is released) for its partner, so pressing both "together" never casts an ability first.',
    '- Cross-context duplicates (E for Interact and Tab-right in menus) are allowed (§22.4).', '',
    '## Gameplay rules tied to inputs (v0.7)',
    '- **Scouting Slip**: hold Interact at the Paper-Bird Loft desk, 500 Valor, **once per round**.',
    '- **Dousing a Cultist rite circle**: hold Interact at the circle **while carrying water** (fill a pail at a water barrel or hose; the pail sits in belt slot 2).',
    '- **Wayward Consumed**: after **5 s at max Wrath**, or after **3 Send Backs within 10 s**. Choosing Mercy clears it.',
    '- **Controller Codex** is on **View/Select** (Touchpad on PlayStation): tap = Codex, hold = Map.', '');
  return out.join('\n');
}
