// Deterministic alpha cleanup/packing of the three approved AI sheets. No model
// renders, substitute identities, mirroring, invented views or per-pose scaling.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { decodePNG, encodePNG } from './pack-modular-weapons.mjs';
const directions = ['S','SW','W','NW','N','NE','E','SE'];
const provenance = JSON.parse(readFileSync('art-source/mission-three/soul-sources.json','utf8'));
const sourceRoot = 'art-source/mission-three', targetRoot = 'assets/sprites/directional';
mkdirSync(sourceRoot,{recursive:true}); mkdirSync(targetRoot,{recursive:true});
const hash = b => createHash('sha256').update(b).digest('hex');
const sources = provenance.sources.map(source => {
  const file = `${sourceRoot}/${source.action}-source.png`;
  if(existsSync(source.generatedFile))copyFileSync(source.generatedFile,file);
  else assert.ok(existsSync(file),source.action+': restore the committed original source PNG');
  const bytes = readFileSync(file), image = decodePNG(bytes);
  // Generated columns are staggered vertically. A full-width horizontal slice
  // would cut feet/hoods; detect each isolated connected figure independently.
  const seen=new Uint8Array(image.width*image.height), labels=new Uint16Array(seen.length), queue=new Int32Array(seen.length), components=[];let label=0;
  for(let p=0;p<seen.length;p++) {
    if(seen[p]||image.rgba[p*4+3]<=32)continue;
    let head=0,tail=1;queue[0]=p;seen[p]=1;
    let l=image.width,r=0,t=image.height,b=0;
    while(head<tail) {
      const at=queue[head++],x=at%image.width,y=Math.floor(at/image.width);
      l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++) {
        const nx=x+dx,ny=y+dy;if(nx<0||nx>=image.width||ny<0||ny>=image.height)continue;
        const n=ny*image.width+nx;if(seen[n]||image.rgba[n*4+3]<=32)continue;seen[n]=1;queue[tail++]=n;
      }
    }
    label++; for(let i=0;i<tail;i++)labels[queue[i]]=label;
    if(tail>800)components.push({l,r,t,b,count:tail,label});
  }
  assert.equal(components.length,8*source.frames,`${source.action}: isolated complete figures required ${JSON.stringify(components)}`);
  components.sort((a,b)=>(a.t+a.b)-(b.t+b.b));
  const crops=Array.from({length:8},(_,row)=>components.slice(row*source.frames,(row+1)*source.frames).sort((a,b)=>(a.l+a.r)-(b.l+b.r)).map(({l,r,t,b,label})=> {
      // Torso center, not a raised hand or stride bounding box, registers the root.
      const beltY=Math.round(t+(b-t)*.49), weights=[];
      for(let x=l;x<=r;x++)for(let y=beltY-2;y<=beltY+2;y++)if(image.rgba[(y*image.width+x)*4+3]>80)weights.push(x);
      weights.sort((a,b)=>a-b); assert.ok(weights.length,'visible belt registration');
      return {l,r,t,b,label,root:weights[Math.floor(weights.length/2)]};
    }));
  return {...source,file,sourceSha256:hash(bytes),image,crops,labels};
});
const size=128, baseline=118;
const scale=108/Math.max(...sources.flatMap(s=>s.crops.flat().map(c=>c.b-c.t+1)));
const records=[];
const animations={};
for(const source of sources) {
  const width=size*source.frames,height=size*8, rgba=Buffer.alloc(width*height*4), mask=Buffer.alloc(rgba.length);
  const anchors={waist:[],back:[],chest:[],neck:[],shoulder:[],core:[]};
  source.crops.forEach((crops,row)=> {
    for(const slot of Object.keys(anchors))anchors[slot][row]=[];
    crops.forEach((crop,frame)=> {
      const yTop=baseline-(crop.b-crop.t)*scale;
      const slots={waist:.49,back:.40,chest:.37,neck:.25,shoulder:.29,core:.49};
      for(const [slot,fraction] of Object.entries(slots))anchors[slot][row][frame]={x:.5,y:(yTop+(baseline-yTop)*fraction)/size,behind:slot==='back'?row<3||row>5:row>=3&&row<=5,scale:.7};
      for(let y=0;y<size;y++)for(let x=0;x<size;x++) {
        const sx=crop.root+(x-64)/scale,sy=crop.b+(y-baseline)/scale;
        if(sx<crop.l-1||sx>crop.r+1||sy<crop.t-1||sy>crop.b+1)continue;
        const x0=Math.floor(sx),y0=Math.floor(sy),dx=sx-x0,dy=sy-y0;
        const color=[0,0,0], weights=[];let alpha=0;
        for(let j=0;j<2;j++)for(let i=0;i<2;i++) {
          const px=x0+i,py=y0+j;if(px<crop.l||px>crop.r||py<crop.t||py>crop.b)continue;
          const at=(py*source.image.width+px)*4, a=source.image.rgba[at+3],weight=(i?dx:1-dx)*(j?dy:1-dy);
          const own=source.labels[py*source.image.width+px];
          if(own && own!==crop.label)continue;
          if(!own && ![-1,0,1].some(oy=>[-1,0,1].some(ox=>source.labels[(py+oy)*source.image.width+px+ox]===crop.label)))continue;
          if(a<12)continue;alpha+=a*weight;for(let k=0;k<3;k++)color[k]+=source.image.rgba[at+k]*a*weight;
        }
        if(alpha<12)continue;
        const at=((row*size+y)*width+frame*size+x)*4;
        for(let k=0;k<3;k++)rgba[at+k]=Math.round(color[k]/alpha);rgba[at+3]=Math.round(alpha);
        // Conservative garment-only coverage: never hood/face/beard/hands/boots.
        const body=(y-yTop)/(baseline-yTop);
        if(body>.33&&body<.77&&Math.abs(x-64)<13&&alpha>100)mask.set([255,255,255,255],at);
      }
    });
  });
  const image=`directional/shipwrecked_soul_${source.action}.png`, recolorMask=`directional/shipwrecked_soul_${source.action}_mask.png`;
  const bytes=encodePNG({width,height,rgba});writeFileSync('assets/sprites/'+image,bytes);
  writeFileSync('assets/sprites/'+recolorMask,encodePNG({width,height,rgba:mask}));
  animations[source.action]={image,frames:source.frames,rows:8,fps:source.action==='run'?5:2,loop:true,anchors,recolorMask};
  records.push({id:'shipwrecked_soul_'+source.action,character:'shipwrecked_soul',kind:'locomotion',image,sha256:hash(bytes),source:source.file,sourceSha256:source.sourceSha256,frameWidth:size,frameHeight:size,pivot:[.5,baseline/size],layout:{clips:[{name:source.action,frames:source.frames,startColumn:0}]},crops:source.crops});
}
const manifestPath='assets/sprites/manifest.json',manifest=JSON.parse(readFileSync(manifestPath,'utf8'));
manifest.characters.shipwrecked_soul={frameWidth:size,frameHeight:size,pivot:[.5,baseline/size],worldHeight:2.14,mirror:false,unarmed:true,directionOrder:directions,strideLength:1.7,footContacts:[0,.5],animations,
 animationAliases:{ready:'idle',walk:'run',interact:'talk',repair:'talk',idle_unarmed:'idle',run_unarmed:'run',talk_unarmed:'talk'},
 equipmentSlots:Object.fromEntries(Object.entries(animations.idle.anchors).map(([slot,track])=>[slot,track.map(row=>row[0])])),
 aiGenerated:true,provenance:{spriteRefresh:'v0.25.0',source:'art-source/mission-three/soul-sources.json',packing:'art-source/mission-three/packing-report.json',anatomy:'humanoid',noncombat:true,review:'Eight authored directions, consistent hood/beard/coat; no borrowed identity or combat poses.'}};
writeFileSync(manifestPath,JSON.stringify(manifest,null,2)+'\n');
writeFileSync(`${sourceRoot}/packing-report.json`,JSON.stringify({schema:'mission-three-soul-packing-v1',identity:'shipwrecked_soul',directions,scale,baseline,cleanup:'Alpha < 12 discarded; premultiplied bilinear downsampling. One shared scale for all figures; belt-root and foot registration only. Garment masks exclude hood/face/beard/hands/boots.',images:records},null,2)+'\n');
console.log(`Packed original shipwrecked_soul identity: 8 directions, idle 2 / walk 4 / talk 2; shared scale ${scale.toFixed(5)}.`);
