param()
$ErrorActionPreference='Stop'
$nativeModules=[IO.Path]::Combine($PSHOME,'Modules')
$env:PSModulePath=$nativeModules+';'+$env:PSModulePath
Import-Module ([IO.Path]::Combine($nativeModules,'Microsoft.PowerShell.Utility','Microsoft.PowerShell.Utility.psd1')) -ErrorAction Stop
& (Join-Path $PSScriptRoot 'pack-directional-sprites.ps1') | Out-Null
$result=Get-Content -LiteralPath (Join-Path (Split-Path -Parent $PSScriptRoot) 'art-source/directional-sprites/packing-report.json') -Raw | ConvertFrom-Json
if($result.images.Count -ne 126){throw 'Final pack requires126reviewed atlases.'}
Write-Output ('PACKED_DIRECTIONAL_IMAGES '+$result.images.Count)
