// Apply main-reviewed lossless geometry proposals; never approve painted art.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const base='art-source/directional-sprites',json=p=>JSON.parse(readFileSync(p,'utf8').replace(/^\uFEFF/,''));
const plan=json(base+'/generation-plan.json'),receipts=json(base+'/generated-files.json'),index=json(base+'/regridded/index.json');
const hash=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
let applied=0;
for(const source of index.sources){
 if(source.id==='christian-locomotion'&&!process.argv.includes('--include-christian-reviewed'))continue;
 if(hash(source.source)!==source.sourceSha256)throw Error('Original reviewed geometry changed '+source.id);
 const proposal=source.preferredProposal,job=plan.jobs.find(j=>j.id===source.id),receipt=receipts.files.findLast(r=>r.id===source.id&&r.selected);
 if(!job||!receipt)throw Error('No selected identity '+source.id);
 const before=receipt.asset;
 for(const key of proposal.clearFields??['gridCuts','sourceBands','sourceCellRects','sourcePivots'])delete job[key];
 Object.assign(job,proposal.planPatch);job.reviewedLayout=true;
 if(source.id==='lothen-locomotion')for(const clip of job.clips)clip.sourceColumns=clip.name==='idle'?[0,1]:[3,4,5,6,7,8];
 receipt.originalAsset??=before;receipt.asset=proposal.receiptAsset;
 if(receipt.asset!==source.source){
  if(hash(source.asset)!==source.sha256)throw Error('Lossless regrid changed '+source.id);
  receipt.sourceRegrid=source.sidecar;
 }
 job.layoutReview='Main reviewed all eight semantic views and actual body/pose identity. Complete source pixels copied once at scale 1 or directly selected by strict sourceCellRects; no posedrawing/mirroring. Original rows and repair overrides retained.';
 applied++;
}
writeFileSync(base+'/generation-plan.json',JSON.stringify(plan,null,2)+'\n');
writeFileSync(base+'/generated-files.json',JSON.stringify(receipts,null,2)+'\n');
console.log(JSON.stringify({applied,christianReviewPending:!process.argv.includes('--include-christian-reviewed')}));
