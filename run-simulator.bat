@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>&1
if errorlevel 1 (
  echo Node.js is not installed or not on PATH.
  pause
  exit /b 1
)

REM Reuse a running Spacer server; start one if /api/state is unavailable.
curl --fail --silent http://localhost:3000/api/state >nul 2>&1
if errorlevel 1 (
  echo Starting Spacer server on http://localhost:3000 ...
  start "Spacer server" cmd /k "cd /d ""%~dp0"" && npm start"
)

for /L %%i in (1,1,30) do (
  curl --fail --silent http://localhost:3000/api/state >nul 2>&1
  if not errorlevel 1 goto server_ready
  timeout /t 1 /nobreak >nul
)

echo Spacer server did not become ready on port 3000.
echo Check the Spacer server window for errors.
pause
exit /b 1

:server_ready
echo Server ready. Starting both fake cars. Press Ctrl+C to stop them.
npm run simulate
pause
