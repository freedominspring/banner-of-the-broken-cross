import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';

const authorizations = new Map([
  ['0.25.0', {date:'2026-10-12', reason:'User explicitly deferred emulator testing and will test Android later.'}],
  ['0.26.2', {date:'2026-10-14', reason:'User explicitly deferred emulator testing for v0.26.2 only; installer-only patch, Android gameplay unchanged.', baseline:'v0.26.1'}],
  ['0.27.1', {date:'2026-10-17', reason:'User explicitly requested the personal v0.27.1 build and Windows/S25 installation, will test later and bypassed remaining runtime testing restrictions; docs/release-decisions/v0.27.1.json. Runtime is changed and untested, not an unchanged-runtime baseline.'}],
]);
export function deferredAndroidQa(version, apkSha256, sharedIndexSha256) {
  const authorization=authorizations.get(version);
  if(!authorization)throw Error('Android QA deferral is not authorized for v'+version);
  for(const hash of [apkSha256,sharedIndexSha256])if(!/^[a-f0-9]{64}$/.test(hash))throw Error('Invalid deferred artifact hash');
  return {version,status:'deferred-by-user',passed:false,errors:[],checks:[],emulatorVerified:false,physicalDeviceTested:false,
    apkSha256,sharedIndexSha256,authorizationDate:authorization.date,reason:authorization.reason,
    ...(authorization.baseline?{unchangedRuntimeBaseline:authorization.baseline}:{})};
}
export function validateAndroidQa(receipt,version) {
  if(receipt?.version!==version)throw Error('Android QA version mismatch');
  if(receipt.status==='deferred-by-user') {
    const expected=deferredAndroidQa(version,receipt.apkSha256,receipt.sharedIndexSha256);
    for(const key of Object.keys(expected))if(JSON.stringify(receipt[key])!==JSON.stringify(expected[key]))throw Error('Invalid explicit Android deferral: '+key);
    return 'deferred-by-user';
  }
  if(receipt.passed!==true||receipt.errors?.length!==0)throw Error('Exact Android runtime QA is required');
  return 'passed';
}
export function verifyInstallerOnlyAndroidDeferral(root,version) {
  const authorization=authorizations.get(version);
  if(!authorization)throw Error('Android QA deferral is not authorized for v'+version);
  if(!authorization.baseline)return;
  const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']});
  if(git('cat-file','-t',authorization.baseline).trim()!=='tag')throw Error('Android deferral baseline must be an annotated release');
  const paths=['src','android','desktop-native','content','assets','art','art-source','index.html','vite.config.ts','tsconfig.json'];
  git('diff','--quiet',authorization.baseline,'--',...paths);
  if(git('ls-files','--others','--exclude-standard','--',...paths).trim())throw Error('Untracked runtime files invalidate installer-only deferral');
  // Only release-number metadata may change in dependency manifests.
  for(const file of ['package.json','package-lock.json']) {
    const before=JSON.parse(git('show',authorization.baseline+':'+file)),after=JSON.parse(readFileSync(join(root,file),'utf8'));
    for(const data of [before,after]){delete data.version;if(data.packages?.[''])delete data.packages[''].version;}
    if(JSON.stringify(before)!==JSON.stringify(after))throw Error('Dependency/runtime changes invalidate installer-only deferral: '+file);
  }
}
