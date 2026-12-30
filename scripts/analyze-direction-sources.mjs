import {readFileSync,writeFileSync} from 'node:fs';
import {spawn} from 'node:child_process';
const plan=JSON.parse(readFileSync('art-source/directional-sprites/generation-plan.json','utf8'));
const receipts=JSON.parse(readFileSync('art-source/directional-sprites/generated-files.json','utf8'));
const requested=process.argv.slice(2),jobs=plan.jobs.filter(j=>j.kind==='combat'&&j.rig==='humanoid'&&receipts.files.some(r=>r.id===j.id&&r.selected)&&(!requested.length||requested.includes(j.id)));
const results=[];let next=0;
async function worker(){while(next<jobs.length){const job=jobs[next++];const result=await new Promise(resolve=>{
 const child=spawn('powershell.exe',['-NoProfile','-ExecutionPolicy','RemoteSigned','-File','scripts/analyze-direction-source.ps1','-JobId',job.id],{windowsHide:true});let output='';child.stdout.on('data',b=>output+=b);child.stderr.on('data',b=>output+=b);child.on('close',code=>resolve({id:job.id,code,output:output.trim()}));
 });results.push(result);console.log(JSON.stringify(result));}}
await Promise.all(Array.from({length:4},worker));writeFileSync('screenshots/directional-review/source-layout-summary.json',JSON.stringify(results,null,2)+'\n');
