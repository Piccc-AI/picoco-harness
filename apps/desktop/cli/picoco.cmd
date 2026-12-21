@echo off
setlocal DisableDelayedExpansion
set "ELECTRON_RUN_AS_NODE=1"
if defined PICOCO_HOME (set "DSH_HOME=%PICOCO_HOME%") else (set "DSH_HOME=")
"%~dp0..\..\..\..\Picoco Harness.exe" --expose-internals "%~dp0..\..\..\app.asar\dsh\node_modules\@deepseek-ai\dsh-desktop-host\lib\cli.js" %*
exit /b %errorlevel%
