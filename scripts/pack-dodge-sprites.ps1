<# Mechanically pack approved painted rolls. No synthesized/mirrored/repeated views.
   Reuses the tested ink/gutter/calibration library; old directional receipts stay intact. #>
[CmdletBinding()]
param([string]$Root = '', [switch]$AnalyzeOnly)
if (!$Root) { $Root = Split-Path $PSScriptRoot -Parent }
. "$PSScriptRoot/pack-directional-sprites.ps1" -Root $Root -LibraryOnly
$planPath = Resolve-UnderRoot 'art-source/dodge-sprites/generated-files.json' 'Dodge receipts'
$plan = Get-Content -LiteralPath $planPath -Raw | ConvertFrom-Json
$dirs = @('S','SW','W','NW','N','NE','E','SE')
$stage = Join-Path ([IO.Path]::GetTempPath()) ('dodge-pack-' + [guid]::NewGuid().ToString('N'))
[IO.Directory]::CreateDirectory($stage) | Out-Null
$records = @(); $publications = @()
try {
    foreach ($job in $plan.files) {
        if ($job.reviewStatus -ne 'approved') { throw "Unreviewed roll: $($job.character)" }
        $source = Read-Source $job $job.asset 6 $job.sourceRows @(5) $job.character
        if ($source.hash -ne $job.sha256) { throw "Source changed: $($job.character)" }
        $sources = @($source)
        if ($null -ne (Get-Optional $job 'rowOverride')) {
            $strip = Read-Source $job.rowOverride $job.rowOverride.asset 6 1 @(5) ($job.character+' strip')
            if ($strip.hash -ne $job.rowOverride.sha256) { throw 'Strip changed' }
            $sources += $strip
        }
        $sheet = [DirectionalSpritePacking.Sheet]::new(); $cells = @()
        $sheet.BodyHeight = $source.sheet.BodyHeight
        for ($row = 0; $row -lt 8; $row++) {
            $mapped = $job.rowMap[$row]
            $index = if ($null -eq $mapped) { 1 } else { 0 }
            if ($index -ge $sources.Count) { throw 'Missing authored direction' }
            $sourceRow = if ($index -eq 1) { 0 } else { [int]$mapped }
            for ($column = 0; $column -lt 6; $column++) {
                $cell = $sources[$index].sheet.Cells[$sourceRow*6+$column].Copy()
                $cell.SourceIndex = $index; $cell.Row = $row; $cell.Column = $column
                # One calibration per whole source, never per pose/direction.
                $cell.SourceScale = $sheet.BodyHeight/$sources[$index].sheet.BodyHeight
                $cell.GroundAnchorYBeforeAlignment = $cell.AnchorY
                $cell.AnchorY = $cell.InkRect[1]+$cell.InkRect[3]
                $cell.GroundMethod = 'reviewed rolling silhouette contact; translation only'
                $cells += $cell
            }
        }
        $sheet.Cells = [DirectionalSpritePacking.Cell[]]$cells
        [DirectionalSpritePacking.Ink]::ValidateDirections($sheet,6,8)
        $preferred = 96.0/$sheet.BodyHeight; $size = 128
        $fit = [DirectionalSpritePacking.Ink]::FitScale($sheet,$size)
        if ($fit -lt $preferred*.8) { $size=192; $fit=[DirectionalSpritePacking.Ink]::FitScale($sheet,$size) }
        $scale = [math]::Min($preferred,$fit)
        if ($scale -lt $preferred*.8) { throw "Roll too wide or bad pivot: $($job.character)" }
        $output = Join-Path $stage ($job.character+'-dodge.png')
        $packed = [DirectionalSpritePacking.Ink]::Pack($sheet,6,8,$size,$scale,[string[]]@($sources | ForEach-Object {$_.path}),$output)
        $cellRecords = @()
        for ($i=0; $i -lt 48; $i++) {
            $c=$sheet.Cells[$i]; $effective=$scale*$c.SourceScale
            $tx=$size*.5-$effective*$c.AnchorX; $ty=$size*.921875-$effective*$c.AnchorY
            $cellRecords += [ordered]@{row=$c.Row;direction=$dirs[$c.Row];column=$c.Column;sourceIndex=$c.SourceIndex;sourceRow=$c.SourceRow;sourceColumn=$c.SourceColumn;sourceAsset=$sources[$c.SourceIndex].asset;sourceSha256=$sources[$c.SourceIndex].hash;sourceRect=$c.SourceRect;inkRect=$c.InkRect;supportRect=$c.SupportRect;sourcePivot=@($c.AnchorX,$c.AnchorY);sourcePivotBeforeGroundAlignment=@($c.AnchorX,$c.GroundAnchorYBeforeAlignment);groundMethod=$c.GroundMethod;sourceScale=$c.SourceScale;effectiveScale=$effective;sourceToFrame=@($effective,0,0,$effective,$tx,$ty);packedRect=@(($c.Column*$size),($c.Row*$size),$size,$size);inkPixels=$packed.CellInkPixels[$i];coreInkPixels=$packed.CellCoreInkPixels[$i];pixelSha256=$packed.CellSha256[$i];sourcePixelSha256=$c.Sha256;discardedLowAlphaPixels=$c.DiscardedLowAlphaPixels}
        }
        $image='directional/'+$job.character+'-dodge.png'
        $record = [ordered]@{id=($job.character+'-dodge');character=$job.character;image=$image;sha256=(Get-Hash $output);frameWidth=$size;frameHeight=$size;pivot=@(.5,.921875);scale=$scale;sourceBodyHeight=$sheet.BodyHeight;normalizedStandingBodyHeight=($sheet.BodyHeight*$scale/$size);bodyHeightMethod='median dense central body in upright recovery column 5';layout=@{columns=6;rows=8;directionOrder=$dirs;sourceRowMap=$job.rowMap};cells=$cellRecords;sources=@($sources | ForEach-Object { @{asset=$_.asset;sha256=$_.hash;width=$_.sheet.Width;height=$_.sheet.Height;bodyHeight=$_.sheet.BodyHeight;bodySamples=$_.sheet.BodySamples;rowDetection=$_.sheet.RowDetection;columnDetection=$_.sheet.ColumnDetection} });reviewStatus='approved'}
        $records += $record
        $publications += @{source=$output;target=(Resolve-UnderRoot ('assets/sprites/'+$image) 'Packed dodge')}
        Write-Host "$($job.character): 48 painted cells, ${size}px, standing $([math]::Round($sheet.BodyHeight*$scale,2))px."
    }
    $report=[ordered]@{schema='painted-dodge-packing-v1';generator='Built-in ChatGPT Images';receiptsSha256=(Get-Hash $planPath);method='Whole-source physical calibration; actual ink gutters; all 48 poses authored; no mirroring or repeated rows; reviewed contact translation';images=$records}
    if (!$AnalyzeOnly) {
        foreach ($item in $publications) { [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($item.target)) | Out-Null; [IO.File]::Copy($item.source,$item.target,$true) }
        [IO.File]::WriteAllText((Resolve-UnderRoot 'art-source/dodge-sprites/packing-report.json' 'Report'),($report | ConvertTo-Json -Depth 30)+[Environment]::NewLine,[Text.UTF8Encoding]::new($false))
    }
} finally { [IO.Directory]::Delete($stage,$true) }
