// Main inspected every standing combat pose: all are grounded, not jumping.
// Register the source feet, so loose AI row placement cannot push them below
// the viewport. Preserve x, body scale, and every actual authored pose pixel.
import {readFileSync,writeFileSync} from 'node:fs';
const base='art-source/directional-sprites',json=p=>JSON.parse(readFileSync(p,'utf8').replace(/^\uFEFF/,''));
const plan=json(base+'/generation-plan.json'),layout=json('screenshots/directional-review/source-layouts/masked_servant-combat.json');
const job=plan.jobs.find(j=>j.id==='masked_servant-combat'),cells=layout.images[0].sources[0].cells;
job.sourcePivots=Array.from({length:8},(_,row)=>Array.from({length:12},(_,column)=>{
 const cell=cells.find(c=>c.row===row&&c.column===column),[x,y,w,h]=cell.inkRect;
 return [cell.sourcePivot[0],y+h];
}));
job.groundReview='2026-10-09 main viewed complete cleaned masked-servant combat source: all light/heavy/casting/block/hit poses retain planted boots. Their actual source ink-bottom registers the floor, without resizing anatomy or removing pixels. Deaths retain reviewed ink-bottom policy.';
writeFileSync(base+'/generation-plan.json',JSON.stringify(plan,null,2)+'\n');
console.log('Registered actual grounded servant combat feet.');
