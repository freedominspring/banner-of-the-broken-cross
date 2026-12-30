// Real WebGL/UI verification with disposable browser storage, never real saves.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {chromium} from 'playwright';
const base=process.argv[2] ?? 'http://127.0.0.1:4185/';
const version=JSON.parse(readFileSync('package.json','utf8')).version;
mkdirSync('screenshots/graphics',{recursive:true});
const browser=await chromium.launch({channel:'msedge',args:['--use-angle=swiftshader','--enable-webgl','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const errors=[],checks=[],budgets=[];
const pass=(label,value=true)=>{assert.ok(value,label);checks.push(label);console.log('PASS '+label);};
const budget=()=>{
  const active=window.__hub ?? window.__game,lib=active.sprites,images=new Map();
  for(const c of [...lib.chars.values(),...lib.attachments.values()])for(const s of c.anims.values())for(const img of [s.img,s.recolorMask])if(img)images.set(img.currentSrc || img.src,[img.naturalWidth,img.naturalHeight]);
  return {resolution:lib.resolution,identities:[...lib.chars.keys()].filter(id=>!id.includes('@')).length,images:images.size,
    decodedBytes:[...images.values()].reduce((n,[w,h])=>n+w*h*4,0),errors:lib.errors,
    draws:lib.draws.length,glError:active.renderer.gl.getError(),sources:[...images.keys()]};
};
try {
  for(const mode of ['archive','horde','campaign']){
    const context=await browser.newContext({viewport:{width:1280,height:720}}),page=await context.newPage();
    page.setDefaultTimeout(120000);page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>{localStorage.clear();localStorage.setItem('barbelo.display.v1','windowed');});
    await page.goto(`${base}?nointro&seed=7${mode==='archive'?'&hub&rs=.5':mode==='horde'?'&autoplay&god':''}`);
    if(mode==='campaign'){
      await page.waitForSelector('#title-menu');await page.keyboard.press('Enter');
      await page.click('#main-menu [data-id=new-game]');await page.click('#new-game-menu [data-id=slot-0]');
      await page.click('#mode-menu [data-id=campaign]');await page.locator('.campaign-map .bh-row').first().click();
      await page.click('#campaign-mission-start [data-id=beginning]');
    }
    await page.waitForFunction(()=>{const g=window.__hub ?? window.__game;return g?.sprites.ready&&g.sprites.draws.length>0;});
    const low=await page.evaluate(budget);budgets.push({mode,...low,sources:undefined});
    pass(`${mode}: actual quarter-resolution sprites are the default`,low.resolution==='lowest'&&low.sources.every(src=>src.includes('/resolution/lowest/')));
    pass(`${mode}: expected roster and equipment draw without errors`,low.identities===(mode==='archive'?13:91)&&low.draws>0&&low.glError===0&&low.errors.length===0);
    await page.screenshot({path:`screenshots/graphics/v${version}-${mode}-sprites-lowest.png`});
    if(mode==='archive'){
      await page.keyboard.press('KeyP');await page.click('#hub-menu [data-label=Settings]');await page.waitForSelector('#settings-menu');
      const row=page.locator('#settings-menu [data-label="Sprite resolution"]');
      pass('Independent sprite resolution and filtering controls are accessible',await row.count()===1&&await page.locator('#settings-menu [data-label="Sprite filtering"]').count()===1);
      const before=await page.evaluate(()=>window.__hub.sprites.draws.map(d=>[d.entity,d.id,d.anim,d.frame]));
      for(const resolution of ['low','original','lowest']){
        await row.click();await page.waitForFunction(level=>window.__hub.sprites.resolution===level,resolution);
        const current=await page.evaluate(budget);
        pass(`Archive: ${resolution} source images load and selected detail persists`,current.resolution===resolution&&await page.evaluate(level=>JSON.parse(localStorage.getItem('barbelo.options.v1')).graphics.spriteResolution===level,resolution));
        pass(`Archive: ${resolution} live switching retains exact animation identities`,await page.evaluate(b=>JSON.stringify(window.__hub.sprites.draws.map(d=>[d.entity,d.id,d.anim,d.frame]))===JSON.stringify(b),before));
        if(resolution==='original'){
          pass('Lowest has at least 90% fewer decoded sprite pixels than Original',low.decodedBytes<current.decodedBytes*.1);
          budgets.push({mode:'archive-original',...current,sources:undefined});
          await page.screenshot({path:`screenshots/graphics/v${version}-archive-sprites-original.png`});
        }
      }
      await page.keyboard.press('Backspace');await page.keyboard.press('Backspace');
      await page.keyboard.down('KeyW');await page.waitForTimeout(300);await page.keyboard.up('KeyW');
      const movement=await page.evaluate(()=>{const g=window.__hub,d=g.sprites.draws.find(d=>d.entity===0);return {pose:d.motionPose,gl:g.renderer.gl.getError(),count:g.sprites.draws.length};});
      pass('Movement keeps registered bodies/equipment visible with bounded lean',movement.count>0&&movement.gl===0&&Math.hypot(movement.pose.leanX,movement.pose.leanZ)<=Math.PI/60+1e-6);
    }
    await context.close();
  }
  pass('No frontend errors during source-resolution changes',errors.length===0);
  const report={version,checks,errors,budgets};writeFileSync(`screenshots/graphics/v${version}-sprite-resolution-report.json`,JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report,null,2));
}finally{await browser.close();}
