// Real compressed recordings through the shipped game's own speech lanes.
// Disposable browser storage; no production profile, fake clip or caption-ASR.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join,resolve} from 'node:path';
import {chromium} from 'playwright';

const root=resolve(import.meta.dirname,'..'),base=process.argv[2]??'http://127.0.0.1:5178/';
const version=JSON.parse(readFileSync(join(root,'package.json'))).version;
const out=join(root,'screenshots/native'),errors=[],checks=[];
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
mkdirSync(out,{recursive:true});
// Use an explicitly prepared Playwright browser cache. Never reuse the user's
// installed Edge or its profile for release tests.
const browser=await chromium.launch({headless:true,
  args:['--autoplay-policy=no-user-gesture-required','--mute-audio']});
const pass=label=>{checks.push(label);console.log('PASS '+label);};
try {
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  page.setDefaultTimeout(120000);page.on('pageerror',error=>errors.push(error.message));
  const landing=await page.goto(new URL('?autoplay&god&nointro&rs=.25',base).href);
  const sharedIndexSha256=hash(await landing.body());
  assert.equal(sharedIndexSha256,hash(readFileSync(join(root,'dist/index.html'))),'Voice runtime QA must use the exact built production frontend');
  await page.waitForFunction(()=>window.__game?.sprites.ready&&window.__game.sprites.draws.length>0);
  await page.evaluate(async()=>{const audio=window.__barbelo.audio;audio.unlock();await audio.ctx.resume();});
  await page.evaluate(()=>{
    const g=window.__game,audio=window.__barbelo.audio;
    g.barks.stop();g.chatterSpeech.clear();g.chatterSpeech.engine.clearCache();
    const {context,output}=audio.getVoiceOutput(),analyser=context.createAnalyser(),silent=context.createGain();
    analyser.fftSize=2048;silent.gain.value=0;output.connect(analyser);analyser.connect(silent);silent.connect(context.destination);
    window.__voiceQA={analyser,output,silent,peak:0};
    window.__voiceQA.timer=setInterval(()=>{const data=new Float32Array(2048);analyser.getFloatTimeDomainData(data);for(const v of data)window.__voiceQA.peak=Math.max(window.__voiceQA.peak,Math.abs(v));},20);
    g.barks.trigger('round_start','christian',true);
    window.__voiceQA.done=g.chatterSpeech.finished.then(result=>window.__voiceQA.result=result);
  });
  await page.waitForFunction(()=>window.__game.chatterSpeech.handle?.state==='playing');
  const actual=await page.evaluate(()=>{const h=window.__game.chatterSpeech.handle;return {key:h.key,speaker:h.speaker,text:h.text,duration:h.duration};});
  assert(actual.duration>.15);assert.equal(actual.speaker,'christian');
  const manifest=await page.evaluate(async()=>await(await fetch('./audio/voices/manifest.json')).json());
  const actualManifest=await page.request.get(new URL('audio/voices/manifest.json',base).href);
  const manifestSha256=hash(await actualManifest.body());
  assert.equal(manifestSha256,hash(readFileSync(join(root,'assets/audio/voices/manifest.json'))),'Stale served voice manifest');
  assert.equal(manifest.lines[actual.key].text,actual.text);pass('Horde decodes its actual manifest-bound Christian recording');
  await page.waitForFunction(()=>window.__voiceQA.peak>.005);
  pass('Decoded speech produces nonzero PCM through the actual Voice bus');
  try { await page.waitForFunction(()=>window.__voiceQA.result?.reason==='ended'); }
  catch(error) {
    const diagnostic=await page.evaluate(()=>{const g=window.__game,h=g.chatterSpeech.handle;return {visibility:document.visibilityState,focused:document.hasFocus(),paused:g.paused,
      audioState:window.__barbelo.audio.ctx.state,result:window.__voiceQA.result,handle:h?{state:h.state,elapsed:h.elapsed,duration:h.duration,key:h.key}:null,
      bark:g.barks.current?{speaker:g.barks.current.speaker,t:g.barks.current.t,dur:g.barks.current.dur,voicePending:g.barks.current.voicePending}:null};});
    writeFileSync(join(out,`v${version}-voice-failure.json`),JSON.stringify({passed:false,checks,diagnostic,errors},null,2));console.error('VOICE_DIAGNOSTIC '+JSON.stringify(diagnostic));throw error;
  }
  pass('Horde speech finishes from the real Web Audio ended event');

  // An unavailable clip must not leave a lane blocked or prevent pause/exit.
  await page.route('**/audio/voices/clips/**',route=>route.abort());
  await page.evaluate(()=>{const g=window.__game;g.barks.stop();g.chatterSpeech.clear();g.chatterSpeech.engine.clearCache();g.barks.trigger('round_start','christian',true);});
  await page.waitForSelector('#voice-audio-status');
  await page.waitForFunction(()=>!window.__game.chatterSpeech.pending);
  pass('A missing actual clip settles the lane and shows actionable recovery');
  await page.unroute('**/audio/voices/clips/**');
  await page.locator('#voice-audio-status button').first().click();
  await page.waitForFunction(()=>window.__game.chatterSpeech.handle?.state==='playing');
  await page.waitForSelector('#voice-audio-status',{state:'detached'});
  pass('Enable audio / retry recovers the same line without reloading the game');
  await page.evaluate(()=>{const q=window.__voiceQA;clearInterval(q.timer);q.output.disconnect(q.analyser);q.analyser.disconnect();q.silent.disconnect();window.__game.stop();});

  // Take the real New Game -> Mission One route, not a substituted simulation.
  await page.goto(new URL('?nointro&rs=.25',base).href);
  await page.waitForSelector('#title-menu');await page.keyboard.press('Enter');
  await page.click('#main-menu [data-id="new-game"]');await page.click('#new-game-menu [data-id="slot-0"]');
  await page.click('#mode-menu [data-id="campaign"]');await page.locator('.campaign-map .bh-row').first().click();
  await page.click('#campaign-mission-start [data-id="beginning"]');
  await page.waitForFunction(()=>window.__game?.storySpeech.handle?.state==='playing');
  const story=await page.evaluate(()=>{
    const g=window.__game,h=g.storySpeech.handle;
    window.__storyVoiceQA={handle:h,result:null};g.storySpeech.finished.then(result=>window.__storyVoiceQA.result=result);
    return {beat:g.sim.beatKey,blocked:!g.sim.canAdvanceSpeech(),duration:h.duration,key:h.key};
  });
  assert(story.blocked);assert(story.duration>.15);assert(manifest.lines[story.key]);
  await page.keyboard.press('KeyE');
  assert.equal(await page.evaluate(()=>window.__game.sim.beatKey),story.beat);
  pass('Mission One cannot skip a still-speaking story beat with Interact');
  await page.keyboard.press('KeyP');await page.waitForSelector('#pause-menu');
  await page.waitForFunction(()=>window.__storyVoiceQA.handle.state==='paused');
  const before=await page.evaluate(()=>window.__storyVoiceQA.handle.elapsed);
  await page.waitForTimeout(650);
  const after=await page.evaluate(()=>window.__storyVoiceQA.handle.elapsed);
  assert(Math.abs(after-before)<.08);assert.equal(await page.evaluate(()=>window.__storyVoiceQA.result),null);
  pass('Pausing freezes actual speech playback and its completion gate');
  await page.click('#pause-menu [data-label="Resume"]');
  await page.waitForFunction(()=>window.__storyVoiceQA.result?.reason==='ended');
  pass('Resuming finishes the original story recording rather than skipping it');
  const cache=await page.evaluate(()=>window.__game.storySpeech.engine.cacheStats);
  assert(cache.bytes<=8*1024*1024&&cache.entries<=4);pass('Real decoded speech respects the bounded voice cache');
  await page.screenshot({path:join(out,`v${version}-voice-story.png`)});
  await page.evaluate(()=>window.__game.stop());
  assert.deepEqual(errors,[]);pass('Real voice/campaign flow raises no frontend errors');
  mkdirSync(out,{recursive:true});
  writeFileSync(join(out,`v${version}-voice-smoke.json`),JSON.stringify({version,passed:true,checks,errors,
    manifestSha256,sharedIndexSha256,
    limitations:'Software-rendered browser QA with device output muted. Nonzero decoded Voice-bus PCM is tested; not a physical speaker or acting/accent review.'},null,2)+'\n');
} finally {await browser.close();}
