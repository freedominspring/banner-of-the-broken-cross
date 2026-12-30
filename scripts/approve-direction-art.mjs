// This records main's completed HUMAN review, never performs/infers it.
// Re-running requires the explicit flag and unchanged selected source artwork.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
if(!process.argv.includes('--main-reviewed-2026-10-09'))throw Error('Explicit completed main visual review required');
const base='art-source/directional-sprites',json=p=>JSON.parse(readFileSync(p,'utf8').replace(/^\uFEFF/,''));
const plan=json(base+'/generation-plan.json'),receipts=json(base+'/generated-files.json');
const exceptions=new Set(plan.userApprovedArtworkExceptions.map(e=>e.character));
if(exceptions.size!==1||!exceptions.has('orc_grunt'))throw Error('Only user-approved orc-grunt artwork exception');
const selected=receipts.files.filter(r=>r.selected&&!exceptions.has(plan.jobs.find(j=>j.id===r.id)?.character));
if(selected.length!==126||new Set(selected.map(r=>r.id)).size!==126)throw Error('Incomplete selected new art');
const hashes=[];
for(const r of selected){
 const job=plan.jobs.find(j=>j.id===r.id);if(!job)throw Error('Unplanned selected source');
 if(r.gripRegistration){const grip=json(r.gripRegistration);if(grip.missing.length||grip.cells.some(c=>!c.valid))throw Error('Incomplete authored equipment registration '+r.id);}
 r.reviewStatus='approved';
 r.review=r.cleanBodyApproved
  ? 'Main human review complete 2026-10-09: canonical identity, all eight views and ALL96 runtime combat cells of the marker-free AI hand repair. Actual painted primary/independent secondary palms reviewed; occluded hands explicitly hidden. Immutable source and finite alpha-cleanup provenance retained. Final packing/GPU equipment fit remain separate gates.'
  : 'Main human review complete 2026-10-09: canonical references, all-eight-view source galleries, attack/idle identity galleries, real direction repair strips, natural creature sources, and enlarged edge/hand close-ups. Semantic directions and consistent species/identity approved. Mechanical all-roster checks and live GPU/equipment fit remain separate release gates.';
 r.reviewedSha256=createHash('sha256').update(readFileSync(r.asset)).digest('hex');
 hashes.push({id:r.id,character:job.character,asset:r.asset,sha256:r.reviewedSha256});
}
writeFileSync(base+'/generated-files.json',JSON.stringify(receipts,null,2)+'\n');
writeFileSync(base+'/visual-review.json',JSON.stringify({schema:'directional-art-human-review-v1',reviewedAt:'2026-10-09',reviewer:'main',
 evidence:['screenshots/directional-review/all-eight-view-001.png through all-eight-view-030.png',
 'screenshots/directional-review/modular-grips/identities-01.png through identities-08.png',
 'screenshots/directional-review/modular-grips/missing-01.png through missing-05.png',
 'screenshots/directional-review/edge-contacts/christian-locomotion/contact-sheet.png',
 'screenshots/directional-review/source-edges/',
 'Original spacious Sparrow/Grayhound and all five natural creature combat sources; five actual replacement direction strips',
 'screenshots/directional-review/clean-body-grips/ and npc-clean-body-proposals/: all32 humanoids, ALL96 combat poses each',
 'art-source/directional-sprites/clean-hand-artwork.json and approved clean-body-policies/; Christian23-pixel alpha-only mask receipt'],
 geometry:'Source rectangles/lossless scale-1 regrids and whole-source physical calibration, never mirrored/repeated views or per-pose anatomical resizing.',
 exception:plan.userApprovedArtworkExceptions,selected:hashes},null,2)+'\n');
console.log('Recorded human review for126selected atlases /89newidentities; retained user-approvedorcgrunt.');
