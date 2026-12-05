@echo off
setlocal
cd /d "%~dp0"
"%~dp0runtime\node.exe" "%~dp0launch.mjs" %*
set "haisi_exit_code=%errorlevel%"
if not "%haisi_exit_code%"=="0" pause
exit /b %haisi_exit_code%
