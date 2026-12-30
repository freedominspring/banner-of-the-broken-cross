import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { acquireHeavyJob } from '../scripts/heavy-job-lock.mjs';

const python = process.env.BBC_TEST_PYTHON ?? join(process.env.LOCALAPPDATA ?? '', 'Programs/Python/Python312/python.exe');
const batch = join(import.meta.dirname, '../scripts/voice-studio-batch.py');
const childCode = `import importlib.util,sys
spec=importlib.util.spec_from_file_location('voice',sys.argv[1])
mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
try:
 with mod.HeavyJobLock(sys.argv[2]):
  print('ready',flush=True)
  sys.stdin.readline()
except RuntimeError as error:
 print(str(error),file=sys.stderr)
 sys.exit(3)
`;
const unique = () => 'Local\\BannerHeavyJobTest-' + randomUUID();
const options = { skip: process.platform !== 'win32', timeout: 40000 };
function pythonOwner(name) {
  return spawn(python, ['-S', '-c', childCode, batch, name], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
}
async function ready(child) {
  let text = '';
  const timer = setTimeout(() => child.kill(), 15000);
  try {
    for await (const data of child.stdout) {
      text += data;
      if (text.includes('ready')) return;
    }
    throw Error('Owned fixture did not become ready.');
  } finally { clearTimeout(timer); }
}

test('Python voice and Node Android jobs exclude each other and recover an abandoned owner', options, async () => {
  const mutexName = unique();
  const release = await acquireHeavyJob({ mutexName });
  try {
    const blocked = pythonOwner(mutexName);
    let error = ''; blocked.stderr.on('data', data => { error += data; });
    const [code] = await once(blocked, 'close');
    assert.equal(code, 3); assert.match(error, /Another Banner heavyweight job/);
    await assert.rejects(acquireHeavyJob({ mutexName }), /Another Banner heavyweight job/);
  } finally { await release(); }
  const owned = pythonOwner(mutexName);
  const stopped = once(owned, 'close');
  try {
    await ready(owned);
    await assert.rejects(acquireHeavyJob({ mutexName }), /Another Banner heavyweight job/);
  } finally { owned.kill(); await stopped; }
  const recovered = await acquireHeavyJob({ mutexName });
  await recovered();
});

test('memory refusal releases the lock without launching a heavyweight process', options, async () => {
  const mutexName = unique();
  await assert.rejects(acquireHeavyJob({ mutexName, minFreeMB: 1048576 }), /Heavy job held/);
  const release = await acquireHeavyJob({ mutexName });
  await release(); await release();
});

test('closing the Node owner frees its helper via stdin EOF', options, async () => {
  const mutexName = unique();
  const guardUrl = new URL('../scripts/heavy-job-lock.mjs', import.meta.url).href;
  const code = `import { acquireHeavyJob } from ${JSON.stringify(guardUrl)}; await acquireHeavyJob({mutexName:${JSON.stringify(mutexName)}}); console.log('ready'); process.stdin.resume();`;
  const owner = spawn(process.execPath, ['--input-type=module', '-e', code], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  const stopped = once(owner, 'close');
  try { await ready(owner); } finally { owner.kill(); await stopped; }
  const release = await acquireHeavyJob({ mutexName });
  await release();
});
