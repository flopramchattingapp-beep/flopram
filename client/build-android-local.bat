@echo off
setlocal enabledelayedexpansion
echo === FLOPRAM Android Local Builder (no GitHub billing needed) ===

REM Version from package.json
for /f "tokens=2 delims=:," %%a in ('findstr /c:"\"version\"" package.json') do (
  set VER=%%a
  set VER=!VER:"=!
  set VER=!VER: =!
  goto :verdone
)
:verdone
echo Version: !VER!

REM 1) Web build
echo [1/5] Building web...
call npm run build
if errorlevel 1 goto :fail
REM Strip previous downloads so they are not bundled into APK (caused 1.5GB artifact)
if exist out\downloads rmdir /s /q out\downloads

REM 2) Capacitor sync
echo [2/5] Syncing Capacitor...
if not exist android (
  call npx cap add android
  if errorlevel 1 goto :fail
)
call npm run android:icons
call npm run android:manifest
call npx cap sync android
if errorlevel 1 goto :fail

REM 3) Release signing (uses your local flopram-release.jks so updates install over old)
set SRC=..\flopram-release-keys\flopram-release.jks
set DST=android\app\flopram-release.jks
if exist "%SRC%" (
  if not exist "%DST%" copy /y "%SRC%" "%DST%" >nul
  echo [3/5] Release signing key present.
  REM Inject signing config if not already present
  findstr /c:"flopram-release.jks" android\app\build.gradle >nul 2>&1
  if errorlevel 1 (
    echo Patching android/app/build.gradle for release signing...
    powershell -Command "$f='android/app/build.gradle'; $s=Get-Content $f -Raw; $add=\"`nandroid {`n    signingConfigs {`n        release {`n            storeFile file('flopram-release.jks')`n            storePassword 'm2fitLQhSYHpcIWXETwj6R5o0ze7C1gl'`n            keyAlias 'flopram'`n            keyPassword '5H24yaKPb3Ld6wM0o9grUZYvN1nxme8X'`n        }`n    }`n    buildTypes {`n        release {`n            signingConfig signingConfigs.release`n        }`n    }`n}`n\"; Set-Content $f ($s+$add)"
  )
  REM Stamp versionCode/versionName from package.json
  powershell -Command "$v='%VER%'; $p=$v.Split('.')|ForEach-Object{[int]$_}; $f='android/app/build.gradle'; $s=Get-Content $f -Raw; $s=$s -replace 'versionCode \d+','versionCode '+($p[0]*10000+$p[1]*100+$p[2]); $s=$s -replace 'versionName \"[^\"]+\"','versionName \"'+$v+'\"'; Set-Content $f $s; Write-Host \"Stamped $v\""
  set BUILD=release
) else (
  echo [3/5] No release key found at %SRC% — building DEBUG APK (installs, but updates need same key).
  set BUILD=debug
)

REM 4) Gradle build
echo [4/5] Building APK (!BUILD!) — first run may take a few minutes...
if "!BUILD!"=="release" (
  cd android && call gradlew assembleRelease
) else (
  cd android && call gradlew assembleDebug
)
if errorlevel 1 (
  cd ..
  echo.
  echo Gradle failed. If you see "SDK not found / sdkmanager", install Android Studio or:
  echo   winget install --id Google.AndroidStudio
  echo Then set ANDROID_HOME and run: sdkmanager "platforms;android-34" "build-tools;34.0.0"
  goto :fail
)
cd ..

REM 5) Publish to public/downloads and git
echo [5/5] Publishing to public/downloads...
if not exist public\downloads mkdir public\downloads
if "!BUILD!"=="release" (
  set APK=android\app\build\outputs\apk\release\app-release.apk
  set OUT=public\downloads\Flopram-!VER!-android.apk
) else (
  set APK=android\app\build\outputs\apk\debug\app-debug.apk
  set OUT=public\downloads\Flopram-!VER!-android.apk
)
if not exist "!APK!" (
  echo APK not found at !APK!
  goto :fail
)
copy /y "!APK!" "!OUT!" >nul
for %%F in ("!OUT!") do echo   -> %%~nxF (%%~zF bytes)
echo.
echo Done! Test the APK:   "!OUT!"
echo Publish to site:      git add "!OUT!" ^&^& git commit -m "chore: add Flopram !VER! Android !BUILD! APK [skip ci]" ^&^& git push
echo Or run:               publish-downloads.bat
exit /b 0

:fail
echo BUILD FAILED — see error above.
exit /b 1
