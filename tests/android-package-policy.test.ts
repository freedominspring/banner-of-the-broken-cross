import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { androidActivityClass, androidPackageId, androidSigningCertificateSha256 } from '../scripts/android-signing-policy.mjs';

const source = (name: string) => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
describe('shared Android release and private test boundaries', () => {
  it('bounds heap and class metadata separately for combined release/debug/test builds', () => {
    const build = source('scripts/android-build.mjs');
    expect(build).toContain('BARBELO_ANDROID_METASPACE_MB??384');
    expect(build).toContain('metaspace<192||metaspace>768');
    expect(build).toContain('MaxMetaspaceSize=${metaspace}m');
    expect(build).toContain('heap<256||heap>2048');
  });
  it('packages the shared frontend offline with hardware rendering and optional controllers', () => {
    const manifest = source('android/app/src/main/AndroidManifest.xml'), gradle = source('android/app/build.gradle');
    expect(manifest).not.toContain('android.permission.INTERNET'); expect(manifest).toContain('android:hardwareAccelerated="true"');
    expect(manifest).toContain('android:screenOrientation="sensorLandscape"'); expect(manifest).toContain('android.hardware.gamepad" android:required="false"');
    expect(gradle).toContain("namespace 'com.barbelo.horde.android'"); expect(gradle).toContain('applicationIdSuffix'); expect(gradle).toContain('dist');
    expect(gradle).toContain('minSdk 29'); expect(gradle).toContain('targetSdk 35');
    expect(gradle).toContain("tasks.register('generateAndroidNotices')"); expect(gradle).toContain('releaseRuntimeClasspath');
    expect(gradle).toContain('ANDROID-THIRD-PARTY-LICENSES.txt'); expect(gradle).toContain('Review missing runtime license');
  });
  it('uses a separate production app and launches the activity in its stable Java namespace', () => {
    const gradle = source('android/app/build.gradle');
    const smoke = source('scripts/android-smoke.mjs');
    expect(androidPackageId).toBe('com.barbelo.horde.android.recovery');
    expect(androidActivityClass).toBe('com.barbelo.horde.android.MainActivity');
    expect(androidSigningCertificateSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(gradle).toContain("'release-identity.json'");
    expect(gradle).toContain('applicationId releaseIdentity.packageId');
    expect(smoke).toContain('activity = androidActivityClass');
  });
  it('debug scene/controller injection cannot be used by the release shell', () => {
    const java = source('android/app/src/main/java/com/barbelo/horde/android/MainActivity.java');
    expect(java).toContain('WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)');
    expect(java).toContain('String query=BuildConfig.DEBUG?'); expect(java).toContain('if(!BuildConfig.DEBUG)return;String test=');
    expect(java).toContain('debugController(String packet){if(BuildConfig.DEBUG)');
    expect(java).toContain('getOnBackInvokedDispatcher().registerOnBackInvokedCallback(');
    expect(java).toContain('public void onBackPressed(){event("back",false);}');
    expect(java).toContain('MIXED_CONTENT_NEVER_ALLOW'); expect(java).toContain('settings.setAllowFileAccess(false)'); expect(java).toContain('settings.setAllowContentAccess(false)');
    expect(java).toContain('request.deny()'); expect(java).toContain('"appassets.androidplatform.net".equals(url.getHost())');
    expect(java).toContain('onRenderProcessGone(WebView view, RenderProcessGoneDetail detail)');
    expect(java).toContain('removeView(view)'); expect(java).toContain('if(web==view)web=null; view.destroy()');
    expect(java).toContain('if(web!=null){web.removeJavascriptInterface');
  });
  it('requires a successful exact-APK QA receipt before publication and guards destructive output paths', () => {
    const release = source('scripts/windows-release.mjs'), build = source('scripts/android-build.mjs');
    expect(release).toContain('await verifyAndroidSmoke()'); expect(release).toContain('receipt.passed !== true'); expect(release).toContain('receipt.apkSha256 !== hash.digest');
    expect(release).toContain('receipt.sharedIndexSha256 !== html'); expect(release).toContain('lstatSync(releaseRoot).isSymbolicLink()');
    expect(release.indexOf('Release output path is outside')).toBeLessThan(release.indexOf('rmSync(releaseRoot'));
    const signing = source('scripts/android-signing-policy.mjs');
    expect(signing).toContain("join(root, 'backups', 'android-signing')");
    expect(signing).toContain('never generate a replacement for this update');
    expect(build).toContain('existingAndroidSigning(root,process.env.BARBELO_ANDROID_SIGNING_DIR)');
    expect(build.indexOf('const signingMaterial=')).toBeLessThan(build.indexOf('const executable=await gradle()'));
    expect(build).not.toContain('genkeypair'); expect(build).not.toContain('randomBytes');
    expect(build).toContain('verifyAndroidSigningIdentity(cert)'); expect(build).toContain('metadata.version!==version');
  });
  it('records only explicitly authorized deferrals honestly, with unchanged-runtime guards', () => {
    const release = source('scripts/windows-release.mjs'), policy = source('scripts/android-qa-policy.mjs');
    expect(release).toContain("process.argv.includes('--defer-android-qa')");
    expect(release).toContain('verifyInstallerOnlyAndroidDeferral(root,version)');
    expect(policy).toContain("['0.25.0'"); expect(policy).toContain("['0.26.2'"); expect(policy).not.toContain("['0.26.3'");
    expect(policy).toContain("status:'deferred-by-user',passed:false,errors:[],checks:[],emulatorVerified:false,physicalDeviceTested:false");
    expect(policy).toContain("git('diff','--quiet',authorization.baseline");
    expect(policy).toContain('Untracked runtime files invalidate'); expect(policy).toContain('Dependency/runtime changes invalidate');
    expect(release).toContain('qa:receipt');
    expect(release).toContain("return {...receipt,status:'passed'}");
    const publisher = source('scripts/publish-latest.mjs');
    expect(publisher).toContain("validateAndroidQa(candidate.androidQa,version)==='deferred-by-user'");
    expect(publisher).toContain('verifyInstallerOnlyAndroidDeferral(root,version)');
    expect(policy).toContain("if(receipt.passed!==true||receipt.errors?.length!==0)throw Error('Exact Android runtime QA is required')");
  });
  it('keeps emulator mutations on one owned serial/server/AVD and refuses insufficient RAM', () => {
    const smoke = source('scripts/android-smoke.mjs');
    expect(smoke).toContain("serial = 'emulator-5580', serverPort = '5047'"); expect(smoke).toContain('ANDROID_ADB_SERVER_PORT: serverPort');
    expect(smoke).toContain("ANDROID_EMULATOR_HOME: avdHome"); expect(smoke).toContain('free < 3072'); expect(smoke).toContain("'-no-window'");
    expect(smoke).not.toContain("'pm', 'clear'"); expect(smoke).not.toContain("'uninstall'");
    expect(smoke).toContain('APK frontend is stale'); expect(smoke).toContain("'Input.dispatchTouchEvent'"); expect(smoke).toContain("device('install', '-r', debugApk)");
  });
  it('attaches to Android WebView without desktop download overrides and waits for optional telephony', () => {
    const smoke = source('scripts/android-smoke.mjs');
    expect(smoke.match(/noDefaults: true/g)).toHaveLength(2);
    expect(smoke).toContain('feature:android.hardware.telephony');
    expect(smoke).toContain("shell('service', 'check', 'phone')");
    expect(smoke).toContain("cellular: telephony ? 'disabled' : 'no-telephony-hardware'");
  });
});
