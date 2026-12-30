// A single recorded human exception, not a general skip-tests switch.
export function deferredPersonalQa(version, bindings) {
  if (version !== '0.27.1') throw Error('Personal runtime QA deferral is not authorized for v' + version);
  const keys = ['setupSha256', 'apkSha256', 'sharedIndexSha256', 'nativeMainSha256', 'voiceManifestSha256'];
  const hashes = {};
  for (const key of keys) {
    if (!/^[a-f0-9]{64}$/.test(bindings?.[key] ?? '')) throw Error('Invalid personal release binding: ' + key);
    hashes[key] = bindings[key];
  }
  return {version, status:'deferred-by-user', passed:false, checks:[],
    authorizationDate:'2026-10-17', authorizationThread:'private-approval-on-file',
    instruction:'Historical personal test deferral. Original approval retained privately.',
    decision:'docs/release-decisions/v0.27.1.json', personalUseOnly:true,
    deferred:['full-regression','installer-visible-ui','desktop-browser-gameplay','recorded-audio-runtime','android-runtime-controller-lifecycle','horde-icon-visual-review'],
    ...hashes};
}
export function validatePersonalQa(receipt, version, bindings) {
  const expected = deferredPersonalQa(version, bindings);
  if (JSON.stringify(receipt) !== JSON.stringify(expected)) throw Error('Personal release deferral is stale or altered');
  return expected;
}
