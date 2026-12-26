@echo off
rem Double-click to start (also for your phone, over Tailscale).
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start.ps1" -Phone
pause
