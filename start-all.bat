@echo off
echo Starting FLOPRAM...
start "" /B cmd /c "cd /d ""%~dp0server"" && node ""%~dp0server\node_modules\tsx\dist\cli.mjs"" watch src/index.ts > server.log 2>&1"
start "" /B cmd /c "cd /d ""%~dp0client"" && node ""%~dp0client\node_modules\next\dist\bin\next"" dev -H 0.0.0.0 -p 3000 > client.log 2>&1"
echo Waiting for servers to start...
timeout /t 12 /nobreak >nul
echo Checking health...
curl -s http://localhost:4000/api/health
echo.
curl -s -I http://localhost:3000 | findstr "200"
echo.
echo FLOPRAM started:
echo   Server: http://localhost:4000  (API + Socket.IO)
echo   Client: http://localhost:3000
echo Logs: server\server.log and client\client.log
pause

