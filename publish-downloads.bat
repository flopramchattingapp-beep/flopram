@echo off
setlocal
REM Publish whatever is in client/public/downloads to GitHub + Vercel (no Actions needed)
cd /d "%~dp0flopram-clean"
git add client/public/downloads 2>nul
REM Keep only newest 2 of each family so the folder stays small
pushd client\public\downloads >nul 2>&1
for %%P in (Flopram_*_x64_en-US.msi Flopram_*_x64-setup.exe Flopram_*_aarch64.dmg Flopram_*_x64.dmg Flopram_*_amd64.AppImage Flopram-*-android.apk) do (
  for /f "skip=2 delims=" %%F in ('dir /b /o:n %%P 2^>nul') do git rm -q "%%F" 2>nul
)
popd >nul 2>&1
git diff --cached --quiet
if %errorlevel%==0 (
  echo Nothing new in public/downloads to publish.
  exit /b 0
)
git commit -m "chore: publish downloads [skip ci]"
git -c http.version=HTTP/1.1 push origin master
echo Pushed. Vercel will deploy in ~1 minute. Check https://flopram.vercel.app/download
