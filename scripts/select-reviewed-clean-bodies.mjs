// Select ALL32 reviewed clean-hand bodies only after human approval/integration.
// Originals, prompts, registrations and rejected candidates remain immutable.
import assert from 'node:assert/strict';
import {readFileSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const base='art-source/directional-sprites';
const json=p=>JSON.parse(readFileSync(p,'utf8').replace(/^\uFEFF/,''));
const hash=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
const files=json(base+'/generated-files.json');
const reports=['hero','npc'].map(name=>json(base+'/'+name+'-clean-body-integration.json'));
const records=reports.flatMap(r=>r.records);
assert.equal(records.length,32);assert.equal(new Set(records.map(r=>r.character)).size,32);
for(const r of records){
  assert.equal(r.approved,true);assert.equal(r.reviewedRuntimeCells,96);
  assert.equal(hash(r.asset),r.assetSha256);assert.equal(hash(r.policy),r.policySha256);
  const reg=json(r.gripRegistration),policy=json(r.policy);
  assert.equal(policy.humanApproval.approvedBy,'MAIN');assert.equal(reg.actualbodyHash,r.actualbodyHash);
  assert.equal(reg.missing.length,0);assert(reg.cells.every(c=>c.valid));
  assert.deepEqual(reg.sourceToPackingOffset,r.sourceToPackingOffset);
  const selected=files.files.filter(f=>f.selected&&f.id===r.jobId);
  assert.equal(selected.length,1,'Unique selected receipt required: '+r.jobId);
  const f=selected[0];
  f.previousRegisteredAsset??=f.asset;f.previousGripRegistration??=f.gripRegistration;
  f.asset=r.asset;f.gripRegistration=r.gripRegistration;f.cleanBodyPolicy=r.policy;
  f.cleanBodyApproved=true;f.reviewStatus='approved';f.reviewedSha256=r.assetSha256;
  f.cleanHandProvenance=base+'/clean-hand-artwork.json';
  f.review='Main reviewed canonical identity, all eight views, ALL96 runtime combat cells, actual painted primary/independent secondary palms and safe occlusion on 2026-10-09. Marker-free AI hand repair; immutable originals retained. Final packing/GPU fit remain separate gates.';
}
writeFileSync(base+'/generated-files.json',JSON.stringify(files,null,2)+'\n');
console.log('SELECTED_REVIEWED_CLEAN_BODIES 32; final packing/GPU gates still required.');
