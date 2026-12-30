// Generated packing evidence is losslessly compacted, never dropped or rounded.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
const path='art-source/directional-sprites/packing-report.json';
const old=readFileSync(path,'utf8').replace(/^\uFEFF/,'');
const value=JSON.parse(old),compact=JSON.stringify(value)+'\n';
assert.deepEqual(JSON.parse(compact),value);
writeFileSync(path,compact);
console.log(`PACKING_REPORT_LOSSLESS ${Buffer.byteLength(old)} -> ${Buffer.byteLength(compact)} bytes`);
