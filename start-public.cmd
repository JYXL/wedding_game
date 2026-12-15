@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start-public.ps1" %*
if errorlevel 1 (
  echo Startup failed. See the diagnostics above.
  pause
  exit /b 1
)
