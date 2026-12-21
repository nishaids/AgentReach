@echo off
setlocal
cd /d "%~dp0"
if not exist "apps\web\dist\index.html" (
  call npm.cmd run build
  if errorlevel 1 goto failed
)
curl.exe --silent --max-time 3 http://localhost:4173/ | findstr /C:"<title>AgentReach" >nul
if not errorlevel 1 (
  start "" "http://localhost:4173/"
  exit /b 0
)
call npm.cmd run preview -w apps/web -- --host localhost --port 4173 --strictPort --open
if not errorlevel 1 exit /b 0
:failed
echo Preview could not start. Check the messages above.
pause
exit /b 1
