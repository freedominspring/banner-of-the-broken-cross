// Merge individually persisted built-in-tool receipts; no image generation.
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
const root = 'art-source/directional-sprites';
const read = p => JSON.parse(readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
const plan = read(root + '/generation-plan.json');
const receipts = read(root + '/generated-files.json');
if (existsSync(root + '/receipt-parts')) for (const file of readdirSync(root + '/receipt-parts').filter(f => f.endsWith('.json')).sort()) {
  const part=read(root + '/receipt-parts/' + file),job=part.job,receipt=part.receipt??part;
  if(!receipt.asset||!receipt.id)throw Error('Invalid artwork receipt '+file);
  if (job) {
    const i = plan.jobs.findIndex(j => j.id === job.id);
    if (i < 0 || plan.jobs[i].character !== job.character) throw Error('Unknown artwork receipt identity ' + job.id);
    // Existing review settings and manual source layout corrections win.
    const previous = plan.jobs[i];
    const keys = ['sourceColumns','sourceRows','baseSourceRows','sourceBands','gridCuts','sourcePivots','bodyHeight','rowOverrides','rowMap','reviewedLayout'];
    if (previous.reviewedLayout) keys.push('clips','columns','rows');
    const manual = Object.fromEntries(keys.filter(k => k in previous).map(k => [k, previous[k]]));
    plan.jobs[i] = { ...job, ...manual };
  }
  const old = receipts.files.findIndex(r => r.asset === receipt.asset || (r.id === receipt.id && r.source === receipt.source));
  if (old < 0) receipts.files.push(receipt);
}
writeFileSync(root + '/generation-plan.json', JSON.stringify(plan, null, 2) + '\n');
writeFileSync(root + '/generated-files.json', JSON.stringify(receipts, null, 2) + '\n');
console.log(`${receipts.files.length} source receipts; ${new Set(receipts.files.map(r => r.id)).size} requested assets have drafts. Approval is still required before runtime ingestion.`);
