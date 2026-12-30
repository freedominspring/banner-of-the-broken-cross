// Read-only, source-pixel contact sheets for human grip/identity inspection.
import {readFileSync,readdirSync,writeFileSync,mkdirSync} from 'node:fs';
import {chromium} from 'playwright';
const folder='art-source/directional-sprites/modular-bodies',out='screenshots/directional-review/modular-grips';mkdirSync(out,{recursive:true});
const entries=readdirSync(folder).filter(n=>n.endsWith('.json')).map(n=>JSON.parse(readFileSync(folder+'/'+n,'utf8')));
const browser=await chromium.launch({channel:'msedge'});
try{
 const page=await browser.newPage();
 const sources=entries.map(r=>({...r,id:r.asset.split('/').at(-1).split('-modular-body-')[0],png:readFileSync(r.source).toString('base64')}));
 const result=await page.evaluate(async sources=>{
  const images=new Map();for(const s of sources){const im=new Image();im.src='data:image/png;base64,'+s.png;await im.decode();images.set(s.id,im);}
  const missing=sources.flatMap(s=>s.cells.filter(c=>!c.valid).map(c=>({id:s.id,...c,sourceSha256:s.sourceSha256})));
  const sheets=[];
  for(let start=0;start<missing.length;start+=12){
   const c=document.createElement('canvas');c.width=960;c.height=1184;const g=c.getContext('2d');g.fillStyle='#1d2632';g.fillRect(0,0,c.width,c.height);g.imageSmoothingEnabled=false;
   for(let n=0;n<Math.min(12,missing.length-start);n++){
    const m=missing[start+n],im=images.get(m.id),x=n%3*320,y=Math.floor(n/3)*296,rect=m.sourceRect??[m.column*im.width/12,m.row*im.height/8,im.width/12,im.height/8];
    g.drawImage(im,...rect,x+16,y+4,256,256);g.strokeStyle='#73819460';g.fillStyle='#fff';g.font='10px sans-serif';
    for(let a=0;a<=rect[2];a+=16){const dx=a*256/rect[2];g.beginPath();g.moveTo(x+16+dx,y+4);g.lineTo(x+16+dx,y+260);g.stroke();g.fillText(String(a),x+18+dx,y+15);}
    for(let a=0;a<=rect[3];a+=16){const dy=a*256/rect[3];g.beginPath();g.moveTo(x+16,y+4+dy);g.lineTo(x+272,y+4+dy);g.stroke();g.fillText(String(a),x+18,y+15+dy);}
    g.font='12px sans-serif';g.fillText(`${start+n}: ${m.id} R${m.row} C${m.column}`,x+8,y+278);g.fillText(`origin ${rect[0]},${rect[1]}`,x+8,y+292);
   }
   sheets.push({name:'missing-'+String(start/12+1).padStart(2,'0')+'.png',png:c.toDataURL('image/png').split(',')[1]});
  }
  for(let start=0;start<sources.length;start+=4){
   const c=document.createElement('canvas');c.width=1152;c.height=880;const g=c.getContext('2d');g.fillStyle='#1d2632';g.fillRect(0,0,c.width,c.height);g.imageSmoothingEnabled=false;
   for(let n=0;n<Math.min(4,sources.length-start);n++){
    const s=sources[start+n],im=images.get(s.id),y=n*220;g.fillStyle='#fff';g.font='14px sans-serif';g.fillText(s.id,8,y+18);
    for(let row=0;row<8;row++){const rect=s.cells.find(c=>c.row===row&&c.column===0)?.sourceRect??[0,row*im.height/8,im.width/12,im.height/8];g.drawImage(im,...rect,row*144,y+24,144,180);g.font='11px sans-serif';g.fillText(['S','SW','W','NW','N','NE','E','SE'][row],row*144+4,y+216);}
   }
   sheets.push({name:'identities-'+String(start/4+1).padStart(2,'0')+'.png',png:c.toDataURL('image/png').split(',')[1]});
  }
  return {missing,sheets};
 },sources);
 for(const s of result.sheets)writeFileSync(out+'/'+s.name,Buffer.from(s.png,'base64'));
 writeFileSync(out+'/missing.json',JSON.stringify(result.missing,null,2));
 console.log(JSON.stringify({actors:entries.length,missing:result.missing.length,sheets:result.sheets.map(s=>s.name)}));
}finally{await browser.close();}
