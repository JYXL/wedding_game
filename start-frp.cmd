@echo off
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start-frp.ps1" -InstallFrpc %*
if errorlevel 1 pause
