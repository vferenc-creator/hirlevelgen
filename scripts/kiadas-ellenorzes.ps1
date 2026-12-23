# A kiadás egy-egy ellenőrzése, külön folyamatban (a release.ps1 futtatja őket egymás mellett).
# Kilépési kód: 0 = rendben. Az élő külső adatok hibája csak figyelmeztet ([FIGYELEM] a naplóban).
param(
    [Parameter(Mandatory)][ValidateSet('onteszt', 'pdf', 'feed', 'partner', 'ablak', 'ui', 'reszponziv')][string]$Check,
    [Parameter(Mandatory)][string]$Exe,
    [Parameter(Mandatory)][string]$Work,
    [string]$Country,
    [string]$Gogc,
    [string]$Node
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$root = Split-Path $PSScriptRoot -Parent
trap { "HIBA: $_"; exit 1 }   # az ok a naplóba kerül, a kilépési kód állítja meg a kiadást

function Invoke-App([string[]]$appArgs, [string]$cfg, [int]$timeoutSec, [string]$exePath = $Exe, [string]$workDir = $root) {
    $p = Start-Process -FilePath $exePath -ArgumentList ($appArgs + @('-beallitasok', "`"$cfg`"")) -WorkingDirectory $workDir -PassThru
    $null = $p.Handle   # nélküle az ExitCode üres maradhat
    if (-not $p.WaitForExit($timeoutSec * 1000)) { $p.Kill($true); throw "időtúllépés ($timeoutSec s)" }
    Get-Content (Join-Path $cfg 'naplo.txt') -ErrorAction SilentlyContinue | Select-Object -Last 12 | ForEach-Object { Write-Host $_ }
    return $p.ExitCode
}

switch ($Check) {
    'onteszt' {
        $rc = Invoke-App @('-onteszt') (Join-Path $Work 'cfg-onteszt') 300
        if ($rc -ne 0) { throw "önteszt hiba: $rc" }
    }
    'pdf' {
        $pdf = Join-Path $Work 'allapot-proba.pdf'
        $rc = Invoke-App @('-pdfteszt', "`"$pdf`"") (Join-Path $Work 'cfg-pdf') 300
        if ($rc -ne 0 -or -not (Test-Path $pdf)) { throw "pdf-teszt hiba: $rc" }
    }
    'feed' {
        try {
            $rc = Invoke-App @('-feedteszt', '-feed', "https://energofish.hu/listak/feeds/wholesale/termekadatok_$Country.xml") (Join-Path $Work "cfg-feed-$Country") 600
            if ($rc -ne 0) { "[FIGYELEM] cikktörzs-teszt ($Country): kilépési kód $rc" }
        } catch { "[FIGYELEM] cikktörzs-teszt ($Country): $_" }
    }
    'partner' {
        try {
            $rc = Invoke-App @('-partnerteszt', 'B2B_HU') (Join-Path $Work 'cfg-b2b') 300
            if ($rc -ne 0) { "[FIGYELEM] partnertörzs-teszt: kilépési kód $rc" }
        } catch { "[FIGYELEM] partnertörzs-teszt: $_" }
    }
    'ablak' {
        # ékezetes mappából: a program mellett nem keletkezhet mappa (WebView2 adatmappa)
        $dir = Join-Path $Work "hírlevél próba $Gogc\Program 1.3"
        New-Item -ItemType Directory -Force $dir | Out-Null
        Copy-Item $Exe $dir
        $env:GOGC = $Gogc
        $rc = Invoke-App @('-fustteszt') (Join-Path $Work "cfg-ablak-$Gogc") 120 (Join-Path $dir (Split-Path $Exe -Leaf)) $dir
        $extra = @(Get-ChildItem $dir -Directory)
        if ($extra.Count) { throw "GOGC=${Gogc}: a program mappájában mappa keletkezett: $($extra.Name -join ', ')" }
        if ($rc -ne 0) { throw "GOGC=${Gogc}: ablak-teszt hiba: $rc" }
    }
    'reszponziv' {
        & $Node (Join-Path $root 'uitest\reszponziv.js') $Exe (Join-Path $Work 'reszponziv')
        if ($LASTEXITCODE -ne 0) { throw "reszponzivitás-hiba – részletek: $(Join-Path $Work 'reszponziv')" }
    }
    'ui' {
        $env:UITESZT_PARHUZAM = '8'   # a nehéz feladatok ekkor már lefutottak, mind a 8 csoport mehet egyszerre
        & $Node (Join-Path $root 'uitest\run.js') $Exe (Join-Path $Work 'uiteszt')
        if ($LASTEXITCODE -ne 0) { throw "UI-teszt hiba – részletek és képernyőképek: $(Join-Path $Work 'uiteszt')" }
    }
}
exit 0
