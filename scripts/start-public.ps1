param(
  [int]$Port = 3000,
  [switch]$DirectHttpTest,
  [int]$GatewayPort = 3001,
  [int]$PublicPort = 3000,
  [string]$PublicIp,
  [string]$DataDir,
  [string]$PublicOrigin
)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
$env:Path = @($env:Path; [Environment]::GetEnvironmentVariable('Path','Machine'); [Environment]::GetEnvironmentVariable('Path','User'); "$env:ProgramFiles\nodejs"; "$env:LOCALAPPDATA\Microsoft\WinGet\Links") -join ';'
$node = Get-Command node.exe -ErrorAction SilentlyContinue
if (-not $node) { throw 'Node.js is missing. Run setup-local.ps1 first.' }
if ($Port -lt 1024 -or $Port -gt 65535 -or $GatewayPort -lt 1024 -or $GatewayPort -gt 65535 -or $Port -eq $GatewayPort -or $PublicPort -lt 1 -or $PublicPort -gt 65535) { throw 'Invalid ports. Port and GatewayPort must be distinct (1024-65535); PublicPort must be 1-65535.' }
# HTTPS reverse proxy compatibility: explicit -PublicOrigin only. Do not
# accidentally reuse a stale temporary tunnel URL from the environment.
if ($PublicOrigin) {
  if ($DirectHttpTest -or $PublicIp -or -not $PublicOrigin.StartsWith('https://')) { throw 'Use -PublicOrigin only for an existing HTTPS proxy. For direct HTTP, use -PublicIp instead.' }
  if (-not $DataDir) { $DataDir = 'data/local' }
  & "$PSScriptRoot\start-tunnel.ps1" -Mode Existing -PublicOrigin $PublicOrigin -Port $Port -GatewayPort $GatewayPort -DataDir $DataDir
  return
}
if (-not $DataDir) { $DataDir = 'data/public-test' }
foreach ($p in @($Port,$GatewayPort)) {
  if (Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue) { throw "Port $p is already in use. Stop the previous service first." }
}
if (-not (Test-Path (Join-Path $DataDir 'games.sqlite')) -and (Test-Path 'data/local/games.sqlite')) { Write-Warning 'Existing local database found. Use -DataDir data/local to reuse it; no data is migrated.' }
Write-Warning 'Direct public HTTP test only. Use fake names; traffic is unencrypted. Do not expose the admin port.'
Write-Host "Router TCP port forwarding: WAN $PublicPort -> this PC:$GatewayPort (NOT $Port)"
Get-NetIPConfiguration | Where-Object { $_.IPv4Address -and $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq 'Up' } | Select-Object InterfaceAlias,@{N='IPv4';E={$_.IPv4Address.IPAddress -join ', '}} | Format-Table -AutoSize | Out-Host
$env:WG_TUNNEL_MODE = 'direct'
$env:WG_PORT = "$Port"; $env:WG_GATEWAY_PORT = "$GatewayPort"; $env:WG_PUBLIC_PORT = "$PublicPort"; $env:WG_DATA_DIR = $DataDir
$env:WG_PUBLIC_IP = $PublicIp
# Always detect the current WAN address unless -PublicIp was explicitly given.
# Neither a previously exported PUBLIC_IP nor PUBLIC_ORIGIN is reused.
Remove-Item Env:PUBLIC_ORIGIN -ErrorAction SilentlyContinue
& $node.Source scripts/tunnel-launcher.js
if ($LASTEXITCODE -ne 0) { throw "Public IP startup failed (exit $LASTEXITCODE). Check the detailed diagnostics above." }
