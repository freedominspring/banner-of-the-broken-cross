import type { AudioEngine } from '../engine/audio';
import type { SpeechResult } from './voice-playback';

/** unlock() resumes asynchronously after the initiating keyboard/touch/pad
 * gesture. Wait for that statechange before asking the voice engine to start;
 * an actually blocked context still fails open after a bounded wait. */
export function waitForVoiceAudio(audio: Pick<AudioEngine, 'ctx'>, timeoutMs = 1500): Promise<boolean> {
  const context = audio.ctx;
  if (!context || context.state === 'closed') return Promise.resolve(false);
  if (context.state === 'running') return Promise.resolve(true);
  return new Promise(resolve => {
    const done = () => { clearTimeout(timer); context.removeEventListener('statechange', change); resolve(context.state === 'running'); };
    const change = () => { if (context.state === 'running' || context.state === 'closed') done(); };
    const timer = setTimeout(done, timeoutMs); context.addEventListener('statechange', change); change();
  });
}

/** One small status per playing session, not a toast for every failed line.
 * This never changes saved volume choices and never prevents pause/exit. */
export class VoiceAudioNotice {
  private root?: HTMLDivElement;
  private text?: HTMLSpanElement;
  private dismissed = false;
  private stopped = false;
  constructor(private parent: HTMLElement, private audio: AudioEngine, private retry: () => Promise<SpeechResult>) {}
  show(_cue?: unknown, error = '') {
    if (this.stopped || this.dismissed) return;
    if (this.root) return; // Keep the original actionable status; do not spam.
    const root = this.root = document.createElement('div'); root.id = 'voice-audio-status'; root.setAttribute('role', 'status');
    Object.assign(root.style, { position: 'absolute', top: '56px', left: '12px', zIndex: '30', maxWidth: 'min(490px, 92vw)', padding: '8px 10px', background: 'rgba(15,10,8,.92)', border: '1px solid #ae8a4b', color: '#f1ead8', font: '13px Georgia, serif', pointerEvents: 'auto', cursor: 'auto' });
    root.addEventListener('mousedown', event => event.stopPropagation());
    root.addEventListener('pointerdown', event => event.stopPropagation());
    root.addEventListener('keydown', event => { if (event.code === 'Enter' || event.code === 'Space') event.stopPropagation(); });
    this.text = document.createElement('span');
    this.text.textContent = /muted/i.test(error) ? 'Voice or Master volume is muted. Raise it in Settings; your chosen volume is unchanged. '
      : /unlock|suspend|audio.*blocked/i.test(error)
      ? 'Voice audio is blocked. Enable audio and check Voice volume in Settings. Subtitles remain available. '
      : 'A dialogue recording could not play. Check Voice volume/audio or retry; subtitles remain available. ';
    const enable = document.createElement('button'); enable.textContent = 'Enable audio / retry'; enable.style.minHeight = '44px'; enable.style.margin = '5px';
    const dismiss = document.createElement('button'); dismiss.textContent = 'Dismiss'; dismiss.style.minHeight = '44px'; dismiss.onclick = () => { this.dismissed = true; root.remove(); };
    enable.onclick = () => {
      this.audio.unlock(); enable.disabled = true;
      void waitForVoiceAudio(this.audio).then(async ready => {
        if (this.stopped) return;
        if (!ready) { this.text!.textContent = 'Audio is still blocked. Click again or check device sound permissions; subtitles and menus still work. '; return; }
        if (this.audio.busGain.vo <= 0 || this.audio.busGain.master <= 0) { this.text!.textContent = 'Voice or Master volume is muted. Raise it in Settings, then retry. Your settings have not been changed. '; return; }
        this.text!.textContent = 'Audio enabled. Retrying the current dialogue; movement and menus still work. ';
        const result = await this.retry(); if (this.stopped) return;
        if (result.reason === 'ended') { this.dismissed = true; root.remove(); }
        else this.text!.textContent = 'The recording could not finish. Continue with subtitles; check installed game files if this persists. ';
      }).catch(() => { if (!this.stopped) this.text!.textContent = 'Audio could not be enabled. Subtitles and menus remain available. '; }).finally(() => { enable.disabled = false; });
    };
    root.append(this.text, enable, dismiss); this.parent.appendChild(root);
  }
  dispose() { this.stopped = true; this.root?.remove(); }
}
