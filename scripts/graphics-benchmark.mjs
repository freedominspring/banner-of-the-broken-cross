// Repeatable, warmed, stationary real-WebGL audit. Software GPU numbers are
// comparative diagnostics, not a prediction of the player's hardware FPS.
import { chromium } from 'playwright';
const base = process.argv[2] ?? 'http://127.0.0.1:4173/';
const legacy=process.argv.includes('--legacy-settings');
const browser = await chromium.launch({channel:'msedge',args:['--use-angle=swiftshader','--enable-webgl','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
try {
  for (const mode of ['horde','campaign']) {
    const context = await browser.newContext({viewport:{width:1280,height:720}});
    const page = await context.newPage(); page.setDefaultTimeout(120000);
    await page.addInitScript(legacy=>{localStorage.setItem('barbelo.display.v1','windowed');if(legacy)localStorage.setItem('barbelo.options.v1',JSON.stringify({fx:{particles:1},graphics:{resolution:'native',renderScale:1,spriteQuality:'smooth',sceneryDetail:'high',lights:16,frameLimit:0}}));},legacy);
    const errors=[]; page.on('pageerror',e=>errors.push(e.message));
    await page.goto(`${base}?nointro&seed=7${legacy?'&rs=.5':''}${mode==='horde'?'&autoplay&god':''}`);
    if(mode==='campaign') {
      await page.waitForSelector('#title-menu'); await page.keyboard.press('Enter');
      await page.click('#main-menu [data-id=new-game]'); await page.click('#new-game-menu [data-id=slot-0]');
      await page.click('#mode-menu [data-id=campaign]'); await page.locator('.campaign-map .bh-row').first().click();
      await page.click('#campaign-mission-start [data-id="beginning"]');
    }
    await page.waitForFunction(()=>window.__game?.sprites.ready && window.__game.sprites.draws.length>0);
    await page.evaluate(()=>{window.__game.pause(); document.querySelector('#pause-menu').style.visibility='hidden';});
    const result=await page.evaluate(async()=>{
      const g=window.__game,r=g.renderer,gl=r.gl;
      let counters={draws:0,vertices:0,lookups:0,uploadBytes:0};
      for(const name of ['drawArrays','drawArraysInstanced','getUniformLocation','bufferSubData']) {
        const original=gl[name].bind(gl);
        gl[name]=(...args)=>{
          if(name.startsWith('drawArrays')) {counters.draws++;counters.vertices+=args[2]*(name==='drawArraysInstanced'?args[3]:1);}
          if(name==='getUniformLocation')counters.lookups++;
          if(name==='bufferSubData')counters.uploadBytes+=(args[4]??args[2].length)*args[2].BYTES_PER_ELEMENT;
          return original(...args);
        };
      }
      const samples=[];let last=0;const original=r.render.bind(r);
      r.render=(...args)=>{const now=performance.now();counters={draws:0,vertices:0,lookups:0,uploadBytes:0};original(...args);
        samples.push({...counters,submitMs:performance.now()-now,frameMs:last?now-last:0});last=now;};
      while(samples.length<65)await new Promise(requestAnimationFrame);
      r.render=original;const measured=samples.slice(20,65);
      const avg=k=>measured.reduce((n,s)=>n+s[k],0)/measured.length;
      return {version:window.__barbelo.version,resolution:[r.w,r.h],actors:g.sprites.draws.length,
        samples:measured.length,frameMs:avg('frameMs'),submitMs:avg('submitMs'),draws:avg('draws'),vertices:avg('vertices'),uniformLookups:avg('lookups'),uploadBytes:avg('uploadBytes'),glError:gl.getError()};
    });
    console.log(JSON.stringify({mode,preset:legacy?'legacy-quality-50-percent':'lowest-default',...result,errors}));await context.close();
  }
}finally{await browser.close();}
