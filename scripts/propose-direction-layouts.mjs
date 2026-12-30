// Read-only pixel diagnostics for already visually counted authored rows.
// Proposals are NOT approvals; the strict source packer must validate all ink.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {chromium} from 'playwright';
const base='art-source/directional-sprites', json=p=>JSON.parse(readFileSync(p,'utf8').replace(/^\uFEFF/,''));
const plan=json(base+'/generation-plan.json'),receipts=json(base+'/generated-files.json');
const requested=process.argv.slice(2);
const jobs=plan.jobs.filter(j=>requested.includes(j.id));
const sources=jobs.map(j=>({...j,receipt:receipts.files.findLast(r=>r.id===j.id&&r.selected)})).filter(j=>j.receipt).map(j=>({...j,png:readFileSync(j.receipt.asset).toString('base64')}));
const browser=await chromium.launch({channel:'msedge'});
try{
 const page=await browser.newPage();
 const results=await page.evaluate(async sources=>{
  const results=[];
  for(const s of sources){
   const im=new Image();im.src='data:image/png;base64,'+s.png;await im.decode();
   const c=document.createElement('canvas');c.width=im.width;c.height=im.height;const g=c.getContext('2d');g.drawImage(im,0,0);const p=g.getImageData(0,0,c.width,c.height).data;
   const projection=Array.from({length:c.height},(_,y)=>{let n=0;for(let x=0;x<c.width;x++)if(p[(y*c.width+x)*4+3]>32)n++;return n;});
   const cuts=[0],boundaries=[];
   for(let r=1;r<8;r++){
    const target=r*c.height/8, low=Math.floor(target-c.height/8*.28), high=Math.ceil(target+c.height/8*.28);
    const candidates=[];
    for(let y=low+1;y<high-1;y++)candidates.push({y,ink:projection[y-1]+projection[y]+projection[y+1],distance:Math.abs(y-target)});
    candidates.sort((a,b)=>a.ink-b.ink||a.distance-b.distance);const chosen=candidates[0];cuts.push(chosen.y);boundaries.push(chosen);
   }
   cuts.push(c.height);
   results.push({id:s.id,asset:s.receipt.asset,width:c.width,height:c.height,gridCuts:{rows:cuts},boundaries,requiresHumanReview:true});
  }
  return results;
 },sources);
 mkdirSync('screenshots/directional-review',{recursive:true});writeFileSync('screenshots/directional-review/layout-proposals.json',JSON.stringify(results,null,2)+'\n');
 console.log(JSON.stringify(results));
}finally{await browser.close();}
