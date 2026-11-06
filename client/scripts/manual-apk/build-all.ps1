# End-to-end manual APK build: resolve deps, assemble, sign, publish to
# client/public/downloads. No Gradle, no GitHub Actions, no billing.
# Usage: powershell -ExecutionPolicy Bypass -File scripts\manual-apk\build-all.ps1
# Env: FLOPRAM_BUILD_DIR (dep cache), ANDROID_HOME, JAVA_HOME.
$ErrorActionPreference = "Stop"
$ScriptDir = Split-Path $MyInvocation.MyCommand.Path -Parent
$ClientDir = Split-Path (Split-Path $ScriptDir -Parent) -Parent
$pkgVer = (Get-Content (Join-Path $ClientDir "package.json") -Raw | ConvertFrom-Json).version
$cache = $env:FLOPRAM_BUILD_DIR
if (-not $cache) { $cache = Join-Path $env:LOCALAPPDATA "FlopramBuild\manual-apk" }

Write-Host "=== [1/3] dependencies ==="
& (Join-Path $ScriptDir "fetch-deps.ps1")
if ($LASTEXITCODE -ne 0) { throw "dependency fetch failed" }

Write-Host "=== [2/3] assemble + sign ==="
# These stage markers only record that a stage once completed; they do not
# fingerprint source inputs. Remove the known markers so every APK includes
# the current web assets and native code.
$workDir = Join-Path $cache "work"
foreach ($stage in @("extract", "res", "r", "javac", "dex", "sign")) {
  $marker = Join-Path $workDir ".$stage.done"
  if (Test-Path -LiteralPath $marker) {
    Remove-Item -LiteralPath $marker -Force
  }
}
& (Join-Path $ScriptDir "build-apk.ps1") -Stage all -ClientDir $ClientDir
if ($LASTEXITCODE -ne 0) { throw "assembly failed" }

Write-Host "=== [3/3] publish ==="
$apk = Join-Path $cache ("work\Flopram-" + $pkgVer + "-android.apk")
if (-not (Test-Path $apk)) { throw "APK missing: $apk" }
$destDir = Join-Path $ClientDir "public\downloads"
New-Item -ItemType Directory -Force -Path $destDir | Out-Null
$dest = Join-Path $destDir ("Flopram-" + $pkgVer + "-android.apk")
Copy-Item $apk $dest -Force
$mb = [math]::Round((Get-Item $dest).Length / 1MB, 2)
Write-Host "Published: $dest ($mb MB)"
Write-Host "Next: git add public/downloads && git commit -m 'chore: add Flopram $pkgVer Android APK [skip ci]' && git push"
