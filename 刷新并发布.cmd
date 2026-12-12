@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 goto nonode
git rev-parse --git-dir >nul 2>nul
if errorlevel 1 goto norepo
git config user.email >nul 2>nul
if errorlevel 1 goto noid
echo 正在从 GitHub 拉取最新数据...
git pull --rebase --autostash
if errorlevel 1 goto pullfail
echo 正在抓取固定公开来源...
node scripts/refresh.mjs
if errorlevel 1 goto refreshfail
git add public/data.json
git diff --cached --quiet
if not errorlevel 1 goto nochanges
git commit -m "chore(data): local refresh"
if errorlevel 1 goto commitfail
git push
if errorlevel 1 goto pushfail
echo 已推送。GitHub Actions 会自动构建并更新 GitHub Pages。
goto end
:nonode
echo 未找到 Node.js，请先安装 Node.js 20 或更高版本。
goto end
:norepo
echo 当前目录不是 Git 仓库，请先完成首次 push（见 README）。
goto end
:noid
echo 未配置 git user.name / user.email，请先运行：
echo   git config --global user.name "你的名字"
echo   git config --global user.email "你的邮箱"
goto end
:pullfail
echo git pull 失败，请检查网络或冲突后重试。
goto end
:refreshfail
echo 刷新失败，未提交任何数据。
goto end
:commitfail
echo git commit 失败，请检查 git 配置。
goto end
:pushfail
echo git push 失败，请检查凭据或远程分支。
goto end
:nochanges
echo 数据没有变化，无需提交。
:end
pause
