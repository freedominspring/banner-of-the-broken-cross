param(
  [string]$VoiceRoot = 'D:\BBC-VoiceStudio',
  [string]$VoiceStudio = 'D:\runtime\VoiceStudio\project',
  [string]$Uv = "$env:LOCALAPPDATA\Programs\VoiceStudio\resources\tools\uv.exe"
)
$ErrorActionPreference = 'Stop'
# Match VoiceStudio 0.5.6 services/sidecar_install.py's reviewed VoxCPM2 pins.
# Do not import the parent backend (which imports torch) or load any model here.
$root = [IO.Path]::GetFullPath($VoiceRoot)
if ($root -eq [IO.Path]::GetPathRoot($root)) { throw 'A dedicated voice-work directory is required.' }
if (!(Test-Path -LiteralPath "$VoiceStudio\backend\engines\voxcpm2_subprocess\main.py")) { throw 'Installed VoiceStudio VoxCPM2 sidecar missing.' }
if (!(Test-Path -LiteralPath $Uv)) { throw 'VoiceStudio bundled uv missing.' }
New-Item -ItemType Directory -Force -Path $root,"$root\data","$root\cache","$root\models\VoxCPM2","$root\logs" | Out-Null
$env:PYTHON_DOTENV_DISABLED = '1'
$env:OMNIVOICE_DATA_DIR = "$root\data"
$env:OMNIVOICE_CACHE_DIR = "$root\cache"
$env:OMNIVOICE_ENV_FILE = "$root\private.env"
$env:OMNIVOICE_TTS_BACKEND = 'voxcpm2'
$env:OMNIVOICE_VOXCPM2_DIR = "$root\data\engines\voxcpm2"
$env:HF_HOME = "$root\cache\hf"
$env:TORCH_HOME = "$root\cache\torch"
$env:UV_CACHE_DIR = "$root\cache\uv"
$env:UV_PYTHON_INSTALL_DIR = "$root\cache\python"
$env:UV_NO_CONFIG = '1'
# Large CUDA wheels can take longer than uv's default timeout on this PC.
# Keep retrying through uv's existing cache without parallel download pressure.
$env:UV_HTTP_TIMEOUT = '300'
$env:UV_CONCURRENT_DOWNLOADS = '2'
$env:UV_CONCURRENT_BUILDS = '1'
$env:UV_CONCURRENT_INSTALLS = '2'
$engine = "$root\data\engines\voxcpm2"
$python = "$engine\.venv\Scripts\python.exe"
if (!(Test-Path -LiteralPath $python)) {
  $bundledPython = Join-Path (Split-Path $VoiceStudio) '.python\cpython-3.11-windows-x86_64-none\python.exe'
  $interpreter = if (Test-Path -LiteralPath $bundledPython) { $bundledPython } else { '3.11' }
  & $Uv venv "$engine\.venv" --python $interpreter
  if ($LASTEXITCODE) { throw "Voice engine venv failed: $LASTEXITCODE" }
}
& $Uv pip install --python $python 'voxcpm==2.0.3' 'torch==2.11.0+cu128' 'torchaudio==2.11.0+cu128' --extra-index-url https://download.pytorch.org/whl/cu128 --index-strategy unsafe-best-match
if ($LASTEXITCODE) { throw "Voice engine dependencies failed: $LASTEXITCODE" }
$revision = '32279effe8c19989596f05d353d1447f51d9e915'
$metadata = Invoke-RestMethod "https://huggingface.co/api/models/openbmb/VoxCPM2/revision/${revision}?blobs=true"
if ($metadata.sha -ne $revision -or $metadata.cardData.license -ne 'apache-2.0') { throw 'Checkpoint revision/license mismatch.' }
$receipts = @()
foreach ($file in $metadata.siblings) {
  if ($file.rfilename -eq '.gitattributes') { continue }
  if ($file.rfilename -match '[/\\]' -or $file.rfilename -match '^\.') { throw 'Unexpected model path.' }
  $target = Join-Path "$root\models\VoxCPM2" $file.rfilename
  $expected = $file.lfs.sha256
  $valid = (Test-Path -LiteralPath $target) -and ((Get-Item -LiteralPath $target).Length -eq $file.size)
  if ($valid -and $expected) { $valid = (Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash -eq $expected }
  if (!$valid) {
    $partial = "$target.partial"
    Write-Output "Downloading pinned VoxCPM2 $($file.rfilename) ($($file.size) bytes)"
    & curl.exe --silent --show-error --location --fail --retry 3 --continue-at - --output $partial "https://huggingface.co/openbmb/VoxCPM2/resolve/$revision/$($file.rfilename)"
    if ($LASTEXITCODE) { throw "Model download failed: $($file.rfilename)" }
    if ((Get-Item -LiteralPath $partial).Length -ne $file.size) { throw "Model size mismatch: $($file.rfilename)" }
    if ($expected -and (Get-FileHash -LiteralPath $partial -Algorithm SHA256).Hash -ne $expected) { throw "Model SHA mismatch: $($file.rfilename)" }
    Move-Item -LiteralPath $partial -Destination $target -Force
  }
  $receipts += @{ path=$file.rfilename; bytes=$file.size; sha256=(Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash.ToLowerInvariant(); publisherSha256=$expected; gitBlob=$file.blobId }
}
$sidecar = "$VoiceStudio\backend\engines\voxcpm2_subprocess\main.py"
@{ model='openbmb/VoxCPM2'; revision=$revision; license='Apache-2.0'; preparedAt=[DateTime]::UtcNow.ToString('o'); python=$python; voiceStudioSidecar=$sidecar; sidecarSha256=(Get-FileHash -LiteralPath $sidecar -Algorithm SHA256).Hash.ToLowerInvariant(); files=$receipts; modelLoaded=$false } | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath "$root\prepared.json" -Encoding utf8
Write-Output 'VoiceStudio isolated engine and pinned weights prepared; no voice model has been loaded.'
