@echo off
chcp 936 >nul
setlocal EnableExtensions
cd /d "%~dp0"
title AI起名平台 - 一键推送到 GitHub

echo ============================================================
echo            AI 起名平台 - 一键推送到 GitHub
echo ============================================================
echo.

REM ---------- 1. 检查 Git ----------
where git >nul 2>nul
if errorlevel 1 (
  echo [缺少 Git] 这台电脑还没有安装 Git。
  echo 请用浏览器打开 https://git-scm.com/download/win 下载安装，
  echo 安装时所有选项保持默认、一路 Next 即可；装完后重新双击本脚本。
  echo.
  pause
  exit /b 1
)

REM ---------- 2. 初始化本地仓库（首次运行） ----------
if not exist ".git" (
  echo [1/4] 首次运行，正在初始化本地 Git 仓库并提交...
  git init
  if errorlevel 1 (
    echo Git 初始化失败，请把本窗口截图发给豆包。
    pause
    exit /b 1
  )
  REM 仅对本仓库设置提交身份，避免未配置 user.name/email 导致无法提交
  git config user.name "ai-naming-platform"
  git config user.email "ai-naming-platform@users.noreply.github.com"
  git add -A
  git commit -m "feat: AI起名平台多模型流式版"
  if errorlevel 1 (
    echo 提交失败，请确认本文件夹内文件完整后重新双击本脚本。
    pause
    exit /b 1
  )
) else (
  echo [1/4] 检测到已有 Git 仓库，跳过初始化。
)

git branch -M main 2>nul

echo.
echo [2/4] 请先在浏览器新建一个【空】GitHub 仓库：
echo   1) 打开 https://github.com/new
echo   2) Repository name 填：ai-naming-platform
echo   3) 选择 Public（公开）
echo   4) 不要勾选 Add a README file / .gitignore / license（保持空仓库）
echo   5) 点绿色 Create repository 按钮
echo.
set "REPO_URL="
set /p "REPO_URL=完成后，把仓库地址粘贴到这里（形如 https://github.com/你的用户名/ai-naming-platform.git），按回车: "
if not defined REPO_URL (
  echo 没有输入地址，已取消。
  pause
  exit /b 1
)
REM 去掉粘贴时可能带入的空格
set "REPO_URL=%REPO_URL: =%"

echo.
echo [3/4] 关联远程仓库...
git remote remove origin 2>nul
git remote add origin "%REPO_URL%"
if errorlevel 1 (
  echo 关联远程仓库失败，请检查地址是否正确。
  pause
  exit /b 1
)

echo.
echo [4/4] 推送代码到 GitHub...
echo   若弹出登录窗口，请用你的 GitHub 账号登录并授权（推荐选择浏览器登录）。
echo.
git push -u origin main
if errorlevel 1 (
  echo.
  echo ============================================================
  echo  推送没有成功，常见原因：
  echo   - 弹出的登录窗口没有完成授权（可重新双击本脚本再试）
  echo   - 仓库地址粘贴错误，或建仓时勾选了 README 导致仓库非空
  echo   - 网络问题，可切换网络或手机热点后重试
  echo ============================================================
  pause
  exit /b 1
)

echo.
echo ============================================================
echo  推送成功！代码已经在 GitHub 上了。
echo.
echo  接下来部署到 Vercel（约 2 分钟）：
echo   1. 打开 https://vercel.com/new ，用 GitHub 账号登录
echo   2. 找到 ai-naming-platform 仓库，点 Import
echo   3. 在 Environment Variables 里按 DEPLOY-GUIDE.md 填入密钥
echo   4. 点 Deploy，约 1 分钟后得到公网网址
echo.
echo  详细图文步骤见同目录 DEPLOY-GUIDE.md
echo ============================================================
pause
