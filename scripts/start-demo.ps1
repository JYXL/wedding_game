$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Install Node.js 24 LTS first: https://nodejs.org/' }
$env:DEMO_MODE = '1'
$env:ADMIN_TOKEN = 'local-demo-change-me'
$env:HOST = '127.0.0.1'
$env:PORT = '3000'
$env:DATA_DIR = './data/demo'
Write-Host 'Admin: http://127.0.0.1:3000/admin'
Write-Host 'Token: local-demo-change-me'
Start-Process 'http://127.0.0.1:3000/admin'
# Music catalog, URL and authorized search adapter variables are inherited
# from the calling PowerShell process; no secrets are printed or overridden.
node server/index.js
