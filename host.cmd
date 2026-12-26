@echo off
setlocal DisableDelayedExpansion
set "FFPLUS_DATA_DIR=%~dp0data"
set "TEMP=%~dp0data\tmp"
set "TMP=%~dp0data\tmp"
set "TMPDIR=%~dp0data\tmp"
set "XDG_CACHE_HOME=%~dp0data\tools-cache"
set "PYTHONUTF8=1"
set "PYTHONDONTWRITEBYTECODE=1"
"%~dp0node.exe" "%~dp0host-runtime\index.js"
exit /b %errorlevel%
