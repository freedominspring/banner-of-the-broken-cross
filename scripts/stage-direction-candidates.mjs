// Select measured candidates for mechanical PRE-FLIGHT only. This never grants
// visual approval; the manifest ingester refuses pending-review candidates.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
const base='art-source/directional-sprites',json=p=>JSON.parse(readFileSync(p,'utf8').replace(/^\uFEFF/,''));
const plan=json(base+'/generation-plan.json'),receipts=json(base+'/generated-files.json');
const preferred={christian:'christian-locomotion-guide.png',wayward:'wayward-locomotion-initial.png',natalie:'natalie-locomotion-initial.png',edmund:'edmund-locomotion-guide.png',bard:'bard-locomotion-guide.png',thomas:'thomas-locomotion-guide.png'};
const cleanup=json(base+'/cleaned/cleanup-report.json').files;
const staged=[],pending=[];
const southeastRepairs={
 cafe_barista:'cafe_barista-southeast-repair-c2685bf7-7e41-4bd2-b342-56c328de3762.png',
 gate_soldier:'gate_soldier-southeast-repair-635c92a5-6f38-4e64-8a0d-ae8776607837.png',
 modern_driver:'modern_driver-southeast-repair-2c7bb661-63cb-4e26-be71-8b31f88fa304.png',
};
for(const job of plan.jobs.filter(j=>j.kind==='locomotion')) {
  const candidates=receipts.files.filter(r=>r.id===job.id);
  let choice=preferred[job.character]?candidates.find(r=>(r.originalAsset??r.asset).endsWith('/'+preferred[job.character])):candidates.at(-1);
  if(!choice){pending.push(job.id);continue;}
  for(const r of candidates)r.selected=false;
  if(job.character==='gray_hound'&&!choice.asset.includes('spacious')){pending.push(job.id);continue;}
  if(job.character==='orc_grunt') { pending.push(job.id+' (user-approved current artwork retained)'); continue; }
  const raw=choice.originalAsset??choice.asset.replace('/cleaned/','/generated/');
  const cleaned=cleanup.find(r=>r.source===raw);
  if(cleaned){choice.originalAsset=raw;choice.asset=cleaned.asset;choice.cleanupReport=base+'/cleaned/cleanup-report.json';}
  if(['christian','natalie','edmund'].includes(job.character)) {
    job.sourceColumns=11;job.reviewedLayout=true;
    for(const clip of job.clips)clip.sourceColumns=clip.name==='idle'?[0,1]:clip.name==='run'?[3,4,5,6,7,8]:[9,10];
  }
  if(job.character==='medieval_child') {
    job.sourceColumns=9;job.reviewedLayout=true;
    for(const clip of job.clips)clip.sourceColumns=clip.name==='idle'?[0,1]:[3,4,5,6,7,8];
  }
  if(job.character==='christian')job.rowOverrides=[{row:6,sourceAsset:base+'/normalized/christian-east-repair-43f9d8db-60a3-40a2-9513-b110f5cb1ea7.png',sourceRow:0,sourceRows:1,sourceColumns:10,columnMap:[0,1,2,3,4,5,6,7,8,9]}];
  if(job.character==='thomas') {
    job.baseSourceRows=7;job.reviewedLayout=true;job.rowMap=[0,1,2,3,4,null,5,6];
    job.rowOverrides=[{row:5,sourceAsset:base+'/normalized/thomas-northeast-repair-482ae390-e469-4adb-b3b6-460634eb9d62.png',sourceRow:0,sourceRows:1,sourceColumns:10,columnMap:[0,1,2,3,4,5,6,7,8,9]}];
  }
  if(southeastRepairs[job.character]) job.rowOverrides=[{row:7,sourceAsset:base+'/normalized/'+southeastRepairs[job.character],sourceRow:0,sourceRows:1,sourceColumns:10,columnMap:Array.from({length:job.columns},(_,i)=>i)}];
  if(job.rowOverrides?.some(r=>!existsSync(r.sourceAsset))){pending.push(job.id);continue;}
  choice.selected=true;
  if(choice.reviewStatus!=='approved')choice.reviewStatus='pending-final-visual-review';
  staged.push({id:job.id,asset:choice.asset});
}
writeFileSync(base+'/generation-plan.json',JSON.stringify(plan,null,2)+'\n');
writeFileSync(base+'/generated-files.json',JSON.stringify(receipts,null,2)+'\n');
console.log(JSON.stringify({staged:staged.length,pending}));
