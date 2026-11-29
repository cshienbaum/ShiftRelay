@echo off
cd /d "%~dp0"
if exist "%~dp0node.exe" (
  "%~dp0node.exe" launch.mjs
) else (
  where node.exe >nul 2>&1
  if errorlevel 1 (
    echo The source download requires Node.js 24 or later. See README.md.
    pause
    exit /b 1
  )
  node.exe launch.mjs
)
if errorlevel 1 pause
