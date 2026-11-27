@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist node_modules (
  echo Installation des dependances...
  call npm install
)
start "Worker" cmd /k "cd /d %~dp0 && node server\04-asynchrone\worker.js"
call npm start
