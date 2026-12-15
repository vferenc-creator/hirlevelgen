#Requires -Version 7.0
<#
.SYNOPSIS
  Helyi kiadás: minden teszt és fordítás ezen a gépen fut, a GitHubra csak a kód (push) és a kész
  kiadás (Release) kerül fel. GitHub Actions-perceket nem használ.

.DESCRIPTION
  Lépések: git-állapot ellenőrzése → verziószám beírása (main.go, build.sh, winres/winres.json) →
  go vet + go test → Windows-erőforrás (go-winres) → exe fordítása (dist\) → öntesztek (önteszt,
  élő cikktörzsek, ablak-teszt ékezetes mappából) → [közzététel] verzió-commit, szivárgás-ellenőrzés,
  push (main + címke), forráskód-zip (git archive), gh release create → elindult Actions-futások leállítása.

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
$goEnvBackup = @{ GOOS = $env:GOOS; GOARCH = $env:GOARCH; CGO_ENABLED = $env:CGO_ENABLED; GOGC = $env:GOGC }
function Restore-EnvVar([string]$name) {
    $v = $goEnvBackup[$name]
    if ($null -eq $v) { Remove-Item "env:$name" -ErrorAction SilentlyContinue } else { Set-Item "env:$name" $v }
}

try {
    Show-Step 'Verzió beírása'
    Set-InFile 'main.go' '(?m)^var version = "\d+\.\d+\.\d+"' "var version = `"$Version`"" 1
    Set-InFile 'build.sh' 'VERSION="\$\{1:-\d+\.\d+\.\d+\}"' "VERSION=`"`${1:-$Version}`"" 1
    Set-InFile 'winres/winres.json' '(?<=")\d+\.\d+\.\d+\.0(?=")' "$Version.0" 3
    Set-InFile 'winres/winres.json' '(?<=Version": ")\d+\.\d+\.\d+(?=")' $Version 2

    # --- 4. tesztek ---
    Show-Step 'go vet és egységtesztek'
    Invoke-Checked $Go @('vet', './...')
    Invoke-Checked $Go @('test', './...')

    # --- 5. fordítás ---
    Show-Step 'Windows-erőforrás és exe fordítása'
    Invoke-Checked $Winres @('make', '--in', 'winres/winres.json', '--out', 'rsrc',
        '--product-version', "$Version.0", '--file-version', "$Version.0")
    Remove-Item -Force (Join-Path $root 'rsrc_windows_386.syso') -ErrorAction SilentlyContinue
    New-Item -ItemType Directory -Force $dist | Out-Null
    $env:GOOS = 'windows'; $env:GOARCH = 'amd64'; $env:CGO_ENABLED = '0'
    Invoke-Checked $Go @('build', '-trimpath', '-ldflags', "-s -w -H windowsgui -X main.version=$Version", '-o', $exe, '.')
    foreach ($k in 'GOOS', 'GOARCH', 'CGO_ENABLED') { Restore-EnvVar $k }
    $vi = (Get-Item $exe).VersionInfo
    $pv = '{0}.{1}.{2}' -f $vi.ProductMajorPart, $vi.ProductMinorPart, $vi.ProductBuildPart
    $fv = '{0}.{1}.{2}' -f $vi.FileMajorPart, $vi.FileMinorPart, $vi.FileBuildPart
    if ($pv -ne $Version -or $fv -ne $Version) { throw "Az exe verziója nem egyezik: termék=$pv, fájl=$fv, várt=$Version" }
    Write-Host "Kész: $exe ($([math]::Round((Get-Item $exe).Length / 1MB, 1)) MB, verzió $pv)"

    # --- 6. öntesztek ---
    Remove-Item -Recurse -Force $work -ErrorAction SilentlyContinue
    New-Item -ItemType Directory -Force $work | Out-Null
    function Invoke-App([string]$name, [string[]]$appArgs, [string]$cfg, [int]$timeoutSec = 300,
                        [string]$exePath = $exe, [string]$workDir = $root, [int]$logLines = 12) {
        $p = Start-Process -FilePath $exePath -ArgumentList ($appArgs + @('-beallitasok', "`"$cfg`"")) -WorkingDirectory $workDir -PassThru
        $null = $p.Handle   # nélküle az ExitCode üres maradhat
        if (-not $p.WaitForExit($timeoutSec * 1000)) { $p.Kill(); throw "${name}: időtúllépés ($timeoutSec s)" }
        Get-Content (Join-Path $cfg 'naplo.txt') -ErrorAction SilentlyContinue | Select-Object -Last $logLines | ForEach-Object { Write-Host "   $_" }
        return $p.ExitCode
    }

    Show-Step 'Önteszt (minden beépített sablon, 21 partner, EML)'
    $rc = Invoke-App 'önteszt' @('-onteszt') (Join-Path $work 'cfg-onteszt')
    if ($rc -ne 0) { throw "önteszt hiba: $rc" }

    Show-Step 'Állapot-ellenőrzés PDF-be (a beépített Edge-dzsel, ablakos programként)'
    $pdf = Join-Path $work 'allapot-proba.pdf'
    $rc = Invoke-App 'pdf-teszt' @('-pdfteszt', $pdf) (Join-Path $work 'cfg-pdf') 300 -logLines 2
    if ($rc -ne 0 -or -not (Test-Path $pdf)) { throw "pdf-teszt hiba: $rc" }
    Write-Host "   PDF: $([math]::Round((Get-Item $pdf).Length / 1KB)) KB"

    if (-not $SkipLiveFeed) {
        Show-Step 'Élő cikktörzsek (energofish.hu) – hiba esetén csak figyelmeztet'
        foreach ($c in 'hu', 'at', 'cz', 'sk', 'en', 'ro', 'es') {
            $feed = "https://energofish.hu/listak/feeds/wholesale/termekadatok_$c.xml"
            try {
                $rc = Invoke-App "cikktörzs $c" @('-feedteszt', '-feed', $feed) (Join-Path $work "cfg-feed-$c") 600 -logLines 3
                if ($rc -ne 0) { Show-Warn "cikktörzs-teszt ($c): kilépési kód $rc" } else { Write-Host "   $c rendben" }
            } catch { Show-Warn "cikktörzs-teszt ($c): $_" }
        }
    }

    if ($env:WEBGALAMB_TOKEN_B2B_HU) {
        Show-Step 'Élő B2B HU partnertörzs (csak darabszám) – hiba esetén csak figyelmeztet'
        try {
            $rc = Invoke-App 'partnertörzs' @('-partnerteszt', 'B2B_HU') (Join-Path $work 'cfg-b2b') 300
            if ($rc -ne 0) { Show-Warn "partnertörzs-teszt: kilépési kód $rc" }
        } catch { Show-Warn "partnertörzs-teszt: $_" }
    }

    if (-not $SkipWindowTest) {
        Show-Step 'Ablak-teszt (WebView2) ékezetes mappából, normál és agresszív szemétgyűjtéssel'
        foreach ($gogc in '100', '1') {
            $dir = Join-Path $work "hírlevél próba $gogc\Program 1.3"
            New-Item -ItemType Directory -Force $dir | Out-Null
            Copy-Item $exe $dir
            $env:GOGC = $gogc
            try {
                $rc = Invoke-App "ablak-teszt GOGC=$gogc" @('-fustteszt') (Join-Path $work "cfg-ablak-$gogc") 120 `
                    -exePath (Join-Path $dir 'EnergofishHirlevel.exe') -workDir $dir -logLines 4
            } finally { Restore-EnvVar 'GOGC' }
            $extra = @(Get-ChildItem $dir -Directory)
            if ($extra.Count) { throw "GOGC=${gogc}: a program mappájában mappa keletkezett: $($extra.Name -join ', ')" }
            if ($rc -ne 0) { throw "GOGC=${gogc}: ablak-teszt hiba: $rc" }
            Write-Host "   GOGC=$gogc rendben, a program mappája tiszta"
        }
    }

    if (-not $SkipUITest) {
        Show-Step 'Felületi (UI) tesztek: a program végigkattintva, hamis külső szolgáltatásokkal'
        $node = Find-Tool 'C:\Github\programok\node22\node.exe' 'node'
        $uiOut = Join-Path $work 'uiteszt'
        & $node (Join-Path $root 'uitest\run.js') $exe $uiOut | Where-Object { $_ -match '^(HIBA|\s{5})|lépés,' } | ForEach-Object { "   $_" }
        if ($LASTEXITCODE -ne 0) { throw "UI-teszt hiba – részletek és képernyőképek: $uiOut" }
    }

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
    foreach ($k in @($goEnvBackup.Keys)) { Restore-EnvVar $k }
    if (-not $published) {
        foreach ($f in $versionFiles) { [IO.File]::WriteAllBytes((Join-Path $root $f), $backup[$f]) }
        Remove-Item -Force (Join-Path $root 'rsrc_windows_386.syso') -ErrorAction SilentlyContinue
    }
}
