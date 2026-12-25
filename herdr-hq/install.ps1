# Install or restore Agent HQ (Windows PowerShell 5.1+)
#   powershell -NoProfile -ExecutionPolicy Bypass -File herdr-hq\install.ps1             install (backs up first) and check
#   powershell -NoProfile -ExecutionPolicy Bypass -File herdr-hq\install.ps1 -Switch     install, then switch to the agent-hq layout
#   powershell -NoProfile -ExecutionPolicy Bypass -File herdr-hq\install.ps1 -Uninstall  move the agent-hq files to the backup folder (deletes nothing)
# Only touches files named agent-hq, never other layouts, mods, keys.json or settings.json.
# The app home is HERDR_APP_HOME (if set) or %USERPROFILE%\.config\herdr-app.
param([switch]$Switch, [switch]$Uninstall)
$ErrorActionPreference = 'Stop'

$src = $PSScriptRoot
$appHome = if ($env:HERDR_APP_HOME) { $env:HERDR_APP_HOME } else { Join-Path $env:USERPROFILE '.config\herdr-app' }
if (-not (Test-Path -LiteralPath $appHome)) { throw "Herdr settings folder not found: $appHome (start Herdr Desktop once)" }
$backup = Join-Path $env:USERPROFILE ("herdr-app-backups\agent-hq-{0}-{1}" -f (Get-Date -Format 'yyyyMMdd-HHmmss-fff'), $PID)
$herdr = (Get-Command herdr-app -ErrorAction SilentlyContinue).Source

$targets = @(
  @{ From = Join-Path $src 'layouts\agent-hq.json'; To = Join-Path $appHome 'layouts\agent-hq.json'; Optional = $false },
  @{ From = Join-Path $src 'layouts\agent-hq.png';  To = Join-Path $appHome 'layouts\agent-hq.png';  Optional = $true },
  @{ From = Join-Path $src 'mods\agent-hq';         To = Join-Path $appHome 'mods\agent-hq';         Optional = $false }
)

# herdr-app prints warnings to stderr; merge them through cmd so PowerShell 5.1 does not turn them into errors.
function Invoke-Herdr([string]$argLine) {
  $ErrorActionPreference = 'Continue'
  $out = cmd /c "`"$herdr`" $argLine 2>&1"
  [pscustomobject]@{ Code = $LASTEXITCODE; Text = ($out -join "`n") }
}
function Get-ShownLayout {
  if (-not $herdr) { return $null }
  $r = Invoke-Herdr 'status'
  try { return ($r.Text | ConvertFrom-Json).layout } catch { return $null }
}
function Switch-Layout([string]$name) {
  $null = Invoke-Herdr "do layout.switch --name $name"
  Start-Sleep -Milliseconds 800
  return (Get-ShownLayout) -eq $name
}
# Records only finished moves.
$changes = @()
function Save-Existing {
  foreach ($t in $targets) {
    if (Test-Path -LiteralPath $t.To) {
      New-Item -ItemType Directory -Force -Path $backup | Out-Null
      $dest = Join-Path $backup (Split-Path $t.To -Leaf)
      Move-Item -LiteralPath $t.To -Destination $dest
      $script:changes += @{ From = $dest; To = $t.To }
    }
  }
}
function Install-Target($target) {
  # Copy to a temporary folder, then move, so a failed copy never leaves a partial install.
  $stage = Join-Path (Split-Path $target.To -Parent) ('.agent-hq-stage-' + [guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Path $stage | Out-Null
  try {
    $item = Join-Path $stage (Split-Path $target.To -Leaf)
    Copy-Item -LiteralPath $target.From -Destination $item -Recurse
    if (Test-Path -LiteralPath $target.To) { throw "The destination already exists: $($target.To)" }
    Move-Item -LiteralPath $item -Destination $target.To
    $script:changes += @{ From = $null; To = $target.To }
  } finally {
    try { Remove-Item -LiteralPath $stage -Recurse -Force }
    catch { Write-Warning "Could not remove the temporary copy: $stage ($($_.Exception.Message))" }
  }
}
function Restore-Existing {
  $restored = $true
  for ($i = $script:changes.Count - 1; $i -ge 0; $i--) {
    $change = $script:changes[$i]
    try {
      if ($change.From) {
        if (Test-Path -LiteralPath $change.To) { throw "The place to restore to is in use: $($change.To)" }
        Move-Item -LiteralPath $change.From -Destination $change.To
      } elseif (Test-Path -LiteralPath $change.To) {
        Remove-Item -LiteralPath $change.To -Recurse -Force
      }
    } catch {
      $restored = $false
      Write-Warning "Restore failed: $($change.To) ($($_.Exception.Message)). Backup folder: $backup"
    }
  }
  if ($restored -and $script:changes.Count) { "Put the previous install back." }
}

if ($Uninstall) {
  if (-not ($targets | Where-Object { Test-Path -LiteralPath $_.To })) { "No agent-hq files are installed."; exit 0 }
  if ((Get-ShownLayout) -eq 'agent-hq') {
    if (-not (Switch-Layout 'main')) { throw "Could not switch to the main layout, so nothing was removed. Switch with ctrl-shift-l and run this again." }
    "Switched to the main layout."
  }
  try { Save-Existing }
  catch { Write-Warning "Backup before removal failed: $($_.Exception.Message)"; Restore-Existing; exit 1 }
  "Removed: the files were moved to $backup (nothing was deleted)."
  exit 0
}

foreach ($t in $targets) { if (-not $t.Optional -and -not (Test-Path -LiteralPath $t.From)) { throw "Source not found: $($t.From)" } }
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Write-Warning "node is not on PATH. Tasks and messages (.hc) will not be shown, only terminal state." }

# Check the source before touching the installed files.
if ($herdr) {
  $r = Invoke-Herdr "check `"$(Join-Path $src 'mods\agent-hq')`""
  $r.Text
  if ($r.Code -ne 0) { Write-Warning "Source check failed: nothing was installed."; exit 1 }
}

try { Save-Existing }
catch { Write-Warning "Backup before install failed: $($_.Exception.Message)"; Restore-Existing; exit 1 }
$moved = $changes.Count
try {
  foreach ($t in $targets) { if (Test-Path -LiteralPath $t.From) { Install-Target $t } }
} catch {
  Write-Warning "Copy failed: $($_.Exception.Message)"; Restore-Existing; exit 1
}
if ($moved) { "Previous install backed up to: $backup" }
"Installed: $appHome\layouts\agent-hq.json, $appHome\mods\agent-hq"

if (-not $herdr) { Write-Warning "herdr-app was not found, so the check and the switch were skipped."; exit 0 }
try {
  $r = Invoke-Herdr "check `"$(Join-Path $appHome 'mods\agent-hq')`""
  $err = Join-Path $appHome 'layouts\agent-hq.error'
  $invalidInstall = $r.Code -ne 0 -or (Test-Path -LiteralPath $err)
  if ($invalidInstall) {
    $r.Text; if (Test-Path -LiteralPath $err) { Get-Content -LiteralPath $err -Encoding UTF8 }
  }
} catch {
  Write-Warning "Check of the installed files failed: $($_.Exception.Message)"; Restore-Existing; exit 1
}
if ($invalidInstall) {
  Write-Warning "Check of the installed files failed."; Restore-Existing; exit 1
}
"Check passed."
if ($Switch) {
  if (Switch-Layout 'agent-hq') { "Switched to the agent-hq layout." }
  else { Write-Warning "Installed, but the layout switch could not be confirmed. Use ctrl-shift-l or herdr-app do layout.switch --name agent-hq"; exit 2 }
}
"Done. Go back: ctrl-shift-l (another layout) / emergency: ctrl-alt-shift-escape / remove: -Uninstall"
