@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not defined PORT set PORT=4173
where node >nul 2>nul
if errorlevel 1 (
  echo 请先从 https://nodejs.org 安装 Node.js 20 或更高版本。
  pause
  exit /b 1
)
echo 正在启动青科大机会雷达...
echo 浏览器会自动打开 http://127.0.0.1:%PORT%/
echo 关闭本窗口即可停止网站。
start "" /min powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 2; Start-Process 'http://127.0.0.1:%PORT%/'"
node server.mjs
pause
