import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultGraphics, normalizeGraphics, renderDimensions, fullscreenActive, setGameFullscreen, installDisplayControls, installStartupDisplay, GRAPHICS_PRESETS, FramePacer, CombatRenderScale } from '../src/engine/render/graphics';
import { packWorldChunks, frustumPlanes, chunkVisible } from '../src/engine/render/world-chunks';
import { mat4 } from '../src/engine/math';
import { MeshBuilder } from '../src/engine/render/mesh';
import { DynamicMeshCache } from '../src/game/render/dynamic-cache';
import { buildArena } from '../src/game/map';
import { loadOptions, defaultOptions } from '../src/game/ui/settings';
import { Renderer } from '../src/engine/render/renderer';
import { Hud } from '../src/game/ui/hud';
import { Sim } from '../src/game/sim';
import { emptyCommand } from '../src/game/types';
import { buildTowerFloor, buildTowerStair } from '../src/game/horde-tower-map';
import { nearestLights } from '../src/engine/render/light-selection';
import { Fx } from '../src/game/render/fx';

afterEach(()=>vi.unstubAllGlobals());
describe('bounded low-end presentation work',()=>{
  it('selects exactly the same stable lamps as a full sort, without mutating the source',()=>{
    const lights=Array.from({length:400},(_,n)=>({x:n%13,y:3,z:n%17,r:8,cr:1,cg:1,cb:1,i:n%5+.1}));
    for(const weighted of [false,true])for(const count of [0,3,4,8,16]) {
      const reference=[...lights].sort((a,b)=>((a.x-4)**2+(a.z-8)**2)/(weighted?a.i+.1:1)-((b.x-4)**2+(b.z-8)**2)/(weighted?b.i+.1:1)).slice(0,count);
      expect(nearestLights(lights,4,8,count,weighted)).toEqual(reference);
    }
    expect(lights[0].x).toBe(0);
  });
  it('zero decorative effects still retains primary spell silhouettes and hit feedback',()=>{
    const fx=new Fx();fx.settings.particles=0;fx.tracer(0,1,0,10,1,0,[1,1,1]);fx.ambient(1,0,0,0,'bw');
    fx.handle({t:'spellFx',id:'natalie:primary',x:2,y:1,z:4});
    fx.handle({t:'hit',x:0,y:1,z:0,mat:'metal',source:'melee',heavy:true,crit:false,weak:false,blocked:false,killed:false} as any);
    expect(fx.parts).toHaveLength(0);expect(fx.spells).toHaveLength(1);expect(fx.trauma).toBeGreaterThan(0);
    const particles={push:vi.fn()};fx.shafts=[{x:0,z:0,w:2,tint:[1,1,1]}];fx.emitShafts({particles} as any,0);expect(particles.push).not.toHaveBeenCalled();
  });
});
describe('refresh-independent frame caps',()=>{
  it.each([60,144,165,240])('keeps 30/60/120 FPS cadence at %i Hz without integer-divisor throttling',refresh=>{
    for(const cap of [30,60,120] as const) {
      const pacer=new FramePacer();let renders=0;
      for(let n=0;n<refresh*10;n++)if(pacer.shouldRender(n*1000/refresh,cap))renders++;
      expect(renders).toBeCloseTo(Math.min(refresh,cap)*10,0);
    }
  });
  it('renders immediately on a cap change and uncapped frames never wait',()=>{
    const pacer=new FramePacer();expect(pacer.shouldRender(0,30)).toBe(true);expect(pacer.shouldRender(5,30)).toBe(false);
    expect(pacer.shouldRender(6,60)).toBe(true);expect(pacer.shouldRender(7,60)).toBe(false);
    for(const now of [8,9,10])expect(pacer.shouldRender(now,0)).toBe(true);
    expect(pacer.shouldRender(11,30)).toBe(true);
  });
  it('does not catch up with a burst after a long stall',()=>{
    const pacer=new FramePacer();pacer.shouldRender(0,60);expect(pacer.shouldRender(1000,60)).toBe(true);
    expect(pacer.shouldRender(1001,60)).toBe(false);expect(pacer.shouldRender(1017,60)).toBe(true);
  });
});
describe('adaptive combat resolution', () => {
  it('keeps resolution after a single stall, a suspend, and uneven healthy cadence', () => {
    const scale = new CombatRenderScale();
    for (let i = 0; i < 100; i++) scale.sample(i === 10 ? 330 : i === 11 ? 1200 : i % 3 === 0 ? 26.7 : 13.3, 60, true);
    expect(scale.factor).toBe(1);
  });

  it('steps down only with sustained misses and recovers one level at a time between fights', () => {
    const scale = new CombatRenderScale();
    const frames = (n: number, gap: number, fighting: boolean) => {
      for (let i = 0; i < n; i++) scale.sample(gap, 30, fighting);
    };
    frames(7, 65, true);
    expect(scale.factor).toBe(1);
    frames(1, 65, true);
    expect(scale.factor).toBe(.85);
    frames(8, 65, true);
    expect(scale.factor).toBe(.7);
    frames(80, 65, true);
    expect(scale.factor).toBe(.6);
    frames(300, 33, true);
    expect(scale.factor).toBe(.6);
    frames(23, 33, false);
    expect(scale.factor).toBe(.7);
    frames(46, 33, false);
    expect(scale.factor).toBe(1);
  });
});

describe('frame-independent health presentation',()=>{
  function run(fps:number,dt=1/fps) {
    vi.stubGlobal('window',{devicePixelRatio:1});
    const context=new Proxy({measureText:()=>({width:20}),createLinearGradient:()=>({addColorStop(){}}),createRadialGradient:()=>({addColorStop(){}})} as any,{get:(target,key)=>target[key]??(()=>{})});
    const canvas={style:{},dataset:{},clientWidth:1280,clientHeight:720,width:1280,height:720,getContext:()=>context};
    vi.stubGlobal('document',{createElement:()=>canvas});const hud=new Hud({appendChild(){}} as any);hud.portrait=()=>null;hud.hpChip=1;
    const sim=new Sim({hero:'christian',seed:7});sim.playerActor.hp=sim.playerActor.maxHp*.5;
    const enemy=sim.spawnEnemy('hooded_servant',0,0);sim.world.flush();const actor=sim.world.get(enemy,'actor')!;actor.hp=actor.maxHp*.5;
    hud.bars.set(enemy,{shown:.5,chip:1,t:2.5});
    for(let n=0;n<fps;n++)hud.draw(sim,mat4(),emptyCommand(),dt);
    return {hp:hud.hpChip,enemy:hud.bars.get(enemy)};
  }
  it.each([30,60,120])('uses the same chip speed and health-bar timeout at %i FPS',fps=>{
    const state=run(fps);expect(state.hp).toBeCloseTo(.6);expect(state.enemy?.chip).toBeCloseTo(.5);expect(state.enemy?.t).toBeCloseTo(1.5);
  });
  it('freezes draw-time health presentation with a zero pause delta',()=>{
    const state=run(30,0);expect(state.hp).toBe(1);expect(state.enemy).toEqual({shown:.5,chip:1,t:2.5});
  });
});
describe('graphics options and pixel budgets',()=>{
  it('migrates old settings without changing controls or gameplay',()=>{
    vi.stubGlobal('localStorage',{getItem:()=>JSON.stringify({fx:{particles:.25,hitstop:false},camera:{fov:88}})});
    const o=loadOptions();expect(o.graphics).toEqual(defaultGraphics());expect(o.fx.particles).toBe(.25);expect(o.fx.hitstop).toBe(false);expect(o.camera.fov).toBe(88);
  });
  it('rejects malformed enums, non-finite scales and string booleans',()=>{
    expect(normalizeGraphics({resolution:'9x9',renderScale:NaN,spriteQuality:'missing',frameLimit:999,lights:100,showFps:'yes'} as any)).toEqual(defaultGraphics());
    expect(normalizeGraphics({renderScale:20}).renderScale).toBe(1.5);expect(normalizeGraphics({renderScale:-1}).renderScale).toBe(.5);
  });
  it('starts at the lowest fixed pixel budget even on a 4K/high-DPI display',()=>{
    for(const [w,h,dpr] of [[1280,720,1],[3840,2160,3],[1920,1080,.8]])expect(renderDimensions(w,h,dpr,defaultGraphics())).toEqual([480,270]);
    expect(defaultOptions().fx.particles).toBe(0);expect(defaultGraphics().frameLimit).toBe(30);
    const {particles,...preset}=GRAPHICS_PRESETS.lowest;expect(defaultGraphics()).toEqual({...preset,adaptiveCombatResolution:true,showFps:false});
  });
  it('retains native pixels/DPR and diagnostic override when explicitly selected',()=>{
    const graphics={...defaultGraphics(),resolution:'native' as const,renderScale:1};
    expect(renderDimensions(1280,720,1,graphics)).toEqual([1280,720]);
    expect(renderDimensions(1280,720,3,graphics)).toEqual([2560,1440]);
    expect(renderDimensions(1280,720,.8,graphics)).toEqual([1024,576]);
    expect(renderDimensions(1280,720,1,graphics,.25)).toEqual([320,180]);
  });
  it.each([[1920,1080,1280,720],[1920,1200,1152,720],[1000,1000,720,720]])('fits a resolution budget without stretching %ix%i',(w,h,rw,rh)=>{
    expect(renderDimensions(w,h,2,{...defaultGraphics(),resolution:'1280x720',renderScale:1})).toEqual([rw,rh]);
  });
  it('scales the selected budget, clamps to GPU limits and survives minimized windows',()=>{
    expect(renderDimensions(1280,720,1,{...defaultGraphics(),resolution:'1920x1080',renderScale:.5})).toEqual([960,540]);
    expect(renderDimensions(10000,5000,2,{...defaultGraphics(),resolution:'native',renderScale:1},undefined,2048)).toEqual([2048,1024]);
    expect(renderDimensions(0,0,1,defaultGraphics())).toEqual([1,1]);
  });
});
describe('conservative world culling',()=>{
  it('retains every original vertex/material, changes only triangle order',()=>{
    const m=new MeshBuilder();m.box(-100,0,-100,-98,3,-98,[1,0,0],3);m.box(0,0,0,2,3,2,[0,1,0],7);
    const source=m.toArray(), packed=packWorldChunks(source,m.count);
    const triangles=(data:Float32Array)=>Array.from({length:data.length/33},(_,i)=>Array.from(data.subarray(i*33,(i+1)*33)).join(',')).sort();
    expect(triangles(packed.data)).toEqual(triangles(source));expect(packed.chunks.reduce((n,c)=>n+c.count,0)).toBe(m.count);
  });
  it('does not hide a large triangle whose centroid is outside the camera',()=>{
    const m=new MeshBuilder();m.floor(-500,-500,500,500,0,[1,1,1],0);const {chunks}=packWorldChunks(m.toArray(),m.count);
    expect(chunks.every(c=>chunkVisible(c,frustumPlanes(mat4())))).toBe(true);
  });
  it.each([0,1,2])('culls only completely outside clip plane axis %i',axis=>{
    const planes=frustumPlanes(mat4()),min=[-.5,-.5,-.5],max=[.5,.5,.5];expect(chunkVisible({min,max},planes)).toBe(true);
    min[axis]=1.1;max[axis]=2;expect(chunkVisible({min,max},planes)).toBe(false);min[axis]=.9;expect(chunkVisible({min,max},planes)).toBe(true);
    min[axis]=-2;max[axis]=-1.1;expect(chunkVisible({min,max},planes)).toBe(false);
  });
  it('expands flat storm-water bounds to include shader-displaced waves',()=>{
    const m=new MeshBuilder();m.floor(-100,-100,100,100,0,[1,1,1],15);
    expect(packWorldChunks(m.toArray(),m.count).chunks.every(c=>c.min[1]<=-16&&c.max[1]>=16)).toBe(true);
  });
});
describe('cached structural geometry',()=>{
  it.each([1,-1])('tracks changes on both physical storeys while travelling to %i',to=>{
    const source=buildTowerFloor(0,7),destination=buildTowerFloor(to,7),stair=buildTowerStair(0,to,source,destination),cache=new DynamicMeshCache();
    const first=cache.get(stair);source.doors[0].open=true;const second=cache.get(stair);expect(second).not.toBe(first);
    destination.thresholds[0].segments--;expect(cache.get(stair)).not.toBe(second);
    const third=cache.get(stair);destination.interactables.find(i=>i.ref==='stock')!.active=false;expect(cache.get(stair)).not.toBe(third);
    expect(cache.get(stair)).toBe(cache.get(stair));expect(cache.get(destination)).not.toBe(third);
  });
  it('reuses immutable geometry until a door or barricade changes',()=>{
    const a=buildArena(),cache=new DynamicMeshCache(),first=cache.get(a);expect(cache.get(a)).toBe(first);
    a.doors[0].open=true;const door=cache.get(a);expect(door).not.toBe(first);expect(cache.get(a)).toBe(door);
    a.thresholds[0].segments--;expect(cache.get(a)).not.toBe(door);
  });
  it('invalidates for interaction stock and arena identity, not the clock',()=>{
    const a=buildArena(),cache=new DynamicMeshCache(),first=cache.get(a);a.interactables[0].active=false;
    expect(cache.get(a)).not.toBe(first);const second=cache.get(a);expect(cache.get(buildArena())).not.toBe(second);
  });
});
describe('fullscreen on both distributions',()=>{
  it('opens a fresh desktop fullscreen but respects a saved windowed preference',async()=>{
    for(const saved of [null,'windowed','exclusive','broken']) {
      const invoke=vi.fn(async(_command:string,args:any)=>({mode:args.mode}));vi.stubGlobal('window',Object.assign(new EventTarget(),{__BARBELO_DESKTOP__:{invoke}}));
      vi.stubGlobal('localStorage',{getItem:()=>saved,setItem:vi.fn()});await installStartupDisplay();
      expect(invoke).toHaveBeenCalledWith('set_game_display',{mode:saved==='windowed'||saved==='exclusive'?saved:'borderless',preview:false});
    }
  });
  it('browser waits for Start/click, attempts once, and tolerates refusal',async()=>{
    const target=new EventTarget(),requestFullscreen=vi.fn(async()=>{throw new Error('refused');});
    vi.stubGlobal('window',target);vi.stubGlobal('localStorage',{getItem:()=>null});vi.stubGlobal('document',{fullscreenElement:null,documentElement:{requestFullscreen}});
    await installStartupDisplay();expect(requestFullscreen).not.toHaveBeenCalled();
    target.dispatchEvent(Object.assign(new Event('keydown'),{code:'KeyP'}));expect(requestFullscreen).not.toHaveBeenCalled();
    target.dispatchEvent(Object.assign(new Event('keydown'),{code:'Enter'}));await Promise.resolve();expect(requestFullscreen).toHaveBeenCalledTimes(1);
    target.dispatchEvent(new Event('pointerdown'));expect(requestFullscreen).toHaveBeenCalledTimes(1);
  });
  it('reserves native Escape for display exit without navigating or consuming menus',async()=>{
    const window=Object.assign(new EventTarget(),{__TAURI_INTERNALS__:{invoke:vi.fn(async()=>false)}});vi.stubGlobal('window',window);
    const dispose=installDisplayControls(),event=Object.assign(new Event('keydown',{cancelable:true}),{code:'Escape'});window.dispatchEvent(event);await Promise.resolve();
    expect(window.__TAURI_INTERNALS__.invoke).toHaveBeenCalledWith('set_game_fullscreen',{fullscreen:false});expect(event.defaultPrevented).toBe(false);
    dispose();window.__TAURI_INTERNALS__.invoke.mockClear();window.dispatchEvent(event);expect(window.__TAURI_INTERNALS__.invoke).not.toHaveBeenCalled();
  });
  it('uses native Tauri window commands rather than WebView-only fullscreen',async()=>{
    const invoke=vi.fn(async(command:string,args?:any)=>command==='game_fullscreen'?false:args.fullscreen);
    vi.stubGlobal('window',{__TAURI_INTERNALS__:{invoke}});expect(await fullscreenActive()).toBe(false);expect(await setGameFullscreen(true)).toBe(true);
    expect(invoke).toHaveBeenCalledWith('set_game_fullscreen',{fullscreen:true});
  });
  it('uses the browser Fullscreen API and reports permission refusal',async()=>{
    const document:any={fullscreenElement:null,documentElement:{requestFullscreen:vi.fn(async()=>{document.fullscreenElement={};})},exitFullscreen:vi.fn(async()=>{document.fullscreenElement=null;})};
    vi.stubGlobal('window',{});vi.stubGlobal('document',document);expect(await setGameFullscreen(true)).toBe(true);expect(await setGameFullscreen(false)).toBe(false);
    document.documentElement.requestFullscreen.mockRejectedValueOnce(new Error('not allowed'));await expect(setGameFullscreen(true)).rejects.toThrow('not allowed');
  });
});

describe('renderer work and lifecycle',()=>{
  function renderer() {
    vi.stubGlobal('window',{devicePixelRatio:1});
    const calls:Record<string,any[][]>={};let serial=0;
    const gl=new Proxy({}, {get:(_target,key)=>{
      if(/^[A-Z_0-9]+$/.test(String(key)))return 1;
      return (...args:any[])=>{
        (calls[String(key)]??=[]).push(args);
        if(String(key).startsWith('create'))return {serial:++serial};
        if(key==='getUniformLocation')return args[1]==='missing'?null:args[1];
        if(key==='getShaderParameter'||key==='getProgramParameter'||key==='isTexture')return true;
        if(key==='getAttachedShaders')return [];
        if(key==='getParameter')return 8192;
        if(key==='getExtension')return null;
      };
    }}) as WebGL2RenderingContext;
    const r=new Renderer({getContext:()=>gl,clientWidth:1280,clientHeight:720,width:1280,height:720} as any);
    return {r,gl,calls};
  }
  it('honors the saved fixed-resolution choice after combat overload', () => {
    const { r } = renderer();
    const graphics = defaultGraphics();
    r.applyGraphics(graphics);
    for (let i = 0; i < 24; i++) r.updateCombatResolution(70, true);
    r.resize();
    expect([r.w, r.h]).toEqual(renderDimensions(1280, 720, 1, graphics, graphics.renderScale * .6));
    r.applyGraphics({ ...graphics, adaptiveCombatResolution: false });
    for (let i = 0; i < 100; i++) r.updateCombatResolution(70, true);
    expect([r.w, r.h]).toEqual([480, 270]);
    expect(normalizeGraphics({ adaptiveCombatResolution: false }).adaptiveCombatResolution).toBe(false);
  });

  it('caches even missing uniforms and avoids all warmed shader-location lookups',()=>{
    const {r,calls}=renderer(),scene={sunDir:[0,1,0],sunCol:[1,1,1],skyCol:[1,1,1],groundCol:[0,0,0],fogCol:[0,0,0],fogDensity:0,fogHeight:1};
    const draw=()=>r.render(mat4(),[0,0,0],[1,0,0],[0,1,0],[0,0,1],scene);
    draw();const first=calls.getUniformLocation.length;draw();expect(calls.getUniformLocation).toHaveLength(first);
    const program=(r as any).worldProg;(r as any).U(program,'missing');(r as any).U(program,'missing');expect(calls.getUniformLocation.filter(c=>c[1]==='missing')).toHaveLength(1);
  });
  it('honors a zero world count even with previously packed chunks',()=>{
    const {r,calls}=renderer(),m=new MeshBuilder();m.box(-.5,-.5,-.5,.5,.5,.5,[1,1,1],0);r.setWorld(m.toArray(),m.count);
    const scene={sunDir:[0,1,0],sunCol:[1,1,1],skyCol:[1,1,1],groundCol:[0,0,0],fogCol:[0,0,0],fogDensity:0,fogHeight:1};
    (r as any).worldCount=0;r.render(mat4(),[0,0,0],[1,0,0],[0,1,0],[0,0,1],scene);expect(calls.drawArrays??[]).toHaveLength(0);
    (r as any).worldCount=m.count;r.render(mat4(),[0,0,0],[1,0,0],[0,1,0],[0,0,1],scene);expect(calls.drawArrays.length).toBeGreaterThan(0);
  });
  it('skips only explicitly immutable uploads, supports mutable buffers and grows capacity once',()=>{
    const {r,calls}=renderer(),data=new Float32Array(33);r.setDynamic(data,3,true);const count=calls.bufferSubData.length;
    r.setDynamic(data,3,true);expect(calls.bufferSubData).toHaveLength(count);
    data[0]=1;r.setDynamic(data,3);expect(calls.bufferSubData).toHaveLength(count+1);
    const large=new Float32Array(1000000);r.setDynamic(large,large.length/11);const allocations=calls.bufferData.length;
    r.setDynamic(new Float32Array(500000),0);expect(calls.bufferData).toHaveLength(allocations);
  });
  it('changes filtering live without replacing textures and releases renderer-owned resources',()=>{
    const {r,gl,calls}=renderer(),texture=r.createTexture({} as any),created=calls.createTexture.length;
    r.applyGraphics({...defaultGraphics(),spriteQuality:'pixel'});expect(calls.texParameteri.some(c=>c[1]===gl.TEXTURE_MAG_FILTER&&c[2]===gl.NEAREST)).toBe(true);
    r.applyGraphics({...defaultGraphics(),spriteQuality:'smooth'});expect(calls.createTexture).toHaveLength(created);
    r.dispose();expect(calls.deleteTexture).toContainEqual([texture]);expect(calls.deleteProgram).toHaveLength(5);expect(calls.deleteBuffer.length).toBeGreaterThan(5);
  });
  it('does not allocate unused mipmaps at Lowest, then generates them only once on upgrade',()=>{
    const {r,calls}=renderer();r.createTexture({} as any);expect(calls.generateMipmap??[]).toHaveLength(0);
    r.applyGraphics({...defaultGraphics(),spriteQuality:'smooth'});expect(calls.generateMipmap).toHaveLength(1);
    r.applyGraphics({...defaultGraphics(),spriteQuality:'high'});r.applyGraphics(defaultGraphics());r.applyGraphics({...defaultGraphics(),spriteQuality:'smooth'});
    expect(calls.generateMipmap).toHaveLength(1);expect(calls.createTexture).toHaveLength(1);
  });
  it('culls the actual rotated quad, not the actor centre, separately for each camera',()=>{
    const {r}=renderer(),scene={sunDir:[0,1,0],sunCol:[1,1,1],skyCol:[1,1,1],groundCol:[0,0,0],fogCol:[0,0,0],fogDensity:0,fogHeight:1};
    r.render(mat4(),[0,0,0],[1,0,0],[0,1,0],[0,0,1],scene);
    expect(r.spriteVisible(3,0,0,1,1,.5,.5,0)).toBe(false);
    expect(r.spriteVisible(3,0,0,6,1,.5,.5,0)).toBe(true);
    expect(r.spriteVisible(3,0,0,1,6,.5,.5,Math.PI/2)).toBe(true);
    expect(r.spriteVisible(3,0,0,3,1,1,.5,0)).toBe(true);
    expect(r.spriteVisible(0,0,3,1,1,.5,.5,0)).toBe(false);
    r.render(mat4(),[0,0,0],[0,0,1],[0,1,0],[1,0,0],scene);
    expect(r.spriteVisible(0,0,3,6,1,.5,.5,0)).toBe(true);
    r.spriteCulling=false;expect(r.spriteVisible(500,500,500,1,1,.5,.5,0)).toBe(true);
  });
  it('keeps each co-op camera’s facing cache stable across resolution changes',()=>{
    const {r}=renderer(),emit=vi.fn();r.characters={emit} as any;
    const scene={sunDir:[0,1,0],sunCol:[1,1,1],skyCol:[1,1,1],groundCol:[0,0,0],fogCol:[0,0,0],fogDensity:0,fogHeight:1};
    for(const x of [320,640,960])r.render(mat4(),[0,0,0],[1,0,0],[0,1,0],[0,0,1],scene,{id:'player-two',x,y:0,w:x,h:360});
    expect(emit.mock.calls.map(c=>c[3])).toEqual(['player-two','player-two','player-two']);
  });
  it('submits ordered actor layers in groups of four resident atlases', () => {
    const { r, gl, calls } = renderer();
    const scene = { sunDir: [0, 1, 0], sunCol: [1, 1, 1], skyCol: [1, 1, 1], groundCol: [0, 0, 0], fogCol: [0, 0, 0], fogDensity: 0, fogHeight: 1 };
    const [a, b, c, d, e] = Array.from({ length: 5 }, () => gl.createTexture()!);
    const layers = [a, b, a, c, d, b, e, b, e];
    r.beginSprites();
    layers.forEach((tex, i) => r.sprite(tex, i, 0, 0, 1, 1, 0, 0, 1, 1, 1, 1, 1, 1, 0, 1));
    calls.bufferSubData = [];
    calls.bindTexture = [];
    r.render(mat4(), [0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], scene);

    expect(calls.drawArraysInstanced.map(call => call[3])).toEqual([6, 3]);
    expect(calls.bindTexture.map(call => call[1])).toEqual([a, b, c, d, e, b]);
    const packed = calls.bufferSubData[0][2] as Float32Array;
    const expectedSlots = [0, 1, 0, 2, 3, 1, 0, 1, 0];
    expect(layers.map((_, i) => packed[i * r.sprites.stride])).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(layers.map((_, i) => packed[i * r.sprites.stride + 18])).toEqual(expectedSlots);
  });
  it('batches adjacent spell atlases in the exact transparent order of each camera', () => {
    const { r, gl, calls } = renderer();
    const scene = { sunDir: [0, 1, 0], sunCol: [1, 1, 1], skyCol: [1, 1, 1], groundCol: [0, 0, 0], fogCol: [0, 0, 0], fogDensity: 0, fogHeight: 1 };
    const a = gl.createTexture()!, b = gl.createTexture()!;
    const textures = [a, b, a, a, b, a];
    const depths = [5, 3, 7, 5, 1, 2];
    r.beginSpells();
    textures.forEach((texture, i) => r.spellSprite(texture, i + 1, 0, depths[i], 1, [0, 0, 1, 1], .6));

    function pass(forward: number[], order: number[], batchTextures: WebGLTexture[], counts: number[]) {
      calls.drawArraysInstanced = [];
      calls.bindTexture = [];
      calls.bufferSubData = [];
      r.render(mat4(), [0, 0, 0], [1, 0, 0], [0, 1, 0], forward, scene);
      expect(calls.bindTexture.map(call => call[1])).toEqual(batchTextures);
      expect(calls.drawArraysInstanced.map(call => call[3])).toEqual(counts);
      expect(calls.bufferSubData).toHaveLength(1);
      const [, , packed, , length] = calls.bufferSubData[0];
      expect(length).toBe(6 * r.spellSprites.stride);
      expect(order.map((_, i) => packed[i * r.spellSprites.stride])).toEqual(order);
    }

    pass([0, 0, 1], [3, 1, 4, 2, 6, 5], [a, b, a, b], [3, 1, 1, 1]);
    pass([1, 0, 0], [6, 5, 4, 3, 2, 1], [a, b, a, b, a], [1, 1, 2, 1, 1]);
    pass([0, 0, 1], [3, 1, 4, 2, 6, 5], [a, b, a, b], [3, 1, 1, 1]);
  });
});
