// Mechanical alpha/packing preparation only. Painted identities come exclusively
// from the recorded ChatGPT Images sources; never synthesize or mirror poses.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {decodePNG,encodePNG} from './pack-modular-weapons.mjs';
const base='art-source/book-cover-sprites';
const hash=b=>createHash('sha256').update(b).digest('hex');
const json=p=>JSON.parse(readFileSync(p,'utf8').replace(/^\uFEFF/,''));
export function cleanBookAlpha(image,{synthetic=true,padding=2}={}) {
 const {width:w,height:h,rgba}=image,pixels=w*h,seen=new Uint8Array(pixels),keep=new Uint8Array(pixels),queue=new Int32Array(pixels),components=[];
 const neighbors=(p,fn)=>{const x=p%w,y=Math.floor(p/w);for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)if((dx||dy)&&x+dx>=0&&x+dx<w&&y+dy>=0&&y+dy<h)fn(p+dy*w+dx);};
 for(let p=0;p<pixels;p++){
  if(seen[p]||rgba[p*4+3]<=16)continue;let head=0,tail=1;queue[0]=p;seen[p]=1;
  while(head<tail)neighbors(queue[head++],q=>{if(!seen[q]&&rgba[q*4+3]>16){seen[q]=1;queue[tail++]=q;}});
  components.push(Int32Array.from(queue.subarray(0,tail)));
 }
 const largest=Math.max(0,...components.map(c=>c.length)),minimum=Math.max(12,Math.floor(largest*.002));
 for(const c of components)if(c.length>=minimum)for(const p of c)keep[p]=1;
 let fringe=keep;for(let pass=0;pass<2;pass++){const next=fringe.slice();for(let p=0;p<pixels;p++)if(fringe[p])neighbors(p,q=>{if(rgba[q*4+3])next[q]=1;});fringe=next;}
 const out=Buffer.from(rgba);let removed=0,chroma=0;
 for(let p=0;p<pixels;p++){
  const at=p*4,r=rgba[at],g=rgba[at+1],b=rgba[at+2];if(!rgba[at+3])continue;
  // Reviewed pure RGB matte contamination, absent from either book costume.
  // NEVER use chroma cleanup for the genuinely orange/yellow flaming sword.
  const matte=synthetic&&((r>235&&g<20&&b<20)||(r>235&&g>235&&b<20)||(g>235&&r<20&&b<20)||(b>235&&r<20&&g<20)||(r>235&&b>235&&g<20));
  if(!fringe[p]||matte){out[at+3]=0;removed++;if(matte)chroma++;}
 }
 // RGB channels are unchanged, even beneath removed alpha. Padding is empty.
 for(let i=0;i<rgba.length;i+=4){assert.equal(out[i],rgba[i]);assert.equal(out[i+1],rgba[i+1]);assert.equal(out[i+2],rgba[i+2]);assert(out[i+3]<=rgba[i+3]);}
 const nw=w+2*padding,nh=h+2*padding,result=Buffer.alloc(nw*nh*4);
 for(let y=0;y<h;y++)out.copy(result,((y+padding)*nw+padding)*4,y*w*4,(y+1)*w*4);
 return {image:{width:nw,height:nh,rgba:result},evidence:{originalWidth:w,originalHeight:h,width:nw,height:nh,components:components.length,minimumComponentArea:minimum,removedPixels:removed,removedSyntheticChroma:chroma,padding,bodyRgbUnchanged:true,alphaNeverExpanded:true,syntheticChromaEnabled:synthetic}};
}
if(process.argv[1]?.replaceAll('\\','/').endsWith('/book-cover-art.mjs')){
 assert.equal(process.argv[2],'prepare','Use book-cover-art.mjs prepare');
 const receipts=json(base+'/generated-files.json');
 assert(!receipts.selectedHeavyRepair,'A reviewed scoped heavy repair is active. Do not overwrite its selected source with the broad legacy prepare command; use apply-christian-heavy-repair.mjs for that pose.');
 mkdirSync(base+'/cleaned',{recursive:true});
 const records=[];
 for(const file of receipts.files){
  if(file.kind==='weapon'&&receipts.selectedSwordRepair){
   if(!file.parentOriginalAsset){file.parentOriginalAsset=file.originalAsset;file.parentOriginalSha256=file.originalSha256;file.parentGenerationFile=file.sourceGenerationFile;}
   file.originalAsset=receipts.selectedSwordRepair.originalAsset;
   file.sourceGenerationFile=receipts.selectedSwordRepair.sourceGenerationFile;
   file.editPrompt=receipts.selectedSwordRepair.prompt;
  }
  assert(['christian','natalie'].includes(file.character));assert(file.originalAsset.startsWith(base+'/generated/'));assert(file.asset.startsWith(base+'/cleaned/'));
  const bytes=readFileSync(file.originalAsset),original=decodePNG(bytes),{image,evidence}=cleanBookAlpha(original,{synthetic:file.kind!=='weapon'}),png=encodePNG(image,[0,1,2,3,4]);
  file.originalSha256=hash(bytes);file.sha256=hash(png);file.width=image.width;file.height=image.height;
  writeFileSync(file.asset,png);records.push({id:file.id,originalAsset:file.originalAsset,originalSha256:file.originalSha256,asset:file.asset,sha256:file.sha256,...evidence});
 }
 writeFileSync(base+'/cleanup-report.json',JSON.stringify({schema:'book-cover-alpha-v1',method:'User-approved alpha-only isolated-fleck/pure-matte cleanup; original RGB unchanged; two transparent border pixels; no repaint, mirroring, pose synthesis or per-cell resizing',records},null,2)+'\n');
 writeFileSync(base+'/generated-files.json',JSON.stringify(receipts,null,2)+'\n');
 console.log('Prepared '+records.length+' immutable, RGB-preserved AI sources.');
}
