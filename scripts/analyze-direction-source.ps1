param([Parameter(Mandatory=$true)][string]$JobId)
$ErrorActionPreference='Stop'
$nativeModules=[IO.Path]::Combine($PSHOME,'Modules')
$env:PSModulePath=$nativeModules+';'+$env:PSModulePath
Import-Module ([IO.Path]::Combine($nativeModules,'Microsoft.PowerShell.Utility','Microsoft.PowerShell.Utility.psd1')) -ErrorAction Stop
$root=Split-Path -Parent $PSScriptRoot
$out=Join-Path $root ('screenshots/directional-review/source-layouts/'+$JobId+'.json')
$null=New-Item -ItemType Directory -Force -Path (Split-Path -Parent $out)
try {
    $report=& (Join-Path $PSScriptRoot 'pack-directional-sprites.ps1') -Root $root -SourceLayoutOnly -JobId $JobId
    if($report.schema -ne 'directional-sprite-source-layout-v1'){throw 'Unexpected layout report'}
    $report | ConvertTo-Json -Depth 40 | Set-Content -LiteralPath $out -Encoding UTF8
    Write-Output ('SOURCE_LAYOUT_OK '+$JobId)
} catch {
    Write-Output ('SOURCE_LAYOUT_FAILED '+$JobId+': '+$_.Exception.Message)
    exit 1
}
