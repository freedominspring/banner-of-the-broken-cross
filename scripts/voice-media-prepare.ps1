param([string]$ProductionRoot = 'D:\BBC-VoiceStudio')
$ErrorActionPreference = 'Stop'
# Development-only Windows binaries linked by https://ffmpeg.org/download.html.
# They are not copied into the game, installer, APK or source distribution.
$expected = '60f467265b1e312373dbcd92200c2618a74850f98d3d078e94296bb3fa2047ba'
$url = 'https://www.gyan.dev/ffmpeg/builds/packages/ffmpeg-9.0.2-essentials_build.zip'
$toolsRoot = Join-Path $ProductionRoot 'tools'
$archive = Join-Path $toolsRoot 'ffmpeg-9.0.2-essentials_build.zip'
$extracted = Join-Path $toolsRoot 'ffmpeg-9.0.2-essentials_build'
New-Item -ItemType Directory -Path $toolsRoot -Force | Out-Null
if (-not (Test-Path -LiteralPath $archive)) {
    Invoke-WebRequest -Uri $url -OutFile $archive -TimeoutSec 300
}
if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant() -ne $expected) {
    throw 'Media tool archive does not match the publisher checksum; nothing extracted.'
}
if (-not (Test-Path -LiteralPath $extracted)) {
    Expand-Archive -LiteralPath $archive -DestinationPath $toolsRoot
}
$files = @('bin\ffmpeg.exe', 'bin\ffprobe.exe', 'LICENSE') | ForEach-Object {
    $item = Get-Item -LiteralPath (Join-Path $extracted $_)
    @{ path = $item.FullName; bytes = $item.Length; sha256 = (Get-FileHash -LiteralPath $item.FullName -Algorithm SHA256).Hash.ToLowerInvariant() }
}
$receipt = @{ version = '9.0.2'; source = $url; archiveSha256 = $expected; developmentOnly = $true; files = $files }
$receipt | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath (Join-Path $ProductionRoot 'media-prepared.json') -Encoding utf8
$receipt | ConvertTo-Json -Depth 6
