// Conventional avatar crop of the actual approved idle sprite, no new painting.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {decodePNG,encodePNG} from './pack-modular-weapons.mjs';
const json=p=>JSON.parse(readFileSync(p,'utf8').replace(/^\uFEFF/,''));
const base='art-source/book-cover-sprites',records=[];
mkdirSync('assets/sprites/portraits',{recursive:true});
for(const id of ['christian','natalie']){
 const rec=json(base+'/packing-report.json').images.find(r=>r.id===id+'-locomotion'),bytes=readFileSync('assets/sprites/'+rec.image),im=decodePNG(bytes);
 const cell=rec.cells.find(c=>c.row===0&&c.column===0),[s,,,d,tx,ty]=cell.sourceToFrame,[l,t,w]=cell.inkRect;
 const side=Math.ceil(rec.normalizedIdleBodyHeight*rec.frameHeight*.64),left=Math.round(l*s+tx+w*s*.5-side*.5),top=Math.floor(t*d+ty);
 const out={width:256,height:256,rgba:Buffer.alloc(256*256*4)};
 for(let y=0;y<256;y++)for(let x=0;x<256;x++){
  const sx=left+Math.floor(x*side/256),sy=top+Math.floor(y*side/256);
  if(sx>=0&&sx<rec.frameWidth&&sy>=0&&sy<rec.frameHeight)im.rgba.copy(out.rgba,(y*256+x)*4,(sy*im.width+sx)*4,(sy*im.width+sx+1)*4);
 }
 const png=encodePNG(out),image='portraits/'+id+'.png';writeFileSync('assets/sprites/'+image,png);
 records.push({character:id,source:rec.image,sourceSha256:rec.sha256,sourceRect:[left,top,side,side],image,sha256:createHash('sha256').update(png).digest('hex'),method:'Uniform square head/shoulder crop of the actual approved front idle sprite, nearest-neighbor presentation; no repaint or changes to original portraits.'});
}
writeFileSync(base+'/portrait-report.json',JSON.stringify({schema:'book-cover-portraits-v1',records},null,2)+'\n');
console.log('Packed two identity-matched HUD/selector portraits; original model portraits retained.');
