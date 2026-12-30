# Preserve the primary save origin; never open another server on our port.
$ErrorActionPreference = 'Stop'
try {
    $browserRoot = [IO.Path]::GetFullPath($PSScriptRoot)
    $identity = Get-Content -LiteralPath (Join-Path $browserRoot 'browser-instance.json') -Raw | ConvertFrom-Json
    $version = (Get-Content -LiteralPath (Join-Path $browserRoot 'version.json') -Raw | ConvertFrom-Json).version
    if ($identity.instanceId -cnotmatch '^[a-z0-9][a-z0-9-]{0,63}$') { throw 'Invalid browser installation identity.' }
    $port = [int]$identity.port
    if (($identity.instanceId -eq 'primary' -and $port -ne 4173) -or ($identity.instanceId -ne 'primary' -and ($port -lt 49152 -or $port -gt 65535))) { throw 'Invalid browser installation port.' }
    $url = "http://127.0.0.1:$port/"
    function Test-OurServer {
        try {
            $servedIdentity = (Invoke-WebRequest -UseBasicParsing -Uri ($url + 'browser-instance.json') -TimeoutSec 2).Content | ConvertFrom-Json
            $servedVersion = (Invoke-WebRequest -UseBasicParsing -Uri ($url + 'version.json') -TimeoutSec 2).Content | ConvertFrom-Json
            return $servedIdentity.instanceId -ceq $identity.instanceId -and [int]$servedIdentity.port -eq $port -and $servedVersion.version -ceq $version -and $servedVersion.product -ceq 'Banner of the Broken Cross'
        } catch { return $false }
    }
    if (!(Test-OurServer)) {
        $listener = New-Object Net.Sockets.TcpListener ([Net.IPAddress]::Loopback), $port
        try { $listener.Start() } catch { throw "Port $port belongs to another or outdated server. Close that server before starting this game copy; no other program was stopped." } finally { $listener.Stop() }
        $python = Get-Command py.exe -ErrorAction SilentlyContinue
        $serverArgs = @('-3','-m','http.server',"$port",'--bind','127.0.0.1','--directory',('"' + $browserRoot + '"'))
        if (!$python) { $python = Get-Command python.exe -ErrorAction SilentlyContinue; $serverArgs = $serverArgs[1..($serverArgs.Count-1)] }
        if (!$python) { throw 'Python 3 is required for the browser version. Install Python, then run this launcher again.' }
        $null = Start-Process -FilePath $python.Source -ArgumentList $serverArgs -WindowStyle Hidden -PassThru
        $serverReady = $false
        for ($attempt = 0; $attempt -lt 10; $attempt++) { if (Test-OurServer) { $serverReady = $true; break }; Start-Sleep -Milliseconds 300 }
        if (!$serverReady) { throw 'The game server did not start at its registered address. No unrelated server was stopped.' }
    }
    Start-Process $url
} catch { Write-Host $_.Exception.Message; exit 1 }
