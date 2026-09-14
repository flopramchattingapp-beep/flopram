# Resolves the Flopram Android release dependency closure via POM recursion
# (properties + parents + dependencyManagement, nearest-wins) and downloads
# every AAR/JAR into libs/. Idempotent — skips artifacts already on disk.
param(
  [string]$LibsDir = ""
)
if (-not $LibsDir) {
  $cache = $env:FLOPRAM_BUILD_DIR
  if (-not $cache) { $cache = Join-Path $env:LOCALAPPDATA "FlopramBuild\manual-apk" }
  $LibsDir = Join-Path $cache "libs"
}
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Net.Http

$REPOS = @(
  @{ id = "google"; url = "https://maven.google.com" },
  @{ id = "central"; url = "https://repo.maven.apache.org/maven2" }
)

$ROOTS = @(
  @{ g = "androidx.appcompat"; a = "appcompat"; v = "1.6.1" },
  @{ g = "androidx.core"; a = "core"; v = "1.12.0" },
  @{ g = "androidx.activity"; a = "activity"; v = "1.8.0" },
  @{ g = "androidx.fragment"; a = "fragment"; v = "1.6.2" },
  @{ g = "androidx.coordinatorlayout"; a = "coordinatorlayout"; v = "1.2.0" },
  @{ g = "androidx.webkit"; a = "webkit"; v = "1.9.0" },
  @{ g = "androidx.core"; a = "core-splashscreen"; v = "1.0.1" },
  @{ g = "org.apache.cordova"; a = "framework"; v = "10.1.1" },
  @{ g = "org.jetbrains.kotlin"; a = "kotlin-stdlib"; v = "1.9.10" },
  @{ g = "org.jetbrains"; a = "annotations"; v = "13.0" }
)

New-Item -ItemType Directory -Force -Path $LibsDir | Out-Null
$client = New-Object System.Net.Http.HttpClient
$client.Timeout = [System.Threading.Timeout]::InfiniteTimeSpan
$pomCache = @{}
$script:seen = @{}   # "g:a" -> version (nearest wins)
$script:artifacts = @()  # @{g,a,v,packaging,repo}

function Get-UrlBytes([string]$url, [string]$dest, [int]$retries = 2) {
  for ($i = 1; $i -le $retries; $i++) {
    try {
      $r = $client.GetAsync($url).Result
      if (-not $r.IsSuccessStatusCode) { throw "HTTP $($r.StatusCode)" }
      $s = $r.Content.ReadAsStreamAsync().Result
      $fs = [System.IO.File]::Open($dest, [System.IO.FileMode]::Create)
      try { $s.CopyTo($fs) } finally { $fs.Close(); $r.Dispose() }
      return $true
    } catch {
      Write-Host "  retry $i/$retries $url ($($_.Exception.Message))"
      Start-Sleep -Seconds 5
    }
  }
  return $false
}

function Resolve-Range([string]$g, [string]$a, [string]$range) {
  # Maven version range: [2.5.1] = exactly that version; [1.0,2.0) etc. = bounds.
  $r = $range.Trim()
  if ($r.IndexOf(",") -lt 0) {
    $exact = $r.TrimStart("[(").TrimEnd("])").Trim()
    if ($exact -ne "") { return $exact }
    return $null
  }
  $loInc = $r.StartsWith("["); $hiInc = $r.EndsWith("]")
  $inner = $r.TrimStart("[(").TrimEnd("])")
  $parts = $inner.Split(",", 2)
  $lo = $parts[0].Trim(); $hi = if ($parts.Count -gt 1) { $parts[1].Trim() } else { "" }
  $gp = $g.Replace(".", "/")
  foreach ($repo in $REPOS) {
    try {
      $md = New-Object System.Net.WebClient
      $xml = [xml]$md.DownloadString("$($repo.url)/$gp/$a/maven-metadata.xml")
    } catch { continue }
    $vers = @($xml.metadata.versioning.versions.version) | Where-Object { $_ }
    $cmp = {
      param($x, $y)
      $px = $x -split '[.\-]'; $py = $y -split '[.\-]'
      for ($i = 0; $i -lt [math]::Max($px.Count, $py.Count); $i++) {
        $a1 = if ($i -lt $px.Count) { $px[$i] } else { "0" }
        $b1 = if ($i -lt $py.Count) { $py[$i] } else { "0" }
        $n1 = 0; $n2 = 0
        if ([int]::TryParse($a1, [ref]$n1) -and [int]::TryParse($b1, [ref]$n2)) {
          if ($n1 -ne $n2) { return ($n1 - $n2) }
        } elseif ($a1 -ne $b1) { return [string]::Compare($a1, $b1) }
      }
      return 0
    }
    $best = $null
    foreach ($cand in $vers) {
      if ($cand -match "-") { continue } # skip snapshots/alphas for stability
      $okLo = (-not $lo) -or (& $cmp $cand $lo -gt 0) -or ($loInc -and (& $cmp $cand $lo) -eq 0)
      $okHi = (-not $hi) -or (& $cmp $cand $hi -lt 0) -or ($hiInc -and (& $cmp $cand $hi) -eq 0)
      if ($okLo -and $okHi -and ((-not $best) -or (& $cmp $cand $best) -gt 0)) { $best = $cand }
    }
    if ($best) { return $best }
  }
  return $null
}

function Find-Artifact([string]$g, [string]$a, [string]$v, [string]$ext) {
  $gp = $g.Replace(".", "/")
  foreach ($repo in $REPOS) {
    $url = "$($repo.url)/$gp/$a/$v/$a-$v.$ext"
    $tmp = Join-Path $env:TEMP ("dl_" + [guid]::NewGuid().ToString() + "." + $ext)
    if (Get-UrlBytes $url $tmp 2>$null) { return @{ url = $url; file = $tmp; repo = $repo.id } }
  }
  return $null
}

function Get-Pom([string]$g, [string]$a, [string]$v) {
  $key = "$g`:$a`:$v"
  if ($pomCache.ContainsKey($key)) { return $pomCache[$key] }
  $found = Find-Artifact $g $a $v "pom"
  if (-not $found) { $pomCache[$key] = $null; return $null }
  [xml]$xml = Get-Content $found.file -Raw
  Remove-Item $found.file -Force -ErrorAction SilentlyContinue
  $pomCache[$key] = @{ xml = $xml; repo = $found.repo }
  return $pomCache[$key]
}

function Merge-Props([xml]$xml, [hashtable]$acc) {
  if ($xml.project.properties) {
    foreach ($p in $xml.project.properties.ChildNodes) {
      if ($p.NodeType -eq [System.Xml.XmlNodeType]::Element -and -not $acc.ContainsKey($p.Name)) {
        $acc[$p.Name] = $p.InnerText
      }
    }
  }
}

function Resolve-Value([string]$text, [hashtable]$props) {
  $out = $text
  for ($i = 0; $i -lt 10; $i++) {
    if ($out -notmatch '\$\{([^}]+)\}') { break }
    $k = $Matches[1]
    if ($props.ContainsKey($k)) { $out = $out.Replace('${' + $k + '}', $props[$k]) }
    elseif ($k -eq "project.version") { break }
    else { break }
  }
  return $out
}

function Compare-Versions([string]$x, [string]$y) {
  $px = $x -split '[.\-]'; $py = $y -split '[.\-]'
  for ($i = 0; $i -lt [math]::Max($px.Count, $py.Count); $i++) {
    $a1 = if ($i -lt $px.Count) { $px[$i] } else { "0" }
    $b1 = if ($i -lt $py.Count) { $py[$i] } else { "0" }
    $n1 = 0; $n2 = 0
    if ([int]::TryParse($a1, [ref]$n1) -and [int]::TryParse($b1, [ref]$n2)) {
      if ($n1 -ne $n2) { return ($n1 - $n2) }
    } elseif ($a1 -ne $b1) { return [string]::Compare($a1, $b1) }
  }
  return 0
}

$script:doneChildren = @{}

function Visit([string]$g, [string]$a, [string]$v, [hashtable]$mgmt, [hashtable]$excl) {
  $key = "$g`:$a"
  if ($v -match '^[\[\(]') {
    $rv = Resolve-Range $g $a $v
    if ($rv) { Write-Host "  range $v -> $rv"; $v = $rv }
    else { Write-Host "  SKIP unresolvable range $g`:$a ($v)"; return }
  }
  if ($script:doneChildren.ContainsKey("$key`:$v")) { return }
  if ($script:seen.ContainsKey($key)) {
    $old = $script:seen[$key]
    if ($old -eq $v) {
      if ($script:doneChildren.ContainsKey("$key`:$v")) { return }
    } elseif ((Compare-Versions $v $old) -le 0) {
      return  # keep newer winner
    } else {
      Write-Host "  upgrade $key $old -> $v"
      $script:artifacts = @($script:artifacts | Where-Object { -not ($_.g -eq $g -and $_.a -eq $a) })
      $script:doneChildren.Remove("$key`:$old") | Out-Null
    }
  }
  $pom = Get-Pom $g $a $v
  if (-not $pom) { Write-Host "WARN no POM for $key`:$v"; return }
  $xml = $pom.xml
  # parent chain for props + management
  $props = @{}
  $node = $xml
  $chain = @()
  while ($node) { $chain += $node; $node = $null; break } # placeholder
  # collect ancestors via parent coordinates
  $parents = @()
  $px = $xml
  while ($px.project.parent -and $px.project.parent.groupId) {
    $pg = $px.project.parent.groupId; $pa = $px.project.parent.artifactId; $pv = $px.project.parent.version
    $pp = Get-Pom $pg $pa $pv
    if (-not $pp) { break }
    $parents += $pp.xml
    $px = $pp.xml
  }
  foreach ($pxml in ($parents + @($xml))) { Merge-Props $pxml $props }
  # dependencyManagement from ancestors (nearest first: self, then parents)
  $localMgmt = @{}
  foreach ($pxml in (@($xml) + $parents)) {
    if ($pxml.project.dependencyManagement) {
      foreach ($d in $pxml.project.dependencyManagement.dependencies.dependency) {
        $mk = "$($d.groupId):$($d.artifactId)"
        if (-not $localMgmt.ContainsKey($mk) -and -not $mgmt.ContainsKey($mk)) {
          $localMgmt[$mk] = Resolve-Value $d.version $props
        }
      }
    }
  }
  $mergedMgmt = @{} + $mgmt
  foreach ($k in $localMgmt.Keys) { if (-not $mergedMgmt.ContainsKey($k)) { $mergedMgmt[$k] = $localMgmt[$k] } }

  $packaging = if ($xml.project.packaging) { $xml.project.packaging } else { "jar" }
  $script:seen[$key] = $v
  $script:doneChildren["$key`:$v"] = $true
  if ($packaging -in @("aar", "jar")) {
    $script:artifacts += @{ g = $g; a = $a; v = $v; packaging = $packaging }
    Write-Host " + $g`:$a`:$v [$packaging]"
  }

  $deps = @()
  if ($xml.project.dependencies) { $deps = @($xml.project.dependencies.dependency) }
  foreach ($d in $deps) {
    $scope = if ($d.scope) { $d.scope } else { "compile" }
    if ($scope -notin @("compile", "runtime")) { continue }
    if ($d.optional -eq "true") { continue }
    $dg = $d.groupId; $da = $d.artifactId
    $dv = if ($d.version) { Resolve-Value $d.version $props } else { $mergedMgmt["$dg`:$da"] }
    if (-not $dv -or $dv -match '\$\{') { Write-Host "  SKIP unresolvable $dg`:$da ($dv)"; continue }
    $dtype = if ($d.type) { $d.type } else { "jar" }
    if ($dtype -notin @("jar", "aar")) { continue }
    $dexcl = @{}
    if ($d.exclusions) {
      foreach ($e in $d.exclusions.exclusion) { $dexcl["$($e.groupId):$($e.artifactId)"] = $true }
    }
    $skip = $false
    foreach ($ek in $dexcl.Keys) { if ($excl.ContainsKey($ek)) { $skip = $true } }
    if ($skip) { continue }
    $childExcl = @{} + $excl
    foreach ($ek in $dexcl.Keys) { $childExcl[$ek] = $true }
    $ckey = "$dg`:$da"
    if ($script:seen.ContainsKey($ckey)) { continue }
    Visit $dg $da $dv $mergedMgmt $childExcl
  }
}

foreach ($r in $ROOTS) { Visit $r.g $r.a $r.v @{} @{} }

Write-Host ""
Write-Host "Resolved $($script:artifacts.Count) artifacts. Downloading..."
$ok = 0; $fail = @()
foreach ($art in $script:artifacts) {
  $safe = "$($art.g).$($art.a)-$($art.v).$($art.packaging)" -replace "[^A-Za-z0-9_.-]", "_"
  $dest = Join-Path $LibsDir $safe
  if ((Test-Path $dest) -and (Get-Item $dest).Length -gt 10000) {
    Write-Host "  have $safe"
    $ok++
    continue
  }
  $gp = $art.g.Replace(".", "/")
  $done = $false
  foreach ($repo in $REPOS) {
    $url = "$($repo.url)/$gp/$($art.a)/$($art.v)/$($art.a)-$($art.v).$($art.packaging)"
    $tmp = Join-Path $env:TEMP ("dl_" + [guid]::NewGuid().ToString())
    if (Get-UrlBytes $url $tmp 5) {
      Move-Item $tmp $dest -Force
      $mb = [math]::Round((Get-Item $dest).Length / 1MB, 2)
      Write-Host "  got $safe ($mb MB)"
      $done = $true
      $ok++
      break
    }
  }
  if (-not $done) { $fail += "$($art.g):$($art.a):$($art.v).$($art.packaging)"; Write-Host "  FAIL $safe" }
}
Write-Host ""
Write-Host "OK=$ok FAIL=$($fail.Count)"
$fail | ForEach-Object { Write-Host "  missing: $_" }
$script:artifacts | ForEach-Object { "$($_.g):$($_.a):$($_.v):$($_.packaging)" } | Out-File (Join-Path $LibsDir "_artifacts.txt")

exit 0
