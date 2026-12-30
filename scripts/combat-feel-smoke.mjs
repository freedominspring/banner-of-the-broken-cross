import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const url=process.argv[2]??'http://127.0.0.1:4173/', out=process.argv[3]??'screenshots/v0.12.2';
const hero=process.argv[4]??'christian';
mkdirSync(out,{recursive:true});
const browser=await chromium.launch({channel:'msedge',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
try {
  const page=await browser.newPage({viewport:{width:1280,height:720}});page.setDefaultTimeout(120000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(`${url}?nointro&rs=0.5&autoplay&god&hero=${encodeURIComponent(hero)}`);
  await page.waitForFunction(()=>window.__game?.sprites?.ready&&window.__game.sprites.manifestLoaded&&window.__game.sprites.draws.length>0);
  await page.keyboard.press('KeyJ');
  await page.waitForFunction(()=>window.__game.director.a.ctx?.state==='running');
  await page.evaluate(()=>{
    const g=window.__game,s=g.sim,grid=s.arena.grid;
    let at=null;for(let z=-20;z<20&&!at;z+=2)for(let x=-10;x<10&&!at;x+=2){let clear=true;for(let dx=-4;dx<=4;dx++)for(let dz=-4;dz<=4;dz++)if(grid.solidAt(x+dx,z+dz)>0)clear=false;if(clear)at={x,z};}
    if(!at)throw Error('No clear combat test space');
    Object.assign(s.playerTf,{x:at.x,px:at.x,z:at.z,pz:at.z,yaw:0});
    s.phase='intermission';s.phaseT=1e6;s.player.state='free';s.player.t=0;s.companions.forEach(c=>c.state='out');
    for(const e of s.aliveEnemies())s.world.get(e,'actor').dead=true;
    g.cam.snap(at.x,0,at.z,Math.PI+.45);g.cam.pitch=.18;
  });
  await page.waitForTimeout(600);await page.screenshot({path:`${out}/idle.png`});
  await page.waitForFunction(()=>window.__game.director.a.loaded>100);
  await page.evaluate(()=>{
    const g=window.__game,s=g.sim,t=s.playerTf,a=g.director.a;
    const e=s.spawnEnemy('orc_grunt',t.x+Math.sin(g.cam.yaw)*1.65,t.z+Math.cos(g.cam.yaw)*1.65);s.world.flush();s.world.get(e,'actor').bound=999;
    s.world.get(e,'actor').hp=s.world.get(e,'actor').maxHp=10000;
    g.director.log.length=0;window.__impactPlays=[];const play=a.play.bind(a);a.play=(id,o)=>{const result=play(id,o);if(id.startsWith('melee.hit.'))window.__impactPlays.push({id,result});return result;};
    const analyser=a.ctx.createAnalyser();analyser.fftSize=2048;const silent=a.ctx.createGain();silent.gain.value=0;a.buses.get('sfx').connect(analyser);analyser.connect(silent);silent.connect(a.ctx.destination);
    window.__impactPeak=0;const data=new Float32Array(2048);window.__impactSampling=true;
    const sample=()=>{analyser.getFloatTimeDomainData(data);for(const v of data)window.__impactPeak=Math.max(window.__impactPeak,Math.abs(v));if(window.__impactSampling)requestAnimationFrame(sample);};sample();
  });
  await page.keyboard.press('KeyJ');
  await page.waitForFunction(()=>window.__impactPlays.some(x=>x.id==='melee.hit.flesh'&&x.result),null,{timeout:10000});
  await page.waitForTimeout(350);
  const audio=await page.evaluate(()=>{window.__impactSampling=false;const g=window.__game,a=g.director.a;return{state:a.ctx.state,plays:window.__impactPlays,peak:window.__impactPeak,loaded:a.loaded,failed:a.failed,buffers:[...a.buffers.keys()].filter(x=>x.includes('melee_hit_flesh')),events:g.director.log.filter(x=>x.startsWith('melee.'))};});
  console.log('REAL HIT AUDIO',JSON.stringify(audio));
  if(audio.peak<=.0001||!audio.buffers.length)throw Error('Landed hit did not produce a decoded, non-silent SFX waveform');
  await page.evaluate(()=>{const g=window.__game;g.pause();document.querySelector('#pause-menu')?.style.setProperty('display','none');});
  for(const [name,phase] of [['windup',.25],['contact',.42],['follow',.57]]){
    await page.evaluate(phase=>{const g=window.__game,p=g.sim.player;p.state='attack';p.attack=g.sim.heroDef().lights[0];const atk=p.attack;p.t=phase<.38?atk.startup*phase/.38:phase<.48?atk.startup+atk.active*(phase-.38)/.1:atk.startup+atk.active+atk.recovery*(phase-.48)/.52;g.sprites.clear();},phase);
    await page.waitForTimeout(150);await page.screenshot({path:`${out}/${name}.png`});
  }
  if(errors.length)throw Error(errors.join('\n'));
  if(await page.evaluate(()=>window.__game.renderer.gl.getError()))throw Error('WebGL error');
  await page.evaluate(()=>window.__game.stop());
  console.log('PASS actual landed-hit audio, authored sprite attack frames, pause and clean WebGL');
}finally{await browser.close();}
