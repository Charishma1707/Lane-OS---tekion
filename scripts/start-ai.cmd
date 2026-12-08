@echo off
rem Starts the Python AI service from the repo root.
cd /d "%~dp0..\ai-agents"
.venv\Scripts\python.exe -m uvicorn main:app --port 8000
