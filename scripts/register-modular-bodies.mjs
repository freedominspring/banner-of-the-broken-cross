// Reproducible registration from AI-authored dots. Never fills absent attack
// anchors. Missing hit/fall grips intentionally hide equipment for that pose.
import {readdirSync,existsSync,readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
const folder='art-source/directional-sprites/generated';
for(const file of readdirSync(folder).filter(f=>f.includes('-modular-body-')&&f.endsWith('.png'))){
 const id=file.split('-modular-body-')[0],layout='screenshots/directional-review/source-layouts/'+id+'-combat.json';
 const actual=existsSync(layout)?JSON.parse(readFileSync(layout,'utf8').replace(/^\uFEFF/,'')):null;
 if(process.argv.includes('--actual-layout')&&!actual){console.log(JSON.stringify({file,pending:'actual source layout'}));continue;}
 const args=['scripts/extract-sprite-grips.mjs',folder+'/'+file,String(actual?.images[0]?.sources[0]?.columns??12),'8','--hide-unregistered-reactions'];
 if(actual)args.push('--layout',layout,'--job',id+'-combat');
 const overrides='art-source/directional-sprites/'+id+'-grip-overrides.json';
 if(existsSync(overrides))args.push('--overrides',overrides);
 const r=spawnSync(process.execPath,args,{encoding:'utf8',timeout:90000});
 console.log(JSON.stringify({file,code:r.status,result:r.stdout.trim(),error:r.stderr.trim()}));
 if(r.error)throw r.error;
}
