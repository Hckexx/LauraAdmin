<#
  LauraTV ship tool: one command from "code is ready" to "APK built, and released if you want".

    .\tools\ship.ps1 -App phone          (asks what to bump, builds, then asks: release now or keep?)
    .\tools\ship.ps1 -App tv -Bump minor
    .\tools\ship.ps1 -App phone -Bump keep -Notes "Faster search"
    .\tools\ship.ps1 -App phone -NoBuild (use the APK that is already built)
    .\tools\ship.ps1 -Status             (what is live, and what is kept for later)

  Steps:  git pull  ->  version bump (version name + build number, committed and pushed)  ->  build the APK
          ->  hand over to release.ps1, which asks ONCE: release to all users now, or keep in dist-apk for later.
  Nothing reaches users unless you answer y.  Your password is asked only when you release.
#>
param(
  [ValidateSet('phone', 'tv', 'admin')] [string]$App,
  [ValidateSet('ask', 'patch', 'minor', 'major', 'keep')] [string]$Bump = 'ask',
  [string]$Notes = '',
  [switch]$NoBuild,
  [switch]$Status,
  [string]$Root = 'C:\Dev'
)
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$release = Join-Path $here 'release.ps1'
function Say($t, $c = 'Gray') { Write-Host $t -ForegroundColor $c }
function Fail($t) { Write-Host "STOP: $t" -ForegroundColor Red; exit 1 }

if ($Status) { & $release -Status -Root $Root; exit 0 }
if (-not $App) { Fail 'Choose an app: -App phone | tv | admin   (or -Status).' }

$dirs = @{ phone = 'laura-phone'; tv = 'laura-tv'; admin = 'laura-admin' }
$dir = Join-Path $Root $dirs[$App]
if (-not (Test-Path $dir)) { Fail "Folder not found: $dir" }
$utf8 = New-Object System.Text.UTF8Encoding $false

function Read-Version {
  if ($App -eq 'tv') {
    $v = ([IO.File]::ReadAllText((Join-Path $dir 'package.json')) | ConvertFrom-Json).version
    $m = [regex]::Match([IO.File]::ReadAllText((Join-Path $dir 'scripts\build-apk.ps1')), '\$VersionCode\s*=\s*(\d+)')
    return [pscustomobject]@{ Version = $v; Code = [int]$m.Groups[1].Value }
  }
  $j = [IO.File]::ReadAllText((Join-Path $dir 'app.json')) | ConvertFrom-Json
  return [pscustomobject]@{ Version = $j.expo.version; Code = [int]$j.expo.android.versionCode }
}
function Replace-First([string]$file, [string]$pattern, [string]$replacement) {
  $t = [IO.File]::ReadAllText($file)
  $re = [regex]::new($pattern)
  if (-not $re.IsMatch($t)) { Fail "Could not find the version in $file" }
  [IO.File]::WriteAllText($file, $re.Replace($t, $replacement, 1), $utf8)
}

Push-Location $dir
try {
  # 1) Up to date with GitHub (fast-forward only, never overwrites your changes).
  Say "Updating $dir from GitHub ..." 'Cyan'
  git pull --ff-only
  if ($LASTEXITCODE -ne 0) { Fail 'git pull could not fast-forward. Resolve it first (git status).' }

  # 2) Version bump.
  $cur = Read-Version
  Say "Current: $($cur.Version) (build $($cur.Code))" 'Cyan'
  $parts = $cur.Version.Split('.') | ForEach-Object { [int]$_ }
  $next = @{
    patch = "$($parts[0]).$($parts[1]).$($parts[2] + 1)"
    minor = "$($parts[0]).$($parts[1] + 1).0"
    major = "$($parts[0] + 1).0.0"
  }
  $choice = $Bump
  if ($choice -eq 'ask') {
    Write-Host "  [p] patch  -> $($next.patch)   (small fixes)"
    Write-Host "  [m] minor  -> $($next.minor)   (new features)"
    Write-Host "  [M] major  -> $($next.major)"
    Write-Host "  [k] keep   -> $($cur.Version), build number stays $($cur.Code)  (version already bumped, e.g. by Claude)"
    $a = Read-Host 'Bump? (p/m/M/k, Enter = k)'
    $choice = switch -CaseSensitive ($a) { 'p' { 'patch' } 'm' { 'minor' } 'M' { 'major' } default { 'keep' } }
  }
  if ($choice -ne 'keep') {
    $newVer = $next[$choice]; $newCode = $cur.Code + 1
    if ($App -eq 'tv') {
      Replace-First (Join-Path $dir 'package.json') '("version"\s*:\s*")[^"]+(")' ('${1}' + $newVer + '${2}')
      Replace-First (Join-Path $dir 'scripts\build-apk.ps1') '(\$VersionCode\s*=\s*)\d+' ('${1}' + $newCode)
      $files = @('package.json', 'scripts/build-apk.ps1')
    } else {
      Replace-First (Join-Path $dir 'app.json') '("version"\s*:\s*")[^"]+(")' ('${1}' + $newVer + '${2}')
      Replace-First (Join-Path $dir 'app.json') '("versionCode"\s*:\s*)\d+' ('${1}' + $newCode)
      Replace-First (Join-Path $dir 'package.json') '("version"\s*:\s*")[^"]+(")' ('${1}' + $newVer + '${2}')
      $files = @('app.json', 'package.json')
    }
    Say "Bumped to $newVer (build $newCode)." 'Green'
    git add -- $files
    git commit -m "Version $newVer (build $newCode)" | Out-Null
    git push 2>&1 | Out-Null
    if ($LASTEXITCODE -ne 0) { Say 'Note: could not push the version commit to GitHub. The build still works. Push it later with: git push' 'Yellow' }
  }

  # 2b) The build needs the server settings in .env, or the app will not update, count users or report anything.
  $envNeeds = @{ phone = @('EXPO_PUBLIC_RELEASES_SUPABASE_URL', 'EXPO_PUBLIC_RELEASES_SUPABASE_ANON_KEY'); tv = @('VITE_RELEASES_SUPABASE_URL', 'VITE_RELEASES_SUPABASE_ANON_KEY'); admin = @('EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_ANON_KEY') }
  if (-not $NoBuild) {
    $envText = if (Test-Path (Join-Path $dir '.env')) { [IO.File]::ReadAllText((Join-Path $dir '.env')) } else { '' }
    foreach ($n in $envNeeds[$App]) {
      if ($envText -notmatch "(?m)^\s*$n\s*=\s*\S+") { Fail "$dir\.env is missing $n. Copy your .env there first, otherwise this build cannot talk to the server." }
    }
  }

  # 3) Build.
  if (-not $NoBuild) {
    Say 'Building the APK (this takes a few minutes) ...' 'Cyan'
    & (Join-Path $dir 'scripts\build-apk.ps1')
    if (-not $?) { Fail 'The build failed. Nothing was released.' }
  }
} finally { Pop-Location }

# 4) Release (this asks once: now, or keep in dist-apk).
$args2 = @{ App = $App; Root = $Root }
if ($Notes) { $args2.Notes = $Notes }
& $release @args2
