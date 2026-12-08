@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo 需要 Node.js 18 或更高版本：https://nodejs.org/
  echo.
  pause
  exit /b 1
)

start "Joker's Gambit Server" cmd /c "node server.js"
timeout /t 1 /nobreak >nul
start "" "http://localhost:4173"
exit /b 0
