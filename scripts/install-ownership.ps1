# Shared by the combined and pinned Tauri NSIS installers. Windows PowerShell 5.1.
# Packaging manifest: {format:1,files:[{path,size,sha256}]}.
# Paths are relative to the component root, use /, and must enumerate files only.
param(
    [Parameter(Mandatory=$true)][ValidateSet('preflight','record','audit','snapshot','package','adopt-reviewed-legacy','preserve-legacy-control','uninstall','root','instance','version','shortcut','port')][string]$Mode,
    [string]$Root, [string]$Manifest, [string]$Component,
    [string]$InstanceId = 'primary', [string]$Version,
    [string]$Action = 'upgrade', [string]$ResultFile,
    [string]$Shortcut, [string]$Target, [string]$Arguments = '',
    [string]$LegacyMain = 'barbelo-horde.exe', [string]$RegistryBase, [string]$OtherRoot,
    [string]$LegacyManifest, [string]$LegacyVersion
)
$ErrorActionPreference = 'Stop'
$product = 'Banner of the Broken Cross'
$receiptName = '.banner-ownership.json'

function Assert-Instance {
    if ($InstanceId -cnotmatch '^[a-z0-9][a-z0-9-]{0,63}$') { throw 'Invalid installation instance ID.' }
}
function Test-CloudPlaceholder([string]$path) {
    # OneDrive Files On-Demand uses CLOUD_0..F reparse tags, not redirected
    # filenames. Read the tag from the reparse object itself; never infer
    # safety from a folder name, empty LinkType, or a symlink's destination.
    if (!("BannerInstallCloudTag" -as [type])) {
        Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;
public static class BannerInstallCloudTag {
    [StructLayout(LayoutKind.Sequential)]
    private struct AttributeTag { public uint Attributes; public uint Tag; }
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
    private static extern SafeFileHandle CreateFile(string name, uint access, uint share,
        IntPtr security, uint creation, uint flags, IntPtr template);
    [DllImport("kernel32.dll", SetLastError=true)]
    private static extern bool GetFileInformationByHandleEx(SafeFileHandle handle,
        int infoClass, out AttributeTag info, uint size);
    public static bool IsCloud(uint tag) {
        return (tag & 0xFFFF0FFFU) == 0x9000001AU && (tag & 0x20000000U) == 0;
    }
    public static bool IsCloudPath(string path) {
        // FILE_READ_ATTRIBUTES; share R/W/delete; OPEN_EXISTING;
        // OPEN_REPARSE_POINT + BACKUP_SEMANTICS (also opens directories).
        using (var handle = CreateFile(path, 0x80, 7, IntPtr.Zero, 3, 0x02200000, IntPtr.Zero)) {
            if (handle.IsInvalid) throw new Win32Exception(Marshal.GetLastWin32Error());
            AttributeTag info;
            if (!GetFileInformationByHandleEx(handle, 9, out info, 8))
                throw new Win32Exception(Marshal.GetLastWin32Error());
            return (info.Attributes & 0x400U) != 0 && IsCloud(info.Tag);
        }
    }
}
'@ -ReferencedAssemblies @([System.ComponentModel.Win32Exception].Assembly.Location, [object].Assembly.Location)
        # Use absolute paths from already loaded framework assemblies. NSIS
        # extracts its native System.dll into the process working directory;
        # Add-Type's default relative System.dll reference would load that
        # plugin instead of the .NET assembly (and abort before copying).
    }
    return [BannerInstallCloudTag]::IsCloudPath($path)
}
function Assert-NoReparse([string]$path) {
    $current = [IO.Path]::GetFullPath($path)
    while ($current) {
        $item = Get-Item -LiteralPath $current -Force -ErrorAction SilentlyContinue
        if ($item) {
            if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 -and !(Test-CloudPlaceholder $current)) { throw "Reparse point / symlink rejected: $current" }
        }
        $parent = [IO.Path]::GetDirectoryName($current)
        if ($parent -eq $current) { break }
        $current = $parent
    }
}
function Safe-Root([string]$path, [bool]$checkIdentity = $true) {
    if ($path -notmatch '^[A-Za-z]:[\\/]' -or $path -match '["*?<>|]' -or $path.Substring(2).Contains(':')) { throw 'An absolute local installation folder is required.' }
    if ($path -match '(^|[\\/])\.\.?([\\/]|$)') { throw 'Relative traversal in installation folder.' }
    $full = [IO.Path]::GetFullPath($path).TrimEnd('\','/')
    $drive = [IO.Path]::GetPathRoot($full).TrimEnd('\')
    $blocked = @($drive, $env:USERPROFILE, ([IO.Path]::GetDirectoryName($env:USERPROFILE)), $env:PUBLIC, $env:WINDIR, $env:ProgramFiles, ${env:ProgramFiles(x86)}, $env:ProgramData, $env:APPDATA, $env:LOCALAPPDATA, $env:TEMP, $env:OneDrive,
        [Environment]::GetFolderPath('MyDocuments'), [Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('StartMenu'))
    foreach ($entry in $blocked) { if ($entry -and $full -ieq $entry.TrimEnd('\','/')) { throw "Broad/protected folder rejected: $full" } }
    # Never install into Windows, or an existing development/source tree.
    if ($env:WINDIR -and $full.StartsWith($env:WINDIR.TrimEnd('\') + '\', [StringComparison]::OrdinalIgnoreCase)) { throw 'Windows folder rejected.' }
    Assert-NoReparse $full
    $ancestor = $full
    while ($ancestor) {
        if ($Mode -ne 'package' -and (Test-Path -LiteralPath (Join-Path $ancestor '.git'))) { throw 'Development tree rejected.' }
        $identityFile = Join-Path $ancestor 'install-instance.json'
        if ($checkIdentity -and $Mode -ne 'instance' -and (Test-Path -LiteralPath $identityFile)) {
            Assert-NoReparse $identityFile
            $identity = Get-Content -LiteralPath $identityFile -Raw -Encoding UTF8 | ConvertFrom-Json
            if ($identity.instanceId -cne $InstanceId) { throw 'Installation folder overlaps another instance.' }
        }
        $ancestor = [IO.Path]::GetDirectoryName($ancestor)
    }
    $sourceReceipt = $Component -eq 'source' -and (Test-Path -LiteralPath (Join-Path $full $receiptName))
    $sourceRecord = $Component -eq 'source' -and $Mode -in @('record','package')
    if ((Test-Path -LiteralPath (Join-Path $full '.git')) -or ((Test-Path -LiteralPath (Join-Path $full 'AGENTS.md')) -and !$sourceReceipt -and !$sourceRecord)) { throw 'Development folder rejected.' }
    return $full
}
function Safe-File([string]$base, [string]$relative) {
    if (!$relative -or $relative -match '[\\:"*?<>|\x00-\x1f]' -or $relative.StartsWith('/') -or $relative.Length -gt 240) { throw "Unsafe owned path: $relative" }
    foreach ($part in $relative.Split('/')) {
        if (!$part -or $part -eq '.' -or $part -eq '..' -or $part -match '[ .]$' -or $part -match '^(?i:con|prn|aux|nul|com[0-9]|lpt[0-9])(\.|$)') { throw "Unsafe owned path: $relative" }
        if ($part -ieq '.git' -or ($Component -ne 'source' -and $part -match '^(?i:saves?|profiles?|userdata|appdata|source code|project)$')) { throw "User/development path rejected: $relative" }
    }
    $full = [IO.Path]::GetFullPath((Join-Path $base ($relative.Replace('/', '\'))))
    if (!$full.StartsWith($base + '\', [StringComparison]::OrdinalIgnoreCase)) { throw 'Owned path escapes installation root.' }
    Assert-NoReparse $full
    if ((Test-Path -LiteralPath $full) -and (Get-Item -LiteralPath $full -Force).PSIsContainer) { throw "Owned file is a folder: $relative" }
    return $full
}
function Hash([string]$path) {
    $stream = [IO.File]::OpenRead($path)
    $sha = [Security.Cryptography.SHA256]::Create()
    try { return ([BitConverter]::ToString($sha.ComputeHash($stream))).Replace('-', '').ToLowerInvariant() }
    finally { $stream.Dispose(); $sha.Dispose() }
}
function Check-Manifest($data, [bool]$installed) {
    if ($data.format -ne 1 -or $null -eq $data.files -or $data.files -isnot [Array]) { throw 'Invalid ownership manifest format/files.' }
    if ($installed -and ($data.product -cne $product -or $data.component -cne $Component -or $data.instanceId -cne $InstanceId -or $data.root -ine $Root -or $data.version -cnotmatch '^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$')) { throw 'Ownership belongs to another installation or has invalid metadata.' }
    $seen = @{}
    foreach ($entry in $data.files) {
        if ($entry.path -isnot [string] -or $entry.sha256 -cnotmatch '^[a-f0-9]{64}$' -or $entry.size -isnot [ValueType] -or $entry.size -lt 0 -or $entry.size -ne [math]::Floor($entry.size) -or $seen.ContainsKey($entry.path)) { throw 'Invalid or duplicate owned file/hash/size.' }
        if ($entry.path -eq $receiptName) { throw 'Manifest cannot own itself.' }
        $null = Safe-File $Root $entry.path
        $seen[$entry.path] = $true
    }
    return $data
}
function Read-Manifest([string]$path, [bool]$installed) {
    Assert-NoReparse $path
    return Check-Manifest (Get-Content -LiteralPath $path -Raw -Encoding UTF8 | ConvertFrom-Json) $installed
}
function Read-Legacy {
    if (!$LegacyManifest -or !$LegacyVersion) { return $null }
    Assert-NoReparse $LegacyManifest
    $legacy = Get-Content -LiteralPath $LegacyManifest -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($legacy.version -cne $LegacyVersion) { return $null }
    if ($legacy.product -and $legacy.product -cne $product) { throw 'Unexpected reviewed legacy product.' }
    $expectedComponent = if ($Component -eq 'combined') { 'browser' } else { $Component }
    if ($legacy.component -and $legacy.component -cne $expectedComponent) { throw 'Unexpected reviewed legacy component.' }
    if ($legacy.version -cnotmatch '^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$') { throw 'Invalid reviewed legacy version.' }
    if ($Component -eq 'combined') {
        $files = @()
        if ($legacy.installerFiles) { $files = @($legacy.installerFiles) }
        foreach ($entry in $files) { if ($entry.path -cne 'uninstall.exe') { throw 'Legacy root ownership permits only the reviewed combined uninstaller.' } }
    } else { $files = $legacy.files }
    $old = @{ format=$legacy.format; version=$legacy.version; product=$product; component=$Component; instanceId=$InstanceId; root=$Root; files=$files }
    $null = Check-Manifest $old $true
    return $old
}
function Legacy-Entries($incoming) {
    # Old installers supplied no proof of ownership. Only unchanged, reviewed
    # entry points can be removed. Never infer ownership from a directory scan.
    $allow = @('index.html','start-browser.cmd','version.json')
    if ($Component -eq 'desktop') { $allow = @($LegacyMain) }
    if ($Component -eq 'combined' -or $Component -eq 'source') { $allow = @() }
    return @($incoming.files | Where-Object { $allow -ccontains $_.path })
}
try {
    if ($Mode -eq 'version') {
        if ($Version -cnotmatch '^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$') { throw 'Invalid registered release version.' }
        $null = [version]$Version
        exit 0
    }
    if ($Mode -eq 'instance' -and $InstanceId -eq 'auto') {
        [IO.File]::WriteAllText($ResultFile, [Guid]::NewGuid().ToString('N'))
        exit 0
    }
    Assert-Instance
    if ($Mode -eq 'instance') {
        if ($Root) {
            $Root = Safe-Root $Root
            $marker = Safe-File $Root 'install-instance.json'
            if (Test-Path -LiteralPath $marker) { $InstanceId = (Get-Content -LiteralPath $marker -Raw -Encoding UTF8 | ConvertFrom-Json).instanceId; Assert-Instance }
            [IO.File]::WriteAllText($ResultFile, $InstanceId)
        }
        exit 0
    }
    if ($Mode -eq 'shortcut') {
        Assert-NoReparse $Shortcut
        $shell = New-Object -ComObject WScript.Shell
        if (Test-Path -LiteralPath $Shortcut) {
            $link = $shell.CreateShortcut($Shortcut)
            if ($link.TargetPath -ine $Target -or $link.Arguments -cne $Arguments) {
                if ($Action -eq 'uninstall') { exit 0 } # User-modified shortcut retained.
                throw "Shortcut belongs to another target: $Shortcut"
            }
            if ($Action -eq 'uninstall') { Remove-Item -LiteralPath $Shortcut -Force }
        } elseif ($Action -ne 'uninstall' -and $Action -ne 'audit') {
            $null = New-Item -ItemType Directory -Path ([IO.Path]::GetDirectoryName($Shortcut)) -Force
            $link = $shell.CreateShortcut($Shortcut); $link.TargetPath = $Target; $link.Arguments = $Arguments; $link.Save()
        }
        exit 0
    }
    $Root = Safe-Root $Root
    if ($Mode -eq 'root') {
        if ($OtherRoot) {
            $other = Safe-Root $OtherRoot $false
            if ($Root -ieq $other -or $Root.StartsWith($other + '\', [StringComparison]::OrdinalIgnoreCase) -or $other.StartsWith($Root + '\', [StringComparison]::OrdinalIgnoreCase)) { throw 'Installation folder overlaps another instance.' }
        }
        if ($Action -eq 'separate' -or $Action -eq 'fresh') {
            if ((Test-Path -LiteralPath $Root) -and @(Get-ChildItem -LiteralPath $Root -Force).Count -ne 0) { throw 'New installation requires an empty folder; choose a different folder.' }
        }
        exit 0
    }
    if ($Mode -eq 'port') {
        $port = 4173
        $marker = Join-Path $Root 'browser-instance.json'
        Assert-NoReparse $marker
        if ($InstanceId -ne 'primary') {
            if (Test-Path -LiteralPath $marker) {
                $saved = Get-Content -LiteralPath $marker -Raw -Encoding UTF8 | ConvertFrom-Json
                if ($saved.instanceId -cne $InstanceId -or $saved.port -lt 49152 -or $saved.port -gt 65535) { throw 'Invalid secondary browser port marker.' }
                $port = [int]$saved.port
            } else {
                # Distinct allocated local port; primary origin 4173 never changes.
                $used = @()
                if ($RegistryBase) {
                    $regPath = 'Registry::HKEY_CURRENT_USER\' + $RegistryBase + '\Instances'
                    if (Test-Path -LiteralPath $regPath) {
                        $used = @(Get-ChildItem -LiteralPath $regPath | ForEach-Object { (Get-ItemProperty -LiteralPath $_.PSPath -Name BrowserPort -ErrorAction SilentlyContinue).BrowserPort })
                    }
                }
                for ($attempt = 0; $attempt -lt 100; $attempt++) {
                    $listener = New-Object Net.Sockets.TcpListener([Net.IPAddress]::Loopback, 0)
                    $listener.Start(); $port = $listener.LocalEndpoint.Port; $listener.Stop()
                    if ($port -ge 49152 -and $port -notin $used) { break }
                }
                if ($port -lt 49152 -or $port -in $used) { throw 'Unable to allocate a distinct secondary browser port.' }
            }
        }
        [IO.File]::WriteAllText($marker, (@{ instanceId=$InstanceId; port=$port } | ConvertTo-Json -Compress))
        if ($ResultFile) { [IO.File]::WriteAllText($ResultFile, [string]$port) }
        exit 0
    }
    if ($Component -notin @('browser','desktop','source','combined')) { throw 'Invalid ownership component.' }
    $receipt = Join-Path $Root $receiptName
    Assert-NoReparse $receipt
    $incoming = if ($Mode -eq 'adopt-reviewed-legacy') { @{format=1;files=@()} } else { Read-Manifest $Manifest $false }
    if (!$Version -and $Mode -eq 'adopt-reviewed-legacy') { $Version = $LegacyVersion }
    if ($Mode -notin @('package','snapshot') -and $Version -cnotmatch '^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$') { throw 'Installer version is required.' }
    $old = $null
    if (Test-Path -LiteralPath $receipt) { $old = Read-Manifest $receipt $true }
    $fromLegacy = $false
    if (!$old -and $Mode -notin @('package','snapshot')) {
        $old = Read-Legacy
        $fromLegacy = $null -ne $old
    }
    if ($Mode -eq 'adopt-reviewed-legacy') {
        if (!$fromLegacy) { throw 'No matching reviewed legacy ownership for this registered version.' }
        # Explicit adoption also verifies EVERY existing known original; never
        # derive expected hashes from installed bytes or adopt an arbitrary scan.
        foreach ($entry in $old.files) {
            $path = Safe-File $Root $entry.path
            if ((Test-Path -LiteralPath $path) -and (Hash $path) -cne $entry.sha256) { throw "Locally modified legacy file preserved: $($entry.path)" }
        }
        if (@($old.files | Where-Object { $_.path -ceq 'uninstall.exe' }).Count -eq 0) {
            $control = Safe-File $Root 'uninstall.exe'
            if (Test-Path -LiteralPath $control) {
                # A pending preservation proof is NOT payload ownership. The
                # next setup must verify and back up these exact unknown bytes.
                $old.legacyControlPending = @{ version=$old.version; sha256=(Hash $control) }
            }
        }
        [IO.File]::WriteAllText($receipt, ($old | ConvertTo-Json -Depth 8))
        exit 0
    }
    $oldIndex = @{}
    if ($old) { foreach ($entry in $old.files) { $oldIndex[$entry.path] = $entry } }
    if ($Mode -eq 'preserve-legacy-control') {
        $pending = $old -and $old.legacyControlPending
        if ((!$fromLegacy -and !$pending) -or $oldIndex.ContainsKey('uninstall.exe')) { exit 0 }
        foreach ($entry in $old.files) {
            $path = Safe-File $Root $entry.path
            if ((Test-Path -LiteralPath $path) -and (Hash $path) -cne $entry.sha256) { throw "Locally modified legacy file preserved: $($entry.path)" }
        }
        $control = Safe-File $Root 'uninstall.exe'
        if (Test-Path -LiteralPath $control) {
            $sha = Hash $control
            if ($pending -and ($old.legacyControlPending.version -cne $old.version -or $old.legacyControlPending.sha256 -cne $sha)) { throw 'Pending legacy control changed; upgrade refused.' }
            $backup = Safe-File $Root ("Preserved Files/legacy-uninstall-v$($old.version)-$sha.exe")
            $null = New-Item -ItemType Directory -Path ([IO.Path]::GetDirectoryName($backup)) -Force
            if (Test-Path -LiteralPath $backup) {
                if ((Hash $backup) -cne $sha) { throw 'Legacy control backup collision.' }
            } else { [IO.File]::Copy($control, $backup, $false) }
            if ((Hash $backup) -cne $sha) { throw 'Legacy control backup verification failed.' }
            [Console]::WriteLine("Preserved unknown legacy uninstaller without adopting it: $backup")
        }
    } elseif ($Mode -eq 'package') {
        # Refuse payloads containing files absent from the manifest. File /r is
        # safe only after this exact-tree check (no extra cached/unowned files).
        $expected = @{}
        foreach ($entry in $incoming.files) { $expected[$entry.path] = $entry }
        $actualCount = 0
        $folders = New-Object 'System.Collections.Generic.Stack[string]'
        $folders.Push($Root)
        while ($folders.Count -gt 0) {
            $folder = $folders.Pop()
            foreach ($item in Get-ChildItem -LiteralPath $folder -Force) {
                Assert-NoReparse $item.FullName
                if ($item.PSIsContainer) { $folders.Push($item.FullName); continue }
                $relative = $item.FullName.Substring($Root.Length + 1).Replace('\','/')
                $null = Safe-File $Root $relative
                if (!$expected.ContainsKey($relative) -or $item.Length -ne $expected[$relative].size -or (Hash $item.FullName) -cne $expected[$relative].sha256) { throw "Unmanifested or mismatched package file: $relative" }
                $actualCount++
            }
        }
        if ($actualCount -ne $expected.Count) { throw 'Missing package files.' }
    } elseif ($Mode -eq 'snapshot') {
        # Read-only comparison against packaged expected ownership, NEVER a scan
        # that adopts saves, unknown files, or the current bytes of modified files.
        $matching = @(); $modified = @(); $missing = @()
        foreach ($entry in $incoming.files) {
            $path = Safe-File $Root $entry.path
            if (!(Test-Path -LiteralPath $path)) { $missing += $entry.path }
            elseif ((Hash $path) -ceq $entry.sha256) { $matching += $entry }
            else { $modified += $entry.path }
        }
        $report = @{ format=1; files=@($matching); modified=@($modified); missing=@($missing) }
        [IO.File]::WriteAllText($ResultFile, ($report | ConvertTo-Json -Depth 8))
    } elseif ($Mode -eq 'preflight') {
        if ($old -and [version]$old.version -gt [version]$Version) { throw 'Newer owned payload installed; downgrade refused.' }
        if ($old) {
            foreach ($entry in $old.files) {
                $path = Safe-File $Root $entry.path
                if ((Test-Path -LiteralPath $path) -and (Hash $path) -cne $entry.sha256) { throw "Locally modified file preserved; upgrade refused: $($entry.path). Back it up and restore the installed original, or choose a separate copy." }
            }
        }
        foreach ($entry in $incoming.files) {
            $path = Safe-File $Root $entry.path
            $owned = $oldIndex.ContainsKey($entry.path)
            if ((Test-Path -LiteralPath $path) -and !$owned -and (Hash $path) -cne $entry.sha256) { throw "Unowned/legacy file preserved; upgrade refused: $($entry.path). Choose a separate copy." }
        }
        # Control files must never overwrite unrelated content either.
        $controls = @()
        if ($Component -eq 'desktop' -or $Component -eq 'combined') { $controls = @('install-instance.json','uninstall.exe') }
        if ($Component -eq 'browser') { $controls = @('browser-instance.json') }
        foreach ($name in $controls) {
            $path = Safe-File $Root $name
            if (Test-Path -LiteralPath $path) {
                $owned = $oldIndex.ContainsKey($name)
                if (!$owned -and $fromLegacy -and $name -ceq 'uninstall.exe') { continue } # Exact bytes preserved immediately before any replacement.
                if (!$owned -and $old -and $old.legacyControlPending -and $name -ceq 'uninstall.exe' -and $old.legacyControlPending.sha256 -ceq (Hash $path)) { continue }
                if (!$owned) { throw "Unowned installer metadata preserved: $name" }
            }
        }
    } elseif ($Mode -eq 'record') {
        $entries = @($incoming.files)
        foreach ($entry in $entries) {
            $path = Safe-File $Root $entry.path
            if (!(Test-Path -LiteralPath $path) -or (Get-Item -LiteralPath $path).Length -ne $entry.size -or (Hash $path) -cne $entry.sha256) { throw "Extracted payload hash/size mismatch: $($entry.path)" }
        }
        $metadata = @()
        if ($Component -eq 'desktop' -or $Component -eq 'combined') { $metadata = @('install-instance.json','uninstall.exe') }
        if ($Component -eq 'browser') { $metadata = @('browser-instance.json') }
        foreach ($name in $metadata) {
            $path = Safe-File $Root $name
            if (!(Test-Path -LiteralPath $path)) { throw "Missing installer metadata: $name" }
            $entries = @($entries | Where-Object { $_.path -cne $name }) + @{ path=$name; size=(Get-Item -LiteralPath $path).Length; sha256=(Hash $path) }
        }
        # Keep obsolete unchanged ownership so uninstall can remove it later.
        $recorded = @{}
        foreach ($entry in $entries) { $recorded[$entry.path] = $true }
        if ($old) { foreach ($entry in $old.files) { if (!$recorded.ContainsKey($entry.path)) { $entries += $entry } } }
        $data = @{ format=1; product=$product; component=$Component; version=$Version; root=$Root; instanceId=$InstanceId; files=@($entries) }
        $null = New-Item -ItemType Directory -Path $Root -Force
        [IO.File]::WriteAllText($receipt, ($data | ConvertTo-Json -Depth 8))
    } elseif ($Mode -eq 'uninstall') {
        if ($Component -eq 'source') { exit 0 } # Optional source/development copy is always retained.
        $entries = if ($old) { @($old.files) } else { @(Legacy-Entries $incoming) }
        if (!$old) { [Console]::WriteLine('Legacy ownership is unavailable. Only unchanged reviewed entry points are removed; unproven files are retained.') }
        # Validate ALL paths before any deletion; delete only hash-matching files.
        $deletions = @()
        foreach ($entry in $entries) {
            $path = Safe-File $Root $entry.path
            if (Test-Path -LiteralPath $path) {
                if ((Hash $path) -ceq $entry.sha256) { $deletions += $path }
                else { [Console]::WriteLine("Retained modified file: $($entry.path)") }
            }
        }
        foreach ($path in $deletions) { Remove-Item -LiteralPath $path -Force }
        # Keep the receipt with modified leftovers as proof for a later retry.
        if ($old -and @($entries | Where-Object { Test-Path -LiteralPath (Safe-File $Root $_.path) }).Count -eq 0) { Remove-Item -LiteralPath $receipt -Force }
        # Never recursively delete a folder, including Browser, profile or source.
    }
    exit 0
} catch {
    $message = $_.Exception.Message
    if ($ResultFile) { [IO.File]::WriteAllText($ResultFile, $message) }
    [Console]::Error.WriteLine($message)
    exit 5
}
