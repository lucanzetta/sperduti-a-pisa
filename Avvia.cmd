@echo off
chcp 65001 >nul
title Sperduti a Pisa
cd /d "%~dp0"
where node >nul 2>nul || (echo Serve Node.js: scaricalo da https://nodejs.org e riprova. & pause & exit /b)
start "" /min cmd /c "timeout /t 2 >nul & start http://localhost:4321"
node server.mjs
pause
