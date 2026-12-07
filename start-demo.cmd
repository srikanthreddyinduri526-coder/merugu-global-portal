@echo off
rem Double-click to start the Merugu Global demo (needs Node.js 20 or newer from nodejs.org).
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js is not installed. Install it from https://nodejs.org and try again. & pause & exit /b 1)
if not exist node_modules (echo Installing, one time only... & call npm ci --omit=dev || (pause & exit /b 1))
start "" http://localhost:4000/owner
node scripts\demo.js
pause
