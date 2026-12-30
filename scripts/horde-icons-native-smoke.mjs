// Actual packaged WebGL/native runtime, all nine storeys and real rack purchases.
// Only synthetic QA state is changed; --native-test refuses existing profiles.
import assert from 'node:assert/strict';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {_electron} from 'playwright';
const root=resolve(import.meta.dirname,'..'),version=JSON.parse(readFileSync(join(root,'package.json'))).version;
const output=resolve(process.env.BANNER_PC_WORKDIR??'','icons-native');
if(!/^D:\\/i.test(output))throw Error('Explicit D PC work directory required');mkdirSync(output,{recursive:true});
const electron=await _electron.launch({executablePath:join(root,'desktop-native/build/runtime/broken-cross-native.exe'),args:['--native-test'],timeout:120000});
const rows=[],errors=[];let checks=0;
try {
  const page=await electron.firstWindow({timeout:120000});page.setDefaultTimeout(120000);page.on('pageerror',e=>errors.push(e.message));
  await page.waitForSelector('#title-menu');
  await page.evaluate(()=>window.__BARBELO_DESKTOP__.invoke('set_game_display',{mode:'windowed'}));
  await page.goto('game://local/?autoplay&god&nointro&rs=.5');await page.waitForFunction(()=>window.__game?.sprites.ready&&window.__game.sprites.draws.length>0);
  await page.evaluate(()=>{const g=window.__game,s=g.sim;g.barks.stop();g.chatterSpeech.clear();s.valor=1000000;s.opts.rank=50;s.phase='intermission';s.phaseT=100000;s.stats.roundsSurvived=100;});
  const travel=async to=>{
    const actual=await page.evaluate(to=>{
      const s=window.__game.sim,from=s.floor,side=Math.sign(to-from),entry=s.interactables.find(i=>i.ref===(side>0?'up':'down'));
      s.phase='intermission';s.phaseT=100000;s.unlocked.add(to);Object.assign(s.playerTf,{x:entry.x,px:entry.x,z:entry.z,pz:entry.z,y:from*12,py:from*12});
      for(const c of s.companions){c.state='active';Object.assign(s.world.get(c.e,'tf'),s.playerTf);}
      if(!s.beginStair(to))throw Error('Real stair entry refused');
      Object.assign(s.playerTf,{x:-side*8,px:-side*8,z:-23.8,pz:-23.8,y:to*12,py:to*12});
      for(const c of s.companions)Object.assign(s.world.get(c.e,'tf'),s.playerTf);
      s.finishStair();s.phase='intermission';s.phaseT=100000;s.floorState.clears=1;
      return {floor:s.floor,stair:s.stair};
    },to);assert.equal(actual.floor,to);assert.equal(actual.stair,null);
  };
  const inspect=async floor=>{
    const before=await page.evaluate(()=>{
      const g=window.__game,s=g.sim,it=s.interactables.find(i=>i.id==='floor-rack-0');if(!it)throw Error('No authored rack');
      // As in the focused floor fixture, qualify rack transactions after the
      // actual room doors are open. Sign rendering itself does not unlock rooms.
      s.arena.doors.forEach((_,index)=>s.openDoor(index));
      s.player.spoils=[null,null];s.player.meleeSlot=-1;s.player.gunSlot=0;
      // Adjacent libraries remain visible through the stairs and reuse rack
      // IDs. Select the actual current-floor record, never the peer's record.
      const displays=s.wallDisplays().filter(d=>d.floor===s.floor),d=displays.find(d=>d.id===it.id);if(!d)throw Error('Missing actual price/icon');
      const collision=Array.from(s.arena.grid.solid),map=JSON.stringify({interactables:s.arena.interactables,doors:s.arena.doors});
      const dx=it.x-d.x,dz=it.z-d.z,n=Math.hypot(dx,dz)||1;
      const x=d.x+dx/n*2.8,z=d.z+dz/n*2.8;
      Object.assign(s.playerTf,{x,px:x,z,pz:z,y:s.floor*12,py:s.floor*12});
      g.cam.snap(x,s.floor*12,z,Math.atan2(d.x-x,d.z-z));g.cam.pitch=-.03;s.player.state='free';
      window.__iconPurchase={it,display:d,valor:s.valor,collision,map};
      return {floor:s.floor,display:d,weapon:it.ref,all:displays.map(d=>({id:d.id,name:d.name,cost:d.cost,icon:d.icon.key}))};
    });
    assert.equal(before.floor,floor);assert.equal(before.display.icon.key,'weapon:'+before.weapon);assert.ok(before.all.length>=12);checks+=2;
    await page.waitForTimeout(500);await page.screenshot({path:join(output,`floor-${floor}-rack.png`)});
    if(process.argv.includes('--hold-visual')&&floor===0){console.log('ICON VISUAL READY: floor 0 authored rack; send Enter to continue.');await new Promise(r=>process.stdin.once('data',r));}
    const after=await page.evaluate(()=>{
      const g=window.__game,s=g.sim,q=window.__iconPurchase,all=s.interactables;
      Object.assign(s.playerTf,{x:q.it.x,px:q.it.x,z:q.it.z,pz:q.it.z});s.player.state='free';s.player.aiming=false;s.player.interactT=0;s.player.interactTarget=null;
      s.interactables=[q.it];for(let i=0;i<6;i++)s.step(.1,{...g.cmd,interactHeld:true,interactPress:false,moveX:0,moveY:0});s.interactables=all;
      return {spent:q.valor-s.valor,owned:s.player.spoils.some(w=>w?.def.id===q.it.ref),prompt:s.promptText,state:s.player.state,aiming:s.player.aiming,zoneOpen:s.zoneOpen(s.zoneIndex(q.it.zone)),position:{...s.playerTf},interaction:q.it,collisionUnchanged:JSON.stringify(q.collision)===JSON.stringify(Array.from(s.arena.grid.solid)),mapUnchanged:q.map===JSON.stringify({interactables:s.arena.interactables,doors:s.arena.doors})};
    });
    assert.equal(after.spent,before.display.cost,JSON.stringify(after));assert.equal(after.owned,true);assert.equal(after.collisionUnchanged,true);assert.equal(after.mapUnchanged,true);checks+=4;
    rows.push({floor,before,after});console.log(`PASS actual floor ${floor} icon, exact Valor purchase and unchanged map/collision`);
  };
  await inspect(0);for(let f=1;f<=4;f++){await travel(f);await inspect(f);}for(let f=3;f>=-4;f--){await travel(f);if(f<0)await inspect(f);}
  assert.deepEqual(errors,[]);checks++;
  const data=await electron.evaluate(({app})=>app.getPath('userData'));
  const native=readFileSync(join(data,'native-renderer.log'),'utf8').trim().split('\n').map(JSON.parse);assert.ok(native.some(r=>r.ready));assert.ok(!native.some(r=>r.fatal||r.paintError||r.rendererGone));checks++;
  const hash=file=>createHash('sha256').update(readFileSync(file)).digest('hex');
  writeFileSync(join(output,'smoke.json'),JSON.stringify({passed:true,version,checks,rows,errors,nativeProfile:data,realHardwareControllersTested:false,
    fixture:'Real runtime; synthetic intermission/Valor, fresh empty spoil slots per floor, opened room doors and direct stair-landing placement. Continuous stair walking is covered by focused simulation tests.',
    sharedIndexSha256:hash(join(root,'dist/index.html')),mainSha256:hash(join(root,'desktop-native/main.cjs'))},null,2));
  console.log(`Actual native Horde icon smoke: ${checks} checks passed`);
}finally{await electron.close();}
