import { describe, it, expect } from 'vitest';
import { hudScale, campaignHudLayout } from '../src/game/ui/campaign-hud-layout';
import { dialoguePages, campaignSubtitleStyle, defaultSubtitleSettings, subtitleStyle } from '../src/game/ui/subtitles';
import { campaignObjectiveValor, CampaignRewards } from '../src/game/meta/campaign-rewards';
import { CampaignSim } from '../src/game/campaign-sim';
import { newProfile, exportProfile, importProfile } from '../src/game/meta/save';

describe('unobstructed campaign layout', () => {
  it.each([[1280,720,1], [1024,600,1.5], [1600,900,1], [2560,1440,1], [800,600,1.5]])('bounds the corner panels at %dx%d / scale %d', (w,h,s) => {
    for (const split of [false, true]) {
      const l = campaignHudLayout(w,h,hudScale(w,h,s),split);
      for (const r of [l.objective,l.map,l.party]) { expect(r.x).toBeGreaterThan(0); expect(r.x+r.w).toBeLessThan(w); expect(r.y+r.h).toBeLessThan(h*.7); }
      expect(l.map.w).toBeLessThanOrEqual(w*.18); expect(l.objective.y+l.objective.h).toBeLessThan(h*.4);
      expect(l.party.x+l.party.w).toBeLessThan(w*.3);
    }
  });
  it('does not enlarge the logical HUD at 200% Windows display scaling', () => {
    expect(hudScale(2560,1440,1)/2).toBe(hudScale(1280,720,1));
  });
  it('docks only campaign dialogue at the bottom edge and retains accessibility sizes', () => {
    const s = { ...defaultSubtitleSettings(), size: 'xl' as const };
    expect(campaignSubtitleStyle(s,720)).toMatchObject({ bottom: 'max(12px, 2vh)', textAlign: 'left', width: 'calc(100vw - 32px)' });
    expect(campaignSubtitleStyle(s,720).fontSize).toBe(subtitleStyle(s,720).fontSize);
    expect(subtitleStyle(s,720).textAlign).toBe('center');
  });
  it('pages the entire exact dialogue instead of truncating it, including newlines and long words', () => {
    const text = '  Blessed are the peacemakers.\nAnd every original line remains. '.repeat(12) + 'UnbreakableWord';
    const pages = dialoguePages(text, 45, 3, s => s.length, 'Speaker: ');
    expect(pages.length).toBeGreaterThan(3); expect(pages.join('')).toBe(text); expect(pages.every(p => p.length > 0)).toBe(true);
    expect(dialoguePages('Short line.',100,3,s=>s.length)).toEqual(['Short line.']);
    expect(dialoguePages('',100,3,s=>s.length)).toEqual(['']);
  });
});

describe('campaign Valor, without duplicate kill rewards', () => {
  it('grants objective Valor immediately once, carries it across scenes and includes it in summary stats', () => {
    const sim = new CampaignSim({ hero: 'bard', seed: 7 }); const before = sim.valor;
    sim.reward('quest-test','Quest completed',24);
    expect(sim.valor-before).toBe(48); expect(sim.stats.valorEarned).toBe(48);
    sim.reward('quest-test','Quest completed',24); expect(sim.valor-before).toBe(48);
    (sim as any).setScene(2,false); expect(sim.valor-before).toBe(48);
    sim.rewards.finish('christian',false,[],0); expect(sim.valor-before).toBe(48);
  });
  it('uses the existing durable replay receipts to reduce quest Valor to 25%', () => {
    const p = newProfile(), first = new CampaignRewards(p);
    expect(first.award('quest','natalie','Pages',36)).toMatchObject({ xp:36,valor:72 });
    const q = importProfile(exportProfile(p))!, replay = new CampaignRewards(q);
    expect(replay.award('quest','natalie','Pages',36)).toMatchObject({ xp:9,valor:18,replay:true });
    expect(campaignObjectiveValor(0)).toBe(0); expect(campaignObjectiveValor(NaN)).toBe(0);
  });
  it.each(['melee','gun','magic','other'] as const)('retains one normal kill payout for %s', source => {
    const sim = new CampaignSim({ hero:'bard',seed:7 }); const e = sim.spawnEnemy('hooded_servant',8,8); sim.world.flush(); sim.drain();
    const before = sim.valor; sim.killEnemy(e,source,'light');
    expect(sim.valor-before).toBe(60); expect(sim.stats.valorEarned).toBe(60);
    expect(sim.rewards.receipts.at(-1)).toMatchObject({ xp:4,valor:0 });
    sim.killEnemy(e,source,'light'); expect(sim.valor-before).toBe(60);
  });
  it('does not add a second quest-style payout for human companion kills', () => {
    const sim = new CampaignSim({ hero:'bard',seed:7 }); const e = sim.spawnEnemy('orc_grunt',8,8); sim.world.flush();
    sim.damageEnemy(e,10000,{source:'melee',companion:0,ignoreBlock:true});
    expect(sim.stats.valorEarned).toBeGreaterThan(0); expect(sim.rewards.receipts).toHaveLength(0);
  });
});
