param([string]$Root = (Split-Path -Parent $PSScriptRoot))
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
public static class SpellPacker {
  public static void Pack(string source, string output) {
    using (var image=new Bitmap(source)) {
      int transparent=0,opaque=0;
      for(int y=0;y<image.Height;y+=4) for(int x=0;x<image.Width;x+=4) {
        var a=image.GetPixel(x,y).A; if(a<8)transparent++; if(a>128)opaque++;
      }
      if(transparent<image.Width*image.Height/160 || opaque==0)throw new Exception("Missing real transparent spell alpha: "+source);
      using(var atlas=new Bitmap(768,640,PixelFormat.Format32bppArgb)) {
        using(var g=Graphics.FromImage(atlas)) {
          g.Clear(Color.Transparent); g.CompositingMode=CompositingMode.SourceCopy;
          g.InterpolationMode=InterpolationMode.HighQualityBicubic; g.PixelOffsetMode=PixelOffsetMode.HighQuality;
          for(int row=0;row<5;row++) for(int frame=0;frame<6;frame++) {
            float x=frame*image.Width/6f,y=row*image.Height/5f,w=image.Width/6f,h=image.Height/5f;
            // Same fixed grid for the full sequence: no per-frame recentering/jitter.
            // Transparent gutters isolate bilinear samples from adjacent effects.
            g.DrawImage(image,new Rectangle(frame*128+6,row*128+6,116,116),x,y,w,h,GraphicsUnit.Pixel);
          }
        }
        atlas.Save(output,ImageFormat.Png);
      }
      Console.WriteLine(Path.GetFileName(source)+": "+image.Width+"x"+image.Height+" RGBA -> 768x640 (30 frames)");
    }
  }
}
'@
$destination = Join-Path $Root 'assets/sprites/spells'
New-Item -ItemType Directory -Force -Path $destination | Out-Null
foreach ($hero in @('christian','wayward','natalie','edmund','bard','aseel','kayfa','stone','amara','walter')) {
  $source = Join-Path $Root "art-source/spell-fx/$hero.png"
  if (Test-Path -LiteralPath $source) { [SpellPacker]::Pack($source,(Join-Path $destination "$hero.png")) }
  else { Write-Warning "Not yet generated: $hero" }
}
