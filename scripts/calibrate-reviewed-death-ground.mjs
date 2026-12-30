// Main review: falling/rest artwork is lying on the floor, not airborne.
// Align actual lowest body pixels to ground; translate only, never resize poses.
import {readFileSync,writeFileSync} from 'node:fs';
const path='art-source/directional-sprites/generation-plan.json';
const plan=JSON.parse(readFileSync(path,'utf8'));
for(const job of plan.jobs.filter(j=>j.kind==='combat'&&j.character!=='orc_grunt')){
 job.deathGroundAlignment='ink-bottom';
 job.groundReview='Main visually reviewed the authored falling/rest action strips and creature sequences. Their lowest body pixels belong on the floor. Death-only translation corrects source-sheet placement without stretching or synthesizing anatomy; standing and gait vertical motion retain their authored baseline.';
}
writeFileSync(path,JSON.stringify(plan,null,2)+'\n');
console.log('Reviewed floor contact applied to '+plan.jobs.filter(j=>j.deathGroundAlignment).length+' combat sources');
