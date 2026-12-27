<#
  LauraTV release tool.  One command after a build:

    .\tools\release.ps1 -App phone -Notes "Fixes and new features"
    .\tools\release.ps1 -App tv    -Notes "Keyboard fix"
    .\tools\release.ps1 -App admin
    .\tools\release.ps1 -Status            (read-only: shows what is live)
    .\tools\release.ps1 -App phone -DryRun (checks everything, changes nothing)

  What it does:  finds the new APK  ->  checks version and file name  ->  uploads it to the GitHub release
  (Hckexx/apk-release, tag "laura")  ->  adds the row in app_releases  ->  makes it the active one  ->  checks
  that the public download link and the live row are correct.

  Safety: your admin password is asked in this window each time and is never saved or printed.
  Only the public anon key is used. No service_role key is needed or allowed.
#>
param(
  [ValidateSet('phone', 'tv', 'admin')] [string]$App,
  [string]$Notes = '',
  [switch]$Mandatory,
  [switch]$NoActivate,
  [switch]$DryRun,
  [switch]$Status,
  [string]$Root = 'C:\Dev',
  [string]$Email = ''
)

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$ReleaseRepo = 'Hckexx/apk-release'
$ReleaseTag  = 'laura'

$Apps = @{
  phone = @{ Dir = Join-Path $Root 'laura-phone'; Platform = 'android'; Label = 'Phone app' }
  tv    = @{ Dir = Join-Path $Root 'laura-tv';    Platform = 'tv';      Label = 'TV app' }
  admin = @{ Dir = Join-Path $Root 'laura-admin'; Platform = $null;     Label = 'LauraAdmin' }
}

function Say($t, $c = 'Gray') { Write-Host $t -ForegroundColor $c }
function Fail($t) { Write-Host "STOP: $t" -ForegroundColor Red; exit 1 }

function Get-EnvVal([string[]]$Files, [string[]]$Names) {
  foreach ($f in $Files) {
    if (-not (Test-Path $f)) { continue }
    foreach ($line in Get-Content $f) {
      foreach ($n in $Names) {
        if ($line -match "^\s*$n\s*=\s*(.+?)\s*$") { return $Matches[1].Trim('"').Trim("'") }
      }
    }
  }
  return $null
}

# Public Supabase URL + anon key (the same ones the apps already contain).
$envFiles = @((Join-Path $Root 'laura-phone\.env'), (Join-Path $Root 'laura-tv\.env'), (Join-Path $Root 'laura-admin\.env'))
$SbUrl = Get-EnvVal $envFiles @('EXPO_PUBLIC_RELEASES_SUPABASE_URL', 'VITE_RELEASES_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_URL')
$SbKey = Get-EnvVal $envFiles @('EXPO_PUBLIC_RELEASES_SUPABASE_ANON_KEY', 'VITE_RELEASES_SUPABASE_ANON_KEY', 'EXPO_PUBLIC_SUPABASE_ANON_KEY')
if (-not $SbUrl -or -not $SbKey) { Fail "Could not find the Supabase URL and anon key in the .env files under $Root." }
$SbUrl = ([Uri]$SbUrl).GetLeftPart([UriPartial]::Authority)
function Test-SecretKey([string]$k) {
  if ($k -match '^sb_secret_') { return $true }
  $parts = $k -split '\.'
  if ($parts.Count -ne 3) { return $false }
  try {
    $p = $parts[1].Replace('-', '+').Replace('_', '/')
    while ($p.Length % 4 -ne 0) { $p += '=' }
    return ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($p)) -match 'service_role')
  } catch { return $false }
}
if (Test-SecretKey $SbKey) { Fail 'That key is a SECRET key. Never use it here. Put the anon/public key in the .env files.' }
$anon = @{ apikey = $SbKey; Authorization = "Bearer $SbKey" }

function Get-Local($name) {
  $a = $Apps[$name]; $dir = $a.Dir
  if (-not (Test-Path $dir)) { Fail "Folder not found: $dir" }
  $ver = $null; $code = $null
  if ($name -eq 'tv') {
    $ver = (Get-Content (Join-Path $dir 'package.json') -Raw | ConvertFrom-Json).version
    $m = Select-String -Path (Join-Path $dir 'scripts\build-apk.ps1') -Pattern '\$VersionCode\s*=\s*(\d+)' | Select-Object -First 1
    if ($m) { $code = [int]$m.Matches[0].Groups[1].Value }
  } else {
    $j = Get-Content (Join-Path $dir 'app.json') -Raw | ConvertFrom-Json
    $ver = $j.expo.version; $code = [int]$j.expo.android.versionCode
  }
  [pscustomobject]@{ Version = $ver; Code = $code }
}

function Get-Live {
  $rows = Invoke-RestMethod -Uri "$SbUrl/rest/v1/app_releases?select=platform,version_name,version_code,apk_path,is_active&is_active=eq.true" -Headers $anon
  return $rows
}

if ($Status) {
  Say 'Live now (app_releases, active rows):' 'Cyan'
  $live = Get-Live
  foreach ($k in 'phone', 'tv') {
    $l = Get-Local $k
    $row = $live | Where-Object { $_.platform -eq $Apps[$k].Platform } | Select-Object -First 1
    $liveText = if ($row) { "$($row.version_name) (build $($row.version_code))" } else { 'nothing active' }
    $flag = if ($row -and $row.version_code -eq $l.Code) { 'up to date' } else { 'DIFFERENT' }
    Write-Host ("{0,-10} repo {1} (build {2})   live {3}   -> {4}" -f $Apps[$k].Label, $l.Version, $l.Code, $liveText, $flag)
  }
  $l = Get-Local 'admin'; Write-Host ("{0,-10} repo {1} (build {2})   (not listed in app_releases)" -f 'LauraAdmin', $l.Version, $l.Code)
  exit 0
}

if (-not $App) { Fail 'Choose an app: -App phone | tv | admin   (or use -Status).' }
$cfg = $Apps[$App]
$local = Get-Local $App
if (-not $local.Version -or -not $local.Code) { Fail 'Could not read the version and build number from the repo.' }
Say "$($cfg.Label): version $($local.Version), build $($local.Code)" 'Cyan'

# 1) Git state: a release should come from code that is committed and pushed.
Push-Location $cfg.Dir
try {
  $dirty = git status --porcelain
  if ($dirty) { Say 'Warning: this folder has uncommitted changes:' 'Yellow'; $dirty | Select-Object -First 8 | ForEach-Object { Say "  $_" 'Yellow' } }
  git fetch --quiet 2>$null
  $behind = git rev-list --count 'HEAD..@{u}' 2>$null
  if ($behind -and [int]$behind -gt 0) { Say "Warning: $behind newer commit(s) exist on GitHub. Run git pull and rebuild first." 'Yellow' }
} finally { Pop-Location }

# 2) Find the APK that matches this exact version and build.
$apk = Get-ChildItem -Path $cfg.Dir -Recurse -Filter "*-vc$($local.Code)-release.apk" -ErrorAction SilentlyContinue |
  Where-Object { $_.FullName -notmatch 'node_modules' -and $_.Name -like "*$($local.Version)*" } |
  Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (-not $apk) { Fail "No APK for version $($local.Version) build $($local.Code) found under $($cfg.Dir). Build it first with .\scripts\build-apk.ps1." }
$isTvName = $apk.Name -match '-TV-'
if ($App -eq 'tv' -and -not $isTvName) { Fail "The TV app's file name must contain -TV-. Found: $($apk.Name)" }
if ($App -eq 'phone' -and $isTvName) { Fail "This is a TV file but you chose phone: $($apk.Name)" }
if ($apk.Length -lt 5MB) { Fail "The APK is only $([math]::Round($apk.Length/1MB,1)) MB. That looks like a broken build." }
$url = "https://github.com/$ReleaseRepo/releases/download/$ReleaseTag/$($apk.Name)"
Say ("APK: {0}  ({1} MB)" -f $apk.Name, [math]::Round($apk.Length / 1MB, 1))
Say "Link: $url"

if ($DryRun) { Say 'Dry run: nothing was uploaded or changed. Everything above looks fine.' 'Green'; exit 0 }

# 3) Upload to the GitHub release.
if (-not (Get-Command gh -ErrorAction SilentlyContinue)) { Fail 'GitHub CLI is missing. Install it with:  winget install GitHub.cli   then run:  gh auth login' }
gh auth status 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) { Fail 'Not signed in to GitHub. Run:  gh auth login' }
Say 'Uploading to GitHub ...' 'Cyan'
gh release upload $ReleaseTag $apk.FullName --repo $ReleaseRepo --clobber
if ($LASTEXITCODE -ne 0) { Fail 'Upload failed. Does the release tag "laura" exist in Hckexx/apk-release?' }

if (-not $cfg.Platform) {
  Say 'Uploaded. LauraAdmin is not listed in app_releases, so there is no database row to add.' 'Green'
  exit 0
}

# 4) Sign in as the owner (password is asked here, kept in memory only for this run).
if (-not $Email) { $Email = Read-Host 'LauraAdmin email' }
$sec = Read-Host 'LauraAdmin password' -AsSecureString
$pw = [Net.NetworkCredential]::new('', $sec).Password
try {
  $auth = Invoke-RestMethod -Method Post -Uri "$SbUrl/auth/v1/token?grant_type=password" -Headers @{ apikey = $SbKey } `
    -ContentType 'application/json' -Body (@{ email = $Email; password = $pw } | ConvertTo-Json)
} catch { Fail 'Sign-in failed. Check the email and password. (The APK is already uploaded.)' }
$pw = $null
$authH = @{ apikey = $SbKey; Authorization = "Bearer $($auth.access_token)"; 'Content-Type' = 'application/json'; Prefer = 'return=representation' }

# 5) Add the row (or reuse it if this build was already added), then make it active.
$existing = Invoke-RestMethod -Uri "$SbUrl/rest/v1/app_releases?select=id,is_active&platform=eq.$($cfg.Platform)&version_code=eq.$($local.Code)" -Headers $authH
if ($existing -and $existing.Count -gt 0) {
  $id = $existing[0].id
  Say "A row for build $($local.Code) already exists. Updating its link and notes." 'Yellow'
  $patch = @{ apk_path = $url; version_name = $local.Version }
  if ($Notes) { $patch.release_notes = $Notes }
  Invoke-RestMethod -Method Patch -Uri "$SbUrl/rest/v1/app_releases?id=eq.$id" -Headers $authH -Body ($patch | ConvertTo-Json) | Out-Null
} else {
  $body = @{ platform = $cfg.Platform; version_name = $local.Version; version_code = $local.Code; apk_path = $url; is_active = $false }
  if ($Notes) { $body.release_notes = $Notes }
  if ($Mandatory) { $body.is_mandatory = $true }
  $new = Invoke-RestMethod -Method Post -Uri "$SbUrl/rest/v1/app_releases" -Headers $authH -Body ($body | ConvertTo-Json)
  $id = @($new)[0].id
  Say 'Release row added.' 'Green'
}
if (-not $NoActivate) {
  Invoke-RestMethod -Method Post -Uri "$SbUrl/rest/v1/rpc/activate_release" -Headers $authH -Body (@{ p_id = $id } | ConvertTo-Json) | Out-Null
  Say 'Made it the active release.' 'Green'
} else { Say 'Left inactive (you used -NoActivate). Activate it in LauraAdmin when ready.' 'Yellow' }

# 6) Check the result from the outside, the way the apps and the website see it.
Say 'Checking ...' 'Cyan'
$live = Get-Live | Where-Object { $_.platform -eq $cfg.Platform } | Select-Object -First 1
if ($NoActivate) { Say 'Skipped the live check (not activated).' }
elseif ($live -and $live.version_code -eq $local.Code) { Say "Live row OK: $($live.version_name) build $($live.version_code)" 'Green' }
else { Say 'Warning: the live row does not show this build yet.' 'Yellow' }
try {
  $h = Invoke-WebRequest -Uri $url -Method Head -MaximumRedirection 5 -UseBasicParsing
  Say "Download link OK (HTTP $($h.StatusCode))." 'Green'
} catch { Say 'Warning: the download link did not answer yet. Try again in a minute.' 'Yellow' }
Say 'Done. Phones will see the update popup; the website download page shows the new version.' 'Green'
