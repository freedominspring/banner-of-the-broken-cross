// Candidate staging only: visual approval remains an independent gate.
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {basename} from 'node:path';
const base='art-source/directional-sprites',json=p=>JSON.parse(readFileSync(p,'utf8').replace(/^\uFEFF/,''));
const plan=json(base+'/generation-plan.json'),receipts=json(base+'/generated-files.json');
plan.userApprovedArtworkExceptions=[{character:'orc_grunt',date:'2026-10-08',scope:'Retain all currently shipped sprite artwork temporarily; add modular accessories and attachment metadata. No new body bake.',reason:'User explicitly selected Keep its current sprites temporarily after two image-service output rejections.'}];
const proof=json(base+'/modular-body-proof.json');
if(!receipts.files.some(r=>r.id==='christian-combat'&&r.source===proof.source))receipts.files.push({...proof,id:'christian-combat',character:'christian',selected:false,sourceKind:'modular-ai-body'});
const staged=[],pending=[];
for(const job of plan.jobs.filter(j=>j.kind==='combat')){
 const choices=receipts.files.filter(r=>r.id===job.id);for(const c of choices)c.selected=false;
 if(job.character==='orc_grunt'){pending.push(job.id+' (authorized retained artwork)');continue;}
 const human=job.rig==='humanoid';
 const choice=choices.findLast(r=>human?r.sourceKind==='modular-ai-body':r.sourceKind==='natural-creature-ai');
 if(!choice){pending.push(job.id);continue;}
 const raw=choice.originalAsset??choice.asset;
 const asset=human?base+'/modular-bodies/cleaned/'+basename(raw):base+'/cleaned/'+basename(raw);
 if(!existsSync(asset)){pending.push(job.id+' (cleanup pending)');continue;}
 choice.originalAsset=raw;choice.asset=asset;choice.selected=true;
 if(human)choice.gripRegistration=base+'/modular-bodies/'+basename(raw).replace(/\.png$/,'.json');
 if(choice.reviewStatus!=='approved')choice.reviewStatus='pending-final-visual-review';
 staged.push(job.id);
}
writeFileSync(base+'/generation-plan.json',JSON.stringify(plan,null,2)+'\n');
writeFileSync(base+'/generated-files.json',JSON.stringify(receipts,null,2)+'\n');
console.log(JSON.stringify({staged:staged.length,pending}));
