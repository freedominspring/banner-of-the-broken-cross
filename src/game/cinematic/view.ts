// In-engine slideshow player: retro low-res canvas (nearest upscale, scanlines, vignette), Ken Burns pans,
// cut/fade/flash transitions, mandatory subtitles and recorded dialogue. Ordinary
// input cannot skip speech; pause and leaving the introduction stay available.
import { CinematicPlayer, validateIntro, type Slide, type Frame } from './intro';
import type { AudioEngine } from '../../engine/audio';
import { VoiceEngine } from '../../engine/voice';
import { VoiceLineSession } from '../voice-playback';
import { VoiceAudioNotice, waitForVoiceAudio } from '../voice-status';
import { SubtitleLine, type SubtitleSettings } from '../ui/subtitles';

export const RETRO_W = 480, RETRO_H = 270;

/** any keyboard key, mouse button, touch or pad button currently held */
export class AnyInput {
  private keys = new Set<string>(); private buttons = new Set<number>(); private touches = 0; pressedOnce = false;
  private on = (e: Event) => {
    if (e instanceof KeyboardEvent) { if (e.type === 'keydown') { this.keys.add(e.code); this.pressedOnce = true; if (e.code !== 'Tab' && !/^F\d+$/.test(e.code) && !(e.target as Element | null)?.closest?.('button, input, select, textarea, a[href]')) e.preventDefault(); } else this.keys.delete(e.code); }
    else if (e instanceof MouseEvent && !(e instanceof PointerEvent && e.pointerType === 'touch')) { if (e.type === 'mousedown') { this.buttons.add(e.button); this.pressedOnce = true; } else if (e.type === 'mouseup') this.buttons.delete(e.button); }
    else if (e.type === 'touchstart') { this.touches = (e as TouchEvent).touches.length; this.pressedOnce = true; } else if (e.type === 'touchend' || e.type === 'touchcancel') this.touches = (e as TouchEvent).touches.length;
  };
  private evs = ['keydown', 'keyup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'touchcancel'];
  constructor() { for (const t of this.evs) window.addEventListener(t, this.on, { passive: false }); window.addEventListener('blur', this.clear); }
  private clear = () => { this.keys.clear(); this.buttons.clear(); this.touches = 0; };
  padHeld() { const pads = navigator.getGamepads ? navigator.getGamepads() : []; for (const p of pads) if (p?.connected && p.buttons.some(b => b.pressed || b.value > 0.5)) return true; return false; }
  held() { const pad = this.padHeld(); if (pad) this.pressedOnce = true; return this.keys.size > 0 || this.buttons.size > 0 || this.touches > 0 || pad; }
  dispose() { for (const t of this.evs) window.removeEventListener(t, this.on); window.removeEventListener('blur', this.clear); }
}

// ---------------------------------------------------------------- placeholder frames
function rnd(seed: number) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
export function placeholderFrame(name: string, w = 960, h = 540): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!;
  let seed = 0; for (const ch of name) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0; const r = rnd(seed);
  const key = (k: string) => name.includes(k);
  const sky = g.createLinearGradient(0, 0, 0, h);
  const pal = key('storm') ? ['#0b1022', '#2a2f55', '#6a5a8a'] : key('burned') ? ['#140a06', '#3a160a', '#8a3a12'] : key('horde') ? ['#120808', '#3a1010', '#6a2a1a'] : key('doors') ? ['#0d0a06', '#2e2312', '#7a5a2a'] : key('title') ? ['#06070c', '#141a2c', '#3a4a7a'] : ['#0a0b10', '#1e1c22', '#4a3e2e'];
  sky.addColorStop(0, pal[0]); sky.addColorStop(0.6, pal[1]); sky.addColorStop(1, pal[2]); g.fillStyle = sky; g.fillRect(0, 0, w, h);
  const shelves = (n: number, col: string) => { g.fillStyle = col; for (let i = 0; i < n; i++) { const x = r() * w, sw = 40 + r() * 90, sh = h * (0.35 + r() * 0.55); g.fillRect(x, h - sh, sw, sh); g.fillStyle = 'rgba(255,220,160,0.08)'; for (let y = h - sh + 12; y < h; y += 18) g.fillRect(x + 4, y, sw - 8, 3); g.fillStyle = col; } };
  if (key('storm')) { for (let i = 0; i < 4; i++) { g.strokeStyle = `rgba(200,210,255,${0.4 + r() * 0.5})`; g.lineWidth = 2 + r() * 3; g.beginPath(); let x = r() * w, y = 0; g.moveTo(x, y); while (y < h * 0.8) { x += (r() - 0.5) * 70; y += 30 + r() * 40; g.lineTo(x, y); } g.stroke(); }
    g.fillStyle = '#05060c'; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 40) g.lineTo(x, h * 0.8 + Math.sin(x * 0.02 + r()) * 18); g.lineTo(w, h); g.fill(); }
  else if (key('library') || key('birds')) { shelves(14, '#1a140e'); g.fillStyle = 'rgba(255,230,170,0.12)'; for (let i = 0; i < 5; i++) { const x = r() * w; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 60, 0); g.lineTo(x + 180, h); g.lineTo(x + 80, h); g.fill(); }
    if (key('birds')) { g.fillStyle = '#efe6cf'; for (let i = 0; i < 24; i++) { const x = r() * w, y = r() * h * 0.7, s = 6 + r() * 10; g.beginPath(); g.moveTo(x, y); g.lineTo(x - s, y - s * 0.5); g.lineTo(x - s * 0.2, y + s * 0.1); g.lineTo(x + s, y - s * 0.6); g.fill(); } } }
  else if (key('burned')) { shelves(10, '#0a0605'); for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(255,${100 + r() * 100 | 0},30,${r() * 0.8})`; g.fillRect(r() * w, h * 0.5 + r() * h * 0.5, 2, 2); } g.strokeStyle = 'rgba(160,170,190,0.18)'; for (let i = 0; i < 80; i++) { const x = r() * w, y = r() * h; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 4, y + 18); g.stroke(); } }
  else if (key('doors')) { const dw = w * 0.16, dh = h * 0.72; for (const sx of [-1, 1]) { g.fillStyle = '#8a6a2e'; g.fillRect(w / 2 + (sx < 0 ? -dw - 4 : 4), h - dh - 20, dw, dh); g.fillStyle = '#5a4218'; for (let y = 0; y < 5; y++) g.fillRect(w / 2 + (sx < 0 ? -dw + 6 : 14), h - dh + y * dh / 5 - 6, dw - 20, 6); } shelves(6, '#100c08'); }
  else if (key('horde')) { for (let i = 0; i < 40; i++) { const x = r() * w, y = h * 0.55 + r() * h * 0.45, s = 18 + (y / h) * 40; g.fillStyle = '#0a0606'; g.beginPath(); g.arc(x, y - s, s * 0.45, 0, 6.28); g.fill(); g.fillRect(x - s * 0.5, y - s * 0.6, s, s * 1.4); g.fillStyle = '#ff3a1a'; g.fillRect(x - 5, y - s - 2, 3, 2); g.fillRect(x + 2, y - s - 2, 3, 2); } }
  else if (key('heroes')) { const hero = (x: number, col: string, glow: string) => { g.fillStyle = glow; g.beginPath(); g.arc(x, h * 0.55, 70, 0, 6.28); g.fill(); g.fillStyle = col; g.beginPath(); g.arc(x, h * 0.42, 22, 0, 6.28); g.fill(); g.fillRect(x - 28, h * 0.46, 56, h * 0.42); };
    hero(w * 0.3, '#160e0a', 'rgba(255,140,40,0.25)'); hero(w * 0.5, '#0c1020', 'rgba(200,40,50,0.2)'); hero(w * 0.7, '#0c1224', 'rgba(90,160,255,0.3)'); }
  else if (key('title')) { g.fillStyle = 'rgba(120,170,255,0.25)'; g.beginPath(); g.arc(w / 2, h * 0.45, h * 0.35, 0, 6.28); g.fill(); g.font = `bold ${h * 0.11}px Georgia, serif`; g.textAlign = 'center'; g.fillStyle = '#e9d9b0'; g.fillText('BARBELO HORDE', w / 2, h * 0.5); g.font = `${h * 0.04}px Georgia, serif`; g.fillStyle = '#a99c80'; g.fillText('The Library of Barbelo', w / 2, h * 0.58); }
  else shelves(10, '#15110c');
  g.fillStyle = 'rgba(255,255,255,0.35)'; g.font = `${Math.round(h * 0.028)}px monospace`; g.textAlign = 'right'; g.fillText('PLACEHOLDER · ' + name, w - 14, h - 12);
  return c;
}

export interface CinematicOptions { url?: string; audio: AudioEngine | null; subtitles: SubtitleSettings; music?: string | null; parent?: HTMLElement }
/** plays the cinematic in a full-screen overlay; resolves when finished or skipped */
export async function playCinematic(o: CinematicOptions): Promise<{ skipped: boolean; slides: number; errors: string[] }> {
  const url = o.url ?? './cinematics/intro/intro.json'; const base = url.slice(0, url.lastIndexOf('/') + 1);
  let slides: Slide[] = [], errors: string[] = [];
  try { const r = await fetch(url); if (!r.ok) throw new Error('HTTP ' + r.status); ({ slides, errors } = validateIntro(await r.json(), o.audio?.manifest ? id => !!o.audio!.manifest!.events[id] : undefined)); }
  catch (e) { errors = ['intro.json: ' + String(e)]; }
  if (errors.length) console.warn('[cinematic]', errors);
  if (!slides.length) return { skipped: false, slides: 0, errors };
  const parent = o.parent ?? document.body;
  const root = document.createElement('div'); root.id = 'cinematic'; root.dataset.state = 'loading';
  Object.assign(root.style, { position: 'fixed', inset: '0', background: '#000', zIndex: '50', overflow: 'hidden', cursor: 'none' });
  const cv = document.createElement('canvas'); cv.width = RETRO_W; cv.height = RETRO_H;
  Object.assign(cv.style, { position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%,-50%)', imageRendering: 'pixelated', width: 'min(100vw, 177.78vh)', height: 'min(56.25vw, 100vh)' });
  const ring = document.createElement('canvas'); ring.width = ring.height = 96; Object.assign(ring.style, { position: 'absolute', right: '3vw', bottom: '4vh', width: '64px', height: '64px', opacity: '0', transition: 'opacity 150ms' });
  const hint = document.createElement('div'); hint.textContent = 'Dialogue plays in full · P / Start pauses'; Object.assign(hint.style, { position: 'absolute', right: '3vw', bottom: '4vh', color: '#cfc4a8', font: '14px Georgia, serif', opacity: '0.85', textShadow: '0 1px 2px #000' });
  const controls = document.createElement('div'); Object.assign(controls.style, { position: 'absolute', top: '20px', right: '20px', display: 'flex', gap: '12px', cursor: 'auto', zIndex: '1' });
  const pauseButton = document.createElement('button'); pauseButton.id = 'cinematic-pause'; pauseButton.textContent = 'Pause';
  const exitButton = document.createElement('button'); exitButton.id = 'cinematic-exit'; exitButton.textContent = 'Exit introduction';
  for (const button of [pauseButton, exitButton]) Object.assign(button.style, { padding: '10px 16px', color: '#f1ead8', background: '#191510', border: '1px solid #b99a59', minHeight: '44px', cursor: 'pointer' });
  controls.append(pauseButton, exitButton);
  const gate = document.createElement('div'); Object.assign(gate.style, { position: 'absolute', inset: '0', display: 'none', alignItems: 'center', justifyContent: 'center', color: '#e9d9b0', font: '22px Georgia, serif', letterSpacing: '0.1em' }); gate.textContent = 'Press any key or button';
  root.append(cv, ring, hint, controls, gate); parent.appendChild(root);
  const sub = new SubtitleLine(root, o.subtitles, '7vh');
  const input = new AnyInput();
  let cancelled = false;
  let cancelPreparation!: () => void;
  const preparationCancelled = new Promise<null>(resolve => { cancelPreparation = () => { cancelled = true; resolve(null); }; });
  const leavePreparation = () => {
    input.dispose(); sub.remove(); root.remove();
    return { skipped: true, slides: slides.length, errors };
  };
  exitButton.onclick = cancelPreparation;
  pauseButton.disabled = true;
  const g = cv.getContext('2d')!; g.imageSmoothingEnabled = true;
  // load images (or paint placeholders)
  const imgs = await Promise.race([Promise.all(slides.map(async s => {
    try { const im = new Image(); im.src = base + s.image; await im.decode(); return im; } catch { return placeholderFrame(s.image); }
  })), preparationCancelled]);
  if (!imgs) return leavePreparation();
  // browsers need a gesture before audio can start: show a press-to-begin gate when the context is locked
  o.audio?.unlock(); await new Promise(r => setTimeout(r, 30)); // autoplay-permitted shells (Tauri) start immediately
  if (cancelled) return leavePreparation();
  if (o.audio && (!o.audio.ctx || o.audio.ctx.state !== 'running')) {
    root.dataset.state = 'gate'; gate.style.display = 'flex';
    const entered = await Promise.race([new Promise<boolean>(res => { const tick = () => { if (cancelled) return; if (input.held() || input.pressedOnce) { o.audio!.unlock(); res(true); } else requestAnimationFrame(tick); }; tick(); }), preparationCancelled]);
    if (!entered) return leavePreparation();
    gate.style.display = 'none';
  }
  root.dataset.state = 'playing';
  return new Promise(resolve => {
    const soundScope = {};
    const voices = o.audio ? new VoiceEngine(o.audio) : null;
    let voiceNotice: VoiceAudioNotice | undefined;
    const speech = voices ? new VoiceLineSession(voices, (cue, error) => voiceNotice?.show(cue, error), () => waitForVoiceAudio(o.audio!)) : null;
    if (o.audio && speech) voiceNotice = new VoiceAudioNotice(root, o.audio, () => speech.retry());
    let paused = false, padPause = false;
    const pause = (value: boolean) => {
      if (!value) o.audio?.unlock();
      paused = value; speech?.setPaused(value);
      if (value) voices?.pause(); else voices?.resume();
      pauseButton.textContent = value ? 'Resume' : 'Pause'; root.dataset.paused = String(value);
      hint.textContent = value ? 'Paused · P / Start / Resume to continue' : 'Dialogue plays in full · P / Start pauses';
    };
    const background = () => pause(true);
    const visibility = () => { if (document.hidden) pause(true); };
    const key = (event: KeyboardEvent) => { if (event.code === 'KeyP' && !event.repeat) { event.preventDefault(); pause(!paused); } };
    window.addEventListener('blur', background); document.addEventListener('visibilitychange', visibility); window.addEventListener('keydown', key);
    window.addEventListener('gamepaddisconnected', background); window.addEventListener('barbelo-mobile-controller-disconnect', background);
    const player = new CinematicPlayer(slides, {
      sfx: id => o.audio?.play(id, { scope: soundScope }),
      music: id => { void o.audio?.loop('music', id, id ? 2 : 0.6); },
      end: skipped => { root.dataset.state = skipped ? 'skipped' : 'ended'; },
      allowSkip: false,
      canAdvance: index => !slides[index].subtitle || !speech || speech.ready(`intro:${index}`),
    }, o.music === undefined ? 'music.hub' : o.music);
    pauseButton.disabled = false;
    pauseButton.onclick = () => pause(!paused); exitButton.onclick = () => player.cancel();
    if (document.hidden) pause(true);
    (window as any).__cinematic = player;
    let last = performance.now();
    const syncSpeech = (index: number) => {
      const subtitle = slides[index].subtitle;
      void speech?.sync(subtitle ? { key: `intro:${index}`, speaker: subtitle.speaker, text: subtitle.text, required: true } : null);
      if (subtitle && o.audio && (o.audio.busGain.vo <= 0 || o.audio.busGain.master <= 0)) voiceNotice?.show(undefined, 'Voice volume muted');
    };
    const draw = (f: Frame) => {
      g.fillStyle = '#000'; g.fillRect(0, 0, RETRO_W, RETRO_H);
      const paint = (idx: number, pan: [number, number, number], alpha: number) => {
        const im = imgs[idx] as HTMLImageElement | HTMLCanvasElement; const iw = (im as HTMLImageElement).naturalWidth || im.width, ih = (im as HTMLImageElement).naturalHeight || im.height;
        const cover = Math.max(RETRO_W / iw, RETRO_H / ih) * pan[2]; const dw = iw * cover, dh = ih * cover;
        // focus point (pan x,y in image space) kept on screen centre, clamped so the image always covers the frame
        let dx = RETRO_W / 2 - pan[0] * dw, dy = RETRO_H / 2 - pan[1] * dh; dx = Math.min(0, Math.max(RETRO_W - dw, dx)); dy = Math.min(0, Math.max(RETRO_H - dh, dy));
        g.globalAlpha = alpha; g.drawImage(im, dx, dy, dw, dh); g.globalAlpha = 1;
      };
      if (f.prev) paint(f.prev.index, f.prev.pan, 1);
      paint(f.index, f.pan, f.prev ? f.mix : 1);
      if (!f.prev && f.mix < 1) { g.fillStyle = `rgba(0,0,0,${1 - f.mix})`; g.fillRect(0, 0, RETRO_W, RETRO_H); }
      // retro grade: posterise-ish vignette + scanlines
      const v = g.createRadialGradient(RETRO_W / 2, RETRO_H / 2, RETRO_H * 0.35, RETRO_W / 2, RETRO_H / 2, RETRO_H * 0.85); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.55)'); g.fillStyle = v; g.fillRect(0, 0, RETRO_W, RETRO_H);
      g.fillStyle = 'rgba(0,0,0,0.18)'; for (let y = 0; y < RETRO_H; y += 2) g.fillRect(0, y, RETRO_W, 1);
      if (f.flash > 0) { g.fillStyle = `rgba(255,250,235,${f.flash})`; g.fillRect(0, 0, RETRO_W, RETRO_H); }
      if (f.subtitle) sub.show(f.subtitle.speaker, f.subtitle.text, f.subtitleAlpha); else sub.hide();
      // skip ring
      const rg = ring.getContext('2d')!; rg.clearRect(0, 0, 96, 96); ring.style.opacity = f.skip > 0 ? '1' : '0';
      rg.lineWidth = 8; rg.strokeStyle = 'rgba(255,255,255,0.2)'; rg.beginPath(); rg.arc(48, 48, 36, 0, Math.PI * 2); rg.stroke();
      rg.strokeStyle = '#e8b45a'; rg.beginPath(); rg.arc(48, 48, 36, -Math.PI / 2, -Math.PI / 2 + f.skip * Math.PI * 2); rg.stroke();
      rg.fillStyle = '#e9d9b0'; rg.font = 'bold 18px Georgia, serif'; rg.textAlign = 'center'; rg.textBaseline = 'middle'; rg.fillText('SKIP', 48, 49);
      root.dataset.slide = String(f.index); root.dataset.skip = f.skip.toFixed(2);
    };
    const tick = (now: number) => {
      const dt = Math.min(100, now - last); last = now;
      const startHeld = Array.from(navigator.getGamepads?.() ?? []).some(pad => pad?.connected && (pad.buttons[9]?.pressed || (pad.buttons[9]?.value ?? 0) > .5));
      if (startHeld && !padPause) pause(!paused); padPause = startHeld;
      if (!player.done) syncSpeech(player.frame().index);
      speech?.update(dt / 1000, paused); voices?.update();
      const f = paused && !player.done ? player.frame() : player.update(dt, false);
      if (!f.done) syncSpeech(f.index);
      draw(f);
      if (f.done) {
        o.audio?.stopSounds(soundScope);
        speech?.clear(); voices?.dispose();
        voiceNotice?.dispose();
        window.removeEventListener('blur', background); document.removeEventListener('visibilitychange', visibility); window.removeEventListener('keydown', key);
        window.removeEventListener('gamepaddisconnected', background); window.removeEventListener('barbelo-mobile-controller-disconnect', background);
        input.dispose(); root.style.transition = 'opacity 400ms'; root.style.opacity = '0';
        setTimeout(() => { sub.remove(); root.remove(); resolve({ skipped: f.skipped, slides: slides.length, errors }); }, 420); return;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}
