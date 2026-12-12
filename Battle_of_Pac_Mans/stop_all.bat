@echo off
chcp 65001 >nul
title PacMan Online - Stop

echo Stopping node and cloudflared ...
taskkill /f /im node.exe >nul 2>&1
taskkill /f /im cloudflared.exe >nul 2>&1
echo Done. Server and tunnel stopped.
echo.
pause
