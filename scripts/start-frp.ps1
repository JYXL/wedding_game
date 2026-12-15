param(
  [string]$Domain,
  [int]$Port = 3000,
  [int]$GatewayPort = 3001,
  [string]$DataDir = 'data/public-test',
  [switch]$InstallFrpc,
  [switch]$Configure
)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
$env:Path = @($env:Path; [Environment]::GetEnvironmentVariable('Path','Machine'); [Environment]::GetEnvironmentVariable('Path','User'); "$env:ProgramFiles\nodejs"; "$env:LOCALAPPDATA\Microsoft\WinGet\Links") -join ';'
$node = Get-Command node.exe -ErrorAction SilentlyContinue
if (-not $node) { throw 'Node.js is missing. Run scripts/setup-local.ps1 first.' }
if ($Port -lt 1024 -or $Port -gt 65535 -or $GatewayPort -lt 1024 -or $GatewayPort -gt 65535 -or $Port -eq $GatewayPort) { throw 'Choose distinct ports from 1024 to 65535.' }
foreach ($p in @($Port,$GatewayPort)) {
  if (Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue) { throw "Port $p already in use. Stop the previous server." }
}
$dir = Join-Path (Get-Location).Path 'data\frp'
New-Item -ItemType Directory -Path $dir -Force | Out-Null
$domainFile = Join-Path $dir 'domain.txt'
$tokenFile = Join-Path $dir 'client_token'
if (-not $Domain -and -not $Configure -and (Test-Path $domainFile)) { $Domain = (Get-Content -LiteralPath $domainFile -Raw).Trim() }
if (-not $Domain) { $Domain = Read-Host 'Enter public DNS hostname (e.g. games.example.com)' }
$Domain = $Domain.Trim().ToLowerInvariant()
if ($Domain.Length -gt 253 -or $Domain -notmatch '^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$' -or $Domain -eq 'games.example.com') { throw 'Enter your real public hostname, no scheme or path.' }
if ($Configure -or -not (Test-Path $tokenFile) -or ((Test-Path $domainFile) -and (Get-Content -LiteralPath $domainFile -Raw).Trim() -ne $Domain)) {
  $secret = Read-Host 'Paste the 64-hex FRP token from the cloud server' -AsSecureString
  $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
  try {
    $value = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr).Trim()
    if ($value -notmatch '^[a-fA-F0-9]{64}$') { throw 'Invalid token: expected 64 hexadecimal characters.' }
    if (-not (Test-Path $tokenFile)) { New-Item -ItemType File -Path $tokenFile | Out-Null }
    # Limit secret file ACL to this user and SYSTEM before writing the token.
    $acl = [System.Security.AccessControl.FileSecurity]::new()
    $acl.SetAccessRuleProtection($true,$false)
    $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User
    foreach ($identity in @($sid,([System.Security.Principal.SecurityIdentifier]::new('S-1-5-18')))) {
      $rule = [System.Security.AccessControl.FileSystemAccessRule]::new($identity,'FullControl','Allow')
      $acl.AddAccessRule($rule)
    }
    Set-Acl -LiteralPath $tokenFile -AclObject $acl
    [IO.File]::WriteAllText($tokenFile,$value,[Text.Encoding]::ASCII)
  } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr); Remove-Variable value -ErrorAction SilentlyContinue; $secret.Dispose() }
}
[IO.File]::WriteAllText($domainFile,$Domain,[Text.Encoding]::ASCII)
$frpc = Join-Path (Get-Location).Path 'tools\frpc.exe'
if (-not (Test-Path $frpc) -and $InstallFrpc) { & "$PSScriptRoot\install-frpc.ps1" }
if (-not (Test-Path $frpc)) { throw 'FRPC missing. Run scripts/install-frpc.ps1 or start-frp.ps1 -InstallFrpc.' }
$v = (& $frpc --version | Out-String).Trim()
if ($LASTEXITCODE -ne 0 -or $v -ne '0.72.0') { throw 'FRPC 0.72.0 required. Run scripts/install-frpc.ps1 to install the pinned version.' }
if (-not (Test-Path (Join-Path $DataDir 'games.sqlite')) -and (Test-Path 'data/local/games.sqlite')) { Write-Warning 'Existing local data found. Use -DataDir data/local to retain it.' }
$env:WG_TUNNEL_MODE = 'frp'
$env:WG_PORT = "$Port"; $env:WG_GATEWAY_PORT = "$GatewayPort"; $env:WG_DATA_DIR = $DataDir
$env:WG_FRP_DOMAIN = $Domain; $env:WG_FRPC = $frpc; $env:WG_FRP_TOKEN_FILE = $tokenFile; $env:WG_FRP_CONFIG_DIR = $dir
Remove-Item Env:PUBLIC_ORIGIN -ErrorAction SilentlyContinue
Write-Host "Fixed HTTPS entry: https://$Domain (WSS TCP 443)"
& $node.Source scripts/tunnel-launcher.js
if ($LASTEXITCODE -ne 0) { throw "Local FRP launcher failed (exit $LASTEXITCODE). See diagnostics above." }
