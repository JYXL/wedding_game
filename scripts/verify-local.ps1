param([int]$Participants = 300)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
$env:Path = @($env:Path; [Environment]::GetEnvironmentVariable('Path','Machine'); [Environment]::GetEnvironmentVariable('Path','User')) -join ';'
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Node.js is missing. Run setup-local.ps1 first.' }
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
New-Item -ItemType Directory -Path 'reports' -Force | Out-Null
$log = Join-Path 'reports' "verify-$stamp.txt"
Start-Transcript -Path $log
try {
  node --version
  node --test tests/store.test.js tests/lottery.test.js tests/local.test.js tests/music.test.js tests/music-search.test.js tests/money.test.js tests/money-audio.test.js tests/public-gateway.test.js tests/public-direct.test.js tests/frp.test.js
  if ($LASTEXITCODE -ne 0) { throw 'Unit/API tests failed.' }
  node tests/load.js $Participants
  if ($LASTEXITCODE -ne 0) { throw 'Load test failed.' }
  node tests/load.js $Participants --music
  if ($LASTEXITCODE -ne 0) { throw 'Music load test failed.' }
  node tests/money-load.js $Participants
  if ($LASTEXITCODE -ne 0) { throw 'Money load test failed.' }
  Write-Host "PASS: automated checks. Manual phone/Wi-Fi checks remain. Report: $log" -ForegroundColor Green
} finally { Stop-Transcript }
