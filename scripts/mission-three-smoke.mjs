// GPU/real-menu smoke, complementing the unit route completed on foot.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdirSync,writeFileSync} from 'node:fs';
const url=process.argv[2]??'http://127.0.0.1:5178/',out='screenshots/wip/mission-three';
mkdirSync(out,{recursive:true});
const browser=await chromium.launch({channel:process.platform==='win32'?'msedge':undefined,args:['--use-angle=swiftshader','--enable-webgl','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const report={checks:[],cells:[],errors:[]};
try {
 const page=await browser.newPage({viewport:{width:1280,height:720}});page.setDefaultTimeout(180000);
 page.on('pageerror',e=>report.errors.push(e.message));
 await page.goto(url+'?nointro');
 await page.waitForSelector('#title-menu');await page.keyboard.press('Enter');
 await page.click('[data-id="new-game"]');await page.click('[data-id="slot-0"]');await page.waitForSelector('#mode-menu');
 assert.equal(await page.locator('[data-id="exploration-rpg"]').isDisabled(),true);
 report.checks.push('Exploration RPG Coming soon is disabled');
 await page.evaluate(()=>{
  const p=JSON.parse(localStorage.getItem('barbelo.profile'));p.campaign.completed=[1,2];p.heroes.natalie.silver=892;p.silver=317;
  const slots=JSON.parse(localStorage.getItem('barbelo.save-slots.v1'));slots.profiles[slots.active]=p;
  localStorage.setItem('barbelo.profile',JSON.stringify(p));localStorage.setItem('barbelo.save-slots.v1',JSON.stringify(slots));
 });
 await page.reload();await page.waitForSelector('#title-menu');await page.keyboard.press('Enter');
 await page.click('[data-id="load-game"]');await page.click('[data-id="slot-0"]');await page.click('[data-id="campaign"]');
 // Campaign rows are the existing MenuPanel div controls, not HTML buttons.
 // Check their actual disabled state and rejected activation, not isDisabled().
 await page.waitForSelector('#campaign-map');assert.equal((await page.locator('[data-id="mission-3"]').getAttribute('class')).includes('disabled'),false);
 assert.equal((await page.locator('[data-id="mission-4"]').getAttribute('class')).includes('disabled'),true);
 await page.locator('[data-id="mission-4"]').click({force:true});
 assert.equal(await page.locator('#campaign-map').count(),1);assert.equal(await page.locator('#campaign-mission-start').count(),0);
 await page.click('[data-id="mission-3"]');await page.click('[data-id="beginning"]');
 await page.waitForFunction(()=>window.__game?.sprites.ready&&window.__game.sprites.draws.length&&window.__game.sim.missionId===3);
 const initial=await page.evaluate(()=>{const g=window.__game,p=g.sim.rewards.profile;return{hero:g.sim.player.hero,cell:g.renderedCell,gold:p.silver,hordeSilver:p.heroes.natalie.silver,campaignSilver:p.inventory.campaign.natalie.silver,companions:g.sim.companions.length};});
 assert.deepEqual(initial,{hero:'natalie',cell:'m3-ship-upper',gold:317,hordeSilver:892,campaignSilver:0,companions:0});
 report.checks.push('Real Mission Three starts Natalie on the Storm ship, without Horde currency or a companion');
 // Unit tests verify ordinary route movement/fights/full script. Here load each
 // authored scene through its same runtime method to audit all GPU environments.
 for(let scene=0;scene<16;scene++) {
  await page.evaluate(scene=>{const g=window.__game;g.sim.setScene(scene,false);g.sim.hitstop=0;},scene);
  await page.waitForFunction(()=>window.__game.renderedCell===window.__game.sim.arena.campaignCell&&window.__game.scene.library===false);
  await page.waitForFunction(()=>{const curtain=[...document.querySelector('#hud-root').children].find(e=>getComputedStyle(e).zIndex==='8');return curtain&&getComputedStyle(curtain).opacity==='0';});
  await page.waitForTimeout(850);
  const state=await page.evaluate(()=>{
   const g=window.__game,s=g.sim,draws=g.sprites.draws,player=draws.find(d=>!d.jointTo&&d.e===s.player.e)||draws.find(d=>!d.jointTo&&d.id===(s.storyScene.playerModel??s.player.hero));
   const actors=s.storyActors.filter(a=>!a.hidden&&a.id!=='lothen');
   return{index:s.storySceneIndex,cell:g.renderedCell,hero:s.player.hero,world:g.renderer.worldCount,roster:[...g.sprites.chars.keys()].filter(k=>!k.includes('@')).length,
    player:player?.id,unarmed:player?.options?.unarmed,missing:actors.filter(a=>!draws.some(d=>d.id===(a.sprite??a.id))).map(a=>a.id),
    actors:actors.map(a=>({id:a.id,anim:a.anim,y:a.y,ground:s.arena.terrainHeight(a.x,a.z)})),errors:g.sprites.errors,
    foot:s.playerTf.y,ground:s.arena.terrainHeight(s.playerTf.x,s.playerTf.z)};
  });
  assert.equal(state.index,scene);assert.equal(state.roster,91);assert.ok(state.world>0);
  assert.deepEqual(state.missing,[]);assert.deepEqual(state.errors,[]);assert.ok(state.player);assert.ok(Math.abs(state.foot-state.ground)<.1);
  for(const actor of state.actors)assert.ok(Number.isFinite(actor.y)&&Math.abs(actor.y-actor.ground)<.15,JSON.stringify(actor));
  report.cells.push(state);await page.screenshot({path:out+'/scene-'+String(scene).padStart(2,'0')+'.png'});
 }
 await page.evaluate(()=>window.__game.sim.setScene(1,false));await page.waitForTimeout(800);
 assert.ok(await page.evaluate(()=>window.__game.sprites.draws.some(d=>d.id==='shipwrecked_soul')));
 report.checks.push('All sixteen stages / fourteen independent cells render with grounded custom scheduled cast');
 // A partial attempt must offer real Continue, not force a fresh start.
 await page.evaluate(()=>{const g=window.__game;g.sim.saveCheckpoint();g.stop();});
 await page.goto(url+'?nointro');await page.waitForSelector('#title-menu');await page.keyboard.press('Enter');
 await page.click('[data-id="load-game"]');await page.click('[data-id="slot-0"]');await page.click('[data-id="campaign"]');await page.click('[data-id="mission-3"]');
 assert.equal((await page.locator('[data-id="continue"]').getAttribute('class')).includes('disabled'),false);
 await page.click('[data-id="continue"]');await page.waitForFunction(()=>window.__game?.sprites.ready&&window.__game.sim.storySceneIndex===1);
 report.checks.push('Mission Three Continue restores its actual partial scene');
 assert.deepEqual(report.errors,[]);writeFileSync(out+'/smoke.json',JSON.stringify(report,null,2));
 console.log('Mission Three GPU/menu smoke: '+report.checks.length+' checks; 16 stages rendered; no frontend errors.');
}finally{await browser.close();}
