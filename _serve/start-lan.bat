@echo off
rem AI 辦公室求生記 - LAN server (port 8080). Close this window or run stop-lan.bat to stop.
set PYTHONDONTWRITEBYTECODE=1
cd /d D:\GAME\survivors-web
echo Phone URL: http://192.168.1.102:8080/  (IP may change; run ipconfig)
"C:\Users\User\AppData\Local\Programs\Python\Python313\python.exe" -m http.server 8080 --bind 0.0.0.0
