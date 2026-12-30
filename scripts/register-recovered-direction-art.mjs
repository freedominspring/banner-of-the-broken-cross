// Curated identity associations verified personally against the reference and
// first-pose/eight-view contact sheets. Never selects unseen/generated files.
import { readFileSync, writeFileSync } from 'node:fs';
const root = 'art-source/directional-sprites';
const json = p => JSON.parse(readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
const plan = json(root + '/generation-plan.json'), receipts = json(root + '/generated-files.json');
const recovery = json('screenshots/directional-review/recovery-order.json').order;
const associations = [
  ['orc_grunt','f31ee0b1-1ad4-4c12-a8a4-11afceb50e46'],
  ['orc_archer','f2dbc63c-e8b8-4f45-8995-608fe7c109c0'],
  ['masked_eight_hare','a0aeda29-4f5b-45fa-9fa0-93a48d1846a5'],
  ['orc_brute','7b1c7c8e-05d5-4ebb-bb31-ec5b40a5d972'],
  ['hooded_servant','6ed47ed0-86be-4750-81d1-5bbcab0c7fbb'],
  ['masked_eight','a047c8d2-1fdd-4ba7-9a14-620008677bee'],
  ['hook_blade','e5f194d1-7ac7-49c5-9600-ab8b4bfe935f'],
  ['kayfa','b345c678-adbf-46c7-9850-51e7ea64cc0c'],
  ['shadow_binder','7d55fdb5-054d-4c3d-b030-2bdab53f52bc'],
  ['stone','097b8ea2-9780-4785-a763-5a3361aca0de'],
  ['aseel','6e307142-cf54-4f08-af2f-d5d7d000e517'],
  ['bead_thrower','68a33014-5639-4b25-924c-fc4814832326'],
  ['tavern_seamstress','e96b4db2-c4bf-4597-b4a2-387296a33559'],
  ['amara','c4d0614a-1e57-4a86-b017-97a0b19184de'],
  ['walter','3761f859-01be-4c5d-8ed6-97226b4829a8'],
  ['tavern_watchman','556f741e-93c5-48ff-9476-7521773b1498'],
];
for (const [character, uuid] of associations) {
  const id = character + '-locomotion', job = plan.jobs.find(j => j.id === id);
  const file = 'recovered-exec-' + uuid + '.png', review = recovery.find(r => r.filename === file);
  if (!job || review?.observedRows !== 8 || !review.observedColumnsByRow.every(c => c === review.observedColumnsByRow[0])) throw Error('Layout needs manual review: ' + id);
  const columns = review.observedColumnsByRow[0];
  if (![10,11].includes(columns)) throw Error('Unexpected recovered columns: ' + id);
  job.sourceColumns = columns; job.reviewedLayout = true;
  if (columns === 11) for (const clip of job.clips) clip.sourceColumns = clip.name === 'idle' ? [0,1] : clip.name === 'run' ? [3,4,5,6,7,8] : [9,10];
  const asset = root + '/generated/' + file;
  if (!receipts.files.some(r => r.asset === asset)) receipts.files.push({ id,
    source: 'generated-images/exec-' + uuid + '.png',
    asset, selected: false, reviewStatus: 'directions-approved',
    review: '2026-10-08 main visual review: canonical identity and all eight genuinely rotated views confirmed; chronological association visually checked including timestamp ties. Gait, edge cleanup and packing checks pending.', prompt: job.prompt });
}
writeFileSync(root + '/generation-plan.json', JSON.stringify(plan, null, 2) + '\n');
writeFileSync(root + '/generated-files.json', JSON.stringify(receipts, null, 2) + '\n');
console.log('Registered 16 visually associated AI sources; none is automatically approved for runtime.');
