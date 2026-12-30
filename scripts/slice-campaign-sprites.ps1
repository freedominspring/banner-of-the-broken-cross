param(
  [string]$AtlasDirectory = (Join-Path $PSScriptRoot '..\art-source\campaign-character-atlases'),
  [string]$OutputDirectory = (Join-Path $PSScriptRoot '..\assets\sprites\campaign_npcs')
)

Add-Type -AssemblyName System.Drawing

$map = @(
  @{ file = 'london-cast.png'; column = 0; id = 'thomas' },
  @{ file = 'london-cast.png'; column = 1; id = 'tavern_seamstress' },
  @{ file = 'london-cast.png'; column = 2; id = 'tavern_watchman' },
  @{ file = 'london-cast.png'; column = 3; id = 'tavern_drunk' },
  @{ file = 'royal-council.png'; column = 0; id = 'merchant' },
  @{ file = 'royal-council.png'; column = 1; id = 'king_charles' },
  @{ file = 'royal-council.png'; column = 2; id = 'egyptian_queen' },
  @{ file = 'royal-council.png'; column = 3; id = 'arabian_king' },
  @{ file = 'lord-camp.png'; column = 0; id = 'english_lord' },
  @{ file = 'lord-camp.png'; column = 1; id = 'councilor' },
  @{ file = 'lord-camp.png'; column = 2; id = 'tomas' },
  @{ file = 'lord-camp.png'; column = 3; id = 'dominion_guard' },
  @{ file = 'preacher-workers.png'; column = 0; id = 'magisterium_priest' },
  @{ file = 'preacher-workers.png'; column = 1; id = 'basement_machinist' },
  @{ file = 'preacher-workers.png'; column = 2; id = 'basement_elder' },
  @{ file = 'preacher-workers.png'; column = 3; id = 'basement_youth' },
  @{ file = 'jesus-and-disciples-1.png'; column = 0; id = 'teacher' },
  @{ file = 'jesus-and-disciples-1.png'; column = 1; id = 'disciple_peter' },
  @{ file = 'jesus-and-disciples-1.png'; column = 2; id = 'disciple_john' },
  @{ file = 'jesus-and-disciples-1.png'; column = 3; id = 'disciple_andrew' },
  @{ file = 'disciples-2.png'; column = 0; id = 'disciple_james' },
  @{ file = 'disciples-2.png'; column = 1; id = 'disciple_philip' },
  @{ file = 'disciples-2.png'; column = 2; id = 'disciple_matthew' },
  @{ file = 'disciples-2.png'; column = 3; id = 'disciple_thomas' },
  @{ file = 'mary-workers-crowd.png'; column = 0; id = 'disciple_mary' },
  @{ file = 'mary-workers-crowd.png'; column = 1; id = 'basement_friend' },
  @{ file = 'mary-workers-crowd.png'; column = 2; id = 'dream_crowd_1' },
  @{ file = 'mary-workers-crowd.png'; column = 3; id = 'dream_crowd_2' },
  @{ file = 'mary-crowd-2.png'; column = 1; id = 'dream_crowd_3' },
  @{ file = 'mary-crowd-2.png'; column = 2; id = 'dream_crowd_4' },
  @{ file = 'mary-crowd-2.png'; column = 3; id = 'dream_crowd_5' }
)

$poseNames = @('idle', 'talk', 'run')
foreach ($entry in $map) {
  $sourcePath = Join-Path $AtlasDirectory $entry.file
  $source = [System.Drawing.Bitmap]::FromFile($sourcePath)
  try {
    $left = [int][Math]::Floor($entry.column * $source.Width / 4)
    $right = [int][Math]::Floor(($entry.column + 1) * $source.Width / 4)
    for ($row = 0; $row -lt 3; $row++) {
      $top = [int][Math]::Floor($row * $source.Height / 3)
      $bottom = [int][Math]::Floor(($row + 1) * $source.Height / 3)
      $width = $right - $left
      $height = $bottom - $top
      $crop = [System.Drawing.Bitmap]::new(192, 256, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
      try {
        $graphics = [System.Drawing.Graphics]::FromImage($crop)
        try {
          $graphics.Clear([System.Drawing.Color]::Transparent)
          $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
          $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::Half
          $graphics.DrawImage($source, [System.Drawing.Rectangle]::new(0, 0, 192, 256), [System.Drawing.Rectangle]::new($left, $top, $width, $height), [System.Drawing.GraphicsUnit]::Pixel)
        } finally { $graphics.Dispose() }
        $outDir = Join-Path $OutputDirectory $entry.id
        [System.IO.Directory]::CreateDirectory($outDir) | Out-Null
        $outPath = Join-Path $outDir ($poseNames[$row] + '.png')
        $crop.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)
      } finally { $crop.Dispose() }
    }
  } finally { $source.Dispose() }
}

Write-Output "Sliced $($map.Count) characters x 3 poses into $OutputDirectory"
