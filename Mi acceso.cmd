@echo off
cd /d "%~dp0"
".venv\Scripts\python.exe" scripts\account.py show buswh
if errorlevel 1 pause
cls
