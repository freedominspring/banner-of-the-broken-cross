// Native compositing QA: original, mask overlay, deliberately loud recolour.
// No source/mask/manifest changes. Face/hair preservation requires main review.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {chromium} from 'playwright';
const json=p=>JSON.parse(readFileSync(p,'utf8').replace(/^\uFEFF/,''));
const report=json('art-source/directional-sprites/garment-mask-report.json');
const heroes=['christian','wayward','natalie','edmund','kayfa','bard','aseel','stone','amara','walter'];
const ids=[...heroes,'orc_brute','orc_shieldbearer','cultist_invoker','hooded_servant','masked_eight_owl','disciple_mary','teacher','king_charles'];
const folder='screenshots/directional-review/garment-masks';mkdirSync(folder,{recursive:true});
const browser=await chromium.launch({channel:'msedge'});
try{
 const page=await browser.newPage();
 for(let start=0;start<ids.length;start+=6){
  const inputs=ids.slice(start,start+6).map(id=>{const r=report.records.find(r=>r.character===id&&r.id.endsWith('locomotion'));return {...r,png:readFileSync('assets/sprites/'+r.bodyImage).toString('base64'),mask:readFileSync('assets/sprites/'+r.image).toString('base64')};});
  const png=await page.evaluate(async inputs=>{
   const c=document.createElement('canvas');c.width=1152;c.height=inputs.length*220;const g=c.getContext('2d');g.fillStyle='#273340';g.fillRect(0,0,c.width,c.height);g.imageSmoothingEnabled=false;
   for(let n=0;n<inputs.length;n++){
    const r=inputs[n],im=new Image(),mask=new Image();im.src='data:image/png;base64,'+r.png;mask.src='data:image/png;base64,'+r.mask;await Promise.all([im.decode(),mask.decode()]);
    const columns=im.width/(r.id==='christian-locomotion'?192:128),fw=im.width/columns,fh=im.height/8;
    const t=document.createElement('canvas');t.width=im.width;t.height=im.height;const a=t.getContext('2d',{willReadFrequently:true});a.drawImage(mask,0,0);const m=a.getImageData(0,0,t.width,t.height).data;a.clearRect(0,0,t.width,t.height);a.drawImage(im,0,0);const d=a.getImageData(0,0,t.width,t.height);
    for(let i=0;i<d.data.length;i+=4){const weight=m[i+3]/255;if(!weight)continue;const lum=(d.data[i]+d.data[i+1]+d.data[i+2])/3;for(let k=0;k<3;k++){const target=k===1?Math.min(255,lum*1.5+60):lum*.12;d.data[i+k]+=(target-d.data[i+k])*weight;}}
    a.putImageData(d,0,0);g.fillStyle='#fff';g.font='14px sans-serif';g.fillText(r.character+' / original -> selected pixels -> loud test colour',8,n*220+16);
    for(let j=0;j<6;j++){const row=j<3?0:4,x=j*192,y=n*220+22;g.drawImage(j%3===2?t:im,0,row*fh,fw,fh,x,y,192,192);if(j%3===1){g.globalAlpha=.65;g.drawImage(mask,0,row*fh,fw,fh,x,y,192,192);g.globalAlpha=1;}}
   }return c.toDataURL('image/png').split(',')[1];
  },inputs);
  const file=folder+'/review-'+String(start/6+1).padStart(2,'0')+'.png';writeFileSync(file,Buffer.from(png,'base64'));console.log(file);
 }
}finally{await browser.close();}
