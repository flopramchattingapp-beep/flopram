@echo off
cd /d "C:\Users\REALTECH\Favorites\FLOPRAM-main\FLOPRAM-main\server"
node "C:\Users\REALTECH\Favorites\FLOPRAM-main\FLOPRAM-main\server\node_modules\tsx\dist\cli.mjs" watch src/index.ts > server.log 2>&1
