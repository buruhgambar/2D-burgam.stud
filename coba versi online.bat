@echo off
title burgam.stud (percobaan versi online)
cd /d "%~dp0"
echo Buka http://localhost:8501 di browser. Tutup jendela ini untuk mengakhiri.
start "" http://localhost:8501
".venv\Scripts\python.exe" -m streamlit run streamlit_app.py --server.port 8501 --server.address localhost
pause
