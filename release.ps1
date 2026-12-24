#Requires -Version 7.0
<#
.SYNOPSIS
  Helyi kiadás: minden teszt és fordítás ezen a gépen fut, a GitHubra csak a kód (push) és a kész
  kiadás (Release) kerül fel. GitHub Actions-perceket nem használ.

.DESCRIPTION
  Lépések: git-állapot ellenőrzése → verziószám beírása → egymás mellett: go vet, egységtesztek, exe
  fordítása, önteszt, állapotjelentés PDF, ablak-teszt, élő cikktörzsek, felületi tesztek (az első hiba
  mindent megállít, a naplók: %TEMP%\hirlevelgen-kiadas-<verzió>\naplok) → [közzététel] verzió-commit,
  szivárgás-ellenőrzés, push (main + címke), forráskód-zip (git archive), gh release create → elindult
  Actions-futások leállítása.

.EXAMPLE
  ./release.ps1 -NoPublish        # próbafuttatás: minden elkészül, de semmi nem megy fel, a forrás visszaáll
.EXAMPLE
  ./release.ps1                   # következő verzió (legutóbbi kiadás + 1), közzététel előtt rákérdez
.EXAMPLE
  ./release.ps1 -Version 1.4.44 -Yes
#>
[CmdletBinding()]
param(
    # A kiadás száma (pl. 1.4.44). Üresen: a legutóbbi GitHub-kiadás utolsó száma + 1.
    [string]$Version,
    # Próbafuttatás: tesztek és exe elkészülnek, de nincs commit, push és kiadás; a verziófájlok visszaállnak.
    [switch]$NoPublish,
    # Közzététel rákérdezés nélkül.
    [switch]$Yes,
    # A WebView2 ablak-teszt kihagyása (ablakot nyit a képernyőn).
    [switch]$SkipWindowTest,
    # Az élő cikktörzs-tesztek (energofish.hu) kihagyása.
    [switch]$SkipLiveFeed,
    # A felületi (UI) tesztek kihagyása (uitest/, Playwright).
    [switch]$SkipUITest
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$root = $PSScriptRoot
Set-Location $root

# --- eszközök (a fejlesztői eszközök helye: C:\Github\programok\<eszköz>) ---
function Find-Tool([string]$preferred, [string]$name) {
    if (Test-Path $preferred) { return $preferred }
    $c = Get-Command $name -ErrorAction SilentlyContinue
    if ($c) { return $c.Source }
    throw "Nem találom: $name (várt hely: $preferred)"
}
$Go     = Find-Tool 'C:\Github\programok\go\bin\go.exe' 'go'
$Winres = Find-Tool 'C:\Github\programok\go-winres\go-winres.exe' 'go-winres'
$Git    = Find-Tool 'C:\Program Files\Git\cmd\git.exe' 'git'
$Gh     = if ($NoPublish) { $null } else { Find-Tool 'C:\Program Files\GitHub CLI\gh.exe' 'gh' }

function Show-Step([string]$msg) { Write-Host "`n== $msg ==" -ForegroundColor Cyan }
function Show-Warn([string]$msg) { Write-Host "[FIGYELEM] $msg" -ForegroundColor Yellow }
function Invoke-Checked([string]$exe, [string[]]$arguments) {
    & $exe @arguments
    if ($LASTEXITCODE -ne 0) { throw "Hiba ($LASTEXITCODE): $exe $($arguments -join ' ')" }
}
function Invoke-Git([string[]]$arguments) {
    $out = & $Git @arguments
    if ($LASTEXITCODE -ne 0) { throw "git $($arguments -join ' ') hiba ($LASTEXITCODE)" }
    return $out
}

# --- 1. git-állapot ---
Show-Step 'Git-állapot'
$branch = (Invoke-Git @('rev-parse', '--abbrev-ref', 'HEAD')).Trim()
$dirty = Invoke-Git @('status', '--porcelain')
if (-not $NoPublish) {
    if ($branch -ne 'main') { throw "Kiadás csak a main ágról készülhet (most: $branch)." }
    if ($dirty) { throw "A munkakönyvtár nem tiszta, előbb commitold a változásokat:`n$($dirty -join "`n")" }
    Invoke-Git @('fetch', 'origin', '--tags', '--quiet') | Out-Null
    & $Git merge-base --is-ancestor origin/main HEAD
    if ($LASTEXITCODE -ne 0) { throw 'Az origin/main olyan commitot tartalmaz, ami helyben nincs meg. Előbb húzd le (git pull --ff-only), majd futtasd újra.' }
} elseif ($dirty) {
    Show-Warn 'A munkakönyvtár nem tiszta – próbafuttatásnál ez rendben van.'
}
Write-Host "Ág: $branch, HEAD: $((Invoke-Git @('rev-parse', '--short', 'HEAD')).Trim())"

# --- 2. verziószám ---
Show-Step 'Verziószám'
if (-not $Version) {
    $tags = @()
    if ($Gh) {
        $tags = @(& $Gh release list --limit 50 --json tagName --jq '.[].tagName')
    }
    if (-not $tags) { $tags = @(Invoke-Git @('tag', '--list', 'v*')) }
    $last = $tags | Where-Object { $_ -match '^v\d+\.\d+\.\d+$' } |
        ForEach-Object { [version]$_.Substring(1) } | Sort-Object -Descending | Select-Object -First 1
    if (-not $last) { throw 'Nem találtam korábbi kiadást; add meg: -Version 1.4.N' }
    $Version = '{0}.{1}.{2}' -f $last.Major, $last.Minor, ($last.Build + 1)
    Write-Host "Legutóbbi kiadás: v$last"
}
if ($Version -notmatch '^\d+\.\d+\.\d+$') { throw "Hibás verziószám: $Version (alak: 1.4.44)" }
$tag = "v$Version"
if (-not $NoPublish) {
    if (& $Git ls-remote --tags origin "refs/tags/$tag") { throw "A $tag címke már létezik a GitHubon." }
    if (& $Git tag --list $tag) { throw "A $tag címke már létezik helyben." }
}
Write-Host "Kiadandó verzió: $Version"

# --- 3. verzió beírása a forrásba (próbafuttatás után visszaáll) ---
$versionFiles = @('main.go', 'build.sh', 'winres/winres.json', 'rsrc_windows_amd64.syso')
$backup = @{}
foreach ($f in $versionFiles) { $backup[$f] = [IO.File]::ReadAllBytes((Join-Path $root $f)) }
$utf8 = [Text.UTF8Encoding]::new($false)
function Set-InFile([string]$file, [string]$pattern, [string]$replacement, [int]$expected) {
    $path = Join-Path $root $file
    $text = [IO.File]::ReadAllText($path, $utf8)
    $n = ([regex]::Matches($text, $pattern)).Count
    if ($n -ne $expected) { throw "$file`: a verzió-minta $n helyen illeszkedik, $expected helyett" }
    [IO.File]::WriteAllText($path, [regex]::Replace($text, $pattern, $replacement), $utf8)
}

$work = Join-Path $env:TEMP "hirlevelgen-kiadas-$Version"
$dist = Join-Path $root 'dist'
$exe = Join-Path $dist 'EnergofishHirlevel.exe'
$published = $false
# a commit és a munkakönyvtár tartalma egy sorban: az ellenőrzések alatt nem változhat
function Get-TreeState {
    $files = & $Git -c core.quotepath=false ls-files --cached --others --exclude-standard | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf }
    $hash = ($files | & $Git hash-object --no-filters --stdin-paths) -join ''
    if ($LASTEXITCODE -ne 0) { throw 'a munkakönyvtár állapota nem olvasható' }
    return "$(& $Git rev-parse HEAD) $($files -join '|') $hash"
}

try {
    Show-Step 'Verzió beírása'
    Set-InFile 'main.go' '(?m)^var version = "\d+\.\d+\.\d+"' "var version = `"$Version`"" 1
    Set-InFile 'build.sh' 'VERSION="\$\{1:-\d+\.\d+\.\d+\}"' "VERSION=`"`${1:-$Version}`"" 1
    Set-InFile 'winres/winres.json' '(?<=")\d+\.\d+\.\d+\.0(?=")' "$Version.0" 3
    Set-InFile 'winres/winres.json' '(?<=Version": ")\d+\.\d+\.\d+(?=")' $Version 2

    Invoke-Checked $Winres @('make', '--in', 'winres/winres.json', '--out', 'rsrc',
        '--product-version', "$Version.0", '--file-version', "$Version.0")
    Remove-Item -Force (Join-Path $root 'rsrc_windows_386.syso') -ErrorAction SilentlyContinue
    New-Item -ItemType Directory -Force $dist | Out-Null
    Remove-Item -Force $exe -ErrorAction SilentlyContinue   # régi exe-t ne vizsgálhassunk
    Remove-Item -Recurse -Force $work -ErrorAction SilentlyContinue
    New-Item -ItemType Directory -Force $work | Out-Null
    $before = Get-TreeState

    # --- 4. fordítás és minden ellenőrzés egymás mellett; az első hiba mindent megállít ---
    Show-Step 'Fordítás és ellenőrzések (egymás mellett)'
    . (Join-Path $root 'scripts\lib\parallel.ps1')
    $q = { param($s) "'" + ($s -replace "'", "''") + "'" }
    $checkCmd = { param($rest) "& $(& $q (Join-Path $root 'scripts\kiadas-ellenorzes.ps1')) -Exe $(& $q $exe) -Work $(& $q $work) $rest" }
    $tasks = @(
        New-Task 'go vet' $root "& $(& $q $Go) vet ./..."
        New-Task 'egységtesztek' $root "& $(& $q $Go) test -timeout 2m ./..."
        New-Task 'fordítás' $root ("`$env:GOOS = 'windows'; `$env:GOARCH = 'amd64'; `$env:CGO_ENABLED = '0'; " +
            "& $(& $q $Go) build -trimpath -ldflags '-s -w -H windowsgui -X main.version=$Version' -o $(& $q $exe) .")
        New-Task 'önteszt' $root (& $checkCmd '-Check onteszt') @('fordítás')
        New-Task 'állapotjelentés PDF' $root (& $checkCmd '-Check pdf') @('fordítás')
    )
    # a két ablak-teszt ugyanazt a WebView2 adatmappát használja: egymás után
    if (-not $SkipWindowTest) {
        $tasks += New-Task 'ablak-teszt GOGC=100' $root (& $checkCmd '-Check ablak -Gogc 100') @('fordítás')
        $tasks += New-Task 'ablak-teszt GOGC=1' $root (& $checkCmd '-Check ablak -Gogc 1') @('ablak-teszt GOGC=100')
    }
    if (-not $SkipLiveFeed) {
        foreach ($c in 'hu', 'at', 'cz', 'sk', 'en', 'ro', 'es') {
            $tasks += New-Task "élő cikktörzs $c" $root (& $checkCmd "-Check feed -Country $c") @('fordítás')
        }
    }
    if ($env:WEBGALAMB_TOKEN_B2B_HU) {
        $tasks += New-Task 'élő B2B HU partnertörzs' $root (& $checkCmd '-Check partner') @('fordítás')
    }
    # a böngészős tesztek a nehéz (processzorigényes) feladatok után, hogy ne lassuljanak időtúllépésig
    if (-not $SkipUITest) {
        $node = Find-Tool 'C:\Github\programok\node22\node.exe' 'node'
        $tasks += New-Task 'felületi (UI) tesztek' $root (& $checkCmd "-Check ui -Node $(& $q $node)") @('go vet', 'egységtesztek', 'önteszt') 0
        # a két böngészős teszt egymás után
        $tasks += New-Task 'reszponzivitás (4 böngésző)' $root (& $checkCmd "-Check reszponziv -Node $(& $q $node)") @('felületi (UI) tesztek') 0
    }
    $logs = Join-Path $work 'naplok'
    # (a közös futtató nem szigorú módra készült)
    $passed = & { Set-StrictMode -Off; Invoke-Tasks $tasks 6 $logs }
    if (-not $passed) { throw "Az ellenőrzés hibát talált, nincs kiadás. Naplók: $logs" }
    Get-ChildItem $logs -Filter *.log | Get-Content -Encoding utf8 | Where-Object { $_ -match '^\[FIGYELEM\]|lépés,|nézet \(' } | ForEach-Object { Write-Host "   $_" }

    $vi = (Get-Item $exe).VersionInfo
    $pv = '{0}.{1}.{2}' -f $vi.ProductMajorPart, $vi.ProductMinorPart, $vi.ProductBuildPart
    $fv = '{0}.{1}.{2}' -f $vi.FileMajorPart, $vi.FileMinorPart, $vi.FileBuildPart
    if ($pv -ne $Version -or $fv -ne $Version) { throw "Az exe verziója nem egyezik: termék=$pv, fájl=$fv, várt=$Version" }
    if ((Get-TreeState) -ne $before) { throw 'A forrás megváltozott az ellenőrzések közben – nincs kiadás, futtasd újra.' }
    Write-Host "Kész: $exe ($([math]::Round((Get-Item $exe).Length / 1MB, 1)) MB, verzió $pv)"

    if ($NoPublish) {
        Show-Step 'Próbafuttatás vége'
        Write-Host "Minden teszt rendben. Az exe: $exe (a forrás verziófájljai visszaállnak, semmi nem ment fel)."
        return
    }

    # --- 7. közzététel ---
    Show-Step 'Közzététel'
    if (-not $Yes) {
        $answer = Read-Host "Commitolom a $Version verziót, pusholom a main-t és közzéteszem a $tag kiadást a GitHubon. Mehet? (i/n)"
        if ($answer -notin 'i', 'igen', 'y', 'yes') { throw 'Megszakítva, semmi nem ment fel.' }
    }

    Invoke-Git @('add', '--', 'main.go', 'build.sh', 'winres/winres.json', 'rsrc_windows_amd64.syso') | Out-Null
    & $Git diff --cached --quiet
    if ($LASTEXITCODE -ne 0) { Invoke-Git @('commit', '--quiet', '-m', "Kiadás $Version") | Out-Null }
    $published = $true   # innentől a forrás a commitban van, nem állítjuk vissza

    # szivárgás-ellenőrzés: tokenek és leiratkozó kódok nem mehetnek fel (CLAUDE.md 2. fejezet)
    $range = 'origin/main..HEAD'
    $leak = (& $Git diff $range) | Select-String -Pattern 'token=[0-9a-f]{8}|[?&]v=[0-9a-f]{8}|[?&]c=[0-9a-f]{8}'
    if ($leak) { throw "Gyanús token / leiratkozó kód a pusholandó változásokban, nem pusholok:`n$($leak -join "`n")" }

    Invoke-Git @('tag', '-a', $tag, '-m', "Energofish Partnerhírlevél-generátor $Version") | Out-Null
    Invoke-Checked $Git @('push', 'origin', 'main')
    Invoke-Checked $Git @('push', 'origin', $tag)
    $sha = (Invoke-Git @('rev-parse', 'HEAD')).Trim()

    $zip = Join-Path $dist "hirlevelgen-$Version-forraskod.zip"
    Invoke-Checked $Git @('archive', '--format=zip', "--prefix=hirlevelgen-$Version/", '-o', $zip, $tag)

    # kiadási jegyzet: a README „Változások” bekezdése ehhez a verzióhoz
    $readme = [IO.File]::ReadAllText((Join-Path $root 'README.md'), $utf8)
    $m = [regex]::Match($readme, "(?ms)^\*\*$([regex]::Escape($Version))\*\* – (.+?)(?=\r?\n\r?\n)")
    $changes = if ($m.Success) { $m.Groups[1].Value } else {
        Show-Warn "A README „Változások” részében nincs **$Version** bejegyzés."
        'Javítások és belső változások.'
    }
    $notes = @"
Letöltés: **EnergofishHirlevel.exe** (telepítés nélkül, dupla kattintással indul). A forráskód zip-ben is mellékelve.

**Változások ($Version):** $changes

Helyben fordítva és tesztelve (egységtesztek, önteszt, felületi tesztek, élő cikktörzsek, WebView2 ablak-teszt).
Commit: $sha
"@
    $notesFile = Join-Path $work 'kiadasi-jegyzet.md'
    [IO.File]::WriteAllText($notesFile, $notes, $utf8)
    Invoke-Checked $Gh @('release', 'create', $tag, '--verify-tag', '--title', "Energofish Partnerhírlevél-generátor $Version",
        '--notes-file', $notesFile, $exe, $zip)

    # nem kért Actions-futások leállítása (a workflow csak kézzel indul, ez csak biztonsági háló)
    Start-Sleep -Seconds 8
    $runs = & $Gh run list --limit 10 --json databaseId,headSha,status | ConvertFrom-Json
    foreach ($r in $runs | Where-Object { $_.headSha -eq $sha -and $_.status -ne 'completed' }) {
        Show-Warn "Elindult egy GitHub Actions-futás ($($r.databaseId)), leállítom."
        & $Gh run cancel $r.databaseId | Out-Null
    }

    Show-Step 'Kész'
    Write-Host "Kiadva: $tag – $(& $Gh release view $tag --json url --jq .url)"
}
finally {
    if (-not $published) {
        foreach ($f in $versionFiles) { [IO.File]::WriteAllBytes((Join-Path $root $f), $backup[$f]) }
        Remove-Item -Force (Join-Path $root 'rsrc_windows_386.syso') -ErrorAction SilentlyContinue
    }
}
