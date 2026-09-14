@echo off
setlocal enabledelayedexpansion
echo === FLOPRAM Desktop Local Builder (Tauri — Windows only on this machine) ===

for /f "tokens=2 delims=:," %%a in ('findstr /c:"\"version\"" package.json') do (
  set VER=%%a
  set VER=!VER:"=!
  set VER=!VER: =!
  goto :verdone
)
:verdone
echo Version: !VER!

echo [1/2] Checking Rust...
rustc --version >nul 2>&1
if errorlevel 1 (
  echo Rust not found. Installing via winget...
  winget install --id Rustlang.Rustup --silent --accept-package-agreements
  if errorlevel 1 (
    echo Install Rust manually from https://rustup.rs/ then re-run this.
    exit /b 1
  )
)

echo [2/2] Building Tauri bundles (MSI + EXE). This takes a few minutes...
call npm run build:tauri
if errorlevel 1 goto :fail
if errorlevel 1 (
  echo Tauri build failed. For Linux/macOS you need WSL or a Mac — Windows MSI/EXE is the main output here.
  goto :fail
)

echo Copying to public/downloads...
if not exist public\downloads mkdir public\downloads
for %%F in (src-tauri\target\release\bundle\msi\*.msi) do copy /y "%%F" "public\downloads\Flopram_!VER!_x64_en-US.msi" >nul 2>&1
for %%F in (src-tauri\target\release\bundle\nsis\*.exe) do copy /y "%%F" "public\downloads\Flopram_!VER!_x64-setup.exe" >nul 2>&1
for %%F in (src-tauri\target\release\bundle\appimage\*.AppImage) do copy /y "%%F" "public\downloads\Flopram_!VER!_amd64.AppImage" >nul 2>&1
echo Done! Check public\downloads
dir public\downloads\Flopram_!VER!* 2>nul
echo.
echo Publish: git add public\downloads ^&^& git commit -m "chore: add Flopram !VER! desktop bundles [skip ci]" ^&^& git push
exit /b 0

:fail
echo BUILD FAILED.
exit /b 1
