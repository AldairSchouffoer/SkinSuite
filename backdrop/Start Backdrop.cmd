@echo off
if not exist "%~dp0runtime\ready.txt" (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup.ps1"
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
start "" "%~dp0runtime\electron.exe" "%~dp0app"
