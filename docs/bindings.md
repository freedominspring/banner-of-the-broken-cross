# Default bindings (design doc v0.7, §22 is authoritative)

<!-- GENERATED from src/engine/input/actions.ts defaultBindings() by src/engine/input/bindings-doc.ts. Do not edit by hand:
     UPDATE_BINDINGS=1 npx vitest run tests/bindings-doc.test.ts -->

Context rules live in `src/game/command.ts` (`CommandResolver`). Settings lets you rebind gameplay inputs (§22.4), including the execution key. The controller execution chord is fixed. **P / Menu opens Pause. Backspace goes back. Escape belongs to fullscreen/pointer lock.**
Draw any firearm to switch to first person. Look with the mouse, right stick or a touch swipe, and hold Aim for the sights. Stow it to return to the third-person follow camera. On Windows and in a desktop browser, click the game to capture the mouse and move it to look in either view. The right stick also turns either camera. Aim bows and magic over the shoulder. Mouse or stick direction selects radial options.
Gestures: **Tap** fires on release before 0.3 s; **Hold** fires once held 0.3 s (View/Select: 0.4 s); **×2** is a double-tap.

| Action | KB+M | Xbox | PlayStation | Notes |
|---|---|---|---|---|
| Light attack | LMB / J | X | □ | KB+M: Melee mode (LMB fires in Gun/Magic mode); J always melee. Pad: Not aiming. Shares X with Interact |
| Heavy attack (hold to charge) | RMB / K | Y | △ | KB+M: Melee mode (RMB aims in Gun/Magic mode). Pad: Not aiming |
| Melee streak execution | N | B+Y | ○+△ | KB+M: Melee mode; rebind in Settings. Pad: Press both together without aiming. Touch: More → Execute |
| Parry (tap) / Block (hold) | Shift / Mouse4 | RB | R1 |  |
| Jump | Space | A | ✕ | KB+M: Short hop (~1 m); Light in the air = downward strike |
| Dodge / Roll | Alt | B | ○ | KB+M: Alt's browser default suppressed in gameplay; double-tap direction optional |
| Sprint | Ctrl | L3 | L3 |  |
| Aim down sights / over the shoulder | — | LT | L2 | KB+M: RMB in Gun/Magic mode (game layer). Pad: Trigger threshold 0.35 |
| Fire | — | RT | R2 | KB+M: LMB in Gun/Magic mode (game layer) |
| Reload / vent (again in the window = active reload) | R | — | — | Pad: Tap X with a firearm drawn or while aiming. Touch has a Reload button in Gun mode |
| Alt-fire | MMB / G | — | — | Pad: Y while aiming (game layer) |
| Quick melee | V | — | — | Pad: Release LT, then X |
| Shoulder swap | Mouse5 / H | — | — | Pad: R3 while aiming (game layer) |
| Cycle combat mode (Melee → Gun → Magic) | Wheel↓ / Wheel↑ | — | — |  |
| Quick-swap Melee ↔ last ranged | Q | — | — | KB+M: Tap (< 0.3 s) |
| Weapon radial | Hold Q | Hold D↑ | Hold D↑ | KB+M: Mouse direction picks; time slows to 30% (off on Legend). Pad: Right stick picks; time slows to 30% |
| Swap within mode (Signature ↔ Spoil, Gun A ↔ Gun B) | X | — | — |  |
| Cycle active ranged weapon (Gun A → Gun B → Magic) | — | D↑ | D↑ | Pad: Tap (< 0.3 s) |
| Swap melee weapon | — | D← | D← |  |
| Ability 1 | 1 | LB+X | L1+□ |  |
| Ability 2 | 2 | LB+Y | L1+△ |  |
| Ultimate | T / 1+2 | LB+RB | L1+R1 | KB+M: Only at Perfect tier. 1 + 2 together is the alternate |
| Interact | E / F | X | □ | KB+M: Hold 0.4 s to confirm every purchase and repair; finishers/ripostes are a tap. Pad: Hold X 0.4 s at a prompt; tap to Light attack or reload a drawn firearm (finisher prompt: tap = finisher). Available from the hip |
| Lock-on / switch target | Tab | R3 | R3 |  |
| Consumable belt slot 1 | 3 | — | — |  |
| Consumable belt slot 2 | 4 | — | — |  |
| Consumable belt slot 3 | 5 | — | — |  |
| Consumable belt slot 4 | 6 | — | — |  |
| Cycle consumable belt | — | D→ | D→ | Pad: Tap (< 0.3 s); holding D-pad → opens the companion radial |
| Use selected consumable | — | D↓ | D↓ |  |
| Companion command radial | C | Hold D→ | Hold D→ | KB+M: Hold; mouse selects the slice. Pad: Hold; right stick selects |
| Ping / marker | Z | — | — | Pad: RB double-tap, optional and off by default (Settings) |
| Codex / journal | B | View | Touchpad | KB+M: Works in gameplay and menus. Pad: View/Select tap (Touchpad tap on PlayStation) |
| Map / landmarks | M | Hold View | Hold Touchpad | Pad: View/Select hold 0.4 s (Touchpad hold) |
| Pause / Menu | P | Menu | Options | KB+M: P is the guaranteed fallback (not rebindable); Backspace goes back |

## Menus
| Action | KB+M | Xbox | PlayStation |
|---|---|---|---|
| Confirm | Enter / Space | A | ✕ |
| Back | Bksp | B | ○ |
| Tab left | Q | LB | L1 |
| Tab right | E | RB | R1 |
| Up | ↑ / W | D↑ / Axis1− | D↑ / Axis1− |
| Down | ↓ / S | D↓ / Axis1+ | D↓ / Axis1+ |

## Intentional shared bindings (not reported as conflicts)
- Pad X: Light + Interact (tap vs hold) and Light + Reload while aiming.
- Pad B + Y: a quick chord sends one execution input. Release both buttons to use it again. B still dodges and Y still performs a heavy attack when pressed alone.
- Q: Quick-swap (tap) + Weapon radial (hold). D-pad ↑: Cycle ranged (tap) + Weapon radial (hold). D-pad →: Cycle belt (tap) + Companion radial (hold). View/Touchpad: Codex (tap) + Map (hold).
- 1 / 2: Abilities, and the 1 + 2 chord is the Ultimate alternate. An ability key waits up to 90 ms (or until it is released) for its partner, so pressing both "together" never casts an ability first.
- Cross-context duplicates (E for Interact and Tab-right in menus) are allowed (§22.4).

## Gameplay rules tied to inputs (v0.7)
- **Scouting Slip**: hold Interact at the Paper-Bird Loft desk, 500 Valor, **once per round**.
- **Dousing a Cultist rite circle**: hold Interact at the circle **while carrying water** (fill a pail at a water barrel or hose; the pail sits in belt slot 2).
- **Wayward Consumed**: after **5 s at max Wrath**, or after **3 Send Backs within 10 s**. Choosing Mercy clears it.
- **Controller Codex** is on **View/Select** (Touchpad on PlayStation): tap = Codex, hold = Map.
