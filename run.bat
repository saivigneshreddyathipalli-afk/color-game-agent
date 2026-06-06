@echo off
title Color Game Agent
cd /d "%~dp0"

echo === Color Game Agent ===
echo.

:: Check Node.js
where node >nul 2>&1
if %ERRORLEVEL% neq 0 (
    echo [ERROR] Node.js is not installed.
    echo Download it from: https://nodejs.org/ (v18+)
    pause
    exit /b 1
)

:: Install dependencies if needed
if not exist "node_modules\" (
    echo [SETUP] Installing dependencies...
    call npm install
    if %ERRORLEVEL% neq 0 (
        echo [ERROR] npm install failed
        pause
        exit /b 1
    )
    echo.
)

echo [RUN] Starting agent...
echo.
node agent.js
pause
