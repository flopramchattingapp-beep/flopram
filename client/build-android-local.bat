@echo off
setlocal
pushd "%~dp0"
echo === FLOPRAM Android local debug build (no GitHub Actions required) ===
echo This test APK is debug-signed and must not be published as an update.
echo.

set TAURI=true
set NEXT_PUBLIC_API_URL=https://flopram.onrender.com
if "%ANDROID_HOME%"=="" set ANDROID_HOME=C:\Android
if "%ANDROID_SDK_ROOT%"=="" set ANDROID_SDK_ROOT=%ANDROID_HOME%

echo [1/4] Building the static web app...
call npm run build
if errorlevel 1 (
  echo Web build failed.
  popd
  exit /b 1
)
if exist out\downloads rmdir /s /q out\downloads

echo [2/4] Preparing Capacitor Android project...
if not exist android (
  call npx cap add android
  if errorlevel 1 (
    popd
    exit /b 1
  )
)
call npm run android:icons
if errorlevel 1 goto failed
call npm run android:manifest
if errorlevel 1 goto failed
call npm run android:colors
if errorlevel 1 goto failed
rem KeepAlive foreground service + res/raw/flopram_ring.wav (call ringtone).
rem Without this step a locally built APK has NO ringtone and NO background
rem socket — the exact reason device test clients were silent/offline.
call npm run android:keepalive
if errorlevel 1 goto failed
call npx cap sync android
if errorlevel 1 goto failed
call npm run android:version
if errorlevel 1 goto failed

echo [3/4] Building with the Android Gradle wrapper...
pushd android
call gradlew.bat --no-daemon clean assembleDebug
if errorlevel 1 (
  popd
  goto failed
)
popd

echo [4/4] Verifying the debug APK...
set APK=android\app\build\outputs\apk\debug\app-debug.apk
if not exist "%APK%" (
  echo Gradle completed but the expected APK was not created.
  goto failed
)
if exist "%ANDROID_HOME%\build-tools\34.0.0\apksigner.bat" (
  call "%ANDROID_HOME%\build-tools\34.0.0\apksigner.bat" verify "%APK%"
  if errorlevel 1 goto failed
)
echo.
echo Debug APK ready: %CD%\%APK%
echo It is for device testing only. Release APK signing and publishing remain separate.
popd
exit /b 0

:failed
echo Android build failed. See the first Gradle or Capacitor error above.
popd
exit /b 1
