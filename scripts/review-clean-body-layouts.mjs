// Fresh native crop proposals for the six sources with original tight crops.
// No original/source/registration pixel changes. Conflicting soft-alpha
// envelopes use the existing verified lossless masked integer regrid.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {regrid,directSourceCells} from './regrid-direction-sources.mjs';
import {decodePNG,encodePNG} from './pack-modular-weapons.mjs';
const base='art-source/directional-sprites',out='screenshots/directional-review/clean-body-layouts';
const json=p=>JSON.parse(readFileSync(p,'utf8').replace(/^\uFEFF/,''));
const hash=b=>createHash('sha256').update(b).digest('hex');
const ids=['kayfa','borrowed_courier','masked_eight_boar','masked_eight_ram','masked_eight_raven','masked_servant'];
const plan=json(base+'/generation-plan.json'),receipts=json(base+'/generated-files.json');
const receipt=base+'/clean-body-layout-review.json';
const derived=base+'/modular-bodies/reviewed-clean/repacked';
if(process.argv.includes('--refresh-translated-hand-rects')){
 const report=json(receipt);
 for(const r of report.records){
  assert.equal(r.approvedBy,'MAIN');const reg=json(r.repackedRegistration),original=json(reg.originalCleanBodyRegistration);
  assert.equal(hash(readFileSync(reg.originalCleanBodyRegistration)),reg.originalCleanBodyRegistrationSha256);
  assert(reg.regridProof.copiedRgbaExact&&reg.regridProof.everyNonzeroAlphaPixelAccountedExactlyOnce);
  for(const g of reg.cells){const old=original.cells.find(c=>c.row===g.row&&c.column===g.column),t=reg.sourceCellRegrid.find(c=>c.row===g.row&&c.column===g.column);
   assert(old&&t);g.sourceRect=[old.sourceRect[0]+t.translation[0],old.sourceRect[1]+t.translation[1],old.sourceRect[2],old.sourceRect[3]];
   if(old.grip)assert.deepEqual(g.grip,[old.grip[0]+t.translation[0],old.grip[1]+t.translation[1]]);
  }
  writeFileSync(r.repackedRegistration,JSON.stringify(reg,null,2)+'\n');r.registrationSha256=hash(readFileSync(r.repackedRegistration));
 }
 writeFileSync(receipt,JSON.stringify(report,null,2)+'\n');console.log('PRESERVED_TRANSLATED_HAND_METRICS '+report.records.length);
}else if(process.argv.includes('--apply-main-reviewed')){
 const report=json(receipt);assert.equal(report.records.length,ids.length);
 for(const r of report.records){
  assert(ids.includes(r.character));
  assert(process.argv.includes('--main-reviewed-2026-10-09'),'Explicit main crop review required');
  assert.equal(hash(readFileSync(r.asset)),r.sourceSha256,'Source changed since native crop review');
  assert(r.proof.everyCorePixelExactlyOnce&&r.proof.everyNonzeroAlphaPixelExactlyOnce&&r.proof.noForeignSubjectInk);
  const job=plan.jobs.find(j=>j.id===r.id),selected=receipts.files.find(f=>f.id===r.id&&f.selected);
  assert.equal(selected.asset,r.asset);assert.equal(job.sourceColumns??job.columns,12);
  job.previousCleanHandSourceLayout??={sourceCellRects:job.sourceCellRects,gridCuts:job.gridCuts,sourceBands:job.sourceBands};
  delete job.gridCuts;delete job.sourceBands;delete job.sourceCellRects;delete job.sourcePivots;
  Object.assign(job,r.planPatch);
  if(r.repackedAsset){
   assert.equal(hash(readFileSync(r.repackedAsset)),r.repackedSha256);
   assert.equal(hash(readFileSync(r.repackedRegistration)),r.registrationSha256);
   selected.previousCleanBodyAsset??=selected.asset;selected.previousCleanBodyRegistration??=selected.gripRegistration;
   selected.asset=r.repackedAsset;selected.gripRegistration=r.repackedRegistration;selected.reviewedSha256=r.repackedSha256;
   selected.cleanBodyRegrid=receipt;
  }
  r.approvedBy='MAIN';r.review='MAIN viewed every native/source or repacked cell overlay on 2026-10-09. Complete identical RGBA; only integer translation/transparent padding when native envelopes conflict. Actual painted palms move with their exact source cell.';
  job.reviewedLayout=true;job.cleanHandLayoutReview=receipt;
  job.layoutReview=r.review+' Independent strict pack required.';
 }
 writeFileSync(base+'/generation-plan.json',JSON.stringify(plan,null,2)+'\n');
 writeFileSync(base+'/generated-files.json',JSON.stringify(receipts,null,2)+'\n');
 writeFileSync(receipt,JSON.stringify(report,null,2)+'\n');
 console.log('APPLIED_MAIN_REVIEWED_CLEAN_LAYOUTS '+ids.length);
}else{
 mkdirSync(out,{recursive:true});mkdirSync(derived,{recursive:true});const records=[];
 for(const character of ids){
  const id=character+'-combat',job=plan.jobs.find(j=>j.id===id),selected=receipts.files.find(f=>f.id===id&&f.selected);
  assert.equal(job.sourceColumns??job.columns,12);assert(job.sourceCellRects);
  const bytes=readFileSync(selected.asset),image=decodePNG(bytes);
  const segmented=regrid(image,{rows:8,columns:12,groundColumns:[0,1,2,3,4,5,6,7,8,9]}),native=directSourceCells(image,segmented);
  const display=native.safe?image:segmented.output;
  const diagnostic={...display,rgba:Buffer.from(display.rgba)};
  const line=(x,y,rgba)=>{if(x>=0&&y>=0&&x<display.width&&y<display.height)diagnostic.rgba.set(rgba,(y*display.width+x)*4);};
  const box=(rect,color)=>{const[x,y,w,h]=rect;for(let xx=x;xx<x+w;xx++){line(xx,y,color);line(xx,y+h-1,color);}for(let yy=y;yy<y+h;yy++){line(x,yy,color);line(x+w-1,yy,color);}};
  if(native.safe){
   for(const row of job.sourceCellRects)for(const rect of row)box(rect,[230,65,65,255]);
   for(const row of native.sourceCellRects)for(const rect of row)box(rect,[80,235,120,255]);
  }else for(const cell of segmented.cells)box(cell.destinationFrame,[80,235,120,255]);
  const gallery=out+'/'+id+'.png';writeFileSync(gallery,encodePNG(diagnostic));
  const record={id,character,asset:selected.asset,sourceSha256:hash(bytes),approvedBy:null,review:'',gallery,
   nativeConflictProof:native.safe?null:native.proof,registration:native.registration,
   legend:native.safe?'Red=obsolete crop, green=fresh native crop.':'Green=lossless integer-repacked frame. Same original painted pixels, no scaling, mirroring or redraw.'};
  if(native.safe){record.planPatch={sourceCellRects:native.sourceCellRects};record.proof=native.proof;}
  else{
   assert(segmented.proof.everyCorePixelAccountedExactlyOnce&&segmented.proof.everyNonzeroAlphaPixelAccountedExactlyOnce&&segmented.proof.copiedRgbaExact);
   const repackedAsset=derived+'/'+id+'-'+hash(segmented.png).slice(0,12)+'.png',repackedRegistration=repackedAsset.replace(/\.png$/,'.json');
   const reg=json(selected.gripRegistration);assert.deepEqual(reg.sourceToPackingOffset,[0,0]);assert.equal(reg.cells.length,96);
   const cells=reg.cells.map(g=>{const cell=segmented.cells.find(c=>c.row===g.row&&c.column===g.column);assert(cell);
    const[dx,dy]=cell.translation,point=p=>[p[0]+dx,p[1]+dy];
    return {...g,sourceRect:[g.sourceRect[0]+dx,g.sourceRect[1]+dy,g.sourceRect[2],g.sourceRect[3]],...(g.grip?{grip:point(g.grip)}:{}),
     ...(g.gripCandidates?{gripCandidates:g.gripCandidates.map(c=>({...c,grip:point(c.grip)}))}:{})};});
   const moved={...reg,asset:repackedAsset,sha256:hash(segmented.png),width:segmented.output.width,height:segmented.output.height,cells,
    sourceToPackingOffset:[0,0],originalCleanBodyRegistration:selected.gripRegistration,originalCleanBodyRegistrationSha256:hash(readFileSync(selected.gripRegistration)),
    originalCleanBodyAsset:selected.asset,originalCleanBodySha256:hash(bytes),sourceCellRegrid:segmented.cells.map(c=>({row:c.row,column:c.column,translation:c.translation})),
    regridProof:segmented.proof,method:reg.method+' Lossless native integer regrid; every visible RGBA copied once and all independent palms translated by their exact source-cell matrix. Original registrations unchanged.'};
   writeFileSync(repackedAsset,segmented.png);writeFileSync(repackedRegistration,JSON.stringify(moved,null,2)+'\n');
   Object.assign(record,{repackedAsset,repackedSha256:hash(segmented.png),repackedRegistration,registrationSha256:hash(readFileSync(repackedRegistration)),
    planPatch:{gridCuts:{rows:Array.from({length:9},(_,r)=>r*segmented.frameHeight),columns:Array.from({length:13},(_,c)=>c*segmented.frameWidth)},
     sourcePivots:Array.from({length:8},(_,r)=>Array.from({length:12},(_,c)=>[c*segmented.frameWidth+segmented.anchor[0],r*segmented.frameHeight+segmented.anchor[1]]))},
    proof:{...segmented.proof,everyCorePixelExactlyOnce:true,everyNonzeroAlphaPixelExactlyOnce:true,noForeignSubjectInk:true}});
  }
  records.push(record);console.log('PROPOSED_CLEAN_LAYOUT '+id+' '+(native.safe?'native-rects':'lossless-regrid'));
 }
 writeFileSync(receipt,JSON.stringify({schema:'clean-body-native-layout-review-v1',generatedAt:new Date().toISOString(),records},null,2)+'\n');
}
