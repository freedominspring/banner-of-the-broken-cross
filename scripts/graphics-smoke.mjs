import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
const base=process.argv[2]??'http://127.0.0.1:4180/';
mkdirSync('screenshots/graphics',{recursive:true});
const browser=await chromium.launch({channel:'msedge',args:['--use-angle=swiftshader','--enable-webgl','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const errors=[];const check=(name,value)=>{assert.ok(value,name);console.log('PASS '+name);};
try {
  for(const mode of ['horde','campaign']) {
    const context=await browser.newContext({viewport:{width:1280,height:720}}),page=await context.newPage();page.setDefaultTimeout(120000);page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>{localStorage.setItem('barbelo.display.v1','windowed');if(!localStorage.getItem('barbelo.options.v1'))localStorage.setItem('barbelo.options.v1',JSON.stringify({fx:{particles:1},graphics:{resolution:'native',renderScale:.5,spriteQuality:'smooth',lights:16,frameLimit:0}}));
      const pad=index=>({id:'Xbox Wireless Controller',index,connected:true,mapping:'standard',axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,touched:false,value:0}))});
      const first=pad(0),second=pad(1);window.__graphicsPad={first,second,on:false};navigator.getGamepads=()=>[first,window.__graphicsPad.on?second:null,null,null];
    });
    await page.goto(`${base}?nointro&seed=7${mode==='horde'?'&autoplay&god':''}`);
    if(mode==='campaign') {
      await page.waitForSelector('#title-menu');await page.keyboard.press('Enter');
      await page.click('#main-menu [data-id=new-game]');await page.click('#new-game-menu [data-id=slot-0]');
      await page.click('#mode-menu [data-id=campaign]');await page.locator('.campaign-map .bh-row').first().click();
      await page.click('#campaign-mission-start [data-id="beginning"]');
    }
    await page.waitForFunction(()=>window.__game?.sprites.ready&&window.__game.sprites.draws.length>0);
    await page.evaluate(()=>window.__game.pause());await page.click('#pause-menu [data-label=Settings]');await page.waitForSelector('#settings-menu');
    check(`${mode}: graphics tab and single menu ownership`,await page.locator('#settings-menu [data-tab=Graphics]').count()===1&&await page.locator('.menu').count()===1);
    const row=label=>page.locator(`#settings-menu [data-label="${label}"]`);
    check(`${mode}: no recording-software references in game settings`,!/\bOBS\b/i.test(await page.locator('#settings-menu').innerText()));
    await row('Render resolution').click(); // native -> 960x540 at 50%
    check(`${mode}: resolution applied live with sharp HUD`,await page.evaluate(()=>{const r=window.__game.renderer;return r.w===480&&r.h===270&&document.querySelector('#hud').width===1280;}));
    for(const expected of ['high','pixel','smooth']) {await row('Sprite filtering').click();check(`${mode}: ${expected} sprite filtering`,await page.evaluate(value=>{
      const r=window.__game.renderer,gl=r.gl,s=window.__game.sprites.draws.find(d=>!d.jointTo).sheet;gl.bindTexture(gl.TEXTURE_2D,s.tex);
      return r.graphics.spriteQuality===value&&gl.getTexParameter(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER)===(value==='pixel'?gl.NEAREST:gl.LINEAR);
    },expected));}
    await row('Show FPS').click();check(`${mode}: FPS enabled`,await page.evaluate(()=>window.__game.hud.debug));
    await row('Graphics preset').click();check(`${mode}: lowest preset is live and saved`,await page.evaluate(()=>{const r=window.__game.renderer,s=JSON.parse(localStorage.getItem('barbelo.options.v1'));return r.w===480&&r.h===270&&r.graphics.frameLimit===30&&r.graphics.sceneryDetail==='low'&&s.fx.particles===0;}));
    await row('Graphics preset').click();check(`${mode}: performance preset is live and saved`,await page.evaluate(()=>{const r=window.__game.renderer,s=JSON.parse(localStorage.getItem('barbelo.options.v1'));return r.graphics.lights===4&&r.graphics.renderScale===.65&&s.graphics.lights===4&&window.__game.fx.settings.particles===.5;}));
    await page.setViewportSize({width:1000,height:1000});await page.waitForFunction(()=>window.__game.renderer.w===650&&window.__game.renderer.h===650&&document.querySelector('#hud').width===1000);
    check(`${mode}: square-window resize preserves aspect and sharp HUD`,true);await page.setViewportSize({width:1280,height:720});
    const identity=await page.evaluate(()=>window.__game.sprites.draws.map(d=>[d.id,d.anim,d.frame]));
    for(let n=0;n<3;n++)await row('Graphics preset').click();check(`${mode}: quality controls never replace body/animation identities`,await page.evaluate(before=>JSON.stringify(window.__game.sprites.draws.map(d=>[d.id,d.anim,d.frame]))===JSON.stringify(before),identity));
    await row('Reset graphics').click();await row('Render scale').click(); // wrap 100 -> 105; use lower value by keyboard
    await page.keyboard.press('ArrowLeft');await row('Render scale').hover();
    for(let n=0;n<10;n++)await page.keyboard.press('ArrowLeft');
    await row('Toggle fullscreen').click();await page.waitForFunction(()=>!!document.fullscreenElement);
    check(`${mode}: browser fullscreen entered`,await page.evaluate(()=>!!document.fullscreenElement));
    await row('Toggle fullscreen').click();await page.waitForFunction(()=>!document.fullscreenElement);
    check(`${mode}: fullscreen exits without duplicate menus`,await page.locator('.menu').count()===1);
    await page.screenshot({path:`screenshots/graphics/${mode}-menu.png`});
    await context.close();
  }
  // Compare the exact same scene, camera, draw records and simulation instant.
  const context=await browser.newContext({viewport:{width:1280,height:720}}),page=await context.newPage();page.setDefaultTimeout(120000);page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`${base}?autoplay&god&seed=7&rs=.25`);await page.waitForFunction(()=>window.__game?.sprites.ready&&window.__game.sprites.draws.length>0);
  await page.evaluate(()=>{window.__game.pause();document.querySelector('#pause-menu').style.visibility='hidden';});
  for(const yaw of [0,Math.PI/2,Math.PI,-Math.PI/2]) {
    await page.evaluate(yaw=>window.__game.cam.yaw=yaw,yaw);await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const result=await page.evaluate(()=>{
      const g=window.__game,r=g.renderer,gl=r.gl,c=g.cam,draw=()=>r.render(c.vp,c.eye,c.right,c.up,c.fwd,g.scene);
      r.worldCulling=false;r.spriteCulling=false;draw();const full=new Uint8Array(r.w*r.h*4);gl.readPixels(0,0,r.w,r.h,gl.RGBA,gl.UNSIGNED_BYTE,full);
      r.worldCulling=true;r.spriteCulling=true;draw();const culled=new Uint8Array(full.length);gl.readPixels(0,0,r.w,r.h,gl.RGBA,gl.UNSIGNED_BYTE,culled);
      let differences=0;for(let i=0;i<full.length;i++)if(full[i]!==culled[i])differences++;
      return {differences,visible:r.stats.worldVertices,total:r.stats.worldTotal,error:gl.getError()};
    });
    check(`culling pixel-identical at yaw ${yaw.toFixed(2)}`,result.differences===0&&result.visible<result.total&&result.error===0);console.log(result);
  }
  await page.screenshot({path:'screenshots/graphics/horde-world.png'});await context.close();check('no runtime errors',errors.length===0);
}finally{await browser.close();}
