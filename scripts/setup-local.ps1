param([switch]$SkipTests)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
function Test-Node {
  if (-not (Get-Command node -ErrorAction SilentlyContinue)) { return $false }
  node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||a===22&&b>=13?0:1)"
  return ($LASTEXITCODE -eq 0)
}
if (-not (Test-Node)) {
  if (-not (Get-Command winget -ErrorAction SilentlyContinue)) { throw 'Install Node.js 24 LTS from https://nodejs.org/ and rerun.' }
  winget install --id OpenJS.NodeJS.LTS --exact --source winget --accept-package-agreements --accept-source-agreements
  if ($LASTEXITCODE -ne 0) { throw 'winget failed; install Node.js LTS manually and rerun.' }
  $env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User') + ';' + $env:Path
  if (-not (Test-Node)) { throw 'Open a new PowerShell and rerun this script.' }
}
node --version
if (-not $SkipTests) { & "$PSScriptRoot\verify-local.ps1" }
Write-Host 'Ready. Run scripts\start-local.ps1 to start the LAN service.' -ForegroundColor Green
