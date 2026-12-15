param(
  [Parameter(Mandatory=$true)][string]$Source,
  [ValidateRange(0,86400)][double]$StartSeconds = 0,
  [string]$Output = ''
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$env:Path = @($env:Path; [Environment]::GetEnvironmentVariable('Path','Machine'); [Environment]::GetEnvironmentVariable('Path','User')) -join ';'
if (-not (Get-Command ffmpeg -ErrorAction SilentlyContinue) -or -not (Get-Command ffprobe -ErrorAction SilentlyContinue)) { throw 'Install FFmpeg (ffmpeg and ffprobe) first, then reopen PowerShell.' }
$sourcePath = (Resolve-Path -LiteralPath $Source).ProviderPath
if (-not $Output) { $Output = Join-Path $root 'data/music/victory-45s.mp3' }
$outputPath = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Output)
if ($sourcePath -eq $outputPath -or [IO.Path]::GetExtension($outputPath) -ne '.mp3') { throw 'Choose a different output MP3 path.' }
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $outputPath) | Out-Null
$tmp = Join-Path (Split-Path -Parent $outputPath) ('.victory-' + [Guid]::NewGuid().ToString('N') + '.mp3')
$start = $StartSeconds.ToString([Globalization.CultureInfo]::InvariantCulture)
try {
  & ffmpeg -hide_banner -loglevel error -nostdin -y -ss $start -i $sourcePath -t 45 -vn -map '0:a:0' -af 'afade=t=out:st=44.5:d=0.5' -c:a libmp3lame -b:a 192k $tmp
  if ($LASTEXITCODE -ne 0) { throw 'FFmpeg failed. Use a playable, authorized, non-DRM source file.' }
  $raw = & ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 $tmp
  if ($LASTEXITCODE -ne 0) { throw 'FFprobe could not read the output.' }
  $duration = [double]::Parse(($raw | Select-Object -First 1),[Globalization.CultureInfo]::InvariantCulture)
  if ($duration -lt 44.9 -or $duration -gt 45.2) { throw 'The selected segment must contain 45 seconds of audio. Choose an earlier start.' }
  Move-Item -LiteralPath $tmp -Destination $outputPath -Force
  Write-Host "Ready: $outputPath ($duration seconds). Restart the game server."
} finally { if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Force } }
