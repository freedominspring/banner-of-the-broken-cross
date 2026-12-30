<#
.SYNOPSIS
Mechanically pack selected, actually authored eight-direction RGBA sheets.
.DESCRIPTION
Run with native Windows PowerShell 5.1 (System.Drawing). Only selected receipts
are inputs; reference images, layout guides and unselected proofs are never read.
Every selected authored cell is copied once, without mirroring, repetition or painting.
Nearest-neighbor resampling preserves source RGBA colors, including partial alpha.

All selected jobs of an identity share ONE calibrated physical scale and frame
size. Each complete source gets ONE uniform calibration factor from its measured
idle/block body height to the identity's locomotion reference height. No pose or
direction is independently resized. Calibration and final packing are composed
into one nearest-neighbor sample, never two raster resizes. Original files and
raw coordinates remain unchanged; source hashes and affine transforms are reported.
Idle body height sets the preferred scale, not weapon bounds.
Frames default to 128; a whole identity may use 192 to accommodate wide poses.
If fitting still sacrifices over 20% of body height, fail for manual QA.
bodyHeight can provide a human physical-size measurement when silhouette-based
idle/block estimates are unsuitable (crouching, tall props, unusual anatomy).
Anatomical completeness,
identity and semantic facing still require human inspection of the actual images.
Locomotion layouts: idle2/run2 (4 columns), idle2/run4 (6), idle2/run6 (8),
or idle2/run6/talk2 (10). Combat remains 12 columns; every runtime layout is 8 rows.

Optional per-job manual QA fields (absolute source pixels, half-open bounds):
  sourceBands: [[top,bottom], ...]                         one per source row
  gridCuts: { rows:[0,...,height], columns:[0,...,width] }
  gridCuts: { columnsByRow:[[0,...,width], ...] }           one per source row
  sourcePivots: [[[x,y], ... columns], ... source rows]     ground anchors
  sourceCellRects: [[[x,y,width,height], ...], ...]         non-rectilinear cells
  deathGroundAlignment: 'ink-bottom'                       reviewed combat deaths
  bodyHeight: 123.0                                       measured body, no weapon
  sourceColumns: 11                                      actual authored columns
  baseSourceRows: 7                                      explicit partial source
  rowMap: [0,1,2,3,4,null,5,6]                            missing row needs strip
  clips: [{name:'idle',startColumn:0,frames:2,loop:true,
           sourceColumns:[0,1]}, ...]                     explicit source selection
  rowOverrides: [{row:6,sourceAsset:'art-source/.../east.png',
                  sourceRow:0,sourceRows:1,sourceColumns:11}]
Override strips can provide their own gridCuts/sourceBands and columnMap (one
source column index for each runtime column). All pixels remain actual authored
input. flip:true is prohibited. Discarded cells/fully overridden rows are recorded
but never body/edge validated or used for calibration. Used cells stay strict.
sourceBands and gridCuts.rows are alternatives. Explicit cuts must still leave
visible-ink margins, account for ALL visible ink and yield every nonempty authored cell.
sourceCellRects is an alternative to sourceBands/gridCuts when no full-width
gutter exists. Each [x,y,width,height] is in original source pixels. Rectangles
may overlap only over fully transparent pixels; every core pixel must belong to
one declared rectangle. Every retained cell still passes the same edge checks.
In this mode row bands are envelopes (may overlap), not safe crop boundaries;
cells[].gridRect is authoritative and columnCutsByRow can contain null entries.
Automatic detection uses real visible-ink gutters (alpha >32), never a blind
equal-size crop. Mechanical source crops include that ink plus a two-pixel halo;
all RGBA inside the crops is retained verbatim. Discarded outlying low-alpha
residue is counted in the report. No visible-ink pixel is discarded by cropping.
Automatic x anchors follow the lower body; ground y is fixed per direction using
idle (or combat block) frames, preserving vertical motion in the other poses.
Use sourcePivots for intentional airborne poses or unusually arranged subjects.
deathGroundAlignment is opt-in and only applies to the named combat death clip.
Its y anchor is the actual cell InkRect bottom (alpha >32); x is unchanged.
This translates falling/resting death poses onto the floor, never resizes them.
It takes precedence over an explicit death y pivot, not any other pose's pivot.
Reports retain sourcePivotBeforeGroundAlignment and groundMethod for auditing.
fitConstraint records the limiting cell, axis, anchor and cropped/untrimmed
bounds so a sizing failure can be diagnosed without weakening the fit gate.

Writes only assets/sprites/directional/<job.id>.png and
art-source/directional-sprites/packing-report.json. All images are validated and
staged in the OS temp directory before publishing; publication failures roll back.
The plan, receipts, references, guides and manifest are never modified.
-AnalyzeOnly performs all analysis and packing validation but writes nothing.
-SourceLayoutOnly returns directional-sprite-source-layout-v1 before identity
calibration/fit/packing and writes nothing. -JobId selects EXACT jobs in this mode.
images[].sources[] expose sourceBands, columnCutsByRow, raw cells/pivots and hashes;
no uniform-grid assumption or duplicate analysis algorithm is used.
-JobId limits the identities requested; all selected sibling jobs are included
so locomotion/combat scale cannot diverge. Previous report entries for other
identities are retained only if their selected source and output hashes still
match. Redirecting a receipt to cleaned art invalidates the previous report entry
until that identity is repacked; an old PNG cannot masquerade as its cleaned input.
-RequireAll rejects missing selected receipts for any planned job.

.EXAMPLE
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File scripts/pack-directional-sprites.ps1 -AnalyzeOnly
.EXAMPLE
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File scripts/pack-directional-sprites.ps1 -JobId wayward-locomotion,natalie-locomotion
.EXAMPLE
& ./scripts/pack-directional-sprites.ps1 -JobId @('wayward-locomotion','natalie-locomotion')
.EXAMPLE
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File scripts/pack-directional-sprites.ps1 -RequireAll
#>
[CmdletBinding()]
param(
    [string]$Root = '',
    [string[]]$JobId = @(),
    [switch]$AnalyzeOnly,
    [switch]$SourceLayoutOnly,
    [switch]$RequireAll,
    [switch]$LibraryOnly,
    [ValidateSet(128, 192)][int]$FramePixels = 128
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSEdition -ne 'Desktop') { throw 'Use native powershell.exe (Windows PowerShell 5.1), not pwsh: System.Drawing uses the Windows .NET Framework runtime.' }
if ([string]::IsNullOrWhiteSpace($Root)) { $Root = Split-Path -Parent $PSScriptRoot }
Add-Type -AssemblyName System.Drawing
if (-not ('DirectionalSpritePacking.Ink' -as [type])) {
    Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;

namespace DirectionalSpritePacking {
  public sealed class Cell {
    public int Row, Column, SourceRow, SourceColumn, SourceIndex, InkPixels, CoreInkPixels, CropInkPixels, DiscardedLowAlphaPixels, OpaquePixels;
    public int[] SourceRect, GridRect, InkRect, SupportRect, UntrimmedSupportRect;
    public double AnchorX, AnchorY, BodyHeight, SourceScale=1;
    public double GroundAnchorYBeforeAlignment;
    public string GroundMethod;
    public bool Excluded;
    public string Sha256, MirroredSha256;
    public Cell Copy() { return (Cell)MemberwiseClone(); }
  }
  public sealed class Sheet {
    public int Width, Height, Columns, Rows, InkPixels, CoreInkPixels, UnassignedLowAlphaPixels, OpaquePixels, ExcludedInkPixels, ExcludedCoreInkPixels;
    public int[][] Bands, ColumnCuts, CellRects;
    public Cell[] Cells;
    public double[] BodySamples;
    public double BodyHeight;
    public string RowDetection, ColumnDetection;
  }
  public sealed class Packed {
    public int Width, Height, InkPixels, OpaquePixels;
    public int[] CellInkPixels, CellCoreInkPixels;
    public string[] CellSha256;
  }
  public sealed class Ink : IDisposable {
    readonly Bitmap bitmap;
    readonly byte[] pixels;
    public readonly int Width, Height;
    public Ink(string path) {
      using (var loaded = new Bitmap(path)) {
        Width = loaded.Width; Height = loaded.Height;
        if (Width < 16 || Height < 16 || Width > 16384 || Height > 16384 ||
            (long)Width * Height > 64000000)
          throw new InvalidDataException("Unreasonable source dimensions.");
        bitmap = loaded.Clone(new Rectangle(0, 0, Width, Height), PixelFormat.Format32bppArgb);
      }
      pixels = new byte[checked(Width * Height * 4)];
      var data = bitmap.LockBits(new Rectangle(0,0,Width,Height), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
      try {
        for (int y = 0; y < Height; y++)
          Marshal.Copy(IntPtr.Add(data.Scan0, y * data.Stride), pixels, y * Width * 4, Width * 4);
      } finally { bitmap.UnlockBits(data); }
    }
    public void Dispose() { bitmap.Dispose(); }
    int Alpha(int x, int y) { return pixels[(y * Width + x) * 4 + 3]; }
    public static double Median(double[] values) {
      if (values.Length == 0) throw new InvalidDataException("No body calibration samples.");
      var copy = (double[])values.Clone(); Array.Sort(copy);
      int m = copy.Length / 2;
      return copy.Length % 2 == 0 ? (copy[m-1] + copy[m]) / 2 : copy[m];
    }
    static void ValidateCuts(int[] cuts, int count, int length, string label) {
      if (cuts == null || cuts.Length != count + 1 || cuts[0] != 0 || cuts[count] != length)
        throw new InvalidDataException(label + ": cuts must have count+1 entries, starting at 0 and ending at the image edge.");
      for (int i=1; i<cuts.Length; i++) if (cuts[i] - cuts[i-1] < 3)
        throw new InvalidDataException(label + ": unordered cuts or cells narrower than 3 pixels.");
    }
    // Select real visible-ink gutters. Large ambiguity fails, rather than merging
    // an arbitrary number of ink bands into the requested grid.
    static int[] DetectCuts(int[] counts, int count, string label) {
      var gaps = new List<int[]>();
      int occupied = 0;
      for (int i=0; i<counts.Length; i++) if (counts[i]>0) occupied++;
      if (occupied == 0) throw new InvalidDataException(label + ": no visible ink.");
      if (count == 1) return new int[]{0,counts.Length};
      for (int i=0; i<counts.Length;) {
        if (counts[i]>0) { i++; continue; }
        int first=i; while (i<counts.Length && counts[i]==0) i++;
        if (first>0 && i<counts.Length && i-first>=2) gaps.Add(new int[]{first,i});
      }
      if (gaps.Count < count-1)
        throw new InvalidDataException(label + ": only " + (gaps.Count+1) +
          " separated ink bands; need " + count + ". Missing/blank directions or touching cells; inspect and regenerate or supply explicit cuts.");
      gaps.Sort(delegate(int[] a, int[] b) { return (b[1]-b[0]).CompareTo(a[1]-a[0]); });
      if (gaps.Count > count-1 && gaps[count-2][1]-gaps[count-2][0] <
          (gaps[count-1][1]-gaps[count-1][0])*1.5)
        throw new InvalidDataException(label + ": ambiguous internal gaps versus cell gutters; supply explicit sourceBands/gridCuts after QA.");
      var chosen = gaps.GetRange(0,count-1);
      chosen.Sort(delegate(int[] a, int[] b) { return a[0].CompareTo(b[0]); });
      var cuts = new int[count+1]; cuts[count]=counts.Length;
      for (int i=1; i<count; i++) cuts[i]=(chosen[i-1][0]+chosen[i-1][1])/2;
      ValidateCuts(cuts,count,counts.Length,label);
      double pitch=(double)counts.Length/count;
      for (int i=0; i<count; i++) {
        int first=cuts[i], last=cuts[i+1]-1;
        while(first<=last && counts[first]==0) first++;
        while(last>=first && counts[last]==0) last--;
        if (last-first<2) throw new InvalidDataException(label + ": empty/tiny cell " + i + ".");
        // A blank bottom eighth makes seven rows span a nominal eight-row image.
        // Never infer a new direction from that large transparent margin.
        if (cuts[i+1]-cuts[i] < pitch*.35 || cuts[i+1]-cuts[i] > pitch*1.8)
          throw new InvalidDataException(label + ": implausible grid spacing; inspect source and provide explicit cuts.");
      }
      return cuts;
    }
    static int[] DetectAlignedCuts(int[] counts,int count,int[] anchor,string label) {
      var gaps=new List<int[]>();
      for(int i=0;i<counts.Length;) {
        if(counts[i]>0) {i++;continue;}
        int first=i;while(i<counts.Length && counts[i]==0)i++;
        if(first>0 && i<counts.Length && i-first>=2) gaps.Add(new int[]{first,i});
      }
      var cuts=new int[count+1];cuts[count]=counts.Length;
      for(int c=1;c<count;c++) {
        double window=Math.Min(anchor[c]-anchor[c-1],anchor[c+1]-anchor[c])*.22;
        double best=Double.PositiveInfinity;int cut=-1;
        foreach(var gap in gaps) {
          int midpoint=(gap[0]+gap[1])/2;double distance=Math.Abs(midpoint-anchor[c]);
          if(distance<=window && distance<best) {best=distance;cut=midpoint;}
        }
        if(cut<0) throw new InvalidDataException(label+": no real gutter near boundaries detected in another row; inspect actual sourceColumns/gridCuts.");
        cuts[c]=cut;
      }
      ValidateCuts(cuts,count,counts.Length,label);
      return cuts;
    }
    Cell Inspect(int row, int col, int left, int top, int right, int bottom) {
      int x0=right,y0=bottom,x1=left,y1=top,n=0,core=0,opaque=0;
      int rawX0=right,rawY0=bottom,rawX1=left,rawY1=top;
      for(int y=top;y<bottom;y++) for(int x=left;x<right;x++) {
        int a=Alpha(x,y); if(a==0) continue;
        n++; if(a>=250) opaque++;
        rawX0=Math.Min(rawX0,x);rawY0=Math.Min(rawY0,y);rawX1=Math.Max(rawX1,x+1);rawY1=Math.Max(rawY1,y+1);
        if(a<=32) continue; core++;
        x0=Math.Min(x0,x); y0=Math.Min(y0,y); x1=Math.Max(x1,x+1); y1=Math.Max(y1,y+1);
      }
      string label="row " + row + ", column " + col;
      if(core<8 || x1-x0<2 || y1-y0<2) throw new InvalidDataException(label + ": empty/tiny authored cell (low-alpha residue is not a direction).");
      if(x0<=left || y0<=top || x1>=right || y1>=bottom)
        throw new InvalidDataException(label + ": ink touches crop/image edge (clipped body, accessory, or unsafe cut).");
      // Do not hide an undeclared eleventh column by packing two people into
      // one wide cell. A detached small prop does not meet both area/height tests.
      int span=x1-x0;var profile=new int[span];var tops=new int[span];var bottoms=new int[span];
      for(int i=0;i<span;i++) tops[i]=y1;
      for(int y=y0;y<y1;y++) for(int x=x0;x<x1;x++) if(Alpha(x,y)>32) {
        int i=x-x0;profile[i]++;tops[i]=Math.Min(tops[i],y);bottoms[i]=Math.Max(bottoms[i],y+1);
      }
      for(int i=0;i<span;) {
        if(profile[i]>0) {i++;continue;}
        int first=i;while(i<span && profile[i]==0)i++;
        if(i-first<2 || first==0 || i==span) continue;
        int leftCount=0,rightCount=0,leftTop=y1,rightTop=y1,leftBottom=y0,rightBottom=y0;
        for(int x=0;x<first;x++) {leftCount+=profile[x];leftTop=Math.Min(leftTop,tops[x]);leftBottom=Math.Max(leftBottom,bottoms[x]);}
        for(int x=i;x<span;x++) {rightCount+=profile[x];rightTop=Math.Min(rightTop,tops[x]);rightBottom=Math.Max(rightBottom,bottoms[x]);}
        if(leftCount>core*.2 && rightCount>core*.2 && leftBottom-leftTop>(y1-y0)*.65 && rightBottom-rightTop>(y1-y0)*.65)
          throw new InvalidDataException(label+": two substantial full-height subjects share a cell; inspect actual sourceColumns/column cuts, never merge extra authored frames.");
      }
      // Lower-half mass locates the body independently of a lateral weapon.
      int lower=y0+(y1-y0)/2;
      var mass=new int[x1-x0]; long total=0;
      for(int y=lower;y<y1;y++) for(int x=x0;x<x1;x++) {
        int a=Alpha(x,y); if(a>32) { mass[x-x0]+=a; total+=a; }
      }
      if(total==0) throw new InvalidDataException(label + ": no solid lower body.");
      long cumulative=0; int center=x0;
      for(int i=0;i<mass.Length;i++) { cumulative+=mass[i]; if(cumulative>=total/2) {center=x0+i;break;} }
      int half=Math.Max(2,(int)Math.Round((y1-y0)*.15));
      int bandLeft=Math.Max(x0,center-half), bandRight=Math.Min(x1,center+half+1);
      int minimum=Math.Max(2,(int)Math.Ceiling((bandRight-bandLeft)*.18));
      int bodyTop=y1,bodyBottom=y0;
      for(int y=y0;y<y1;y++) {
        int hits=0; for(int x=bandLeft;x<bandRight;x++) if(Alpha(x,y)>32) hits++;
        if(hits>=minimum) {bodyTop=Math.Min(bodyTop,y);bodyBottom=y+1;}
      }
      if(bodyBottom-bodyTop<3) throw new InvalidDataException(label + ": cannot measure body; inspect source.");
      // Crop distant near-transparent speckles, never erase or repaint pixels.
      // The complete grid cell remains audited separately from this source crop.
      int cropLeft=Math.Max(left,x0-2),cropTop=Math.Max(top,y0-2),cropRight=Math.Min(right,x1+2),cropBottom=Math.Min(bottom,y1+2);
      int supportX0=cropRight,supportY0=cropBottom,supportX1=cropLeft,supportY1=cropTop,cropInk=0;
      for(int y=cropTop;y<cropBottom;y++) for(int x=cropLeft;x<cropRight;x++) if(Alpha(x,y)>0) {
        cropInk++;supportX0=Math.Min(supportX0,x);supportY0=Math.Min(supportY0,y);supportX1=Math.Max(supportX1,x+1);supportY1=Math.Max(supportY1,y+1);
      }
      var cell=new Cell { Row=row,Column=col,SourceRow=row,SourceColumn=col,
        SourceRect=new int[]{cropLeft,cropTop,cropRight-cropLeft,cropBottom-cropTop},GridRect=new int[]{left,top,right-left,bottom-top},
        InkRect=new int[]{x0,y0,x1-x0,y1-y0},SupportRect=new int[]{supportX0,supportY0,supportX1-supportX0,supportY1-supportY0},
        UntrimmedSupportRect=new int[]{rawX0,rawY0,rawX1-rawX0,rawY1-rawY0},InkPixels=n,CoreInkPixels=core,CropInkPixels=cropInk,DiscardedLowAlphaPixels=n-cropInk,OpaquePixels=opaque,
        AnchorX=center+.5,AnchorY=bodyBottom,BodyHeight=bodyBottom-bodyTop };
      cell.Sha256=Fingerprint(pixels,Width,cell.InkRect,false);
      cell.MirroredSha256=Fingerprint(pixels,Width,cell.InkRect,true);
      return cell;
    }
    static string Fingerprint(byte[] data, int width, int[] rect, bool mirror) {
      // Canonical trimmed pixels ignore hidden RGB and transparent padding.
      using(var hash=SHA256.Create()) {
        byte[] size=Encoding.ASCII.GetBytes(rect[2]+":"+rect[3]+":");
        hash.TransformBlock(size,0,size.Length,size,0);
        var line=new byte[rect[2]*4];
        for(int y=rect[1];y<rect[1]+rect[3];y++) {
          Array.Clear(line,0,line.Length);
          for(int i=0;i<rect[2];i++) {
            int x=rect[0]+(mirror?rect[2]-1-i:i),at=(y*width+x)*4;
            if(data[at+3]!=0) Buffer.BlockCopy(data,at,line,i*4,4);
          }
          hash.TransformBlock(line,0,line.Length,line,0);
        }
        hash.TransformFinalBlock(new byte[0],0,0);
        return BitConverter.ToString(hash.Hash).Replace("-","").ToLowerInvariant();
      }
    }
    public static void ValidateDirections(Sheet sheet, int columns, int rows) {
      var cells=sheet.Cells;
      var signatures=new HashSet<string>();
      for(int r=0;r<rows;r++) {
        var normal=new StringBuilder();var mirror=new StringBuilder();
        for(int c=0;c<columns;c++) {normal.Append(cells[r*columns+c].Sha256);mirror.Append(cells[r*columns+c].MirroredSha256);}
        if(signatures.Contains(normal.ToString()))
          throw new InvalidDataException("Direction row " + r + " repeats or exactly mirrors another authored row; regenerate actual directions.");
        signatures.Add(normal.ToString());signatures.Add(mirror.ToString());
      }
    }
    public Sheet Analyze(int columns,int rows,int[][] bands,int[] rowCuts,int[][] colCuts,
                         double[][] pivots,int[] standingColumns,double explicitBodyHeight,bool[] retainedCells,int[][] cellRects) {
      if(retainedCells==null || retainedCells.Length!=rows*columns) throw new InvalidDataException("Retained source-cell mask does not match grid.");
      var retainedRows=new bool[rows];int retainedCount=0;
      for(int r=0;r<rows;r++) for(int c=0;c<columns;c++) if(retainedCells[r*columns+c]) {retainedRows[r]=true;retainedCount++;}
      var sheet=new Sheet {Width=Width,Height=Height,Columns=columns,Rows=rows};
      var vertical=new int[Height];
      for(int y=0;y<Height;y++) for(int x=0;x<Width;x++) {
        int a=Alpha(x,y); if(a>0) sheet.InkPixels++; if(a>32) {vertical[y]++;sheet.CoreInkPixels++;} if(a>=250) sheet.OpaquePixels++;
      }
      if(retainedCount==0) {
        sheet.Bands=new int[rows][];sheet.ColumnCuts=new int[rows][];sheet.Cells=new Cell[rows*columns];sheet.BodySamples=new double[0];sheet.BodyHeight=Double.NaN;
        sheet.RowDetection=sheet.ColumnDetection="excluded source; no retained runtime cells";
        sheet.ExcludedInkPixels=sheet.InkPixels;sheet.ExcludedCoreInkPixels=sheet.CoreInkPixels;
        for(int r=0;r<rows;r++) for(int c=0;c<columns;c++) sheet.Cells[r*columns+c]=new Cell {Row=r,Column=c,SourceRow=r,SourceColumn=c,Excluded=true};
        return sheet;
      }
      if(sheet.InkPixels==0 || (retainedCount==rows*columns && (double)sheet.InkPixels/(Width*Height)>.95))
        throw new InvalidDataException("Source is empty or opaque; a real transparent RGBA background is required.");
      if(cellRects!=null) {
        if(bands!=null || rowCuts!=null || colCuts!=null) throw new InvalidDataException("Use sourceCellRects OR sourceBands/gridCuts, not both.");
        if(cellRects.Length!=rows*columns) throw new InvalidDataException("sourceCellRects must describe every declared source cell.");
        var assigned=new byte[Width*Height];int coveredCore=0;
        bands=new int[rows][];
        for(int r=0;r<rows;r++) {
          int top=Height,bottom=0;
          for(int c=0;c<columns;c++) {
            var rect=cellRects[r*columns+c];
            if(rect==null || rect.Length!=4 || rect[0]<0 || rect[1]<0 || rect[2]<3 || rect[3]<3 || (long)rect[0]+rect[2]>Width || (long)rect[1]+rect[3]>Height)
              throw new InvalidDataException("sourceCellRects row "+r+" column "+c+": invalid original-pixel rectangle.");
            top=Math.Min(top,rect[1]);bottom=Math.Max(bottom,rect[1]+rect[3]);
            for(int y=rect[1];y<rect[1]+rect[3];y++) for(int x=rect[0];x<rect[0]+rect[2];x++) {
              int a=Alpha(x,y);if(a==0) continue;
              int at=y*Width+x;
              if(assigned[at]!=0) throw new InvalidDataException("sourceCellRects assign visible pixel ("+x+","+y+") more than once; overlapping authored ink is prohibited.");
              assigned[at]=1;if(a>32)coveredCore++;
            }
          }
          bands[r]=new int[]{top,bottom};
        }
        if(coveredCore!=sheet.CoreInkPixels) throw new InvalidDataException("sourceCellRects omit "+(sheet.CoreInkPixels-coveredCore)+" visible core pixels; no authored body/prop pixels may be silently discarded.");
        sheet.CellRects=cellRects;sheet.RowDetection="explicit sourceCellRects; row envelopes may overlap";
      }
      if(bands!=null && rowCuts!=null) throw new InvalidDataException("Use sourceBands OR gridCuts.rows, not both.");
      if(cellRects!=null) { /* Per-cell rectangles have already validated coverage. */ }
      else if(bands!=null) {
        if(bands.Length!=rows) throw new InvalidDataException("sourceBands must describe exactly the declared authored row count.");
        int previous=0;
        foreach(var b in bands) {
          if(b.Length!=2 || b[0]<previous || b[1]<=b[0]+2 || b[1]>Height)
            throw new InvalidDataException("sourceBands must be ordered nonoverlapping [top,bottom) bounds.");
          previous=b[1];
        }
        sheet.RowDetection="explicit sourceBands";
      } else {
        if(rowCuts==null) {rowCuts=DetectCuts(vertical,rows,"Direction rows");sheet.RowDetection="transparent gutters";}
        else {ValidateCuts(rowCuts,rows,Height,"Direction rows");sheet.RowDetection="explicit gridCuts.rows";}
        bands=new int[rows][]; for(int r=0;r<rows;r++) bands[r]=new int[]{rowCuts[r],rowCuts[r+1]};
      }
      sheet.Bands=bands; sheet.ColumnCuts=new int[rows][];
      if(colCuts!=null && colCuts.Length!=rows) throw new InvalidDataException("columnsByRow must contain the declared number of rows.");
      if(pivots!=null && pivots.Length!=rows*columns) throw new InvalidDataException("sourcePivots must cover every authored cell.");
      var cells=new List<Cell>();var bodySamples=new List<double>();int accounted=0,accountedCore=0;
      var horizontalByRow=new int[rows][];var automaticCuts=new int[rows][];int[] anchor=null;bool aligned=false;
      if(colCuts==null && cellRects==null) for(int r=0;r<rows;r++) {
        if(!retainedRows[r]) continue;
        var horizontal=new int[Width];
        for(int y=bands[r][0];y<bands[r][1];y++) for(int x=0;x<Width;x++) if(Alpha(x,y)>32) horizontal[x]++;
        horizontalByRow[r]=horizontal;
        try {automaticCuts[r]=DetectCuts(horizontal,columns,"Columns in direction row "+r);if(anchor==null)anchor=automaticCuts[r];}
        catch(InvalidDataException) {automaticCuts[r]=null;}
      }
      for(int r=0;r<rows;r++) {
        if(!retainedRows[r] && cellRects==null) {
          // Only the row's layout extent remains relevant. Old clipped boots,
          // empty cells or touching columns in a replaced row are not runtime art.
          for(int y=bands[r][0];y<bands[r][1];y++) for(int x=0;x<Width;x++) {
            int a=Alpha(x,y);if(a>0) {accounted++;sheet.ExcludedInkPixels++;}if(a>32) {accountedCore++;sheet.ExcludedCoreInkPixels++;}
          }
          for(int c=0;c<columns;c++) cells.Add(new Cell {Row=r,Column=c,SourceRow=r,SourceColumn=c,Excluded=true});
          continue;
        }
        int[] cuts=null;
        if(cellRects!=null) { /* No rectangular row-wide cuts are assumed. */ }
        else if(colCuts==null) {
          cuts=automaticCuts[r];
          if(cuts==null) {
            if(anchor==null) cuts=DetectCuts(horizontalByRow[r],columns,"Columns in direction row "+r);
            else {cuts=DetectAlignedCuts(horizontalByRow[r],columns,anchor,"Columns in direction row "+r);aligned=true;}
          }
        } else {cuts=colCuts[r];ValidateCuts(cuts,columns,Width,"Columns in row " + r);}
        sheet.ColumnCuts[r]=cuts;
        var rowCells=new List<Cell>();var grounds=new List<double>();
        for(int c=0;c<columns;c++) {
          int[] rect=cellRects==null?new int[]{cuts[c],bands[r][0],cuts[c+1]-cuts[c],bands[r][1]-bands[r][0]}:cellRects[r*columns+c];
          if(!retainedCells[r*columns+c]) {
            var excluded=new Cell {Row=r,Column=c,SourceRow=r,SourceColumn=c,Excluded=true,GridRect=rect};
            for(int y=rect[1];y<rect[1]+rect[3];y++) for(int x=rect[0];x<rect[0]+rect[2];x++) {
              int a=Alpha(x,y);if(a>0) {accounted++;sheet.ExcludedInkPixels++;}if(a>32) {accountedCore++;sheet.ExcludedCoreInkPixels++;}
            }
            rowCells.Add(excluded);continue;
          }
          var cell=Inspect(r,c,rect[0],rect[1],rect[0]+rect[2],rect[1]+rect[3]);
          rowCells.Add(cell); accounted+=cell.InkPixels;accountedCore+=cell.CoreInkPixels;
          if(Array.IndexOf(standingColumns,c)>=0) {grounds.Add(cell.AnchorY);bodySamples.Add(cell.BodyHeight);}
        }
        double ground=retainedRows[r]?Median(grounds.ToArray()):Double.NaN;
        for(int c=0;c<columns;c++) {
          var cell=rowCells[c];cell.AnchorY=ground;
          if(cell.Excluded) {cells.Add(cell);continue;}
          if(pivots!=null) {
            var p=pivots[r*columns+c];
            if(p.Length!=2 || Double.IsNaN(p[0]) || Double.IsNaN(p[1]) || Double.IsInfinity(p[0]) || Double.IsInfinity(p[1]) ||
               p[0]<cell.GridRect[0] || p[0]>cell.GridRect[0]+cell.GridRect[2] || p[1]<cell.GridRect[1] || p[1]>cell.GridRect[1]+cell.GridRect[3])
              throw new InvalidDataException("sourcePivots must be finite absolute points inside their cells.");
            cell.AnchorX=p[0];cell.AnchorY=p[1];
          }
          cell.GroundAnchorYBeforeAlignment=cell.AnchorY;
          cell.GroundMethod=pivots==null?"fixed idle/block ground per source row":"explicit sourcePivots";
          cells.Add(cell);
        }
      }
      if(accountedCore!=sheet.CoreInkPixels) throw new InvalidDataException("Explicit bands omit visible source ink; no authored body/prop pixels may be silently discarded.");
      sheet.UnassignedLowAlphaPixels=sheet.InkPixels-accounted;
      sheet.ColumnDetection=cellRects!=null?"explicit sourceCellRects; cells[].gridRect authoritative":colCuts==null?(aligned?"visible-ink gutters with alignment to independently detected row boundaries":"visible-ink gutters per direction"):"explicit gridCuts";
      sheet.Cells=cells.ToArray();
      sheet.BodySamples=bodySamples.ToArray();
      sheet.BodyHeight=Double.IsNaN(explicitBodyHeight)?Median(bodySamples.ToArray()):explicitBodyHeight;
      if(sheet.BodyHeight<=0 || Double.IsInfinity(sheet.BodyHeight) || sheet.BodyHeight>Height)
        throw new InvalidDataException("bodyHeight must be a positive measured source-pixel height.");
      return sheet;
    }
    public static Sheet SelectColumns(Sheet source,int[] map,int[] rowMap,int columns,int rows) {
      var selected=new Sheet {Width=source.Width,Height=source.Height,InkPixels=source.InkPixels,
        CoreInkPixels=source.CoreInkPixels,UnassignedLowAlphaPixels=source.UnassignedLowAlphaPixels,OpaquePixels=source.OpaquePixels,Bands=source.Bands,ColumnCuts=source.ColumnCuts,CellRects=source.CellRects,
        BodyHeight=source.BodyHeight,RowDetection=source.RowDetection,ColumnDetection=source.ColumnDetection,
        Cells=new Cell[columns*rows]};
      int sourceColumns=source.Columns;
      for(int r=0;r<rows;r++) for(int c=0;c<columns;c++) {
        if(rowMap[r]<0) continue; // Must be replaced by actual authored strip cells.
        if(rowMap[r]>=source.Bands.Length) throw new InvalidDataException("Source row map is out of range.");
        if(map[c]<0 || map[c]>=sourceColumns) throw new InvalidDataException("Source column map is out of range.");
        var cell=source.Cells[rowMap[r]*sourceColumns+map[c]].Copy();
        if(cell.Excluded) throw new InvalidDataException("A discarded source cell was unexpectedly selected.");
        cell.Column=c;cell.Row=r;
        selected.Cells[r*columns+c]=cell;
      }
      return selected;
    }
    public static double FitScale(Sheet sheet,int framePixels) {
      double fit=Double.PositiveInfinity,px=framePixels*.5,py=framePixels*.921875;
      foreach(var c in sheet.Cells) {
        double left=(c.AnchorX-c.SupportRect[0])*c.SourceScale,right=(c.SupportRect[0]+c.SupportRect[2]-c.AnchorX)*c.SourceScale;
        double above=(c.AnchorY-c.SupportRect[1])*c.SourceScale,below=(c.SupportRect[1]+c.SupportRect[3]-c.AnchorY)*c.SourceScale;
        if(left>0) fit=Math.Min(fit,(px-2)/left);
        if(right>0) fit=Math.Min(fit,(framePixels-px-2)/right);
        if(above>0) fit=Math.Min(fit,(py-2)/above);
        if(below>0) fit=Math.Min(fit,(framePixels-py-2)/below);
      }
      return fit;
    }
    public static Packed Pack(Sheet sheet,int columns,int rows,int framePixels,double scale,string[] sourcePaths,string output) {
      var sources=new List<Ink>();
      try {
      foreach(var path in sourcePaths) sources.Add(new Ink(path));
      int w=columns*framePixels,h=rows*framePixels;
      var rgba=new byte[checked(w*h*4)];var result=new Packed {Width=w,Height=h,
        CellInkPixels=new int[columns*rows],CellCoreInkPixels=new int[columns*rows],CellSha256=new string[columns*rows]};
      foreach(var c in sheet.Cells) {
        var sourceInk=sources[c.SourceIndex];var sourcePixels=sourceInk.pixels;
        int index=c.Row*columns+c.Column,count=0;double effectiveScale=scale*c.SourceScale;
        if(effectiveScale<=0 || Double.IsNaN(effectiveScale) || Double.IsInfinity(effectiveScale)) throw new InvalidDataException("Invalid source calibration scale.");
        for(int y=0;y<framePixels;y++) for(int x=0;x<framePixels;x++) {
          int sx=(int)Math.Floor(c.AnchorX+(x+.5-framePixels*.5)/effectiveScale);
          int sy=(int)Math.Floor(c.AnchorY+(y+.5-framePixels*.921875)/effectiveScale);
          if(sx<c.SourceRect[0] || sy<c.SourceRect[1] || sx>=c.SourceRect[0]+c.SourceRect[2] || sy>=c.SourceRect[1]+c.SourceRect[3]) continue;
          int source=(sy*sourceInk.Width+sx)*4;if(sourcePixels[source+3]==0) continue;
          if(x<1 || y<1 || x>=framePixels-1 || y>=framePixels-1)
            throw new InvalidDataException("Packed ink would touch frame edge; refuse clipping.");
          int target=((c.Row*framePixels+y)*w+c.Column*framePixels+x)*4;
          Buffer.BlockCopy(sourcePixels,source,rgba,target,4);count++;result.InkPixels++;
          if(sourcePixels[source+3]>32) result.CellCoreInkPixels[index]++;
          if(sourcePixels[source+3]>=250) result.OpaquePixels++;
        }
        if(result.CellCoreInkPixels[index]<8) throw new InvalidDataException("Authored cell vanished while downsampling; inspect scale/source.");
        result.CellInkPixels[index]=count;
        result.CellSha256[index]=Fingerprint(rgba,w,new int[]{c.Column*framePixels,c.Row*framePixels,framePixels,framePixels},false);
      }
      // Resampling must not turn eight different inputs into repeated directions.
      var rowsSeen=new HashSet<string>();
      for(int r=0;r<rows;r++) {
        var signature=new StringBuilder();
        for(int c=0;c<columns;c++) signature.Append(result.CellSha256[r*columns+c]);
        if(!rowsSeen.Add(signature.ToString())) throw new InvalidDataException("Directions collapse to duplicate pixels at runtime size.");
      }
      if(!String.IsNullOrEmpty(output)) using(var packed=new Bitmap(w,h,PixelFormat.Format32bppArgb)) {
        var bits=packed.LockBits(new Rectangle(0,0,w,h),ImageLockMode.WriteOnly,PixelFormat.Format32bppArgb);
        try {for(int y=0;y<h;y++) Marshal.Copy(rgba,y*w*4,IntPtr.Add(bits.Scan0,y*bits.Stride),w*4);}
        finally {packed.UnlockBits(bits);}
        packed.Save(output,ImageFormat.Png);
        using(var check=new Bitmap(output)) {
          if(check.Width!=w || check.Height!=h || check.PixelFormat!=PixelFormat.Format32bppArgb)
            throw new InvalidDataException("Saved PNG failed RGBA/dimension verification.");
        }
      }
      return result;
      } finally {foreach(var source in sources) source.Dispose();}
    }
  }
}
'@
}

function Get-Optional($Object, [string]$Name, $Default = $null) {
    $property = $Object.PSObject.Properties[$Name]
    if ($null -eq $property) { return $Default }
    return $property.Value
}
function Get-Integer($Value, [string]$Label) {
    $number = 0.0
    if ($null -eq $Value -or -not [double]::TryParse([string]$Value, [Globalization.NumberStyles]::Float,
            [Globalization.CultureInfo]::InvariantCulture, [ref]$number) -or
        [double]::IsNaN($number) -or [double]::IsInfinity($number) -or
        $number -ne [math]::Truncate($number) -or $number -lt 0 -or $number -gt [int]::MaxValue) {
        throw "$Label must be a nonnegative integer."
    }
    return [int]$number
}
function Get-CutArray($Values, [string]$Label) {
    $items = @($Values)
    $result = New-Object 'int[]' $items.Count
    for ($i = 0; $i -lt $items.Count; $i++) { $result[$i] = Get-Integer $items[$i] "$Label[$i]" }
    return ,$result
}
function Get-CutMatrix($Values, [string]$Label) {
    $items = @($Values)
    $result = New-Object 'int[][]' $items.Count
    for ($i = 0; $i -lt $items.Count; $i++) { $result[$i] = Get-CutArray $items[$i] "$Label[$i]" }
    return ,$result
}
function Get-Hash([string]$Path) { return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant() }
function Get-FitConstraint($Sheet, [int]$Size) {
    $worst = $null
    foreach ($cell in $Sheet.Cells) {
        $extents = @(($cell.AnchorX-$cell.SupportRect[0]),($cell.SupportRect[0]+$cell.SupportRect[2]-$cell.AnchorX),($cell.AnchorY-$cell.SupportRect[1]),($cell.SupportRect[1]+$cell.SupportRect[3]-$cell.AnchorY)) | ForEach-Object { $_*$cell.SourceScale }
        $space = @(($Size*.5-2),($Size*.5-2),($Size*.921875-2),($Size*(1-.921875)-2))
        for ($axis=0; $axis -lt 4; $axis++) {
            if ($extents[$axis] -le 0) { continue }
            $limit = $space[$axis]/$extents[$axis]
            if ($null -eq $worst -or $limit -lt $worst.scale) {
                $worst = [pscustomobject][ordered]@{framePixels=$Size;scale=$limit;sourceScale=$cell.SourceScale;row=$cell.Row;column=$cell.Column;sourceIndex=$cell.SourceIndex;axis=@('left','right','above','below')[$axis];extent=$extents[$axis];availablePixels=$space[$axis];sourcePivot=@($cell.AnchorX,$cell.AnchorY);inkRect=@($cell.InkRect);supportRect=@($cell.SupportRect);untrimmedSupportRect=@($cell.UntrimmedSupportRect)}
            }
        }
    }
    return $worst
}
function Read-Source($Config, [string]$Asset, [int]$Columns, [int]$Rows, [int[]]$Standing, [string]$Label, [bool[]]$RetainedCells = $null) {
    $sourcePath = Resolve-UnderRoot $Asset "$Label source"
    if ([IO.Path]::GetExtension($sourcePath) -ine '.png' -or -not (Test-Path -LiteralPath $sourcePath -PathType Leaf)) { throw "$Label source must be an existing PNG." }
    if ($Asset.Replace('\','/') -match '(^|/)(guides|references)(/|$)' -or
        $Asset.Replace('\','/').StartsWith('assets/sprites/', [StringComparison]::OrdinalIgnoreCase)) { throw 'Guides, references and runtime art cannot be selected generator outputs.' }
    $cuts = Get-Optional $Config 'gridCuts'
    $bands = $null; $rowCuts = $null; $colCuts = $null; $pivots = $null; $cellRects = $null
    if ($null -ne (Get-Optional $Config 'sourceCellRects')) {
        $rectRows = @($Config.sourceCellRects)
        if ($rectRows.Count -ne $Rows) { throw 'sourceCellRects must contain the declared source rows.' }
        $cellRects = New-Object 'int[][]' ($Rows*$Columns)
        for ($r=0; $r -lt $Rows; $r++) {
            if (@($rectRows[$r]).Count -ne $Columns) { throw 'sourceCellRects must contain every source column.' }
            for ($c=0; $c -lt $Columns; $c++) { $cellRects[$r*$Columns+$c] = Get-CutArray $rectRows[$r][$c] "$Label sourceCellRects[$r][$c]" }
        }
    }
    if ($null -ne (Get-Optional $Config 'sourceBands')) { $bands = Get-CutMatrix $Config.sourceBands "$Label sourceBands" }
    if ($null -ne $cuts) {
        if ($null -ne (Get-Optional $cuts 'rows')) { $rowCuts = Get-CutArray $cuts.rows "$Label row cuts" }
        if ($null -ne (Get-Optional $cuts 'columns') -and $null -ne (Get-Optional $cuts 'columnsByRow')) { throw 'Use gridCuts.columns OR columnsByRow.' }
        if ($null -ne (Get-Optional $cuts 'columns')) {
            $common = Get-CutArray $cuts.columns "$Label column cuts"
            $colCuts = New-Object 'int[][]' $Rows
            for ($r=0; $r -lt $Rows; $r++) { $colCuts[$r] = $common }
        } elseif ($null -ne (Get-Optional $cuts 'columnsByRow')) { $colCuts = Get-CutMatrix $cuts.columnsByRow "$Label column cuts" }
    }
    if ($null -ne (Get-Optional $Config 'sourcePivots')) {
        $pivotRows = @($Config.sourcePivots)
        if ($pivotRows.Count -ne $Rows) { throw 'sourcePivots must contain the declared source rows.' }
        $pivots = New-Object 'double[][]' ($Rows*$Columns)
        for ($r=0; $r -lt $Rows; $r++) {
            if (@($pivotRows[$r]).Count -ne $Columns) { throw 'sourcePivots must contain every source column.' }
            for ($c=0; $c -lt $Columns; $c++) { $pivots[$r*$Columns+$c] = [double[]]$pivotRows[$r][$c] }
        }
    }
    $bodyHeight = [double]::NaN
    if ($null -ne (Get-Optional $Config 'bodyHeight')) {
        $bodyHeight = [double]$Config.bodyHeight
        if ($bodyHeight -le 0 -or [double]::IsNaN($bodyHeight) -or [double]::IsInfinity($bodyHeight)) { throw 'Explicit bodyHeight must be a finite positive source-pixel measurement.' }
    }
    $hash = Get-Hash $sourcePath
    if ($null -eq $RetainedCells) { $RetainedCells = [bool[]](@($true)*($Rows*$Columns)) }
    $ink = [DirectionalSpritePacking.Ink]::new($sourcePath)
    try { $sheet = $ink.Analyze($Columns,$Rows,$bands,$rowCuts,$colCuts,$pivots,$Standing,$bodyHeight,$RetainedCells,$cellRects) }
    finally { $ink.Dispose() }
    return [pscustomobject]@{asset=$Asset;path=$sourcePath;hash=$hash;sheet=$sheet;columns=$Columns;rows=$Rows;standing=$Standing;retainedCells=$RetainedCells;manualPivots=($null -ne $pivots);manualBodyHeight=(-not [double]::IsNaN($bodyHeight))}
}
function Get-SourceRecords($Item, $RuntimeCells) {
    for ($s=0; $s -lt $Item.sources.Count; $s++) {
        $source=$Item.sources[$s]; $sourceSheet=$source.sheet; $sourceCells=@()
        foreach ($cell in $sourceSheet.Cells) {
            $selectedCell=@($RuntimeCells | Where-Object { $_.sourceIndex -eq $s -and $_.sourceRow -eq $cell.SourceRow -and $_.sourceColumn -eq $cell.SourceColumn })
            $sourceCells += [pscustomobject][ordered]@{row=$cell.SourceRow;column=$cell.SourceColumn;excluded=$cell.Excluded;excludedReason=$(if($cell.Excluded){'No retained runtime cell; superseded row/unused source column'}else{$null});sourceRect=$cell.SourceRect;gridRect=$cell.GridRect;inkRect=$cell.InkRect;supportRect=$cell.SupportRect;untrimmedSupportRect=$cell.UntrimmedSupportRect;sourcePivot=$(if($cell.Excluded){$null}else{@($cell.AnchorX,$cell.AnchorY)});inkPixels=$cell.InkPixels;coreInkPixels=$cell.CoreInkPixels;croppedInkPixels=$cell.CropInkPixels;discardedLowAlphaPixels=$cell.DiscardedLowAlphaPixels;opaquePixels=$cell.OpaquePixels;pixelSha256=$cell.Sha256;bodyHeight=$(if($cell.Excluded){$null}else{$cell.BodyHeight});selected=($selectedCell.Count -gt 0);runtimeCells=@($selectedCell | ForEach-Object { ,@($_.row,$_.column) })}
        }
        $inkBands=@(); $inkColumns=@(); $excludedRows=@()
        for ($r=0; $r -lt $source.rows; $r++) {
            $rowCells=@($sourceSheet.Cells | Where-Object { $_.SourceRow -eq $r -and -not $_.Excluded })
            if ($rowCells.Count -eq 0) { $inkBands += ,$null; $inkColumns += ,@(); $excludedRows += $r; continue }
            $top=($rowCells | ForEach-Object {$_.InkRect[1]} | Measure-Object -Minimum).Minimum
            $bottom=($rowCells | ForEach-Object {$_.InkRect[1]+$_.InkRect[3]} | Measure-Object -Maximum).Maximum
            $inkBands += ,@([int]$top,[int]$bottom)
            $inkColumns += ,@($rowCells | ForEach-Object { ,@($_.InkRect[0],($_.InkRect[0]+$_.InkRect[2])) })
        }
        $explicitRects = if($null -eq $sourceSheet.CellRects){$null}else{@(for($r=0;$r -lt $source.rows;$r++){,@($sourceCells | Where-Object row -eq $r | ForEach-Object {,$_.gridRect})})}
        [pscustomobject][ordered]@{sourceIndex=$s;asset=$source.asset;sha256=$source.hash;width=$sourceSheet.Width;height=$sourceSheet.Height;rows=$source.rows;columns=$source.columns;actualRowBandCount=@($sourceSheet.Bands | Where-Object {$null -ne $_}).Count;validatedRowBandCount=($source.rows-$excludedRows.Count);actualColumnBandCounts=$(if($null -ne $sourceSheet.CellRects){@(@($source.columns)*$source.rows)}else{@($sourceSheet.ColumnCuts | ForEach-Object {if($null -eq $_){$null}else{$_.Length-1}})});rowBands=$inkBands;columnBandsByRow=$inkColumns;sourceBands=$sourceSheet.Bands;columnCutsByRow=$sourceSheet.ColumnCuts;sourceCellRects=$explicitRects;rowDetection=$sourceSheet.RowDetection;columnDetection=$sourceSheet.ColumnDetection;bodyHeight=$(if([double]::IsNaN($sourceSheet.BodyHeight)){$null}else{$sourceSheet.BodyHeight});bodySamples=$sourceSheet.BodySamples;excludedRows=$excludedRows;excludedCellCount=@($sourceCells | Where-Object excluded).Count;excludedInkPixels=$sourceSheet.ExcludedInkPixels;excludedCoreInkPixels=$sourceSheet.ExcludedCoreInkPixels;unassignedLowAlphaPixels=$sourceSheet.UnassignedLowAlphaPixels;calibration=(Get-Optional $source 'calibration');cells=$sourceCells}
    }
}
function Resolve-UnderRoot([string]$Relative, [string]$Label) {
    if ([string]::IsNullOrWhiteSpace($Relative) -or [IO.Path]::IsPathRooted($Relative)) { throw "$Label must be a repository-relative path." }
    $path = [IO.Path]::GetFullPath((Join-Path $script:SpriteRoot $Relative))
    if (-not $path.StartsWith($script:RootPrefix, [StringComparison]::OrdinalIgnoreCase)) { throw "$Label escapes Root." }
    # Disallow symlinks/junctions, including ancestors, for input/output confinement.
    $cursor = $path
    while ($cursor.Length -ge $script:SpriteRoot.Length) {
        if (Test-Path -LiteralPath $cursor) {
            if (((Get-Item -LiteralPath $cursor -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { throw "$Label traverses a reparse point: $cursor" }
        }
        if ($cursor -eq $script:SpriteRoot) { break }
        $cursor = [IO.Path]::GetDirectoryName($cursor)
    }
    return $path
}

$script:SpriteRoot = (Resolve-Path -LiteralPath $Root).Path.TrimEnd([IO.Path]::DirectorySeparatorChar)
$script:RootPrefix = $script:SpriteRoot + [IO.Path]::DirectorySeparatorChar
if ($LibraryOnly) { return }
$planPath = Resolve-UnderRoot 'art-source/directional-sprites/generation-plan.json' 'Plan'
$receiptPath = Resolve-UnderRoot 'art-source/directional-sprites/generated-files.json' 'Receipts'
$reportPath = Resolve-UnderRoot 'art-source/directional-sprites/packing-report.json' 'Report'
if (-not (Test-Path -LiteralPath $planPath -PathType Leaf) -or -not (Test-Path -LiteralPath $receiptPath -PathType Leaf)) {
    throw 'Plan and generated-files.json receipts must exist before running this packer.'
}
$planHash = Get-Hash $planPath
$receiptHash = Get-Hash $receiptPath
$previousReportHash = if (Test-Path -LiteralPath $reportPath -PathType Leaf) { Get-Hash $reportPath } else { $null }
$plan = Get-Content -LiteralPath $planPath -Raw | ConvertFrom-Json
$receipts = Get-Content -LiteralPath $receiptPath -Raw | ConvertFrom-Json
if ((Get-Integer (Get-Optional $plan 'version') 'Plan version') -ne 1) { throw 'Unsupported generation-plan version (expected 1).' }
$jobs = @(Get-Optional $plan 'jobs' @())
if ($jobs.Count -eq 0) { throw 'Generation plan has no jobs.' }
$directionOrder = @(Get-Optional $plan 'directionOrder' @('S','SW','W','NW','N','NE','E','SE'))
if ($directionOrder.Count -ne 8 -or (@($directionOrder | Sort-Object -Unique).Count -ne 8) -or
    (@($directionOrder | Where-Object { $_ -cnotin @('S','SW','W','NW','N','NE','E','SE') }).Count -gt 0)) { throw 'directionOrder must name each of the eight directions once.' }
$byId = @{}
foreach ($job in $jobs) {
    $id = [string](Get-Optional $job 'id' '')
    if ($id -cnotmatch '^[a-z0-9][a-z0-9_-]{0,119}$' -or $byId.ContainsKey($id)) { throw "Unsafe or duplicate job id: '$id'." }
    if ([string]::IsNullOrWhiteSpace([string](Get-Optional $job 'character' ''))) { throw "$id has no identity." }
    $byId[$id] = $job
}
$selected = @{}
foreach ($receipt in @(Get-Optional $receipts 'files' @())) {
    $flag = Get-Optional $receipt 'selected' $false
    if ($flag -isnot [bool]) { throw 'Receipt selected must be a JSON boolean.' }
    if (-not $flag) { continue }
    $id = [string](Get-Optional $receipt 'id' '')
    if (-not $byId.ContainsKey($id)) { throw "Selected receipt has unknown job id: $id" }
    if ($selected.ContainsKey($id)) { throw "Multiple selected receipts for $id; select exactly one actual output." }
    $selected[$id] = $receipt
}
if ($selected.Count -eq 0) { throw 'No selected receipts are ready; no assets were written.' }
$missing = @($jobs | Where-Object { -not $selected.ContainsKey($_.id) } | ForEach-Object { $_.id })
if ($RequireAll -and $missing.Count -gt 0) { throw "Missing selected receipts: $($missing -join ', ')" }
# Native -File does not bind comma-separated command-line arrays; accept both forms.
$requested = @($JobId | ForEach-Object { $_ -split ',' } | Where-Object { $_.Length -gt 0 })
$identities = @{}
foreach ($id in $requested) {
    if (-not $byId.ContainsKey($id) -or -not $selected.ContainsKey($id)) { throw "Requested job has no selected receipt: $id" }
    $identities[[string]$byId[$id].character] = $true
}
$activeJobs = @($jobs | Where-Object { $selected.ContainsKey($_.id) -and ($requested.Count -eq 0 -or ($SourceLayoutOnly -and $_.id -in $requested) -or (-not $SourceLayoutOnly -and $identities.ContainsKey([string]$_.character))) })
$analyses = [Collections.Generic.List[object]]::new()
foreach ($job in $activeJobs) {
    $id = [string]$job.id
    try {
        $rows = Get-Integer (Get-Optional $job 'rows') "$id rows"
        $columns = Get-Integer (Get-Optional $job 'columns') "$id columns"
        $kind = [string](Get-Optional $job 'kind' '')
        if ($rows -ne 8 -or ($kind -eq 'locomotion' -and $columns -notin @(4,6,8,10)) -or
            ($kind -eq 'combat' -and $columns -ne 12) -or $kind -notin @('locomotion','combat')) { throw 'Expected locomotion 4x8 (idle2/run2), 6x8 (idle2/run4), 8x8 (idle2/run6), 10x8 (idle2/run6/talk2), or combat 12x8. Eight actual authored directions remain required.' }
        $baseSourceRows = Get-Integer (Get-Optional $job 'baseSourceRows' (Get-Optional $job 'sourceRows' 8)) "$id baseSourceRows"
        if ($baseSourceRows -lt 1 -or $baseSourceRows -gt 8) { throw 'baseSourceRows must be 1..8 actual authored rows.' }
        [int[]]$rowMap = 0..7
        if ($null -ne (Get-Optional $job 'rowMap')) {
            $mapping = @($job.rowMap)
            if ($mapping.Count -ne 8) { throw 'rowMap must contain eight runtime-direction entries (source row or null for a replacement strip).' }
            for ($r=0; $r -lt 8; $r++) { $rowMap[$r] = if($null -eq $mapping[$r]){-1}else{Get-Integer $mapping[$r] "$id rowMap[$r]"} }
        }
        if (($rowMap | Measure-Object -Maximum).Maximum -ge $baseSourceRows) { throw 'rowMap must explicitly account for missing source rows; never infer a direction from blank padding.' }
        $clips = @(Get-Optional $job 'clips' @())
        $sourceColumns = Get-Integer (Get-Optional $job 'sourceColumns' $columns) "$id sourceColumns"
        if ($sourceColumns -lt $columns -or $sourceColumns -gt 32) { throw 'sourceColumns must cover the runtime layout and be at most 32.' }
        $columnMap = New-Object 'int[]' $columns
        $sourceUsed = @{}
        $occupied = New-Object 'bool[]' $columns
        $names = @{}
        foreach ($clip in $clips) {
            $name = [string](Get-Optional $clip 'name' '')
            $start = Get-Integer (Get-Optional $clip 'startColumn') "$id/$name startColumn"
            $frames = Get-Integer (Get-Optional $clip 'frames') "$id/$name frames"
            if ($name.Length -eq 0 -or $names.ContainsKey($name) -or $frames -lt 1 -or $start + $frames -gt $columns -or (Get-Optional $clip 'loop') -isnot [bool]) { throw "Invalid clip: $name" }
            $names[$name] = $true
            [int[]]$clipMap = if ($null -ne (Get-Optional $clip 'sourceColumns')) { Get-CutArray $clip.sourceColumns "$id/$name sourceColumns" } else { [int[]]@($start..($start+$frames-1)) }
            if ($clipMap.Length -ne $frames -or ($sourceColumns -ne $columns -and $null -eq (Get-Optional $clip 'sourceColumns'))) { throw 'Every clip needs explicit sourceColumns when the actual source column count differs.' }
            for ($c = $start; $c -lt $start + $frames; $c++) {
                if ($occupied[$c]) { throw "Overlapping clip at column $c." }
                $occupied[$c] = $true
                $sourceColumn = $clipMap[$c-$start]
                if ($sourceColumn -ge $sourceColumns -or $sourceUsed.ContainsKey($sourceColumn)) { throw 'Source columns must be in range and cannot be duplicated between clips.' }
                $sourceUsed[$sourceColumn] = $true
                $columnMap[$c] = $sourceColumn
            }
        }
        if ($occupied -contains $false) { throw 'Clips must describe every authored column exactly once.' }
        $expected = if ($kind -eq 'combat') { @(3,3,2,1,1,2) } elseif ($columns -in @(4,6,8)) { @(2,($columns-2)) } else { @(2,6,2) }
        $orderedClips = @($clips | Sort-Object startColumn)
        if ($orderedClips.Count -ne $expected.Count) { throw 'Clip count does not match the authored layout.' }
        for ($c=0; $c -lt $expected.Count; $c++) { if ($orderedClips[$c].frames -ne $expected[$c]) { throw 'Clip lengths do not match the authored layout.' } }
        $standingRuntime = if ($kind -eq 'locomotion') { [int[]]@(0,1) } else { [int[]]@(8) }
        $standing = [int[]]@($standingRuntime | ForEach-Object { $columnMap[$_] })
        $asset = [string](Get-Optional $selected[$id] 'asset' '')
        $sources = [Collections.Generic.List[object]]::new()
        $overrideRows = @{}
        $overrideSpecs = [Collections.Generic.List[object]]::new()
        foreach ($override in @(Get-Optional $job 'rowOverrides' @())) {
            $row = Get-Integer (Get-Optional $override 'row') "$id override row"
            $flip = Get-Optional $override 'flip' $false
            if ($flip -isnot [bool] -or $flip) { throw 'Row overrides cannot flip or mirror generated art.' }
            if ($row -ge 8 -or $overrideRows.ContainsKey($row)) { throw 'Each override must name a unique runtime row 0..7.' }
            $overrideRows[$row] = $true
            $overrideAsset = [string](Get-Optional $override 'sourceAsset' (Get-Optional $override 'overrideAsset' $asset))
            $sourceRow = Get-Integer (Get-Optional $override 'sourceRow' $(if($overrideAsset -eq $asset){$rowMap[$row]}else{0})) "$id override sourceRow"
            $overrideColumns = Get-Integer (Get-Optional $override 'sourceColumns' $sourceColumns) "$id override sourceColumns"
            $overrideCount = Get-Integer (Get-Optional $override 'sourceRows' $(if($overrideAsset -eq $asset){$baseSourceRows}else{1})) "$id override sourceRows"
            if ($overrideCount -lt 1 -or $overrideCount -gt 8 -or $sourceRow -ge $overrideCount -or $overrideColumns -lt $columns -or $overrideColumns -gt 32) { throw 'Invalid override source layout.' }
            $overrideMap = if ($null -ne (Get-Optional $override 'columnMap')) { Get-CutArray $override.columnMap "$id override columnMap" } else { $columnMap }
            if ($overrideMap.Length -ne $columns -or @($overrideMap | Sort-Object -Unique).Count -ne $columns -or ($overrideMap | Measure-Object -Maximum).Maximum -ge $overrideColumns) { throw 'Override columnMap must select each runtime cell once from valid source columns.' }
            if ($overrideAsset -eq $asset -and ($overrideColumns -ne $sourceColumns -or $overrideCount -ne $baseSourceRows)) { throw 'Same-source row overrides must retain the original source grid.' }
            $overrideSpecs.Add([pscustomobject]@{config=$override;row=$row;asset=$overrideAsset;sourceRow=$sourceRow;columns=$overrideColumns;rows=$overrideCount;columnMap=$overrideMap})
        }
        $baseRowMap=[int[]]$rowMap.Clone(); $retainedBase=New-Object 'bool[]' ($baseSourceRows*$sourceColumns)
        for($r=0;$r -lt 8;$r++) {
            if($overrideRows.ContainsKey($r)) {$baseRowMap[$r]=-1;continue}
            if($baseRowMap[$r] -ge 0) {foreach($c in $columnMap){$retainedBase[$baseRowMap[$r]*$sourceColumns+$c]=$true}}
        }
        foreach($spec in $overrideSpecs) {if($spec.asset -eq $asset){foreach($c in $spec.columnMap){$retainedBase[$spec.sourceRow*$sourceColumns+$c]=$true}}}
        $baseSource = Read-Source $job $asset $sourceColumns $baseSourceRows $standing $id $retainedBase
        $sources.Add($baseSource)
        $sheet = [DirectionalSpritePacking.Ink]::SelectColumns($baseSource.sheet,$columnMap,$baseRowMap,$columns,$rows)
        $externalSources = @{}
        foreach ($spec in $overrideSpecs) {
            $row=$spec.row; $sourceRow=$spec.sourceRow; $overrideColumns=$spec.columns; $overrideMap=$spec.columnMap
            if ($spec.asset -eq $asset) {
                $strip = $baseSource
                $sourceIndex = 0
            } else {
                if (-not $externalSources.ContainsKey($spec.asset)) {
                    # A multi-row replacement source is analyzed/calibrated ONCE,
                    # using every retained row. Never derive a different physical
                    # scale for each direction merely because it has an override.
                    $siblings=@($overrideSpecs | Where-Object asset -eq $spec.asset)
                    $retainedStrip=New-Object 'bool[]' ($spec.rows*$spec.columns)
                    $overrideStanding=@()
                    foreach($sibling in $siblings) {
                        if($sibling.rows -ne $spec.rows -or $sibling.columns -ne $spec.columns){throw 'Overrides sharing a source must declare the same actual source dimensions.'}
                        foreach($field in @('gridCuts','sourceBands','sourceCellRects','sourcePivots','bodyHeight')) {
                            $expectedConfig=ConvertTo-Json -InputObject (Get-Optional $spec.config $field) -Depth 40 -Compress
                            $siblingConfig=ConvertTo-Json -InputObject (Get-Optional $sibling.config $field) -Depth 40 -Compress
                            if($expectedConfig -cne $siblingConfig){throw "Overrides sharing a source must share the same $field; whole-source calibration cannot vary by row."}
                        }
                        foreach($c in $sibling.columnMap){$retainedStrip[$sibling.sourceRow*$spec.columns+$c]=$true}
                        $overrideStanding+=@($standingRuntime | ForEach-Object {$sibling.columnMap[$_]})
                    }
                    $strip = Read-Source $spec.config $spec.asset $spec.columns $spec.rows ([int[]]@($overrideStanding | Sort-Object -Unique)) "$id replacement source" $retainedStrip
                    $sourceIndex = $sources.Count
                    $sources.Add($strip)
                    $externalSources[$spec.asset]=[pscustomobject]@{source=$strip;index=$sourceIndex}
                }
                $strip=$externalSources[$spec.asset].source; $sourceIndex=$externalSources[$spec.asset].index
            }
            for ($c=0; $c -lt $columns; $c++) {
                $cell = $strip.sheet.Cells[$sourceRow*$overrideColumns+$overrideMap[$c]].Copy()
                if($cell.Excluded){throw 'Discarded override source cell was unexpectedly selected.'}
                $cell.Row=$row; $cell.Column=$c; $cell.SourceIndex=$sourceIndex
                $sheet.Cells[$row*$columns+$c]=$cell
            }
        }
        $authoredCells = @{}
        $deathAlignment = [string](Get-Optional $job 'deathGroundAlignment' 'fixed')
        if ($deathAlignment -notin @('fixed','ink-bottom')) { throw 'deathGroundAlignment must be fixed or ink-bottom.' }
        if ($deathAlignment -eq 'ink-bottom') {
            $deathClips = @($clips | Where-Object { $_.name -ceq 'death' })
            if ($kind -ne 'combat' -or $deathClips.Count -ne 1 -or $deathClips[0].startColumn -ne 10 -or $deathClips[0].frames -ne 2) { throw 'deathGroundAlignment requires the named combat death clip at runtime columns 10,11.' }
            foreach ($cell in $sheet.Cells) {
                if ($null -ne $cell -and $cell.Column -in @(10,11)) {
                    $cell.GroundAnchorYBeforeAlignment=$cell.AnchorY
                    $cell.AnchorY=$cell.InkRect[1]+$cell.InkRect[3]
                    $cell.GroundMethod='reviewed deathGroundAlignment: ink-bottom (alpha >32); x unchanged'
                }
            }
        }
        foreach ($cell in $sheet.Cells) {
            if ($null -eq $cell) { throw 'rowMap has a missing direction without its actual authored rowOverrides strip; no fake direction can be filled.' }
            $key = $sources[$cell.SourceIndex].path + ':' + $cell.SourceRow + ':' + $cell.SourceColumn
            if ($authoredCells.ContainsKey($key)) { throw 'A source cell was selected more than once; directions/frames cannot be fabricated by duplication.' }
            $authoredCells[$key] = $true
        }
        if (-not $SourceLayoutOnly) { [DirectionalSpritePacking.Ink]::ValidateDirections($sheet,$columns,$rows) }
        if([double]::IsNaN($sheet.BodyHeight)) {$sheet.BodyHeight=[DirectionalSpritePacking.Ink]::Median([double[]]@($sources | Where-Object {-not [double]::IsNaN($_.sheet.BodyHeight)} | ForEach-Object {$_.sheet.BodyHeight}))}
        $outputRelative = 'assets/sprites/directional/' + $id + '.png'
        $outputPath = Resolve-UnderRoot $outputRelative "$id output"
        $analyses.Add([pscustomobject]@{job=$job;sheet=$sheet;rawSourceBodyHeight=$sheet.BodyHeight;source=$asset;sourcePath=$baseSource.path;sourceHash=$baseSource.hash;sources=$sources.ToArray();sourceColumns=$sourceColumns;baseSourceRows=$baseSourceRows;rowMap=$rowMap;retainedBaseRowMap=$baseRowMap;columnMap=$columnMap;outputPath=$outputPath;outputRelative=$outputRelative;manualPivots=$baseSource.manualPivots;manualBodyHeight=$baseSource.manualBodyHeight})
        Write-Host "$id : $($sheet.Width)x$($sheet.Height), $baseSourceRows base source rows + $($overrideRows.Count) overrides -> eight authored runtime rows, $sourceColumns actual source columns -> $columns runtime columns; source body $([math]::Round($sheet.BodyHeight,2))px."
    } catch { throw "${id}: $($_.Exception.Message)" }
}

if ($SourceLayoutOnly) {
    $images=@(foreach($item in $analyses) {
        $cells=@(foreach($cell in $item.sheet.Cells){[pscustomobject]@{row=$cell.Row;column=$cell.Column;sourceIndex=$cell.SourceIndex;sourceAsset=$item.sources[$cell.SourceIndex].asset;sourceSha256=$item.sources[$cell.SourceIndex].hash;sourceRow=$cell.SourceRow;sourceColumn=$cell.SourceColumn;sourceRect=@($cell.SourceRect);gridRect=@($cell.GridRect);inkRect=@($cell.InkRect);sourcePivot=@($cell.AnchorX,$cell.AnchorY);sourcePivotBeforeGroundAlignment=@($cell.AnchorX,$cell.GroundAnchorYBeforeAlignment);groundMethod=$cell.GroundMethod;sourcePixelSha256=$cell.Sha256}})
        foreach($source in $item.sources){if((Get-Hash $source.path) -ne $source.hash){throw 'Source changed during layout analysis.'}}
        $sourceRecords=@(Get-SourceRecords $item $cells)
        [pscustomobject]@{id=$item.job.id;character=$item.job.character;kind=$item.job.kind;source=$item.source;sourceSha256=$item.sourceHash;sourceWidth=$item.sheet.Width;sourceHeight=$item.sheet.Height;layout=[ordered]@{columns=$item.job.columns;rows=8;sourceColumns=$item.sourceColumns;sourceRows=$item.baseSourceRows;sourceBands=@($item.sheet.Bands);columnCutsByRow=@($item.sheet.ColumnCuts);sourceCellRects=$sourceRecords[0].sourceCellRects;sourceColumnMap=@($item.columnMap);sourceRowMap=@($item.rowMap | ForEach-Object {if($_ -lt 0){$null}else{$_}});retainedBaseRowMap=@($item.retainedBaseRowMap | ForEach-Object {if($_ -lt 0){$null}else{$_}})};cells=$cells;sources=$sourceRecords}
    })
    if((Get-Hash $planPath) -ne $planHash -or (Get-Hash $receiptPath) -ne $receiptHash){throw 'Plan/receipts changed during layout analysis.'}
    return [pscustomobject][ordered]@{schema='directional-sprite-source-layout-v1';version=1;generatedAt=[DateTime]::UtcNow.ToString('o');planSha256=$planHash;receiptsSha256=$receiptHash;coordinateSpace='Original selected source pixel corners; unmodified units';runtimeFitTested=$false;images=$images;qaLimitations='Layout/used-cell edge checks only. No physical calibration, runtime sizing, duplicate-direction test or semantic approval.'}
}

$identityRecords = [Collections.Generic.List[object]]::new()
foreach ($group in @($analyses | Group-Object { $_.job.character })) {
    $items = @($group.Group)
    $calibration = @($items | Where-Object { $_.job.kind -eq 'locomotion' })
    if ($calibration.Count -eq 0) { $calibration = $items }
    $body = [DirectionalSpritePacking.Ink]::Median([double[]]@($calibration | ForEach-Object { $_.rawSourceBodyHeight }))
    $referenceSources=@($calibration | ForEach-Object { $entry=$_; $entry.sources | Where-Object {-not [double]::IsNaN($_.sheet.BodyHeight)} | ForEach-Object {[pscustomobject]@{job=$entry.job.id;asset=$_.asset;sha256=$_.hash;bodyHeight=$_.sheet.BodyHeight}} })
    foreach ($item in $items) {
        for($s=0;$s -lt $item.sources.Count;$s++) {
            $source=$item.sources[$s]; $used=@($item.sheet.Cells | Where-Object SourceIndex -eq $s)
            if($used.Count -eq 0){$source | Add-Member calibration ([pscustomobject]@{active=$false;sourceSha256=$source.hash;reason='No retained runtime cells'});continue}
            $measured=$source.sheet.BodyHeight; $factor=$body/$measured
            if([double]::IsNaN($factor) -or [double]::IsInfinity($factor) -or $factor -lt .25 -or $factor -gt 4){throw "$($group.Name): implausible whole-source physical calibration $factor for $($source.asset), measured body ${measured}px versus reference ${body}px. Supply a reviewed bodyHeight measurement; no per-pose resizing is allowed."}
            foreach($cell in $used){$cell.SourceScale=$factor}
            $deviations=[double[]]@($source.sheet.BodySamples | ForEach-Object {[math]::Abs($_-$measured)})
            $samples=@($source.sheet.Cells | Where-Object {-not $_.Excluded -and $_.SourceColumn -in $source.standing} | ForEach-Object {[pscustomobject]@{row=$_.SourceRow;column=$_.SourceColumn;bodyHeight=$_.BodyHeight;pixelSha256=$_.Sha256}})
            $source | Add-Member calibration ([pscustomobject][ordered]@{schema='whole-source-physical-calibration-v1';active=$true;sourceSha256=$source.hash;coordinateSpace='Original source pixels; unchanged';method=$(if($source.manualBodyHeight){'human-provided bodyHeight'}else{'median dense central body of retained idle/block calibration cells'});sourceBodyHeight=$measured;referenceBodyHeight=$body;scale=$factor;sourceToCalibrated=@($factor,0,0,$factor,0,0);referenceSources=$referenceSources;bodySamples=$samples;medianAbsoluteDeviation=[DirectionalSpritePacking.Ink]::Median($deviations);resampling='Virtual whole-source uniform transform composed with shared runtime scale; one nearest-neighbor sample, no intermediate artwork';perPoseOrDirectionResizing=$false})
        }
        $item.sheet.BodyHeight=$body
    }
    $preferred = 96.0/$body
    $size = $FramePixels
    $fit = ($items | ForEach-Object { [DirectionalSpritePacking.Ink]::FitScale($_.sheet,$size) } | Measure-Object -Minimum).Minimum
    if ($fit -lt $preferred*.8 -and $size -eq 128) {
        $size = 192
        $fit = ($items | ForEach-Object { [DirectionalSpritePacking.Ink]::FitScale($_.sheet,$size) } | Measure-Object -Minimum).Minimum
    }
    $scale = [math]::Min($preferred,$fit)
    if ($scale -lt $preferred*.8 -or $scale -le 0) {
        $limiting = @($items | ForEach-Object { $constraint=Get-FitConstraint $_.sheet $size; [pscustomobject]@{job=$_.job.id;constraint=$constraint} } | Sort-Object {$_.constraint.scale})[0]
        throw "$($group.Name): extreme pose/accessory bounds would shrink the body over 20%, even at ${size}px. Limiting job/cell and source bounds: $($limiting | ConvertTo-Json -Depth 6 -Compress). Inspect sourcePivots/layout or regenerate."
    }
    foreach ($item in $items) { $item | Add-Member framePixels $size; $item | Add-Member scale $scale }
    $identityRecords.Add([pscustomobject][ordered]@{character=$group.Name;framePixels=$size;scale=$scale;sourceBodyHeight=$body;idleBodyHeightPixels=($body*$scale);normalizedIdleBodyHeight=($body*$scale/$size);calibrationJobs=@($calibration | ForEach-Object {$_.job.id});referenceSources=$referenceSources;calibrationVersion='whole-source-physical-calibration-v1';jobs=@($items | ForEach-Object {$_.job.id})})
    Write-Host "$($group.Name): shared scale $([math]::Round($scale,6)), ${size}px cells, body $([math]::Round($body*$scale,2))px."
}

$stage = $null
$publications = [Collections.Generic.List[object]]::new()
$changed = [Collections.Generic.List[object]]::new()
try {
    if (-not $AnalyzeOnly) {
        $stage = Join-Path ([IO.Path]::GetTempPath()) ('directional-sprite-pack-' + [guid]::NewGuid().ToString('N'))
        [IO.Directory]::CreateDirectory($stage) | Out-Null
    }
    $records = [Collections.Generic.List[object]]::new()
    foreach ($item in $analyses) {
        $job = $item.job; $sheet = $item.sheet; $size = $item.framePixels
        foreach ($source in $item.sources) { if ((Get-Hash $source.path) -ne $source.hash) { throw "$($job.id): source changed during analysis; rerun with stable inputs." } }
        $stagedPath = if ($AnalyzeOnly) { $null } else { Join-Path $stage ($job.id+'.png') }
        $packed = [DirectionalSpritePacking.Ink]::Pack($sheet,$job.columns,8,$size,$item.scale,[string[]]@($item.sources | ForEach-Object {$_.path}),$stagedPath)
        $cellRecords = @()
        for ($i=0; $i -lt $sheet.Cells.Length; $i++) {
            $cell = $sheet.Cells[$i]
            $effective=$item.scale*$cell.SourceScale; $tx=$size*.5-$effective*$cell.AnchorX; $ty=$size*.921875-$effective*$cell.AnchorY
            $cellRecords += [pscustomobject][ordered]@{row=$cell.Row;direction=$directionOrder[$cell.Row];column=$cell.Column;sourceIndex=$cell.SourceIndex;sourceAsset=$item.sources[$cell.SourceIndex].asset;sourceSha256=$item.sources[$cell.SourceIndex].hash;sourceRow=$cell.SourceRow;sourceColumn=$cell.SourceColumn;sourceRect=@($cell.SourceRect);gridRect=@($cell.GridRect);inkRect=@($cell.InkRect);supportRect=@($cell.SupportRect);untrimmedSupportRect=@($cell.UntrimmedSupportRect);sourcePivot=@($cell.AnchorX,$cell.AnchorY);sourceScale=$cell.SourceScale;effectiveScale=$effective;sourceToFrame=@($effective,0,0,$effective,$tx,$ty);sourceToPacked=@($effective,0,0,$effective,($tx+$cell.Column*$size),($ty+$cell.Row*$size));sourceInkPixels=$cell.InkPixels;sourceCoreInkPixels=$cell.CoreInkPixels;croppedSourceInkPixels=$cell.CropInkPixels;discardedLowAlphaPixels=$cell.DiscardedLowAlphaPixels;sourceOpaqueCoverage=($cell.OpaquePixels/[double]($cell.SourceRect[2]*$cell.SourceRect[3]));sourcePixelSha256=$cell.Sha256;packedRect=@(($cell.Column*$size),($cell.Row*$size),$size,$size);inkPixels=$packed.CellInkPixels[$i];coreInkPixels=$packed.CellCoreInkPixels[$i];pixelSha256=$packed.CellSha256[$i]}
            $cellRecords[-1] | Add-Member sourcePivotBeforeGroundAlignment @($cell.AnchorX,$cell.GroundAnchorYBeforeAlignment)
            $cellRecords[-1] | Add-Member groundMethod $cell.GroundMethod
        }
        $sourceRecords = @(Get-SourceRecords $item $cellRecords)
        $record = [pscustomobject][ordered]@{
            id=$job.id; character=$job.character; kind=$job.kind; image=('directional/'+$job.id+'.png')
            source=$item.source; sourceSha256=$item.sourceHash; reviewStatus=(Get-Optional $selected[$job.id] 'reviewStatus' 'unreviewed')
            sha256=$(if ($AnalyzeOnly) {$null} else {Get-Hash $stagedPath})
            framePixels=$size; frameWidth=$size; frameHeight=$size; pivot=@(.5,.921875); scale=$item.scale
            sourceWidth=$sheet.Width; sourceHeight=$sheet.Height; width=$packed.Width; height=$packed.Height
            opaqueCoverage=($packed.OpaquePixels/[double]($packed.Width*$packed.Height))
            inkCoverage=($packed.InkPixels/[double]($packed.Width*$packed.Height))
            sourceOpaqueCoverage=($sheet.OpaquePixels/[double]($sheet.Width*$sheet.Height))
            sourceInkCoverage=($sheet.InkPixels/[double]($sheet.Width*$sheet.Height))
            sourceBodyHeight=$item.rawSourceBodyHeight; calibratedBodyHeight=$sheet.BodyHeight; idleBodyHeightPixels=($sheet.BodyHeight*$item.scale)
            normalizedIdleBodyHeight=($sheet.BodyHeight*$item.scale/$size)
            calibrationVersion='whole-source-physical-calibration-v1'
            coordinateSpace='sourceRect/gridRect/inkRect/sourcePivot remain original source pixels; sourceToFrame/ sourceToPacked map raw source pixel corners via [a,b,c,d,e,f]'
            discardedLowAlphaPixels=($cellRecords | Measure-Object discardedLowAlphaPixels -Sum).Sum
            fitConstraint=(Get-FitConstraint $sheet $size)
            bodyHeightMethod=$(if ($item.manualBodyHeight) {'explicit bodyHeight'} else {'median dense central body in idle/block cells'})
            anchorMethod=$(if ($item.manualPivots) {'explicit sourcePivots'} else {'lower-body x per cell; fixed idle/block ground y per direction'})
            deathGroundAlignment=(Get-Optional $job 'deathGroundAlignment' 'fixed')
            layout=[ordered]@{
                columns=$job.columns; rows=8; sourceColumns=$item.sourceColumns; sourceRows=$item.baseSourceRows; inkAlphaThreshold=32
                directionOrder=$directionOrder; clips=@($job.clips); sourceColumnMap=@($item.columnMap); sourceRowMap=@($item.rowMap | ForEach-Object {if($_ -lt 0){$null}else{$_}})
                retainedBaseRowMap=@($item.retainedBaseRowMap | ForEach-Object {if($_ -lt 0){$null}else{$_}})
                actualRowBandCount=$sourceRecords[0].actualRowBandCount
                actualColumnBandCounts=$sourceRecords[0].actualColumnBandCounts
                rowBands=$sourceRecords[0].rowBands; columnBandsByRow=$sourceRecords[0].columnBandsByRow
                rowDetection=$sheet.RowDetection; columnDetection=$sheet.ColumnDetection
                sourceBands=@($sheet.Bands); columnCutsByRow=@($sheet.ColumnCuts)
                sourceCellRects=$sourceRecords[0].sourceCellRects
                rowOverrides=@(Get-Optional $job 'rowOverrides' @())
            }
            sourceRects=@($cellRecords | ForEach-Object { ,$_.sourceRect }); cells=$cellRecords; sources=$sourceRecords
        }
        $records.Add($record)
        if (-not $AnalyzeOnly) { $publications.Add([pscustomobject]@{staged=$stagedPath;target=$item.outputPath;backup=$null;expected=$(if(Test-Path -LiteralPath $item.outputPath -PathType Leaf){Get-Hash $item.outputPath}else{$null})}) }
    }
    # Retain earlier successful identities when ingestion runs in small batches.
    if ($null -ne $previousReportHash) {
        $previous = Get-Content -LiteralPath $reportPath -Raw | ConvertFrom-Json
        if ((Get-Optional $previous 'schema') -ne 'directional-sprite-packing-v1') { throw 'Existing packing-report has an unknown schema; refusing to overwrite it.' }
        $updated = @($analyses | ForEach-Object { [string]$_.job.character } | Sort-Object -Unique)
        foreach ($old in @(Get-Optional $previous 'images' @())) {
            if ($old.character -in $updated) { continue }
            if (-not $selected.ContainsKey([string]$old.id)) { continue }
            if (-not $byId.ContainsKey([string]$old.id) -or $byId[[string]$old.id].character -ne $old.character) { throw 'Previous report identity no longer matches plan.' }
            $currentAsset = [string](Get-Optional $selected[[string]$old.id] 'asset' '')
            if ($old.source.Replace('\','/') -ine $currentAsset.Replace('\','/')) { continue }
            $currentSource = Resolve-UnderRoot $currentAsset 'Previous selected source'
            if (-not (Test-Path -LiteralPath $currentSource -PathType Leaf) -or (Get-Hash $currentSource) -ne $old.sourceSha256) { continue }
            $oldPath = Resolve-UnderRoot ('assets/sprites/directional/'+$old.id+'.png') 'Previous output'
            if ($old.image -ne ('directional/'+$old.id+'.png') -or -not (Test-Path -LiteralPath $oldPath -PathType Leaf) -or (Get-Hash $oldPath) -ne $old.sha256) { throw "$($old.id): previous report output hash mismatch; include it in this run to repack." }
            $records.Add($old)
        }
        foreach ($old in @(Get-Optional $previous 'identities' @())) { if ($old.character -notin $updated -and @($records | Where-Object character -eq $old.character).Count -gt 0) { $identityRecords.Add($old) } }
    }
    $report = [ordered]@{schema='directional-sprite-packing-v1';version=1;calibrationVersion='whole-source-physical-calibration-v1';release=(Get-Optional $plan 'release');method='Actual authored RGBA cells only; one uniform whole-source body-height calibration per source composed with one physical scale per identity in a single nearest-neighbor sample; no synthesized, mirrored or duplicated frames';generatedAt=[DateTime]::UtcNow.ToString('o');planSha256=$planHash;receiptsSha256=$receiptHash;pivot=@(.5,.921875);pendingJobs=$missing;identities=@($identityRecords.ToArray() | Sort-Object character);images=@($records.ToArray() | Sort-Object id);qaLimitations='Used-cell gates reject empty, edge-clipped and exact duplicate/mirrored rows. Discarded cells do not calibrate or validate runtime art. Human QA must confirm identity, anatomy, semantic direction and physical-size calibration; dense central-body idle/block height is a robust estimate, not an anatomical measurement. Use reviewed bodyHeight for crouching or props.'}
    if ($AnalyzeOnly) {
        Write-Host "Validated $($analyses.Count) selected sheets without writing images or report; $($missing.Count) jobs await selected receipts."
        Write-Output ([pscustomobject]$report)
    } else {
        $stagedReport = Join-Path $stage 'packing-report.json'
        [IO.File]::WriteAllText($stagedReport,($report | ConvertTo-Json -Depth 30)+[Environment]::NewLine,[Text.UTF8Encoding]::new($false))
        $publications.Add([pscustomobject]@{staged=$stagedReport;target=$reportPath;backup=$null;expected=$previousReportHash})
        if ((Get-Hash $planPath) -ne $planHash -or (Get-Hash $receiptPath) -ne $receiptHash) { throw 'Plan or receipts changed during packing; no assets published. Rerun with stable inputs.' }
        foreach ($item in $analyses) { foreach ($source in $item.sources) { if ((Get-Hash $source.path) -ne $source.hash) { throw 'A selected source changed during packing; no assets published.' } } }
        foreach ($publication in $publications) {
            $current = if (Test-Path -LiteralPath $publication.target -PathType Leaf) { Get-Hash $publication.target } else { $null }
            if ($current -ne $publication.expected) { throw "Output changed concurrently: $($publication.target)" }
        }
        foreach ($publication in $publications) {
            [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($publication.target)) | Out-Null
            # Same-directory temporary file makes each replacement atomic even
            # when the OS temp directory is on a different volume.
            $incoming = $publication.target + '.' + [guid]::NewGuid().ToString('N') + '.tmp'
            try {
                [IO.File]::Copy($publication.staged,$incoming,$false)
                if ($null -ne $publication.expected) {
                    $publication.backup = $publication.target + '.' + [guid]::NewGuid().ToString('N') + '.bak'
                    [IO.File]::Replace($incoming,$publication.target,$publication.backup)
                } else { [IO.File]::Move($incoming,$publication.target) }
                $changed.Add($publication)
            } finally { if ([IO.File]::Exists($incoming)) { [IO.File]::Delete($incoming) } }
        }
        Write-Host "Packed $($analyses.Count) actual authored atlases; report: $reportPath ($($missing.Count) planned jobs still pending)."
    }
} catch {
    $failure = $_
    for ($i=$changed.Count-1; $i -ge 0; $i--) {
        $publication = $changed[$i]
        try {
            if ($null -ne $publication.backup -and [IO.File]::Exists($publication.backup)) { [IO.File]::Replace($publication.backup,$publication.target,[NullString]::Value) }
            elseif ($null -eq $publication.expected) { [IO.File]::Delete($publication.target) }
        } catch { Write-Warning "Rollback failed for $($publication.target). Recovery backup: $($publication.backup). $($_.Exception.Message)"; $publication.backup=$null }
    }
    throw $failure
} finally {
    foreach ($publication in $changed) { if ($null -ne $publication.backup -and [IO.File]::Exists($publication.backup)) { [IO.File]::Delete($publication.backup) } }
    # Only delete the exact directory created above, never an input/output tree.
    if ($null -ne $stage -and [IO.Directory]::Exists($stage)) {
        $resolvedStage = [IO.Path]::GetFullPath($stage)
        $tempPrefix = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd([IO.Path]::DirectorySeparatorChar) + [IO.Path]::DirectorySeparatorChar
        if (-not $resolvedStage.StartsWith($tempPrefix,[StringComparison]::OrdinalIgnoreCase) -or
            [IO.Path]::GetFileName($resolvedStage) -cnotmatch '^directional-sprite-pack-[a-f0-9]{32}$' -or
            ((Get-Item -LiteralPath $resolvedStage -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { throw 'Unsafe staging cleanup target; left in place.' }
        [IO.Directory]::Delete($resolvedStage,$true)
    }
}
