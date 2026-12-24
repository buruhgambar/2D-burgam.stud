@echo off
title burgam.stud
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  echo Lingkungan Python belum ada, sedang dipasang...
  py -3.12 -m venv .venv || goto gagal
  ".venv\Scripts\python.exe" -m pip install -r requirements.txt || goto gagal
)
".venv\Scripts\python.exe" backend\server.py %*
if errorlevel 1 goto gagal
exit /b
:gagal
echo.
echo Aplikasi berhenti karena kesalahan. Salin isi jendela ini untuk diperiksa.
pause
