# Use an isolated Windows test account, with no previous Waypoint install.
$ErrorActionPreference = 'Stop'
$packages = @(Get-ChildItem -Path "$PSScriptRoot/../dist" -Filter '*.msi')
if ($packages.Count -ne 1) { throw 'Expected exactly one installer' }
$msi = $packages[0].FullName
$expected = (Get-Content -LiteralPath "$msi.sha256" -Raw).Split(' ')[0]
if ((Get-FileHash -LiteralPath $msi -Algorithm SHA256).Hash -ne $expected) { throw 'MSI checksum mismatch' }
$app = Join-Path $env:LOCALAPPDATA 'Programs\Waypoint GNS Trainer\Waypoint GNS Trainer.exe'
$link = Join-Path ([Environment]::GetFolderPath('Programs')) 'Waypoint GNS Trainer.lnk'
if ((Test-Path $app) -or (Test-Path $link)) { throw 'Refusing to replace an existing installation' }

function Invoke-WaypointMsi([string]$Action) {
    $result = Start-Process -FilePath msiexec.exe -ArgumentList "/$Action `"$msi`" /qn /norestart" -Wait -PassThru
    if ($result.ExitCode -ne 0) { throw "MSI $Action failed with code $($result.ExitCode)" }
}

$prior = $env:WAYPOINT_DATA_DIR
$env:WAYPOINT_DATA_DIR = Join-Path $env:TEMP ("Waypoint smoke " + [guid]::NewGuid())
$proc = $null
Invoke-WaypointMsi 'i'
try {
    if (!(Test-Path $app) -or !(Test-Path $link)) { throw 'Missing executable or Start Menu shortcut' }
    $proc = Start-Process -FilePath $app -ArgumentList '--serve --no-refresh' -PassThru
    $uri = 'http://127.0.0.1:8430'
    $status = $null
    for ($i = 0; $i -lt 30; $i++) {
        if ($proc.HasExited) { throw 'Installed trainer exited prematurely' }
        try { $status = Invoke-RestMethod "$uri/status.json" -TimeoutSec 2; break }
        catch { Start-Sleep -Seconds 1 }
    }
    if (!$status -or $status.nav -ne $false) { throw 'Clean startup failed' }
    if ((Invoke-WebRequest "$uri/").Content -notmatch 'Waypoint') { throw 'Browser UI unavailable' }
    if (!(Test-Path "$env:WAYPOINT_DATA_DIR/public")) { throw 'Missing data directory' }
}
finally {
    if ($proc -and !$proc.HasExited) { Stop-Process -Id $proc.Id -Force; $proc.WaitForExit() }
    Invoke-WaypointMsi 'x'
    $env:WAYPOINT_DATA_DIR = $prior
}
if ((Test-Path $app) -or (Test-Path $link)) { throw 'Uninstall left program files or shortcut' }
