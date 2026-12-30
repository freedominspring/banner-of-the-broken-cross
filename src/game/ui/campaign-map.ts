import type { AudioEngine } from '../../engine/audio';
import { CAMPAIGN_MISSIONS, CAMPAIGN_DIFFICULTIES, campaignCheckpoint, campaignDefinition, campaignDifficulty, completedCampaign, missionIsUnlocked, type CampaignDifficulty, type CampaignMission, type CampaignStartMode } from '../campaign';
import type { Profile } from '../meta/save';
import { campaignCompletionGold } from '../meta/campaign-rewards';
import { MenuPanel, type Item } from './menu';

/** Chapter map inspired by console action-game mission select: two book tabs,
 * a continuous route, completed seals, and visible but unavailable chapters. */
export function openCampaignMap(parent: HTMLElement, audio: AudioEngine, profile: Profile, onStart: (mission: CampaignMission, mode: CampaignStartMode, difficulty: CampaignDifficulty) => void, onBack: () => void) {
  let panel: MenuPanel, closed = false, selectedDifficulty: CampaignDifficulty = 'pilgrim';
  const sound = (id: string) => { audio.unlock(); audio.play(id); };
  const launch = (mission: CampaignMission, mode: CampaignStartMode) => {
    if (closed || !missionIsUnlocked(profile, mission.id) || mode === 'continue' && !campaignCheckpoint(profile, mission.id)) return;
    const difficulty = mode === 'continue' ? campaignDifficulty(campaignCheckpoint(profile, mission.id)?.difficulty) : selectedDifficulty;
    closed = true; panel.close(); onStart(mission, mode, difficulty);
  };
  const selectMission = (mission: CampaignMission) => {
    if (closed || !missionIsUnlocked(profile, mission.id)) return;
    const checkpoint = campaignCheckpoint(profile, mission.id);
    const savedScene = checkpoint && campaignDefinition(mission.id)!.stages[checkpoint.scene].name;
    if (checkpoint) selectedDifficulty = campaignDifficulty(checkpoint.difficulty);
    panel = new MenuPanel(parent, {
      title: `Mission ${String(mission.id).padStart(2, '0')} · ${mission.title}`, id: 'campaign-mission-start', wide: true, sound,
      onBack: () => showMap(mission.book),
      tabs: [{ name: 'Mission attempt', items: (): Item[] => [
        { kind: 'text', label: checkpoint ? 'Unfinished mission · Checkpoint saved' : 'Start a new mission attempt', body: checkpoint ? `Continue from ${savedScene}. Starting from the beginning replaces only this mission attempt; earned levels, currency and inventory are kept.` : 'No unfinished checkpoint. Story characters switch automatically; earned levels, currency and inventory are kept.' },
        ...(checkpoint ? [{ kind: 'button' as const, id: 'continue', label: 'Continue', hint: `Resume ${savedScene} · ${CAMPAIGN_DIFFICULTIES[campaignDifficulty(checkpoint.difficulty)].label}`, action: () => launch(mission, 'continue') }] : []),
        { kind: 'choice', label: 'Difficulty for a new attempt', get: () => selectedDifficulty, set: value => { selectedDifficulty = campaignDifficulty(value); }, options: Object.entries(CAMPAIGN_DIFFICULTIES).map(([v, rules]) => ({ v, label: rules.label })) },
        { kind: 'text', label: 'Difficulty rewards', body: `XP and Campaign Silver ×${CAMPAIGN_DIFFICULTIES[selectedDifficulty].rewards} · up to ${campaignCompletionGold(selectedDifficulty)} profile Gold for this mission. A higher-difficulty clear pays the difference.` },
        { kind: 'button', id: 'beginning', label: 'Start from beginning', hint: 'A fresh mission attempt, without resetting character progression', action: () => launch(mission, 'beginning') },
        ...(!checkpoint ? [{ kind: 'button' as const, id: 'continue', label: 'Continue · No unfinished mission', disabled: true, action: () => {} }] : []),
        { kind: 'button', id: 'back', label: 'Back to mission select', action: () => showMap(mission.book) },
      ] }],
    });
  };
  const showMap = (book = 1) => {
    if (closed) return;
    const done = new Set(completedCampaign(profile));
    const tabs = [1, 2].map(book => ({
      name: book === 1 ? 'Book One · Storm of Worlds' : 'Book Two · Dreadful King',
      items: () => CAMPAIGN_MISSIONS.filter(m => m.book === book).map(m => {
        const playable = missionIsUnlocked(profile, m.id);
        const complete = done.has(m.id);
        const label = `${complete ? '◆' : playable ? '◇' : '·'}  ${String(m.id).padStart(2, '0')} · ${m.title}`;
        const description = playable ? (campaignCheckpoint(profile, m.id) ? 'UNFINISHED · Choose Continue or Start from beginning' : complete ? 'Mission complete · Replay available' : m.id === 1 ? 'PLAYABLE · Medieval tavern; story switches heroes automatically' : m.id === 2 ? 'PLAYABLE · Council, living London, open-country witch hunt' : 'PLAYABLE · Storm ship, hidden research, council and first meeting') : m.developed ? 'LOCKED · Complete the preceding mission' : 'LOCKED · In development';
        const item: Item = { kind: 'button', id: `mission-${m.id}`, label, hint: description, disabled: !playable, action: () => selectMission(m) };
        return item;
      }),
    }));
    panel = new MenuPanel(parent, {
      title: 'Campaign · The Road Through Two Worlds', id: 'campaign-map', wide: true, sound, onBack, tabs,
    });
    if (book === 2) panel.setTab(1);
    panel.root.classList.add('campaign-map');
    const note = document.createElement('div'); note.className = 'campaign-map-note';
    note.textContent = 'Complete each mission to open the next. Story characters switch automatically. Player 2 can play Mission 01 and the Hunt in Mission 02. Mission 03 is solo. Completed missions can be replayed. Missions 04–80 remain in development.';
    panel.root.querySelector('.bh-parch')?.append(note);
  };
  showMap();
  return { close: () => { closed = true; panel.close(); } };
}
