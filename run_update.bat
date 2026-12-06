@echo off
set GEMINI_API_KEY=PASTE_YOUR_KEY_HERE
:loop
echo [%date% %time%] Fetching live news for Truth ^& Light...
python update_news.py
echo Waiting 1 hour until next update...
timeout /t 3600 /nobreak >nul
goto loop
