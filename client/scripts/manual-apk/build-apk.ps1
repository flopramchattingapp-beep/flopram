# Manual Flopram APK assembly — no Gradle, no GitHub billing.
# Stages are idempotent; safe to re-run. Dependency artifacts persist in
# $env:FLOPRAM_BUILD_DIR (default %LOCALAPPDATA%\FlopramBuild\manual-apk)
# so repeat builds need no downloads.
param(
  [string]$Stage = "all",
  [string]$ClientDir = "",
  [string]$Keystore = "",
  [string]$CacheDir = ""
)
$ErrorActionPreference = "Stop"

if (-not $ClientDir) { $ClientDir = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent }
if (-not $CacheDir) {
  $CacheDir = $env:FLOPRAM_BUILD_DIR
  if (-not $CacheDir) { $CacheDir = Join-Path $env:LOCALAPPDATA "FlopramBuild\manual-apk" }
}
if (-not $Keystore) {
  $Keystore = Join-Path (Split-Path (Split-Path (Split-Path $ClientDir -Parent) -Parent) -Parent) "flopram-release-keys\flopram-release.jks"
}
$BASE = $CacheDir
$LIBS = Join-Path $BASE "libs"
$WORK = Join-Path $BASE "work"
$CLIENT = $ClientDir
$MANIFEST = Join-Path $PSScriptRoot "AndroidManifest.xml"
$ANDROID_HOME = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { "C:\Android" }
$BT = Join-Path $ANDROID_HOME "build-tools\34.0.0"
$PLATFORM = Join-Path $ANDROID_HOME "platforms\android-34\android.jar"
$JDK = if ($env:JAVA_HOME) { $env:JAVA_HOME } else { "C:\Program Files\Eclipse Adoptium\jdk-17.0.15.6-hotspot" }
$JAVAC = Join-Path $JDK "bin\javac.exe"
$JAR = Join-Path $JDK "bin\jar.exe"
$KEYSTORE = $Keystore
$APPID = "com.flopram.app"
$pkgVer = (Get-Content (Join-Path $CLIENT "package.json") -Raw | ConvertFrom-Json).version
$VERNAME = $pkgVer
$vp = $pkgVer.Split(".")
$VERCODE = [int]$vp[0] * 10000 + [int]$vp[1] * 100 + [int]$vp[2]
Write-Host "Client=$CLIENT Cache=$BASE Version=$VERNAME ($VERCODE)"

function Stage-Done([string]$s) { Test-Path (Join-Path $WORK ".$s.done") }
function Mark-Done([string]$s) { Set-Content (Join-Path $WORK ".$s.done") "ok" | Out-Null }
New-Item -ItemType Directory -Force -Path $WORK | Out-Null

function Get-Aapt2 { return Join-Path $BT "aapt2.exe" }
function Get-D8 { return Join-Path $BT "d8.bat" }

# ---------- stage: extract ----------
if (($Stage -eq "all" -or $Stage -eq "extract") -and -not (Stage-Done "extract")) {
  Write-Host "=== extract ==="
  Remove-Item (Join-Path $WORK "aar") -Recurse -Force -ErrorAction SilentlyContinue
  Remove-Item (Join-Path $WORK "jars.txt") -Force -ErrorAction SilentlyContinue
  $jars = @()
  Get-ChildItem $LIBS -Filter '*.jar' | ForEach-Object {
    Copy-Item $_.FullName (Join-Path $WORK ("dep_" + $_.Name)) -Force
    $jars += Join-Path $WORK ("dep_" + $_.Name)
  }
  $aarCount = 0
  Get-ChildItem $LIBS -Filter '*.aar' | ForEach-Object {
    $name = $_.BaseName
    $dest = Join-Path $WORK ("aar\" + $name)
    Remove-Item $dest -Recurse -Force -ErrorAction SilentlyContinue
    New-Item -ItemType Directory -Force -Path $dest | Out-Null
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [System.IO.Compression.ZipFile]::ExtractToDirectory($_.FullName, $dest)
    $cj = Join-Path $dest "classes.jar"
    if (Test-Path $cj) { $jars += $cj }
    Get-ChildItem $dest -Recurse -Filter '*.jar' | Where-Object { $_.Name -ne "classes.jar" } | ForEach-Object { $jars += $_.FullName }
    $aarCount++
  }
  $jars | Sort-Object -Unique | Out-File (Join-Path $WORK "jars.txt")
  $soCount = (Get-ChildItem (Join-Path $WORK "aar") -Recurse -Filter '*.so' -ErrorAction SilentlyContinue | Measure-Object).Count
  Write-Host "aars=$aarCount jars=$($jars.Count) nativeLibs=$soCount"
  if ($soCount -gt 0) { throw "native .so files present - manual merge needed" }
  Mark-Done "extract"
}

# ---------- stage: res ----------
if (($Stage -eq "all" -or $Stage -eq "res") -and -not (Stage-Done "res")) {
  Write-Host "=== res ==="
  $aapt2 = Get-Aapt2
  Remove-Item (Join-Path $WORK "compiled") -Recurse -Force -ErrorAction SilentlyContinue
  New-Item -ItemType Directory -Force -Path (Join-Path $WORK "compiled") | Out-Null
  $resDirs = @()
  $appRes = Join-Path $CLIENT "android\app\src\main\res"
  if (Test-Path $appRes) { $resDirs += @{ n = "app"; p = $appRes } }
  foreach ($lr in @(
    "node_modules\@capacitor\android\capacitor\src\main\res",
    "node_modules\@capacitor\app\android\src\main\res",
    "node_modules\@capacitor\local-notifications\android\src\main\res"
  )) {
    $lp = Join-Path $CLIENT $lr
    if (Test-Path $lp) { $resDirs += @{ n = ($lr -replace '[^A-Za-z0-9]', '_'); p = $lp } }
  }
  Get-ChildItem (Join-Path $WORK "aar") -Directory -ErrorAction SilentlyContinue | ForEach-Object {
    $r = Join-Path $_.FullName "res"
    if (Test-Path $r) { $resDirs += @{ n = $_.Name; p = $r } }
  }
  $flats = @()
  $i = 0
  foreach ($r in $resDirs) {
    $out = Join-Path $WORK ("compiled\res_" + $i + ".zip")
    & $aapt2 compile --dir $r.p -o $out
    if ($LASTEXITCODE -ne 0) { throw "aapt2 compile failed for $($r.p)" }
    $flats += $out
    $i++
  }
  $flats | Out-File (Join-Path $WORK "flats.txt")
  Write-Host "res dirs compiled: $($resDirs.Count)"

  Write-Host "=== link ==="
  $assets = Join-Path $CLIENT "android\app\src\main\assets"
  # aapt2 records asset entry names verbatim from the -A path: backslashes
  # end up INSIDE the APK (assets\public\...) where Android cannot read
  # them, yielding a blank app. Forward slashes only.
  $toFwd = { param($p) return ($p -replace "\\", "/") }
  $linkArgs = @(
    "link", "-o", (Join-Path $WORK "unsigned.apk"),
    "-I", $PLATFORM,
    "--manifest", $MANIFEST,
    "--min-sdk-version", "22", "--target-sdk-version", "34",
    "--version-code", "$VERCODE", "--version-name", $VERNAME,
    "--java", (Join-Path $WORK "gen-aapt"),
    "--output-text-symbols", (Join-Path $WORK "symbols.txt"),
    "-A", (& $toFwd $assets),
    "--auto-add-overlay"
  )
  foreach ($f in $flats) { $linkArgs += @("-R", $f) }
  # AAR assets merged too
  Get-ChildItem (Join-Path $WORK "aar") -Directory -ErrorAction SilentlyContinue | ForEach-Object {
    $ad = Join-Path $_.FullName "assets"
    if ((Test-Path $ad) -and ((Get-ChildItem $ad -Recurse -File -ErrorAction SilentlyContinue | Measure-Object).Count -gt 0)) {
      Write-Host "aar assets: $($_.Name)"
      $linkArgs += @("-A", (& $toFwd $ad))
    }
  }
  & $aapt2 @linkArgs
  if ($LASTEXITCODE -ne 0) { throw "aapt2 link failed" }
  # Normalize asset entry separators: aapt2 on Windows can record nested
  # asset paths with backslashes (assets\public\...), which Android cannot
  # resolve at runtime (blank app). Patch 0x5C -> 0x2F bytes ONLY inside
  # local/central filename fields (same-length substitution: CRCs, sizes,
  # methods and offsets all stay valid; no zip rewrite, no extra deps).
  $apkPath = Join-Path $WORK "unsigned.apk"
  $bytes = [System.IO.File]::ReadAllBytes($apkPath)
  function U16([byte[]]$b, [int]$o) { return [System.BitConverter]::ToUInt16($b, $o) }
  function U32([byte[]]$b, [int]$o) { return [System.BitConverter]::ToUInt32($b, $o) }
  $eocd = -1
  for ($i = $bytes.Length - 22; $i -ge 0 -and $i -ge $bytes.Length - 22 - 65557; $i--) {
    if ($bytes[$i] -eq 0x50 -and $bytes[$i+1] -eq 0x4B -and $bytes[$i+2] -eq 0x05 -and $bytes[$i+3] -eq 0x06) { $eocd = $i; break }
  }
  if ($eocd -lt 0) { throw "EOCD not found in unsigned.apk" }
  $cdOff = U32 $bytes ($eocd + 16); $cdCount = U16 $bytes ($eocd + 10)
  $nBack = 0; $p = [int]$cdOff
  for ($n = 0; $n -lt $cdCount; $n++) {
    if ((U32 $bytes $p) -ne 0x02014B50) { throw "central dir entry $n has bad signature" }
    $nameLen = U16 $bytes ($p + 28); $extraLen = U16 $bytes ($p + 30); $commentLen = U16 $bytes ($p + 32)
    $localOff = [int](U32 $bytes ($p + 42)); $nameAt = [int]($p + 46)
    for ($k = 0; $k -lt $nameLen; $k++) {
      if ($bytes[$nameAt + $k] -eq 0x5C) { $bytes[$nameAt + $k] = 0x2F; $nBack++ }
    }
    if ((U32 $bytes $localOff) -ne 0x04034B50) { throw "local header for entry $n has bad signature" }
    $lNameLen = U16 $bytes ($localOff + 26); $lNameAt = [int]($localOff + 30)
    if ($lNameLen -ne $nameLen) { throw "name length mismatch on entry $n" }
    for ($k = 0; $k -lt $lNameLen; $k++) {
      if ($bytes[$lNameAt + $k] -eq 0x5C) { $bytes[$lNameAt + $k] = 0x2F }
    }
    $p = [int]($nameAt + $nameLen + $extraLen + $commentLen)
  }
  [System.IO.File]::WriteAllBytes($apkPath, $bytes)
  Write-Host "zip-normalize: backslash bytes patched=$nBack"
  if ($env:FLOP_DEBUG_LINK) {
    & $JAR tf (Join-Path $WORK "unsigned.apk") 2>$null | Where-Object { $_ -match "^assets" } | Select-Object -First 3 | ForEach-Object { Write-Host "POSTLINK: $_" }
  }
  Mark-Done "res"
}

# ---------- stage: R ----------
if (($Stage -eq "all" -or $Stage -eq "r") -and -not (Stage-Done "r")) {
  Write-Host "=== R.java ==="
  $pkgs = @("com.flopram.app", "com.getcapacitor.android")
  Get-ChildItem (Join-Path $WORK "aar") -Directory -ErrorAction SilentlyContinue | ForEach-Object {
    $m = Join-Path $_.FullName "AndroidManifest.xml"
    if (Test-Path $m) {
      [xml]$x = Get-Content $m -Raw
      if ($x.manifest.package) { $pkgs += $x.manifest.package }
    }
  }
  # local plugin packages (manifests carry no package attr)
  $pkgs += @("com.capacitorjs.plugins.app", "com.capacitorjs.plugins.localnotifications")
  $pkgs = @($pkgs | Sort-Object -Unique)
  Write-Host "R packages: $($pkgs -join ', ')"

  # Parse aapt2 symbols.txt: single merged table shared by every package.
  $entries = @()  # @{kind,type,name,id,extra}
  foreach ($line in (Get-Content (Join-Path $WORK "symbols.txt"))) {
    if ($line -match '^(int)\s+(\S+)\s+(\S+)\s+(0x[0-9a-fA-F]+)\s*$') {
      $entries += [pscustomobject]@{ kind = "int"; type = $Matches[2]; name = $Matches[3]; id = $Matches[4] }
    } elseif ($line -match '^(int\[\])\s+styleable\s+(\S+)\s+\{(.*)\}\s*$') {
      $entries += [pscustomobject]@{ kind = "arr"; type = "styleable"; name = $Matches[2]; ids = $Matches[3] }
    } elseif ($line -match '^int\s+styleable\s+(\S+)_(\S+)\s+(\d+)\s*$') {
      # handled below via index map
    }
  }
  # styleable child indices
  $styleIdx = @{}
  foreach ($line in (Get-Content (Join-Path $WORK "symbols.txt"))) {
    if ($line -match '^int\s+styleable\s+(\S+)\s+(\d+)\s*$') {
      $styleIdx[$Matches[1]] = $Matches[2]
    }
  }
  $genRoot = Join-Path $WORK "gen"
  Remove-Item $genRoot -Recurse -Force -ErrorAction SilentlyContinue
  foreach ($pkg in $pkgs) {
    $dir = Join-Path $genRoot ($pkg.Replace(".", "\"))
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    $sb = New-Object System.Text.StringBuilder
    [void]$sb.AppendLine("package $pkg;")
    [void]$sb.AppendLine("public final class R {")
    $byType = $entries | Group-Object type
    foreach ($g in $byType) {
      [void]$sb.AppendLine("  public static final class $($g.Name) {")
      foreach ($e in $g.Group) {
        if ($e.kind -eq "int") {
          [void]$sb.AppendLine("    public static int $($e.name)=$($e.id);")
        } else {
          [void]$sb.AppendLine("    public static int[] $($e.name)={$($e.ids)};")
        }
      }
      # styleable child indices belong inside class styleable
      if ($g.Name -eq "styleable") {
        foreach ($k in $styleIdx.Keys) {
          [void]$sb.AppendLine("    public static int ${k}=$($styleIdx[$k]);")
        }
      }
      [void]$sb.AppendLine("  }")
    }
    [void]$sb.AppendLine("}")
    Set-Content (Join-Path $dir "R.java") $sb.ToString()
  }
  Write-Host "R.java written for $($pkgs.Count) packages"
  Mark-Done "r"
}

# ---------- stage: javac ----------
if (($Stage -eq "all" -or $Stage -eq "javac") -and -not (Stage-Done "javac")) {
  Write-Host "=== javac ==="
  $srcRoots = @(
    (Join-Path $CLIENT "android\app\src\main\java"),
    (Join-Path $CLIENT "node_modules\@capacitor\android\capacitor\src\main\java"),
    (Join-Path $CLIENT "node_modules\@capacitor\app\android\src\main\java"),
    (Join-Path $CLIENT "node_modules\@capacitor\local-notifications\android\src\main\java"),
    (Join-Path $WORK "gen")
  )
  $sources = @()
  foreach ($r in $srcRoots) {
    if (Test-Path $r) { $sources += (Get-ChildItem $r -Recurse -Filter '*.java' | ForEach-Object { $_.FullName }) }
  }
  Write-Host "java sources: $($sources.Count)"
  # android.jar FIRST on the classpath (like AGP) so android stubs shadow JDK classes.
  $cp = $PLATFORM + ";" + ((Get-Content (Join-Path $WORK "jars.txt")) -join ";")
  $outCls = Join-Path $WORK "classes"
  Remove-Item $outCls -Recurse -Force -ErrorAction SilentlyContinue
  New-Item -ItemType Directory -Force -Path $outCls | Out-Null
  $listFile = Join-Path $WORK "sources.txt"
  $sources | Out-File $listFile -Encoding ascii
  & $JAVAC -nowarn -cp $cp -d $outCls "@$listFile"
  if ($LASTEXITCODE -ne 0) { throw "javac failed" }
  Mark-Done "javac"
}

# ---------- stage: dex ----------
if (($Stage -eq "all" -or $Stage -eq "dex") -and -not (Stage-Done "dex")) {
  Write-Host "=== d8 ==="
  $d8 = Get-D8
  # d8 takes files, not directories: expand our classes dir + dep jars into an argfile.
  $argFile = Join-Path $WORK "d8inputs.txt"
  $inLines = @()
  Get-ChildItem (Join-Path $WORK "classes") -Recurse -Filter '*.class' | ForEach-Object { $inLines += $_.FullName }
  # kotlin-stdlib >= 1.8 already bundles the jdk7/jdk8 split artifacts —
  # keeping both yields duplicate classes at dex time.
  $inLines += Get-Content (Join-Path $WORK "jars.txt") | Where-Object { $_ -notmatch 'kotlin-stdlib-jdk[78]-' }
  $inLines | Out-File $argFile -Encoding ascii
  $inputs = @("@$argFile")
  $dexOut = Join-Path $WORK "dex"
  Remove-Item $dexOut -Recurse -Force -ErrorAction SilentlyContinue
  New-Item -ItemType Directory -Force -Path $dexOut | Out-Null
  & $d8 --min-api 22 --lib $PLATFORM --release --output $dexOut @inputs
  if ($LASTEXITCODE -ne 0) { throw "d8 failed" }
  Mark-Done "dex"
}

# ---------- stage: sign ----------
if (($Stage -eq "all" -or $Stage -eq "sign") -and -not (Stage-Done "sign")) {
  Write-Host "=== package + sign ==="
  $unsigned = Join-Path $WORK "unsigned.apk"
  $dexFiles = @(Get-ChildItem (Join-Path $WORK "dex") -Filter '*.dex')
  if ($dexFiles.Count -eq 0) { throw "no dex produced" }
  foreach ($dx in $dexFiles) {
    & $JAR uf $unsigned -C (Join-Path $WORK "dex") $dx.Name
    if ($LASTEXITCODE -ne 0) { throw "jar uf failed for $($dx.Name)" }
  }
  # Guard: Android cannot read zip entries containing backslashes (they
  # silently vanish at runtime — this once shipped a blank app).
  # NOTE: must use `jar tf` (raw names). .NET ZipArchiveEntry.FullName
  # normalizes "/" to "\" on read and would false-positive every build.
  $tfOut = & $JAR tf $unsigned 2>&1
  if ($LASTEXITCODE -ne 0) { throw "jar tf failed" }
  $bad = @($tfOut | Where-Object { $_ -match "\\" } | Select-Object -First 5)
  if ($bad.Count -gt 0) { throw ("backslash entries in APK: " + ($bad -join ", ")) }
  $zipalign = Join-Path $BT "zipalign.exe"
  $aligned = Join-Path $WORK "aligned.apk"
  & $zipalign -f 4 $unsigned $aligned
  if ($LASTEXITCODE -ne 0) { throw "zipalign failed" }
  $apksigner = Join-Path $BT "apksigner.bat"
  $final = Join-Path $WORK "Flopram-$VERNAME-android.apk"
  $ksPw = $env:KS_PW
  $keyPw = $env:KEY_PW
  if ([string]::IsNullOrWhiteSpace($ksPw) -or [string]::IsNullOrWhiteSpace($keyPw)) { throw "Set KS_PW and KEY_PW in the environment to sign a release APK." }
  if (-not (Test-Path -LiteralPath $KEYSTORE)) { throw "Release keystore not found: $KEYSTORE" }
  $keyAlias = if ($env:KEY_ALIAS) { $env:KEY_ALIAS } else { "flopram" }
  & $apksigner sign --ks $KEYSTORE --ks-pass "pass:$ksPw" --ks-key-alias $keyAlias --key-pass "pass:$keyPw" --out $final $aligned
  if ($LASTEXITCODE -ne 0) { throw "apksigner failed" }
  & $apksigner verify --print-certs $final
  if ($LASTEXITCODE -ne 0) { throw "verify failed" }
  $mb = [math]::Round((Get-Item $final).Length / 1MB, 1)
  Write-Host "SIGNED APK: $final ($mb MB)"
  Mark-Done "sign"
}
Write-Host "ALL STAGES DONE (or already done)"
exit 0
