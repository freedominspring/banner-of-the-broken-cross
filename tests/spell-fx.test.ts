import { describe,it,expect,vi } from 'vitest';
import { HERO_IDS } from '../src/game/data/heroes';
import { SPELL_SLOTS,SPELL_VISUALS,spellFrame,spellUV } from '../src/game/data/spell-visuals';
import { Fx } from '../src/game/render/fx';
import { SpellSprites } from '../src/game/render/spell-sprites';
import { Sim } from '../src/game/sim';
import { emptyCommand } from '../src/game/types';
import { castMagic,stepRanged,spawnProj } from '../src/game/guns';
import { stepPlayer } from '../src/game/player';
const { readFileSync }=await import('node:'+'fs');

describe('unique animated spell sheets',()=>{
  it('has a distinct authored row for all 50 spells, abilities and ultimates',()=>{
    expect(Object.keys(SPELL_VISUALS)).toHaveLength(50);
    for(const hero of HERO_IDS) {
      const image=readFileSync(`assets/sprites/spells/${hero}.png`);
      expect([image.readUInt32BE(16),image.readUInt32BE(20)]).toEqual([768,640]);
      expect(image[25]).toBe(6); // real RGBA, not an opaque matte
      expect(SPELL_SLOTS.map(slot=>SPELL_VISUALS[`${hero}:${slot}`].row)).toEqual([0,1,2,3,4]);
      expect(SPELL_SLOTS.every(slot=>SPELL_VISUALS[`${hero}:${slot}`].name.length>0)).toBe(true);
    }
  });
  it('samples six cast frames, a moving core loop and a three-frame impact',()=>{
    expect([0,1,2,3,4,5].map(i=>spellFrame(i/6,1))).toEqual([0,1,2,3,4,5]);
    expect([0,.11,.22].map(t=>spellFrame(t,1,'impact'))).toEqual([3,3,3]);
    expect([0,.34,.67].map(t=>spellFrame(t,1,'impact'))).toEqual([3,4,5]);
    expect([0,1/12,2/12,3/12].map(t=>spellFrame(t,1,'loop'))).toEqual([1,2,3,1]);
    for(let row=0;row<5;row++) for(let frame=0;frame<6;frame++) {
      const [u0,v0,u1,v1]=spellUV(row,frame); expect(u0).toBeGreaterThan(frame/6); expect(u1).toBeLessThan((frame+1)/6);
      expect(v0).toBeGreaterThan(row/5); expect(v1).toBeLessThan((row+1)/5);
    }
  });
  it.each(HERO_IDS)('%s emits its own accepted primary, alternate, abilities and ultimate',hero=>{
    for(const slot of SPELL_SLOTS) {
      const sim=new Sim({hero,seed:66}), p=sim.player; p.mode='magic'; p.lastRanged='magic'; sim.drain();
      if(slot==='primary')castMagic(sim,p,emptyCommand());
      else if(slot==='alternate')stepRanged(sim,p,.016,{...emptyCommand(),alt:true});
      else { if(slot==='ultimate')sim.addMeter(450); stepPlayer(sim,.016,{...emptyCommand(),ability1:slot==='ability1',ability2:slot==='ability2',ultimate:slot==='ultimate'}); }
      expect(sim.drain().filter(e=>e.t==='spellFx').map(e=>e.id),`${hero}:${slot}`).toContain(`${hero}:${slot}`);
    }
  });
  it.each(HERO_IDS)('%s does not show a primary cast when resource payment fails',hero=>{
    const sim=new Sim({hero}); sim.player.focus=0; sim.player.radiance=0;
    castMagic(sim,sim.player,emptyCommand()); expect(sim.drain().filter(e=>e.t==='spellFx')).toHaveLength(0);
  });
  it('captures caster identity and distinct projectile visual at launch',()=>{
    const sim=new Sim({hero:'aseel'}), e=spawnProj(sim,[0,1,0],[0,0,1],10,{kind:'seeker',dmg:2});
    sim.player.hero='stone'; expect(sim.world.get(e,'proj')).toMatchObject({spell:'aseel:primary',ownerHero:'aseel',ownerCompanion:-1});
  });
  it('bounds and expires visual bursts without changing gameplay or requiring particles',()=>{
    const fx=new Fx(); fx.settings.particles=0;
    for(let i=0;i<150;i++)fx.handle({t:'spellFx',id:'natalie:primary',x:2,y:14,z:4});
    expect(fx.spells).toHaveLength(96); expect(fx.spells[0].y).toBe(14);
    fx.update(.1); expect(fx.spells[0].age).toBeCloseTo(.1); fx.update(2); expect(fx.spells).toHaveLength(0);
  });
  it('uploads once per hero and preserves continuous alpha at draw time',()=>{
    const renderer={createTexture:vi.fn(()=>({})),spellSprite:vi.fn(),gl:{deleteTexture:vi.fn()}};
    const library=new SpellSprites(renderer as any); (library as any).images.set('natalie',{});
    library.draw('natalie:primary',1,14,2,.2,1,'cast',1,.4); library.draw('natalie:alternate',1,14,2,.3,1,'cast');
    expect(renderer.createTexture).toHaveBeenCalledTimes(1); expect(renderer.spellSprite.mock.calls[0][6]).toBe(.4);
    library.dispose(); expect(renderer.gl.deleteTexture).toHaveBeenCalledTimes(1);
  });
});
