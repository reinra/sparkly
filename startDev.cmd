@echo off
setlocal
cd /d "%~dp0" || exit /b 1

where node.exe >nul 2>&1 || goto :missingRuntime
where npm.cmd >nul 2>&1 || goto :missingRuntime

powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "%~dp0scripts\stop-dev.ps1" || exit /b 1
call npm.cmd install --include=dev --engine-strict || exit /b 1
call npm.cmd run build:common || exit /b 1

start "Sparkly Backend" "%ComSpec%" /d /k npm.cmd run dev:backend
if /i "%~1"=="--lan" (
    start "Sparkly Frontend" "%ComSpec%" /d /k npm.cmd run dev --workspace=@sparkly/frontend -- --host 0.0.0.0
) else (
    start "Sparkly Frontend" "%ComSpec%" /d /k npm.cmd run dev:frontend
)
exit /b

:missingRuntime
echo Install Node.js 24 LTS with npm and reopen your terminal. 1>&2
exit /b 1
