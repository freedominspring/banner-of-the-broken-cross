param(
  [string]$VoiceRoot = 'D:\BBC-VoiceStudio',
  [string]$Uv = "$env:LOCALAPPDATA\Programs\VoiceStudio\resources\tools\uv.exe"
)
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath($VoiceRoot)
if ($root -eq [IO.Path]::GetPathRoot($root)) { throw 'A dedicated voice directory is required.' }
$engine = Join-Path $root 'data\engines\speech-qa'
$python = Join-Path $engine '.venv\Scripts\python.exe'
$modelDir = Join-Path $root 'models\whisper-small.en'
New-Item -ItemType Directory -Force -Path $engine,$modelDir | Out-Null
$env:UV_CACHE_DIR = Join-Path $root 'cache\uv'
$env:UV_NO_CONFIG = '1'
$env:UV_HTTP_TIMEOUT = '300'
$env:UV_CONCURRENT_DOWNLOADS = '2'
$env:UV_CONCURRENT_BUILDS = '1'
$env:UV_CONCURRENT_INSTALLS = '2'
if (!(Test-Path -LiteralPath $python)) {
  & $Uv venv (Join-Path $engine '.venv') --python 'D:\runtime\VoiceStudio\.python\cpython-3.11-windows-x86_64-none\python.exe'
  if ($LASTEXITCODE) { throw 'Speech QA venv creation failed.' }
}
# Same recognizer versions already installed with VoiceStudio; isolated from
# the original audiobook environment and from the generation sidecar.
# CTranslate2 4.4 imports pkg_resources, removed by newer setuptools. Pin the
# compatible build helper inside this QA-only environment, not system Python.
& $Uv pip install --python $python 'faster-whisper==1.2.1' 'ctranslate2==4.4.0' 'setuptools==80.9.0'
if ($LASTEXITCODE) { throw 'Speech QA dependencies failed.' }
$revision = 'd1d751a5f8271d482d14ca55d9e2deeebbae577f'
$metadata = Invoke-RestMethod "https://huggingface.co/api/models/Systran/faster-whisper-small.en/revision/${revision}?blobs=true"
if ($metadata.sha -ne $revision -or $metadata.cardData.license -ne 'mit') { throw 'ASR revision/license mismatch.' }
$files = @()
foreach ($entry in $metadata.siblings) {
  if ($entry.rfilename -eq '.gitattributes') { continue }
  if ($entry.rfilename -match '[/\\]' -or $entry.rfilename -match '^\.') { throw 'Unexpected ASR model path.' }
  $target = Join-Path $modelDir $entry.rfilename
  $expected = $entry.lfs.sha256
  $valid = (Test-Path -LiteralPath $target) -and ((Get-Item -LiteralPath $target).Length -eq $entry.size)
  if ($valid -and $expected) { $valid = (Get-FileHash -LiteralPath $target).Hash -eq $expected }
  if (!$valid) {
    $partial = "$target.partial"
    Write-Output "Downloading pinned ASR $($entry.rfilename) ($($entry.size) bytes)"
    & curl.exe --silent --show-error --location --fail --retry 3 --continue-at - --output $partial "https://huggingface.co/Systran/faster-whisper-small.en/resolve/$revision/$($entry.rfilename)"
    if ($LASTEXITCODE) { throw "ASR download failed: $($entry.rfilename)" }
    if ((Get-Item -LiteralPath $partial).Length -ne $entry.size) { throw 'ASR size mismatch.' }
    if ($expected -and (Get-FileHash -LiteralPath $partial).Hash -ne $expected) { throw 'ASR SHA mismatch.' }
    Move-Item -LiteralPath $partial -Destination $target -Force
  }
  $files += @{path=$entry.rfilename; bytes=$entry.size; sha256=(Get-FileHash -LiteralPath $target).Hash.ToLowerInvariant(); publisherSha256=$expected; gitBlob=$entry.blobId}
}
@{model='Systran/faster-whisper-small.en'; revision=$revision; license='MIT'; python=$python; files=$files; preparedAt=[DateTime]::UtcNow.ToString('o'); modelLoaded=$false} |
  ConvertTo-Json -Depth 6 | Set-Content -LiteralPath (Join-Path $root 'asr-prepared.json') -Encoding utf8
Write-Output 'Independent speech QA environment prepared. No recognition model loaded.'
