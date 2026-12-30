import { HEROES } from '../data/heroes';
import { ATTRIBUTE_CHOICES, type EndLevelProgression } from '../meta/end-level-progression';
import type { Profile } from '../meta/save';
import { MenuPanel, type Item } from './menu';

/** End-of-match attributes are optional in Horde and remain required in Campaign. */
export function openEndLevelTraining(parent: HTMLElement, progression: EndLevelProgression,
  save: (p: Profile) => void, complete: () => void, sound: (id: string) => void, allowBank = false): MenuPanel {
  const queue = progression.pending(); let index = 0, error = '', finished = false;
  let panel: MenuPanel;
  const finish = () => {
    if (!allowBank && !progression.canContinue()) { sound('ui.error'); return; }
    if (finished) return; finished = true; panel.close(); complete();
  };
  const items = (): Item[] => {
    const current = queue[index], p = current && progression.profile(current.profileId), h = p?.heroes[current.hero];
    if (!current || !h) return [{ kind: 'text', label: 'Training complete', body: 'All earned attribute points have been assigned.' }, { kind: 'button', id: 'training-continue', label: 'Continue to summary', action: finish }];
    return [
      { kind: 'text', label: `${current.player} · ${HEROES[current.hero].name}`, body: `Character Level ${current.from} → ${h.level} · ${current.gained} level${current.gained === 1 ? '' : 's'} gained this match. Character ${index + 1} of ${queue.length}.` },
      { kind: 'text', label: `${h.attributePoints} attribute point${h.attributePoints === 1 ? '' : 's'} remaining`, body: allowBank ? 'Spend points now or keep them for training in the Archive.' : 'Choose your upgrades before continuing. These attributes are shared by Campaign and Horde. Pilgrim Marks can be saved for later.' },
      ...ATTRIBUTE_CHOICES.map(({ key, name, effect }): Item => ({ kind: 'button', id: `end-attribute-${key}`, label: `${name} · ${effect} · trained ${h.attributes[key]}`, hint: 'Spend one attribute point · saved immediately', disabled: h.attributePoints <= 0,
        action: () => {
          if (finished) return;
          try { progression.spend(current.profileId, current.hero, key, save); error = ''; }
          catch { error = 'Could not save your choice. No point was spent. Please try again.'; sound('ui.error'); }
          panel.refresh();
        } })),
      ...(error ? [{ kind: 'text' as const, label: 'Save failed', body: error }] : []),
      { kind: 'text', label: `${h.marks} Pilgrim Marks retained`, body: 'Use Character Level / Skills or Combat Moves to purchase upgrades whenever you choose.' },
      { kind: 'button', id: 'training-continue', label: allowBank && h.attributePoints > 0 ? 'Keep points and continue' : index + 1 < queue.length ? 'Next character' : 'Continue to summary', disabled: !allowBank && h.attributePoints > 0,
        action: () => {
          if (finished || !allowBank && h.attributePoints > 0) return;
          if (index + 1 < queue.length) { index++; error = ''; panel.refresh(); } else finish();
        } },
    ];
  };
  panel = new MenuPanel(parent, { title: 'Level up · Assign your attributes', id: 'end-level-training', wide: true,
    tabs: [{ name: allowBank ? 'Attribute training' : 'Required training', items }], sound, onBack: finish,
    footer: allowBank ? 'Unspent points remain available in the Archive' : 'Choose with arrows / D-pad · Confirm with Enter / A · All attribute points must be spent before continuing' });
  panel.root.setAttribute('role', 'dialog'); panel.root.setAttribute('aria-label', allowBank ? 'Optional end-of-match attribute training' : 'Required end-of-match attribute training');
  return panel;
}
