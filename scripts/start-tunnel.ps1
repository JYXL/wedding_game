param(
  [ValidateSet('Quick','Named','Existing')][string]$Mode = 'Quick',
  [int]$Port = 3000,
  [int]$GatewayPort = 3001,
  [string]$DataDir = 'data/local',
  [string]$PublicOrigin,
  [switch]$InstallCloudflared
)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
function Refresh-Path {
  $env:Path = @($env:Path; [Environment]::GetEnvironmentVariable('Path','Machine'); [Environment]::GetEnvironmentVariable('Path','User'); "$env:ProgramFiles\nodejs"; "$env:LOCALAPPDATA\Microsoft\WinGet\Links") -join ';'
}
Refresh-Path
$node = Get-Command node.exe -ErrorAction SilentlyContinue
if (-not $node) { throw 'Node.js is missing. Run setup-local.ps1 first.' }
if ($Port -lt 1024 -or $Port -gt 65535 -or $GatewayPort -lt 1024 -or $GatewayPort -gt 65535 -or $Port -eq $GatewayPort) { throw 'Choose two distinct ports from 1024 to 65535.' }
foreach ($p in @($Port,$GatewayPort)) {
  if (Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue) { throw "Port $p is already in use. Stop the old server first." }
}
if ($Mode -ne 'Existing') {
  $cf = Get-Command cloudflared.exe -ErrorAction SilentlyContinue
  if (-not $cf -and $InstallCloudflared) {
    if (-not (Get-Command winget.exe -ErrorAction SilentlyContinue)) { throw 'Install cloudflared from the official Cloudflare downloads first.' }
    winget install --id Cloudflare.cloudflared --exact --accept-package-agreements --accept-source-agreements
    if ($LASTEXITCODE -ne 0) { throw 'cloudflared installation failed. Install manually and retry.' }
    Refresh-Path
    $cf = Get-Command cloudflared.exe -ErrorAction SilentlyContinue
  }
  if (-not $cf) { throw 'cloudflared not found. Rerun with -InstallCloudflared or install it first.' }
  $env:WG_CLOUDFLARED = $cf.Source
}
if ($Mode -ne 'Quick') {
  if ($PublicOrigin) { $env:PUBLIC_ORIGIN = $PublicOrigin }
  if (-not $env:PUBLIC_ORIGIN) { throw 'Set PUBLIC_ORIGIN to your HTTPS hostname first.' }
  if ($Mode -eq 'Named' -and -not $env:TUNNEL_TOKEN) { throw 'Set TUNNEL_TOKEN from your Cloudflare dashboard first.' }
} else {
  Remove-Item Env:PUBLIC_ORIGIN -ErrorAction SilentlyContinue
  Write-Warning 'Quick Tunnel is for testing only: temporary URL, 200 in-flight requests, no uptime guarantee.'
}
if ($DataDir -eq 'data/local' -and (Test-Path 'data/public-test/games.sqlite')) { Write-Warning 'Previous direct HTTP data found. Use -DataDir data/public-test if you want those activities, songs and prizes.' }
$env:WG_TUNNEL_MODE = $Mode.ToLowerInvariant()
$env:WG_PORT = "$Port"; $env:WG_GATEWAY_PORT = "$GatewayPort"; $env:WG_DATA_DIR = $DataDir
Write-Host "Local admin port: $Port; participant gateway port: $GatewayPort"
& $node.Source scripts/tunnel-launcher.js
if ($LASTEXITCODE -ne 0) { throw 'Public tunnel startup failed. Check the diagnostics above.' }
