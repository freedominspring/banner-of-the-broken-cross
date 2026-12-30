import { beforeEach, describe, expect, it, vi } from 'vitest';
import { openCampaignMap } from '../src/game/ui/campaign-map';
import type { Item, MenuOpts } from '../src/game/ui/menu';
import { newProfile } from '../src/game/meta/save';
import type { AudioEngine } from '../src/engine/audio';
const { panels } = vi.hoisted(() => ({ panels: [] as any[] }));
vi.mock('../src/game/ui/menu', () => ({ MenuPanel: class {
  closed = false; tab = 0; root = { classList: { add() {} }, querySelector: () => ({ append() {} }) };
  constructor(_parent: HTMLElement, public options: MenuOpts) { panels.at(-1)?.close(); panels.push(this); }
  close() { this.closed = true; } setTab(tab: number) { this.tab = tab; }
} }));
const current = () => panels.at(-1)!;
const button = (id: string) => current().options.tabs[current().tab].items().find((it: Item) => it.kind === 'button' && it.id === id) as Extract<Item, { kind: 'button' }>;
const audio = { unlock: vi.fn(), play: vi.fn() } as unknown as AudioEngine;
beforeEach(() => { panels.length = 0; vi.stubGlobal('document', { createElement: () => ({ className: '', textContent: '' }) }); });
describe('campaign mission launch choice', () => {
  it('never launches on mission selection; first attempts offer beginning and a disabled Continue', () => {
    const p = newProfile(), start = vi.fn(), handle = openCampaignMap({} as HTMLElement, audio, p, start, vi.fn());
    button('mission-1').action(); expect(start).not.toHaveBeenCalled(); expect(current().options.id).toBe('campaign-mission-start');
    expect(button('continue').disabled).toBe(true); button('beginning').action(); button('beginning').action();
    expect(start).toHaveBeenCalledTimes(1); expect(start.mock.calls[0][1]).toBe('beginning'); handle.close(); expect(current().closed).toBe(true);
  });
  it.each(['continue', 'beginning'] as const)('offers an unfinished completed-mission replay and launches %s explicitly', mode => {
    const p = newProfile(); p.campaign = { completed: [1], checkpoints: { 1: { scene: 2, beat: 8 } } };
    const start = vi.fn(); openCampaignMap({} as HTMLElement, audio, p, start, vi.fn()); button('mission-1').action();
    expect(button('continue').disabled).not.toBe(true); expect(button('continue').hint).toContain('Christian'); button(mode).action();
    expect(start.mock.calls[0][1]).toBe(mode);
  });
  it('Back returns to a single map without discarding the unfinished attempt', () => {
    const p = newProfile(); p.campaign!.checkpoints = { 1: { scene: 6, beat: 8 } }; const before = JSON.stringify(p);
    const start = vi.fn(), handle = openCampaignMap({} as HTMLElement, audio, p, start, vi.fn()); button('mission-1').action(); button('back').action();
    expect(current().options.id).toBe('campaign-map'); expect(panels.filter(p => !p.closed)).toHaveLength(1); expect(JSON.stringify(p)).toBe(before);
    button('mission-1').action(); handle.close(); expect(panels.every(p => p.closed)).toBe(true); button('continue').action(); expect(start).not.toHaveBeenCalled();
  });
  it('keeps undeveloped missions locked and rejects an invalid checkpoint', () => {
    const p = newProfile(); p.campaign = { completed: [1, 2], checkpoints: { 1: { scene: 90, beat: 2 } } };
    const start = vi.fn(); openCampaignMap({} as HTMLElement, audio, p, start, vi.fn()); expect(button('mission-4').disabled).toBe(true);
    button('mission-4').action(); expect(current().options.id).toBe('campaign-map'); button('mission-1').action(); expect(button('continue').disabled).toBe(true);
    expect(start).not.toHaveBeenCalled();
  });
});
