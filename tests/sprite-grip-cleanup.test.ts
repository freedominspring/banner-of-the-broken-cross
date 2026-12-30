import { describe, expect, it } from 'vitest';
const { readFileSync } = await import('node:' + 'fs');
const { gripCleanupMask, gripCleanupSelfTest, reviewedCleanBody, registrationGeometryHash, cleanBodyReviewDraft, proposeCleanPalm } = await import('../scripts/' + 'extract-sprite-grips.mjs');
const { encodePNG, decodePNG } = await import('../scripts/' + 'pack-modular-weapons.mjs');
const { createHash } = await import('node:' + 'crypto');
const { Buffer } = await import('node:' + 'buffer');

function raster(width=12,height=12) {
  const pixels=new Uint8Array(width*height*4);
  return {pixels,width,height,put:(x:number,y:number,rgba:number[])=>pixels.set(rgba,(y*width+x)*4),
    mask:(rects?:number[][])=>gripCleanupMask(pixels,width,height,rects)};
}
describe('original-seed registration fringe cleanup',()=>{
  it('passes the no-bitmap-write self-test with cyan/magenta fringes and protected clothing/skin/face',()=>{
    expect(gripCleanupSelfTest()).toEqual({radius:3,cyanCore:1,magentaCore:1,cyanFringe:3,magentaFringe:3,removed:8});
  });
  it('uses Euclidean distance <=3 and never grows again from a dark fringe',()=>{
    const r=raster();r.put(5,5,[0,240,240,255]);
    for(const[x,y]of[[6,5],[7,5],[8,5],[9,5],[7,7],[8,7],[8,8]])r.put(x,y,[3,64,64,255]);
    const {mask,counts}=r.mask();
    for(const[x,y]of[[6,5],[7,5],[8,5],[7,7]])expect(mask[y*12+x]).toBe(1);
    for(const[x,y]of[[9,5],[8,7],[8,8]])expect(mask[y*12+x]).toBe(0);
    expect(counts).toMatchObject({cyanCore:1,cyanFringe:4,removed:5});
  });
  it('requires an ORIGINAL bright seed, not an isolated loose-color or dark-cloth patch',()=>{
    const r=raster();r.put(4,4,[5,165,200,255]);r.put(5,4,[5,65,80,255]);r.put(8,4,[160,15,160,255]);
    expect(r.mask().counts.removed).toBe(0);
  });
  it('clips neighbors to the actual source cell and does not reuse a nearby cell marker',()=>{
    const r=raster();r.put(5,4,[0,240,240,255]);r.put(4,4,[3,60,60,255]);r.put(6,4,[3,60,60,255]);
    const {mask}=r.mask([[0,0,6,12],[6,0,6,12]]);
    expect(mask[4*12+4]).toBe(1);expect(mask[4*12+5]).toBe(1);expect(mask[4*12+6]).toBe(0);
  });
  it('clears strict cores outside tight body crops at the extractor call site without changing nearby skin/cloth',()=>{
    const r=raster();r.put(1,4,[220,0,220,255]);r.put(2,4,[80,5,80,255]);
    r.put(1,8,[0,240,240,255]);r.put(2,8,[5,80,80,160]);
    r.put(1,3,[224,179,142,255]);r.put(1,5,[60,20,90,255]);r.put(1,7,[20,45,95,255]);
    expect(r.mask([[5,2,5,8]]).counts.removed).toBe(0);
    const original=r.pixels.slice(),{mask,counts}=r.mask();
    expect(counts).toEqual({radius:3,cyanCore:1,magentaCore:1,cyanFringe:1,magentaFringe:1,removed:4});
    const cleaned=r.pixels.slice();for(let at=0;at<mask.length;at++)if(mask[at])cleaned[at*4+3]=0;
    for(let i=0;i<original.length;i++)expect(cleaned[i]).toBe(i%4===3&&mask[Math.floor(i/4)]?0:original[i]);
    for(const y of[3,5,7])expect(mask[y*12+1]).toBe(0);
    // Guard the production call, not just the helper's whole-raster default.
    const source=readFileSync(new URL('../scripts/extract-sprite-grips.mjs',import.meta.url),'utf8');
    expect(source).toMatch(/const cleanup=globalThis\.gripCleanupMask\(p,c\.width,c\.height\);/);
  });
  it('only changes masked alpha when applied; original RGB and all outside RGBA are untouched',()=>{
    const r=raster();r.put(5,5,[0,240,240,255]);r.put(6,5,[5,70,70,160]);r.put(5,6,[20,50,100,220]);
    r.put(5,4,[190,145,95,128]);r.put(6,6,[7,60,60,0]);
    const original=r.pixels.slice(),{mask}=r.mask();expect(r.pixels).toEqual(original);
    const cleaned=r.pixels.slice();for(let at=0;at<mask.length;at++)if(mask[at])cleaned[at*4+3]=0;
    for(let i=0;i<original.length;i++)expect(cleaned[i]).toBe(i%4===3&&mask[Math.floor(i/4)]?0:original[i]);
  });
  it('protects lower-saturation warm cloth, blue/purple fabric, neutral shading and brighter hue-adjacent paint',()=>{
    const r=raster();r.put(3,4,[0,200,210,255]);r.put(8,4,[210,0,210,255]);
    const points:[[number,number],number[]][]=[[[2,4],[10,45,100,255]],[[3,3],[190,170,170,255]],
      [[3,5],[0,225,225,255]],[[7,4],[55,18,90,255]],[[8,3],[100,80,100,255]],[[8,5],[40,40,40,255]]];
    for(const[[x,y],rgba]of points)r.put(x,y,rgba);
    // The brighter cyan paint is a strict core itself under the unchanged
    // detector, so test lower-alpha paint that cannot be an original seed.
    r.put(3,5,[0,225,225,8]);
    const{mask}=r.mask();for(const[[x,y]]of points)expect(mask[y*12+x]).toBe(0);
  });
  it('deduplicates overlapping cell coverage and rejects invalid raster/rectangles',()=>{
    const r=raster();r.put(5,5,[240,0,240,255]);r.put(6,5,[80,5,80,255]);
    expect(r.mask([[0,0,12,12],[0,0,12,12]]).counts).toMatchObject({magentaCore:1,magentaFringe:1,removed:2});
    expect(()=>gripCleanupMask(new Uint8Array(3),1,1)).toThrow('raster');
    expect(()=>r.mask([[0,0,1.5,12]])).toThrow('rectangle');
  });
  it('is self-contained for the browser canvas page and imports without running the extractor',()=>{
    const browserFunction=Function('return ('+gripCleanupMask.toString()+')')();
    const r=raster();r.put(5,5,[240,0,240,255]);r.put(6,5,[70,3,70,255]);
    expect(browserFunction(r.pixels,r.width,r.height).counts).toEqual(r.mask().counts);
  });
});

describe('reviewed clean body after original marker registration',()=>{
  const hash=(b:Uint8Array)=>createHash('sha256').update(b).digest('hex');
  function fixture() {
    const r=raster();
    for(const[x,y,rgba]of[[3,3,[0,240,240,255]],[4,3,[240,0,240,160]],[5,3,[255,128,0,255]],
      [3,4,[190,135,90,240]],[4,4,[20,45,95,230]],[8,8,[175,125,90,255]],[9,8,[180,130,100,255]]])r.put(x as number,y as number,rgba as number[]);
    const source=encodePNG({width:12,height:12,rgba:Buffer.from(r.pixels)}),parent=Buffer.from(source),body=Buffer.from(source);
    const registration={width:12,height:12,columns:1,rows:1,sourceToPackingOffset:[0,0],cells:[{row:0,column:0,valid:true,grip:[3.25,3.25],rotation:.5,
      sourceRect:[0,0,12,12],gripCandidates:[{grip:[3.25,3.25],rotation:.5,weight:8,batonWeight:10,distance:2},
        {grip:[9,8],rotation:2,weight:7,batonWeight:8,distance:3}]}]};
    const policy={schema:'reviewed-clean-body-v1',approved:true,review:'Fixture: explicit human review of new clean-body hands, not automatic color inference.',
      sourceHash:hash(source),parentHash:hash(parent),actualbodyHash:hash(body),geometryHash:registrationGeometryHash(registration),padding:0,
      bodyImage:'reviewed-body.png',parentImage:'immutable-parent.png',cells:[{row:0,column:0,action:'retain',
        handBounds:[2,2,4,4],secondary:[],review:'Reviewed actual new palm and angle.'}]};
    return{source,parent,body,registration,policy};
  }
  it('keeps the original unpadded raster byte-for-byte, including ordinary cyan/magenta cloth and magic gloves',()=>{
    const f=fixture(),before=f.body.slice(),raw=structuredClone(f.registration),out=reviewedCleanBody(f.policy,f),p=decodePNG(out.png),original=decodePNG(f.body);
    expect([p.width,p.height]).toEqual([12,12]);expect(out.sourceToPackingOffset).toEqual([0,0]);
    expect(out.png).toEqual(f.body);expect(p.rgba).toEqual(original.rgba);
    expect(f.body).toEqual(before);expect(f.registration).toEqual(raw);expect(out.rawCells).toEqual(raw.cells);
    expect(out.bodyReplacement).toMatchObject({sourceHash:f.policy.sourceHash,parentHash:f.policy.parentHash,actualbodyHash:f.policy.actualbodyHash,padding:0});
    expect(out.cells[0].gripCandidates).toEqual([]);
  });
  it('fails closed on unapproved artwork, any provenance hash, changed source geometry or wrong padding',()=>{
    const f=fixture(),run=(policy:unknown)=>reviewedCleanBody(policy,f);
    expect(()=>run({...f.policy,approved:false})).toThrow('approval');
    expect(()=>run({...f.policy,approvalPending:['Artwork cleanup has not been approved']})).toThrow('Pending clean-body approval gates');
    for(const key of['sourceHash','parentHash','actualbodyHash'])expect(()=>run({...f.policy,[key]:'b'.repeat(64)})).toThrow(key+' mismatch');
    expect(()=>run({...f.policy,geometryHash:'b'.repeat(64)})).toThrow('geometry changed');
    expect(()=>run({...f.policy,padding:2})).toThrow('packing padding changed');
  });
  it('applies an existing 2px selected-layout offset once without shifting original cells or grip coordinates',()=>{
    const f=fixture(),registration={...f.registration,sourceToPackingOffset:[2,2]},policy={...f.policy,padding:2},
      original=decodePNG(f.body),out=reviewedCleanBody(policy,{...f,registration}),p=decodePNG(out.png);
    expect([p.width,p.height]).toEqual([16,16]);expect(out.sourceToPackingOffset).toEqual([2,2]);
    for(let y=0;y<16;y++)for(let x=0;x<16;x++)for(let channel=0;channel<4;channel++)expect(p.rgba[(y*16+x)*4+channel])
      .toBe(x>=2&&x<14&&y>=2&&y<14?original.rgba[((y-2)*12+x-2)*4+channel]:0);
    expect(out.cells[0].sourceRect).toEqual(f.registration.cells[0].sourceRect);
    expect(out.cells[0].grip).toEqual(f.registration.cells[0].grip);expect(out.rawCells).toEqual(f.registration.cells);
    // An already-padded candidate cannot acquire another 2px border.
    expect(()=>reviewedCleanBody({...policy,actualbodyHash:hash(out.png)},{...f,registration,body:out.png})).toThrow('width changed');
    expect(()=>reviewedCleanBody({...policy,padding:0},{...f,registration})).toThrow('packing padding changed');
    expect(()=>reviewedCleanBody(policy,{...f,registration:{...registration,sourceToPackingOffset:[4,4]}})).toThrow('packing offset');
  });
  it('adds only the explicitly reviewed outer margin, preserving all RGBA and immutable registration',()=>{
    const f=fixture(),before=structuredClone(f.registration),original=decodePNG(f.body),review={approvedBy:'MAIN',
      actualbodyHash:f.policy.actualbodyHash,padding:2,evidence:'Human inspected complete rounded contour with boundary antialias, no missing anatomy.'},
      policy={...f.policy,character:'shadow_binder',padding:2,outerPaddingReview:review},out=reviewedCleanBody(policy,f),p=decodePNG(out.png);
    expect([p.width,p.height]).toEqual([16,16]);expect(out.sourceToPackingOffset).toEqual([2,2]);
    for(let y=0;y<16;y++)for(let x=0;x<16;x++)for(let channel=0;channel<4;channel++)expect(p.rgba[(y*16+x)*4+channel])
      .toBe(x>=2&&x<14&&y>=2&&y<14?original.rgba[((y-2)*12+x-2)*4+channel]:0);
    expect(f.registration).toEqual(before);expect(out.rawCells).toEqual(before.cells);expect(out.cells[0].grip).toEqual(before.cells[0].grip);
    expect(()=>reviewedCleanBody({...policy,character:'other'},f)).toThrow('identity');
    expect(()=>reviewedCleanBody({...policy,outerPaddingReview:{...review,approvedBy:'automatic'}},f)).toThrow('main visual review');
    expect(()=>reviewedCleanBody({...policy,outerPaddingReview:{...review,actualbodyHash:'b'.repeat(64)}},f)).toThrow('body hash');
    expect(()=>reviewedCleanBody({...policy,outerPaddingReview:{...review,padding:4}},f)).toThrow('two-pixel');
    expect(()=>reviewedCleanBody(policy,{...f,registration:{...f.registration,sourceToPackingOffset:[2,2]}})).toThrow('once');
  });
  it('rejects opaque/different-size replacements and absent poses instead of rematting, scaling or filling them',()=>{
    const f=fixture(),opaque=decodePNG(f.body);for(let i=3;i<opaque.rgba.length;i+=4)opaque.rgba[i]=255;
    const body=encodePNG(opaque);expect(()=>reviewedCleanBody({...f.policy,actualbodyHash:hash(body)},{...f,body})).toThrow('genuine transparency');
    const resized=encodePNG({width:13,height:12,rgba:Buffer.alloc(13*12*4)});
    expect(()=>reviewedCleanBody({...f.policy,actualbodyHash:hash(resized)},{...f,body:resized})).toThrow('width changed');
    const empty=encodePNG({width:12,height:12,rgba:Buffer.alloc(12*12*4)});
    expect(()=>reviewedCleanBody({...f.policy,actualbodyHash:hash(empty)},{...f,body:empty})).toThrow('cell is empty');
  });
  it('requires fresh per-cell decisions, explicit secondary review and an actual painted point inside human hand bounds',()=>{
    const f=fixture(),review=f.policy.cells[0],run=(cells:unknown)=>reviewedCleanBody({...f.policy,cells},f);
    expect(()=>run([])).toThrow('fresh human');expect(()=>run([review,review])).toThrow('Duplicate');
    expect(()=>run([{...review,secondary:undefined}])).toThrow('Secondary hands');
    expect(()=>run([{...review,handBounds:[8,8,2,2]}])).toThrow('outside hand bounds');
    expect(()=>run([{...review,action:'override',grip:[6,6],rotation:1,handBounds:[5,5,3,3]}])).toThrow('transparent background');
    expect(()=>run([{...review,handBounds:[11,11,3,3]}])).toThrow('outside source cell');
  });
  it('accepts fresh human primary/secondary overrides while keeping original grip evidence and raw coordinates separate',()=>{
    const f=fixture(),review=f.policy.cells[0],policy={...f.policy,cells:[{...review,action:'override',grip:[4.2,4.2],rotation:1.1,
      secondary:[{originalCandidate:1,grip:[8,8],rotation:2.2,handBounds:[7,7,4,3]}]}]};
    const out=reviewedCleanBody(policy,f);expect(out.cells[0].grip).toEqual([4.2,4.2]);expect(out.cells[0].rotation).toBe(1.1);
    expect(out.cells[0].gripCandidates[0]).toMatchObject({grip:[8,8],rotation:2.2,weight:7,batonWeight:8,distance:3});
    expect(out.rawCells[0].grip).toEqual([3.25,3.25]);expect(out.rawCells[0].gripCandidates[1].grip).toEqual([9,8]);
    expect(()=>reviewedCleanBody({...policy,cells:[{...policy.cells[0],secondary:[{originalCandidate:0,handBounds:[2,2,4,4]}]}]},f)).toThrow('independent authored');
  });
  it('allows explicit hidden hands without substituting another visible palm',()=>{
    const f=fixture(),policy={...f.policy,cells:[{...f.policy.cells[0],action:'hidden',secondary:[]}]};
    const out=reviewedCleanBody(policy,f);expect(out.cells[0]).toMatchObject({valid:true,hidden:true});expect(out.cells[0].grip).toBeUndefined();
    expect(out.cells[0].gripCandidates).toBeUndefined();expect(out.rawCells[0].grip).toEqual([3.25,3.25]);
  });
  it('creates hash-bound pending worksheets without blindly retaining old palms or inventing parent provenance',()=>{
    const f=fixture(),registration={...f.registration,sourceSha256:hash(f.source)},before=structuredClone(registration);
    const draft=cleanBodyReviewDraft({...f,registration,bodyImage:'exact-new-source.png',parent:undefined});
    expect(draft).toMatchObject({approved:false,review:'',sourceHash:hash(f.source),actualbodyHash:hash(f.body),
      parentHash:null,parentImage:null,geometryHash:registrationGeometryHash(registration),padding:0});
    expect(draft.cells).toEqual([{row:0,column:0,action:'pending',review:'',secondary:[]}]);
    expect(registration).toEqual(before);expect(()=>reviewedCleanBody(draft,f)).toThrow('approval');
    const parent=cleanBodyReviewDraft({...f,registration,bodyImage:'exact-new-source.png',parentImage:'exact-parent.png'});
    expect(parent.parentHash).toBe(hash(f.parent));expect(parent.parentImage).toBe('exact-parent.png');
    expect(cleanBodyReviewDraft({...f,registration:{...registration,sourceToPackingOffset:[2,2]},bodyImage:'exact-new-source.png',parentImage:'exact-parent.png'}).padding).toBe(2);
    expect(()=>cleanBodyReviewDraft({...f,registration:{...registration,sourceSha256:'b'.repeat(64)},bodyImage:'new.png'})).toThrow('immutable original');
    expect(()=>cleanBodyReviewDraft({...f,registration,bodyImage:'new.png',parentImage:undefined})).toThrow('Immediate parent');
  });
  it('proposes only bounded painted candidates without editing RGB/alpha or reaching another source cell',()=>{
    const r=raster(40,20);for(let y=7;y<=11;y++)for(let x=12;x<=16;x++)r.put(x,y,[195,130,85,240]);
    r.put(25,9,[195,130,85,240]);r.put(8,9,[195,130,85,8]);
    const image={width:r.width,height:r.height,rgba:r.pixels},before=r.pixels.slice(),p=proposeCleanPalm(image,[8,9],[0,0,20,20]);
    expect(p.grip[0]).toBeGreaterThanOrEqual(12);expect(p.grip[0]).toBeLessThanOrEqual(16);
    expect(p.handBounds[0]+p.handBounds[2]).toBeLessThanOrEqual(20);expect(r.pixels).toEqual(before);
    expect(proposeCleanPalm(image,[30,9],[0,0,20,20], 'warm',4)).toBeNull();
    expect(()=>proposeCleanPalm(image,[8,9],[0,0,20,20],'warm',100)).toThrow('bounded');
  });
  it('supports blue gauntlet and purple spell-glove candidates without recolouring or claiming anatomical approval',()=>{
    const r=raster();r.put(4,4,[40,80,140,240]);r.put(8,8,[130,65,165,240]);
    const image={width:12,height:12,rgba:r.pixels},before=r.pixels.slice();
    expect(proposeCleanPalm(image,[4,4],[0,0,12,12],'blue',3)).toMatchObject({grip:[4,4],method:'bounded-nearest-blue-candidate-v1'});
    expect(proposeCleanPalm(image,[8,8],[0,0,12,12],'purple',3)).toMatchObject({grip:[8,8],method:'bounded-nearest-purple-candidate-v1'});
    expect(proposeCleanPalm(image,[4,4],[0,0,12,12],'warm',3)).toBeNull();expect(r.pixels).toEqual(before);
  });
});
