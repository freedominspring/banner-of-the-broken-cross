// Uniformly scale two personally reviewed AI repair strips to their parent
// atlas's body size. This is mechanical packing, not a painted/model substitute.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { chromium } from 'playwright';
const base = 'art-source/directional-sprites';
const specs = [
  { id:'christian-east-repair', parent:'christian-locomotion-guide.png', source:'christian-east-repair-43f9d8db-60a3-40a2-9513-b110f5cb1ea7.png' },
  { id:'thomas-northeast-repair', parent:'thomas-locomotion-guide.png', source:'thomas-northeast-repair-482ae390-e469-4adb-b3b6-460634eb9d62.png' },
  { id:'cafe_barista-southeast-repair', parent:'cafe_barista-locomotion-38d7f73f-7040-41f9-997e-049d7d412c2e.png', source:'cafe_barista-southeast-repair-c2685bf7-7e41-4bd2-b342-56c328de3762.png' },
  { id:'gate_soldier-southeast-repair', parent:'gate_soldier-locomotion-afba4f2e-c4ca-4b2e-92a9-204fe7dc4037.png', source:'gate_soldier-southeast-repair-635c92a5-6f38-4e64-8a0d-ae8776607837.png' },
  { id:'modern_driver-southeast-repair', parent:'modern_driver-locomotion-0cba1c2d-c365-46da-9822-bf796abff1bd.png', source:'modern_driver-southeast-repair-2c7bb661-63cb-4e26-be71-8b31f88fa304.png' },
];
const hash = b => createHash('sha256').update(b).digest('hex');
const browser = await chromium.launch({ channel:'msedge' });
try {
  const page = await browser.newPage(); const records=[];
  mkdirSync(base + '/normalized', { recursive:true });
  for (const spec of specs) {
    const review = JSON.parse(readFileSync('screenshots/directional-review/projections/' + spec.parent.replace('.png','.json'),'utf8'));
    const first = review.rows[0].cells.slice(0,2).map(c=>c.inkBounds[3]-c.inkBounds[1]);
    const targetHeight = (first[0]+first[1])/2;
    const bytes = readFileSync(base + '/cleaned/' + spec.source);
    const result = await page.evaluate(async ({source,targetHeight})=>{
      const image=new Image();image.src='data:image/png;base64,'+source;await image.decode();
      const c=document.createElement('canvas');c.width=image.width;c.height=image.height;
      const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0);
      const px=ctx.getImageData(0,0,c.width,c.height).data;
      const ink=Array(c.width).fill(0);
      for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++)if(px[(y*c.width+x)*4+3]>32)ink[x]++;
      const bands=[];for(let x=0;x<c.width;){if(!ink[x]){x++;continue;}const l=x;while(x<c.width&&ink[x])x++;if(x-l>20)bands.push([l,x]);}
      if(bands.length!==10)throw Error('Repair strip does not contain ten separated subjects: '+bands.length);
      const heights=bands.slice(0,2).map(([l,r])=>{let top=c.height,bottom=-1;for(let y=0;y<c.height;y++)for(let x=l;x<r;x++)if(px[(y*c.width+x)*4+3]>32){top=Math.min(top,y);bottom=Math.max(bottom,y);}return bottom-top+1;});
      const sourceHeight=(heights[0]+heights[1])/2,scale=targetHeight/sourceHeight;
      const out=document.createElement('canvas');out.width=Math.round(c.width*scale);out.height=Math.round(c.height*scale);
      const o=out.getContext('2d');o.imageSmoothingEnabled=false;o.drawImage(c,0,0,out.width,out.height);
      return {png:out.toDataURL('image/png').split(',')[1],scale,sourceHeight,targetHeight,width:out.width,height:out.height};
    },{source:bytes.toString('base64'),targetHeight});
    const png=Buffer.from(result.png,'base64'),asset=base+'/normalized/'+spec.source;writeFileSync(asset,png);
    const {png:_,...metrics}=result;records.push({...spec,asset,sourceSha256:hash(bytes),sha256:hash(png),...metrics,method:'Single uniform nearest-neighbor scale of entire authored strip; no per-pose scaling, mirroring, repainting, duplication or pose synthesis.'});
  }
  writeFileSync(base+'/normalized/normalization-report.json',JSON.stringify({version:1,files:records},null,2)+'\n');
  console.log(JSON.stringify(records));
} finally {await browser.close();}
