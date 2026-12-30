import { describe, expect, it, vi } from 'vitest';
import { SilverCoinFeedback, MAX_SILVER_BURSTS, SILVER_COIN_LIFETIME, silverCoinPose, type SilverReceipt, type SilverCoinView } from '../src/game/ui/silver-coins';
import { Hud } from '../src/game/ui/hud';
import { HERO_IDS, HEROES } from '../src/game/data/heroes';
import { Sim } from '../src/game/sim';
import { HordeTowerSim } from '../src/game/horde-tower';
import { CampaignSim } from '../src/game/campaign-sim';
import { buildTowerFloor, FLOOR_HEIGHT } from '../src/game/horde-tower-map';
import { emptyCommand } from '../src/game/types';
import { newProfile } from '../src/game/meta/save';
import { RewardRecipients } from '../src/game/meta/reward-recipients';

const identity = new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
const receipt = (extra: Partial<SilverReceipt> = {}): SilverReceipt => ({ t: 'silver', amount: 7, hero: 'christian', x: 0, y: -1.5, z: 0, ...extra });
const view = (extra: Partial<SilverCoinView> = {}): SilverCoinView => ({ vp: identity, x: 0, width: 800, height: 600, scale: 1, hero: 'christian', companion: -1, profileId: 'p1', ...extra });
function canvas() {
  const noop = () => {};
  return { save: vi.fn(), restore: vi.fn(), beginPath: noop, rect: vi.fn(), clip: vi.fn(), translate: vi.fn(), scale: vi.fn(), ellipse: vi.fn(), fill: noop, stroke: noop, moveTo: noop, lineTo: noop,
    createLinearGradient: () => ({ addColorStop: noop }), fillText: vi.fn(), globalAlpha: 1,
  } as unknown as CanvasRenderingContext2D;
}

describe('Silver coin receipts, not currency pickups', () => {
  it.each(HERO_IDS)('keeps %s and the exact amount on the receipt', hero => {
    const fx = new SilverCoinFeedback(), ev = receipt({hero}); fx.show(ev); fx.update(.2);
    const g = canvas(); expect(fx.draw(g, [view({hero})])).toBe(3);
    expect(fx.bursts[0]).toMatchObject({hero, amount: 7, age: .2});
    expect(g.fillText).toHaveBeenCalledWith('+7 Silver', expect.any(Number), expect.any(Number));
    expect(g.fillText).toHaveBeenCalledWith(`P1 · ${HEROES[hero].name}`, expect.any(Number), expect.any(Number));
    expect(ev).toEqual(receipt({hero}));
  });
  it.each([0,-1,.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1])('ignores invalid gain %s', amount => {
    const fx = new SilverCoinFeedback(); fx.show(receipt({amount})); expect(fx.bursts).toHaveLength(0);
  });
  it('accepts only finite positions and falls back to the correct legacy ground height', () => {
    const fx = new SilverCoinFeedback(); fx.show(receipt({y: undefined}), -32); expect(fx.bursts[0].y).toBe(-32);
    for (const extra of [{x: NaN}, {y: Infinity}, {z: NaN}]) fx.show(receipt(extra)); expect(fx.bursts).toHaveLength(1);
  });
  it('bounds bursts and coin count without changing large exact reward values', () => {
    const fx = new SilverCoinFeedback(); for(let i=0;i<300;i++) fx.show(receipt({amount:10000+i,profileId:`profile-${i}`}));
    fx.update(.2); expect(fx.bursts).toHaveLength(MAX_SILVER_BURSTS);
    const g = canvas(); expect(fx.draw(g,[view()])).toBe(MAX_SILVER_BURSTS*4);
    expect(g.fillText).toHaveBeenCalledWith('+10,299 Silver',expect.any(Number),expect.any(Number));
  });
  it('expires cleanly, pauses, rejects invalid deltas and clears at cell changes', () => {
    const fx = new SilverCoinFeedback(); fx.show(receipt()); fx.update(.2,true);
    for(const dt of [-1,0,NaN,Infinity]) fx.update(dt); expect(fx.bursts[0].age).toBe(0);
    fx.update(.3); expect(fx.bursts[0].age).toBe(.3); fx.update(SILVER_COIN_LIFETIME); expect(fx.bursts).toHaveLength(0);
    fx.show(receipt()); fx.clear(); expect(fx.draw(canvas(),[view()])).toBe(0);
  });
  it('spins and rises with a readable edge and a short fade', () => {
    const a = silverCoinPose(0,0,1), b = silverCoinPose(.2,0,1);
    expect(b.y).toBeLessThan(a.y); expect(b.width).not.toBe(a.width);
    for(let t=0;t<2;t+=.01) { const p=silverCoinPose(t,0,1); expect(p.width).toBeGreaterThanOrEqual(.18); expect(p.alpha).toBeGreaterThanOrEqual(0); expect(p.alpha).toBeLessThanOrEqual(1); }
    expect(silverCoinPose(SILVER_COIN_LIFETIME,0,1)).toMatchObject({alpha:0,visible:false});
  });
  it('projects and clips both co-op cameras without advancing time twice', () => {
    const fx = new SilverCoinFeedback(); fx.show(receipt()); fx.update(.2); const g=canvas();
    const second=new Float32Array(identity); second[12]=.25;
    expect(fx.draw(g,[view({width:400}),view({x:400,width:400,vp:second,companion:0})])).toBe(6);
    expect(g.rect).toHaveBeenCalledWith(0,0,400,600); expect(g.rect).toHaveBeenCalledWith(400,0,400,600);
    expect(fx.bursts[0].age).toBe(.2); expect(g.clip).toHaveBeenCalledTimes(2);
  });
  it('shows off-screen rewards only for their captured owner, including reused co-op slots', () => {
    const fx=new SilverCoinFeedback(); fx.show(receipt({x:100,companion:0,profileId:'former-p2'})); fx.update(.2);
    expect(fx.draw(canvas(),[view(),view({companion:0,hero:'christian',profileId:'new-p2'})])).toBe(0);
    expect(fx.draw(canvas(),[view({companion:0,profileId:'former-p2'})])).toBe(3);
    const primary=new SilverCoinFeedback(); primary.show(receipt({x:100,hero:'natalie',companion:1})); primary.update(.2);
    // An AI award has no profile token and is still identified by its hero.
    expect(primary.draw(canvas(),[view()])).toBe(3);
    expect(primary.draw(canvas(),[view({companion:0,hero:'natalie',profileId:'p2'})])).toBe(0);
  });
  it('merges simultaneous nearby kills into one exact receipt without prolonging it', () => {
    const fx=new SilverCoinFeedback(); fx.show(receipt()); fx.update(.05); fx.show(receipt({amount:5,x:.5}));
    expect(fx.bursts).toHaveLength(1); expect(fx.bursts[0]).toMatchObject({amount:12,age:.05});
    fx.update(.2); fx.show(receipt()); expect(fx.bursts).toHaveLength(2);
  });
  it('never merges another hero, co-op profile, slot or floor into the same receipt', () => {
    const fx=new SilverCoinFeedback(); fx.show(receipt());
    for (const extra of [{hero:'natalie' as const},{profileId:'p2'},{companion:0},{y:30},{x:4}]) fx.show(receipt(extra));
    expect(fx.bursts).toHaveLength(6); expect(fx.bursts.reduce((n,b)=>n+b.amount,0)).toBe(42);
  });
  it('Hud routes Silver through coins even when damage numbers are off', () => {
    const hud=Object.create(Hud.prototype) as Hud; Object.assign(hud,{silverCoins:new SilverCoinFeedback(),floats:[],settings:{damageNumbers:false}});
    const sim=new Sim({hero:'christian',seed:1}); hud.handle(receipt(),sim);
    expect(hud.silverCoins.bursts).toHaveLength(1); expect(hud.floats).toHaveLength(0);
  });
});

describe('authoritative Silver payout keeps floor and owner data', () => {
  it.each(['horde','campaign'] as const)('one %s death gives one coin receipt and one character payout, no Gold', mode => {
    const p=newProfile(), originalGold=p.silver, sim=mode==='horde'?new HordeTowerSim({hero:'christian',seed:5}):new CampaignSim({hero:'bard',seed:5});
    const save=vi.fn(), recipients=new RewardRecipients({profile:p,save}); sim.onSilverDrop=recipients.onSilverDrop;
    const e=sim.spawnEnemy('hooded_servant',sim.playerTf.x+2,sim.playerTf.z+2); sim.world.flush(); sim.drain();
    sim.killEnemy(e,'melee','light'); sim.killEnemy(e,'melee','light');
    const coins=sim.drain().filter(e=>e.t==='silver'); expect(coins).toHaveLength(1);
    const c=coins[0]; expect(c.amount).toBeGreaterThan(0); expect(c).toMatchObject({hero:sim.player.hero,companion:-1,y:sim.world.get(e,'tf')!.y});
    const fx=new SilverCoinFeedback(); fx.show(c); expect(p.heroes[c.hero].silver).toBe(c.amount); expect(p.silver).toBe(originalGold); expect(save).toHaveBeenCalledOnce();
    fx.update(1.4); fx.draw(canvas(),[view()]); expect(p.heroes[c.hero].silver).toBe(c.amount);
  });
  it.each([-4,-1,0,1,4])('projects actual floor %s altitude instead of library zero', floor => {
    const sim=new HordeTowerSim({hero:'christian',seed:7,godMode:true}), arena=buildTowerFloor(floor,7);
    sim.floor=floor; sim.floors.set(floor,sim.newState(arena)); sim.useArena(arena);
    const t=sim.playerTf; t.y=t.py=floor*FLOOR_HEIGHT;
    const e=sim.spawnEnemy('hooded_servant',t.x,t.z+1); sim.world.get(e,'actor')!.hp=1; sim.world.flush(); sim.drain();
    sim.killEnemy(e,'melee','light'); const direct=sim.drain().find(e=>e.t==='silver')!;
    expect(direct.y).toBeCloseTo(floor*FLOOR_HEIGHT);
    const e2=sim.spawnEnemy('hooded_servant',t.x,t.z+1); sim.world.flush(); sim.applyBurn(e2,1,100000,{hero:'christian',companion:-1});
    sim.step(1/60,emptyCommand()); const stepped=sim.drain().find(e=>e.t==='silver')!;
    expect(stepped).toBeDefined(); expect(stepped.y).toBeCloseTo(floor*FLOOR_HEIGHT);
  });
});
