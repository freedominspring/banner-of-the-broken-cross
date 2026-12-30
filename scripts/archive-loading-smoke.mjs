// Actual assets/UI/renderer, disposable profile only. Never opens a real save.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {chromium,_electron} from 'playwright';
const root=resolve(import.meta.dirname,'..'),native=process.argv.includes('--native');
const base=process.argv.find(a=>/^https?:/.test(a))??'http://127.0.0.1:4181/';
const version=JSON.parse(readFileSync(join(root,'package.json'),'utf8')).version;
const app=native?await _electron.launch({executablePath:join(root,'desktop-native/build/runtime/broken-cross-native.exe'),args:['--native-test'],timeout:30000}):undefined;
const browser=app?undefined:await chromium.launch({headless:true,channel:process.platform==='win32'?'msedge':undefined,
  args:['--use-angle=swiftshader','--enable-webgl','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const page=app?await app.firstWindow():await browser.newPage({viewport:{width:1280,height:720}});
page.setDefaultTimeout(120000);let checks=0;const errors=[],requests=new Set(),results=[];
const pass=label=>{checks++;console.log('PASS '+label);};
page.on('pageerror',e=>errors.push(e.message));
page.on('console',m=>{if(m.type()==='error')errors.push(m.text()+' @ '+m.location().url);});
page.on('request',r=>{if(/\/sprites\/.*\.png(?:\?|$)/.test(r.url()))requests.add(new URL(r.url()).pathname);});
// Browser chrome's automatic icon probe is not a game asset.
if(!native)await page.route('**/favicon.ico',route=>route.fulfill({status:204,body:''}));
const hubUrl=native?'game://local/?hub&nointro&rs=.5':new URL('?hub&nointro&rs=.5',base).href;
try {
  // The native main process awaits its initial loadURL. Do not interrupt that
  // promise by navigating the offscreen BrowserWindow as soon as it is created.
  if(native)await page.waitForSelector('#title-menu');
  if(!native)await page.addInitScript(()=>localStorage.clear());
  for(let run=0;run<2;run++) {
    requests.clear();const started=Date.now();await page.goto(hubUrl);
    await page.waitForSelector('#archive-loading');
    assert.match(await page.locator('#archive-loading').innerText(),/Archive characters/);pass('A clear loading status appears before the character is ready');
    await page.waitForFunction(()=>window.__hub?.sprites.ready&&window.__hub.sprites.draws.some(d=>d.entity===0));
    const readyMs=Date.now()-started;
    // The native bridge also sees controllers being used in other applications.
    // This keyboard/Archive QA run must not accept unrelated physical pad input;
    // controller mapping and real co-op are covered by their separate gates.
    if(native)await page.evaluate(()=>Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[]}));
    await page.locator('#archive-loading').waitFor({state:'detached'});
    const state=await page.evaluate(()=>({characters:[...window.__hub.sprites.chars.keys()],progress:window.__hub.sprites.progress,errors:window.__hub.sprites.errors,draws:window.__hub.sprites.draws.map(d=>({entity:d.entity,id:d.id,anim:d.anim})),position:{x:window.__hub.me.x,z:window.__hub.me.z}}));
    assert.equal(state.characters.length,13);assert.ok(!state.characters.includes('orc_grunt'));assert.deepEqual(state.errors,[]);
    assert.equal(state.progress.loaded,state.progress.total);assert.ok(state.progress.total<106);
    assert.ok(![...requests].some(p=>/-(?:combat|dodge|vision)\.png|\/orc_grunt\//.test(p)));pass('Archive loads only its 13 identities and peaceful clips, with complete equipment');
    assert.ok(state.draws.some(d=>d.entity===0));assert.equal(state.draws.filter(d=>d.entity>=100&&d.entity<=103).length,4);
    if(native&&run===0&&process.argv.includes('--visual-check')) {
      // Pause the visual hold: live controller drift must not walk into a station
      // and switch scenes while the external native window is being inspected.
      await page.keyboard.press('KeyP');await page.waitForSelector('#hub-menu');
      console.log('NATIVE ARCHIVE READY FOR VISUAL CHECK (20 seconds)');await page.waitForTimeout(20000);
      await page.keyboard.press('Backspace');await page.locator('#hub-menu').waitFor({state:'detached'});
    }
    await page.keyboard.down('KeyW');await page.waitForTimeout(500);await page.keyboard.up('KeyW');
    const moved=await page.evaluate(()=>({x:window.__hub.me.x,z:window.__hub.me.z}));assert.ok(Math.hypot(moved.x-state.position.x,moved.z-state.position.z)>.1);pass('Player and four NPCs draw, and walking works after startup');
    await page.keyboard.press('KeyI');await page.waitForSelector('#character-inventory');await page.keyboard.press('Backspace');pass('The existing character inventory opens and closes');
    results.push({run:run+1,readyMs,images:state.progress.total,requestedImages:requests.size});
  }
  // Hold real PNG requests so cancellation cannot race an already-complete load.
  await page.route('**/sprites/**/*.png',async route=>{await new Promise(r=>setTimeout(r,1000));try{await route.continue();}catch{}});
  await page.goto(hubUrl);await page.waitForSelector('#archive-loading');
  await page.waitForFunction(()=>window.__hub&&!window.__hub.sprites.ready);
  await page.keyboard.press('KeyP');await page.waitForSelector('#hub-menu');await page.locator('#hub-menu [data-id="to-title"]').evaluate(e=>e.click());
  await page.waitForSelector('#title-menu');await page.waitForTimeout(1500);
  assert.equal(await page.locator('#archive-loading,#sprite-load-error').count(),0);assert.deepEqual(errors,[]);pass('Leaving during loading cancels quietly without false missing-character errors');
  assert.deepEqual(errors,[]);pass('No frontend or sprite-load errors');
  const report={version,native,checks,errors,results};mkdirSync(join(root,'screenshots/native'),{recursive:true});
  writeFileSync(join(root,'screenshots/native',`v${version}-archive-${native?'native':'browser'}.json`),JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
}finally{if(app)await app.close();else await browser.close();}
