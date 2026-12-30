import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const base = process.argv[2] ?? 'http://127.0.0.1:4180/';
const output = 'screenshots/silver-coins'; mkdirSync(output, { recursive: true });
const browser = await chromium.launch({channel: 'msedge', args: ['--use-angle=swiftshader','--enable-webgl','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const errors = [];
let activePage;
const check = (name, value) => { assert.ok(value, name); console.log(`PASS ${name}`); };
try {
  for (const mode of ['horde','campaign']) {
    const context = await browser.newContext({viewport:{width:1280,height:720}});
    const page = await context.newPage(); activePage=page; page.setDefaultTimeout(30000); page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(() => {
      const makePad=index=>({id:'Xbox Wireless Controller (STANDARD GAMEPAD)',index,connected:true,mapping:'standard',timestamp:0,axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,touched:false,value:0}))});
      const first=makePad(0),second=makePad(1);
      window.__coinPad={on:false,set(value,button=0){second.buttons[button]={pressed:!!value,touched:!!value,value};}};
      navigator.getGamepads=()=>[first,window.__coinPad.on?second:null,null,null];
    });
    if(mode==='horde') await page.goto(`${base}?autoplay&god&rs=.5`);
    else {
      await page.goto(`${base}?nointro&rs=.5`); await page.waitForSelector('#title-menu'); await page.keyboard.press('Enter');
      await page.click('#main-menu [data-id=new-game]'); await page.click('#new-game-menu [data-id=slot-0]');
      await page.click('#mode-menu [data-id=campaign]'); await page.locator('.campaign-map .bh-row').first().click();
      await page.click('#campaign-mission-start [data-id="beginning"]');
    }
    await page.waitForFunction(()=>window.__game?.sprites?.ready && window.__game.sprites.draws.length>0,{},{timeout:120000});
    await page.evaluate(()=>{const g=window.__game;g.sim.opts.godMode=true;g.sim.phaseT=3600;g.sim.guideVisible=false;g.hud.settings.damageNumbers=false;});
    const earn=async (companion=-1)=>page.evaluate(slot=>{
      const g=window.__game,s=g.sim,t=s.playerTf,hero=slot>=0?g.coop.hero:s.player.hero;
      g.hud.silverCoins.clear();
      const e=s.spawnEnemy('hooded_servant',t.x+Math.sin(g.cam.yaw)*3,t.z+Math.cos(g.cam.yaw)*3);s.world.flush();
      const before=s.silverEarned[hero]??0;
      if(slot>=0)s.damageEnemy(e,100000,{source:'melee',hero,companion:slot,profileId:s.companions[slot].rewardProfile,ignoreBlock:true});
      else s.killEnemy(e,'melee','light');
      s.killEnemy(e,'melee','light');
      return {hero,amount:(s.silverEarned[hero]??0)-before,slot};
    },companion);
    const reward=await earn();
    await page.waitForFunction(()=>Number(document.querySelector('#hud').dataset.silverCoins)>0);
    const state=await page.evaluate(()=>{const g=window.__game,b=g.hud.silverCoins.bursts[0];return {hero:b.hero,amount:b.amount,y:b.y,ground:g.sim.playerTf.y,presentation:g.hud.cv.dataset.presentation,views:g.hud.silverViews.length};});
    check(`${mode}: visible spinning coins, correct hero/amount/altitude despite damage numbers disabled`,reward.amount>0&&state.amount===reward.amount&&state.hero===reward.hero&&Math.abs(state.y-state.ground)<.1&&state.views===1);
    await page.evaluate(()=>window.__game.pause()); await page.waitForSelector('#pause-menu');
    const age=await page.evaluate(()=>window.__game.hud.silverCoins.bursts[0].age); await page.waitForTimeout(200);
    check(`${mode}: pause freezes coin age`,await page.evaluate(a=>window.__game.hud.silverCoins.bursts[0].age===a,age));
    // Remove the modal only for a clear frozen visual proof; production pause
    // ownership, input and drawing continue to run unchanged in this context.
    await page.locator('#pause-menu').evaluate(el=>el.style.visibility='hidden');
    await page.screenshot({path:`${output}/${mode}.png`});
    await page.locator('#pause-menu').evaluate(el=>el.style.visibility=''); await page.keyboard.press('Backspace');
    await page.waitForFunction(()=>!window.__game.paused);
    await page.waitForFunction(()=>window.__game.hud.silverCoins.bursts.length===0);
    check(`${mode}: coin expiry does not award currency again`,await page.evaluate(r=>window.__game.sim.silverEarned[r.hero]===r.amount,reward));
    if(mode==='horde') {
      console.log('CHECK real second-controller join');
      const release=async()=>{await page.evaluate(()=>window.__coinPad.set(0));await page.evaluate(async()=>{for(let i=0;i<3;i++)await new Promise(requestAnimationFrame);});};
      await page.evaluate(()=>{window.__coinPad.on=true;window.__coinPad.set(1);}); await page.waitForSelector('.coop-picker');
      await release();
      await page.evaluate(()=>window.__coinPad.set(1)); await page.waitForFunction(()=>document.querySelector('.coop-picker h2')?.textContent.includes('CHARACTER'));
      await release();
      await page.evaluate(()=>window.__coinPad.set(1));
      await page.waitForFunction(()=>window.__game.coop||document.querySelector('.coop-picker h2')?.textContent.includes('FIRST HORDE RUN'));
      if (await page.locator('.coop-picker h2').filter({hasText:'FIRST HORDE RUN'}).isVisible()) {
        await release(); await page.evaluate(()=>window.__coinPad.set(1)); await page.getByRole('heading',{name:'CONFIRM STANDARD HORDE'}).waitFor();
        await release(); await page.evaluate(()=>window.__coinPad.set(1,13)); await page.getByText('▶ Confirm Standard Horde and join').waitFor();
        await page.evaluate(()=>{window.__coinPad.set(0,13);window.__coinPad.set(1);});
      }
      await page.waitForFunction(()=>!!window.__game.coop); await page.evaluate(()=>window.__coinPad.set(0));
      console.log('CHECK joined controller reward');
      const slot=await page.evaluate(()=>window.__game.coop.slot), second=await earn(slot);
      await page.waitForFunction(()=>window.__game.hud.silverViews.length===2&&Number(document.querySelector('#hud').dataset.silverCoins)>0);
      const split=await page.evaluate(()=>{const g=window.__game,b=g.hud.silverCoins.bursts[0];return {profile:b.profileId,owner:g.coop.companion.rewardProfile,amount:b.amount,hero:b.hero,views:g.hud.silverViews.map(v=>({x:v.x,width:v.width,profile:v.profileId})),age:b.age};});
      check('co-op: real P2 reward token, exact amount and two clipped camera views',split.profile===split.owner&&split.amount===second.amount&&split.hero===second.hero&&split.views[0].x===0&&split.views[1].x===split.views[0].width);
      await page.evaluate(()=>window.__game.pause()); await page.waitForSelector('#pause-menu'); await page.locator('#pause-menu').evaluate(el=>el.style.visibility='hidden');
      await page.screenshot({path:`${output}/coop.png`});
    } else {
      await page.evaluate(()=>{
        const g=window.__game,s=g.sim,p=g.progression.profile(g.progression.report().characters[0].profileId);window.__coinProfile=p;
        Object.assign(s.playerTf,{x:7,px:7,z:3,pz:3,vx:0,vz:0});
        p.stash.push({uid:'qa-coin-sale',name:'QA Silver Sale',owner:s.player.hero,slot:'body',rarity:'common',ilvl:1,level:0,affixes:[],rerolls:0});
        window.__coinBefore={silver:p.heroes[s.player.hero].silver,gold:p.silver};g.hud.silverCoins.clear();
      });
      await page.keyboard.press('i'); await page.waitForSelector('#character-inventory');
      await page.getByText(/^Sell QA Silver Sale/).click();
      check('shop: saved positive sale displays an exact Silver receipt, not Gold',await page.evaluate(()=>{const g=window.__game,p=window.__coinProfile,b=g.hud.silverCoins.bursts[0];return b&&b.amount===p.heroes[g.sim.player.hero].silver-window.__coinBefore.silver&&p.silver===window.__coinBefore.gold;}));
      await page.keyboard.press('Backspace'); await page.waitForFunction(()=>!window.__game.paused&&Number(document.querySelector('#hud').dataset.silverCoins)>0);
      await page.screenshot({path:`${output}/shop-sale.png`});
    }
    check(`${mode}: clean WebGL`,await page.evaluate(()=>window.__game.renderer.gl.getError()===0));
    await context.close();
  }
  check('no runtime errors',errors.length===0);
} catch(error) {
  if(activePage&&!activePage.isClosed()) {
    console.error(await activePage.evaluate(()=>({menus:[...document.querySelectorAll('.coop-picker h2,#pause-menu,#character-inventory')].map(e=>e.textContent?.slice(0,200)),paused:window.__game?.paused,coop:!!window.__game?.coop,coins:window.__game?.hud.silverCoins.bursts,drawn:document.querySelector('#hud')?.dataset.silverCoins})));
    await activePage.screenshot({path:`${output}/failure.png`});
  }
  throw error;
} finally {await browser.close();}
