import { afterEach, describe, expect, it, vi } from 'vitest';
import { ModelLibrary } from '../src/engine/render/models';

afterEach(()=>vi.unstubAllGlobals());
function fixture(textured=true,limit=4096) {
  const texture={},gl:any={MAX_TEXTURE_SIZE:3379,TEXTURE_2D:3553,RGBA:6408,UNSIGNED_BYTE:5121,TEXTURE_MIN_FILTER:10241,TEXTURE_MAG_FILTER:10240,LINEAR_MIPMAP_LINEAR:9987,LINEAR:9729,TEXTURE_WRAP_S:10242,TEXTURE_WRAP_T:10243,CLAMP_TO_EDGE:33071,TEXTURE_MAX_LEVEL:33085,
    getParameter:vi.fn(()=>limit),createTexture:vi.fn(()=>texture),bindTexture:vi.fn(),texImage2D:vi.fn(),texParameteri:vi.fn(),generateMipmap:vi.fn(),deleteTexture:vi.fn()};
  const manifest={format:1,...(textured?{texture:'atlas.png'}:{}),characters:{},clips:{}};
  vi.stubGlobal('location',{href:'http://localhost/'});
  vi.stubGlobal('fetch',vi.fn(async(url:any)=>String(url).endsWith('.png')?{ok:true,blob:async()=>new Blob(['fixture'])}:{ok:true,json:async()=>manifest}));
  return {gl,texture,library:new ModelLibrary(gl)};
}

describe('shared character texture lifecycle',()=>{
  it('uploads one mipmapped atlas and releases both decoded pixels and GPU texture',async()=>{
    const {gl,texture,library}=fixture(),bitmap={width:4096,height:4096,close:vi.fn()};
    vi.stubGlobal('createImageBitmap',vi.fn(async()=>bitmap));await library.load();
    expect(library.ready).toBe(true);expect(library.texture).toBe(texture);expect(gl.createTexture).toHaveBeenCalledTimes(1);
    expect(gl.generateMipmap).toHaveBeenCalledTimes(1);expect(bitmap.close).toHaveBeenCalledTimes(1);
    library.dispose();expect(library.ready).toBe(false);expect(library.texture).toBeUndefined();expect(gl.deleteTexture).toHaveBeenCalledWith(texture);
  });
  it('downsamples the atlas to an older GPU limit without changing the source art',async()=>{
    const {gl,library}=fixture(true,2048),big={width:4096,height:4096,close:vi.fn()},small={width:2048,height:2048,close:vi.fn()};
    const decode=vi.fn().mockResolvedValueOnce(big).mockResolvedValueOnce(small);vi.stubGlobal('createImageBitmap',decode);
    await library.load();expect(decode.mock.calls[1][1]).toMatchObject({imageOrientation:'flipY',resizeWidth:2048,resizeHeight:2048});
    expect(gl.texImage2D.mock.calls[0].at(-1)).toBe(small);expect(big.close).toHaveBeenCalledOnce();expect(small.close).toHaveBeenCalledOnce();library.dispose();
  });
  it('does not allocate or mark ready when stopped while the atlas is decoding',async()=>{
    const {gl,library}=fixture(),bitmap={width:4096,height:4096,close:vi.fn()};let resolve!:(b:any)=>void;
    const decode=vi.fn(()=>new Promise(r=>{resolve=r;}));vi.stubGlobal('createImageBitmap',decode);
    const loading=library.load();await vi.waitFor(()=>expect(decode).toHaveBeenCalledOnce());library.dispose();resolve(bitmap);await loading;
    expect(gl.createTexture).not.toHaveBeenCalled();expect(library.ready).toBe(false);expect(bitmap.close).toHaveBeenCalledOnce();
  });
  it('binds a complete white sampler for a legacy untextured roster',async()=>{
    const {gl,library}=fixture(false);await library.load();expect(library.ready).toBe(true);
    const call=gl.texImage2D.mock.calls[0];expect(call.slice(3,6)).toEqual([1,1,0]);expect([...call.at(-1)]).toEqual([255,255,255,255]);library.dispose();
  });
});

describe('earned skins with both vertex layouts',()=>{
  for(const stride of [48,56])it(`recolors cloth only and preserves ${stride}-byte vertex data`,()=>{
    const {gl,library}=fixture();Object.assign(gl,{ARRAY_BUFFER:34962,STATIC_DRAW:35044,FLOAT:5126,
      createVertexArray:vi.fn(()=>({})),createBuffer:vi.fn(()=>({})),bindVertexArray:vi.fn(),bindBuffer:vi.fn(),bufferData:vi.fn(),enableVertexAttribArray:vi.fn(),vertexAttribPointer:vi.fn(),vertexAttribIPointer:vi.fn(),disableVertexAttribArray:vi.fn(),vertexAttrib2f:vi.fn(),deleteVertexArray:vi.fn(),deleteBuffer:vi.fn()});
    const rest=[0,0,0,0,0,0,1,1,1,1],identity=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
    const vertices=new Uint8Array(stride*3),view=new DataView(vertices.buffer);
    for(let i=0;i<3;i++){
      vertices[i*stride+24]=12;vertices[i*stride+27]=i===0?255:128;vertices[i*stride+32]=255;
      if(stride===56){view.setFloat32(i*stride+48,.2,true);view.setFloat32(i*stride+52,.3,true);}
    }
    library.assets.set('fixture',{meta:{id:'fixture',rig:'humanoid',height:1.963,clips:'fixture',vertices:3,bounds:[[0,0,0],[1,1,1]],vertexStride:stride,bones:[{name:'root',parent:-1,rest,inverseBind:identity}]},vertices});
    library.clips.set('fixture',{bones:['root'],clips:{idle:{duration:1,loop:true,frames:2,samples:[...rest,...rest]}}});library.ready=true;
    library.actor(1,'fixture','idle',0,0,0,0,[1,1,1,1],0,1,0,{skin:'earned',recolor:p=>{p[0]=99;}});
    const uploaded=gl.bufferData.mock.calls[0][1] as Uint8Array;
    expect(uploaded[24]).toBe(99);expect(uploaded[stride+24]).toBe(12);expect(vertices[24]).toBe(12);
    if(stride===56){expect(new DataView(uploaded.buffer).getFloat32(48,true)).toBeCloseTo(.2);expect(gl.enableVertexAttribArray).toHaveBeenCalledWith(6);}
    else expect(gl.vertexAttrib2f).toHaveBeenCalledWith(6,-1,-1);
    expect(gl.vertexAttribPointer.mock.calls[0][4]).toBe(stride);library.dispose();
  });
});
