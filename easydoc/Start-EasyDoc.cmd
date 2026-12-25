@echo off
setlocal
cd /d "%~dp0"

rem EasyDoc direct launcher (portable / no packaged exe).
rem Uses the Electron binary from node_modules together with the built out\ folder.
rem Usage: Start-EasyDoc.cmd [optional path to a document]

if not exist "node_modules\electron\dist\electron.exe" (
  echo [EasyDoc] Dependencies are missing. Run "npm install" in this folder first.
  pause
  exit /b 1
)

if not exist "out\main\index.js" goto build
if not exist "out\preload\index.js" goto build
if not exist "out\renderer\index.html" goto build
goto launch

:build
echo [EasyDoc] Build output not found. Running "npm run build" first...
call npm run build
if errorlevel 1 (
  echo [EasyDoc] Build failed. See the messages above.
  pause
  exit /b 1
)

:launch
start "" "node_modules\electron\dist\electron.exe" . %*
exit /b 0
