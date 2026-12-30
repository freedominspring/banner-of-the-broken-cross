import { spawn } from 'node:child_process';
import { join } from 'node:path';

export async function acquireHeavyJob({ minFreeMB = 0, mutexName = 'Local\\BannerBrokenCrossHeavyJob-v1' } = {}) {
  if (process.platform !== 'win32') throw Error('Banner heavyweight jobs require the reviewed Windows resource guard.');
  const child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'RemoteSigned', '-File',
    join(import.meta.dirname, 'heavy-job-lock.ps1'), '-MutexName', mutexName, '-MinFreeMB', String(minFreeMB)],
  { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  let output = '', errors = '';
  const closed = new Promise(resolve => child.once('close', resolve));
  child.stdin.on('error', () => {});
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('Resource guard startup timed out.')), 20000);
      const finish = callback => value => { clearTimeout(timer); callback(value); };
      child.once('error', finish(reject));
      child.once('close', finish(code => reject(Error(errors.trim() || `Resource guard exited (${code}).`))));
      child.stderr.on('data', data => { errors = (errors + data).slice(-4096); });
      child.stdout.on('data', data => {
        output = (output + data).slice(-4096);
        if (output.includes('{"ready":true}')) finish(resolve)();
      });
    });
  } catch (error) {
    child.kill(); // Only the helper created immediately above.
    await closed;
    throw error;
  }
  let released;
  return () => released ??= (async () => {
    child.stdin.end('\n');
    const timer = setTimeout(() => child.kill(), 5000);
    try { await closed; } finally { clearTimeout(timer); }
  })();
}
