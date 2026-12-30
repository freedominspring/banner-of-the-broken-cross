import type { Enemy } from './types';

export const HORDE_LESSONS = {
  wall_drill: { floor: 0, name: 'Wall Drill', cost: 750, description: 'Perfect parry primes the next landed heavy for 0.35s stagger within 5s. 10s cooldown.' },
  masons_grip: { floor: -1, name: 'Mason’s Grip', cost: 1350, description: 'Breaking an enemy guard restores 12 stamina. 8s cooldown.' },
  sap_circuit: { floor: -2, name: 'Sap Circuit', cost: 2400, description: 'A spell hit marks for 5s. Your next melee hit on that mark restores 6 Focus or Radiance. 10s cooldown.' },
  bilge_guard: { floor: -3, name: 'Bilge Guard', cost: 2750, description: 'Perfect parry grants a barrier that absorbs up to 14 damage for 3s. 12s cooldown.' },
  name_anchor: { floor: -4, name: 'Name Anchor', cost: 3150, description: 'Perfect parry halves knockback for 3s. 12s cooldown.' },
  witness_timing: { floor: 1, name: 'Witness Timing', cost: 1500, description: 'Perfect parry gives its enemy a 0.45s longer riposte window. 8s cooldown.' },
  orrery_lens: { floor: 2, name: 'Orrery Lens', cost: 2450, description: 'A gun weak-point hit within 5s of a paid cast discounts the next eligible cast by up to 5 resource for 6s. 12s cooldown.' },
  quiet_pane: { floor: 3, name: 'Quiet Pane', cost: 2800, description: 'A successful timed reload reduces spread by 15% for 4s. 12s cooldown.' },
  crown_tempo: { floor: 4, name: 'Crown Tempo', cost: 3200, description: 'Perfect parry adds 0.25m melee reach for 3s. 12s cooldown.' },
} as const;

export type HordeLessonId = keyof typeof HORDE_LESSONS;
const LESSON_IDS = Object.keys(HORDE_LESSONS) as HordeLessonId[];
export const HORDE_LESSON_SLOTS = 2;

export function lessonOnFloor(floor: number): HordeLessonId | undefined {
  return LESSON_IDS.find(id => HORDE_LESSONS[id].floor === floor);
}

type LessonEffect = { ready: number; until: number; amount: number };
type LessonLoadout = { active: Map<HordeLessonId, LessonEffect>; bought: Set<HordeLessonId> };

export class HordeLessons {
  private owners = new Map<string, LessonLoadout>();
  private marks = new WeakMap<Enemy, Map<string, number>>();

  has(owner: string, id: HordeLessonId) { return this.owners.get(owner)?.active.has(id) ?? false; }
  learned(owner: string, id: HordeLessonId) { return this.owners.get(owner)?.bought.has(id) ?? false; }
  active(owner: string): HordeLessonId[] { return [...(this.owners.get(owner)?.active.keys() ?? [])]; }
  replacement(owner: string) {
    const active = this.active(owner);
    return active.length >= HORDE_LESSON_SLOTS ? active[0] : undefined;
  }

  /** The caller verifies room, phase and payment before committing. */
  learn(owner: string, id: HordeLessonId, replaces?: HordeLessonId) {
    if (this.learned(owner, id) || this.replacement(owner) !== replaces) return false;
    let loadout = this.owners.get(owner);
    if (!loadout) { loadout = { active: new Map(), bought: new Set() }; this.owners.set(owner, loadout); }
    if (replaces) loadout.active.delete(replaces);
    loadout.active.set(id, { ready: 0, until: 0, amount: 0 });
    loadout.bought.add(id);
    return true;
  }

  private effect(owner: string, id: HordeLessonId) { return this.owners.get(owner)?.active.get(id); }

  private trigger(owner: string, id: HordeLessonId, now: number, cooldown: number, duration = 0, amount = 0) {
    const effect = this.effect(owner, id);
    if (!effect || effect.ready > now) return false;
    Object.assign(effect, { ready: now + cooldown, until: now + duration, amount });
    return true;
  }

  perfectParry(owner: string, now: number, againstEnemy = true): { cues: HordeLessonId[]; riposte: number } {
    const cues: HordeLessonId[] = [];
    if (this.trigger(owner, 'wall_drill', now, 10, 5, 1)) cues.push('wall_drill');
    if (this.trigger(owner, 'bilge_guard', now, 12, 3, 14)) cues.push('bilge_guard');
    if (this.trigger(owner, 'name_anchor', now, 12, 3)) cues.push('name_anchor');
    if (this.trigger(owner, 'crown_tempo', now, 12, 3)) cues.push('crown_tempo');
    const witness = againstEnemy && this.trigger(owner, 'witness_timing', now, 8);
    if (witness) cues.push('witness_timing');
    return { cues, riposte: witness ? .45 : 0 };
  }

  landedHeavy(owner: string, now: number) {
    const effect = this.effect(owner, 'wall_drill');
    if (!effect || effect.until <= now || !effect.amount) return 0;
    effect.amount = 0;
    return .35;
  }

  guardBreak(owner: string, now: number) { return this.trigger(owner, 'masons_grip', now, 8) ? 12 : 0; }

  mark(owner: string, enemy: Enemy, now: number) {
    if (!this.has(owner, 'sap_circuit')) return;
    let marks = this.marks.get(enemy);
    if (!marks) { marks = new Map(); this.marks.set(enemy, marks); }
    marks.set(owner, now + 5);
  }

  touchMark(owner: string, enemy: Enemy, now: number) {
    const marks = this.marks.get(enemy);
    if ((marks?.get(owner) ?? 0) <= now || !this.trigger(owner, 'sap_circuit', now, 10)) return 0;
    marks!.delete(owner);
    return 6;
  }

  absorb(owner: string, now: number, damage: number) {
    const effect = this.effect(owner, 'bilge_guard');
    if (!effect || effect.until <= now || damage <= 0) return damage;
    const absorbed = Math.min(damage, effect.amount);
    effect.amount -= absorbed;
    return damage - absorbed;
  }

  knockback(owner: string, now: number) { return (this.effect(owner, 'name_anchor')?.until ?? 0) > now ? .5 : 1; }
  meleeReach(owner: string, now: number) { return (this.effect(owner, 'crown_tempo')?.until ?? 0) > now ? .25 : 0; }

  reload(owner: string, now: number) { return this.trigger(owner, 'quiet_pane', now, 12, 4); }
  spread(owner: string, now: number) { return (this.effect(owner, 'quiet_pane')?.until ?? 0) > now ? .85 : 1; }

  spellPrice(owner: string, now: number, cost: number) {
    const effect = this.effect(owner, 'orrery_lens');
    return effect && effect.amount && effect.until > now ? cost - Math.min(5, Math.floor(cost / 2)) : cost;
  }

  spellPaid(owner: string, now: number, baseCost: number, cost: number) {
    const effect = this.effect(owner, 'orrery_lens');
    if (!effect || baseCost <= 0) return;
    if (cost < baseCost) { effect.amount = 0; effect.until = 0; }
    else if (effect.ready <= now && (!effect.amount || effect.until <= now)) { effect.amount = 0; effect.until = now + 5; }
  }

  precision(owner: string, now: number) {
    const effect = this.effect(owner, 'orrery_lens');
    return !!effect && !effect.amount && effect.until > now && this.trigger(owner, 'orrery_lens', now, 12, 6, 1);
  }
}
