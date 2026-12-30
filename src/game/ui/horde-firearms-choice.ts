import { chooseHordeFirearms, hordeFirearmRule, type HordeFirearmsRule, type Profile } from '../meta/save';
import { MenuPanel, type Item } from './menu';

export const HORDE_RULE_SCOPE = 'This permanent choice applies to every character in this save during Horde. Campaign and Training have their own rules.';
export const HORDE_COOP_RESTRICTED = 'A No Firearms profile can join only a No Firearms Horde host.';
export const HORDE_COOP_STANDARD_GUEST = 'Firearms are unavailable in this run. Your profile keeps Standard Horde for its own runs.';

export const HORDE_RULE_OPTIONS = [
  { rule: 'enabled', label: 'Standard Horde', detail: 'Firearm racks and ammunition services are available during play. Bows, throwables and magic are available.' },
  { rule: 'disabled', label: 'No Firearms', detail: 'Horde disables firearms. Spend your own Valor on exclusive upgrades for melee damage, stamina recovery, direct-hit protection, parrying and knockback resistance. These upgrades last the run. Bows, throwables and magic remain available.' },
] as const;

export function hordeRuleDescription(rule: HordeFirearmsRule) { return HORDE_RULE_OPTIONS.find(option => option.rule === rule)!; }

export function hordeRuleStatus(profile: Profile): Item {
  const rule = hordeFirearmRule(profile);
  if (!rule) return { kind: 'text', label: 'Horde rules · first entry', body: 'You will choose Standard Horde or No Firearms when you first enter Horde.' };
  const { label, detail } = hordeRuleDescription(rule);
  return { kind: 'text', label: `Horde · ${label}`, body: `${detail} This rule is permanent for this save.` };
}

export function hordeCoopDenial(host: HordeFirearmsRule, guest: Profile) {
  return host === 'enabled' && hordeFirearmRule(guest) === 'disabled' ? HORDE_COOP_RESTRICTED : undefined;
}

export function hordeRulePrompt(profile: Profile, persist: (p: Profile) => void, confirmed: () => void,
  cancel: () => void, redraw: () => void, sound: (id: string) => void) {
  let choice: HordeFirearmsRule | undefined, failed = false;
  function back() {
    if (choice) { choice = undefined; failed = false; redraw(); }
    else cancel();
  }
  function items(): Item[] {
    if (!choice) return [
      { kind: 'text', label: 'Choose your Horde rules', body: HORDE_RULE_SCOPE },
      ...HORDE_RULE_OPTIONS.map((option): Item => ({ kind: 'button', id: `horde-rule-${option.rule}`, label: option.label, detail: option.detail,
        action: () => { choice = option.rule; failed = false; redraw(); } })),
      { kind: 'button', id: 'horde-rule-back', label: 'Back', action: back },
    ];
    const selected = choice, { label, detail } = hordeRuleDescription(selected);
    return [
      { kind: 'text', label: `Confirm ${label}`, body: `${detail} ${HORDE_RULE_SCOPE}` },
      ...(failed ? [{ kind: 'text' as const, label: 'Your choice could not be saved', body: 'Try again or go back.' }] : []),
      { kind: 'button', id: 'horde-rule-change', label: 'Change choice', action: back },
      { kind: 'button', id: `horde-rule-confirm-${selected}`, label: `Confirm ${label} and enter Horde`, action: () => {
        if (choice !== selected) return;
        if (chooseHordeFirearms(profile, selected, persist) || hordeFirearmRule(profile) === selected) { choice = undefined; confirmed(); }
        else { failed = true; sound('ui.error'); redraw(); }
      } },
    ];
  }
  return { items, back };
}

export function chooseFirstHordeRules(parent: HTMLElement, profile: Profile, persist: (p: Profile) => void, sound: (id: string) => void): Promise<boolean> {
  if (hordeFirearmRule(profile)) return Promise.resolve(true);
  return new Promise(resolve => {
    let accepted = false;
    const finish = (result: boolean) => { accepted = result; panel.close(); };
    const prompt = hordeRulePrompt(profile, persist, () => finish(true), () => finish(false), () => panel.setTab(0), sound);
    const panel = new MenuPanel(parent, { title: 'First Horde run', id: 'first-horde-rules', sound,
      tabs: [{ name: 'Horde rules', items: prompt.items }], onBack: prompt.back, onDispose: () => resolve(accepted) });
  });
}
