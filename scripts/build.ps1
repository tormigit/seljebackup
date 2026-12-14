# Builds dist/seljebackup-<version>.zip for WordPress.org / manual upload.
# Uses Windows' bsdtar so the zip has forward-slash paths (PowerShell 5's Compress-Archive
# writes backslashes, which breaks unzipping on Linux servers).

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$slug = 'seljebackup'

$main = Get-Content (Join-Path $root "$slug.php") -Raw
if ($main -notmatch 'Version:\s*([0-9.]+)') { throw 'Version not found in plugin header' }
$version = $Matches[1]

$dist = Join-Path $root 'dist'
$stage = Join-Path $dist $slug
if (Test-Path $stage) { Remove-Item -Recurse -Force $stage }
New-Item -ItemType Directory -Force $stage | Out-Null

# languages/ is left out on purpose: translations are uploaded to translate.wordpress.org,
# and WordPress installs them as language packs.
$include = @('seljebackup.php', 'uninstall.php', 'readme.txt', 'LICENSE.txt', 'includes', 'templates', 'assets')
foreach ($item in $include) {
    $src = Join-Path $root $item
    if (Test-Path $src) { Copy-Item -Recurse -Force $src $stage }
}

$zip = Join-Path $dist "$slug-$version.zip"
if (Test-Path $zip) { Remove-Item -Force $zip }
& "$env:SystemRoot\System32\tar.exe" -a -c -f $zip -C $dist $slug
if ($LASTEXITCODE -ne 0) { throw 'tar failed' }

Write-Host "Built $zip"
