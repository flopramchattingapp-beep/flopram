@echo off
setlocal
pushd "%~dp0"
echo === FLOPRAM Android Local Builder (no Gradle, no GitHub billing) ===
echo.

REM 1) Web build (static export for Capacitor)
set TAURI=true
set NEXT_PUBLIC_API_URL=https://flopram.onrender.com
echo [1/4] Building web...
call npm run build
if errorlevel 1 (
  echo Web build failed.
  popd
  exit /b 1
)
REM Strip previous downloads so they are not bundled into the APK
if exist out\downloads rmdir /s /q out\downloads

REM 2) Capacitor sync + branding
echo [2/4] Syncing Capacitor...
if not exist android (
  call npx cap add android
  if errorlevel 1 (
    popd
    exit /b 1
  )
)
call npm run android:icons
call npm run android:manifest
call npm run android:colors
call npx cap sync android
if errorlevel 1 (
  echo Capacitor sync failed.
  popd
  exit /b 1
)

REM 3) Assemble + sign + publish (manual pipeline, needs ANDROID_HOME SDK)
echo [3/4] Assembling APK...
if "%ANDROID_HOME%"=="" set ANDROID_HOME=C:\Android
powershell -ExecutionPolicy Bypass -File "scripts\manual-apk\build-all.ps1"
if errorlevel 1 (
  echo APK assembly failed. For SDK setup see README notes (sdkmanager platform-tools, platforms;android-34, build-tools;34.0.0).
  popd
  exit /b 1
)

echo [4/4] Done! Test it, then publish:
echo   git add public\downloads ^&^& git commit -m "chore: add Flopram Android APK [skip ci]" ^&^& git push
echo Or run: ..\publish-downloads.bat
popd
exit /b 0
