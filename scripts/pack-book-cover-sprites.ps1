<# Pack only Christian/Natalie's reviewed book costumes, using the strict existing
   actual-ink/gutter/nearest-neighbor library. Historical reports stay immutable. #>
[CmdletBinding()]
param([string]$Root='', [switch]$AnalyzeOnly)
if(!$Root){$Root=Split-Path $PSScriptRoot -Parent}
. "$PSScriptRoot/pack-directional-sprites.ps1" -Root $Root -LibraryOnly
$base='art-source/book-cover-sprites'
$receiptPath=Resolve-UnderRoot "$base/generated-files.json" 'Book artwork'
$receipts=Get-Content -LiteralPath $receiptPath -Raw | ConvertFrom-Json
$dirs=@('S','SW','W','NW','N','NE','E','SE')
$stageParent=Resolve-UnderRoot 'screenshots/wip' 'Packing stage parent'
$stage=Join-Path $stageParent ('book-sprite-stage-'+[guid]::NewGuid().ToString('N'))
[IO.Directory]::CreateDirectory($stage)|Out-Null
$analyses=@();$records=@();$publications=@()
try {
 foreach($character in @('christian','natalie')){
  foreach($kind in @('locomotion','combat','dodge','vision')){
   $job=$receipts.files|Where-Object {$_.character -eq $character -and $_.kind -eq $kind}
   if(@($job).Count -ne 1){throw 'Missing unique book source'}
   $columns=if($kind -eq 'locomotion'){10}elseif($kind -eq 'combat'){12}else{6}
   $rows=if($kind -eq 'vision'){3}else{8}
   $standing=if($kind -eq 'locomotion'){@(0,1)}elseif($kind -eq 'combat'){@(6)}else{@(5)}
   $retained=[bool[]](@($true)*($columns*$rows))
   if($kind -ne 'vision'){for($c=0;$c -lt $columns;$c++){$retained[7*$columns+$c]=$false}}
   $source=Read-Source $job $job.asset $columns $rows $standing $job.id $retained
   if($source.hash -ne $job.sha256){throw 'Source changed after cleanup'}
   if($kind -eq 'vision'){
    $last=$source.sheet.Cells[2*$columns+5]
    $source.sheet.BodyHeight=$last.InkRect[3]
   }
   $sources=@($source);$cells=@()
   if($kind -ne 'vision'){
    $repair=$receipts.files|Where-Object {$_.character -eq $character -and $_.kind -eq 'se'}
    $repairRow=if($kind -eq 'locomotion'){0}elseif($kind -eq 'combat'){1}else{2}
    $repairRetained=[bool[]](@($false)*36)
    for($c=0;$c -lt $columns;$c++){$repairRetained[$repairRow*12+$c]=$true}
    $strip=Read-Source $repair $repair.asset 12 3 $standing ($job.id+' SE repair') $repairRetained
    if($strip.hash -ne $repair.sha256){throw 'SE source changed'}
    $sources+=,$strip
   }
   for($row=0;$row -lt $rows;$row++){
    for($column=0;$column -lt $columns;$column++){
     $index=if($kind -ne 'vision' -and $row -eq 7){1}else{0}
     $sourceRow=if($index -eq 1){$repairRow}else{$row}
     $sourceColumns=if($index -eq 1){12}else{$columns}
     $cell=$sources[$index].sheet.Cells[$sourceRow*$sourceColumns+$column].Copy()
     $cell.SourceIndex=$index;$cell.Row=$row;$cell.Column=$column
     $cell.SourceScale=$source.sheet.BodyHeight/$sources[$index].sheet.BodyHeight
     $cell.GroundAnchorYBeforeAlignment=$cell.AnchorY
     if($kind -eq 'dodge' -or $kind -eq 'vision' -or ($kind -eq 'combat' -and $column -ge 10)){
      $cell.AnchorY=$cell.InkRect[1]+$cell.InkRect[3]
      $cell.GroundMethod='reviewed rolling/swimming/fallen silhouette support; translation only'
     }
     $cells+=,$cell
    }
   }
   $sheet=[DirectionalSpritePacking.Sheet]::new();$sheet.BodyHeight=$source.sheet.BodyHeight;$sheet.Cells=[DirectionalSpritePacking.Cell[]]$cells
   if($rows -eq 8){[DirectionalSpritePacking.Ink]::ValidateDirections($sheet,$columns,$rows)}
   $analyses+=,[pscustomobject]@{id=$job.id;character=$character;kind=$kind;columns=$columns;rows=$rows;sheet=$sheet;sources=$sources;job=$job}
  }
 }
 foreach($group in ($analyses|Group-Object character)){
  $items=@($group.Group);$body=($items|Where-Object kind -eq 'locomotion').sheet.BodyHeight
  foreach($item in $items){
   $factor=$body/$item.sheet.BodyHeight
   foreach($cell in $item.sheet.Cells){$cell.SourceScale*=$factor}
   $item.sheet.BodyHeight=$body
  }
  $preferred=96.0/$body;$size=128
  $fit=($items|ForEach-Object {[DirectionalSpritePacking.Ink]::FitScale($_.sheet,$size)}|Measure-Object -Minimum).Minimum
  if($fit -lt $preferred*.8){$size=192;$fit=($items|ForEach-Object {[DirectionalSpritePacking.Ink]::FitScale($_.sheet,$size)}|Measure-Object -Minimum).Minimum}
  $scale=[math]::Min($preferred,$fit)
  if($scale -lt $preferred*.8){throw ('Book sprite bounds exceed safe physical fit: '+$group.Name)}
  foreach($item in $items){
   $out=Join-Path $stage ($item.id+'.png')
   $packed=[DirectionalSpritePacking.Ink]::Pack($item.sheet,$item.columns,$item.rows,$size,$scale,[string[]]@($item.sources|ForEach-Object {$_.path}),$out)
   $cellRecords=@()
   for($i=0;$i -lt $item.sheet.Cells.Length;$i++){
    $c=$item.sheet.Cells[$i];$effective=$scale*$c.SourceScale;$tx=$size*.5-$effective*$c.AnchorX;$ty=$size*.921875-$effective*$c.AnchorY
    $cellRecords+=,[ordered]@{row=$c.Row;column=$c.Column;direction=$(if($item.rows -eq 8){$dirs[$c.Row]}else{'story'});sourceIndex=$c.SourceIndex;sourceRow=$c.SourceRow;sourceColumn=$c.SourceColumn;sourceAsset=$item.sources[$c.SourceIndex].asset;sourceSha256=$item.sources[$c.SourceIndex].hash;sourceRect=$c.SourceRect;gridRect=$c.GridRect;inkRect=$c.InkRect;supportRect=$c.SupportRect;sourcePivot=@($c.AnchorX,$c.AnchorY);sourcePivotBeforeGroundAlignment=@($c.AnchorX,$c.GroundAnchorYBeforeAlignment);groundMethod=$c.GroundMethod;sourceScale=$c.SourceScale;effectiveScale=$effective;sourceToFrame=@($effective,0,0,$effective,$tx,$ty);packedRect=@(($c.Column*$size),($c.Row*$size),$size,$size);sourcePixelSha256=$c.Sha256;pixelSha256=$packed.CellSha256[$i];inkPixels=$packed.CellInkPixels[$i];coreInkPixels=$packed.CellCoreInkPixels[$i];discardedLowAlphaPixels=$c.DiscardedLowAlphaPixels}
   }
   $clips=if($item.kind -eq 'locomotion'){@(@{name='idle';frames=2;startColumn=0},@{name='run';frames=6;startColumn=2},@{name='talk';frames=2;startColumn=8})}elseif($item.kind -eq 'combat'){@(@{name='light1';frames=3;startColumn=0},@{name='heavy';frames=3;startColumn=3},@{name='block';frames=1;startColumn=6},@{name='ranged';frames=2;startColumn=7},@{name='hit';frames=1;startColumn=9},@{name='death';frames=2;startColumn=10})}elseif($item.kind -eq 'dodge'){@(@{name='dodge';frames=6;startColumn=0})}else{@(@{name='swim';frames=6;startColumn=0;sourceRow=0},@{name='struggle';frames=6;startColumn=0;sourceRow=1},@{name='cough';frames=6;startColumn=0;sourceRow=2})}
   $image=if($item.kind -eq 'vision'){'refresh/'+$item.character+'_vision.png'}else{'directional/'+$item.id+'.png'}
   $rec=[ordered]@{id=$item.id;character=$item.character;kind=$item.kind;image=$image;sha256=(Get-Hash $out);frameWidth=$size;frameHeight=$size;pivot=@(.5,.921875);scale=$scale;sourceBodyHeight=$body;normalizedIdleBodyHeight=($body*$scale/$size);normalizedStandingBodyHeight=($body*$scale/$size);layout=@{columns=$item.columns;rows=$item.rows;directionOrder=$dirs;clips=[object[]]@($clips)};cells=$cellRecords;sources=@($item.sources|ForEach-Object {@{asset=$_.asset;sha256=$_.hash;width=$_.sheet.Width;height=$_.sheet.Height;bodyHeight=$_.sheet.BodyHeight;bodySamples=$_.sheet.BodySamples;rowDetection=$_.sheet.RowDetection;columnDetection=$_.sheet.ColumnDetection;rowCuts=$_.sheet.Bands;columnCuts=$_.sheet.ColumnCuts}});reviewStatus='pending-runtime-review'}
   $records+=,$rec;$publications+=,@{source=$out;target=(Resolve-UnderRoot ('assets/sprites/'+$image) 'Book packed atlas')}
   Write-Host "$($item.id): $($item.sheet.Cells.Length) actual painted cells, ${size}px, shared $([math]::Round($body*$scale,2))px body."
  }
 }
 if(!$AnalyzeOnly){
  foreach($item in $publications){[IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($item.target))|Out-Null;[IO.File]::Copy($item.source,$item.target,$true)}
  $report=@{schema='book-cover-sprites-v1';release='0.23.1';date='2026-10-10';generatedFilesSha256=(Get-Hash $receiptPath);method='Original actual ink gutters; one scale per source composed with shared identity scale; real authored SE repair, no mirroring, no pose synthesis, translated support';images=$records}
  [IO.File]::WriteAllText((Resolve-UnderRoot "$base/packing-report.json" 'Book packing report'),($report|ConvertTo-Json -Depth 40)+[Environment]::NewLine,[Text.UTF8Encoding]::new($false))
 }
} finally {
 $resolvedStage=[IO.Path]::GetFullPath($stage)
 if(!$resolvedStage.StartsWith($stageParent+[IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase) -or [IO.Path]::GetFileName($resolvedStage) -notmatch '^book-sprite-stage-[0-9a-f]{32}$'){throw 'Unsafe temporary packing cleanup path'}
 if(Test-Path -LiteralPath $resolvedStage){Remove-Item -LiteralPath $resolvedStage -Recurse -Force}
}
