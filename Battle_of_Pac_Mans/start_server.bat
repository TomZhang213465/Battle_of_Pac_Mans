@echo off
chcp 65001 >nul
cd /d "%~dp0"
title PacMan Online - Game Server

echo ============================================================
echo            PacMan Online  -  Game Server
echo ============================================================
echo.

where node >nul 2>&1
if not errorlevel 1 goto :nodeok
if exist "C:\Program Files\nodejs\node.exe" (
    set "PATH=%PATH%;C:\Program Files\nodejs"
    goto :nodeok
)
echo [ERROR] node.exe not found. Please install Node.js first.
echo         Download: https://nodejs.org
goto :end
:nodeok
echo [OK] node found.

if not exist "%~dp0server.cjs" (
    echo [ERROR] server.cjs not found in this folder:
    echo         %~dp0
    goto :end
)
echo [OK] server.cjs found.

echo.
echo Starting server ...
echo ============================================================
echo.

node "%~dp0server.cjs"

echo.
echo ============================================================
echo Server stopped.
echo ============================================================

:end
echo.
pause
