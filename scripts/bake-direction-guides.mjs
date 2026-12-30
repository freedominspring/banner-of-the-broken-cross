// Offline pose/layout references ONLY, never shipped as character artwork.
// AI painting uses the existing painted identity, not this neutral mannequin.
import { chromium } from 'playwright';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const roster = JSON.parse(readFileSync('assets/models/manifest.json', 'utf8'));
const fixture = { ...roster, characters: { christian: roster.characters.christian }, attachments: {} };
const browser = await chromium.launch({ channel: 'msedge', args: ['--use-angle=swiftshader','--enable-webgl','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
try {
 const p = await browser.newPage(); p.setDefaultTimeout(180000);
 await p.route('**/__direction_guide__', r => r.fulfill({ contentType: 'text/html', body: '<canvas></canvas>' }));
 await p.route('**/models/manifest.json', r => r.fulfill({ json: fixture }));
 await p.goto(new URL('/__direction_guide__', process.argv[2] ?? 'http://127.0.0.1:5178/').href);
 const output = await p.evaluate(async () => {
  const { Renderer } = await import('/src/engine/render/renderer.ts');
  const { ModelLibrary, sampleClip, skinPalette } = await import('/src/engine/render/models.ts');
  const { mat4, lookAt, mul } = await import('/src/engine/math.ts');
  const tile = 128, H = 3.2, canvas = document.querySelector('canvas'); canvas.width = canvas.height = tile;
  const r = new Renderer(canvas), gl = r.gl, m = new ModelLibrary(gl); await m.load('/models/manifest.json'); r.models = m;
  const asset = m.assets.get('christian'), stride = asset.meta.vertexStride;
  for (let at = 0; at < asset.vertices.length; at += stride) asset.vertices.set([175,175,175], at + 24);
  gl.bindTexture(gl.TEXTURE_2D, m.texture); gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([255,255,255,255]));
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAX_LEVEL,0);
  const fbo=gl.createFramebuffer(),tex=gl.createTexture(),depth=gl.createRenderbuffer();
  gl.bindTexture(gl.TEXTURE_2D,tex);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,tile,tile,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
  gl.bindRenderbuffer(gl.RENDERBUFFER,depth);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,tile,tile);
  gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth);
  if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Guide framebuffer');
  const eye=[0,4.4,8],view=lookAt(mat4(),eye,[0,1.3,0]),ortho=mat4();ortho[0]=ortho[5]=2/H;ortho[10]=-2/30;ortho[14]=-1;
  const vp=mul(mat4(),ortho,view),scene={sunDir:[-.4,.8,.3],sunCol:[.7,.66,.6],skyCol:[.65,.68,.75],groundCol:[.32,.27,.22],fogCol:[0,0,0],fogDensity:0,fogHeight:0,library:false};
  const patterns={locomotion:[['idle',0],['idle',.5],...Array.from({length:6},(_,i)=>['run',i/6]),['talk',.2],['talk',.6]],
   movement:[['idle',0],['idle',.5],...Array.from({length:6},(_,i)=>['run',i/6])],
   combat:[['light1',.15],['light1',.42],['light1',.8],['heavy',.15],['heavy',.42],['heavy',.8],['cast',.3],['cast',.6],['block',.3],['hit',.4],['death',.5],['death',.98]]};
  const output={};
  for(const [kind,poses] of Object.entries(patterns)){
   const out=document.createElement('canvas');out.width=tile*poses.length;out.height=tile*8;const ctx=out.getContext('2d');
   for(let dir=0;dir<8;dir++)for(let f=0;f<poses.length;f++){
    m.clear();m.begin(0);m.actor(1,'christian','idle',-dir*Math.PI/4,0,0,0,undefined,0,1,0,{unarmed:true,height:2.2});
    const draw=m.draws[0],meta=draw.mesh.meta,clip=m.clips.get('humanoid-unarmed').clips[poses[f][0]];
    const pose=new Float32Array(meta.bones.length*10),palette=new Float32Array(meta.bones.length*16);
    if(!clip)throw Error('Missing guide action '+poses[f][0]);sampleClip(pose,clip,0,meta.bones.length,poses[f][1]);skinPalette(meta,pose,palette);draw.palette=palette;
    gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);gl.disable(gl.SCISSOR_TEST);gl.depthMask(true);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    r.render(vp,eye,[1,0,0],[0,1,0],[0,0,-1],scene,{x:0,y:0,w:tile,h:tile,clear:false});
    const raw=new Uint8Array(tile*tile*4),flipped=new Uint8ClampedArray(raw.length);gl.readPixels(0,0,tile,tile,gl.RGBA,gl.UNSIGNED_BYTE,raw);
    for(let y=0;y<tile;y++)flipped.set(raw.subarray((tile-1-y)*tile*4,(tile-y)*tile*4),y*tile*4);
    ctx.putImageData(new ImageData(flipped,tile,tile),f*tile,dir*tile);
   }
   if(gl.getError())throw Error('Guide GL error');output[kind]=out.toDataURL('image/png').split(',')[1];
  }
  return output;
 });
 mkdirSync('art-source/directional-sprites/guides',{recursive:true});
 for(const [kind,png] of Object.entries(output))writeFileSync(`art-source/directional-sprites/guides/${kind}.png`,Buffer.from(png,'base64'));
 console.log('Created neutral pose/layout guides, not final artwork.');
} finally { await browser.close(); }
