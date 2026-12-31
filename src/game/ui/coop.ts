import type { AudioEngine } from '../../engine/audio';
import { PAD } from '../../engine/input/actions';
import { bindingLabel } from '../../engine/input/glyphs';
import { padTypeOf } from './theme';
import { HEROES, HERO_IDS, STARTER_IDS, type HeroId } from '../data/heroes';
import { chooseHordeFirearms, createProfileInSlot, hordeFirearmRule, loadSaveSlots, type HordeFirearmsRule, type Profile } from '../meta/save';
import { HORDE_COOP_STANDARD_GUEST, HORDE_RULE_OPTIONS, HORDE_RULE_SCOPE, hordeCoopDenial } from './horde-firearms-choice';

export interface CoopSelection { profile: Profile; slot: number; hero: HeroId }
interface Choice { label: string; detail: string; enabled: boolean; slot?: number; hero?: HeroId; create?: boolean }

/** Controller-only join flow. It deliberately polls a specific Gamepad slot so Player 1's menu cannot steal Player 2's A press. */
export async function chooseCoopPlayer(ui: HTMLElement, audio: AudioEngine, padIndex: number, activeSlot: number, hostRule?: HordeFirearmsRule): Promise<CoopSelection | null> {
  const menu = new PadPicker(ui, audio, padIndex);
  try {
    for (;;) {
      const slots = loadSaveSlots();
      const profileChoices: Choice[] = slots.profiles.map((p, slot) => {
        if (!p) return { label: `Create Profile ${slot + 1}`, detail: 'Start a fresh co-op profile', enabled: slot !== activeSlot, slot, create: true };
        const blocked = hostRule && hordeCoopDenial(hostRule, p);
        const rule = hostRule && hordeFirearmRule(p);
        const status = rule === 'disabled' ? ' · No Firearms' : rule === 'enabled' ? ' · Standard Horde' : hostRule ? ' · First Horde entry' : '';
        return { label: `Profile ${slot + 1}`, detail: slot === activeSlot ? 'In use by Player 1' : blocked || `Rank ${p.rank} · ${p.recruits.length} recruits${status}`,
          enabled: slot !== activeSlot && !blocked, slot };
      });
      const selectedSlot = await menu.select('PLAYER 2 · PROFILE', hostRule === 'disabled' ? 'No Firearms Horde · choose a profile or create one' : 'Choose a profile or create one', profileChoices);
      if (selectedSlot === null) return null;
      const selected = profileChoices[selectedSlot];
      if (!selected?.enabled || selected.slot === undefined) continue;
      const profile = selected.create ? createProfileInSlot(selected.slot) : slots.profiles[selected.slot];
      if (!profile) continue;
      const unlocked = [...STARTER_IDS, ...profile.recruits.filter((id): id is HeroId => (HERO_IDS as string[]).includes(id))]
        .filter((id, i, all) => all.indexOf(id) === i);
      const heroChoices = unlocked.map(hero => ({ label: HEROES[hero].name, detail: `${HEROES[hero].role} · Level ${profile.heroes[hero].level}`, enabled: true, hero }));
      const heroIndex = await menu.select('PLAYER 2 · CHARACTER', hostRule === 'disabled' && hordeFirearmRule(profile) === 'enabled'
        ? HORDE_COOP_STANDARD_GUEST : 'Choose an unlocked character', heroChoices);
      if (heroIndex === null) continue;
      const picked = heroChoices[heroIndex];
      if (!picked?.hero) continue;
      if (hostRule && !hordeFirearmRule(profile) && !await chooseGuestHordeRules(menu, profile, hostRule)) continue;
      if (hostRule && hordeCoopDenial(hostRule, profile)) continue;
      return { profile, slot: selected.slot, hero: picked.hero };
    }
  } finally { menu.close(); }
}

async function chooseGuestHordeRules(menu: PadPicker, profile: Profile, host: HordeFirearmsRule): Promise<boolean> {
  for (;;) {
    const options = HORDE_RULE_OPTIONS.map(option => ({ ...option, enabled: host === 'disabled' || option.rule === 'enabled',
      detail: host === 'enabled' && option.rule === 'disabled' ? 'Choose this rule when starting your own Horde run or joining a No Firearms host.' : option.detail }));
    const index = await menu.select('PLAYER 2 · FIRST HORDE RUN', HORDE_RULE_SCOPE, options);
    if (index === null) return false;
    const option = options[index];
    if (!option?.enabled) continue;
    const detail = host === 'disabled' && option.rule === 'enabled' ? `${HORDE_RULE_SCOPE} ${HORDE_COOP_STANDARD_GUEST}` : HORDE_RULE_SCOPE;
    const confirm = await menu.select(`CONFIRM ${option.label.toUpperCase()}`, detail, [
      { label: 'Change choice', detail: 'Return to the Horde rules', enabled: true },
      { label: `Confirm ${option.label} and join`, detail: option.detail, enabled: true },
    ]);
    if (confirm !== 1) continue;
    if (chooseHordeFirearms(profile, option.rule) || hordeFirearmRule(profile) === option.rule) return true;
    const retry = await menu.select('PLAYER 2 · SAVE FAILED', 'Your Horde choice could not be saved.', [
      { label: 'Try again', detail: 'Return to the Horde rules', enabled: true },
      { label: 'Choose another profile', detail: 'Go back without joining', enabled: true },
    ]);
    if (retry !== 0) return false;
  }
}

class PadPicker {
  private root: HTMLDivElement; private title: HTMLHeadingElement; private subtitle: HTMLDivElement; private list: HTMLDivElement; private footer: HTMLDivElement;
  private options: Choice[] = []; private selected = 0; private resolve: ((n: number | null) => void) | null = null; private raf = 0; private previous = new Set<number>(); private nextRepeat = 0; private closed = false;
  constructor(private ui: HTMLElement, private audio: AudioEngine, private padIndex: number) {
    this.root = document.createElement('div'); this.root.className = 'coop-picker';
    Object.assign(this.root.style, { position: 'absolute', inset: '0', zIndex: '40', display: 'flex', justifyContent: 'center', alignItems: 'center', background: 'rgba(5,3,8,.78)', color: '#efe4ca', fontFamily: 'Georgia, serif', pointerEvents: 'auto' });
    const panel = document.createElement('div'); Object.assign(panel.style, { width: 'min(700px, 88vw)', maxHeight: '82vh', overflow: 'auto', padding: '28px 34px', background: 'linear-gradient(145deg,rgba(34,19,25,.98),rgba(10,10,18,.98))', border: '1px solid #a88658', boxShadow: '0 0 45px rgba(0,0,0,.7)' });
    this.title = document.createElement('h2'); Object.assign(this.title.style, { margin: '0 0 8px', color: '#e1b86a', letterSpacing: '.08em' });
    this.subtitle = document.createElement('div'); Object.assign(this.subtitle.style, { marginBottom: '20px', color: '#bfb6a7' });
    this.list = document.createElement('div'); this.footer = document.createElement('div'); Object.assign(this.footer.style, { marginTop: '22px', color: '#9c927e', fontSize: '14px' });
    panel.append(this.title, this.subtitle, this.list, this.footer); this.root.append(panel); ui.append(this.root);
    window.addEventListener('keydown', this.onBack, true);
  }
  select(title: string, subtitle: string, options: Choice[]): Promise<number | null> {
    if (this.closed) return Promise.resolve(null);
    this.title.textContent = title; this.subtitle.textContent = subtitle; this.options = options; this.selected = Math.max(0, options.findIndex(o => o.enabled)); this.render();
    const p = this.pad(); this.previous = new Set(p ? p.buttons.map((b, i) => b.value > 0.5 ? i : -1).filter(i => i >= 0) : []);
    return new Promise(resolve => { this.resolve = resolve; this.raf = requestAnimationFrame(this.loop); });
  }
  private finish(value: number | null) {
    if (this.raf) cancelAnimationFrame(this.raf); this.raf = 0;
    const resolve = this.resolve; this.resolve = null; resolve?.(value);
  }
  private back = () => { if (this.resolve && !this.closed) { this.audio.play('ui.back'); this.finish(null); } };
  private onBack = (event: KeyboardEvent) => {
    if (this.closed || !['Backspace', 'KeyP'].includes(event.code)) return;
    event.preventDefault(); event.stopImmediatePropagation();
    if (!event.repeat) this.back();
  };
  private pad() { return navigator.getGamepads ? navigator.getGamepads()[this.padIndex] ?? null : null; }
  private loop = (now: number) => {
    if (!this.resolve) return;
    const p = this.pad(); const held = new Set<number>(); if (p?.connected) p.buttons.forEach((b, i) => { if (b.value > 0.5) held.add(i); });
    if (!p?.connected) { this.finish(null); return; }
    const pressed = (i: number) => held.has(i) && !this.previous.has(i); const axisY = p?.axes[1] ?? 0;
    if (pressed(PAD.A)) { if (this.options[this.selected]?.enabled) { this.audio.play('ui.select'); this.finish(this.selected); return; } }
    if (pressed(PAD.B)) { this.back(); return; }
    const navUp = pressed(PAD.UP) || axisY < -0.55 && (now >= this.nextRepeat); const navDown = pressed(PAD.DOWN) || axisY > 0.55 && (now >= this.nextRepeat);
    if (navUp || navDown) { this.nextRepeat = now + 180; this.move(navUp ? -1 : 1); }
    this.previous = held; this.raf = requestAnimationFrame(this.loop);
  };
  private move(dir: number) {
    if (!this.options.length) return;
    for (let n = 0; n < this.options.length; n++) { this.selected = (this.selected + dir + this.options.length) % this.options.length; if (this.options[this.selected].enabled) break; }
    this.audio.play('ui.move'); this.render();
  }
  private render() {
    this.list.replaceChildren();
    this.options.forEach((o, i) => { const row = document.createElement('div'); Object.assign(row.style, { padding: '13px 16px', margin: '7px 0', border: i === this.selected ? '1px solid #e1b86a' : '1px solid rgba(168,134,88,.28)', background: i === this.selected ? 'rgba(168,134,88,.22)' : 'rgba(0,0,0,.2)', opacity: o.enabled ? '1' : '.42' });
      const label = document.createElement('div'); label.textContent = `${i === this.selected ? '▶ ' : ''}${o.label}`; label.style.fontSize = '18px'; label.style.color = i === this.selected ? '#ffe3a4' : '#efe4ca';
      const detail = document.createElement('div'); detail.textContent = o.detail; detail.style.marginTop = '4px'; detail.style.fontSize = '13px'; detail.style.color = '#a9a092'; row.append(label, detail); this.list.append(row); });
    const padType = padTypeOf(this.pad()?.id ?? '');
    const button = (index: number) => bindingLabel({ type: 'padButton', index }, padType);
    this.footer.textContent = `D-pad / left stick to navigate · ${button(PAD.A)} to confirm · ${button(PAD.B)} / P / Backspace to go back`;
    const back = document.createElement('button'); back.type = 'button'; back.textContent = 'Back';
    Object.assign(back.style, { marginLeft: '12px', minWidth: '72px', minHeight: '44px', cursor: 'pointer' });
    back.onclick = event => { event.stopPropagation(); this.back(); }; this.footer.append(back);
    this.list.children[this.selected]?.scrollIntoView({ block: 'nearest' });
  }
  close() { if (this.closed) return; this.closed = true; this.finish(null); window.removeEventListener('keydown', this.onBack, true); this.root.remove(); }
}
