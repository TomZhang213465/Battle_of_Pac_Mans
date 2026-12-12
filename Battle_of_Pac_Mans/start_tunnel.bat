@echo off
chcp 65001 >nul
cd /d "%~dp0"
title PacMan Online - Cloudflare Tunnel

set "PORT=8080"
set "CF=C:\Program Files (x86)\cloudflared\cloudflared.exe"

echo ============================================================
echo         PacMan Online - Cloudflare Quick Tunnel
echo ============================================================
echo.

if not exist "%CF%" goto :nocf
echo [OK] cloudflared found.
goto :okcf
:nocf
echo [ERROR] cloudflared.exe not found. Edit this bat and fix CF path.
goto :end
:okcf

echo [OK] Forwarding to http://localhost:%PORT%
echo.
echo DO NOT close this window, or the URL dies.
echo ===========================================================
echo A https://xxx.trycloudflare.com URL will show below.
echo Send it to friends, open in browser to play.
echo ===========================================================
echo.

"%CF%" tunnel --url http://localhost:%PORT%

echo.
echo Tunnel stopped.
:end
echo.
pause