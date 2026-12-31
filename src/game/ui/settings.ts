// Persistent options + the Settings menu (Controls with rebinding, Camera, Gameplay/Accessibility, Audio, Subtitles).
import { bindingEq, defaultSettings, defaultBindings, GAMEPLAY_ACTIONS, InputMapper, PAD, REBINDABLE, type Settings, type BindingMap, type ActionId, type Binding } from '../../engine/input/actions';
import { bindingLabel } from '../../engine/input/glyphs';
import { defaultSubtitleSettings, type SubtitleSettings } from './subtitles';
import { MenuPanel, type Item } from './menu';
import { padTypeOf } from './theme';
import type { AudioEngine, Bus } from '../../engine/audio';
import type { BrowserDevices } from '../../engine/input/devices';
import { defaultGraphics, normalizeGraphics, RESOLUTIONS, WINDOW_SIZES, GRAPHICS_PRESETS, gameDisplay, setGameDisplay, setGameWindowSize, confirmGameDisplay, type DisplayStatus, type DisplayMode, type GraphicsOptions } from '../../engine/render/graphics';
import { nativeAndroid } from '../../engine/native-android';
import { isTouchEnvironment, loadTouchOptions, saveTouchOptions, defaultTouchOptions } from '../../engine/input/mobile-input';

export interface GameOptions {
  input: Settings; bindings: BindingMap;
  camera: { fov: number; shoulder: number; distance: number };
  fx: { shake: number; flashes: boolean; gore: boolean; particles: number; hitstop: boolean };
  hud: { damageNumbers: boolean; hitmarkers: boolean; scale: number; crosshair: 'dot' | 'cross' | 'circle' };
  audio: Record<Bus, number> & { mono: boolean };
  subtitles: SubtitleSettings;
  graphics: GraphicsOptions;
}
const KEY = 'barbelo.options.v1';
export function defaultOptions(): GameOptions {
  return { input: defaultSettings(), bindings: defaultBindings(), camera: { fov: 70, shoulder: 0.55, distance: 4.2 }, fx: { shake: 1, flashes: true, gore: true, particles: GRAPHICS_PRESETS.lowest.particles, hitstop: true },
    hud: { damageNumbers: true, hitmarkers: true, scale: 1, crosshair: 'cross' }, audio: { master: 0.8, music: 0.55, sfx: 1, ui: 0.8, vo: 1, ambience: 0.7, mono: false }, subtitles: defaultSubtitleSettings(), graphics: defaultGraphics() };
}
export function loadOptions(): GameOptions {
  const d = defaultOptions(); try { const s = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    // Pause/back are reserved menu controls, not user-rebindable actions. Migrate
    // old Escape defaults without disturbing any custom gameplay binding.
    const bindings: BindingMap = { ...d.bindings, ...s.bindings, pause: d.bindings.pause, uiBack: d.bindings.uiBack };
    const existing = s.bindings?.execution?.kbm;
    const occupied = GAMEPLAY_ACTIONS.some(a => a !== 'execution' && Array.isArray(bindings[a]?.kbm)
      && bindings[a].kbm.some(b => bindingEq(b, d.bindings.execution.kbm[0])));
    bindings.execution = { pad: d.bindings.execution.pad, kbm: Array.isArray(existing) ? existing : occupied ? [] : d.bindings.execution.kbm };
    return { input: { ...d.input, ...s.input }, bindings, camera: { ...d.camera, ...s.camera }, fx: { ...d.fx, ...s.fx }, hud: { ...d.hud, ...s.hud }, audio: { ...d.audio, ...s.audio }, subtitles: { ...d.subtitles, ...s.subtitles }, graphics: normalizeGraphics(s.graphics) };
  } catch { return d; }
}
export function saveOptions(o: GameOptions) { try { localStorage.setItem(KEY, JSON.stringify(o)); localStorage.setItem('barbelo.subtitles', JSON.stringify(o.subtitles)); } catch { /* */ } }

const ACTION_LABEL: Partial<Record<ActionId, string>> = { attackLight: 'Light attack', attackHeavy: 'Heavy attack', execution: 'Execution', block: 'Block / Parry', dodge: 'Dodge', jump: 'Jump', codex: 'Codex', sprint: 'Sprint', aimRanged: 'Aim', fireRanged: 'Fire', reload: 'Reload', altFire: 'Alt-fire', cycleMode: 'Cycle mode', quickSwap: 'Quick swap', swapInMode: 'Swap in mode', quickMelee: 'Quick melee', swapMelee: 'Swap melee', cycleRanged: 'Cycle ranged', shoulderSwap: 'Shoulder swap', interact: 'Interact (hold to buy)', ability1: 'Ability 1', ability2: 'Ability 2', ultimate: 'Ultimate', lockOn: 'Lock-on', consumable1: 'Belt slot 1', consumable2: 'Belt slot 2', consumable3: 'Belt slot 3', consumable4: 'Belt slot 4', consumableCycle: 'Cycle belt', consumableUse: 'Use belt item', weaponRadial: 'Weapon radial', companionRadial: 'Companion radial', pingMarker: 'Ping / marker', map: 'Map' } as Partial<Record<ActionId, string>>;
const pct = (v: number) => Math.round(v * 100) + '%';

export function openSettings(parent: HTMLElement, ctx: { opts: GameOptions; mapper?: InputMapper; devices?: BrowserDevices; audio: AudioEngine; onClose: () => void; onReplayIntro?: () => void; apply: () => void }) {
  const o = ctx.opts; const save = () => { saveOptions(o); ctx.apply(); };
  let touchOptions = loadTouchOptions(); const saveTouch = () => { touchOptions = saveTouchOptions(touchOptions); };
  const sl = (label: string, get: () => number, set: (v: number) => void, min: number, max: number, step: number, fmt?: (v: number) => string): Item => ({ kind: 'slider', label, get, set: v => { set(v); save(); }, min, max, step, fmt });
  const tg = (label: string, get: () => boolean, set: (v: boolean) => void, hint?: string): Item => ({ kind: 'toggle', label, get, set: v => { set(v); save(); }, hint });
  let panel: MenuPanel, stopCapture: (() => void) | undefined;
  let spriteResolutionMessage = 'Changes load smaller/larger textures without restarting the match.';
  const spriteResolutionStatus = (event: Event) => {
    if (panel.closed) return;
    const detail = (event as CustomEvent<{resolution: GraphicsOptions['spriteResolution']; message: string; error?: boolean}>).detail;
    if (!detail || !['lowest','low','original'].includes(detail.resolution) || typeof detail.message !== 'string') return;
    spriteResolutionMessage = detail.message;
    if (detail.error) {
      // In-game rollback belongs to the match even after this panel closes.
      // A standalone settings host can still report an error via this event.
      if(o.graphics.spriteResolution!==detail.resolution){
        o.graphics.spriteResolution=detail.resolution;
        saveOptions(o);
      }
      ctx.audio.play('ui.error');
    }
    panel.refresh();
  };
  let display:DisplayStatus={mode:'windowed',native:false,exclusiveSupported:false,width:window.innerWidth,height:window.innerHeight}, displayBusy = false, displayMessage = '',windowSize:typeof WINDOW_SIZES[number]='1280x720';
  let preview: {previous:DisplayMode;deadline:number} | undefined,previewTimer:ReturnType<typeof setInterval> | undefined;
  const refreshDisplay = () => { void gameDisplay().then(value => { display=value; if (!panel.closed) panel.refresh(); }).catch(() => {}); };
  const changeDisplay = async (mode:DisplayMode) => {
    if (displayBusy) return; displayBusy = true; displayMessage = 'Switching display…';
    const previous=display.mode;
    try { display=await setGameDisplay(mode,display.exclusiveSupported); displayMessage = '';
      if(display.exclusiveSupported){preview={previous,deadline:Date.now()+15000};clearInterval(previewTimer);previewTimer=setInterval(()=>{
        if(preview&&Date.now()>=preview.deadline){preview=undefined;clearInterval(previewTimer);refreshDisplay();}
        else if(preview&&!panel.closed){const countdown=panel.root.querySelector<HTMLElement>('[data-label="Confirm display"] .v');if(countdown)countdown.textContent=`Keep this mode? Reverts automatically in ${Math.max(0,Math.ceil((preview.deadline-Date.now())/1000))} seconds.`;}
      },1000);}
    }
    catch (error) { displayMessage = `Display change refused: ${error instanceof Error?error.message:'unsupported mode'}. Windowed mode remains available; browsers may require a direct click or Enter.`; refreshDisplay(); ctx.audio.play('ui.error'); }
    finally { displayBusy = false; if (!panel.closed) panel.refresh(); }
  };
  const clearPreview=()=>{preview=undefined;clearInterval(previewTimer);};
  const confirmDisplay=async()=>{await confirmGameDisplay();clearPreview();if(!panel.closed)panel.refresh();};
  const revertDisplay=async()=>{const previous=preview?.previous;clearPreview();if(previous)display=await setGameDisplay(previous);if(!panel.closed)panel.refresh();};
  const capture = (action: ActionId, dev: 'kbm' | 'pad') => {
    const connectedPads = () => [...(navigator.getGamepads?.() ?? [])].filter(pad => pad?.connected);
    const pad = dev === 'pad' ? connectedPads()[0] : undefined;
    if (dev === 'pad' && !pad) {
      panel.setCapture('Connect a controller, then select a control to rebind.');
      ctx.audio.play('ui.error');
      return;
    }
    let raf = 0;
    let previous = pad?.buttons.map(button => button.pressed) ?? [];
    const done = (binding: Binding | null, message?: string) => {
      if (!stopCapture || panel.closed) return;
      stopCapture();
      if (binding?.type === 'key' && ['KeyI', 'KeyL', 'KeyO', 'KeyP', 'F3'].includes(binding.code)) {
        message = bindingLabel(binding) + ' is reserved for menus or display controls. Choose another key.';
        binding = null;
        ctx.audio.play('ui.error');
      }
      if (binding) {
        const mapper = ctx.mapper ?? new InputMapper(o.bindings, o.input);
        const conflicts = mapper.rebind(action, 0, binding, 'swap');
        o.bindings = mapper.bindings; save();
        if (conflicts.length) ctx.audio.play('ui.notify');
      }
      panel.refresh();
      panel.setCapture(message);
    };
    const onKey = (event: KeyboardEvent) => {
      const code = event.code;
      if (code === 'Escape' || code === 'Tab') return;
      if (event.repeat) { event.preventDefault(); event.stopImmediatePropagation(); return; }
      if (event.target instanceof HTMLElement && event.target.classList.contains('bh-cancel-rebind') && (code === 'Enter' || code === 'Space')) {
        event.preventDefault(); event.stopImmediatePropagation(); done(null); return;
      }
      if (code !== 'Backspace' && (dev === 'pad' || ctx.devices)) return;
      event.preventDefault(); event.stopImmediatePropagation();
      done(code === 'Backspace' ? null : { type: 'key', code });
    };
    const disconnected = () => done(null, 'Controller disconnected. Rebinding canceled.');
    const onDisconnect = (event: GamepadEvent) => { if (event.gamepad.index === pad?.index) disconnected(); };
    stopCapture = () => {
      if (ctx.devices) ctx.devices.capture = null;
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('gamepaddisconnected', onDisconnect);
      stopCapture = undefined;
    };
    const message = dev === 'pad' ? 'Press a controller button to bind it. Start or Backspace cancels.'
      : (ctx.devices ? 'Press a key or mouse button.' : 'Press a key.') + ' Backspace or controller Back / Start cancels.';
    panel.setCapture(message, () => done(null), dev === 'pad');
    window.addEventListener('keydown', onKey, true);
    if (pad) {
      window.addEventListener('gamepaddisconnected', onDisconnect);
      const poll = () => {
        const current = connectedPads().find(candidate => candidate?.index === pad.index && candidate.id === pad.id);
        if (!current) return disconnected();
        const pressed = current.buttons.map(button => button.pressed), fresh = (index: number) => pressed[index] && !previous[index];
        if (fresh(PAD.MENU)) return done(null);
        const index = pressed.findIndex((_, index) => fresh(index));
        if (index >= 0) return done({ type: 'padButton', index });
        previous = pressed;
        raf = requestAnimationFrame(poll);
      };
      raf = requestAnimationFrame(poll);
    } else if (ctx.devices) {
      ctx.devices.capture = (code, mouse) => {
        if (code === 'Escape' || code === 'Tab') return;
        if (code === 'Backspace') done(null);
        else if (code) done({ type: 'key', code });
        else if (mouse !== null) done({ type: 'mouse', button: mouse });
      };
    }
  };
  const padLabel = (binding: Binding) => {
    const current = [...(navigator.getGamepads?.() ?? [])].find(pad => pad?.connected);
    return bindingLabel(binding, current ? padTypeOf(current.id) : ctx.mapper?.padType);
  };
  const binds = (dev: 'kbm' | 'pad'): Item[] => [
    ...REBINDABLE.filter(a => ACTION_LABEL[a]).map((a): Item => a === 'execution' && dev === 'pad'
      ? { kind: 'text', label: 'Execution (pad)', body: 'Press ' + padLabel(o.bindings.execution.pad[0]) + ' together without aiming.' }
      : { kind: 'bind', label: (ACTION_LABEL[a] ?? a) + (dev === 'pad' ? ' (pad)' : ''), value: () => (o.bindings[a]?.[dev] ?? []).map(b => dev === 'pad' ? padLabel(b) : bindingLabel(b)).join(' / ') || '—', action: () => capture(a, dev) }),
    { kind: 'button', label: 'Reset to defaults', action: () => { const d = defaultBindings(); o.bindings = d; if (ctx.mapper) ctx.mapper.bindings = d; save(); panel.refresh(); } },
  ];
  panel = new MenuPanel(parent, {
    title: 'Settings', id: 'settings-menu', nativeControls: true, sound: id => ctx.audio.play(id), onDispose: () => { stopCapture?.();void revertDisplay().catch(()=>{}); document.removeEventListener('fullscreenchange', refreshDisplay); window.removeEventListener('focus', refreshDisplay); window.removeEventListener('barbelo-displaychange', refreshDisplay); window.removeEventListener('barbelo-sprite-resolution-status', spriteResolutionStatus); }, onBack: () => { panel.close(); ctx.onClose(); },
    tabs: [
      { name: 'Graphics', items: () => [
        { kind: 'text', label: 'Display', body: `${display.mode==='exclusive'?'Exclusive fullscreen · Direct3D':display.mode==='borderless'?'Fullscreen (borderless)':'Windowed / browser tab'}. Render resolution below controls pixel quality, not window size or monitor resolution.` },
        ...(nativeAndroid() ? [{kind:'text' as const,label:'Android display',body:'Immersive landscape fullscreen. Android Back opens the game menu or returns from the current menu.'}] : [{ kind:'choice' as const,label:'Display mode',get:()=>display.mode,set:(value:string)=>{void changeDisplay(value as DisplayMode);},disabled:displayBusy||!!preview,options:[{v:'windowed',label:display.native?'Windowed':'Browser tab'},{v:'borderless',label:display.native?'Fullscreen (borderless)':'Browser fullscreen'},...(display.exclusiveSupported?[{v:'exclusive',label:'Fullscreen (exclusive · Direct3D)'}]:[])] },
        { kind: 'button' as const, label: 'Toggle fullscreen', action: () => { void changeDisplay(display.mode==='windowed'?(display.exclusiveSupported?'exclusive':'borderless'):'windowed'); }, disabled: displayBusy||!!preview, hint: 'Native: F11 toggles exclusive fullscreen. Escape leaves fullscreen / mouse capture; P opens the game menu.' }]),
        ...(preview?[{kind:'text' as const,label:'Confirm display',body:`Keep this mode? Reverts automatically in ${Math.max(0,Math.ceil((preview.deadline-Date.now())/1000))} seconds.`},{kind:'button' as const,label:'Keep display mode',action:()=>{void confirmDisplay();}},{kind:'button' as const,label:'Revert display mode',action:()=>{void revertDisplay().catch(()=>{});}}]:[]),
        ...(display.native&&!nativeAndroid()?[{kind:'choice' as const,label:'Window size',get:()=>windowSize,set:(value:string)=>{windowSize=value as typeof WINDOW_SIZES[number];},options:WINDOW_SIZES.map(v=>({v,label:v.replace('x',' × ')})),disabled:display.mode!=='windowed'||displayBusy||!!preview},{kind:'button' as const,label:'Apply window size',disabled:display.mode!=='windowed'||displayBusy||!!preview,action:()=>{if(displayBusy)return;displayBusy=true;void setGameWindowSize(windowSize).then(value=>{display=value;displayMessage='';}).catch(error=>{displayMessage=String(error);}).finally(()=>{displayBusy=false;if(!panel.closed)panel.refresh();});}}]:[]),
        ...(displayMessage ? [{ kind: 'text' as const, label: 'Display status', body: displayMessage }] : []),
        { kind: 'choice', label: 'Graphics preset', get: () => Object.entries(GRAPHICS_PRESETS).find(([,p]) => p.resolution===o.graphics.resolution && p.renderScale===o.graphics.renderScale && p.spriteQuality===o.graphics.spriteQuality && p.spriteResolution===o.graphics.spriteResolution && p.sceneryDetail===o.graphics.sceneryDetail && p.frameLimit===o.graphics.frameLimit && p.lights===o.graphics.lights && p.particles===o.fx.particles)?.[0] ?? 'custom', set: v => {
          const preset = GRAPHICS_PRESETS[v as keyof typeof GRAPHICS_PRESETS]; if (!preset) return;
          const {particles,...graphics}=preset; Object.assign(o.graphics,graphics); o.fx.particles=particles; save();
        }, options: [{v:'custom',label:'Custom'},...Object.keys(GRAPHICS_PRESETS).map(v=>({v,label:v[0].toUpperCase()+v.slice(1)}))] },
        { kind: 'choice', label: 'Render resolution', get: () => o.graphics.resolution, set: v => { o.graphics.resolution = v as GraphicsOptions['resolution']; save(); }, options: RESOLUTIONS.map(v => ({v,label:v==='native'?'Native / match window':v.replace('x',' × ')})) },
        sl('Render scale', () => o.graphics.renderScale, v => { o.graphics.renderScale = v; }, .5, 1.5, .05, pct),
        { kind: 'choice', label: 'Sprite resolution', get: () => o.graphics.spriteResolution, set: v => { o.graphics.spriteResolution = v as GraphicsOptions['spriteResolution']; save(); }, options: [{v:'lowest',label:'Lowest · quarter resolution'},{v:'low',label:'Low · half resolution'},{v:'original',label:'Original · full resolution'}] },
        { kind: 'text', label: 'Sprite texture loading', body: spriteResolutionMessage },
        { kind: 'choice', label: 'Sprite filtering', get: () => o.graphics.spriteQuality, set: v => { o.graphics.spriteQuality = v as GraphicsOptions['spriteQuality']; save(); }, options: [{v:'pixel',label:'Retro / crisp pixels'},{v:'smooth',label:'Smooth / linear filtering'},{v:'high',label:'High / enhanced filtering'}] },
        { kind: 'choice', label: 'Dynamic lighting', get: () => String(o.graphics.lights), set: v => { o.graphics.lights = Number(v) as GraphicsOptions['lights']; save(); }, options: [{v:'4',label:'Low · 4 lights'},{v:'8',label:'Medium · 8 lights'},{v:'16',label:'High · 16 lights'}] },
        { kind:'choice',label:'Scenery detail',get:()=>o.graphics.sceneryDetail,set:v=>{o.graphics.sceneryDetail=v as GraphicsOptions['sceneryDetail'];save();},options:[{v:'low',label:'Low · simpler materials'},{v:'high',label:'High · detailed materials'}] },
        sl('Effects density', () => o.fx.particles, v => { o.fx.particles = v; }, 0, 1.5, .25, pct),
        { kind: 'choice', label: 'Frame-rate limit', get: () => String(o.graphics.frameLimit), set: v => { o.graphics.frameLimit = Number(v) as GraphicsOptions['frameLimit']; save(); }, options: [{v:'0',label:'Display refresh rate'},{v:'30',label:'30 FPS'},{v:'60',label:'60 FPS'},{v:'120',label:'120 FPS'}] },
        tg('Adaptive combat resolution', () => o.graphics.adaptiveCombatResolution, v => { o.graphics.adaptiveCombatResolution = v; },
          'Lower 3D resolution temporarily when combat slows down.'),
        tg('Show FPS', () => o.graphics.showFps, v => { o.graphics.showFps = v; }),
        { kind: 'text', label: 'Quality & performance', body: 'Sprite resolution loads smaller source images: Lowest is 25%, Low is 50%, and Original is 100% of the source width and height. Smaller images reduce loading and texture memory. Sprite filtering controls how those pixels are sampled; it does not restore detail. Render resolution and scale control the scene pixel budget. High filtering uses anisotropy where supported. Presets preserve directions, equipment, animation timing, enemies and rewards.' },
        { kind: 'button', label: 'Reset graphics', action: () => { o.graphics=defaultGraphics(); o.fx.particles=GRAPHICS_PRESETS.lowest.particles; save(); panel.refresh(); } },
      ] },
      { name: 'Controls', items: () => [
        sl('Mouse sensitivity', () => o.input.mouseSens, v => { o.input.mouseSens = v; }, 0.5, 8, 0.25, v => v.toFixed(2)),
        sl('Aim sensitivity multiplier', () => o.input.aimSensMult, v => { o.input.aimSensMult = v; }, 0.2, 1.5, 0.05, pct),
        tg(nativeAndroid() ? 'Invert X (mouse/controller)' : 'Invert X', () => o.input.invertX, v => { o.input.invertX = v; }),
        tg(nativeAndroid() ? 'Invert Y (mouse/controller)' : 'Invert Y', () => o.input.invertY, v => { o.input.invertY = v; }),
        sl('Stick look speed (horizontal)', () => o.input.lookSpeedH, v => { o.input.lookSpeedH = v; }, 60, 400, 10, v => v + '°/s'),
        sl('Stick look speed (vertical)', () => o.input.lookSpeedV, v => { o.input.lookSpeedV = v; }, 40, 300, 10, v => v + '°/s'),
        sl('Stick deadzone', () => o.input.deadzone, v => { o.input.deadzone = v; }, 0.02, 0.35, 0.01, pct),
        sl('Vibration', () => o.input.vibration, v => { o.input.vibration = v; }, 0, 1, 0.1, pct),
        tg('Ping on RB double-tap (controller)', () => o.input.padPingDoubleTap, v => { o.input.padPingDoubleTap = v; }),
        tg('Toggle block (instead of hold)', () => o.input.holdToggleBlock, v => { o.input.holdToggleBlock = v; }),
        tg('Toggle sprint', () => o.input.sprintToggle, v => { o.input.sprintToggle = v; }),
      ] },
      ...(isTouchEnvironment() ? [{ name: 'Touch', items: (): Item[] => [
        {kind:'text',label:'Touch controls',body:nativeAndroid()
          ? 'Use MOVE to walk and LOOK to turn. You can also swipe on the look side. Hold Aim for a steadier shot or to aim bows and magic. Weapon switches modes, and More opens secondary actions.'
          : 'Use the joystick to move. With a firearm drawn, swipe the world to look, tap Fire to shoot and tap Reload to refill. Hold Aim for a steadier shot or to aim bows and magic. Use Weapon to switch modes. More opens secondary actions.'},
        {kind:'slider',label:'Touch button size',get:()=>touchOptions.scale,set:v=>{touchOptions.scale=v;saveTouch();},min:.75,max:1.45,step:.05,fmt:pct},
        {kind:'slider',label:'Touch button opacity',get:()=>touchOptions.opacity,set:v=>{touchOptions.opacity=v;saveTouch();},min:.25,max:1,step:.05,fmt:pct},
        {kind:'slider',label:nativeAndroid()?'Touch look sensitivity':'Swipe sensitivity',get:()=>touchOptions.sensitivity,set:v=>{touchOptions.sensitivity=v;saveTouch();},min:.25,max:3,step:.1},
        {kind:'slider',label:nativeAndroid()?'Aimed touch look multiplier':'Aimed swipe multiplier',get:()=>touchOptions.aimSensitivity,set:v=>{touchOptions.aimSensitivity=v;saveTouch();},min:.2,max:1,step:.05,fmt:pct},
        ...(nativeAndroid() ? [
          {kind:'toggle' as const,label:'Invert horizontal look',get:()=>touchOptions.invertX,set:(v:boolean)=>{touchOptions.invertX=v;saveTouch();}},
          {kind:'toggle' as const,label:'Invert vertical look',get:()=>touchOptions.invertY,set:(v:boolean)=>{touchOptions.invertY=v;saveTouch();}},
        ] : []),
        {kind:'toggle',label:'Floating movement joystick',get:()=>touchOptions.floatingStick,set:v=>{touchOptions.floatingStick=v;saveTouch();}},
        {kind:'toggle',label:'Left-handed layout',get:()=>touchOptions.leftHanded,set:v=>{touchOptions.leftHanded=v;saveTouch();}},
        {kind:'toggle',label:'Sprint at full joystick movement',get:()=>touchOptions.autoSprint,set:v=>{touchOptions.autoSprint=v;saveTouch();}},
        {kind:'toggle',label:'Repeat light attacks while holding Attack',get:()=>touchOptions.autoAttack,set:v=>{touchOptions.autoAttack=v;saveTouch();}},
        {kind:'toggle',label:'Show touch controls with a controller',get:()=>touchOptions.showWithController,set:v=>{touchOptions.showWithController=v;saveTouch();}},
        {kind:'button',label:'Reset touch controls',action:()=>{touchOptions=defaultTouchOptions();saveTouch();panel.refresh();}},
      ] }] : []),
      { name: 'Keyboard', items: () => binds('kbm') },
      { name: 'Controller', items: () => binds('pad') },
      { name: 'Camera', items: () => [
        { kind: 'text', label: 'Follow camera', body: 'The camera follows your character automatically. A drawn firearm switches to first person with free look on mouse, right stick or touch. Stow the firearm to return to third person. The right stick still lets you turn the third-person camera. In the Archive, press the controller Lock-on binding (R3 by default) to recenter.' },
        sl('Field of view', () => o.camera.fov, v => { o.camera.fov = v; }, 55, 100, 1, v => v + '°'),
        sl('Camera distance', () => o.camera.distance, v => { o.camera.distance = v; }, 2.8, 6, 0.1, v => v.toFixed(1) + ' m'),
        sl('Shoulder offset', () => o.camera.shoulder, v => { o.camera.shoulder = v; }, 0, 1.2, 0.05, v => v.toFixed(2)),
        sl('Camera shake', () => o.fx.shake, v => { o.fx.shake = v; }, 0, 1.5, 0.1, pct),
      ] },
      { name: 'Gameplay', items: () => [
        tg('Damage numbers', () => o.hud.damageNumbers, v => { o.hud.damageNumbers = v; }),
        tg('Hitmarkers', () => o.hud.hitmarkers, v => { o.hud.hitmarkers = v; }),
        { kind: 'choice', label: 'Crosshair', get: () => o.hud.crosshair, set: v => { o.hud.crosshair = v as 'dot'; save(); }, options: [{ v: 'cross', label: 'Cross' }, { v: 'dot', label: 'Dot' }, { v: 'circle', label: 'Circle' }] },
        sl('HUD scale', () => o.hud.scale, v => { o.hud.scale = v; }, 0.7, 1.5, 0.05, pct),
        tg('Hitstop', () => o.fx.hitstop, v => { o.fx.hitstop = v; }),
        tg('Blood and splatter', () => o.fx.gore, v => { o.fx.gore = v; }),
        tg('Bright flashes', () => o.fx.flashes, v => { o.fx.flashes = v; }, 'Reduces muzzle/parry/finisher flashes'),
        sl('Particle density', () => o.fx.particles, v => { o.fx.particles = v; }, 0, 1.5, 0.25, pct),
        ...(ctx.onReplayIntro ? [{ kind: 'button' as const, label: 'Replay intro', action: () => { panel.close(); ctx.onReplayIntro!(); } }] : []),
      ] },
      { name: 'Audio', items: () => [
        ...(['master', 'music', 'sfx', 'vo', 'ui', 'ambience'] as Bus[]).map(b => sl({ master: 'Master', music: 'Music', sfx: 'Effects', vo: 'Voice', ui: 'Interface', ambience: 'Ambience' }[b], () => o.audio[b], v => { o.audio[b] = v; }, 0, 1, 0.05, pct)),
        tg('Mono audio', () => o.audio.mono, v => { o.audio.mono = v; }),
      ] },
      { name: 'Subtitles', items: () => [
        { kind: 'text', label: 'Subtitles are always on.' },
        { kind: 'choice', label: 'Subtitle size', get: () => o.subtitles.size, set: v => { o.subtitles.size = v as 'medium'; save(); }, options: [{ v: 'small', label: 'Small' }, { v: 'medium', label: 'Medium' }, { v: 'large', label: 'Large' }, { v: 'xl', label: 'Extra large' }] },
        sl('Subtitle background', () => o.subtitles.background, v => { o.subtitles.background = v; }, 0, 1, 0.1, pct),
        tg('Speaker names', () => o.subtitles.speakerNames, v => { o.subtitles.speakerNames = v; }),
      ] },
    ],
  });
  document.addEventListener('fullscreenchange', refreshDisplay); window.addEventListener('focus', refreshDisplay); window.addEventListener('barbelo-displaychange', refreshDisplay); window.addEventListener('barbelo-sprite-resolution-status', spriteResolutionStatus); refreshDisplay();
  return panel;
}
