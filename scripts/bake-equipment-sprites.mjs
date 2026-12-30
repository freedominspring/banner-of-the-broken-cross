// Offline-only rasterization of the preserved Blender archive. These are
// explicitly model-derived PNG sprites, NOT AI-generated enemy artwork.
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const url = process.argv[2] ?? 'http://127.0.0.1:5175/';
const roster = JSON.parse(readFileSync('assets/models/manifest.json','utf8'));
const heroes = ['christian','wayward','natalie','edmund','kayfa','bard','aseel','stone','amara','walter'];
const styles = ['short','sword','maul','staff','spear','bow','knives','oil','pistol','smg','rifle','shotgun','lmg','energy'];
const actions = ['idle','ready','run','light1','heavy','block','parry','cast','ranged','shoot','hit','death','dodge','finisher','charge','font','reload'];
const fixture = {...roster,characters:Object.fromEntries(heroes.map(id=>[id,roster.characters[id]]))};
const directory='assets/sprites/equipment'; mkdirSync(directory,{recursive:true});
const browser = await chromium.launch({channel:process.platform==='win32'?'msedge':undefined,
  args:['--use-angle=swiftshader','--enable-webgl','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const records=[];
try {
 const page=await browser.newPage(); page.setDefaultTimeout(180000);
 await page.route('**/__equipment_bake__',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><canvas id="bake"></canvas>'}));
 await page.route('**/models/manifest.json',r=>r.fulfill({json:fixture}));
 await page.goto(new URL('/__equipment_bake__',url).href);
 const framing=await page.evaluate(async()=>{
  const {Renderer}=await import('/src/engine/render/renderer.ts');
  const {ModelLibrary,sampleClip,skinPalette}=await import('/src/engine/render/models.ts');
  const {mat4,lookAt,mul,project}=await import('/src/engine/math.ts');
  const tile=96,frames=4,H=3.6,canvas=document.querySelector('canvas');
  canvas.width=canvas.height=tile;
  const r=new Renderer(canvas),gl=r.gl,m=new ModelLibrary(gl); await m.load('/models/manifest.json'); r.models=m;
  const fbo=gl.createFramebuffer(),tex=gl.createTexture(),depth=gl.createRenderbuffer();
  gl.bindTexture(gl.TEXTURE_2D,tex); gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,tile,tile,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
  gl.bindRenderbuffer(gl.RENDERBUFFER,depth);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,tile,tile);
  gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth);
  if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Incomplete bake target');
  const eye=[0,4.4,8],center=[0,1.25,0],view=lookAt(mat4(),eye,center),ortho=mat4();
  ortho[0]=ortho[5]=2/H;ortho[10]=-2/30;ortho[14]=-1;
  const vp=mul(mat4(),ortho,view),ground=project(vp,0,0,0);
  const pivot=[.5,(1-ground[1])/2];
  const scene={sunDir:[-.4,.8,.3],sunCol:[.7,.66,.6],skyCol:[.65,.68,.75],groundCol:[.32,.27,.22],fogCol:[0,0,0],fogDensity:0,fogHeight:0,library:false};
  const raw=new Uint8Array(tile*tile*4),flipped=new Uint8ClampedArray(raw.length);
  window.bakeEquipment=(id,action,weapon)=>{
   const out=document.createElement('canvas');out.width=tile*frames;out.height=tile*8;const ctx=out.getContext('2d');
   for(let dir=0;dir<8;dir++)for(let frame=0;frame<frames;frame++){
    m.clear();m.begin(0);
    m.actor(1,weapon?'christian':id,'idle',-dir*Math.PI/4,0,0,0,undefined,0,1,0,
      weapon?{height:2.2,attachment:id}:{height:2.2,unarmed:true});
    const body=m.draws[0],draw=weapon?m.draws[1]:body,meta=body.mesh.meta;
    const gun=['shoot','reload'].includes(action);
    const library=m.clips.get(gun?'humanoid-unarmed':'humanoid-sword');
    const clip=library.clips[action];if(!clip)throw Error('Missing bake action '+action);
    const pose=new Float32Array(meta.bones.length*10),palette=new Float32Array(meta.bones.length*16);
    sampleClip(pose,clip,0,meta.bones.length,frame/(frames-1));skinPalette(meta,pose,palette);
    draw.palette=palette;m.draws.splice(0,m.draws.length,draw);
    gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);gl.disable(gl.SCISSOR_TEST);gl.depthMask(true);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    r.render(vp,eye,[1,0,0],[0,1,0],[0,0,-1],scene,{x:0,y:0,w:tile,h:tile,clear:false});
    gl.readPixels(0,0,tile,tile,gl.RGBA,gl.UNSIGNED_BYTE,raw);
    let pixels=0;for(let y=0;y<tile;y++)for(let x=0;x<tile;x++){
     const a=((tile-1-y)*tile+x)*4,b=(y*tile+x)*4;
     flipped.set(raw.subarray(a,a+4),b);if(raw[a+3]>100)pixels++;
    }
    if(!weapon && pixels<40)throw Error('Empty body bake '+id+'/'+action);
    ctx.putImageData(new ImageData(flipped,tile,tile),frame*tile,dir*tile);
   }
   const error=gl.getError();if(error)throw Error('Bake GL error '+error);
   return out.toDataURL('image/png').split(',')[1];
  };
  return {tile,frames,worldHeight:H,pivot,directions:8};
 });
 for(const [weapon,ids] of [[false,heroes],[true,styles.map(s=>'weapon_'+s)]])for(const id of ids){
  for(const action of actions){
   const name=id+'-'+action+'.png',bytes=Buffer.from(await page.evaluate(({id,action,weapon})=>window.bakeEquipment(id,action,weapon),{id,action,weapon}),'base64');
   writeFileSync(directory+'/'+name,bytes);
   records.push({id,action,weapon,image:'equipment/'+name,...framing,sha256:createHash('sha256').update(bytes).digest('hex')});
  }
  console.log('Baked',id,actions.length,'aligned sprite actions');
 }
 writeFileSync('art-source/sprite-refresh/equipment-bake.json',JSON.stringify({version:1,release:'0.15.0',
  provenance:'Offline PNG render bakes of preserved original Blender assets; not AI-generated. Shared sword-grip poses and gun firing/reload poses retain attachment alignment. Four sampled frames, eight views, per action. No runtime model loading.',
  archive:'art/characters/model-archive.json',characters:records},null,2)+'\n');
}finally{await browser.close();}
