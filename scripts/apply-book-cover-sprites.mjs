// Scope-limited compositing/registration. No body painting or synthesized poses.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';
import {decodePNG,encodePNG} from './pack-modular-weapons.mjs';
import {proposeCleanPalm} from './extract-sprite-grips.mjs';
const base='art-source/book-cover-sprites',baseline='1eeffe49ec2054882b9daa982c7dabacfa5eab78';
const json=p=>JSON.parse(readFileSync(p,'utf8').replace(/^\uFEFF/,''));
assert(!json(base+'/generated-files.json').selectedHeavyRepair,'Reviewed scoped heavy palms are active. Do not overwrite them with the broad legacy hand worksheet; use apply-christian-heavy-repair.mjs.');
const hash=b=>createHash('sha256').update(b).digest('hex');
const save=(p,v)=>writeFileSync(p,JSON.stringify(v,null,2)+'\n');
const old=JSON.parse(execFileSync('git',['show',baseline+':assets/sprites/manifest.json'],{maxBuffer:32*1024*1024}));
const manifest=json('assets/sprites/manifest.json'),models=json('assets/models/manifest.json'),packing=json(base+'/packing-report.json');
assert.equal(packing.schema,'book-cover-sprites-v1');assert.equal(packing.images.length,8);
// Main-agent native-coordinate worksheets: explicit newly painted palms,
// not old marker locations. Null means genuinely occluded/reaction support.
// Local bounded pigment snapping only proposes the adjacent painted pixel;
// contact sheets provide the independent anatomical review gate.
const palms={
 christian:[
  [[51,75],[52,74],[51,74],[60,29],[49,74],[50,73],[51,68],[40,58],[52,71],[32,64]],
  [[41,74],[38,74],[38,73],[54,25],[36,72],[39,74],[43,59],[29,53],[40,70],[40,74]],
  [[42,77],[37,76],[38,77],[63,26],[32,73],[36,74],[29,49],[26,50],[38,66],[44,76]],
  [[91,56],[95,60],[96,60],[89,33],[100,59],[96,57],[83,52],[84,52],[85,49],[93,53]],
  [null,null,null, [50,36],null,null,null,null,null,[38,83]],
  [[92,69],[96,70],[96,70],[52,26],[96,67],[91,69],[100,49],[97,47],[87,52],[81,77]],
  [[81,73],[85,72],[85,71],[48,31],[84,68],[86,69],[87,55],[90,55],[87,53],[77,81]],
  [[58,69],[108,57],[55,70],[64,16],[70,84],[71,86],[64,55],[86,64],[84,62],[54,65]],
 ],
 natalie:[
  [[73,142],[61,126],[75,126],[107,84],[99,72],[64,128],[72,111],[72,119],[65,106],[71,131]],
  [[72,125],[61,112],[64,125],[102,77],[80,65],[62,118],[69,101],[66,109],[62,105],[66,127]],
  [[62,112],[67,114],[65,124],[64,118],[64,128],[63,113],[64,112],[64,114],[60,106],[61,102]],
  [null,null,null,[75,89],[82,66],[65,124],[71,91],null,null,null],
  [null,null,null,[81,85],null,null,null,null,null,null],
  [[128,118],null,[126,119],[127,125],[134,119],[130,118],[128,102],[124,99],[125,107],[129,122]],
  [[91,147],[85,148],[81,143],[119,113],[94,147],[88,146],[117,116],[129,111],[124,112],[84,144]],
  [[65,105],[141,109],[130,119],[90,63],[104,139],[99,145],[105,105],[114,108],[117,103],[63,126]],
 ]
};
const secondary={
 christian:[
  [[64,68],[64,70],[60,73],[63,31],[56,71],[60,71],[65,67],[62,65],null,[72,84]],
  [null,null,null,[42,60],null,null,[49,69],[44,66],null,null],
  [null,null,null,[55,83],null,null,null,null,null,null],
  [null,null,null,null,null,null,[35,79],[33,79],null,[40,82]],
  [[84,61],[84,58],[83,58],null,[84,54],[83,54],[82,54],[82,53],[82,77],[82,77]],
  [null,null,null,[81,82],null,null,null,null,null,null],
  [null,null,null,[82,71],null,null,null,null,null,null],
  [[90,59],null,[91,71],[69,18],[80,83],[80,81],[90,54],[100,56],[99,59],[72,50]],
 ],
 natalie:[
  [[116,146],[91,127],null,[116,125],[106,80],[117,142],[116,141],[117,139],[117,133],[119,143]],
  [[108,137],[106,136],null,[64,126],[102,123],[120,135],[111,138],[103,139],null,[111,138]],
  [null,null,null,null,[104,81],null,null,null,null,null],
  [[117,131],[126,109],[121,108],[118,124],null,[121,134],[115,133],null,[119,91],null],
  [[123,127],[121,133],[119,109],[122,124],[65,132],null,[120,92],[122,125],[122,107],null],
  [null,null,null,null,null,null,null,null,null,null],
  [[123,132],[119,126],[123,123],null,[129,123],[130,112],null,null,null,[132,136]],
  [[130,128],null,null,[99,72],[115,135],[120,136],[118,112],[123,107],null,[127,124]],
 ]
};
const registrations=[],maskRecords=[],dodgeRecords=[];
const browser=await chromium.launch({channel:'msedge',headless:true});
try{
 const page=await browser.newPage();
 for(const rec of packing.images){
  const png=readFileSync('assets/sprites/'+rec.image);assert.equal(hash(png),rec.sha256);
  for(const s of rec.sources)assert.equal(hash(readFileSync(s.asset)),s.sha256);
  const c=manifest.characters[rec.character],image=decodePNG(png),fw=rec.frameWidth,fh=rec.frameHeight;
  const slots=new Set(Object.keys(c.equipmentSlots??{}));slots.add('weapon');slots.add('offhand');
  const cells=rec.cells.map(cell=>{
   const [a,,,d,tx,ty]=cell.sourceToFrame,[left,top,w,h]=cell.inkRect;
   const box=[(left*a+tx)/fw,(top*d+ty)/fh,w*a/fw,h*d/fh],row=cell.row,col=cell.column,back=row>=3&&row<=5;
   const cx=box[0]+box[2]*.5,roll=rec.kind==='dodge';
   const torsoY=box[1]+box[3]*(roll?[.55,.40,.58,.40,.56,.51][col]:.4);
   // The painted belt is above the skirt/thighs, not 68% down the body.
   // Crouched/recovery roll poses keep the same belt attachment; inverted
   // poses use their separately reviewed anatomical waist coordinates.
   const waistY=box[1]+box[3]*(roll?[.60,.47,.38,.54,.58,.57][col]:rec.character==='christian'?.52:.48);
   const side=row===2?-1:row===6?1:row===1||row===3?-.6:row===5||row===7?.6:0;
   const rotation=roll?(col===2?Math.PI:col===1?side*Math.PI*.28:col===3?side*Math.PI*.12:0):0;
   const at=(x,y,behind,angle=rotation)=>({x,y,behind,rotation:angle});
   const anchors={};for(const slot of slots){
    let anchor=null;
    if(slot==='waist'||slot==='core')anchor=at(cx,waistY,false);
    if(slot==='back')anchor=at(cx,torsoY,!back);
    if(slot==='chest')anchor=at(cx,torsoY,back);
    if(slot==='neck')anchor=at(cx,box[1]+box[3]*(roll?(col===2?.75:col===1||col===3?.52:.38):.26),back);
    if(slot==='shoulder')anchor=at(cx+box[2]*.18,torsoY-box[3]*.1,back);
    if(slot==='weapon_waist'||slot==='offhand_waist')anchor=at(cx+box[2]*(slot==='offhand_waist'?.19:-.19),waistY,back,rotation+Math.PI*.35);
    if(slot==='weapon_back')anchor=at(cx+box[2]*.12,torsoY,!back,rotation-Math.PI/2);
    anchors[slot]=anchor;
   }
   if(rec.kind==='combat'&&col<10){
    const clip=rec.layout.clips.find(p=>col>=p.startColumn&&col<p.startColumn+p.frames),frame=col-clip.startColumn;
    for(const [slot,table] of [['weapon',palms],['offhand',secondary]]){
     const seed=table[rec.character][row][col];if(!seed)continue;
     const proposal=proposeCleanPalm(image,[col*fw+seed[0],row*fh+seed[1]],[col*fw,row*fh,fw,fh],'warm',4);
     assert(proposal,`Review palm lost ${rec.id}/${row}/${col}/${slot}`);
     const p=proposal.grip,previous=old.characters[rec.character].animations[clip.name].anchors?.[slot]?.[row]?.[frame];
     anchors[slot]={x:(p[0]-col*fw)/fw,y:(p[1]-row*fh)/fh,rotation:previous?.rotation??(side<0?-2.2:-.9),behind:false};
     if(anchors.weapon&&anchors.offhand)assert(Math.hypot((anchors.weapon.x-anchors.offhand.x)*fw,(anchors.weapon.y-anchors.offhand.y)*fh)>=3,'Independent palms overlap');
    }
   }
   return {row,column:col,box,...anchors,review:'pending-native-overlay-review'};
  });
  registrations.push({id:rec.id,character:rec.character,kind:rec.kind,bodySha256:rec.sha256,cells});
  for(const clip of rec.layout.clips){
   const name=clip.name,prior=old.characters[rec.character].animations[name],sourceRow=clip.sourceRow??0;
   const anchors=Object.fromEntries([...slots].map(slot=>[slot,Array.from({length:rec.kind==='vision'?1:8},(_,row)=>Array.from({length:clip.frames},(_,frame)=>cells.find(cell=>cell.row===(rec.kind==='vision'?sourceRow:row)&&cell.column===clip.startColumn+frame)[slot]))]));
   c.animations[name]={...prior,image:rec.image,frameWidth:fw,frameHeight:fh,sourceColumn:clip.startColumn,sourceRow,worldHeight:models.characters[rec.character].height/rec.normalizedIdleBodyHeight,pivot:rec.pivot,anchors};
   if(rec.kind!=='vision')c.animations[name].recolorMask=`garment-masks/${rec.id}.png`;
  }
  if(rec.kind==='locomotion'){
   c.frameWidth=fw;c.frameHeight=fh;c.pivot=rec.pivot;c.worldHeight=models.characters[rec.character].height/rec.normalizedIdleBodyHeight;
   c.equipmentSlots=Object.fromEntries([...slots].map(slot=>[slot,Array.from({length:8},(_,row)=>cells.find(cell=>cell.row===row&&cell.column===0)[slot])]));
  }
  if(rec.kind!=='vision'){
   const result=await page.evaluate(async({png,rec,cells})=>{
    const im=new Image();im.src='data:image/png;base64,'+png;await im.decode();
    const canvas=document.createElement('canvas');canvas.width=im.width;canvas.height=im.height;
    const g=canvas.getContext('2d');g.drawImage(im,0,0);const p=g.getImageData(0,0,im.width,im.height).data,mask=g.createImageData(im.width,im.height);
    const fw=rec.frameWidth,fh=rec.frameHeight,bodyHeight=fh*rec.normalizedIdleBodyHeight;
    let selectedPixels=0,protectedPixels=0;const records=[];
    for(const cell of cells){
     const x0=cell.column*fw,y0=cell.row*fh;let top=fh,left=fw,right=-1,bottom=-1;
     for(let y=0;y<fh;y++)for(let x=0;x<fw;x++)if(p[((y0+y)*im.width+x0+x)*4+3]>32){top=Math.min(top,y);bottom=Math.max(bottom,y);left=Math.min(left,x);right=Math.max(right,x);}
     const center=(left+right)/2,standing=bottom-top>bodyHeight*.62,coreTop=top+bodyHeight*.34,coreBottom=Math.min(bottom-2,top+bodyHeight*.87);
     const [l,t,w,h]=cell.box.map((n,i)=>n*(i%2?fh:fw)),range=[[.48,.80],[.18,.36],[.35,.60],[.20,.35],[.48,.70],[.36,.77]][cell.column%6];let count=0;
     for(let y=0;y<fh;y++)for(let x=0;x<fw;x++){
      const index=((y0+y)*im.width+x0+x)*4,r=p[index],green=p[index+1],b=p[index+2],a=p[index+3];if(!a)continue;
      const warm=r>90&&r>green*1.13&&green>b*1.12,orc=green>r*1.08&&green>b*1.08;
      const hair=Math.min(r,green,b)>130&&Math.max(r,green,b)-Math.min(r,green,b)<40||Math.max(r,green,b)<35;
      const region=rec.kind==='dodge'?y>=t+h*range[0]&&y<=t+h*range[1]&&Math.abs(x-(l+w*.5))<=w*.13:standing&&y>=coreTop&&y<=coreBottom&&Math.abs(x-center)<bodyHeight*.24;
      if(region&&!warm&&!orc&&!hair){mask.data.set([255,255,255,a],index);count++;selectedPixels++;}else protectedPixels++;
     }
     records.push({row:cell.row,column:cell.column,selectedPixels:count,standing,protectedHeadUntil:coreTop,...(rec.kind==='dodge'?{region:{x:[l+w*.37,l+w*.63],y:[t+h*range[0],t+h*range[1]]}}:{})});
    }
    g.putImageData(mask,0,0);return {png:canvas.toDataURL('image/png').split(',')[1],selectedPixels,protectedPixels,cells:records};
   },{png:png.toString('base64'),rec,cells});
   assert(result.selectedPixels>0&&result.protectedPixels>0);
   const bytes=Buffer.from(result.png,'base64'),image=`garment-masks/${rec.id}.png`;writeFileSync('assets/sprites/'+image,bytes);
   const {png:_,...evidence}=result,record={id:rec.id,character:rec.character,bodyImage:rec.image,bodySha256:rec.sha256,image,sha256:hash(bytes),...evidence};
   (rec.kind==='dodge'?dodgeRecords:maskRecords).push(record);
  }
 }
}finally{await browser.close();}
for(const id of ['christian','natalie']){
 const c=manifest.characters[id];
 for(const [name,canonical] of [['parry','block'],['cast','ranged'],['ability1','ranged']])if(c.animations[name])c.animations[name]=structuredClone(c.animations[canonical]);
 c.provenance.bookCoverSprites={generator:'Built-in ChatGPT Images',release:'0.23.1',sources:base+'/generated-files.json',packing:base+'/packing-report.json',garments:base+'/garment-mask-report.json',reference:base+'/book-cover-reference.png',registration:base+'/equipment-registration.json',artwork:id==='christian'?'Book-cover dark swept-back hair, clean-shaven face, dark olive waistcoat and cream sleeves; independent flaming sword; all locomotion, combat, roll and Storm vision bodies.':'Book-cover loose auburn hair, uncovered face, blue medieval dress and cream accents; all locomotion, combat, roll and Storm vision bodies.'};
}
// Independently pack Christian's blade: eight actual authored source views,
// one uniform scale, hilt in its own new source, no copied/mirrored view.
const receipts=json(base+'/generated-files.json'),weapon=receipts.files.find(f=>f.id==='christian-weapon');
const weaponSource=decodePNG(readFileSync(weapon.asset)),frame=128,scale=.24,atlas={width:frame,height:frame*8,rgba:Buffer.alloc(frame*frame*8*4)};
const cuts=[0,462,792,1137,weaponSource.height],grips=[[307,61],[909,150],[414,521],[835,605],[313,953],[647,875],[148,1262],[696,1213]],tips=[[132,424],[611,383],[114,717],[678,691],[163,1045],[976,1092],[471,1444],[942,1530]];
const weaponCells=[];
for(let row=0;row<8;row++){
 const band=Math.floor(row/2),left=row%2?514:0,right=row%2?weaponSource.width:514,top=cuts[band],bottom=cuts[band+1];
 let l=right,t=bottom,r=left,b=top;
 for(let y=top;y<bottom;y++)for(let x=left;x<right;x++)if(weaponSource.rgba[(y*weaponSource.width+x)*4+3]>8){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);}
 assert(r>=l&&b>=t);const tx=frame*.5-scale*(l+r+1)*.5,ty=frame*.5-scale*(t+b+1)*.5;
 for(let y=0;y<frame;y++)for(let x=0;x<frame;x++){
  const sx=Math.floor((x+.5-tx)/scale),sy=Math.floor((y+.5-ty)/scale);if(sx<l||sx>r||sy<t||sy>b)continue;
  weaponSource.rgba.copy(atlas.rgba,((row*frame+y)*frame+x)*4,(sy*weaponSource.width+sx)*4,(sy*weaponSource.width+sx+1)*4);
 }
 const [gx,gy]=grips[row],[bx,by]=tips[row],grip={x:(gx*scale+tx)/frame,y:(gy*scale+ty)/frame,rotation:Math.atan2(by-gy,bx-gx)};
 assert(grip.x>=0&&grip.x<=1&&grip.y>=0&&grip.y<=1);
 weaponCells.push({row,direction:['S','SW','W','NW','N','NE','E','SE'][row],sourceRect:[left,top,right-left,bottom-top],inkRect:[l,t,r-l+1,b-t+1],sourceGrip:grips[row],sourceBladeTip:tips[row],sourceToFrame:[scale,0,0,scale,tx,ty],grip});
}
const weaponImage='modular-weapons/signature_christian_weapon.png',weaponBytes=encodePNG(atlas,[0,1,2,3,4]);writeFileSync('assets/sprites/'+weaponImage,weaponBytes);
const prop=manifest.attachments.signature_christian_weapon;prop.frameWidth=prop.frameHeight=frame;prop.worldWidth=prop.worldHeight=1.6;
prop.animations.idle={...prop.animations.idle,image:weaponImage,frameWidth:frame,frameHeight:frame,grips:weaponCells.map(c=>[c.grip])};
save(base+'/weapon-report.json',{schema:'book-cover-weapon-v1',source:weapon.asset,sourceSha256:weapon.sha256,image:weaponImage,sha256:hash(weaponBytes),frameWidth:frame,frameHeight:frame,worldWidth:1.6,worldHeight:1.6,cells:weaponCells,reviewStatus:'pending-live-fit'});
save(base+'/equipment-registration.json',{schema:'book-cover-equipment-v1',method:'Main native-coordinate palm worksheets and independent secondary palms; bounded four-pixel adjacent pigment registration proposals; newly occluded palms explicitly null; anatomical costume/stow landmarks follow actual pose. Review overlays independent of pigment proposals.',records:registrations,reviewStatus:'pending-native-overlay-review'});
save(base+'/garment-mask-report.json',{schema:'garment-mask-v1',method:'Conservative material-protected torso/trouser masks plus separate pose-aware roll regions; alpha from original packed body, no body pixels changed.',records:maskRecords,dodgeRecords});
for(const id of Object.keys(old.characters))if(!['christian','natalie'].includes(id))assert.deepEqual(manifest.characters[id],old.characters[id]);
save('assets/sprites/manifest.json',manifest);
console.log('Integrated only Christian/Natalie: eight body sheets, six garment masks, fresh equipment tracks, independent flaming sword. Native/live approval still required.');
