import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {basename} from 'node:path';
import {chromium} from 'playwright';
const files=process.argv.slice(2);const browser=await chromium.launch({channel:'msedge'});
mkdirSync('screenshots/directional-review/source-edges',{recursive:true});
try{const page=await browser.newPage();for(const file of files){
 const result=await page.evaluate(async png=>{const im=new Image();im.src='data:image/png;base64,'+png;await im.decode();const c=document.createElement('canvas');c.width=768;c.height=384;const g=c.getContext('2d');for(let y=0;y<c.height;y+=16)for(let x=0;x<c.width;x+=16){g.fillStyle=(x/16+y/16)%2?'#3d4851':'#24303b';g.fillRect(x,y,16,16);}g.imageSmoothingEnabled=false;g.drawImage(im,im.width-256,im.height-128,256,128,0,0,768,384);return c.toDataURL('image/png').split(',')[1];},readFileSync(file).toString('base64'));
 const out='screenshots/directional-review/source-edges/'+basename(file);writeFileSync(out,Buffer.from(result,'base64'));console.log(out);
}}finally{await browser.close();}
