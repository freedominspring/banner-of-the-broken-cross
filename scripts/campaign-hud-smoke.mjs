import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const url = process.argv[2] ?? 'http://127.0.0.1:5175/';
const out = process.argv[3] ?? 'screenshots/v0.12.1', baseline = process.argv.includes('--baseline');
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', args: ['--use-angle=swiftshader','--enable-webgl','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const errors = [];
try {
  for (const setup of baseline ? [{ width:1280,height:720,dpr:1,scale:1,size:'medium' }] : [
    { width:1280,height:720,dpr:1,scale:1,size:'medium' },
    { width:1024,height:600,dpr:1,scale:1.5,size:'xl' },
    { width:1280,height:720,dpr:2,scale:1,size:'medium' },
  ].filter(s => !process.argv.includes('--xl') || s.size === 'xl')) {
    const context = await browser.newContext({ viewport:{width:setup.width,height:setup.height},deviceScaleFactor:setup.dpr });
    const page = await context.newPage(); page.setDefaultTimeout(120000); page.on('pageerror', e=>errors.push(e.message));
    await page.addInitScript(s => {
      localStorage.setItem('barbelo.options.v1',JSON.stringify({hud:{scale:s.scale},subtitles:{size:s.size}}));
      localStorage.setItem('barbelo.subtitles',JSON.stringify({size:s.size}));
      const pad={id:'Xbox Wireless Controller (STANDARD GAMEPAD)',index:0,connected:true,mapping:'standard',timestamp:0,axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,touched:false,value:0}))};
      window.__hudPad={on:false,set(value){pad.buttons[0]={pressed:!!value,touched:!!value,value};}};
      navigator.getGamepads=()=>[window.__hudPad.on?pad:null,null,null,null];
    },setup);
    await page.goto(`${url}?nointro&rs=0.5`); await page.waitForSelector('#title-menu'); await page.keyboard.press('Enter');
    await page.click('#main-menu [data-id=new-game]'); await page.click('#new-game-menu [data-id=slot-0]');
    await page.click('#mode-menu [data-id=campaign]'); await page.locator('.campaign-map .bh-row').first().click();
    await page.click('#campaign-mission-start [data-id="beginning"]');
    await page.waitForFunction(()=>window.__game?.sprites?.ready&&window.__game.sprites.manifestLoaded&&window.__game.sprites.draws.length>0); await page.waitForTimeout(1300);
    const metrics = await page.evaluate(()=>{
      const cv=document.querySelector('#hud'), sub=document.querySelector('.subtitle'), pixels=cv.getContext('2d').getImageData(0,0,cv.width,cv.height).data;
      let opaque=0; for(let i=3;i<pixels.length;i+=4) if(pixels[i]>80) opaque++;
      return {hud:{...cv.dataset},subtitle:sub.getBoundingClientRect().toJSON(),coverage:opaque/(cv.width*cv.height)};
    });
    console.log(baseline?'BEFORE':'AFTER',setup,metrics);
    const suffix=`${setup.width}-${setup.height}-${setup.dpr}x`;
    await page.screenshot({path:`${out}/${baseline?'before':'after'}-${suffix}.png`});
    if (baseline) { await context.close(); continue; }
    if (metrics.hud.presentation!=='campaign-compact'||metrics.hud.minimap!=='false'||metrics.hud.objectiveCard!=='hidden'||metrics.coverage>.09) throw new Error('Quiet story HUD is not compact');
    if (metrics.subtitle.top < setup.height*.71 || metrics.subtitle.bottom > setup.height || metrics.subtitle.height>setup.height*.28) throw new Error('Dialogue blocks too much of the play area');
    // Software WebGL at 2x DPR can render slower than a fixed key delay. Wait
    // for both sampled edges, so two test presses never become one held key.
    const confirm = async()=>{
      await page.bringToFront();
      await page.waitForFunction(()=>!window.__game.mapper.get('interact').held);
      await page.keyboard.down('KeyE');
      await page.waitForFunction(()=>window.__game.mapper.get('interact').held);
      await page.keyboard.up('KeyE');
      await page.waitForFunction(()=>!window.__game.mapper.get('interact').held);
    };
    const confirmPad = async()=>{
      await page.evaluate(()=>{window.__hudPad.on=true;window.__hudPad.set(1);});
      await page.waitForFunction(()=>window.__game.mapper.get('jump').held);
      await page.evaluate(()=>window.__hudPad.set(0));
      await page.waitForFunction(()=>!window.__game.mapper.get('jump').held);
    };
    // Artificially long text only in this disposable test page. Real input must
    // page through it without advancing the story or omitting a single byte.
    const fixture=await page.evaluate(()=>{const s=window.__game.sim;window.__savedBeat={text:s.storyBeat.text,id:s.storyBeat.id};s.storyBeat.id='hud-paging-fixture';s.storyBeat.text=(s.storyBeat.text+' ').repeat(8);return {text:s.storyBeat.text,beat:s.storyBeatIndex};});
    console.log('Checking dialogue pages');
    await page.waitForFunction(text=>{const d=document.querySelector('.subtitle').dataset;return d.text===text&&Number(d.pages)>1;},fixture.text);
    let read='',guard=0; const seen=[];
    while(guard++<40){const p=await page.locator('.subtitle').evaluate(e=>({...e.dataset}));seen.push([p.page,p.pages,p.pageText.length]);read+=p.pageText;if(p.page===p.pages)break;await (guard%2?confirm():confirmPad());await page.waitForFunction(previous=>document.querySelector('.subtitle').dataset.page!==previous,p.page,{timeout:5000});if(await page.evaluate(()=>window.__game.sim.storyBeatIndex)!==fixture.beat)throw new Error('Next page skipped a story beat');const rect=await page.locator('.subtitle').boundingBox();if(rect.height>setup.height*.28)throw new Error('Paged dialogue is too tall');}
    if(read!==fixture.text)throw new Error(`Dialogue was truncated or repeated: ${JSON.stringify({seen,read:read.length,expected:fixture.text.length})}`);
    console.log('Dialogue pages preserved',seen);
    await page.evaluate(()=>Object.assign(window.__game.sim.storyBeat,window.__savedBeat));
    await page.waitForFunction(()=>document.querySelector('.subtitle').dataset.text===window.__savedBeat.text);
    while(await page.locator('.subtitle').evaluate(e=>e.dataset.page!==e.dataset.pages))await confirm();
    await confirm();await page.waitForFunction(()=>document.querySelector('#hud').dataset.minimap==='true');
    if(await page.locator('#hud').getAttribute('data-objective-card')!=='compact')throw new Error('Navigation guidance lost');
    await page.screenshot({path:`${out}/navigation-${suffix}.png`});
    const valor=await page.evaluate(()=>{const s=window.__game.sim,t=s.playerTf,v=s.storyBeat.visit;s.opts.godMode=true;Object.assign(t,{x:v.x,px:v.x,z:v.z,pz:v.z});return s.valor;});
    while(await page.locator('.subtitle').evaluate(e=>e.dataset.page!==e.dataset.pages))await confirm();
    await confirm();await page.waitForFunction(before=>window.__game.sim.valor>before,valor);
    await page.evaluate(()=>{for(let i=0;i<10;i++)window.__game.hud.toast(`Journal note ${i}: This complete message remains available even when its live notification is abbreviated.`,'info');});
    await page.keyboard.press('m');await page.waitForSelector('#campaign-journal');
    if(!(await page.locator('#campaign-journal').textContent()).includes('live notification is abbreviated.'))throw new Error('Full notices missing from map journal');
    await page.keyboard.press('ArrowDown');if(await page.locator('#campaign-journal').evaluate(e=>e.scrollTop)<=0)throw new Error('Journal keyboard scrolling failed');
    await page.screenshot({path:`${out}/journal-${suffix}.png`});await page.keyboard.press('m');await page.waitForSelector('#map-overlay',{state:'detached'});
    const kill=await page.evaluate(()=>{const s=window.__game.sim,t=s.playerTf,e=s.spawnEnemy('hooded_servant',t.x+2,t.z+2);s.world.flush();const before=s.valor;s.killEnemy(e,'melee','light');return {gain:s.valor-before,receipt:s.rewards.receipts.at(-1)};});
    if(kill.gain!==60||kill.receipt.valor!==0)throw new Error(`Campaign kill payout was lost/doubled: ${JSON.stringify(kill)}`);
    await page.evaluate(()=>{const s=window.__game.sim,t=s.playerTf;s.spawnEnemy('hooded_servant',t.x+2,t.z+3);s.world.flush();});
    await page.waitForFunction(()=>document.querySelector('#hud').dataset.minimap==='false');
    await page.screenshot({path:`${out}/combat-${suffix}.png`});
    if(await page.evaluate(()=>window.__game.renderer.gl.getError()))throw new Error('WebGL error');
    await context.close();
  }
  if(errors.length)throw new Error(errors.join('\n'));
  console.log(baseline?'Baseline captured':'PASS compact campaign HUD, exact dialogue paging, navigation, journal, objective Valor and undoubled kills at three display configurations');
} finally { await browser.close(); }
