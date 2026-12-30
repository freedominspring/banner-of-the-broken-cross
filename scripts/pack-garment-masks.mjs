// Code-native compositing control, not new painted artwork. Select conservative
// torso/trouser material pixels only. Never recolor heads, exposed skin or fur.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';
const json=p=>JSON.parse(readFileSync(p,'utf8').replace(/^\uFEFF/,''));
const packing=json('art-source/directional-sprites/packing-report.json');
const models=json('assets/models/manifest.json');
const hash=b=>createHash('sha256').update(b).digest('hex');
const browser=await chromium.launch({channel:'msedge'}),records=[];
mkdirSync('assets/sprites/garment-masks',{recursive:true});
try{
 const page=await browser.newPage();
 for(const rec of packing.images.filter(r=>models.characters[r.character].rig==='humanoid')){
  const source=readFileSync('assets/sprites/'+rec.image);if(hash(source)!==rec.sha256)throw Error('Unverified packed art '+rec.id);
  const result=await page.evaluate(async ({png,fw,fh,columns,rows,bodyHeight,kind})=>{
   const im=new Image();im.src='data:image/png;base64,'+png;await im.decode();
   const c=document.createElement('canvas');c.width=im.width;c.height=im.height;const g=c.getContext('2d');g.drawImage(im,0,0);
   const original=g.getImageData(0,0,c.width,c.height),p=original.data,mask=g.createImageData(c.width,c.height);let selected=0,protectedPixels=0;
   const cells=[];
   for(let row=0;row<rows;row++)for(let col=0;col<columns;col++){
    const x0=col*fw,y0=row*fh;let top=fh,left=fw,right=-1,bottom=-1;
    for(let y=0;y<fh;y++)for(let x=0;x<fw;x++)if(p[((y0+y)*c.width+x0+x)*4+3]>32){top=Math.min(top,y);bottom=Math.max(bottom,y);left=Math.min(left,x);right=Math.max(right,x);}
    const center=(left+right)/2,standing=bottom-top>bodyHeight*.62,coreTop=top+bodyHeight*.34,coreBottom=Math.min(bottom-2,top+bodyHeight*.87);let count=0;
    for(let y=0;y<fh;y++)for(let x=0;x<fw;x++){
     const at=((y0+y)*c.width+x0+x)*4,r=p[at],green=p[at+1],b=p[at+2],a=p[at+3];if(!a)continue;
     const exposedWarm=r>90&&r>green*1.13&&green>b*1.12;
     const exposedOrc=green>r*1.08&&green>b*1.08;
     const brightHair=Math.min(r,green,b)>130&&Math.max(r,green,b)-Math.min(r,green,b)<40;
     const nearBlackHair=Math.max(r,green,b)<35;
     const safe=standing&&y>=coreTop&&y<=coreBottom&&Math.abs(x-center)<bodyHeight*.24&&!exposedWarm&&!exposedOrc&&!brightHair&&!nearBlackHair;
     if(safe){mask.data.set([255,255,255,a],at);count++;selected++;}else protectedPixels++;
    }
    cells.push({row,column:col,selectedPixels:count,standing,protectedHeadUntil:coreTop});
   }
   g.putImageData(mask,0,0);return {png:c.toDataURL('image/png').split(',')[1],selectedPixels:selected,protectedPixels,cells};
  },{png:source.toString('base64'),fw:rec.frameWidth,fh:rec.frameHeight,columns:rec.layout.columns,rows:8,bodyHeight:rec.normalizedIdleBodyHeight*rec.frameHeight,kind:rec.kind});
  if(!result.selectedPixels||!result.protectedPixels)throw Error('No face-safe garment region '+rec.id);
  const bytes=Buffer.from(result.png,'base64'),image='garment-masks/'+rec.id+'.png';writeFileSync('assets/sprites/'+image,bytes);
  const {png,...evidence}=result;records.push({id:rec.id,character:rec.character,bodyImage:rec.image,bodySha256:rec.sha256,image,sha256:hash(bytes),...evidence});
 }
 const report={schema:'garment-mask-v1',method:'Conservative core torso/trouser RGBA selection; protected upper 34% of reference body height, peripheral hands, warm exposed skin, green orc skin, neutral bright beard/hair, near-black hair, short/lying poses and original alpha. No body pixels edited. Creature fur/scales are not clothing.',records};
 writeFileSync('art-source/directional-sprites/garment-mask-report.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({masks:records.length,selectedPixels:records.reduce((n,r)=>n+r.selectedPixels,0)}));
}finally{await browser.close();}
