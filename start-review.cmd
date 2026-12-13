@echo off
setlocal
cd /d "%~dp0"
if not exist web\site\learn-data.js (
  node web\build-site.mjs --reuse-c-assets
  if errorlevel 1 goto failed
)
start "" "%~dp0web\site\index.html"
exit /b 0
:failed
echo Could not build the static site. See README.md
pause
exit /b 1
