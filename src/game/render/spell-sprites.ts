import { HERO_IDS, type HeroId } from '../data/heroes';
import { spellVisual, spellFrame, spellUV, HEALING_VISUAL_ID } from '../data/spell-visuals';
import { makeMasterySpellAtlas, MASTERY_SPELL_TILE, MASTERY_ATLAS_ROWS } from './mastery-spell-atlas';
import type { Renderer } from '../../engine/render/renderer';
import type { Sim } from '../sim';

export interface SpellBurst { id: string; x: number; y: number; z: number; age: number; duration: number; scale: number; phase: 'cast'|'impact'; }
/** Only ten small RGBA atlases. Decode at entry; upload lazily per visible hero. */
export class SpellSprites {
  private images=new Map<HeroId,HTMLImageElement>(); private textures=new Map<HeroId,WebGLTexture>();
  private masteryTexture?: WebGLTexture;
  constructor(private r: Renderer) {}
  async load() {
    await Promise.all(HERO_IDS.map(async hero=>{
      const image=new Image(); image.src=`./sprites/spells/${hero}.png`;
      await image.decode();
      if(image.width!==768||image.height!==640) throw new Error(`Invalid spell atlas: ${hero}`);
      this.images.set(hero,image);
    }));
  }
  draw(id: string, x: number, y: number, z: number, age: number, duration: number, phase: 'cast'|'impact'|'loop', size?: number, alpha=1, angle=0) {
    const v=spellVisual(id); if(!v) return false;
    if (v.mastery) {
      if (!this.masteryTexture) {
        const atlas = makeMasterySpellAtlas(this.r.canvas.ownerDocument);
        if (!atlas) return false;
        this.masteryTexture = this.r.createTexture(atlas);
      }
      this.r.spellSprite(this.masteryTexture, x, y, z, size ?? v.size, spellUV(v.row, spellFrame(age, duration, phase), MASTERY_ATLAS_ROWS, MASTERY_SPELL_TILE), alpha, angle);
      return true;
    }
    let texture=this.textures.get(v.hero);
    if(!texture) { const image=this.images.get(v.hero); if(!image) return false; texture=this.r.createTexture(image); this.textures.set(v.hero,texture); }
    this.r.spellSprite(texture,x,y,z,size??v.size,spellUV(v.row,spellFrame(age,duration,phase)),alpha,angle); return true;
  }
  drawHealing(hand: readonly [number, number, number], phase: number) {
    const intensity = Math.min(1, phase * 4) * Math.min(1, (1 - phase) * 4);
    return this.draw(HEALING_VISUAL_ID, hand[0], hand[1], hand[2], phase, 1, 'cast', .75, intensity);
  }
  emit(sim: Sim, bursts: readonly SpellBurst[], time: number, amount: number) {
    // Even on low particle settings retain a readable primary spell silhouette.
    const alpha=amount<=0?.7:1;
    for(const b of bursts) this.draw(b.id,b.x,b.y,b.z,b.age,b.duration,b.phase,undefined===b.scale?undefined:spellVisual(b.id)!.size*b.scale,
      alpha*Math.min(1,(b.duration-b.age)*8));
    for(const e of sim.world.query('proj')) {
      if ('isEntityOnVisibleFloor' in sim && !(sim as Sim & {isEntityOnVisibleFloor(e:number):boolean}).isEntityOnVisibleFloor(e)) continue;
      const p=sim.world.get(e,'proj')!, t=sim.world.get(e,'tf')!;
      if(p.spell) this.draw(p.spell,t.x,t.y,t.z,time+e*.017,1,'loop',Math.max(.55,Math.min(2.25,p.radius*2.4)),alpha);
    }
    for(const h of sim.hazards) {
      if(!h.spell) continue;
      this.draw(h.spell,h.x,(sim.arena.terrainHeight?.(h.x,h.z)??0)+.65,h.z,time,1,'loop',Math.min(3.2,1+h.r*.35),alpha*.6*Math.min(1,h.life));
    }
  }
  dispose() { for(const t of this.textures.values()) this.r.gl.deleteTexture(t); if (this.masteryTexture) this.r.deleteTexture(this.masteryTexture); this.masteryTexture = undefined; this.textures.clear(); this.images.clear(); }
}
