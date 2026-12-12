@echo off
chcp 65001 >nul
title Battle of Pac Mans - Environment Setup

:: ========== 检查是否为管理员，如果不是则提权 ==========
net session >nul 2>&1
if %errorlevel% neq 0 (
    echo 需要管理员权限来安装软件，正在请求...
    powershell -Command "Start-Process '%~f0' -Verb RunAs"
    exit /b
)

echo ========================================
echo   Battle of Pac Mans - 环境初始化工具
echo ========================================
echo.
echo 正在检查系统环境，请稍候...
echo.

:: ========== 1. 检测 Node.js ==========
where node >nul 2>nul
if %errorlevel% equ 0 (
    for /f "delims=" %%i in ('node --version') do set "NODE_VER=%%i"
    echo [OK] Node.js 已安装: %NODE_VER%
    goto :check_cf
) else (
    echo [INFO] Node.js 未安装，正在自动安装...
    goto :install_node
)

:install_node
    :: 尝试 winget 安装
    winget install OpenJS.NodeJS.LTS --accept-package-agreements --silent >nul 2>&1
    if %errorlevel% equ 0 (
        echo [OK] Node.js 安装成功（winget）
        goto :check_cf
    )
    
    :: winget 失败，从官网下载 LTS 版本
    echo [INFO] 正在从官网下载 Node.js LTS 安装包...
    powershell -Command "& {Invoke-WebRequest -Uri 'https://nodejs.org/dist/v20.18.0/node-v20.18.0-x64.msi' -OutFile '%TEMP%\node-install.msi'}"
    if %errorlevel% neq 0 (
        echo [ERROR] 下载 Node.js 失败，请检查网络连接后重试。
        pause
        exit /b
    )
    echo [INFO] 正在静默安装 Node.js（可能需要几分钟）...
    msiexec /i "%TEMP%\node-install.msi" /qn /norestart
    if %errorlevel% equ 0 (
        echo [OK] Node.js 安装成功
        del "%TEMP%\node-install.msi"
    ) else (
        echo [ERROR] Node.js 安装失败，请手动安装：https://nodejs.org
        pause
        exit /b
    )

:check_cf
    :: ========== 2. 检测 cloudflared ==========
    where cloudflared >nul 2>nul
    if %errorlevel% equ 0 (
        echo [OK] cloudflared 已安装
        goto :finish
    )
    
    :: 检查常见安装目录
    if exist "%ProgramFiles(x86)%\cloudflared\cloudflared.exe" (
        echo [OK] cloudflared 已安装（位于 Program Files）
        goto :add_path_cf
    )
    if exist "%ProgramFiles%\cloudflared\cloudflared.exe" (
        echo [OK] cloudflared 已安装
        goto :add_path_cf
    )
    
    echo [INFO] cloudflared 未安装，正在自动安装...
    goto :install_cf

:install_cf
    :: 尝试 winget 安装
    winget install Cloudflare.cloudflared --accept-package-agreements --silent >nul 2>&1
    if %errorlevel% equ 0 (
        echo [OK] cloudflared 安装成功（winget）
        goto :finish
    )
    
    :: winget 失败，从 GitHub 下载
    echo [INFO] 正在从 GitHub 下载 cloudflared...
    powershell -Command "& {Invoke-WebRequest -Uri 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.msi' -OutFile '%TEMP%\cloudflared-install.msi'}"
    if %errorlevel% neq 0 (
        echo [ERROR] 下载 cloudflared 失败，请检查网络连接后重试。
        pause
        exit /b
    )
    echo [INFO] 正在静默安装 cloudflared...
    msiexec /i "%TEMP%\cloudflared-install.msi" /qn /norestart
    if %errorlevel% equ 0 (
        echo [OK] cloudflared 安装成功
        del "%TEMP%\cloudflared-install.msi"
    ) else (
        echo [ERROR] cloudflared 安装失败，请手动安装：https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/
        pause
        exit /b
    )

:add_path_cf
    :: 如果 cloudflared 存在于 Program Files 但不在 PATH 中，将其加入 PATH
    set "CF_DIR=%ProgramFiles(x86)%\cloudflared"
    if not exist "%CF_DIR%\cloudflared.exe" set "CF_DIR=%ProgramFiles%\cloudflared"
    if exist "%CF_DIR%\cloudflared.exe" (
        setx PATH "%PATH%;%CF_DIR%" >nul 2>&1
        echo [INFO] 已将 cloudflared 添加到系统 PATH
    )
    goto :finish

:finish
    echo.
    echo ========================================
    echo  环境初始化完成！
    echo.
    echo  请关闭此窗口，然后重新打开一个终端，
    echo  以确保 PATH 生效。
    echo.
    echo  现在您可以双击 start_all.bat 开始获取多人游戏网址了。
    echo ========================================
    pause
    exit /b