# Read-only native audit and DRAFT provenance for copied AI hand-repair candidates.
# No browser, raster writes, runtime/plan/receipt edits, approvals or archive copies.
# powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File scripts/audit-hand-repairs.ps1
# Optional: -ToolOutputDirectory <exact tool output folder> -Metadata <main's JSON>
# -Characters id,id scopes later batches; default is the requested first 12.
# -AlphaOnly scans candidate LockBits bytes/hashes only for immediate decisions;
# it deliberately omits originals, receipt drafts and the archive recheck.
# Metadata: {records:[{character,candidateSha256,source,prompt,referencePaths:[]}]}
# Prompts are accepted ONLY for an exact candidate hash. They are never invented.
# JSON is stdout only. Redirect to OS-temp if a saved audit is needed.
[CmdletBinding()]
param(
    [string]$Root,
    [string]$ToolOutputDirectory,
    [string]$Metadata,
    [string]$Characters = 'amara,aseel,bard,christian,edmund,hooded_servant,hook_blade,kayfa,natalie,stone,walter,wayward',
    [switch]$AlphaOnly,
    [switch]$SelfTest
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
if (-not $Root) { $Root = [IO.Path]::GetDirectoryName([IO.Path]::GetDirectoryName($MyInvocation.MyCommand.Path)) }
$nativeModules = [IO.Path]::Combine($PSHOME, 'Modules')
$env:PSModulePath = $nativeModules + ';' + $env:PSModulePath
Import-Module ([IO.Path]::Combine($nativeModules, 'Microsoft.PowerShell.Utility', 'Microsoft.PowerShell.Utility.psd1')) -ErrorAction Stop
Import-Module ([IO.Path]::Combine($nativeModules, 'Microsoft.PowerShell.Management', 'Microsoft.PowerShell.Management.psd1')) -ErrorAction Stop
Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
public sealed class HandAlphaStats {
 public int width,height,minAlpha=255,maxAlpha=0;
 public string decodedPixelFormat;
 public long pixels,transparentPixels,partialAlphaPixels,opaquePixels,nearOpaque250to254Pixels,alpha1to249Pixels,borderPixels,borderInkPixels;
 public int borderMaxAlpha;
 public double transparentFraction,partialAlphaFraction,opaqueFraction,borderInkFraction;
 public long[] alphaHistogram=new long[256];
 public int[] inkBounds,coreAlpha32Bounds;
 public int[][] cornerRgba;
 public bool genuineTransparentPixels,fullyOpaque;
}
public static class HandAlphaAudit {
 public static byte[] Read(Bitmap b) {
  if(b.Width<=0||b.Height<=0||(long)b.Width*b.Height>32000000)throw new Exception("Unsafe bitmap dimensions");
  var data=new byte[checked(b.Width*b.Height*4)];
  var bits=b.LockBits(new Rectangle(0,0,b.Width,b.Height),ImageLockMode.ReadOnly,PixelFormat.Format32bppArgb);
  try{for(int y=0;y<b.Height;y++)Marshal.Copy(IntPtr.Add(bits.Scan0,y*bits.Stride),data,y*b.Width*4,b.Width*4);}
  finally{b.UnlockBits(bits);}return data;
 }
 static int[] Bounds(int x0,int y0,int x1,int y1){return x1<0?null:new int[]{x0,y0,x1-x0+1,y1-y0+1};}
 public static HandAlphaStats Analyze(Bitmap b) {
  var data=Read(b);var s=new HandAlphaStats{width=b.Width,height=b.Height,pixels=(long)b.Width*b.Height,decodedPixelFormat=b.PixelFormat.ToString()};
  int x0=b.Width,y0=b.Height,x1=-1,y1=-1,cx0=b.Width,cy0=b.Height,cx1=-1,cy1=-1;
  for(int y=0;y<b.Height;y++)for(int x=0;x<b.Width;x++){
   int a=data[(y*b.Width+x)*4+3];s.alphaHistogram[a]++;s.minAlpha=Math.Min(s.minAlpha,a);s.maxAlpha=Math.Max(s.maxAlpha,a);
   if(a==0)s.transparentPixels++;else if(a==255)s.opaquePixels++;else s.partialAlphaPixels++;
   if(a>=250&&a<255)s.nearOpaque250to254Pixels++;if(a>0&&a<250)s.alpha1to249Pixels++;
   if(a>0){x0=Math.Min(x0,x);y0=Math.Min(y0,y);x1=Math.Max(x1,x);y1=Math.Max(y1,y);}
   if(a>=32){cx0=Math.Min(cx0,x);cy0=Math.Min(cy0,y);cx1=Math.Max(cx1,x);cy1=Math.Max(cy1,y);}
   if(x==0||y==0||x==b.Width-1||y==b.Height-1){s.borderPixels++;if(a>0)s.borderInkPixels++;s.borderMaxAlpha=Math.Max(s.borderMaxAlpha,a);}
  }
  s.inkBounds=Bounds(x0,y0,x1,y1);s.coreAlpha32Bounds=Bounds(cx0,cy0,cx1,cy1);
  s.transparentFraction=(double)s.transparentPixels/s.pixels;s.partialAlphaFraction=(double)s.partialAlphaPixels/s.pixels;s.opaqueFraction=(double)s.opaquePixels/s.pixels;
  s.borderInkFraction=(double)s.borderInkPixels/s.borderPixels;s.genuineTransparentPixels=s.transparentPixels>0;s.fullyOpaque=s.opaquePixels==s.pixels;
  s.cornerRgba=new int[4][];var positions=new int[]{0,b.Width-1,(b.Height-1)*b.Width,b.Width*b.Height-1};
  for(int k=0;k<4;k++){int at=positions[k]*4;s.cornerRgba[k]=new int[]{data[at+2],data[at+1],data[at],data[at+3]};}return s;
 }
 public static HandAlphaStats FileStats(string file){using(var b=new Bitmap(file))return Analyze(b);}
 public static long[] Compare(string original,string candidate){
  using(var a=new Bitmap(original))using(var b=new Bitmap(candidate)){
   if(a.Width!=b.Width||a.Height!=b.Height)return null;
   var x=Read(a);var y=Read(b);long rgba=0,alpha=0,rgb=0,newTransparent=0,newInk=0,visibleRgba=0;
   for(int at=0;at<x.Length;at+=4){bool color=x[at]!=y[at]||x[at+1]!=y[at+1]||x[at+2]!=y[at+2],opacity=x[at+3]!=y[at+3];
    if(color||opacity)rgba++;if((color||opacity)&&(x[at+3]>0||y[at+3]>0))visibleRgba++;if(color)rgb++;if(opacity)alpha++;if(x[at+3]>0&&y[at+3]==0)newTransparent++;if(x[at+3]==0&&y[at+3]>0)newInk++;}
   return new long[]{rgba,alpha,rgb,newTransparent,newInk,visibleRgba};
  }
 }
 public static void SelfTest(){using(var b=new Bitmap(3,2,PixelFormat.Format32bppArgb)){
  b.SetPixel(0,0,Color.FromArgb(0,9,8,7));b.SetPixel(1,0,Color.FromArgb(1,1,2,3));b.SetPixel(2,0,Color.FromArgb(128,4,5,6));
  b.SetPixel(0,1,Color.White);b.SetPixel(1,1,Color.Black);b.SetPixel(2,1,Color.Red);var s=Analyze(b);
  if(s.transparentPixels!=1||s.partialAlphaPixels!=2||s.opaquePixels!=3||s.borderPixels!=6||s.borderInkPixels!=5||s.minAlpha!=0||s.maxAlpha!=255)throw new Exception("Native alpha fixture failed");
 }}
}
'@
if ($SelfTest) {
    [HandAlphaAudit]::SelfTest()
    [ordered]@{ passed = $true; method = 'native System.Drawing in-memory alpha fixture; no files written' } | ConvertTo-Json
    exit 0
}
$Root = [IO.Path]::GetFullPath($Root).TrimEnd('\', '/')
function Resolve-ProjectFile([string]$Relative) {
    if ([IO.Path]::IsPathRooted($Relative)) { throw "Expected project-relative input: $Relative" }
    $full = [IO.Path]::GetFullPath([IO.Path]::Combine($Root, $Relative.Replace('/', '\')))
    if (-not $full.StartsWith($Root + '\', [StringComparison]::OrdinalIgnoreCase)) { throw "Input escapes project: $Relative" }
    if (-not [IO.File]::Exists($full)) { throw "Missing input: $full" }
    return $full
}
$snapshots = @{}
function File-Digest([string]$Path) {
    $full = [IO.Path]::GetFullPath($Path)
    $before = [IO.FileInfo]::new($full)
    $bytes = $before.Length; $mtime = $before.LastWriteTimeUtc.Ticks
    $stream = [IO.File]::Open($full, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::Read)
    $sha = [Security.Cryptography.SHA256]::Create()
    try { $hash = ([BitConverter]::ToString($sha.ComputeHash($stream))).Replace('-', '').ToLowerInvariant() }
    finally { $sha.Dispose(); $stream.Dispose() }
    $after = [IO.FileInfo]::new($full)
    if ($after.Length -ne $bytes -or $after.LastWriteTimeUtc.Ticks -ne $mtime) { throw "Input changed while reading: $full" }
    $snapshots[$full] = [ordered]@{ sha256 = $hash; bytes = $bytes; mtimeTicks = $mtime }
    return $hash
}
function Image-Record([string]$Relative) {
    $file = Resolve-ProjectFile $Relative
    $hash = File-Digest $file
    return [ordered]@{ asset = $Relative; sha256 = $hash; bytes = $snapshots[$file].bytes; alpha = [HandAlphaAudit]::FileStats($file) }
}
if ($AlphaOnly) {
    $quickWanted = @($Characters.Split(',') | ForEach-Object { $_.Trim() })
    if ($quickWanted.Count -eq 0 -or @($quickWanted | Select-Object -Unique).Count -ne $quickWanted.Count -or @($quickWanted | Where-Object { $_ -notmatch '^[a-z0-9_]+$' }).Count -gt 0) { throw 'Invalid Characters list' }
    $quickDirectory = [IO.Path]::Combine($Root, 'art-source', 'directional-sprites', 'hand-repaired')
    $quickFiles = @([IO.Directory]::GetFiles($quickDirectory, '*.png') | Sort-Object | Where-Object { [IO.Path]::GetFileName($_) -match '^([a-z0-9_]+)-clean-hands-v[0-9]+\.png$' -and $Matches[1] -in $quickWanted })
    if ($quickFiles.Count -ne $quickWanted.Count) { throw 'Missing or ambiguous scoped candidates' }
    $quickRecords = @()
    foreach ($quickFile in $quickFiles) {
        $quickName = [IO.Path]::GetFileName($quickFile); $null = $quickName -match '^([a-z0-9_]+)-clean-hands-v[0-9]+\.png$'
        $quickRecords += [ordered]@{ character = $Matches[1]; candidate = (Image-Record "art-source/directional-sprites/hand-repaired/$quickName") }
    }
    foreach ($quickFile in @($snapshots.Keys)) {
        $expected = $snapshots[$quickFile]; $actual = File-Digest $quickFile
        if ($actual -ne $expected.sha256 -or $snapshots[$quickFile].mtimeTicks -ne $expected.mtimeTicks) { throw "Candidate changed during alpha scan: $quickFile" }
    }
    [ordered]@{ schema = 'hand-repair-native-alpha-quick-v1'; generatedAt = [DateTime]::UtcNow.ToString('o');
        summary = [ordered]@{ candidates = $quickRecords.Count; genuineTransparency = @($quickRecords | Where-Object { $_.candidate.alpha.genuineTransparentPixels }).Count;
            fullyOpaque = @($quickRecords | Where-Object { $_.candidate.alpha.fullyOpaque }).Count; noZeroAlphaPixels = @($quickRecords | Where-Object { -not $_.candidate.alpha.genuineTransparentPixels }).Count;
            artWrites = 0; runtimeWrites = 0; archiveRechecked = $false };
        records = @($quickRecords) } | ConvertTo-Json -Depth 12 -Compress
    exit 0
}
$receiptPath = Resolve-ProjectFile 'art-source/directional-sprites/generated-files.json'
$null = File-Digest $receiptPath
$receipts = [IO.File]::ReadAllText($receiptPath) | ConvertFrom-Json
$null = File-Digest (Resolve-ProjectFile 'assets/sprites/manifest.json')
$null = File-Digest (Resolve-ProjectFile 'art-source/directional-sprites/generation-plan.json')
$null = File-Digest (Resolve-ProjectFile 'docs/3d-model-archive.md')
$metadataRecords = @()
if ($Metadata) {
    $metadataPath = [IO.Path]::GetFullPath($Metadata)
    $null = File-Digest $metadataPath
    $metadataRecords = @(([IO.File]::ReadAllText($metadataPath) | ConvertFrom-Json).records)
}
$candidateDirectory = [IO.Path]::Combine($Root, 'art-source', 'directional-sprites', 'hand-repaired')
$wanted = @($Characters.Split(',') | ForEach-Object { $_.Trim() })
if ($wanted.Count -eq 0 -or @($wanted | Select-Object -Unique).Count -ne $wanted.Count -or @($wanted | Where-Object { $_ -notmatch '^[a-z0-9_]+$' }).Count -gt 0) { throw 'Characters must be a nonempty distinct comma-separated identity list' }
$allCandidateFiles = @([IO.Directory]::GetFiles($candidateDirectory, '*.png') | Sort-Object)
$files = @($allCandidateFiles | Where-Object { [IO.Path]::GetFileName($_) -match '^([a-z0-9_]+)-clean-hands-v[0-9]+\.png$' -and $Matches[1] -in $wanted })
if ($files.Count -ne $wanted.Count) { throw "Expected $($wanted.Count) scoped candidates, found $($files.Count)" }
$records = @(); $drafts = @()
foreach ($file in $files) {
    $name = [IO.Path]::GetFileName($file)
    if ($name -notmatch '^([a-z0-9_]+)-clean-hands-v[0-9]+\.png$') { throw "Unrecognized candidate name: $name" }
    $character = $Matches[1]
    $selected = @($receipts.files | Where-Object { $_.id -eq "$character-combat" -and $_.selected -eq $true })
    if ($selected.Count -ne 1) { throw "Ambiguous selected original for $character" }
    $candidate = Image-Record "art-source/directional-sprites/hand-repaired/$name"
    $original = Image-Record $selected[0].originalAsset
    $cleaned = Image-Record $selected[0].asset
    $sameDimensions = $candidate.alpha.width -eq $original.alpha.width -and $candidate.alpha.height -eq $original.alpha.height
    $difference = [HandAlphaAudit]::Compare((Resolve-ProjectFile $selected[0].originalAsset), $file)
    $comparison = [ordered]@{ dimensionsEqual = $sameDimensions; transparentFractionDelta = $candidate.alpha.transparentFraction - $original.alpha.transparentFraction;
        partialAlphaFractionDelta = $candidate.alpha.partialAlphaFraction - $original.alpha.partialAlphaFraction }
    if ($null -ne $difference) {
        $comparison.changedRgbaPixels = $difference[0]; $comparison.changedAlphaPixels = $difference[1]; $comparison.changedRgbPixels = $difference[2]
        $comparison.becameFullyTransparentPixels = $difference[3]; $comparison.newInkOnOriginallyTransparentPixels = $difference[4]
        $comparison.visibleChangedRgbaPixels = $difference[5]
    }
    $matchedMetadata = @($metadataRecords | Where-Object { $_.character -eq $character -and $_.candidateSha256 -eq $candidate.sha256 })
    if ($matchedMetadata.Count -gt 1) { throw "Duplicate metadata hash for $character" }
    $source = $null; $prompt = $null; $references = @()
    if ($matchedMetadata.Count -eq 1) {
        $m = $matchedMetadata[0]
        if ($m.PSObject.Properties['source'] -and $m.source) {
            if ((File-Digest $m.source) -ne $candidate.sha256) { throw "Supplied tool output differs for $character" }
            $source = [IO.Path]::GetFullPath($m.source)
        }
        if ($m.PSObject.Properties['prompt']) { $prompt = $m.prompt }
        if ($m.PSObject.Properties['referencePaths']) { $references = @($m.referencePaths) }
    }
    $records += [ordered]@{ character = $character; candidate = $candidate; original = $original; currentCleanedSource = $cleaned; comparison = $comparison }
    $drafts += [ordered]@{ id = "$character-hand-repair"; character = $character; asset = $candidate.asset; candidateSha256 = $candidate.sha256;
        originalAsset = $original.asset; originalSha256 = $original.sha256; source = $source; sourceSha256 = $null;
        prompt = $prompt; referencePaths = @($references); generator = 'Built-in ChatGPT Images; model version and seed not exposed';
        selected = $false; reviewStatus = 'pending'; runtimeIntegrated = $false;
        note = 'DRAFT only: alpha audit is not semantic/registration approval; fresh cells, palms, physical scale and visual review remain required.' }
}
# Optional bounded hash matching: only the explicitly supplied tool folder,
# nonrecursive PNGs, and candidate-matching file lengths. No content guessing.
if ($ToolOutputDirectory) {
    $toolDir = [IO.Path]::GetFullPath($ToolOutputDirectory)
    $toolMatches = @{}
    $candidateSizes = @($records | ForEach-Object { $_.candidate.bytes } | Select-Object -Unique)
    foreach ($toolFile in [IO.Directory]::GetFiles($toolDir, '*.png')) {
        if (([IO.FileInfo]::new($toolFile)).Length -notin $candidateSizes) { continue }
        $hash = File-Digest $toolFile
        if (-not $toolMatches.ContainsKey($hash)) { $toolMatches[$hash] = @() }
        $toolMatches[$hash] += $toolFile
    }
    foreach ($draft in $drafts) {
        $draft.toolOutputMatches = @()
        if ($toolMatches.ContainsKey($draft.candidateSha256)) { $draft.toolOutputMatches = @($toolMatches[$draft.candidateSha256] | Sort-Object) }
        if (-not $draft.source -and $draft.toolOutputMatches.Count -eq 1) { $draft.source = $draft.toolOutputMatches[0] }
    }
}
foreach ($draft in $drafts) { if ($draft.source) { $draft.sourceSha256 = $draft.candidateSha256 } }
$archivePath = Resolve-ProjectFile 'art/characters/model-archive.json'
$null = File-Digest $archivePath
$archive = [IO.File]::ReadAllText($archivePath) | ConvertFrom-Json
if (@($archive.files).Count -ne 211) { throw 'Expected immutable 211-file archive baseline' }
$archiveFailures = @()
foreach ($entry in $archive.files) {
    $full = Resolve-ProjectFile $entry.path
    if ((File-Digest $full) -ne $entry.sha256 -or $snapshots[$full].bytes -ne $entry.bytes) { $archiveFailures += $entry.path }
}
# Recheck all examined file hashes/mtimes after the complete native audit. Avoid
# re-reading candidate tool matches twice through the caching dictionary.
foreach ($file in @($snapshots.Keys)) {
    $expected = $snapshots[$file]; $actual = File-Digest $file
    if ($actual -ne $expected.sha256 -or $snapshots[$file].mtimeTicks -ne $expected.mtimeTicks) { throw "Input changed during audit: $file" }
}
$report = [ordered]@{ schema = 'hand-repair-native-alpha-audit-v1'; generatedAt = [DateTime]::UtcNow.ToString('o');
    method = 'Native Windows PowerShell/System.Drawing read-only LockBits RGBA scan, SHA-256 comparisons and receipt drafts. No raster writes, art/runtime mutation or automatic approval.';
    summary = [ordered]@{ candidates = $records.Count; genuineTransparency = @($records | Where-Object { $_.candidate.alpha.genuineTransparentPixels }).Count;
        fullyOpaque = @($records | Where-Object { $_.candidate.alpha.fullyOpaque }).Count; equalOriginalDimensions = @($records | Where-Object { $_.comparison.dimensionsEqual }).Count;
        candidatesWithOuterBorderInk = @($records | Where-Object { $_.candidate.alpha.borderInkPixels -gt 0 }).Count;
        candidatesWithNoAlpha255Pixels = @($records | Where-Object { $_.candidate.alpha.opaquePixels -eq 0 }).Count;
        toolOutputsHashMatched = @($drafts | Where-Object { $_.source }).Count; promptsSupplied = @($drafts | Where-Object { $_.prompt }).Count;
        archiveChecked = 211; archivePassed = 211 - $archiveFailures.Count; artWrites = 0; runtimeWrites = 0 };
    archiveFailures = @($archiveFailures); records = @($records); receiptDrafts = @($drafts); excludedCandidateFiles = @($allCandidateFiles | Where-Object { $_ -notin $files });
    unchangedInputs = @($snapshots.GetEnumerator() | Sort-Object Key | ForEach-Object { [ordered]@{ path = $_.Key; sha256 = $_.Value.sha256; bytes = $_.Value.bytes; mtimeTicks = $_.Value.mtimeTicks } }) }
$report | ConvertTo-Json -Depth 24 -Compress
if ($archiveFailures.Count -gt 0) { exit 1 }
