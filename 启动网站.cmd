@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo 请先从 https://nodejs.org 安装 Node.js 20 或更高版本。
  pause
  exit /b 1
)
echo 正在启动青科大机会雷达...
echo 请在浏览器打开下方显示的地址。关闭本窗口即可停止网站。
node server.mjs
pause
