import { MenuPanel, type Item } from './menu';
import type { HeroAttributes } from '../meta/save';
import type { RoundSummary } from '../sim';

export interface UpgradeState { attributes: HeroAttributes; points: number }

/** Two Towers-inspired pause between cleared rounds: score first, then a small mastery spend. */
export function openLevelSummary(parent: HTMLElement, heroName: string, summary: RoundSummary, state: UpgradeState, onUpgrade: () => void, onContinue: () => void, sound: (id: string) => void) {
  let panel: MenuPanel;
  const closeAndContinue = () => { panel.close(); onContinue(); };
  const spend = (key: keyof HeroAttributes) => {
    if (state.points <= 0) return;
    state.points--; state.attributes[key]++; onUpgrade(); sound('ui.purchase'); panel.refresh();
  };
  const scoreItems = (): Item[] => [
    { kind: 'text', label: `Round ${summary.round} cleared`, body: `${heroName} held the Library. Your combat record is written below.` },
    { kind: 'text', label: 'Kills', body: `Total ${summary.kills}  ·  Melee ${summary.meleeKills}  ·  Gun ${summary.gunKills}  ·  Magic ${summary.magicKills}` },
    { kind: 'text', label: 'Technique', body: `Finishers ${summary.finishers}  ·  Perfect parries ${summary.perfectParries}` },
    { kind: 'text', label: 'Perfect mode', body: `Perfect kills ${summary.perfectKills}  ·  Bonus Valor +${summary.perfectBonusValor.toLocaleString('en-US')} (included in combat points)` },
    { kind: 'text', label: 'Points awarded', body: `Valor from combat ${summary.valor.toLocaleString('en-US')}  ·  Round bonus ${summary.bonus.toLocaleString('en-US')}  ·  Total ${summary.points.toLocaleString('en-US')}` },
    { kind: 'button', label: 'Continue to upgrades', action: () => panel.setTab(1) },
  ];
  const upgradeItems = (): Item[] => [
    { kind: 'text', label: `${heroName} · Attribute training`, body: `${state.points} upgrade point${state.points === 1 ? '' : 's'} available. Each cleared level grants one point; upgrades are saved immediately.` },
    { kind: 'button', label: `Vitality +1  ·  ${state.attributes.hp}`, hint: '+8% maximum hit points', disabled: state.points <= 0, action: () => spend('hp') },
    { kind: 'button', label: `Arcana +1  ·  ${state.attributes.magic}`, hint: '+10 Focus/Radiance capacity and a larger starting pool', disabled: state.points <= 0, action: () => spend('magic') },
    { kind: 'button', label: `Might +1  ·  ${state.attributes.damage}`, hint: '+5% damage dealt', disabled: state.points <= 0, action: () => spend('damage') },
    { kind: 'button', label: `Agility +1  ·  ${state.attributes.speed}`, hint: '+4% movement speed · faster melee startup and recovery through six points', disabled: state.points <= 0, action: () => spend('speed') },
    { kind: 'button', label: 'Enter the next level', action: closeAndContinue },
  ];
  panel = new MenuPanel(parent, { title: 'Match Summary · The Library Records', id: 'level-summary', wide: true, sound, onBack: () => {}, tabs: [{ name: 'Score', items: scoreItems }, { name: 'Upgrade', items: upgradeItems }] });
  return { close: () => panel.close() };
}
