param(
  [string]$MutexName = 'Local\BannerBrokenCrossHeavyJob-v1',
  [ValidateRange(0,1048576)][int]$MinFreeMB = 0
)
# Owned by the Node caller's stdin pipe. EOF or normal release frees the mutex;
# Windows also releases it if this small helper exits unexpectedly. No task,
# service, startup entry, other-app termination or persistent lock file.
$ErrorActionPreference = 'Stop'
$mutex = [Threading.Mutex]::new($false, $MutexName)
$owned = $false
try {
  try { $owned = $mutex.WaitOne(0) } catch [Threading.AbandonedMutexException] { $owned = $true }
  if (!$owned) { throw 'Another Banner heavyweight job is running; finish it before starting voice generation or Android checks.' }
  $freeMB = [math]::Floor((Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory / 1024)
  if ($freeMB -lt $MinFreeMB) { throw "Heavy job held: $freeMB MB available; need $MinFreeMB MB before starting." }
  [Console]::Out.WriteLine('{"ready":true}')
  [Console]::Out.Flush()
  [void][Console]::In.ReadLine()
} catch {
  [Console]::Error.WriteLine($_.Exception.Message)
  exit 1
} finally {
  if ($owned) { $mutex.ReleaseMutex() }
  $mutex.Dispose()
}
