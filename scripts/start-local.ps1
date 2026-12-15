param([string]$LanIp, [int]$Port = 3000, [switch]$Loopback)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
$env:Path = @($env:Path; [Environment]::GetEnvironmentVariable('Path','Machine'); [Environment]::GetEnvironmentVariable('Path','User')) -join ';'
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Run setup-local.ps1 first.' }
if ($Port -lt 1024 -or $Port -gt 65535) { throw 'Choose a port from 1024 to 65535.' }
if ($Loopback) { $LanIp = '127.0.0.1' }
if (-not $LanIp) {
  Get-NetIPConfiguration | Where-Object { $_.IPv4Address -and $_.NetAdapter.Status -eq 'Up' } | Select-Object InterfaceAlias,@{N='IPv4';E={$_.IPv4Address.IPAddress -join ', '}} | Format-Table -AutoSize | Out-Host
  $LanIp = Read-Host 'Enter the IPv4 address of the Wi-Fi/Ethernet adapter used by guests'
}
if (-not $Loopback -and -not (Get-NetIPAddress -AddressFamily IPv4 | Where-Object IPAddress -eq $LanIp)) { throw 'This IPv4 address is not assigned to this PC.' }
$origin = "http://${LanIp}:$Port"
node --input-type=module -e "import {localOrigin} from './server/local-qr.js';localOrigin(process.argv[1])" $origin
if ($LASTEXITCODE -ne 0) { throw 'Use a private IPv4 address.' }
New-Item -ItemType Directory -Force -Path 'data/local' | Out-Null
$keyFile = 'data/local/admin-token.txt'
if (-not (Test-Path $keyFile)) { $key = node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"; Set-Content -Path $keyFile -Value $key -Encoding ascii }
$env:ADMIN_TOKEN = (Get-Content $keyFile -Raw).Trim()
Remove-Item Env:PUBLIC_ORIGIN -ErrorAction SilentlyContinue
$env:LOCAL_MODE = '1'; $env:DEMO_MODE = '0'; $env:HOST = $LanIp; $env:PORT = "$Port"; $env:LAN_ORIGIN = $origin; $env:DATA_DIR = './data/local'; $env:TRUST_PROXY = '0'
Write-Host "Admin: $origin/admin"; Write-Host "Health: $origin/health"; Write-Host "Admin key: $env:ADMIN_TOKEN"; Write-Host 'Keep this terminal open. Ctrl+C stops the service. Do not share the admin key.'
Write-Host 'For LAN, use a trusted private network and allow TCP port only from LocalSubnet if needed.'
Start-Process "$origin/admin"
# Music catalog, URL and authorized search adapter variables are inherited
# from the calling PowerShell process; no secrets are printed or overridden.
node server/index.js
if ($LASTEXITCODE -ne 0) { throw 'Server exited with an error.' }
