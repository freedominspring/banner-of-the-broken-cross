// Integrate only the reviewed rolls. Preserve every other clip and archived mesh.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';
const json=p=>JSON.parse(readFileSync(p,'utf8').replace(/^\uFEFF/,''));
const hash=b=>createHash('sha256').update(b).digest('hex');
const report=json('art-source/dodge-sprites/packing-report.json');
const receipts=json('art-source/dodge-sprites/generated-files.json');
const manifest=json('assets/sprites/manifest.json'),models=json('assets/models/manifest.json');
assert.equal(report.schema,'painted-dodge-packing-v1');assert.equal(report.images.length,12);
assert.equal(report.receiptsSha256,hash(readFileSync('art-source/dodge-sprites/generated-files.json')));
const browser=await chromium.launch({channel:'msedge'}),masks=[];
try {
 const page=await browser.newPage();
 for(const r of report.images){
  const c=manifest.characters[r.character],receipt=receipts.files.find(f=>f.character===r.character);
  assert.equal(receipt.reviewStatus,'approved');assert.equal(r.cells.length,48);
  for(const s of r.sources)assert.equal(hash(readFileSync(s.asset)),s.sha256);
  const png=readFileSync('assets/sprites/'+r.image);assert.equal(hash(png),r.sha256);
  const slots=new Set(Object.keys(c.equipmentSlots??{}));
  for(const layer of [...(c.equipmentLayers??[]),...Object.values(c.jointLoadouts??{}).flat()]){slots.add(layer.slot);if(layer.stowedSlot)slots.add(layer.stowedSlot);}
  const anchors=Object.fromEntries([...slots].map(s=>[s,Array.from({length:8},()=>Array(6).fill(null))]));
  const normalizedCells=[];
  for(const cell of r.cells){
   const [a,,,d,tx,ty]=cell.sourceToFrame,[left,top,width,height]=cell.inkRect;
   const box=[(left*a+tx)/r.frameWidth,(top*d+ty)/r.frameHeight,width*a/r.frameWidth,height*d/r.frameHeight];
   normalizedCells.push({...cell,box});
   const row=cell.row,col=cell.column,back=row>=3&&row<=5,side=row===2?-1:row===6?1:row===1||row===3?-.6:row===5||row===7?.6:0;
   // Anatomical costume landmarks follow tuck, inversion and recovery. Palms
   // stay null: both hands support the ground, weapons use the stow tracks.
   const centerX=box[0]+box[2]*.5;
   const torsoY=box[1]+box[3]*[.55,.40,.58,.40,.56,.51][col];
   const waistY=box[1]+box[3]*[.72,.47,.38,.54,.72,.70][col];
   const rotation=col===2?Math.PI:(col===1?side*Math.PI*.28:col===3?side*Math.PI*.12:0);
   const at=(x,y,behind,angle=rotation)=>({x,y,behind,rotation:angle});
   for(const slot of slots){
    let anchor=null;
    if(slot==='waist'||slot==='core')anchor=at(centerX,waistY,false);
    if(slot==='back')anchor=at(centerX,torsoY,!back);
    if(slot==='chest')anchor=at(centerX,torsoY,back);
    if(slot==='neck')anchor=at(centerX,box[1]+box[3]*(col===2?.75:col===1||col===3?.52:.38),back);
    if(slot==='shoulder')anchor=at(centerX+box[2]*.18,torsoY-box[3]*.1,back);
    if(slot==='weapon_waist'||slot==='offhand_waist')anchor=at(centerX+box[2]*(slot==='offhand_waist'?.19:-.19),waistY,back,rotation+Math.PI/2);
    if(slot==='weapon_back')anchor=at(centerX+box[2]*.12,torsoY,!back,rotation-Math.PI/2);
    anchors[slot][row][col]=anchor;
   }
  }
  const result=await page.evaluate(async({png,fw,fh,cells})=>{
   const im=new Image();im.src='data:image/png;base64,'+png;await im.decode();
   const canvas=document.createElement('canvas');canvas.width=im.width;canvas.height=im.height;
   const g=canvas.getContext('2d');g.drawImage(im,0,0);const p=g.getImageData(0,0,im.width,im.height).data,mask=g.createImageData(im.width,im.height);
   let selected=0;const records=[];
   for(const cell of cells){
    const [l,t,w,h]=cell.box.map((n,i)=>n*(i%2?fh:fw));
    // Reviewed conservative coat regions. Inversion moves the protected head
    // to the bottom; tuck/landing restrict tint to the upper back. Never apply
    // the standing-only head cutoff to an upside-down face.
    const ranges=[[.48,.80],[.18,.36],[.35,.60],[.20,.35],[.48,.70],[.36,.77]];
    const [lo,hi]=ranges[cell.column],cx=l+w*.5;let count=0;
    for(let y=Math.ceil(t+h*lo);y<=Math.floor(t+h*hi);y++)for(let x=Math.ceil(cx-w*.13);x<=Math.floor(cx+w*.13);x++){
     const at=((cell.row*fh+y)*im.width+cell.column*fw+x)*4,r=p[at],green=p[at+1],b=p[at+2],a=p[at+3];if(!a)continue;
     const warmSkin=r>90&&r>green*1.13&&green>b*1.12;
     const hair=Math.min(r,green,b)>130&&Math.max(r,green,b)-Math.min(r,green,b)<40||Math.max(r,green,b)<35;
     if(warmSkin||hair)continue;mask.data.set([255,255,255,a],at);count++;selected++;
    }
    records.push({row:cell.row,column:cell.column,selectedPixels:count,region:{x:[cx-w*.13,cx+w*.13],y:[t+h*lo,t+h*hi]}});
   }
   g.putImageData(mask,0,0);return {png:canvas.toDataURL('image/png').split(',')[1],selected,cells:records};
  },{png:png.toString('base64'),fw:r.frameWidth,fh:r.frameHeight,cells:normalizedCells});
  assert.ok(result.selected>0,'No safe coat mask '+r.character);
  const bytes=Buffer.from(result.png,'base64'),maskImage='garment-masks/'+r.character+'-dodge.png';
  mkdirSync('assets/sprites/garment-masks',{recursive:true});writeFileSync('assets/sprites/'+maskImage,bytes);
  masks.push({character:r.character,image:maskImage,sha256:hash(bytes),bodySha256:r.sha256,selectedPixels:result.selected,cells:result.cells});
  c.animations.dodge={image:r.image,frames:6,fps:r.character.startsWith('masked_eight')?16:14,loop:false,directions:8,mirrorFacing:false,frameWidth:r.frameWidth,frameHeight:r.frameHeight,worldHeight:models.characters[r.character].height/r.normalizedStandingBodyHeight,pivot:r.pivot,anchors,recolorMask:maskImage};
  delete c.animations.dodge_unarmed;delete c.animationAliases.dodge;c.animationAliases.dodge_unarmed='dodge';
  c.provenance.paintedDodge={generator:'Built-in ChatGPT Images',sources:'art-source/dodge-sprites/generated-files.json',prompts:'art-source/dodge-sprites/prompts.json',packing:'art-source/dodge-sprites/packing-report.json',garments:'art-source/dodge-sprites/garment-mask-report.json',artwork:'New matching weapon-free painted roll, six poses for each of eight authored views. Legacy roll artwork retained but never selected.'};
 }
 writeFileSync('art-source/dodge-sprites/garment-mask-report.json',JSON.stringify({schema:'painted-dodge-garment-v1',method:'Conservative pose-specific costume patches, material skin/hair protection; alpha from the original body; no painted body changes',records:masks},null,2)+'\n');
 writeFileSync('assets/sprites/manifest.json',JSON.stringify(manifest,null,2)+'\n');
 console.log('Integrated 12 reviewed painted rolls, 576 authored cells, pose-aware stowed equipment and conservative garment masks.');
}finally{await browser.close();}
