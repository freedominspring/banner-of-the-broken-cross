// Input → PlayerCommand resolver (§22.2–22.3, v0.6 §26.1–4). Pure logic, unit-tested.
// KB+M uses combat modes (both mouse buttons are melee in Melee mode; RMB aims / LMB fires in Gun & Magic modes).
// Controller has no modes: face buttons are melee, triggers are ranged. Pad X is shared by Light and Interact:
// at a prompt, HOLD X for 0.4s to interact; a TAP is still a Light attack (sent on release), except at a
// finisher/riposte prompt where the tap performs the finisher. While aiming, X reloads and Y alt-fires.
import { INTERACT_HOLD, PAD, type ActionId, type ActionState, type DeviceKind } from '../engine/input/actions';
import { emptyCommand, type PlayerCommand, type CombatMode } from './types';
import type { OrbitCamera } from './render/camera';

export interface InputView {
  get(a: ActionId): ActionState; activeDevice: DeviceKind; move: [number, number];
  padButton?(index: number): { held: boolean; pressed: boolean } | undefined;
}
export interface CommandContext {
  camYaw: number; camPitch: number; eye: [number, number, number];
  mode: CombatMode; promptVisible: boolean; finisherAvailable: boolean; aiming: boolean; firstPerson?: boolean;
  /** raw wheel delta this frame (sign = direction) */
  wheel: number;
}

export function applyCombatView(command: PlayerCommand, camera: OrbitCamera, facing: number, followYaw: number,
  canAim: boolean, look?: readonly [number, number], controllerAim = false) {
  command.aim &&= canAim;
  command.firstPerson = camera.firstPerson;
  const usesView = command.firstPerson || command.aim;
  // Sample one rendered pose so firing uses the eye and angles of the visible reticle.
  command.moveYaw = usesView ? camera.yaw : followYaw;
  command.camYaw = usesView ? camera.aimYaw : facing;
  command.camPitch = usesView ? camera.aimPitch : 0;
  [command.eyeX, command.eyeY, command.eyeZ] = usesView ? camera.aimEye : [NaN, NaN, NaN];
  camera.orientAim(usesView, look, controllerAim);
}

export class CommandResolver {
  /** pad X state machine */
  private xT = -1; private xLatched = false;
  /** KB+M 1 + 2 chord: an ability press waits CHORD_WINDOW for its partner before it is sent */
  private pendAb = -1; private pendT = 0;
  private padExecutionHold: 'open' | 'solo' | 'spent' = 'open';
  private pendingExecution?: { button: typeof PAD.B | typeof PAD.Y; elapsed: number; soloEdge: boolean };
  /** last frame's pad-interact hold (exposed for the HUD radial) */
  padHoldProgress = 0;
  /** UI confirmations must not become a delayed attack/ability after resume. */
  reset() {
    this.xT = -1; this.xLatched = false; this.pendAb = -1; this.pendT = this.padHoldProgress = 0;
    this.padExecutionHold = 'open'; this.pendingExecution = undefined;
  }
  resolve(inp: InputView, ctx: CommandContext, dt: number): PlayerCommand {
    const c = emptyCommand(); const dev = inp.activeDevice; c.device = dev;
    const g = (a: ActionId) => inp.get(a);
    c.moveX = inp.move[0]; c.moveY = inp.move[1]; c.camYaw = ctx.camYaw; c.camPitch = ctx.camPitch; [c.eyeX, c.eyeY, c.eyeZ] = ctx.eye;
    c.dodge = g('dodge').pressed; c.jump = g('jump').pressed; c.sprint = g('sprint').held;
    c.blockPress = g('block').pressed; c.blockHeld = g('block').held;
    c.ability1 = g('ability1').pressed; c.ability2 = g('ability2').pressed; c.ultimate = g('ultimate').pressed;
    c.lockOn = g('lockOn').pressed;
    // v0.7 §26 bindings: belt keys 3–6 / D-pad → tap cycle + ↓ use, radials (Q / D-pad ↑ hold, C / D-pad → hold), ping
    c.consumable = (['consumable1', 'consumable2', 'consumable3', 'consumable4'] as ActionId[]).findIndex(a => g(a).pressed);
    c.consumableCycle = g('consumableCycle').pressed; c.consumableUse = g('consumableUse').pressed;
    c.weaponRadial = g('weaponRadial').held; c.companionRadial = g('companionRadial').held; c.ping = g('pingMarker').pressed;
    if (c.ultimate) { c.ability1 = false; c.ability2 = false; this.pendAb = -1; } // the 1 + 2 chord is the Ultimate alternate
    else this.chordBuffer(c, g, dt);
    const L = g('attackLight'), H = g('attackHeavy');
    if (dev === 'touch') {
      // Dedicated touchscreen Interact is never shared with attack or menu confirm.
      if (ctx.mode === 'melee') { c.light = L.pressed; c.heavyPress = H.pressed; c.heavyHeld = H.held; }
      else { c.aim = g('aimRanged').held || H.held; c.firePress = L.pressed || g('fireRanged').pressed; c.fireHeld = L.held || g('fireRanged').held; }
      c.reload = g('reload').pressed; c.alt = g('altFire').pressed; c.altHeld = g('altFire').held;
      c.quickSwap = g('quickSwap').pressed; c.swapInMode = g('swapInMode').pressed;
      c.cycleMode = g('cycleMode').pressed ? 1 : 0; c.cycleRanged = g('cycleRanged').pressed;
      c.quickMelee = g('quickMelee').pressed; c.swapMelee = g('swapMelee').pressed;
      c.interactPress = g('interact').pressed; c.interactHeld = g('interact').held;
      this.xT = -1; this.padHoldProgress = 0;
    } else if (dev === 'kbm') {
      // J/K always melee; mouse buttons depend on the mode
      const lmb = L.held && L.device === 'kbm'; void lmb;
      const melee = ctx.mode === 'melee';
      const mouseL = inp.get('fireRanged'), mouseR = inp.get('aimRanged'); void mouseL; void mouseR;
      if (melee) { c.light = L.pressed; c.heavyPress = H.pressed; c.heavyHeld = H.held; }
      else { c.aim = H.held; c.firePress = L.pressed; c.fireHeld = L.held; }
      c.reload = g('reload').pressed; c.alt = g('altFire').pressed; c.altHeld = g('altFire').held; c.quickMelee = g('quickMelee').pressed;
      c.cycleMode = ctx.wheel > 0 ? 1 : ctx.wheel < 0 ? -1 : 0; c.quickSwap = g('quickSwap').pressed; c.swapInMode = g('swapInMode').pressed; c.shoulderSwap = g('shoulderSwap').pressed;
      c.interactPress = g('interact').pressed; c.interactHeld = g('interact').held;
      this.xT = -1; this.padHoldProgress = 0;
    } else {
      c.aim = g('aimRanged').held; c.firePress = g('fireRanged').pressed; c.fireHeld = g('fireRanged').held;
      c.cycleRanged = g('cycleRanged').pressed; c.swapMelee = g('swapMelee').pressed;
      if (c.aim) { // while aiming: X = reload, Y = alt-fire, R3 = shoulder swap (interact unavailable)
        c.reload = L.pressed; c.alt = H.pressed; c.altHeld = H.held; c.shoulderSwap = g('lockOn').pressed; c.lockOn = false; this.xT = -1; this.padHoldProgress = 0;
      } else {
        c.heavyPress = H.pressed; c.heavyHeld = H.held;
        const X = L; // attackLight and interact share pad X
        const tap = ctx.firstPerson ? 'reload' : 'light';
        if (ctx.finisherAvailable) { c.interactPress = X.pressed; this.xT = -1; }
        else if (ctx.promptVisible || this.xT >= 0) {
          if (X.pressed) { this.xT = 0; this.xLatched = false; }
          if (this.xT >= 0) {
            if (X.held) { this.xT += dt; if (this.xT >= INTERACT_HOLD) { if (!this.xLatched) { c.interactPress = true; c.interactPrimed = true; this.xLatched = true; } c.interactHeld = true; } }
            else { if (!this.xLatched) c[tap] = true; this.xT = -1; } // a release before the hold completed is a tap
          }
          // interact hold progress shown by the HUD; the sim's own 0.4s confirm starts once the hold disambiguates
          this.padHoldProgress = this.xT >= 0 ? Math.min(1, this.xT / INTERACT_HOLD) : 0;
          // interactHeld must stay true during the sim's confirm timer
          if (this.xLatched && X.held) c.interactHeld = true;
        } else { c[tap] = X.pressed; this.padHoldProgress = 0; }
      }
    }
    const execution = g('execution');
    if (ctx.mode === 'melee' && !c.aim && !c.weaponRadial && !c.companionRadial && execution.device !== 'pad' && execution.pressed) c.execution = true;
    this.resolvePadExecution(c, inp, dt);
    return c;
  }
  private resolvePadExecution(c: PlayerCommand, inp: InputView, dt: number) {
    const b = inp.padButton?.(PAD.B), y = inp.padButton?.(PAD.Y);
    if (!b || !y) { this.padExecutionHold = 'open'; this.pendingExecution = undefined; return; }
    const dodgeIsB = inp.get('dodge').padButton === PAD.B;
    const heavyIsY = inp.get('attackHeavy').padButton === PAD.Y;
    const eligible = c.device === 'pad' && !c.aim && !inp.padButton?.(PAD.LB)?.held && !c.weaponRadial && !c.companionRadial;
    const pending = this.pendingExecution;
    if (!b.held && !y.held) {
      if (eligible && pending?.soloEdge) c[pending.button === PAD.B ? 'dodge' : 'heavyPress'] = true;
      this.padExecutionHold = 'open'; this.pendingExecution = undefined;
      return;
    }
    if (this.padExecutionHold === 'spent') {
      if (dodgeIsB) c.dodge = false;
      if (heavyIsY) c.heavyPress = c.heavyHeld = c.alt = c.altHeld = false;
      if (inp.get('ability2').padButton === PAD.Y) c.ability2 = false;
      return;
    }
    if (!eligible) { this.padExecutionHold = 'solo'; this.pendingExecution = undefined; return; }
    if (this.padExecutionHold === 'solo') return;

    if (pending) pending.elapsed += dt;
    const joined = pending && pending.elapsed <= EXECUTION_CHORD_WINDOW && (pending.button === PAD.B ? y.pressed : b.pressed);
    if (b.held && y.held && (b.pressed && y.pressed || joined)) {
      c.execution = true;
      if (dodgeIsB) c.dodge = false;
      if (heavyIsY) c.heavyPress = c.heavyHeld = false;
      this.padExecutionHold = 'spent'; this.pendingExecution = undefined;
      return;
    }
    if (pending && (pending.elapsed >= EXECUTION_CHORD_WINDOW || !(pending.button === PAD.B ? b.held : y.held))) {
      if (pending.soloEdge) c[pending.button === PAD.B ? 'dodge' : 'heavyPress'] = true;
      this.padExecutionHold = 'solo'; this.pendingExecution = undefined;
      return;
    }
    if (!pending) {
      if (b.pressed) this.pendingExecution = { button: PAD.B, elapsed: 0, soloEdge: c.dodge && dodgeIsB };
      else if (y.pressed) this.pendingExecution = { button: PAD.Y, elapsed: 0, soloEdge: c.heavyPress && heavyIsY };
      else { this.padExecutionHold = 'solo'; return; } // Held before this context, including after a menu resume.
    }
    if (this.pendingExecution?.button === PAD.B && dodgeIsB) c.dodge = false;
    if (this.pendingExecution?.button === PAD.Y && heavyIsY) c.heavyPress = c.heavyHeld = false;
  }
  /** Keys are never pressed on exactly the same frame, so a KB+M ability press is held back for CHORD_WINDOW:
   *  if the other ability key arrives in time it becomes the Ultimate, otherwise the ability is sent late. */
  private chordBuffer(c: PlayerCommand, g: (a: ActionId) => ActionState, dt: number) {
    const a1 = g('ability1'), a2 = g('ability2');
    const kb1 = c.ability1 && a1.device === 'kbm', kb2 = c.ability2 && a2.device === 'kbm';
    if (this.pendAb >= 0) {
      this.pendT += dt;
      const partner = this.pendAb === 0 ? kb2 : kb1;
      if (partner) { c.ultimate = true; c.ability1 = c.ability2 = false; this.pendAb = -1; return; }
      const held = (this.pendAb === 0 ? a1 : a2).held;
      if (this.pendT >= CHORD_WINDOW || !held) { if (this.pendAb === 0) c.ability1 = true; else c.ability2 = true; this.pendAb = -1; }
      return;
    }
    if (kb1 && kb2) { c.ultimate = true; c.ability1 = c.ability2 = false; return; }
    if (kb1 || kb2) { this.pendAb = kb1 ? 0 : 1; this.pendT = 0; c.ability1 = c.ability2 = false; }
  }
}
/** seconds an ability key waits for its chord partner (≈5 frames at 60 Hz) */
export const CHORD_WINDOW = 0.09;
/** A brief reservation lets near-simultaneous B and Y count as one action. */
export const EXECUTION_CHORD_WINDOW = 0.045;
