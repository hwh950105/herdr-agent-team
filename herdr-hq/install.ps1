# Agent HQ 설치·복구 (Windows PowerShell 5.1+)
#   powershell -NoProfile -ExecutionPolicy Bypass -File herdr-hq\install.ps1             설치(덮어쓰기 전 백업) + 검사
#   powershell -NoProfile -ExecutionPolicy Bypass -File herdr-hq\install.ps1 -Switch     설치 후 agent-hq 레이아웃으로 전환
#   powershell -NoProfile -ExecutionPolicy Bypass -File herdr-hq\install.ps1 -Uninstall  agent-hq 파일을 백업 폴더로 옮김(삭제 없음)
# agent-hq 이름의 파일만 다룬다. 다른 레이아웃·mod·keys.json·settings.json은 건드리지 않는다.
# 앱 홈은 HERDR_APP_HOME(설정된 경우) 또는 %USERPROFILE%\.config\herdr-app.
param([switch]$Switch, [switch]$Uninstall)
$ErrorActionPreference = 'Stop'

$src = $PSScriptRoot
$appHome = if ($env:HERDR_APP_HOME) { $env:HERDR_APP_HOME } else { Join-Path $env:USERPROFILE '.config\herdr-app' }
if (-not (Test-Path -LiteralPath $appHome)) { throw "Herdr 설정 폴더가 없습니다: $appHome (Herdr Desktop을 한 번 실행하세요)" }
$backup = Join-Path $env:USERPROFILE ("herdr-app-backups\agent-hq-{0}-{1}" -f (Get-Date -Format 'yyyyMMdd-HHmmss-fff'), $PID)
$herdr = (Get-Command herdr-app -ErrorAction SilentlyContinue).Source

$targets = @(
  @{ From = Join-Path $src 'layouts\agent-hq.json'; To = Join-Path $appHome 'layouts\agent-hq.json'; Optional = $false },
  @{ From = Join-Path $src 'layouts\agent-hq.png';  To = Join-Path $appHome 'layouts\agent-hq.png';  Optional = $true },
  @{ From = Join-Path $src 'mods\agent-hq';         To = Join-Path $appHome 'mods\agent-hq';         Optional = $false }
)

# herdr-app의 경고는 stderr로 나온다: PowerShell 5.1이 오류로 바꾸지 않게 cmd로 합쳐 받는다.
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
# 이번 실행이 옮긴 파일만 되돌린다.
$moved = @()
function Save-Existing {
  foreach ($t in $targets) {
    if (Test-Path -LiteralPath $t.To) {
      New-Item -ItemType Directory -Force -Path $backup | Out-Null
      $dest = Join-Path $backup (Split-Path $t.To -Leaf)
      Move-Item -LiteralPath $t.To -Destination $dest
      $script:moved += @{ From = $dest; To = $t.To }
    }
  }
}
function Restore-Existing {
  foreach ($t in $targets) { if (Test-Path -LiteralPath $t.To) { Remove-Item -LiteralPath $t.To -Recurse -Force } }  # 이번 실행이 복사한 새 파일
  foreach ($m in $script:moved) { Move-Item -LiteralPath $m.From -Destination $m.To }
  "이전 설치본을 원래 자리로 되돌렸습니다."
}

if ($Uninstall) {
  if (-not ($targets | Where-Object { Test-Path -LiteralPath $_.To })) { "설치된 agent-hq 파일이 없습니다."; exit 0 }
  if ((Get-ShownLayout) -eq 'agent-hq') {
    if (-not (Switch-Layout 'main')) { throw "main 레이아웃으로 전환하지 못해 제거를 멈췄습니다(파일은 그대로). ctrl-shift-l로 바꾼 뒤 다시 실행하세요." }
    "화면을 main 레이아웃으로 바꿨습니다."
  }
  Save-Existing
  "제거함: 파일은 $backup 로 옮겼습니다(삭제하지 않음)."
  exit 0
}

foreach ($t in $targets) { if (-not $t.Optional -and -not (Test-Path -LiteralPath $t.From)) { throw "원본이 없습니다: $($t.From)" } }
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Write-Warning "node가 PATH에 없습니다. 작업·메시지 현황(.hc)은 표시되지 않고 터미널 상태만 보입니다." }

# 설치본을 건드리기 전에 원본부터 검사한다.
if ($herdr) {
  $r = Invoke-Herdr "check `"$(Join-Path $src 'mods\agent-hq')`""
  $r.Text
  if ($r.Code -ne 0) { Write-Warning "원본 검사 실패: 설치하지 않았습니다(기존 설치본 그대로)."; exit 1 }
}

Save-Existing
try {
  foreach ($t in $targets) { if (Test-Path -LiteralPath $t.From) { Copy-Item -LiteralPath $t.From -Destination $t.To -Recurse } }
} catch {
  Write-Warning "복사 실패: $($_.Exception.Message)"; Restore-Existing; exit 1
}
if ($moved.Count) { "이전 설치본 백업: $backup" }
"설치: $appHome\layouts\agent-hq.json, $appHome\mods\agent-hq"

if (-not $herdr) { Write-Warning "herdr-app 명령이 없어 검사·전환을 건너뜁니다."; exit 0 }
$r = Invoke-Herdr "check `"$(Join-Path $appHome 'mods\agent-hq')`""
$err = Join-Path $appHome 'layouts\agent-hq.error'
if ($r.Code -ne 0 -or (Test-Path -LiteralPath $err)) {
  $r.Text; if (Test-Path -LiteralPath $err) { Get-Content -LiteralPath $err -Encoding UTF8 }
  Write-Warning "설치본 검사 실패."; Restore-Existing; exit 1
}
"검사 통과."
if ($Switch) {
  if (Switch-Layout 'agent-hq') { "agent-hq 레이아웃으로 전환했습니다." }
  else { Write-Warning "설치는 끝났지만 레이아웃 전환을 확인하지 못했습니다. ctrl-shift-l 또는 herdr-app do layout.switch --name agent-hq"; exit 2 }
}
"완료. 되돌리기: ctrl-shift-l(다른 레이아웃) / 비상 복구: ctrl-alt-shift-escape / 제거: -Uninstall"
