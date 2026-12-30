// Boot: Press Start → New Game / Load Game / Options → save slot → mode → Archive.
// ?hub opens the Threshold Archive directly; ?autoplay starts a run without a profile (tests, attract mode).
import { AudioEngine } from './engine/audio';
import { playCinematic } from './game/cinematic/view';
import { markIntroSeen } from './game/cinematic/intro';
import { AccessMenus, type AccessScreen } from './game/ui/access';
import { GAME_TITLE, GAME_VERSION } from './version';
import { defaultSubtitleSettings, type SubtitleSettings } from './game/ui/subtitles';
import { VOLUME_OVERRIDES } from './game/audio-director';
import { installDisplayControls, installStartupDisplay } from './engine/render/graphics';
import { initializeNativeDesktop } from './engine/native-desktop';
import { initializeNativeAndroid } from './engine/native-android';
import { installTouchControls } from './engine/input/touch-controls';

const ui = document.getElementById('ui')!;
const audio = new AudioEngine(); Object.assign(audio.volumeOverride, VOLUME_OVERRIDES);
const unlock = () => audio.unlock(); window.addEventListener('pointerdown', unlock); window.addEventListener('keydown', unlock);
const loadSubs = (): SubtitleSettings => { try { return { ...defaultSubtitleSettings(), ...JSON.parse(localStorage.getItem('barbelo.subtitles') ?? '{}') }; } catch { return defaultSubtitleSettings(); } };
const params = new URLSearchParams(location.search);
(window as any).__barbelo = { audio, ready: false, version: GAME_VERSION };
document.title = GAME_TITLE;
try { initializeNativeAndroid(); } catch {
  // Stop before profile loading can replace an unreadable Android save. Show
  // an actionable, non-sensitive error instead of a blank boot screen.
  const warning = document.createElement('section'); warning.className = 'menu';
  warning.textContent = 'Saved game storage could not be opened safely. Your existing saves have not been cleared. Close the app, free device storage, and restart. Do not clear app data.';
  ui.replaceChildren(warning);
  throw Error('Android save storage unavailable; existing saves retained.');
}
await initializeNativeDesktop();
installTouchControls(document.getElementById('game') as HTMLCanvasElement);
installDisplayControls();
await installStartupDisplay();

async function intro() {
  const token = ++screenToken;
  stopActiveScreens();
  access?.close(); access = null;
  const r = await playCinematic({ audio, subtitles: loadSubs() }); markIntroSeen(localStorage); (window as any).__barbelo.lastIntro = r;
  if (token === screenToken) showAccess('options');
}
let access: AccessMenus | null = null;
let hub: { close(): void } | null = null;
let campaignMap: { close(): void } | null = null;
let screenToken = 0;
function stopActiveScreens() {
  const g = window as any;
  g.__game?.stop?.();
  if (hub) { hub.close(); hub = null; }
  else g.__hub?.close?.();
  if (campaignMap) { campaignMap.close(); campaignMap = null; }
}
/** M2 flow: the walkable Threshold Archive hub; the Bronze Doors launch a run that banks back into the profile */
async function enterHub(welcome?: string) {
  const token = ++screenToken;
  stopActiveScreens();
  access?.close(); access = null;
  const [{ openHub }, { loadProfile }] = await Promise.all([import('./game/hub/hub'), import('./game/meta/save')]);
  if (token !== screenToken) return;
  const profile = loadProfile(); (window as any).__barbelo.profile = profile;
  const opened = openHub({ ui, audio, profile, back: showTitle, welcome: welcome ?? (profile.stats.runs === 0 ? 'The Threshold Archive. Salome waits by the Bronze Doors; the Library of Barbelo lies beyond them.' : undefined),
    play: async (hero, difficulty, training) => { if (token !== screenToken) return; hub = null; const m = await import('./game/client'); if (token !== screenToken) return; await m.startGame({ ui, audio, subtitles: loadSubs(), back: () => void enterHub(), toTitle: showTitle, replayIntro: () => void intro(), hero, difficulty, profile, training, godMode: !!training, seed: params.has('seed') ? Number(params.get('seed')) : undefined }); } });
  if (token === screenToken) hub = opened; else opened.close();
}
function showTitle() { showAccess('splash'); }
async function enterCampaign() {
  const token = ++screenToken;
  stopActiveScreens();
  access?.close(); access = null;
  const [{ openCampaignMap }, { loadProfile }] = await Promise.all([import('./game/ui/campaign-map'), import('./game/meta/save')]);
  if (token !== screenToken) return;
  const profile = loadProfile(); (window as any).__barbelo.profile = profile;
  const opened = openCampaignMap(ui, audio, profile, async (mission, campaignStart, difficulty) => {
    if (![1, 2, 3].includes(mission.id) || token !== screenToken) return;
    campaignMap = null; opened.close();
    const m = await import('./game/client');
    if (token !== screenToken) return;
    await m.startGame({ ui, audio, subtitles: loadSubs(), back: () => void enterCampaign(), toTitle: showTitle, replayIntro: () => void intro(), hero: undefined, profile, campaignMission: mission.id, campaignStart, difficulty, seed: params.has('seed') ? Number(params.get('seed')) : undefined });
  }, () => void showTitle());
  if (token === screenToken) campaignMap = opened; else opened.close();
}
function showAccess(screen: AccessScreen = 'splash') {
  ++screenToken;
  stopActiveScreens();
  access?.close(); access = null;
  void audio.loop('music', 'music.hub', 2);
  access = new AccessMenus(ui, audio, { horde: () => void enterHub(), campaign: () => void enterCampaign(), replayIntro: () => void intro() }, screen);
  (window as any).__barbelo.ready = true;
}
await audio.loadManifest();
showTitle();
// Preserve development / playtest shortcuts. The public URL always starts at the title.
if (params.has('autoplay')) {
  (access as AccessMenus | null)?.close(); access = null;
  void import('./game/client').then(m => m.startGame({ ui, audio, subtitles: loadSubs(), back: showTitle, replayIntro: () => void intro(), hero: (params.get('hero') as never) ?? 'christian', seed: Number(params.get('seed') ?? 7), bot: params.has('bot'), startRound: params.has('round') ? Number(params.get('round')) : undefined, godMode: params.has('god'), companions: params.get('companions')?.split(',').filter(Boolean) as never })).catch(e => console.error('startGame', e));
} else if (params.has('hub')) void enterHub();
