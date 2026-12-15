param([string]$Archive)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$version = '0.72.0'
$architecture = $env:PROCESSOR_ARCHITEW6432
if (-not $architecture) { $architecture = $env:PROCESSOR_ARCHITECTURE }
switch ($architecture) {
  'AMD64' { $arch = 'amd64'; $sha = '5197c1b69564089cdc229fc1260a0e25db1e722b1b7db45fe1542c3c43edf9ae' }
  'ARM64' { $arch = 'arm64'; $sha = 'e4b83b66c4045971dd9a47cdef16dd02af471aaa6667dd303e63b1a669162927' }
  default { throw "Unsupported Windows architecture: $architecture" }
}
$name = "frp_${version}_windows_${arch}"
$tmp = Join-Path ([IO.Path]::GetTempPath()) ('wg-frp-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $tmp | Out-Null
try {
  if (-not $Archive) {
    $Archive = Join-Path $tmp "$name.zip"
    $url = "https://github.com/fatedier/frp/releases/download/v$version/$name.zip"
    Write-Host "Downloading FRPC $version ($arch) from the official release..."
    & curl.exe -fL --retry 2 --connect-timeout 10 --max-time 180 $url -o $Archive
    if ($LASTEXITCODE -ne 0) { throw 'Download failed. Download the official archive manually and rerun install-frpc.ps1 -Archive <path>.' }
  }
  if ((Get-FileHash -LiteralPath $Archive -Algorithm SHA256).Hash.ToLowerInvariant() -ne $sha) { throw 'FRP archive SHA256 mismatch. Refusing to install.' }
  Expand-Archive -LiteralPath $Archive -DestinationPath $tmp
  $source = Join-Path $tmp "$name\frpc.exe"
  $tools = Join-Path $root 'tools'
  New-Item -ItemType Directory -Path $tools -Force | Out-Null
  Copy-Item -LiteralPath $source -Destination (Join-Path $tools 'frpc.exe') -Force
  & (Join-Path $tools 'frpc.exe') --version
  if ($LASTEXITCODE -ne 0) { throw 'FRPC version check failed.' }
} finally { Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue }
