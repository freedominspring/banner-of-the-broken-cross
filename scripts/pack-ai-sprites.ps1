param([switch]$AnalyzeOnly)

# Mechanical asset ingestion only: discover transparent row gutters, select
# authored frames, align a shared character pivot and pack RGBA runtime PNGs.
# No artwork, substitute people, in-between poses or painted pixels are created.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
public class SpriteInk {
  public int Width, Height; public byte[] Pixels;
  public SpriteInk(Bitmap image) {
    Width=image.Width; Height=image.Height;
    var data=image.LockBits(new Rectangle(0,0,Width,Height),ImageLockMode.ReadOnly,PixelFormat.Format32bppArgb);
    try { Pixels=new byte[Width*Height*4]; for(int y=0;y<Height;y++) Marshal.Copy(IntPtr.Add(data.Scan0,y*data.Stride),Pixels,y*Width*4,Width*4); }
    finally { image.UnlockBits(data); }
  }
  public int[] Box(int left,int top,int right,int bottom) {
    int x0=right,y0=bottom,x1=left,y1=top,count=0;
    for(int y=top;y<bottom;y++)for(int x=left;x<right;x++)if(Pixels[(y*Width+x)*4+3]>96) {
      x0=Math.Min(x0,x);y0=Math.Min(y0,y);x1=Math.Max(x1,x+1);y1=Math.Max(y1,y+1);count++;
    }
    return new[]{x0,y0,x1,y1,count};
  }
  public int[][] Bands(int maximum) {
    int opaque=0; var ink=new bool[Height];
    for(int y=0;y<Height;y++) { int n=0;for(int x=0;x<Width;x++)if(Pixels[(y*Width+x)*4+3]>96)n++;ink[y]=n>Math.Max(12,Width/75);opaque+=n; }
    if(opaque>Width*Height*.85)throw new Exception("Source is opaque, regenerate true transparent background");
    for(int y=0;y<Height;) {
      if(ink[y]) {y++;continue;} int first=y;while(y<Height&&!ink[y])y++;
      if(first>0&&y<Height&&y-first<=4)for(int z=first;z<y;z++)ink[z]=true;
    }
    var bands=new List<int[]>();
    for(int y=0;y<Height;) {if(!ink[y]){y++;continue;}int first=y;while(y<Height&&ink[y])y++;if(y-first>=8)bands.Add(new[]{first,y});}
    while(bands.Count>maximum) {int best=0,gap=int.MaxValue;for(int i=0;i<bands.Count-1;i++){int g=bands[i+1][0]-bands[i][1];if(g<gap){gap=g;best=i;}}bands[best][1]=bands[best+1][1];bands.RemoveAt(best+1);}
    return bands.ToArray();
  }
  public int[][] GridBands(int rows) {
    var counts=new int[Height];
    for(int y=0;y<Height;y++)for(int x=0;x<Width;x++)if(Pixels[(y*Width+x)*4+3]>96)counts[y]++;
    var cuts=new int[rows+1];cuts[rows]=Height;
    double pitch=(double)Height/rows;
    for(int row=1;row<rows;row++) {
      int target=(int)Math.Round(pitch*row),window=(int)(pitch*.3),best=target;double score=double.MaxValue;
      for(int y=Math.Max(cuts[row-1]+8,target-window);y<Math.Min(Height-8,target+window);y++) {
        double value=counts[y]+Math.Abs(y-target)*.025;
        if(value<score){score=value;best=y;}
      }
      cuts[row]=best;
    }
    var result=new int[rows][];for(int row=0;row<rows;row++)result[row]=new[]{cuts[row],cuts[row+1]};return result;
  }
}
'@ -ReferencedAssemblies System.Drawing

$spriteRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$planDirectory = Join-Path $spriteRoot 'art-source/sprite-refresh'
$spriteJobs = @()
foreach($planName in @('generation-plan.json','enemy-generation-plan.json','special-generation-plan.json','witch-generation-plan.json','councilor-generation-plan.json')) {
  $planPath = Join-Path $planDirectory $planName
  if(Test-Path -LiteralPath $planPath) { $spriteJobs += (Get-Content -LiteralPath $planPath -Raw | ConvertFrom-Json).jobs }
}
$receipts = (Get-Content -LiteralPath (Join-Path $planDirectory 'generated-files.json') -Raw | ConvertFrom-Json).files
$spriteOutput = Join-Path $spriteRoot 'assets/sprites/refresh'
if(!$AnalyzeOnly) { [IO.Directory]::CreateDirectory($spriteOutput) | Out-Null }
$records = @()
foreach($job in $spriteJobs) {
  $receipt = $receipts | Where-Object { $_.id -eq $job.id -and $_.selected } | Select-Object -Last 1
  if(!$receipt) { continue }
  $sourcePath = Join-Path $spriteRoot $receipt.asset
  $loaded = [Drawing.Bitmap]::FromFile($sourcePath)
  $source = $loaded.Clone([Drawing.Rectangle]::new(0,0,$loaded.Width,$loaded.Height),[Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $loaded.Dispose()
  try {
    $ink = [SpriteInk]::new($source)
    $bands = if($job.kind -eq 'noncombat') { $ink.GridBands([int]$job.rows) } else { $ink.Bands([int]$job.rows) }
    $needed = if($job.kind -eq 'noncombat') { $job.characters.Count*3 } else { 7 }
    Write-Host "$($job.id): $($source.Width)x$($source.Height), $($bands.Count) authored rows"
    if($AnalyzeOnly) { Write-Host ($bands | ConvertTo-Json -Compress); continue }
    if($job.sourceBands) { $bands=@($job.sourceBands | ForEach-Object { ,@([int]$_[0],[int]$_[1]) }) }
    if($bands.Count -lt $needed) { throw "$($job.id): only $($bands.Count) separated rows, need $needed; inspect source and provide explicit sourceBands" }
    $actors = if($job.kind -eq 'noncombat') { $job.characters } else { @([PSCustomObject]@{id=$job.id;sourceRow=0}) }
    foreach($actor in $actors) {
      # Some generated combat atlases combine guard/special into one authored
      # row. Keep it as an explicit shared clip, not an invented eighth row.
      $rowMap = if($job.kind -eq 'noncombat') { @($actor.sourceRow,($actor.sourceRow+1),($actor.sourceRow+2)) } elseif($bands.Count -eq 7) { @(0,1,2,3,4,4,5,6) } else { @(0,1,2,3,4,5,6,7) }
      $rows = @(); $maxLeft=0.0; $maxRight=0.0; $maxAbove=0.0
      foreach($row in $rowMap) {
        $top=[Math]::Max(0,$bands[$row][0]-1);$bottom=[Math]::Min($source.Height,$bands[$row][1]+1)
        $cells=@()
        for($column=0;$column -lt 6;$column++) {
          $left=[int][Math]::Floor($column*$source.Width/6)+2
          $right=[int][Math]::Floor(($column+1)*$source.Width/6)-2
          $box=$ink.Box($left,$top,$right,$bottom)
          $cells += [PSCustomObject]@{column=$column;left=$left;right=$right;box=$box}
        }
        $sortedCounts=@($cells | ForEach-Object { $_.box[4] } | Sort-Object)
        $median=$sortedCounts[[int][Math]::Floor($sortedCounts.Count/2)]
        $selected=@($cells | Where-Object { $_.box[4] -ge [Math]::Max(40,$median*0.18) })
        if($selected.Count -lt 4) { throw "$($actor.id) row${row}: fewer than four usable full-subject frames" }
        $ground=($selected | ForEach-Object { $_.box[3] } | Measure-Object -Maximum).Maximum
        foreach($cell in $selected) {
          $center=($cell.column+.5)*$source.Width/6
          $maxLeft=[Math]::Max($maxLeft,$center-$cell.box[0]);$maxRight=[Math]::Max($maxRight,$cell.box[2]-$center)
          $maxAbove=[Math]::Max($maxAbove,$ground-$cell.box[1])
        }
        $rows += [PSCustomObject]@{sourceRow=$row;top=$top;bottom=$bottom;ground=$ground;cells=$selected}
      }
      $scale=[Math]::Min(120/[Math]::Max($maxLeft,$maxRight),224/[Math]::Max(1,$maxAbove))
      $packed=[Drawing.Bitmap]::new(1536,256*$rows.Count,[Drawing.Imaging.PixelFormat]::Format32bppArgb)
      $graphics=[Drawing.Graphics]::FromImage($packed)
      try {
        $graphics.Clear([Drawing.Color]::Transparent)
        $graphics.CompositingMode=[Drawing.Drawing2D.CompositingMode]::SourceCopy
        $graphics.InterpolationMode=[Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $graphics.PixelOffsetMode=[Drawing.Drawing2D.PixelOffsetMode]::Half
        $clipRecords=@()
        for($r=0;$r -lt $rows.Count;$r++) {
          $row=$rows[$r];$indices=@()
          for($f=0;$f -lt $row.cells.Count;$f++) {
            $cell=$row.cells[$f];$indices+=$cell.column
            $src=[Drawing.RectangleF]::new($cell.left,$row.top,$cell.right-$cell.left,$row.bottom-$row.top)
            $center=($cell.column+.5)*$source.Width/6
            $dst=[Drawing.RectangleF]::new(($f*256+128+($cell.left-$center)*$scale),($r*256+236+($row.top-$row.ground)*$scale),($src.Width*$scale),($src.Height*$scale))
            $graphics.SetClip([Drawing.Rectangle]::new($f*256,$r*256,256,256))
            $graphics.DrawImage($source,$dst,$src,[Drawing.GraphicsUnit]::Pixel)
            $graphics.ResetClip()
          }
          $clipRecords += [PSCustomObject]@{row=$r;sourceRow=$row.sourceRow;sourceFrames=$indices;frames=$row.cells.Count}
        }
        $outPath=Join-Path $spriteOutput ($actor.id+'.png')
        # Runtime-sized copies limit GPU memory; full AI originals remain above.
        $runtime=[Drawing.Bitmap]::new(768,128*$rows.Count,[Drawing.Imaging.PixelFormat]::Format32bppArgb)
        $small=[Drawing.Graphics]::FromImage($runtime)
        try {
          $small.CompositingMode=[Drawing.Drawing2D.CompositingMode]::SourceCopy
          $small.InterpolationMode=[Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
          $small.DrawImage($packed,0,0,$runtime.Width,$runtime.Height)
          $runtime.Save($outPath,[Drawing.Imaging.ImageFormat]::Png)
        } finally { $small.Dispose();$runtime.Dispose() }
        $records += [PSCustomObject]@{id=$actor.id;target=$actor.target;clipNames=$job.clipNames;job=$job.id;kind=$job.kind;image=('refresh/'+$actor.id+'.png');frameWidth=128;frameHeight=128;pivot=@(.5,.921875);source=$receipt.asset;sourceWidth=$source.Width;sourceHeight=$source.Height;sourceBands=$bands;scale=($scale*.5);clips=$clipRecords;sha256=(Get-FileHash -LiteralPath $outPath -Algorithm SHA256).Hash.ToLowerInvariant()}
      } finally { $graphics.Dispose();$packed.Dispose() }
    }
  } finally { $source.Dispose() }
}
if(!$AnalyzeOnly) {
  $report=[ordered]@{version=1;release='0.15.0';method='Mechanical RGBA frame selection, shared scale/pivot alignment and packing only; no synthesized or painted animation frames';characters=$records}
  $report | ConvertTo-Json -Depth 20 | Set-Content -LiteralPath (Join-Path $planDirectory 'packing-report.json') -Encoding utf8
  Write-Host "Packed $($records.Count) character atlases."
}
