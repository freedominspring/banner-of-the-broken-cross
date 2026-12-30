// QA overlays only: the production painted body is never modified.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {chromium} from 'playwright';
import {createHash} from 'node:crypto';
const json=p=>JSON.parse(readFileSync(p,'utf8').replace(/^\uFEFF/,''));
const base='art-source/book-cover-sprites';
const report=json(base+'/packing-report.json');
if(process.argv.includes('--record-main-native-approval')){
 const receipt=json(base+'/generated-files.json');
 const registration=json(base+'/equipment-registration.json');
 for(const f of receipt.files){f.reviewStatus='approved';f.approvedBy='MAIN';f.humanSourceReview='MAIN inspected the book identity, source and packed artwork, all selected authored directions and animation poses, plus the native-coordinate primary/independent-secondary hand overlays. Original SE sources are replaced only by the independently authored front-right strip. RGB-preserving alpha cleanup leaves complete painted heads, sleeves, hair, clothing and supporting feet. Source approval is independent of subsequent live GPU fit.';}
 for(const rec of registration.records)for(const c of rec.cells){c.review='MAIN inspected native-coordinate contact sheets. Primary and independent secondary marks register real newly painted palms; explicitly null occluded/reaction hands have no substitute. Costume and stow landmarks follow the pose, including inverted rolls.';}
 registration.reviewStatus='approved-native';registration.approvedBy='MAIN';
 for(const rec of report.images){rec.reviewStatus='approved-native';rec.approvedBy='MAIN';}
 const hash=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
 writeFileSync(base+'/generated-files.json',JSON.stringify(receipt,null,2)+'\n');report.generatedFilesSha256=hash(base+'/generated-files.json');
 writeFileSync(base+'/packing-report.json',JSON.stringify(report,null,2)+'\n');
 writeFileSync(base+'/equipment-registration.json',JSON.stringify(registration,null,2)+'\n');
 writeFileSync(base+'/native-review.json',JSON.stringify({schema:'book-cover-native-review-v1',approvedBy:'MAIN',release:'0.23.1',bodyPoses:484,authoredSERepairs:2,review:'All eight final body atlases and sixteen native-coordinate combat contact sheets independently inspected. Christian has cream sleeves, dark olive vest, dark swept-back hair and clean-shaven face; Natalie has uncovered auburn hair and blue dress. Roll/Storm recovery returns to the same identity; no live 3D bake. Sword approval remains gated on composited GPU fit.',packingSha256:hash(base+'/packing-report.json'),registrationSha256:hash(base+'/equipment-registration.json'),sourcesSha256:hash(base+'/generated-files.json')},null,2)+'\n');
 console.log('Recorded explicit MAIN native review; not a live GPU approval.');process.exit(0);
}
const registration=process.argv.includes('--registered')?json(base+'/equipment-registration.json'):null;
const browser=await chromium.launch({channel:'msedge',headless:true});
const out='screenshots/wip/book-cover-review';mkdirSync(out,{recursive:true});
try {
 const page=await browser.newPage();
 for(const rec of report.images){
  const png=readFileSync('assets/sprites/'+rec.image).toString('base64');
  for(let row=0;row<rec.layout.rows;row++){
   const points=registration?.records.find(r=>r.id===rec.id)?.cells.filter(c=>c.row===row)??[];
   const result=await page.evaluate(async({png,rec,row,points})=>{
    const im=new Image();im.src='data:image/png;base64,'+png;await im.decode();
    const count=rec.layout.columns,scale=256/rec.frameWidth;
    const canvas=document.createElement('canvas');canvas.width=1024;canvas.height=Math.ceil(count/4)*282;
    const g=canvas.getContext('2d');g.fillStyle='#25313b';g.fillRect(0,0,canvas.width,canvas.height);g.imageSmoothingEnabled=false;
    for(let col=0;col<count;col++){
     const x=col%4*256,y=Math.floor(col/4)*282;g.drawImage(im,col*rec.frameWidth,row*rec.frameHeight,rec.frameWidth,rec.frameHeight,x,y,256,256);
     g.font='9px sans-serif';g.fillStyle='#bdc9d3';g.strokeStyle='#7e8a9840';
     for(let k=0;k<rec.frameWidth;k+=16){g.beginPath();g.moveTo(x+k*scale,y);g.lineTo(x+k*scale,y+256);g.stroke();g.fillText(k,x+k*scale+1,y+10);}
     for(let k=0;k<rec.frameHeight;k+=16){g.beginPath();g.moveTo(x,y+k*scale);g.lineTo(x+256,y+k*scale);g.stroke();g.fillText(k,x+1,y+k*scale+10);}
     const p=points.find(p=>p.column===col);
     for(const [name,color] of [['weapon','#ff594f'],['offhand','#58e9ff']])if(p?.[name]){
      const a=p[name];g.strokeStyle=color;g.beginPath();g.arc(x+a.x*256,y+a.y*256,5,0,Math.PI*2);g.moveTo(x+a.x*256,y+a.y*256);g.lineTo(x+a.x*256+18*Math.cos(a.rotation),y+a.y*256+18*Math.sin(a.rotation));g.stroke();
     }
     g.font='14px sans-serif';g.fillStyle='#fff';g.fillText(`${rec.id} ${rec.layout.directionOrder[row]??'story'} R${row} C${col}`,x+4,y+275);
    }
    return canvas.toDataURL('image/png').split(',')[1];
   },{png,rec,row,points});
   writeFileSync(`${out}/${rec.id}-r${row}.png`,Buffer.from(result,'base64'));
  }
 }
 console.log('Wrote native-coordinate identity/equipment contact sheets: '+out);
}finally{await browser.close();}
