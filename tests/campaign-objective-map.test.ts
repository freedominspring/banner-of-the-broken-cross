import { afterEach, describe, expect, it, vi } from 'vitest';
import { CampaignSim } from '../src/game/campaign-sim';
import { MISSION_THREE_ROUTE } from '../src/game/mission-three-story';
import { drawObjectiveMap } from '../src/game/ui/objective-guidance';
import { newProfile } from '../src/game/meta/save';

afterEach(() => vi.unstubAllGlobals());
describe('new campaign-cell objective map rendering', () => {
  it.each(MISSION_THREE_ROUTE.map((scene, index) => [scene.id, index] as const))('draws both maps without requiring old discovery lists: %s', (_id, index) => {
    const methods = new Map<string, ReturnType<typeof vi.fn>>();
    const context = new Proxy({ canvas: { dataset: {} } } as unknown as CanvasRenderingContext2D, {
      get(target, key) {
        if (key in target) return Reflect.get(target, key);
        const name = String(key);
        if (!methods.has(name)) methods.set(name, name === 'measureText' ? vi.fn((text: string) => ({ width: text.length * 6 })) : vi.fn());
        return methods.get(name);
      },
    });
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => context }) });
    const profile = newProfile();
    profile.campaign!.checkpoints = { 3: { scene: index, beat: 0 } };
    const sim = new CampaignSim({ hero: 'natalie', campaignMission: 3, campaignProfile: profile, campaignStart: 'continue', seed: 303, godMode: true });
    expect(sim.storySceneIndex).toBe(index);
    expect(() => drawObjectiveMap(context, sim, null, 0, 0, 205, false)).not.toThrow();
    expect(() => drawObjectiveMap(context, sim, null, 0, 0, 760, true)).not.toThrow();
    expect(methods.get('drawImage')).toHaveBeenCalledTimes(2);
    expect(methods.get('fillText')!.mock.calls.flat()).toContain('N ↑');
  });
});
