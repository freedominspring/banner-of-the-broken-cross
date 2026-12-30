// Read-only pixel diagnostics and contact sheets. No edits or approvals.
import {readFileSync,writeFileSync} from 'node:fs';
import {chromium} from 'playwright';
const receipts=JSON.parse(readFileSync('art-source/directional-sprites/generated-files.json','utf8'));
const ids=['amara','cafe_barista','crowned_child','gate_soldier','medieval_child','modern_driver'];
const browser=await chromium.launch({channel:'msedge'});
try {
 const page=await browser.newPage(),inputs=ids.map(id=>{const r=receipts.files.find(r=>r.id===id+'-locomotion'&&r.selected);return {id,asset:r.asset,png:readFileSync(r.asset).toString('base64')};});
 const out=await page.evaluate(async inputs=>{
  const c=document.createElement('canvas');c.width=1200;c.height=inputs.length*220;const g=c.getContext('2d');g.fillStyle='#18212b';g.fillRect(0,0,c.width,c.height);g.imageSmoothingEnabled=false;const stats=[];
  for(let n=0;n<inputs.length;n++){
   const a=inputs[n],im=new Image();im.src='data:image/png;base64,'+a.png;await im.decode();
   const t=document.createElement('canvas');t.width=im.width;t.height=im.height;const x=t.getContext('2d');x.drawImage(im,0,0);const p=x.getImageData(0,0,t.width,t.height).data,edges=[];
   for(let px=0;px<t.width;px++)for(const py of [0,t.height-1]){const i=(py*t.width+px)*4;if(p[i+3]>32)edges.push({x:px,y:py,rgba:[...p.slice(i,i+4)]});}
   for(let py=1;py<t.height-1;py++)for(const px of [0,t.width-1]){const i=(py*t.width+px)*4;if(p[i+3]>32)edges.push({x:px,y:py,rgba:[...p.slice(i,i+4)]});}
   stats.push({id:a.id,width:t.width,height:t.height,edges:edges.slice(0,30),edgeCount:edges.length});
   g.fillStyle='#eee';g.font='16px sans-serif';g.fillText(a.id+' bottom row; edge ink '+edges.length,10,n*220+20);
   const h=Math.ceil(im.height/8)+12;g.drawImage(im,0,im.height-h,im.width,h,10,n*220+28,1180,180);
  }
  return {stats,png:c.toDataURL('image/png').split(',')[1]};
 },inputs);
 writeFileSync('screenshots/directional-review/edge-inspection.png',Buffer.from(out.png,'base64'));
 writeFileSync('screenshots/directional-review/edge-inspection.json',JSON.stringify(out.stats,null,2));console.log(JSON.stringify(out.stats));
}finally{await browser.close();}
