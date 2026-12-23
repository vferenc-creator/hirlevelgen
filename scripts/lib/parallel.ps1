# Runs commands side by side for release.ps1 (dot-source it). Each task is its own process with its
# own log file. A task starts when the tasks it waits for (`After`) have passed and a place is
# free; the first failure stops everything else (whole process trees, only those started here)
# and shows the end of the failed log. Nothing is skipped or retried: a task passes only with
# exit code 0.

# A task: Cmd runs in Dir. After: names of tasks (or of a Group) that must have passed. Weight: the
# places it takes; 0 for a long task with a place of its own.
function New-Task([string] $Name, [string] $Dir, [string] $Cmd, [string[]] $After = @(), [int] $Weight = 1, [string] $Group = '') {
  [pscustomobject]@{ Name = $Name; Dir = $Dir; Cmd = $Cmd; After = $After; Weight = $Weight; Group = $Group; State = 'waiting'; Proc = $null; Log = ''; Started = $null; Seconds = 0.0 }
}

function Stop-Tasks([object[]] $Tasks) {
  foreach ($t in $Tasks | Where-Object State -eq 'running') {
    & taskkill /PID $t.Proc.Id /T /F *> $null
    $t.State = 'stopped'
  }
}

# Returns $true when every task passed. Places: how many ordinary tasks run at once.
function Invoke-Tasks([object[]] $Tasks, [int] $Places, [string] $LogDir) {
  New-Item -ItemType Directory -Force $LogDir | Out-Null
  $known = @($Tasks.Name) + @($Tasks.Group | Where-Object { $_ })
  foreach ($t in $Tasks) { foreach ($a in $t.After) { if ($known -notcontains $a) { throw "ismeretlen előfeltétel: $a ($($t.Name))" } } }
  $pwsh = (Get-Process -Id $PID).Path
  $begin = Get-Date
  $clock = { '{0,5:mm\:ss}' -f ((Get-Date) - $begin) }
  try {
    while ($true) {
      # finished?
      foreach ($t in $Tasks | Where-Object State -eq 'running') {
        if (-not $t.Proc.HasExited) { continue }
        $t.Seconds = ((Get-Date) - $t.Started).TotalSeconds
        if ($t.Proc.ExitCode -eq 0) {
          $t.State = 'passed'
          Write-Host ("  {0}  rendben  {1} ({2:N0} mp)" -f (& $clock), $t.Name, $t.Seconds) -ForegroundColor DarkGreen
          continue
        }
        $t.State = 'failed'
        Write-Host ("  {0}  HIBA     {1} (kilépési kód {2})" -f (& $clock), $t.Name, $t.Proc.ExitCode) -ForegroundColor Red
        Write-Host "`n--- $($t.Name), a napló vége ($($t.Log)):"
        Get-Content -LiteralPath $t.Log -Tail 60 -Encoding utf8 | Out-Host
        return $false
      }
      $open = @($Tasks | Where-Object State -in 'waiting', 'running')
      if (-not $open) { return $true }
      # start what may start, in the given order
      foreach ($t in $Tasks | Where-Object State -eq 'waiting') {
        $first = @($Tasks | Where-Object { $_.State -ne 'passed' -and ($t.After -contains $_.Name -or ($_.Group -and $t.After -contains $_.Group)) })
        if ($first) { continue }
        $used = ($Tasks | Where-Object State -eq 'running' | Measure-Object Weight -Sum).Sum
        if ($t.Weight -gt 0 -and $used + $t.Weight -gt $Places) { continue }
        $t.Log = Join-Path $LogDir (($t.Name -replace '[^\w.-]+', '_') + '.log')
        # the command's own exit code is the task's; every output goes to its log
        $script = "`$ErrorActionPreference = 'Stop'; `$PSNativeCommandUseErrorActionPreference = `$false; [Console]::OutputEncoding = [Text.Encoding]::UTF8; `$global:LASTEXITCODE = 0; & { $($t.Cmd) } *>&1 | Out-File -Encoding utf8 -LiteralPath '$($t.Log -replace "'", "''")'; exit `$LASTEXITCODE"
        $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($script))
        $info = [Diagnostics.ProcessStartInfo]::new($pwsh)
        foreach ($a in '-NoProfile', '-NonInteractive', '-EncodedCommand', $encoded) { $info.ArgumentList.Add($a) }
        $info.WorkingDirectory = $t.Dir
        $info.UseShellExecute = $false
        $info.CreateNoWindow = $true
        $t.Started = Get-Date
        $t.Proc = [Diagnostics.Process]::Start($info)
        $t.State = 'running'
        Write-Host ("  {0}  indul    {1}" -f (& $clock), $t.Name) -ForegroundColor DarkGray
      }
      if (-not ($Tasks | Where-Object State -eq 'running')) { throw 'körkörös előfeltételek' }
      Start-Sleep -Milliseconds 300
    }
  } finally { Stop-Tasks $Tasks } # a failure or Ctrl+C leaves nothing running
}
