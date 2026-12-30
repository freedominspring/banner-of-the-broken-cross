// In-game Credits screen: game credits + audio attribution generated from the audio manifest (CC BY first, then CC0).
import { MenuPanel, type Item } from './menu';
import type { AudioEngine } from '../../engine/audio';
import { GAME_TITLE, GAME_VERSION } from '../../version';
import { nativeAndroid } from '../../engine/native-android';
import { nativeDesktop, type NativeDesktopBridge } from '../../engine/native-desktop';

const CREDIT_LINKS = {
  book: 'https://www.amazon.com/dp/1951298144',
  publisher: 'https://melodiumhouse.com/',
} as const;

function openCreditLink(link: keyof typeof CREDIT_LINKS) {
  const url = CREDIT_LINKS[link];
  const desktop = nativeDesktop() ?? (window as Window & { __TAURI_INTERNALS__?: NativeDesktopBridge }).__TAURI_INTERNALS__;
  if (desktop) {
    void desktop.invoke('open_credit_link', { link }).catch(error => console.error('Could not open the credits link', error));
  } else if (nativeAndroid()) {
    window.location.assign(url);
  } else {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

interface Src { title: string; author: string; url: string; license: string; licenseUrl?: string; events: Set<string> }
export function audioCredits(manifest: { events: Record<string, { files: any[] }> } | null): Src[] {
  const m = new Map<string, Src>(); if (!manifest) return [];
  for (const [id, e] of Object.entries(manifest.events)) for (const f of e.files) for (const c of (f.credits?.length ? f.credits : [f])) {
    const key = c.sourceUrl ?? c.author ?? f.path; let s = m.get(key);
    if (!s) { s = { title: c.sourceTitle ?? c.sourceFile ?? '', author: c.author ?? 'unknown', url: c.sourceUrl ?? '', license: c.license ?? f.license ?? '', licenseUrl: c.licenseUrl, events: new Set() }; m.set(key, s); }
    s.events.add(id);
  }
  return [...m.values()].sort((a, b) => Number(/^CC-BY/.test(b.license)) - Number(/^CC-BY/.test(a.license)) || a.author.localeCompare(b.author));
}
const LIC: Record<string, string> = { 'CC0-1.0': 'CC0 1.0', 'CC-BY-3.0': 'CC BY 3.0', 'CC-BY-4.0': 'CC BY 4.0' };
export function openCredits(parent: HTMLElement, audio: AudioEngine, onClose: () => void) {
  const srcs = audioCredits(audio.manifest as never);
  const audioItems = (by: boolean): Item[] => srcs.filter(s => /^CC-BY/.test(s.license) === by).map(s => ({ kind: 'text', label: `"${s.title}" by ${s.author}`, body: `${LIC[s.license] ?? s.license}${by ? ' (attribution required; modified: trimmed, resampled, loudness-normalized, re-encoded)' : ''} · ${s.url} · used in ${[...s.events].slice(0, 6).join(', ')}${s.events.size > 6 ? '…' : ''}` }));
  const p = new MenuPanel(parent, { title: 'Credits', id: 'credits', wide: true, sound: id => audio.play(id), onBack: () => { p.close(); onClose(); }, tabs: [
    { name: 'Game', items: () => [
      { kind: 'text', label: `${GAME_TITLE} · v${GAME_VERSION}`, body: 'Based on the books by Joseph Leo Hickey III. Story, characters and quotations are used with the author\'s approval and licensed CC BY-NC 4.0.' },
      { kind: 'button', label: 'Find the book on Amazon', detail: 'The Banner of the Broken Cross & the Storm of the Worlds', action: () => openCreditLink('book') },
      { kind: 'button', label: 'MelodiumHouse.com', action: () => openCreditLink('publisher') },
      { kind: 'text', label: 'Engine and code', body: 'Lothen Engine (TypeScript, WebGL2). MIT OR Apache-2.0. No third-party browser runtime packages; native shells use separately credited platform libraries.' },
      { kind: 'text', label: 'Synthetic character voices', body: 'Original fixed character voices generated through VoiceStudio with OpenBMB VoxCPM2 (Apache-2.0). No real-performer or OmniVoice samples. Casting, exact-dialogue hashes and recording checks: audio/voices/CREDITS-VOICE.md, cast.json and manifest.json. Automated transcript checks do not establish human acting/accent approval.' },
      ...(nativeAndroid() ? [{ kind: 'text' as const, label: 'Android runtime libraries', body: 'AndroidX by the Android Open Source Project and contributors; Kotlin by JetBrains and contributors. Full resolved-library licenses/notices are bundled in ANDROID-THIRD-PARTY-LICENSES.txt. Android System WebView is supplied separately by your device.' }] : []),
      { kind: 'text', label: 'Licenses', body: 'See COPYRIGHT-AND-SHARING.txt and LICENSE-CONTENT in the installation folder. Full credits are in NOTICE, THIRD_PARTY_LICENSES.txt and audio/CREDITS-AUDIO.md.' },
      { kind: 'button', label: 'Back', action: () => { p.close(); onClose(); } },
    ] },
    { name: 'Audio (CC BY)', items: () => audioItems(true) },
    { name: 'Audio (CC0)', items: () => audioItems(false) },
  ] });
  return p;
}
