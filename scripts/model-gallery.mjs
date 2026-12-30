// Supplemental GPU visual QA, isolated to this disposable browser page.
// This uses the production renderer/meshes/actions, not a concept-art preview.
import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'node:fs';
const url = process.argv[2] ?? 'http://127.0.0.1:5175/';
const out = process.argv[3] ?? `screenshots/v${JSON.parse(readFileSync('package.json','utf8')).version}`; mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', args: ['--use-angle=swiftshader','--enable-webgl','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
try {
  const p = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  p.setDefaultTimeout(240000);
  const errors = []; p.on('pageerror', e => errors.push(e.message));
  if(process.argv.includes('--review-cast')) {
    // Only for checking finished exports while the offline full-cast rebuild
    // is running. Final release QA always loads the unmodified full roster.
    const roster=JSON.parse(readFileSync('assets/models/manifest.json','utf8'));
    const ids=['christian','wayward','natalie','edmund','bard','orc_grunt','masked_eight_hare','gray_hound'];
    roster.characters=Object.fromEntries(ids.map(id=>[id,roster.characters[id]]));roster.attachments={};roster.texture='character-materials.png';
    await p.route('**/models/manifest.json',route=>route.fulfill({json:roster}));
    console.log('REVIEW CAST ONLY: not complete-roster verification');
  }
  await p.goto(`${url}?autoplay&god&rs=1`,{waitUntil:'domcontentloaded'}); await p.waitForFunction(() => window.__game?.models.ready, null, { timeout: 240000 });
  await p.evaluate(() => {
    const g = window.__game, r = g.renderer, m = g.models;
    g.pause(); document.querySelector('#pause-menu')?.remove(); document.querySelector('#hud-root').style.visibility = 'hidden';
    Object.assign(g.sim.playerTf, { x: 0, px: 0, z: 5, pz: 5 });
    g.sim.arena.grid.raycast = () => 1; // Inspection floor has no Library walls.
    g.cam.settings.distance = 11; g.cam.settings.shoulder = 0; g.cam.pitch = .25; g.cam.snap(0, 0, 5, 0);
    const update = g.cam.update.bind(g.cam); g.cam.update = (...args) => { g.cam.settings.distance = 11; g.cam.settings.shoulder = 0; g.cam.settings.fov = 55; update(...args); };
    g.scene.fogDensity = .003; g.scene.library = false; g.scene.sunCol = [.65,.63,.62]; g.scene.skyCol = [.38,.4,.47];
    const verts = [];
    for (const [x,z] of [[-20,-20],[-20,30],[20,30],[-20,-20],[20,30],[20,-20]]) verts.push(x,-.04,z,0,1,0,.14,.15,.17,1,0);
    r.setWorld(new Float32Array(verts), 6); r.setDynamic(new Float32Array(),0); r.setDynamic = () => {};
    const begin = m.begin.bind(m), actor = m.actor.bind(m); m.begin = () => {}; m.actor = () => {};
    window.__gallery = phase => {
      begin(g.sim.time + phase + 1);
      const roster = ['christian','wayward','natalie','edmund','bard','orc_grunt','masked_eight_hare','gray_hound'];
      roster.forEach((id,i) => actor(700000+i, id, i===3 ? 'heavy' : i===2 ? 'cast' : i>=5 ? 'attack' : `light${i%5+1}`, Math.PI, (i%4-1.5)*2.7, 0, 2+Math.floor(i/4)*4.1, [1,1,1,1],0,1,0,{ phase, token: String(phase) }));
      // With an explicit inspection pose there is no cross-fade from another frame.
      roster.forEach((id,i) => actor(710000+i, id, i===3 ? 'heavy' : i===2 ? 'cast' : i>=5 ? 'attack' : `light${i%5+1}`, Math.PI, (i%4-1.5)*2.7, 0, 2+Math.floor(i/4)*4.1, [1,1,1,1],0,1,0,{ phase }));
      m.draws.splice(0,roster.length);
    };
    window.__castBatch = (ids,attachments=false,unarmed=false) => {
      // The inspection cycles the entire cast, unlike one live arena. Keep
      // its disposable software-GL cache bounded to the currently shown batch.
      for(const mesh of m.meshes.values()){r.gl.deleteVertexArray(mesh.vao);r.gl.deleteBuffer(mesh.buffer);}m.meshes.clear();m.clear();
      begin(g.sim.time+2);
      ids.forEach((id,i)=> {
        const model=attachments?'christian':id,meta=m.assets.get(model).meta;
        const scale=meta.rig==='serpent'?.055:meta.rig==='bird'?5:meta.rig==='instrument'?3:1;
        actor(720000+i,model,'idle',Math.PI,(i%4-1.5)*2.7,0,2+Math.floor(i/4)*4.1,[1,1,1,1],0,scale,0,{phase:.2,...(attachments?{attachment:id}:{unarmed:unarmed||m.roster.characters[id].weapon==='none'})});
      });
      let label=document.querySelector('#cast-review-label');
      if(!label){label=document.createElement('div');label.id='cast-review-label';label.style.cssText='position:fixed;bottom:12px;left:12px;color:#eee;background:#181818dd;padding:10px;font:15px sans-serif;pointer-events:none;z-index:99999';document.body.append(label);}
      label.textContent=ids.join(' / ')+' — actual game renderer; bird/instrument enlarged, leviathan reduced for inspection';
    };
    window.__gallery(.18);
  });
  await p.waitForTimeout(1800); await p.screenshot({ path: `${out}/gpu-windup.png` });
  await p.evaluate(() => window.__gallery(.44)); await p.waitForTimeout(500); await p.screenshot({ path: `${out}/gpu-strike.png` });
  await p.evaluate(() => window.__gallery(.75)); await p.waitForTimeout(500); await p.screenshot({ path: `${out}/gpu-followthrough.png` });
  await p.evaluate(()=>window.__castBatch(['christian','wayward','natalie','bard'],false,true));await p.waitForTimeout(300);await p.screenshot({path:`${out}/gpu-unarmed.png`});
  if(process.argv.includes('--full-roster')) {
    const roster=await p.evaluate(()=>({characters:Object.keys(window.__game.models.roster.characters),attachments:Object.keys(window.__game.models.roster.attachments)}));
    for(const [kind,ids] of Object.entries(roster))for(let start=0;start<ids.length;start+=8){
      await p.evaluate(({batch,equipment})=>window.__castBatch(batch,equipment),{batch:ids.slice(start,start+8),equipment:kind==='attachments'});
      await p.waitForTimeout(300);await p.screenshot({path:`${out}/cast-${kind}-${String(start/8+1).padStart(2,'0')}.png`});
      console.log('RENDERED',kind,ids.slice(start,start+8).join(','));
    }
    console.log(`PASS all ${roster.characters.length} character and ${roster.attachments.length} equipped-attachment inspection renders`);
  }
  const error = await p.evaluate(() => window.__game.renderer.gl.getError());
  if (errors.length || error) throw new Error(JSON.stringify({ errors, error }));
  console.log('PASS actual GPU meshes: windup, strike and follow-through gallery');
} finally { await browser.close(); }
