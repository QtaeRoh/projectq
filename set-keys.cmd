@echo off
rem Double-click to register the two secret keys on Vercel and redeploy.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\set-keys.ps1"
echo.
pause
