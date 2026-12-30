// Actual Android/WebView checks in this project's private headless AVD only.
// No production device, profile, SDK/AVD belonging to another task, or visible UI.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, openSync, closeSync, readSync, readFileSync, writeFileSync, createReadStream, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';
import { chromium } from 'playwright';
import { acquireHeavyJob } from './heavy-job-lock.mjs';
import { androidActivityClass, androidPackageId } from './android-signing-policy.mjs';

const root = resolve(import.meta.dirname, '..'), version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
const sdk = process.env.BARBELO_ANDROID_SDK ?? join(process.env.LOCALAPPDATA??'','Android','Sdk');
const adbPath = join(sdk, 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb');
const emulatorPath = join(sdk, 'emulator', process.platform === 'win32' ? 'emulator.exe' : 'emulator');
const avd = 'broken-cross-v026-user-test', avdHome = join(root, '.toolchains', 'android-avd'), serial = 'emulator-5580', serverPort = '5047';
const packageId = androidPackageId, debugId = packageId + '.test', activity = androidActivityClass;
const debugApk = join(root, 'android/app/build/outputs/apk/debug/app-debug.apk');
const releaseApk = join(root, 'releases', 'v' + version, 'android', `banner-of-the-broken-cross-v${version}.apk`);
const out = join(root, 'screenshots/android', 'v' + version), report = { version, checks: [], errors: [], emulatorVerified: false, physicalDeviceTested: false, passed: false };
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const adb = (...args) => execFileSync(adbPath, ['-P', serverPort, ...args], { encoding: 'utf8', timeout: 240000, windowsHide: true });
const device = (...args) => adb('-s', serial, ...args);
const quote = value => "'" + String(value).replaceAll("'", "'\\''") + "'";
const shell = (...args) => device('shell', args.map(quote).join(' '));
const pass = label => { report.checks.push(label); console.log('PASS ' + label); };
function captureAndroidScreenshot(name) {
  // Native capture preserves actual device pixels without destabilizing the
  // WebView/CDP session on host GPUs. It does not change application code.
  writeFileSync(join(out, name), execFileSync(adbPath, ['-P', serverPort, '-s', serial,
    'exec-out', 'screencap', '-p'], { timeout: 30000, maxBuffer: 8 * 1024 * 1024, windowsHide: true }));
}
async function acknowledgeImmersiveTutorial() {
  const focus = () => shell('dumpsys', 'window').split(/\r?\n/).filter(line => /mCurrentFocus/.test(line)).join(' ');
  if (!focus().includes('ImmersiveModeConfirmation')) return;
  // System UI's first-fullscreen tutorial owns physical Back until acknowledged.
  // Click its actually observed button in this private AVD, never guess a point
  // or suppress system prompts/settings in the shipped application.
  const dump = '/data/local/tmp/banner-immersive-tutorial.xml';
  shell('uiautomator', 'dump', dump);
  const xml = shell('cat', dump);
  writeFileSync(join(out, 'immersive-tutorial.xml'), xml);
  writeFileSync(join(out, 'immersive-tutorial.png'), execFileSync(adbPath, ['-P', serverPort, '-s', serial, 'exec-out', 'screencap', '-p'], { timeout: 30000, maxBuffer: 8 * 1024 * 1024, windowsHide: true }));
  const node = [...xml.matchAll(/<node\b[^>]*\/?\s*>/g)].map(match => match[0])
    .find(node => /text="(?:Got it|GOT IT|OK)"/.test(node) && /clickable="true"/.test(node));
  assert.ok(node, 'Fullscreen tutorial is blocking input but no observed acknowledgement button was found');
  const bounds = node.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/); assert.ok(bounds, 'Tutorial button has no bounds');
  shell('input', 'tap', String(Math.round((Number(bounds[1]) + Number(bounds[3])) / 2)), String(Math.round((Number(bounds[2]) + Number(bounds[4])) / 2)));
  await waitUntil(() => !focus().includes('ImmersiveModeConfirmation'), 15000);
  report.immersiveTutorialAcknowledged = true;
}
async function waitUntil(check, timeout = 120000) {
  const start = Date.now(); let last;
  while (Date.now() - start < timeout) { try { const result = await check(); if (result) return result; } catch (error) { last = error; } await sleep(500); }
  throw Error('Android check timed out' + (last ? ': ' + last.message : ''));
}
async function sha(file) { const hash = createHash('sha256'); for await (const chunk of createReadStream(file, { highWaterMark: 256 * 1024 })) hash.update(chunk); return hash.digest('hex'); }
// Read a tiny ZIP member without allocating the half-gigabyte APK.
function apkMember(file, member) {
  const fd = openSync(file, 'r');
  try {
    const size = statSync(file).size;
    const tail = Buffer.alloc(Math.min(size, 65557)); readSync(fd, tail, 0, tail.length, size - tail.length);
    let end = -1; for (let i = tail.length - 22; i >= 0; i--) if (tail.readUInt32LE(i) === 0x06054b50) { end = i; break; }
    assert.ok(end >= 0, 'Missing APK central directory');
    const directory = Buffer.alloc(tail.readUInt32LE(end + 12)); readSync(fd, directory, 0, directory.length, tail.readUInt32LE(end + 16));
    for (let i = 0; i < directory.length;) {
      assert.equal(directory.readUInt32LE(i), 0x02014b50);
      const nameSize = directory.readUInt16LE(i + 28), extra = directory.readUInt16LE(i + 30), comment = directory.readUInt16LE(i + 32);
      if (directory.subarray(i + 46, i + 46 + nameSize).toString() === member) {
        const offset = directory.readUInt32LE(i + 42), local = Buffer.alloc(30); readSync(fd, local, 0, 30, offset);
        const compressed = Buffer.alloc(directory.readUInt32LE(i + 20));
        readSync(fd, compressed, 0, compressed.length, offset + 30 + local.readUInt16LE(26) + local.readUInt16LE(28));
        const method = directory.readUInt16LE(i + 10); assert.ok(method === 0 || method === 8);
        return method === 8 ? inflateRawSync(compressed) : compressed;
      }
      i += 46 + nameSize + extra + comment;
    }
    throw Error('Missing APK member ' + member);
  } finally { closeSync(fd); }
}

if (process.platform === 'win32') {
  const free = Number(execFileSync('powershell.exe', ['-NoProfile', '-Command', '(Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory'], { encoding: 'utf8', windowsHide: true })) / 1024;
  if (free < 3072) throw Error(`Emulator held: only ${Math.round(free)} MB free; need at least 3 GB. Close heavy apps intentionally, then retry.`);
}
for (const file of [adbPath, emulatorPath, join(avdHome, avd + '.ini'), debugApk, releaseApk]) assert.ok(existsSync(file), 'Missing ' + file);
const sharedHtml = await sha(join(root, 'dist/index.html'));
report.sharedIndexSha256 = sharedHtml; report.apkSha256 = await sha(releaseApk);
report.qaEnvironment = { gpu: 'host', features: { Vulkan: 'default' }, screenshotMethod: 'Native ADB screencap', ramPreflightUnchanged: true };
for (const apk of [debugApk, releaseApk]) {
  assert.equal(createHash('sha256').update(apkMember(apk, 'assets/index.html')).digest('hex'), sharedHtml, 'APK frontend is stale: rebuild before testing');
  assert.ok(apkMember(apk, 'assets/ANDROID-THIRD-PARTY-LICENSES.txt').toString().includes('androidx.webkit:webkit:1.12.1'), 'APK runtime library notices are missing');
}
mkdirSync(out, { recursive: true });
const releaseHeavyJob = await acquireHeavyJob({ minFreeMB: 3072 });
let ownedEmulator = false, browser, forwardedPort;
try {
  adb('start-server');
  const attached = adb('devices').split('\n').slice(1).filter(line => line.trim());
  assert.ok(attached.every(line => line.startsWith(serial + '\t')), 'Private ADB server has unrelated devices; refusing mutations');
  if (!attached.length) {
    const log = openSync(join(out, 'emulator.log'), 'a');
    const emulatorChild = spawn(emulatorPath, ['-avd', avd, '-port', '5580', '-no-window', '-no-audio', '-no-snapshot', '-no-boot-anim', '-gpu', 'host', '-memory', '1536', '-cores', '2'], {
      env: { ...globalThis.process.env, ANDROID_AVD_HOME: avdHome, ANDROID_EMULATOR_HOME: avdHome, ANDROID_SDK_ROOT: sdk, ANDROID_ADB_SERVER_PORT: serverPort, ADB_SERVER_SOCKET: 'tcp:127.0.0.1:' + serverPort }, windowsHide: true, stdio: ['ignore', log, log],
    });
    emulatorChild.on('error', error => report.errors.push(error.message)); closeSync(log); ownedEmulator = true;
  }
  await waitUntil(() => adb('devices').includes(serial + '\tdevice'), 180000);
  assert.equal(device('emu', 'avd', 'name').split(/\r?\n/)[0].trim(), avd);
  await waitUntil(() => shell('getprop', 'sys.boot_completed').trim() === '1', 240000);
  report.systemImage = { avd, buildType: shell('getprop', 'ro.build.type').trim(), debuggable: shell('getprop', 'ro.debuggable').trim() };
  assert.equal(report.systemImage.buildType, 'user', 'Release isolation requires a production-style user image; userdebug forces WebView debugging on');
  assert.equal(report.systemImage.debuggable, '0');
  shell('settings', 'put', 'system', 'accelerometer_rotation', '0'); shell('settings', 'put', 'system', 'user_rotation', '1');
  shell('svc', 'wifi', 'disable');
  // Tablet images have no phone service. On phone images, sys.boot_completed
  // can precede telephony registration; wait for it instead of failing a valid
  // offline test before the application has even been installed.
  const telephony = shell('pm', 'list', 'features').split(/\r?\n/).some(line => line.trim() === 'feature:android.hardware.telephony');
  if (telephony) {
    await waitUntil(() => /found/.test(shell('service', 'check', 'phone')) && !/not found/.test(shell('service', 'check', 'phone')), 90000);
    shell('svc', 'data', 'disable');
  }
  report.networkIsolation = { wifiDisabled: true, cellular: telephony ? 'disabled' : 'no-telephony-hardware' };
  device('install', '-r', debugApk);
  shell('am', 'start', '-W', '-n', debugId + '/' + activity, '--es', 'test_query', 'hub&nointro');
  await acknowledgeImmersiveTutorial();
  const pid = await waitUntil(() => shell('pidof', debugId).trim());
  forwardedPort = adb('-s', serial, 'forward', 'tcp:0', 'localabstract:webview_devtools_remote_' + pid).trim();
  await waitUntil(() => fetch('http://127.0.0.1:' + forwardedPort + '/json/version', { signal: AbortSignal.timeout(2500) }).then(response => response.ok));
  // Android WebView is not a full desktop browser: it has no download/context
  // management. Do not apply desktop Browser.setDownloadBehavior overrides.
  browser = await chromium.connectOverCDP('http://127.0.0.1:' + forwardedPort, { timeout: 120000, noDefaults: true });
  const page = browser.contexts()[0].pages()[0]; page.setDefaultTimeout(180000);
  page.on('pageerror', error => report.errors.push(error.message));
  await page.waitForFunction(() => window.__hub?.sprites.ready && window.__hub.sprites.draws.length);
  await acknowledgeImmersiveTutorial();
  assert.equal(await page.evaluate(() => window.BrokenCrossAndroid.information()).then(JSON.parse).then(info => info.version), version);
  assert.ok(await page.evaluate(() => window.__hub.sprites.resolution === 'lowest' && window.innerWidth > window.innerHeight));
  pass('Offline Android Archive renders actual sprites at Lowest in immersive landscape');
  const cdp = await page.context().newCDPSession(page);
  const point = async selector => { const target = page.locator(selector); await target.scrollIntoViewIfNeeded(); const box = await target.boundingBox(); assert.ok(box, 'Hidden touch target ' + selector); return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; };
  const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((p, i) => ({ ...p, id: p.id ?? i + 1, radiusX: 4, radiusY: 4, force: 1 })) });
  const tap = async selector => { await touch('touchStart', [await point(selector)]); await touch('touchEnd', []); };
  await tap('.mobile-button.pause'); await page.waitForSelector('#hub-menu');
  await tap('[data-label="Character Inventory"]'); await page.waitForSelector('#character-inventory');
  assert.ok((await page.locator('#character-inventory').innerText()).includes('Archive'));
  await tap('.mobile-menu-back'); await page.waitForSelector('#character-inventory', { state: 'detached' });
  pass('Touch-only Menu, character bank/inventory, and Back work without a keyboard');
  const archivePose = () => page.evaluate(() => ({ x: window.__hub.me.x, z: window.__hub.me.z, yaw: window.__hub.cam.yaw, pitch: window.__hub.cam.pitch }));
  const before = await archivePose();
  const viewport = await page.evaluate(() => ({ w: innerWidth, h: innerHeight }));
  const move = { id: 1, ...await point('.mobile-stick') }, look = { id: 2, ...await point('.mobile-look-stick') };
  await touch('touchStart', [move]); await touch('touchMove', [{ ...move, x: move.x + 30 }]); await sleep(400);
  await touch('touchEnd', []); await sleep(240);
  const afterMove = await archivePose();
  const yawDifference = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  assert.ok(Math.hypot(afterMove.x - before.x, afterMove.z - before.z) > .15);
  assert.ok(yawDifference(afterMove.yaw, before.yaw) < .10, 'Lateral movement must not steer the view');
  await touch('touchStart', [look]); await touch('touchMove', [{ ...look, x: look.x + 35, y: look.y + 15 }]);
  await sleep(180); const firstLook = await archivePose();
  await sleep(220); const heldLook = await archivePose();
  assert.ok(yawDifference(heldLook.yaw, firstLook.yaw) > .15, 'Held right stick must keep looking without additional pointer events');
  const turn = Math.atan2(Math.sin(heldLook.yaw - afterMove.yaw), Math.cos(heldLook.yaw - afterMove.yaw));
  assert.ok(turn < -.15, 'By default, pushing LOOK right must turn the view toward screen right');
  assert.ok(heldLook.pitch - afterMove.pitch > .04, 'By default, pushing LOOK down must lower the view');
  assert.ok(Math.hypot(heldLook.x - afterMove.x, heldLook.z - afterMove.z) < .05, 'Looking must not walk the character');
  await touch('touchEnd', []); await sleep(120); const released = await archivePose();
  await sleep(260); assert.ok(yawDifference((await archivePose()).yaw, released.yaw) < .02, 'Released look stick must not drift');
  pass('Actual WebView move and look sticks operate independently and stop cleanly');
  const controller = packet => page.evaluate(packet => window.BrokenCrossAndroid.debugController(JSON.stringify(packet)), packet);
  await controller({ device: -100, name: 'Xbox Android smoke (045e:028e)', axes: [.6, -.3, .4, 0], buttons: Array(17).fill(0) });
  await page.waitForFunction(() => navigator.getGamepads()[0]?.id.includes('Android smoke') && Math.abs(navigator.getGamepads()[0].axes[0] - .6) < .01);
  assert.ok(await page.evaluate(() => Math.abs(navigator.getGamepads()[0].axes[0] - .6) < .01));
  await controller({ device: -101, name: 'Second Android smoke', axes: [0, 0, 0, 0] });
  await page.waitForFunction(() => navigator.getGamepads()[1]?.id === 'Second Android smoke');
  await controller({ device: -100, disconnect: true });
  await page.waitForFunction(() => !navigator.getGamepads()[0] && navigator.getGamepads()[1]?.id === 'Second Android smoke');
  await controller({ device: -101, disconnect: true });
  await page.waitForFunction(() => navigator.getGamepads().every(p => p === null));
  pass('Debug native Java controller packets expose stable slots, analog axes and independent disconnection');
  // Reclaim touch with an actual canvas gesture after controller input. The
  // mapper intentionally retains its last device until another device acts.
  await touch('touchStart', [{id:1,x:viewport.w*.65,y:viewport.h*.4}]);
  await touch('touchMove', [{id:1,x:viewport.w*.65+12,y:viewport.h*.4}]);
  await touch('touchEnd', []);
  await page.waitForFunction(() => window.__hub.mapper.activeDevice === 'touch');
  // The hub test shortcut constructs an in-memory profile. Save through the
  // public Archive exit before asserting persistence of a real profile.
  captureAndroidScreenshot('archive-touch.png');
  await tap('.mobile-button.pause'); await page.waitForSelector('#hub-menu');
  await tap('[data-label="Return to the title"]');
  await page.waitForFunction(() => !!localStorage.getItem('barbelo.profile'));
  assert.ok(await page.evaluate(() => JSON.parse(localStorage.getItem('barbelo.profile')).profileId), 'Public Archive exit must save an actual game profile');
  report.profileSavePath = 'Archive menu: Return to the title after actual touch takeover';
  // A fresh nonce prevents a marker left by an earlier run from falsely passing.
  const marker = 'android-smoke-v' + version + '-' + Date.now() + '-' + Math.random().toString(36).slice(2);
  await page.evaluate(marker => localStorage.setItem('barbelo.android-smoke', marker), marker);
  assert.equal(await page.evaluate(() => localStorage.getItem('barbelo.android-smoke')), marker);
  assert.equal(await page.evaluate(() => JSON.parse(window.BrokenCrossAndroid.readStorage()).values['barbelo.android-smoke']), marker);
  const profileBeforeUpdate = await page.evaluate(() => localStorage.getItem('barbelo.profile'));
  assert.ok(profileBeforeUpdate, 'Archive must have a real saved profile to test update durability');
  assert.equal(await page.evaluate(() => JSON.parse(window.BrokenCrossAndroid.readStorage()).values['barbelo.profile']), profileBeforeUpdate);
  report.storageBackend = 'synchronous native game-key mirror'; report.updateMarker = marker;
  captureAndroidScreenshot('save-and-return-title.png');
  // Exercise a normal saved/backgrounded same-key update. Native commits are
  // acknowledged before setItem returns; no timeout is used as a flush claim.
  shell('input', 'keyevent', '3');
  await sleep(6000);
  report.updateStorageScenario = 'fresh nonce and actual profile, synchronous native commit, backgrounded same-key APK update; not abrupt power-loss testing';
  // Same app + signing key installation must preserve profiles and settings.
  await browser.close(); browser = null; device('forward', '--remove', 'tcp:' + forwardedPort); forwardedPort = null;
  shell('am', 'force-stop', debugId); device('install', '-r', debugApk);
  shell('am', 'start', '-W', '-n', debugId + '/' + activity, '--es', 'test_query', 'autoplay&god&nointro');
  const nextPid = await waitUntil(() => shell('pidof', debugId).trim());
  forwardedPort = device('forward', 'tcp:0', 'localabstract:webview_devtools_remote_' + nextPid).trim();
  await waitUntil(() => fetch('http://127.0.0.1:' + forwardedPort + '/json/version', { signal: AbortSignal.timeout(2500) }).then(response => response.ok));
  browser = await chromium.connectOverCDP('http://127.0.0.1:' + forwardedPort, { timeout: 120000, noDefaults: true });
  const game = browser.contexts()[0].pages()[0]; game.setDefaultTimeout(180000); game.on('pageerror', error => report.errors.push(error.message));
  await game.waitForFunction(() => window.__game?.sprites.ready && window.__game.sprites.draws.length);
  await acknowledgeImmersiveTutorial();
  assert.equal(await game.evaluate(() => localStorage.getItem('barbelo.android-smoke')), marker);
  assert.equal(await game.evaluate(() => JSON.parse(window.BrokenCrossAndroid.readStorage()).values['barbelo.android-smoke']), marker);
  assert.equal(await game.evaluate(() => localStorage.getItem('barbelo.profile')), profileBeforeUpdate);
  pass('Same-key APK reinstall/update retains offline device storage and renders Horde');
  const gameCDP = await game.context().newCDPSession(game);
  await game.evaluate(() => {
    window.__androidBackProbe = { messages: [], keys: [] };
    const original = window.__BARBELO_ANDROID_EVENT__;
    window.__BARBELO_ANDROID_EVENT__ = message => { window.__androidBackProbe.messages.push(message.type); original(message); };
    window.addEventListener('keydown', event => window.__androidBackProbe.keys.push({ code: event.code, key: event.key }), true);
  });
  const gamePoint = async selector => { const box = await game.locator(selector).boundingBox(); assert.ok(box); return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; };
  const gameTouch = (type, points) => gameCDP.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((p, i) => ({ ...p, id: p.id ?? i + 1, radiusX: 4, radiusY: 4, force: 1 })) });
  await gameTouch('touchStart', [await gamePoint('.attack')]);
  await game.waitForFunction(() => window.__game.sim.player.state === 'attack');
  await gameTouch('touchEnd', []);
  await gameTouch('touchStart', [await gamePoint('.block')]);
  await game.waitForFunction(() => window.__game.cmd.blockHeld && window.__game.cmd.device === 'touch');
  await gameTouch('touchEnd', []);
  await gameTouch('touchStart', [await gamePoint('.map')]); await gameTouch('touchEnd', []);
  await game.waitForSelector('#map-overlay'); shell('input', 'keyevent', '4');
  await game.waitForSelector('#map-overlay', { state: 'detached', timeout: 15000 }).catch(async error => {
    report.backDiagnostic = await game.evaluate(() => ({ probe: window.__androidBackProbe, hidden: document.hidden,
      menus: [...document.querySelectorAll('.menu')].map(e => e.id), maps: document.querySelectorAll('#map-overlay').length }));
    report.backDiagnostic.nativeFocus = shell('dumpsys', 'window').split(/\r?\n/).filter(line => /mCurrentFocus|mFocusedApp/.test(line));
    captureAndroidScreenshot('android-back-failure.png');
    throw error;
  });
  assert.equal(await game.locator('#mobile-controls .held').count(), 0);
  pass('Real touch attacks animate, Block maps to gameplay, and Android Back closes Map without sticky holds');
  // Decode a real shipped clip through Android Web Audio, then use actual
  // touch/Back to verify speech pauses and resumes rather than being skipped.
  await game.evaluate(async()=>{
    const g=window.__game,a=window.__barbelo.audio;a.unlock();await a.ctx.resume();
    g.barks.stop();g.chatterSpeech.clear();g.chatterSpeech.engine.clearCache();
    g.barks.trigger('round_start','christian',true);
    window.__androidVoiceQA={result:null};g.chatterSpeech.finished.then(result=>window.__androidVoiceQA.result=result);
  });
  await game.waitForFunction(()=>window.__game.chatterSpeech.handle?.state==='playing');
  report.voiceClip=await game.evaluate(()=>{
    const h=window.__game.chatterSpeech.handle;window.__androidVoiceQA.handle=h;
    return {key:h.key,text:h.text,speaker:h.speaker,duration:h.duration};
  });
  assert.ok(report.voiceClip.duration>.15);assert.equal(report.voiceClip.speaker,'christian');
  await gameTouch('touchStart',[await gamePoint('.mobile-button.pause')]);await gameTouch('touchEnd',[]);
  await game.waitForSelector('#pause-menu');await game.waitForFunction(()=>window.__androidVoiceQA.handle.state==='paused');
  const voiceOffset=await game.evaluate(()=>window.__androidVoiceQA.handle.elapsed);
  await sleep(450);
  assert.ok(Math.abs(await game.evaluate(()=>window.__androidVoiceQA.handle.elapsed)-voiceOffset)<.08);
  assert.equal(await game.evaluate(()=>window.__androidVoiceQA.result),null);
  shell('input','keyevent','4');await game.waitForSelector('#pause-menu',{state:'detached'});
  await game.waitForFunction(()=>window.__androidVoiceQA.result?.reason==='ended');
  report.voiceManifestSha256=createHash('sha256').update(apkMember(debugApk,'assets/audio/voices/manifest.json')).digest('hex');
  assert.equal(report.voiceManifestSha256,createHash('sha256').update(readFileSync(join(root,'assets/audio/voices/manifest.json'))).digest('hex'));
  pass('Actual offline voice recording decodes, pauses with touch Menu, and finishes after Android Back resumes');
  shell('input', 'keyevent', '4'); await game.waitForSelector('#pause-menu');
  shell('input', 'keyevent', '4'); await game.waitForSelector('#pause-menu', { state: 'detached' });
  shell('input', 'keyevent', '3'); await sleep(1000);
  shell('am', 'start', '-W', '-f', '0x20000000', '-n', debugId + '/' + activity);
  await game.waitForSelector('#pause-menu'); assert.equal(await game.locator('.menu').count(), 1);
  pass('Hardware Android Back toggles one Pause; background/resume stays safely paused');
  captureAndroidScreenshot('horde-paused.png');
  assert.deepEqual(report.errors, []);
  await browser.close(); browser = null; device('forward', '--remove', 'tcp:' + forwardedPort); forwardedPort = null;
  shell('am', 'force-stop', debugId); device('install', '-r', releaseApk);
  shell('am', 'start', '-W', '-n', packageId + '/' + activity);
  await sleep(12000);
  const releasePid = shell('pidof', packageId).trim(); assert.ok(releasePid);
  const releaseSockets = shell('cat', '/proc/net/unix').split(/\r?\n/).map(line => line.trim().split(/\s+/).at(-1)).filter(name => name?.includes('webview_devtools_remote_'));
  report.releaseIsolation = { pid: releasePid, webViewSockets: releaseSockets, packageFlags: shell('dumpsys', 'package', packageId).split(/\r?\n/).filter(line => /pkgFlags=|versionName=|versionCode=/.test(line)) };
  assert.ok(!releaseSockets.includes('@webview_devtools_remote_' + releasePid), 'Release WebView debugging must be disabled');
  assert.ok(!shell('dumpsys', 'package', packageId).includes('android.permission.INTERNET'));
  writeFileSync(join(out, 'release-title.png'), execFileSync(adbPath, ['-P', serverPort, '-s', serial, 'exec-out', 'screencap', '-p'], { timeout: 30000, maxBuffer: 8 * 1024 * 1024, windowsHide: true }));
  pass('Signed release starts offline with no Internet permission or debugging endpoint');
  report.passed = report.emulatorVerified = true;
  writeFileSync(join(out, 'smoke.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(`Android emulator smoke: ${report.checks.length} checks passed. Physical-device performance remains unverified.`);
} catch (error) {
  report.passed = false; report.errors.push(error.message); throw error;
} finally {
  try {
    writeFileSync(join(out, 'smoke.json'), JSON.stringify(report, null, 2) + '\n');
  } finally {
    try { await browser?.close(); } finally {
      if (forwardedPort) try { device('forward', '--remove', 'tcp:' + forwardedPort); } catch {}
      if (ownedEmulator) try { assert.equal(device('emu', 'avd', 'name').split(/\r?\n/)[0].trim(), avd); device('emu', 'kill'); } catch {}
      await releaseHeavyJob();
    }
  }
}
