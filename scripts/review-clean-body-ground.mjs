// One fixed ground reference PER direction across every pose, never per-pose
// grounding/resizing. Original sources and painted palm coordinates unchanged.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {regrid} from './regrid-direction-sources.mjs';
import {decodePNG,encodePNG} from './pack-modular-weapons.mjs';
const base='art-source/directional-sprites',file=base+'/bull-clean-body-ground-review.json';
const json=p=>JSON.parse(readFileSync(p,'utf8').replace(/^\uFEFF/,''));
const hash=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
const plan=json(base+'/generation-plan.json'),receipts=json(base+'/generated-files.json');
const job=plan.jobs.find(j=>j.id==='masked_eight_bull-combat'),selected=receipts.files.find(f=>f.id===job.id&&f.selected);
if(process.argv.includes('--apply-main-reviewed-2026-10-09')){
 const r=json(file);assert.equal(hash(selected.asset),r.sourceSha256);assert.equal(selected.asset,r.asset);
 assert.equal(r.sourcePivots.length,8);for(const row of r.sourcePivots){assert.equal(row.length,12);assert(row.every(p=>p[1]===row[0][1]));}
 job.sourcePivots=r.sourcePivots;job.cleanHandGroundReview=file;
 r.approvedBy='MAIN';r.review='MAIN viewed all96 painted Bull poses and fixed per-direction ground lines. One standing reference across all clips preserves authored attack displacement; no per-pose grounding, body/hand rescaling or pixel change.';
 writeFileSync(base+'/generation-plan.json',JSON.stringify(plan,null,2)+'\n');writeFileSync(file,JSON.stringify(r,null,2)+'\n');
 console.log('APPLIED_MAIN_REVIEWED_BULL_GROUND');
}else{
 const image=decodePNG(readFileSync(selected.asset)),g=regrid(image,{rows:8,columns:12,groundColumns:[0,1,2,3,4,5,6,7,8,9]});
 const sourcePivots=Array.from({length:8},(_,r)=>Array.from({length:12},(_,c)=>[g.sourceColumnReferences[c],g.sourceRowGround[r]]));
 const overlay={...image,rgba:Buffer.from(image.rgba)},dot=(x,y)=>{if(x>=0&&y>=0&&x<image.width&&y<image.height)overlay.rgba.set([80,235,120,255],(y*image.width+x)*4);};
 for(let r=0;r<8;r++)for(let c=0;c<12;c++){const[x,y]=sourcePivots[r][c];for(let k=-5;k<=5;k++){dot(x+k,y);dot(x,y+k);}}
 const gallery='screenshots/directional-review/clean-body-layouts/bull-ground.png';mkdirSync('screenshots/directional-review/clean-body-layouts',{recursive:true});writeFileSync(gallery,encodePNG(overlay));
 writeFileSync(file,JSON.stringify({schema:'clean-body-fixed-ground-review-v1',asset:selected.asset,sourceSha256:hash(selected.asset),approvedBy:null,
  sourcePivots,sourceRowGround:g.sourceRowGround,sourceColumnReferences:g.sourceColumnReferences,gallery,
  standingBottoms:Array.from({length:8},(_,r)=>g.cells.filter(c=>c.row===r&&c.column<10).map(c=>c.coreBounds[3])),pixelsChanged:0,perPoseGrounding:false},null,2)+'\n');
 console.log(JSON.stringify({sourceRowGround:g.sourceRowGround,gallery}));
}
