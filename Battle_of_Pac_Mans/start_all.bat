@echo off
chcp 65001 >nul
cd /d "%~dp0"
title PacMan Online - Launcher

echo Starting game server ...
start "GameServer" cmd /k "start_server.bat"

timeout /t 2 /nobreak >nul

echo Starting cloudflare tunnel ...
start "Tunnel" cmd /k "start_tunnel.bat"

echo.
echo Both windows opened. The Tunnel window shows your public URL.
echo Keep both windows open while playing.
echo.
pause
