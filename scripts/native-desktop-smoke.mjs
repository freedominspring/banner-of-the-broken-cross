// Real packaged runtime, GPU presenter and game UI; isolated native save folder.
import assert from 'node:assert/strict';import {resolve,join,dirname} from 'node:path';import {tmpdir} from 'node:os';import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';import {createHash} from 'node:crypto';import {_electron} from 'playwright';
const root=resolve(import.meta.dirname,'..'),executable=join(root,'desktop-native/build/runtime/broken-cross-native.exe');
// A cold external-drive Electron load can exceed 30 seconds before the first
// application instruction. Keep a bounded startup allowance; all assertions and
// fresh-profile isolation remain unchanged.
const electron=await _electron.launch({executablePath:executable,args:['--native-test'],timeout:120000});let checks=0;const errors=[];
const pass=label=>{checks++;console.log('PASS '+label);};
try{
  const page=await electron.firstWindow({timeout:30000});page.setDefaultTimeout(120000);page.on('pageerror',error=>errors.push(error.message));
  await page.waitForSelector('#title-menu');assert.equal(new URL(page.url()).origin,'null');
  const invoke=(command,args)=>page.evaluate(({command,args})=>window.__BARBELO_DESKTOP__.invoke(command,args),{command,args});
  assert.equal((await invoke('game_display')).mode,'borderless');pass('Fresh packaged native game starts at the real title in fullscreen');
  await invoke('set_game_display',{mode:'windowed'});
  assert.equal(await page.evaluate(()=>typeof window.require),'undefined');await assert.rejects(invoke('unknown_command'));pass('Sandboxed frontend exposes only the scoped command bridge');
  await page.keyboard.press('Enter');await page.click('#main-menu [data-id="options"]');await page.click('[data-id="settings"]');await page.waitForSelector('#settings-menu');
  const row=label=>page.locator(`#settings-menu [data-label="${label}"]`);
  assert.match(await row('Graphics preset').innerText(),/Lowest/);assert.ok(!/\bOBS\b/i.test(await page.locator('#settings-menu').innerText()));pass('Fresh settings show Lowest with no recording-software guidance');
  assert.match(await row('Sprite resolution').innerText(),/Lowest/);pass('Fresh native settings select Lowest sprite source resolution');
  await row('Display mode').click();await page.waitForSelector('[data-label="Keep display mode"]');assert.equal((await invoke('game_display')).mode,'borderless');
  await row('Keep display mode').click();await page.locator('[data-label="Keep display mode"]').waitFor({state:'detached'});assert.equal(await page.locator('.menu').count(),1);pass('Borderless preview, confirmation and single menu ownership');
  await row('Display mode').evaluate(element=>element.click());
  await page.waitForSelector('[data-label="Keep display mode"]',{timeout:30000}).catch(async error=>{
    const diagnostic={display:await invoke('game_display'),menu:await page.locator('#settings-menu').innerText()};
    console.error('EXCLUSIVE_DISPLAY_DIAGNOSTIC '+JSON.stringify(diagnostic));
    mkdirSync(join(root,'screenshots/native'),{recursive:true});await page.screenshot({path:join(root,'screenshots/native','exclusive-display-failure.png')});
    throw error;
  });
  await row('Keep display mode').evaluate(element=>element.click());await page.locator('[data-label="Keep display mode"]').waitFor({state:'detached'});
  const dataFolder=await electron.evaluate(({app})=>app.getPath('userData'));
  assert.equal(dirname(resolve(dataFolder)).toLowerCase(),resolve(process.env.BARBELO_NATIVE_TEST_ROOT??tmpdir()).toLowerCase());
  pass('Native QA stores synthetic profiles outside the distributable runtime in its explicit/temp test root');
  const displayRecords=readFileSync(join(dataFolder,'native-renderer.log'),'utf8');
  assert.ok(displayRecords.split('\n').filter(Boolean).map(JSON.parse).some(r=>r.display?.mode==='exclusive'));pass('DXGI reports genuine exclusive fullscreen from the Graphics menu');
  await invoke('set_game_display',{mode:'windowed'});await page.waitForTimeout(300);
  await invoke('set_game_window_size',{size:'1280x720'});const size=await invoke('game_display');assert.ok(size.width>0&&size.height>0);pass('Window sizing and fullscreen exit retain a live native surface');
  await invoke('set_game_display',{mode:'borderless',preview:true});await page.waitForTimeout(15500);assert.equal((await invoke('game_display')).mode,'windowed');pass('Backend independently reverts an unconfirmed display after 15 seconds');
  await page.goto('game://local/?autoplay&god&nointro&rs=.5');await page.waitForFunction(()=>window.__game?.sprites.ready&&window.__game.sprites.draws.length>0);pass('Actual Horde gameplay, full sprite/equipment assets and HUD load in the packaged runtime');
  // Exercise the packaged Electron decoder and real Voice bus, not a mocked
  // clip or the browser test alone. PCM proves runtime output, not speaker QA.
  await page.evaluate(async()=>{
    const g=window.__game,audio=window.__barbelo.audio;audio.unlock();await audio.ctx.resume();
    g.barks.stop();g.chatterSpeech.clear();g.chatterSpeech.engine.clearCache();
    const {context,output}=audio.getVoiceOutput(),analyser=context.createAnalyser(),silent=context.createGain();
    analyser.fftSize=2048;silent.gain.value=0;output.connect(analyser);analyser.connect(silent);silent.connect(context.destination);
    const q=window.__nativeVoiceQA={analyser,output,silent,peak:0,result:null};
    q.timer=setInterval(()=>{const samples=new Float32Array(2048);analyser.getFloatTimeDomainData(samples);for(const sample of samples)q.peak=Math.max(q.peak,Math.abs(sample));},20);
    g.barks.trigger('round_start','christian',true);
    g.chatterSpeech.finished.then(result=>q.result=result);
  });
  try{
    await page.waitForFunction(()=>window.__game.chatterSpeech.handle?.state==='playing');
    await page.waitForFunction(()=>window.__nativeVoiceQA.peak>.005);
    pass('Packaged native speech decodes the real Christian clip and produces nonzero Voice-bus PCM');
    await page.waitForFunction(()=>window.__nativeVoiceQA.result?.reason==='ended');
    pass('Packaged native recorded speech completes from the actual audio ended event');
  }finally{await page.evaluate(()=>{const q=window.__nativeVoiceQA;clearInterval(q.timer);q.output.disconnect(q.analyser);q.analyser.disconnect();q.silent.disconnect();});}
  assert.ok(await page.evaluate(()=>{const s=window.__game.sprites,d=s.draws.find(d=>!d.jointTo);return s.resolution==='lowest'&&d.sheet.img.src.includes('/resolution/lowest/')&&d.sheet.img.naturalWidth<d.sheet.w;}));pass('Native gameplay really decodes quarter-sized source textures, not full-resolution filtered images');
  if(process.argv.includes('--visual-check')){
    await invoke('set_game_display',{mode:'borderless'});
    console.log('VISUAL READY — isolated fullscreen Horde test for 30 seconds');
    await page.waitForTimeout(30000);
    await invoke('set_game_display',{mode:'windowed'});
  }
  const low=await page.evaluate(()=>{const r=window.__game.renderer;return {resolution:[r.w,r.h],cap:r.graphics.frameLimit,detail:r.graphics.sceneryDetail,particles:window.__game.fx.settings.particles,attributes:r.gl.getContextAttributes()};});
  assert.deepEqual(low.resolution,[480,270]);assert.equal(low.cap,30);assert.equal(low.detail,'low');assert.equal(low.particles,0);assert.equal(low.attributes.antialias,false);assert.equal(low.attributes.preserveDrawingBuffer,false);
  assert.equal(await electron.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].webContents.getFrameRate()),30);await assert.rejects(invoke('set_game_frame_limit',{limit:500}));pass('Lowest pixel budget, no MSAA/retained buffer and native 30 FPS cap are real');
  await page.keyboard.press('KeyP');await page.waitForSelector('#pause-menu');await page.click('#pause-menu [data-label="Settings"]');await page.waitForSelector('#settings-menu');assert.equal(await page.locator('.menu').count(),1);
  await page.keyboard.press('Backspace');await page.waitForSelector('#pause-menu');await page.click('#pause-menu [data-label="Resume"]');assert.equal(await page.locator('.menu').count(),0);pass('Native gameplay Settings returns to a single Pause and resumes');
  // Attract-mode autoplay intentionally has no profile. Open the real Archive
  // flow before testing persistent character inventory.
  await page.goto('game://local/?hub&nointro&rs=.5');await page.waitForFunction(()=>window.__hub?.sprites.ready&&window.__hub.sprites.draws.length>0);
  await page.keyboard.press('KeyI');
  await page.waitForSelector('#character-inventory');await page.keyboard.press('Backspace');pass('Character inventory remains available in the native game');
  assert.deepEqual(errors,[]);pass('No frontend errors');
  const data=await electron.evaluate(({app})=>app.getPath('userData'));const records=readFileSync(join(data,'native-renderer.log'),'utf8').trim().split('\n').map(JSON.parse);
  assert.ok(records.some(r=>r.ready));assert.ok(!records.some(r=>r.paintError||r.fatal||r.rendererGone));
  const version=JSON.parse(readFileSync(join(root,'package.json'),'utf8')).version,appRoot=join(root,'desktop-native/build/runtime/resources/app');
  const hash=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
  mkdirSync(join(root,'screenshots/native'),{recursive:true});writeFileSync(join(root,'screenshots/native',`v${version}-smoke.json`),JSON.stringify({version,checks,errors,native:records,sharedIndexSha256:hash(join(appRoot,'dist/index.html')),mainSha256:hash(join(appRoot,'main.cjs'))},null,2));
  console.log(`Native packaged smoke: ${checks} checks passed`);
  if(process.argv.includes('--hold-for-obs')){
    await page.goto('game://local/?autoplay&god&nointro&rs=.5');await page.waitForFunction(()=>window.__game?.sprites.ready&&window.__game.sprites.draws.length>0);
    let previous='';const trace=setInterval(async()=>{try{const state=await page.evaluate(()=>({yaw:window.__game.cam.yaw,pitch:window.__game.cam.pitch,pos:{...window.__game.sim.playerTf},paused:window.__game.paused,menus:document.querySelectorAll('.menu').length}));const next=JSON.stringify(state);if(next!==previous){previous=next;console.log('NATIVE INPUT '+next);}}catch{}},1000);
    console.log('OBS READY — isolated native Horde test; send Enter to close');
    await new Promise(resolve=>process.stdin.once('data',resolve));clearInterval(trace);
  }
}finally{await electron.close();}
