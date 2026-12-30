import { nativeDesktop } from '../native-desktop';
import { nativeAndroid } from '../native-android';
import { normalizeSpriteResolution, type SpriteResolution } from './sprite-resolution';
export const RESOLUTIONS = ['native', '960x540', '1280x720', '1600x900', '1920x1080', '2560x1440', '3840x2160'] as const;
export const WINDOW_SIZES = ['1024x600','1280x720','1600x900','1920x1080','2560x1440'] as const;
export type DisplayMode = 'windowed' | 'borderless' | 'exclusive';
export interface DisplayStatus { mode: DisplayMode; native: boolean; exclusiveSupported: boolean; width: number; height: number }
export interface GraphicsOptions {
  resolution: typeof RESOLUTIONS[number]; renderScale: number;
  spriteQuality: 'pixel' | 'smooth' | 'high'; lights: 4 | 8 | 16;
  spriteResolution: SpriteResolution;
  sceneryDetail: 'low' | 'high';
  frameLimit: 0 | 30 | 60 | 120; adaptiveCombatResolution: boolean; showFps: boolean;
}
export function defaultGraphics(): GraphicsOptions { const {particles, ...graphics}=GRAPHICS_PRESETS.lowest;return {...graphics,adaptiveCombatResolution:true,showFps:false}; }
/** Validate only new presentation settings; old gameplay/accessibility options survive. */
export function normalizeGraphics(value: Partial<GraphicsOptions> | null | undefined): GraphicsOptions {
  const d = defaultGraphics(), s = value ?? {};
  return {
    resolution: RESOLUTIONS.includes(s.resolution!) ? s.resolution! : d.resolution,
    renderScale: typeof s.renderScale === 'number' && Number.isFinite(s.renderScale) ? Math.max(.5, Math.min(1.5, s.renderScale)) : d.renderScale,
    spriteQuality: ['pixel','smooth','high'].includes(s.spriteQuality!) ? s.spriteQuality! : d.spriteQuality,
    spriteResolution: normalizeSpriteResolution(s.spriteResolution),
    lights: [4,8,16].includes(s.lights!) ? s.lights! : d.lights,
    sceneryDetail: ['low','high'].includes(s.sceneryDetail!) ? s.sceneryDetail! : s.sceneryDetail===undefined && (RESOLUTIONS.includes(s.resolution!) || typeof s.renderScale==='number'&&Number.isFinite(s.renderScale)) ? 'high' : d.sceneryDetail,
    frameLimit: [0,30,60,120].includes(s.frameLimit!) ? s.frameLimit! : d.frameLimit,
    adaptiveCombatResolution: typeof s.adaptiveCombatResolution === 'boolean' ? s.adaptiveCombatResolution : d.adaptiveCombatResolution,
    showFps: typeof s.showFps === 'boolean' ? s.showFps : d.showFps,
  };
}
/** Fit within the chosen pixel budget, preserving the actual viewport aspect.
 * DOM menus/HUD retain native resolution; no monitor mode or window size changes. */
export function renderDimensions(width: number, height: number, dpr: number, graphics: GraphicsOptions, override?: number, maxSize = 8192) {
  if(width<=0 || height<=0)return [1,1] as const;
  const w = Math.max(1, width), h = Math.max(1, height);
  let scale = Math.min(Number.isFinite(dpr) && dpr > 0 ? dpr : 1, 2);
  if (graphics.resolution !== 'native') {
    const [rw,rh] = graphics.resolution.split('x').map(Number); scale = Math.min(rw / w, rh / h);
  }
  scale *= override ?? graphics.renderScale;
  scale = Math.min(scale, maxSize / w, maxSize / h);
  return [Math.max(1, Math.floor(w * scale)), Math.max(1, Math.floor(h * scale))] as const;
}
export const GRAPHICS_PRESETS = {
  lowest: { resolution: '960x540', renderScale: .5, spriteQuality: 'pixel', spriteResolution: 'lowest', sceneryDetail: 'low', lights: 4, frameLimit: 30, particles: 0 },
  performance: { resolution: 'native', renderScale: .65, spriteQuality: 'smooth', spriteResolution: 'lowest', sceneryDetail: 'low', lights: 4, frameLimit: 60, particles: .5 },
  balanced: { resolution: 'native', renderScale: .85, spriteQuality: 'smooth', spriteResolution: 'low', sceneryDetail: 'high', lights: 8, frameLimit: 60, particles: .75 },
  quality: { resolution: 'native', renderScale: 1, spriteQuality: 'smooth', spriteResolution: 'original', sceneryDetail: 'high', lights: 16, frameLimit: 60, particles: 1 },
  ultra: { resolution: 'native', renderScale: 1.25, spriteQuality: 'high', spriteResolution: 'original', sceneryDetail: 'high', lights: 16, frameLimit: 120, particles: 1.25 },
} as const;

/** Preserve the cap's cadence across non-divisible display refresh rates.
 * Simulation still receives the real elapsed time between rendered frames. */
export class FramePacer {
  private limit = 0; private next = 0;
  shouldRender(now: number, limit: GraphicsOptions['frameLimit']) {
    if (!limit) { this.limit = 0; this.next = 0; return true; }
    const interval = 1000 / limit;
    if (this.limit !== limit) { this.limit = limit; this.next = now + interval; return true; }
    if (now + .5 < this.next) return false;
    this.next += interval;
    // A long stall/background tab must not create a catch-up rendering burst.
    if (this.next < now) this.next = now + interval;
    return true;
  }
}

const COMBAT_RESOLUTION_STEPS = [1, .85, .7, .6] as const;

/** Lower the 3D budget after repeated slow frames, and recover between fights. */
export class CombatRenderScale {
  private level = 0;
  private samples = 0;
  private sampleMs = 0;
  private quietMs = 0;

  get factor() { return COMBAT_RESOLUTION_STEPS[this.level]; }

  reset() {
    this.level = this.samples = this.sampleMs = this.quietMs = 0;
  }

  sample(gapMs: number, frameLimit: GraphicsOptions['frameLimit'], fighting: boolean) {
    // Ignore app switches and invalid timing without treating them as combat load.
    if (!(gapMs > 0 && gapMs <= 1000)) {
      this.samples = this.sampleMs = this.quietMs = 0;
      return;
    }
    if (!fighting) {
      this.samples = this.sampleMs = 0;
      if (this.level === 0) return;
      this.quietMs += Math.min(gapMs, 100);
      if (this.quietMs >= 750) {
        this.level--;
        this.quietMs = 0;
      }
      return;
    }
    this.quietMs = 0;
    if (this.level === COMBAT_RESOLUTION_STEPS.length - 1) return;
    // A 120 FPS request or an uncapped setting does not imply a fast display.
    const budget = 1000 / (frameLimit === 30 ? 30 : 60);
    this.samples++;
    this.sampleMs += Math.min(gapMs, budget * 2.25);
    if (this.samples < 8 || this.sampleMs < 350) return;
    if (this.sampleMs / this.samples > budget * 1.25) this.level++;
    this.samples = this.sampleMs = 0;
  }
}

interface DesktopBridge { invoke<T>(command: string, args?: Record<string, unknown>): Promise<T> }
function desktopBridge(): DesktopBridge | undefined { return nativeDesktop() ?? (window as Window & { __TAURI_INTERNALS__?: DesktopBridge }).__TAURI_INTERNALS__; }
export async function gameDisplay(): Promise<DisplayStatus> {
  if(nativeAndroid())return {mode:'borderless',native:true,exclusiveSupported:false,width:window.innerWidth,height:window.innerHeight};
  const native=nativeDesktop();if(native)return native.invoke<DisplayStatus>('game_display');
  return {mode:await fullscreenActive()?'borderless':'windowed',native:!!desktopBridge(),exclusiveSupported:false,width:window.innerWidth,height:window.innerHeight};
}
export async function setGameDisplay(mode: DisplayMode, preview = false): Promise<DisplayStatus> {
  if(nativeAndroid()){if(mode!=='borderless')throw new Error('Android uses the app’s immersive fullscreen display.');return gameDisplay();}
  const native=nativeDesktop();if(native){const status=await native.invoke<DisplayStatus>('set_game_display',{mode,preview});if(!preview)rememberDisplay(status.mode);window.dispatchEvent(new Event('barbelo-displaychange'));return status;}
  if(mode==='exclusive')throw new Error('Exclusive fullscreen requires the native Direct3D desktop version.');
  await setGameFullscreen(mode==='borderless');return gameDisplay();
}
export async function confirmGameDisplay() { const native=nativeDesktop();if(native){const status=await native.invoke<DisplayStatus>('confirm_game_display');rememberDisplay(status.mode);} }
export async function setGameWindowSize(size: typeof WINDOW_SIZES[number]): Promise<DisplayStatus> {
  if(!WINDOW_SIZES.includes(size))throw new Error('Unsupported window size');
  const desktop=desktopBridge();if(!desktop)throw new Error('Browser window size is controlled by your browser.');
  const result=await desktop.invoke<DisplayStatus>('set_game_window_size',{size});window.dispatchEvent(new Event('barbelo-displaychange'));return result;
}
export async function fullscreenActive() { if(nativeAndroid())return true;const desktop = desktopBridge(); return desktop ? desktop.invoke<boolean>('game_fullscreen') : !!document.fullscreenElement; }
export async function setGameFullscreen(enabled: boolean) {
  if(nativeAndroid())return true;
  const desktop = desktopBridge();
  if (desktop) {
    const active = await desktop.invoke<boolean>('set_game_fullscreen', { fullscreen: enabled });
    rememberDisplay(active ? nativeDesktop() ? 'exclusive' : 'borderless' : 'windowed');window.dispatchEvent?.(new Event('barbelo-displaychange')); return active;
  }
  if (enabled) { if (!document.fullscreenElement) await document.documentElement.requestFullscreen(); }
  else if (document.fullscreenElement) await document.exitFullscreen();
  const active=!!document.fullscreenElement;rememberDisplay(active?'borderless':'windowed');return active;
}
const DISPLAY_KEY='barbelo.display.v1';
function rememberDisplay(mode: DisplayMode) { try { localStorage.setItem(DISPLAY_KEY, mode); } catch { /* storage may be unavailable */ } }
/** Desktop needs no gesture; browsers must enter fullscreen from real input. */
export async function installStartupDisplay() {
  if(nativeAndroid())return;
  let mode:DisplayMode='borderless';
  try { const saved=localStorage.getItem(DISPLAY_KEY);if(['windowed','borderless','exclusive'].includes(saved!))mode=saved as DisplayMode; } catch { /* fresh default */ }
  if(desktopBridge()) { try { await setGameDisplay(mode); } catch { /* keep the safe windowed surface */ } return; }
  if(mode==='windowed')return;
  let attempted=false;
  const start=(event:Event)=>{
    if(attempted)return;
    if(event.type==='keydown' && !['Enter','Space'].includes((event as KeyboardEvent).code))return;
    attempted=true;
    window.removeEventListener('click',start,true);window.removeEventListener('keydown',start,true);
    void setGameDisplay('borderless').catch(()=>{});
  };
  // Fullscreen consumes the gesture. Let the gameplay mousedown request pointer lock first.
  window.addEventListener('click',start,true);window.addEventListener('keydown',start,true);
}
/** Native window fullscreen is separate from WebView pointer lock/fullscreen.
 * Escape exits only that native display mode, never a game menu. */
export function installDisplayControls() {
  const onKey = (event: KeyboardEvent) => {
    if (event.code === 'Escape' && desktopBridge()) void setGameFullscreen(false).catch(() => {});
  };
  window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
}
