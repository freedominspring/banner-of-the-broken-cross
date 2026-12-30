import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'node:fs';
const url=process.argv[2]??'http://127.0.0.1:5175/';
// Local canonical roster only; the browser must not fetch archived models.
const preservedSpriteIds=Object.keys(JSON.parse(readFileSync(new URL('../assets/models/manifest.json',import.meta.url),'utf8')).characters);
if(preservedSpriteIds.length!==90||preservedSpriteIds.includes('shipwrecked_soul'))throw Error('Expected the preserved 90-identity character roster');
const requiredSpriteIds=[...preservedSpriteIds.filter(id=>id!=='leviathan'),'shipwrecked_soul'].sort();
const firearmMeshes=new Set(Object.values(JSON.parse(readFileSync(new URL('../src/game/data/firearm-models.json',import.meta.url),'utf8'))));
mkdirSync('screenshots/wip',{recursive:true});
const browser=await chromium.launch({headless:true,channel:process.platform==='win32'?'msedge':undefined,args:['--use-angle=swiftshader','--enable-webgl','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
try {
 const page=await browser.newPage({viewport:{width:1280,height:720}}), errors=[];page.on('pageerror',e=>errors.push(e.message));
 const modelRequests=[];page.on('request',request=>{
   const name=new URL(request.url()).pathname.match(/\/models\/([^/]+)$/)?.[1];
   if(name&&/(\.b3d$|^(?:art-)?manifest\.json$|^clips.*\.json$|^character-materials\.)/i.test(name)&&!firearmMeshes.has(name)) modelRequests.push(request.url());
 });
 async function checkSprites() {
   // Production probes: __game.sprites and sprites.draws; check actual
   // decoded images/GPU textures and emitted directional sprite batches.
   const state=await page.evaluate(required=>{
     const g=window.__game,sprites=g.sprites,gl=g.renderer.gl;
     const sheetReady=sheet=>sheet?.img instanceof HTMLImageElement&&sheet.img.complete&&sheet.img.naturalWidth>0&&sheet.img.naturalHeight>0;
     const missing=required.filter(id=>!sprites.has(id));
     const invalid=required.filter(id=>{const character=sprites.chars.get(id);return !character||character.id!==id||character.procedural!==false||!character.anims.size||[...character.anims.values()].some(sheet=>!sheetReady(sheet));});
     const draws=sprites.draws.filter(draw=>sprites.chars.has(draw.id)),drawn=new Set(draws.map(draw=>draw.id.split('@')[0]));
     return{ready:sprites.ready,manifestLoaded:sprites.manifestLoaded,errors:sprites.errors,characters:[...sprites.chars.keys()].filter(id=>!id.includes('@')).length,missing,invalid,
       missingActors:g.sim.storyActors.filter(actor=>!sprites.has(actor.sprite??actor.id)).map(actor=>actor.id),
       undrawnActors:g.sim.storyActors.filter(actor=>!actor.hidden&&!drawn.has(actor.sprite??actor.id)).map(actor=>actor.id),
       draws:draws.length,batches:g.renderer.sprites.count,rendererBound:g.renderer.characters===sprites,
       invalidDraws:draws.filter(draw=>!sheetReady(draw.sheet)||!gl.isTexture(draw.sheet.tex)||!Number.isInteger(draw.frame)||draw.frame<0||draw.frame>=draw.sheet.frames||!draw.directions.size).map(draw=>draw.id),
       playerDrawn:drawn.has(g.sim.storyScene.playerModel??g.sim.player.hero),cell:g.renderedCell};
   },requiredSpriteIds);
   if(!state.ready||!state.manifestLoaded||state.characters!==requiredSpriteIds.length||state.errors.length||state.missing.length||state.invalid.length||state.missingActors.length||state.undrawnActors.length||!state.draws||!state.batches||!state.rendererBound||state.invalidDraws.length||!state.playerDrawn)throw Error(`Mission Two sprites did not load/render the exact custom cast: ${JSON.stringify(state)}`);
   if(modelRequests.length)throw Error(`Normal Mission Two gameplay fetched archived models: ${JSON.stringify(modelRequests)}`);
   return state;
 }
 await page.addInitScript(()=>{
   const make=index=>({id:'Xbox Wireless Controller (STANDARD GAMEPAD)',index,connected:true,mapping:'standard',timestamp:0,axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,touched:false,value:0}))});
   const first=make(0),second=make(1);window.__pads={on:false,set(i,v){second.buttons[i]={pressed:v>.5,touched:v>0,value:v};}};
   navigator.getGamepads=()=>window.__pads.on?[first,second,null,null]:[null,null,null,null];
 });
 await page.goto(url);await page.waitForSelector('#title-menu');await page.keyboard.press('Enter');await page.click('#main-menu [data-id="new-game"]');await page.click('#new-game-menu [data-id="slot-0"]');await page.waitForSelector('#mode-menu');
 await page.evaluate(()=>{const p=JSON.parse(localStorage.getItem('barbelo.profile'));p.campaign={completed:[1]};localStorage.setItem('barbelo.profile',JSON.stringify(p));const slots=JSON.parse(localStorage.getItem('barbelo.save-slots.v1'));slots.profiles[slots.active]=p;localStorage.setItem('barbelo.save-slots.v1',JSON.stringify(slots));});
 await page.click('#mode-menu [data-id="campaign"]');await page.waitForSelector('.campaign-map');
 const rows=page.locator('.campaign-map .bh-row');if((await rows.nth(1).getAttribute('class')).includes('disabled'))throw Error('Mission Two did not unlock after Mission One');if(!(await rows.nth(2).getAttribute('class')).includes('disabled'))throw Error('Mission Three unlocked before completing Mission Two');
 await rows.nth(1).click();await page.click('#campaign-mission-start [data-id="beginning"]');await page.waitForFunction(()=>window.__game?.sprites?.ready&&window.__game.sprites.manifestLoaded&&window.__game.sprites.draws.length>0&&window.__game.sim.missionId===2,null,{timeout:120000});
 await page.waitForTimeout(1500);
 await checkSprites();
 if(await page.evaluate(()=>window.__game.sim.storyScene.id!=='m2-ontario'||window.__game.sim.companions.length))throw Error('Wrong M2 opening / unwanted companion');
 // Join through the real controller/profile picker, not an injected companion.
 await page.evaluate(()=>{window.__pads.on=true;window.__pads.set(0,1);});await page.waitForSelector('.coop-picker');
 const tap=async()=>{await page.evaluate(()=>window.__pads.set(0,0));await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));await page.evaluate(()=>window.__pads.set(0,1));};
 await tap();await page.waitForFunction(()=>document.querySelector('.coop-picker h2')?.textContent.includes('CHARACTER'));
 await tap();await page.waitForFunction(()=>window.__game.coop&&window.__game.sim.companions[0]?.spectator);await page.evaluate(()=>window.__pads.set(0,0));
 if(await page.evaluate(()=>window.__game.coop.hero!=='wayward'||window.__game.hud.objectiveViews.length!==2))throw Error('M2 co-op story role/cameras invalid');
 const cells=[];
 for(let i=0;i<14;i++) {
   await page.evaluate(index=>{const s=window.__game.sim;s.setScene(index,false);s.opts.godMode=true;},i);
   await page.waitForFunction(()=>window.__game.renderedCell===window.__game.sim.storyScene.zone);
   await page.waitForTimeout(1600);
   const state=await page.evaluate(()=>{const g=window.__game,s=g.sim;return{scene:s.storyScene.id,cell:g.renderedCell,library:g.scene.library,actors:s.storyActors.length,missing:s.storyActors.filter(a=>!g.sprites.has(a.sprite??a.id)).map(a=>a.id),perf:g.perf,objective:g.hud.cv.dataset.objectiveTitle,identity:g.hud.cv.dataset.storyIdentity,spectator:s.companions[0].spectator,scriptedPrince:s.storyActors.filter(a=>a.id==='wayward').every(a=>!a.hidden)};});
   state.sprites=await checkSprites();
   if(state.library||state.missing.length)throw Error(`Incorrect scene/identity: ${JSON.stringify(state)}`);cells.push(state);
   if(i!==10&&(!state.spectator||!state.scriptedPrince))throw Error(`Incorrect co-op staging: ${JSON.stringify(state)}`);
   if(i===11&&state.identity!=='ash_witch')throw Error('Witch escape retained Christian HUD');
   await page.screenshot({path:`screenshots/wip/mission-two-${String(i).padStart(2,'0')}.png`});
   if(i===10){
     await page.evaluate(()=>{const s=window.__game.sim,c={...s.cmd,moveX:0,moveY:0,light:false,interactPress:false,jump:false};for(let f=0;f<1000&&(s.choreography.active||s.storyBeat.sequence);f++)s.step(1/60,c);s.step(1/60,c);});
     await page.waitForFunction(()=>window.__game.sim.coopStoryPlayable&&!window.__game.sim.companions[0].spectator&&window.__game.sim.hunt.prince.hidden);
     await page.evaluate(()=>window.__pads.set(2,1));await page.waitForFunction(()=>!!window.__game.sim.companions[0].swingMotion);await page.evaluate(()=>window.__pads.set(2,0));
   }
 }
 await page.evaluate(()=>window.__pads.on=false);await page.waitForFunction(()=>!window.__game.coop);
 if(await page.evaluate(()=>window.__game.sim.companions.length))throw Error('M2 spectator disconnect left an AI companion');
 // Actual client pause must stop all actors and authored simulation timers.
 await page.evaluate(()=>{window.__game.sim.setScene(1,false);});await page.waitForTimeout(600);await page.evaluate(()=>window.__game.pause());await page.waitForSelector('#pause-menu');
 const before=await page.evaluate(()=>({time:window.__game.sim.time,actors:JSON.stringify(window.__game.sim.storyActors)}));await page.waitForTimeout(650);const after=await page.evaluate(()=>({time:window.__game.sim.time,actors:JSON.stringify(window.__game.sim.storyActors)}));if(JSON.stringify(before)!==JSON.stringify(after))throw Error('NPC schedules continued under pause');await page.keyboard.press('Backspace');
 // Browser-side flow smoke: authored source scenes, route gates, boss phases,
 // antagonist viewpoint and ending. Unit tests separately exercise walking.
 const result=await page.evaluate(()=>{
   const s=window.__game.sim,c={...window.__game.cmd,moveX:0,moveY:0,interactPress:false,jump:false,light:false,heavyPress:false,heavyHeld:false};s.setScene(0,false);s.opts.godMode=true;
   const tick=()=>s.step(1/60,{...c});const perform=()=>{for(let i=0;i<1000&&(s.choreography.active||s.storyBeat.sequence);i++)tick();};
   const move=(x,z)=>{Object.assign(s.playerTf,{x,px:x,z,pz:z,y:s.arena.terrainHeight?.(x,z)??0,py:s.arena.terrainHeight?.(x,z)??0});};
   const clear=()=>{for(let i=0;i<100;i++){if(s.choreography.active){perform();continue;}tick();if(s.choreography.active)continue;const es=s.aliveEnemies();if(!es.length){tick();if(!s.aliveEnemies().length)return;}for(const e of es)s.damageEnemy(e,10000,{source:'other',ignoreBlock:true});}throw Error('Stalled fight');};
   for(let guard=0;guard<2500&&s.storySceneIndex<10;guard++){if(s.storyBeat.sequence||s.choreography.active){perform();continue;}const v=s.storyBeat.visit;if(v)move(v.x,v.z);s.advanceStory();}perform();
   for(const [id,x,z]of [['quarry-winch',220,495],['beacon',130,345]]){move(x,z);clear();s.hunt.interact();if(!s.hunt.actions.has(id))throw Error(`Action failed ${id}`);}
   move(30,565);clear();move(30,600);tick();const e=s.hunt.boss,a=s.world.get(e,'actor');if(!a)throw Error('No boss');a.hp=a.maxHp*.65;tick();perform();a.hp=a.maxHp*.3;tick();perform();s.damageEnemy(e,10000,{source:'other',ignoreBlock:true});tick();tick();
   let antagonist=false;
   for(let guard=0;guard<300&&!s.completed;guard++){if(s.storyScene.viewpoint==='antagonist')antagonist=true;if(s.storyBeat.sequence||s.choreography.active){perform();continue;}const v=s.storyBeat.visit;if(v)move(v.x,v.z);s.advanceStory();}
   return{complete:s.completed,phase:s.phase,antagonist,receipts:s.rewards.receipts.length,characters:[...new Set(s.rewards.receipts.map(r=>r.hero))]};
 });
 if(!result.complete||!result.antagonist)throw Error(`M2 not completable: ${JSON.stringify(result)}`);
 await page.waitForTimeout(1500);await checkSprites();if(errors.length)throw Error(errors.join('; '));
 console.log(JSON.stringify({pass:true,cells,result,errors},null,2));
}finally{await browser.close();}
