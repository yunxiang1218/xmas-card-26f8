@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 正在提交并同步最新修改到线上网站...
git add -A
git commit -m "Update birthday site content"
git push
if %errorlevel% neq 0 (
  echo.
  echo [提示] 推送失败，或你当前没有任何改动需要更新。
  pause
  exit /b %errorlevel%
)
echo.
echo 同步成功！请等待约 1 分钟后刷新手机网址即可看到最新内容：
echo https://yunxiang1218.github.io/xmas-card-26f8/
echo.
pause
