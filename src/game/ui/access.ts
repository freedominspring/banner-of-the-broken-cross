import type { AudioEngine } from '../../engine/audio';
import { CAMPAIGN_AVAILABLE, CAMPAIGN_LOCK_REASON } from '../../version';
import { createSaveSlot, loadSaveSlots, loadSlotBackup, restoreSlotBackup, selectSaveSlot, type Profile } from '../meta/save';
import { openSettings, loadOptions } from './settings';
import { openCredits } from './credits';
import { TitleMenu, type TitleItem, type TitleOptions } from './title';
import type { MenuPanel } from './menu';

export type AccessScreen = 'splash' | 'main' | 'options';
export class AccessMenus {
  private title: TitleMenu | null = null;
  private panel: MenuPanel | null = null;
  private closed = false;
  private musicStarted = false;
  constructor(private ui: HTMLElement, private audio: AudioEngine, private hooks: { horde(): void; campaign(): void; replayIntro(): void }, screen: AccessScreen = 'splash') {
    this.musicStarted = !!audio.ctx;
    const options = loadOptions(); Object.assign(audio.busGain, options.audio); audio.mono = options.audio.mono; audio.applyBusGains();
    this.show(screen);
  }
  private clear() { this.title?.dispose(); this.title = null; this.panel?.close(); this.panel = null; }
  close() { this.closed = true; this.clear(); }
  private menu(items: TitleItem[], select: (id: string) => void, opts: TitleOptions, back?: () => void) {
    if (this.closed) return;
    this.clear();
    this.title = new TitleMenu(this.ui, items, { sound: id => {
      this.audio.unlock(); this.audio.play(id);
      if (!this.musicStarted) { this.musicStarted = true; void this.audio.loop('music', 'music.hub', 2); }
    }, select, back }, opts);
  }
  private attempt(action: () => void, retry: () => void) {
    try { action(); } catch (error) {
      console.error('Save operation', error);
      this.menu([{ id: 'retry', label: 'Try Again' }], retry, { id: 'save-error-menu', heading: 'Unable to access the save', note: 'The browser could not save or load your progress. Check that local storage is enabled and has space, then try again.' }, () => this.show('main'));
    }
  }
  show(screen: AccessScreen) {
    if (screen === 'splash') this.menu([{ id: 'start', label: 'Press Start' }], () => this.show('main'), { id: 'title-menu', pressStart: true });
    else if (screen === 'main') this.menu([
      { id: 'new-game', label: 'New Game' }, { id: 'load-game', label: 'Load Game' }, { id: 'options', label: 'Options' },
    ], id => { if (id === 'options') this.show('options'); else this.showSlots(id === 'new-game' ? 'new' : 'load'); }, { id: 'main-menu' }, () => this.show('splash'));
    else this.menu([
      { id: 'settings', label: 'Settings', description: 'Graphics, fullscreen, controls, camera, gameplay, audio and subtitles.' },
      { id: 'replay_intro', label: 'Replay Intro' }, { id: 'credits', label: 'Credits' },
    ], id => {
      this.clear();
      if (id === 'replay_intro') { this.close(); this.hooks.replayIntro(); }
      else if (id === 'credits') this.panel = openCredits(this.ui, this.audio, () => this.show('options'));
      else {
        const opts = loadOptions();
        this.panel = openSettings(this.ui, { opts, audio: this.audio, apply: () => {
          Object.assign(this.audio.busGain, opts.audio); this.audio.mono = opts.audio.mono; this.audio.applyBusGains();
        }, onClose: () => this.show('options'), onReplayIntro: () => { this.close(); this.hooks.replayIntro(); } });
      }
    }, { id: 'options-menu', heading: 'Options' }, () => this.show('main'));
  }

  private profileSummary(p: Profile) {
    return `Warden Rank ${p.rank} · Best Round ${p.stats.bestRound} · ${p.stats.runs} runs · ${new Date(p.updated).toLocaleDateString()}`;
  }
  private showSlots(kind: 'new' | 'load') {
    this.attempt(() => {
      const slots = loadSaveSlots();
      const items: TitleItem[] = slots.profiles.map((p, i) => ({ id: `slot-${i}`, label: `Save Slot ${i + 1}`, description: p ? this.profileSummary(p) : 'Empty slot', enabled: kind === 'new' || !!p }));
      if (kind === 'load' && slots.profiles.some((_, i) => loadSlotBackup(i))) items.push({ id: 'backups', label: 'Previous Saves', description: 'Recover a save replaced by New Game.' });
      const first = kind === 'new' ? slots.profiles.findIndex(p => !p) : slots.active;
      this.menu(items, id => {
        if (id === 'backups') return this.showBackups();
        const slot = Number(id.slice(5));
        if (kind === 'load') this.attempt(() => { if (selectSaveSlot(slot)) this.showModes(); else this.showSlots(kind); }, () => this.showSlots(kind));
        else if (slots.profiles[slot]) this.confirmNew(slot);
        else this.beginNew(slot);
      }, { id: kind === 'new' ? 'new-game-menu' : 'load-game-menu', heading: kind === 'new' ? 'New Game · Select a Save Slot' : 'Load Game · Select a Save Slot', initialSelection: first >= 0 && items[first]?.enabled !== false ? first : undefined,
        note: kind === 'new' ? 'Progress is saved automatically in the selected slot.' : slots.profiles.some(Boolean) ? 'Choose a save to continue.' : 'No saved games yet. Select New Game from the main menu to begin.' }, () => this.show('main'));
    }, () => this.showSlots(kind));
  }
  private confirmNew(slot: number) {
    this.menu([{ id: 'cancel', label: 'Cancel' }, { id: 'replace', label: 'Start New Game' }], id => {
      if (id === 'cancel') this.showSlots('new'); else this.beginNew(slot);
    }, { id: 'new-game-confirm', heading: `Replace Save Slot ${slot + 1}?`, note: 'This slot already contains progress. Starting a new game keeps its previous save under Load Game → Previous Saves.' }, () => this.showSlots('new'));
  }
  private beginNew(slot: number) { this.attempt(() => { createSaveSlot(slot); this.showModes(); }, () => this.showSlots('new')); }
  private showBackups() {
    this.attempt(() => {
      const slots = loadSaveSlots();
      const items: TitleItem[] = slots.profiles.flatMap((_, i) => {
        const p = loadSlotBackup(i);
        return p ? [{ id: `slot-${i}`, label: `Previous Slot ${i + 1}`, description: this.profileSummary(p) }] : [];
      });
      this.menu(items, id => {
        const slot = Number(id.slice(5));
        this.menu([{ id: 'cancel', label: 'Cancel' }, { id: 'restore', label: 'Restore Previous Save' }], action => {
          if (action === 'cancel') this.showBackups(); else this.attempt(() => { if (restoreSlotBackup(slot)) this.showModes(); }, () => this.showBackups());
        }, { id: 'restore-confirm-menu', heading: `Restore Save Slot ${slot + 1}?`, note: 'Your current save will take the place of this backup, so you can recover either version.' }, () => this.showBackups());
      }, { id: 'save-backups-menu', heading: 'Previous Saves' }, () => this.showSlots('load'));
    }, () => this.showSlots('load'));
  }
  private showModes() {
    const slots = loadSaveSlots(), p = slots.profiles[slots.active];
    this.menu([
      { id: 'horde', label: 'Horde Mode', description: 'Enter the Threshold Archive and prepare for the Library of Barbelo.' },
      { id: 'campaign', label: 'Campaign Mode', description: CAMPAIGN_LOCK_REASON, enabled: CAMPAIGN_AVAILABLE, locked: !CAMPAIGN_AVAILABLE },
      { id: 'exploration-rpg', label: 'Exploration RPG Mode', description: 'Coming soon', enabled: false, locked: true },
    ], id => { if (id === 'horde') { this.close(); this.hooks.horde(); } else if (id === 'campaign') { this.close(); this.hooks.campaign(); } else this.showModes(); },
    { id: 'mode-menu', heading: 'Select Game Mode', note: p ? `Save Slot ${slots.active + 1} · Warden Rank ${p.rank} · Autosave enabled` : undefined }, () => this.show('main'));
  }
}
