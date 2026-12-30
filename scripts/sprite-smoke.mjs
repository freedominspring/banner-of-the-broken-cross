// Replacement for the runtime model-smoke probes. Run against a Vite dev server:
// node scripts/sprite-smoke.mjs [url] [optional screenshot directory]
// The Storm Leviathan is the campaign's only runtime character mesh.
import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const base = process.argv[2] ?? 'http://127.0.0.1:5173/';
const output = process.argv[3];
if (output) mkdirSync(output, { recursive: true });
const manifest = JSON.parse(readFileSync('assets/sprites/manifest.json', 'utf8'));
const spriteIds = Object.keys(manifest.characters).filter(id => id !== 'leviathan');
const firearmMeshes = new Set(Object.values(JSON.parse(readFileSync('src/game/data/firearm-models.json', 'utf8'))));
const stormAssets = new Set(['manifest.json', 'leviathan.b3d', 'clips-serpent-default.json', 'character-materials.png']);
const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined,
  args: ['--use-angle=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const failures = [], archiveRequests = [];
function url(params) { const u = new URL(base); u.search = new URLSearchParams({ nointro: '', rs: '.5', ...params }).toString(); return u.href; }
async function page(storm = false) {
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 } }); p.setDefaultTimeout(120000);
  p.on('pageerror', error => failures.push(error.message));
  p.on('console',message=>{if(message.type()==='error')console.error('BROWSER',message.text());});
  p.on('request', request => {
    const path = new URL(request.url()).pathname;
    const file = path.match(/\/models\/([^/]+)$/)?.[1];
    if (!file || firearmMeshes.has(file) || (storm && stormAssets.has(file))) return;
    if (/(\.b3d$|^(?:art-)?manifest\.json$|^clips.*\.json$|^character-materials\.)/i.test(file)) archiveRequests.push(request.url());
  });
  return p;
}
async function ready(p, hub = false) {
  await p.waitForFunction(hub => (hub ? window.__hub : window.__game)?.sprites.ready || document.querySelector('#sprite-load-error[role="alert"]'), hub);
  const errorBox = p.locator('#sprite-load-error[role="alert"]');
  const error = await errorBox.count() ? await errorBox.textContent() : null;
  if (error) throw new Error(error);
  await p.waitForFunction(hub => (hub ? window.__hub : window.__game)?.sprites.draws.length > 0, hub);
}
async function healthy(p, hub = false, storm = false) {
  const state = await p.evaluate(({ hub, ids }) => {
    const g = hub ? window.__hub : window.__game, lib = g.sprites;
    return { loaded: lib.chars.size, drawn: lib.draws.length, missing: ids.filter(id => !lib.has(id)),
      generated: [...lib.chars.values()].filter(c => c.procedural || !c.anims.size).map(c => c.id),
      errors: lib.errors, glError: g.renderer.gl.getError(), models: [...(g.renderer.models?.assets.keys() ?? [])],
      visibleError: document.querySelector('#sprite-load-error[role="alert"]')?.textContent };
  }, { hub, ids: spriteIds });
  const expectedModels = storm ? ['leviathan'] : [];
  if (state.errors.length || state.missing.length || state.generated.length || state.glError
      || state.models.join() !== expectedModels.join() || state.visibleError)
    throw new Error(JSON.stringify(state));
  return state;
}
async function frames(p) { await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))); }
async function screenshot(p, name) { if (output) await p.screenshot({ path: join(output, name + '.png') }); }

try {
  const horde = await page(); await horde.goto(url({ autoplay: '', god: '', hero: 'christian', companions: 'natalie,wayward' }));
  await ready(horde); console.log('HORDE', JSON.stringify(await healthy(horde)));
  // The original regression was the signature weapon, not equipped spoils.
  await horde.keyboard.down('KeyK');
  await horde.waitForFunction(()=>window.__game.sim.player.state==='charge' || document.querySelector('#sprite-load-error'));
  await healthy(horde); await horde.waitForTimeout(200); await healthy(horde);
  await horde.keyboard.up('KeyK');
  await horde.waitForFunction(()=>window.__game.sim.player.state==='attack' || document.querySelector('#sprite-load-error'));
  await healthy(horde);
  console.log('SIGNATURE INPUT',JSON.stringify(await horde.evaluate(()=>({hero:window.__game.sim.player.hero,state:window.__game.sim.player.state}))));
  await horde.evaluate(() => { window.__game.pause(); document.querySelector('#pause-menu')?.style.setProperty('display', 'none'); });
  await frames(horde);
  const stoppedFrames = await horde.evaluate(() => window.__game.sprites.draws.map(d => [d.entity,d.anim,d.frame]));
  await horde.waitForTimeout(180);
  const stable = await horde.evaluate(previous => JSON.stringify(previous) === JSON.stringify(window.__game.sprites.draws.map(d => [d.entity,d.anim,d.frame])), stoppedFrames);
  if (!stable) throw new Error('Sprite animation advanced behind pause');
  const facing = await horde.evaluate(() => {
    const lib = window.__game.sprites;
    // Combat retains eight authored views; peaceful AI clips intentionally use
    // a mirrored three-quarter view and must not be claimed as eight views.
    lib.begin(window.__game.sim.time);lib.actor(888888,'christian','light1',0,0,0,0,undefined,0,1,0,{phase:.4});
    const collect = yaw => { const calls = []; lib.emit({ sprite: (...args) => calls.push(args) }, yaw, [0,3,-10], 'smoke:'+yaw); return calls; };
    return { a: collect(0)[0].slice(6,10), b: collect(Math.PI)[0].slice(6,10), frames: lib.draws[0].frame };
  });
  if (JSON.stringify(facing.a) === JSON.stringify(facing.b)) throw new Error('Opposite cameras selected the same directional hero row');
  await horde.evaluate(() => {
    const g = window.__game, s = g.sim, t = s.playerTf;
    const ids = ['orc_grunt','orc_spearman','orc_shieldbearer','orc_archer','orc_brute','cultist_invoker','masked_servant','gray_hound','borrowed_courier','hooded_servant','hook_blade','shadow_binder','bead_thrower'];
    ids.forEach((id,i) => s.spawnEnemy(id,t.x+(i%5-2)*1.5,t.z+4+Math.floor(i/5)*2));
    ['hare','bull','owl','wolf','ram','serpent','raven','boar'].forEach((mask,i) => { const e=s.spawnEnemy('masked_eight',t.x+(i-4)*1.2,t.z+10); s.world.get(e,'enemy').mask=mask; });
    s.world.flush();
  });
  await frames(horde); await healthy(horde);
  const combat = await horde.evaluate(() => ({ ids: [...new Set(window.__game.sprites.draws.map(d=>d.id))], count:window.__game.sprites.draws.length }));
  if (combat.count < 24 || !combat.ids.includes('masked_eight_boar') || !combat.ids.includes('masked_eight_serpent'))
    throw new Error('Incomplete enemy sprite draw coverage: '+JSON.stringify(combat));
  const weapons = await horde.evaluate(() => {
    const g=window.__game, lib=g.sprites, t=g.sim.playerTf, results=[];
    const heroes=['christian','wayward','natalie','bard','aseel','kayfa','stone','amara','walter','edmund'];
    const styles=['short','sword','maul','staff','spear','bow','knives','oil','pistol','smg','rifle','shotgun','lmg','energy'];
    const actions=['idle','ready','run','light1','light2','light3','light4','light5','heavy','block','parry','cast','ranged','shoot','hit','downed','death','dodge','finisher','charge','font','reload'];
    for (const hero of heroes) for (const style of styles) for (const action of actions) {
      const id='weapon_'+style, expected=lib.get(hero).attachmentAliases?.[id] ?? id;
      lib.begin(g.sim.time); lib.actor(800000,hero,action,t.yaw,t.x,t.y,t.z,undefined,0,1,0,{phase:.38,attachment:id});
      const body=lib.draws[0], layer=lib.draws.find(d=>d.id===expected);
      results.push({hero,id,action,body:body.anim,drawn:!!layer || body.anim.endsWith('_'+id),
        aligned:!layer?.character.fullFrame || layer.frame===body.frame});
    }
    return results;
  });
  if (weapons.some(w=>!w.drawn || !w.aligned)) throw new Error('Equipped weapon layers are incomplete: '+JSON.stringify(weapons.filter(w=>!w.drawn || !w.aligned)));
  console.log('EQUIPMENT',JSON.stringify({samples:weapons.length,heroes:10,styles:14}));
  const signatures=await horde.evaluate(()=>{
    const g=window.__game,lib=g.sprites,t=g.sim.playerTf,results=[];
    for(const hero of ['christian','wayward','natalie','bard','aseel','kayfa','stone','amara','walter','edmund'])
      for(const action of ['idle','ready','run','light1','light2','light3','light4','light5','heavy','block','parry','cast','ranged','shoot','hit','downed','death','dodge','finisher','charge','font']) {
        lib.begin(g.sim.time);lib.actor(800001,hero,action,t.yaw,t.x,t.y,t.z,undefined,0,1,0,{phase:.38});
        results.push({hero,action,clip:lib.draws[0].anim});
      }
    return results;
  });
  console.log('SIGNATURES',JSON.stringify({samples:signatures.length,heroes:10}));
  await frames(horde); await screenshot(horde,'horde-sprites');
  await horde.evaluate(() => window.__game.stop()); await horde.close();

  const archive = await page(); await archive.goto(url({ hub: '' })); await ready(archive,true);
  console.log('ARCHIVE',JSON.stringify(await healthy(archive,true)));
  const archiveActors = await archive.evaluate(() => window.__hub.sprites.draws.map(d=>({id:d.id,anim:d.anim})));
  if (archiveActors.length!==5 || !archiveActors.some(a=>a.id==='copyist') || !archiveActors.some(a=>a.anim==='idle_unarmed'))
    throw new Error('Archive identities/unarmed pose incorrect: '+JSON.stringify(archiveActors));
  await screenshot(archive,'archive-sprites'); await archive.close();

  for (const mission of [1,2]) {
    const stormMission = mission === 1;
    const campaign = await page(stormMission); await campaign.goto(url({}));
    await campaign.waitForSelector('#title-menu');await campaign.keyboard.press('Enter');
    await campaign.click('#main-menu [data-id="new-game"]');await campaign.click('#new-game-menu [data-id="slot-0"]');
    await campaign.waitForSelector('#mode-menu');
    // Use the production launcher and a disposable browser-context profile.
    // This fixture marks Mission One beaten solely to test Mission Two.
    if(mission===2)await campaign.evaluate(()=>{
      const p=JSON.parse(localStorage.getItem('barbelo.profile'));p.campaign={completed:[1]};
      localStorage.setItem('barbelo.profile',JSON.stringify(p));
      const slots=JSON.parse(localStorage.getItem('barbelo.save-slots.v1'));slots.profiles[slots.active]=p;
      localStorage.setItem('barbelo.save-slots.v1',JSON.stringify(slots));
    });
    await campaign.click('#mode-menu [data-id="campaign"]');await campaign.waitForSelector('.campaign-map');
    await campaign.locator('.campaign-map .bh-row').nth(mission-1).click();
    await campaign.click('#campaign-mission-start [data-id="beginning"]');
    await campaign.waitForFunction(()=>!!window.__game);await campaign.evaluate(()=>{window.__game.sim.opts.godMode=true;});
    await ready(campaign); await campaign.evaluate(()=>window.__game.pause());
    const scenes = await campaign.evaluate(()=>window.__game.sim.scenes.length);
    for (let i=0;i<scenes;i++) {
      await campaign.evaluate(i=>{const s=window.__game.sim;s.setScene(i,false);s.time+=.02;s.npcs.step(.02);},i);
      await frames(campaign); await healthy(campaign, false, stormMission);
      const sequences = await campaign.evaluate(()=>window.__game.sim.storyScene.beats.filter(b=>b.sequence).map(b=>b.sequence));
      for (const sequence of sequences) for (const fraction of [.2,.65]) {
        await campaign.evaluate(({sequence,fraction})=>{const s=window.__game.sim;s.choreography.reset();s.choreography.start(sequence,'sprite-smoke',false);s.choreography.step(s.choreography.duration*fraction);s.time+=.02;}, {sequence,fraction});
        await frames(campaign); await healthy(campaign, false, stormMission);
      }
    }
    if (mission===1) {
      await campaign.evaluate(()=>{const s=window.__game.sim;s.choreography.reset();s.vision.start('natalie');s.vision.stageIndex=2;s.vision.step(.1,s.cmd);s.time+=.1;});
      await frames(campaign); await healthy(campaign, false, stormMission);
      const storm = await campaign.evaluate(() => {
        const game = window.__game;
        return { sprites: game.sprites.draws.map(draw => draw.id),
          meshes: game.renderer.models.draws.map(draw => draw.mesh.meta.id) };
      });
      if (storm.meshes.join() !== 'leviathan,leviathan,leviathan' || storm.sprites.includes('leviathan') || !storm.sprites.includes('natalie'))
        throw new Error('Storm identities did not render: '+JSON.stringify(storm));
      await screenshot(campaign,'storm-models');
    }
    console.log('CAMPAIGN',JSON.stringify({mission,scenes,...await healthy(campaign, false, stormMission)}));
    await screenshot(campaign,'mission-'+mission+'-sprites'); await campaign.evaluate(()=>window.__game.stop()); await campaign.close();
  }
  if (archiveRequests.length || failures.length) throw new Error(JSON.stringify({archiveRequests,failures}));
  console.log('PASS real sheets, independent camera facing, pause, all enemies, equipment, Archive, story sequences, scoped Storm models and clean WebGL');
} finally { await browser.close(); }
