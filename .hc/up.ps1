# Windows용: Codex·agy 하위 터미널을 띄운다. Herdr 앱 안의 Claude 터미널에서 실행한다. (macOS는 up.sh)
# 사용법: powershell -NoProfile -ExecutionPolicy Bypass -File .hc\up.ps1 [--prefix | [--art codex|agy]... [--qa | --no-qa]]
# --art: 이미지 생성 전용 <접두사>-art-<codex|agy> 를 함께 띄우거나 검사한다(필요할 때만). 두 번 쓰면(--art codex --art agy) 둘 다 띄운다.
# QA: 독립 검증 전용 <접두사>-qa 를 Claude Code(--agent hc-qa, .hc\claude-qa-settings.json)로 기본으로 함께 띄우거나 검사한다. --no-qa면 빼고, --qa는 예전 호환용(기본과 같음).
# 이름: <접두사>-codex, <접두사>-agy. 기존 자식은 작업 폴더·역할·상태를 확인한다. 규칙은 up.sh와 같다.
param([Parameter(ValueFromRemainingArguments = $true)][string[]]$Rest)

# 프로젝트 접두사 18자(up.sh와 같은 규칙). 남는 게 없으면 project
$RootForPrefix = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).ProviderPath.TrimEnd('\')
$P = (Split-Path -Leaf $RootForPrefix).ToLowerInvariant() -replace '[^a-z0-9_-]', '-' -replace '-+', '-'
$P = $P.Trim('-')
if ($P.Length -gt 18) { $P = $P.Substring(0, 18) }
if ($P -eq '') { $P = 'project' }
if ($Rest -and $Rest.Count -eq 1 -and $Rest[0] -eq '--prefix') { Write-Output $P; exit 0 }

. (Join-Path $PSScriptRoot 'hc.ps1')
$Art = @(); $Qa = $true; $QaSeen = $false
$Usage = '사용법: up.ps1 [--prefix | [--art codex|agy]... [--qa | --no-qa]]'
for ($i = 0; $null -ne $Rest -and $i -lt $Rest.Count; $i++) {
  if ($Rest[$i] -cin '--qa', '--no-qa' -and -not $QaSeen) { $QaSeen = $true; $Qa = $Rest[$i] -ceq '--qa' }
  elseif ($Rest[$i] -ceq '--art' -and $i + 1 -lt $Rest.Count -and $Rest[$i + 1] -cin 'codex', 'agy' -and $Art -cnotcontains $Rest[$i + 1]) { $Art += $Rest[$i + 1]; $i++ }
  else { Fail $Usage }
}
# 슬롯: 이름 접미사(Role)와 에이전트 종류(Kind)
$Slots = @([pscustomobject]@{ Role = 'codex'; Kind = 'codex' }, [pscustomobject]@{ Role = 'agy'; Kind = 'agy' })
foreach ($K in $Art) { $Slots += [pscustomobject]@{ Role = "art-$K"; Kind = $K } }
if ($Qa) { $Slots += [pscustomobject]@{ Role = 'qa'; Kind = 'claude' } }

if (-not (Get-Command node -ErrorAction SilentlyContinue)) { [Console]::Error.WriteLine('경고: node 없음. 브라우저 QA(Playwright) 전에 설치하세요.') }
$Me = $Script:Me; $Root = $Script:Root
New-Item -ItemType Directory -Force -Path (Join-Path $Root '.hc\reports') | Out-Null

# 로컬 승인 값만 읽는다. 다른 줄은 실행·적용하지 않는다.
$CodexMode = 'sandbox'
$AgyMode = 'sandbox'
$LocalEnv = Join-Path $Root '.hc\local.env'
if (Test-Path -LiteralPath $LocalEnv) {
  $Seen = 0
  $AgySeen = 0
  foreach ($Line in Get-Content -LiteralPath $LocalEnv) {
    $Line = $Line.TrimEnd("`r")
    if ($Line.StartsWith('CODEX_MODE=')) {
      if ($Seen) { Fail '.hc\local.env의 CODEX_MODE 중복' }
      $Seen = 1
      $CodexMode = $Line.Substring('CODEX_MODE='.Length)
    }
    if ($Line.StartsWith('AGY_MODE=')) {
      if ($AgySeen) { Fail '.hc\local.env의 AGY_MODE 중복' }
      $AgySeen = 1
      $AgyMode = $Line.Substring('AGY_MODE='.Length)
    }
  }
}
if ($CodexMode -ne 'sandbox' -and $CodexMode -ne 'bypass') { Fail '.hc\local.env의 CODEX_MODE는 sandbox 또는 bypass여야 합니다.' }
if ($AgyMode -ne 'sandbox' -and $AgyMode -ne 'bypass') { Fail '.hc\local.env의 AGY_MODE는 sandbox 또는 bypass여야 합니다.' }

$R = Invoke-Hc @('ls', '--json')
if ($R.Code -ne 0 -or $null -eq $R.Json) { Fail "hc ls 조회 실패: $($R.Err)" }
$Terminals = @(Get-Field $R.Json 'terminals')

$Label = @()
$Where = Get-Field (Get-Terminal $Me) 'labels.where'
if ($Where) { $Label = @('--label', "where=$Where") }

# 충돌 회피 접미사가 붙은 이름도 다음 실행에서 재사용한다.
function Find-Mine([string]$Name) {
  $Stem = "$Name-$Me"
  @($Terminals | Where-Object {
      $N = "$(Get-Field $_ 'name')"
      "$(Get-Field $_ 'parent')" -eq $Me -and ($N -eq $Name -or $N -eq $Stem -or $N -match ('^' + [regex]::Escape($Stem) + '-[0-9]+$'))
    } | ForEach-Object { "$(Get-Field $_ 'address')" })
}
function Select-Name([string]$Base) {
  $Taken = @($Terminals | ForEach-Object { "$(Get-Field $_ 'name')" })
  $Name = $Base; $Index = 2
  if ($Taken -contains $Name) {
    $Name = "$Base-$Me"
    while ($Taken -contains $Name) { $Name = "$Base-$Me-$Index"; $Index++ }
  }
  if ($Name.Length -gt 32) { Fail "터미널 이름이 32자를 초과함: $Name" }
  return $Name
}

# 띄울 때의 실행 인자(hc가 기록한 argv)가 지금 설정의 권한 모드와 맞는지 본다. 틀리면 이유 문자열, 맞으면 $null.
# 예: 우회 모드로 띄운 Codex를 설정만 sandbox로 바꾼 뒤 재사용하는 경우를 막는다. up.sh와 같은 규칙.
function Test-LaunchArgs($D, [string]$Role, [string]$Model) {
  $Av = @(Get-Field $D 'argv' | ForEach-Object { "$_" })
  if ($Av.Count -eq 0) { return '실행 인자를 읽지 못함' }
  $Has = { param($X) $Av -ccontains $X }
  $Mi = [Array]::IndexOf($Av, '--model')
  $GotModel = if ($Mi -ge 0 -and $Mi + 1 -lt $Av.Count) { $Av[$Mi + 1] } else { '' }
  if ($GotModel -cne $Model) { return "모델이 .hc\team.json 과 다름: 실행 '$GotModel', 설정 '$Model' (빈 값은 CLI 기본값)" }
  switch ($Role) {
    'codex' {
      $Bypass = & $Has '--dangerously-bypass-approvals-and-sandbox'
      if ($CodexMode -eq 'bypass' -and -not $Bypass) { return 'CODEX_MODE=bypass인데 우회 인자 없이 떠 있음' }
      if ($CodexMode -ne 'bypass' -and ($Bypass -or -not (& $Has 'workspace-write'))) { return 'sandbox 설정인데 샌드박스 인자(-s workspace-write)로 떠 있지 않음' }
    }
    'agy' {
      $Bypass = & $Has '--dangerously-skip-permissions'
      if (($AgyMode -eq 'bypass') -ne [bool]$Bypass) { return "AGY_MODE=$AgyMode 와 실행 인자의 우회 여부가 다름" }
      if (-not (& $Has '--settings')) { return '허용 목록(--settings) 없이 떠 있음' }
    }
    'claude' {
      $i = [Array]::IndexOf($Av, '--settings')
      $Ai = [array]::IndexOf($Av, '--agent')
      $Want = [IO.Path]::GetFullPath((Join-Path $Root '.hc\claude-qa-settings.json'))
      $Got = if ($i -ge 0 -and $i + 1 -lt $Av.Count) { try { [IO.Path]::GetFullPath($Av[$i + 1]) } catch { '' } } else { '' }
      if ($Ai -lt 0 -or $Ai + 1 -ge $Av.Count -or $Av[$Ai + 1] -ne 'hc-qa' -or $Got -ine $Want) { return 'QA 에이전트(--agent hc-qa)·이 프로젝트의 QA 권한 파일(--settings)로 떠 있지 않음' }
      if ((& $Has '--dangerously-skip-permissions') -or (& $Has '--permission-mode')) { return 'QA가 권한 우회·모드 변경 인자로 떠 있음' }
    }
  }
  return $null
}
function Test-Terminal([string]$Target, [string]$Role, [string]$Reason, [string]$Model) {
  $D = Get-Terminal $Target
  if ($null -eq $D) { [Console]::Error.WriteLine("경고: $Target 조회 실패 ($Reason)"); return $false }
  $State = "$(Get-Field $D 'state')"
  $Status = "$(Get-Field $D 'status.state')"; if (-not $Status) { $Status = '-' }
  $App = "$(Get-Field $D 'status.app')"
  $Fg = "$(Get-Field $D 'foreground.name')"
  $CwdRaw = "$(Get-Field $D 'foreground.cwd')"
  if (-not $CwdRaw -and $Reason -ne '재사용') { $CwdRaw = "$(Get-Field $D 'cwd')" }
  $Cwd = Get-NormPath $CwdRaw
  $Summary = "state=$State cwd=$CwdRaw app=$App fg=$Fg status=$Status"
  $Hint = if ($Status -eq '-') { ' 신뢰·권한 창일 수 있음.' } else { '' }
  # agy는 status.app이 antigravity다. 앱 감지가 늦으면 foreground 이름(codex.exe 등)으로 본다.
  $Want = switch ($Role) { 'agy' { 'antigravity' } 'claude' { 'claude-code' } default { 'codex' } }
  # Windows의 npm 설치 Codex는 node.exe로 보이므로 argv에 codex 패키지·스크립트가 있는지도 본다.
  $Argv = (@(Get-Field $D 'foreground.argv') | ForEach-Object { "$_" }) -join ' '
  $FgRole = ($Fg -replace '\.(exe|cmd)$', '') -ieq $Role
  if ($Role -eq 'codex' -and $Argv -match '@openai[\\/]codex|[\\/]codex(\.js|\.exe)?(\s|$)') { $FgRole = $true }
  $RoleOk = ($App -eq $Want) -or (-not $App -and $FgRole)
  if ($State -ne 'live' -or -not $Cwd -or $Cwd -ine $Root -or -not $RoleOk) {
    [Console]::Error.WriteLine("경고: $Target 재사용·준비 조건 불일치 ($Reason; $Summary).$Hint hc read $Target --lines 60 으로 확인하세요.")
    return $false
  }
  $ArgErr = Test-LaunchArgs $D $Role $Model
  if ($ArgErr) {
    [Console]::Error.WriteLine("경고: $Target 실행 인자가 지금 설정과 다릅니다 ($Reason; $ArgErr). 자기가 띄운 터미널이면 작업이 없을 때 hc kill $Target 후 다시 실행하세요.")
    return $false
  }
  # 샌드박스 모드인데 첫 실행 권한 창 등에서 Full Access가 골라지면 인자(-s workspace-write)와 달리 제한 없이 돈다.
  # 화면 기록에서 Codex 이벤트 줄(• Permission selection requested: <값>)의 마지막 값이 정확히 Full Access이면 멈춘다.
  # 읽지 못하면 확인할 수 없으므로 멈춘다. 기록이 --lines 범위 밖으로 밀려나면 찾지 못한다(lead.md 5절). up.sh와 같은 규칙.
  if ($Role -eq 'codex' -and $CodexMode -eq 'sandbox') {
    $Scr = Invoke-Hc @('read', $Target, '--lines', '3000')
    if ($Scr.Code -ne 0) {
      [Console]::Error.WriteLine("경고: $Target 화면 기록을 읽지 못해 Full Access 여부를 확인할 수 없습니다 ($Reason). hc read $Target --lines 60 으로 확인하세요.")
      return $false
    }
    $Perm = $null
    foreach ($L in ($Scr.Text -split "`r?`n")) {
      if ($L -match '^\s*•\s+Permission selection requested: (.*\S)\s*$') { $Perm = $Matches[1] }
    }
    if ($Perm -ceq 'Full Access') {
      [Console]::Error.WriteLine("경고: $Target 은(는) Full Access로 바뀌어 있습니다 ($Reason). 샌드박스 인자와 달리 제한 없이 실행됩니다. 작업이 없으면 hc kill $Target 후 다시 실행하고, 권한 창에서는 Full Access를 고르지 마세요. 전역 %USERPROFILE%\.codex\config.toml 의 sandbox_mode 도 확인하세요.")
      return $false
    }
  }
  switch ($Status) {
    { $_ -in 'idle', 'done' } {
      $Dlg = Find-Dialog $Target
      if ($Dlg) {
        [Console]::Error.WriteLine("경고: $Target 화면에 '$Dlg' 창이 떠 있습니다 ($Reason). 상태는 $Status 지만 입력하면 창에 들어갑니다. 사용자가 그 터미널에서 직접 고른 뒤 다시 실행하세요.")
        return $false
      }
      return $true
    }
    'working' {
      if ($Reason -eq '재사용') { [Console]::Error.WriteLine("$Target 사용 중 ($Reason)"); return $true }
      [Console]::Error.WriteLine("경고: $Target 신규 기동 준비 미완료 ($Reason; $Summary). hc read $Target --lines 60 으로 확인하세요.")
      return $false
    }
    default {
      [Console]::Error.WriteLine("경고: $Target 점검 필요 ($Reason; $Summary).$Hint hc read $Target --lines 60 으로 확인하세요.")
      return $false
    }
  }
}

# 권한 파일이 커밋된 내용과 다르면 띄우지 않는다. 샌드박스 에이전트도 프로젝트 안 파일은 고칠 수 있어서,
# 몰래 넓힌 허용 목록이 다음 기동에 적용되는 것을 막는다. git 저장소가 아니거나 git이 없으면 검사하지 않는다.
$PermFiles = @('.hc/AGENTS.md', '.hc/claude-qa-settings.json', '.hc/agy-settings.mac.json', '.hc/agy-settings.win.json', '.hc/harness.json', '.hc/harness.mjs', '.hc/scope.mjs', '.hc/team.json', '.hc/team.mjs', '.hc/prompts.mjs', '.hc/doctor.mjs', '.hc/task.sh', '.hc/task.ps1', '.hc/hc.ps1', '.claude/agents', '.claude/skills')
if (Get-Command git -ErrorAction SilentlyContinue) {
  $Prev = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
  try {
    $null = & git -C $Root rev-parse --verify -q HEAD 2>$null
    if ($LASTEXITCODE -eq 0) {
      $Changed = @(@(& git -C $Root diff --name-only HEAD -- @PermFiles 2>$null) + @(& git -C $Root ls-files --others --exclude-standard -- @PermFiles 2>$null) | Where-Object { $_ })
      if ($Changed.Count -gt 0) { Fail "권한 파일이 커밋된 내용과 다릅니다: $($Changed -join ', '). 누가 왜 바꿨는지 git diff 로 확인하고, 맞으면 커밋한 뒤 다시 실행하세요." }
    }
  } finally { $ErrorActionPreference = $Prev }
}

# 역할별 모델(.hc\team.json). 지정이 없으면 빈 값 = CLI 기본값. art는 모델을 지정하지 않는다. up.sh와 같은 규칙. 권한 파일 검사 뒤에 실행한다(team.mjs 도 검사 대상).
$Models = @{}
if (Test-Path -LiteralPath (Join-Path $Root '.hc\team.json')) {
  if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Fail '.hc\team.json 을 읽으려면 node 가 필요합니다' }
  # 꺼 둔 에이전트는 띄우지도 검사하지도 않는다. 떠 있는 터미널은 그대로 둔다.
  $Off = @(& node (Join-Path $PSScriptRoot 'team.mjs') off)
  if ($LASTEXITCODE -ne 0) { Fail '.hc\team.json 을 확인하세요(node .hc\team.mjs)' }
  foreach ($Row in $Off) {
    $Role, $By = "$Row".Trim() -split ' '
    if (-not $Role) { continue }
    if ($Art -ccontains $Role) { Fail "$Role 는 운영 설정에서 꺼져 있어 --art $Role 를 쓸 수 없습니다" }
    $Kind = if ($Role -ceq 'qa') { 'claude' } else { $Role }
    $Slots = @($Slots | Where-Object { $_.Kind -cne $Kind })
    [Console]::Error.WriteLine("참고: $Role 는 운영 설정에서 꺼져 있어 띄우지 않습니다(대신: $By).")
  }
  foreach ($Slot in $Slots) {
    $Models[$Slot.Role] = "$(& node (Join-Path $PSScriptRoot 'team.mjs') model $Slot.Role)".Trim()
    if ($LASTEXITCODE -ne 0) { Fail '.hc\team.json 을 확인하세요(node .hc\team.mjs)' }
  }
}

$Programs = @{}
foreach ($Slot in $Slots) {
  $Programs[$Slot.Kind] = Resolve-Program $Slot.Kind
  if (-not $Programs[$Slot.Kind]) { Fail "필요한 명령 없음: $($Slot.Kind) (쓰지 않는 에이전트면 .hc\task.ps1 team set agents.<역할> <대신 맡을 담당> 으로 끄세요)" }
  if ($Slot.Role -cne 'qa') { continue }
  foreach ($F in '.claude\agents\hc-qa.md', '.hc\claude-qa-settings.json') {
    if (-not (Test-Path -LiteralPath (Join-Path $Root $F))) { Fail "QA 설정 파일 없음: $F" }
  }
}
$Codex = $Programs['codex']; $Agy = $Programs['agy']; $Claude = $Programs['claude']

# 기존 자식에 문제가 있으면 어느 역할도 새로 띄우지 않는다.
$Existing = @{}
foreach ($Slot in $Slots) {
  $Role = $Slot.Role
  $T = @(Find-Mine "$P-$Role")
  if ($T.Count -gt 1) { Fail "$Role 하위 터미널이 여러 개입니다 ($($T -join ' ')). 하나만 남기고 다시 실행하세요." }
  if ($T.Count -eq 1) {
    if (-not (Test-Terminal $T[0] $Slot.Kind '재사용' $Models[$Slot.Role])) { exit 1 }
  }
  $Existing[$Role] = if ($T.Count -eq 1) { $T[0] } else { '' }
}

$Started = @()
function Start-Child([string]$Role, [string]$Kind, [string[]]$Argv) {
  $N = Select-Name "$P-$Role"
  $Run = Invoke-Hc (@('run', '--bg', '--json', '--name', $N, '--cwd', $Root) + $Label + @('--') + $Argv)
  if ($Run.Code -ne 0) { Fail "$Role 기동 실패: $($Run.Err) $($Run.Text). 이번 실행에서 이미 띄운 터미널: $(if ($Script:Started) { $Script:Started.Name -join ' ' } else { '없음' })" }
  $Script:Started += [pscustomobject]@{ Name = $N; Role = $Kind; Model = "$($Models[$Role])" }
}

# 기본은 샌드박스. .hc\local.env 값이 bypass일 때만 우회한다. --no-daemon은 hc 터미널 안에서 Codex를 유지하기 위해 필요하다.
# 샌드박스에서도 보고(hc send)가 되도록 herdr-core 소켓이 있는 폴더를 쓰기 허용에 넣는다(소켓이 파일 경로일 때).
function Get-CodexArgv {
  $A = @($Codex, '--no-daemon')
  if ($CodexMode -eq 'bypass') {
    $A += '--dangerously-bypass-approvals-and-sandbox'
  } else {
    $A += @('-s', 'workspace-write', '-a', 'never', '-c', 'sandbox_workspace_write.network_access=true')
    $Sock = "$env:HC_TERMINAL_SOCKET"
    if ($Sock -and -not $Sock.StartsWith('\\.\pipe\')) {
      $SockDir = Split-Path -Parent $Sock
      if ($SockDir -and (Test-Path -LiteralPath $SockDir -PathType Container)) { $A += @('--add-dir', $SockDir) }
    }
  }
  return ,$A
}
# agy 허용 목록: 사용자 설정 폴더(%APPDATA%\hc-agents)의 파일이 있으면 그것을, 없으면 공개 기본값(좁은 목록)을 쓴다.
# 넓힌 목록은 에이전트가 쓸 수 없는 프로젝트 밖에만 둔다. 프로젝트 안 파일은 샌드박스 에이전트도 고칠 수 있다.
function Get-AgyArgv {
  $Settings = Join-Path $Root '.hc\agy-settings.win.json'
  $UserFile = Join-Path $env:APPDATA 'hc-agents\agy-settings.win.json'
  if ($env:APPDATA -and (Test-Path -LiteralPath $UserFile)) {
    $Text = [IO.File]::ReadAllText($UserFile)
    if ($Text -match 'command\(\*\)|regex:\.\*\)') {
      [Console]::Error.WriteLine("경고: $UserFile 에 전체 허용 항목(command(*) 등)이 있어 쓰지 않습니다. 기본 목록으로 띄웁니다.")
    } else {
      $Settings = $UserFile
      [Console]::Error.WriteLine("참고: agy 허용 목록으로 사용자 설정 $UserFile 를 씁니다.")
    }
  }
  # AGY_MODE=bypass(사용자 승인)이면 모든 도구 승인을 묻지 않는다. 이때 ask 목록도 적용되지 않는다.
  if ($AgyMode -eq 'bypass') { return ,@($Agy, '--settings', $Settings, '--dangerously-skip-permissions') }
  return ,@($Agy, '--settings', $Settings)
}

foreach ($Slot in $Slots) {
  if ($Existing[$Slot.Role]) { continue }
  # QA: 세션 전체를 hc-qa 에이전트로, 권한은 이 세션에만 좁은 규칙(.hc\claude-qa-settings.json, 우회 없음).
  $Argv = switch ($Slot.Kind) {
    'codex' { Get-CodexArgv }
    'claude' { ,@($Claude, '--agent', 'hc-qa', '--settings', (Join-Path $Root '.hc\claude-qa-settings.json')) }
    default { Get-AgyArgv }
  }
  if ($Models[$Slot.Role]) { $Argv = @($Argv) + @('--model', $Models[$Slot.Role]) }
  Start-Child $Slot.Role $Slot.Kind $Argv
}

# 메시지에 의한 조기 반환은 역할별 총 60초 안에서 다시 기다린다.
$FailAny = $false
foreach ($S in $Started) {
  $Deadline = (Get-Date).AddSeconds(60)
  $Reason = 'timeout'
  while ($true) {
    $Left = [int][Math]::Floor(($Deadline - (Get-Date)).TotalSeconds)
    if ($Left -le 0) { break }
    $W = Invoke-Hc @('wait', $S.Name, '--json', '--timeout', "$Left")
    if ($W.Code -ne 0) { [Console]::Error.WriteLine("경고: $($S.Name) 대기 명령 실패: $($W.Err)"); $Reason = 'wait_failed'; $FailAny = $true; break }
    $Reason = "$(Get-Field $W.Json 'reason')"
    if (-not $Reason) { [Console]::Error.WriteLine("경고: $($S.Name) 대기 결과에 reason 없음"); $Reason = 'invalid_wait_result'; $FailAny = $true; break }
    if ($Reason -ne 'message') { break }
    $Reason = 'timeout'
  }
  if (-not (Test-Terminal $S.Name $S.Role $Reason $S.Model)) { $FailAny = $true }
}

$R = Invoke-Hc @('ls', '--json')
foreach ($T in @(Get-Field $R.Json 'terminals')) {
  if ("$(Get-Field $T 'parent')" -eq $Me) {
    $St = Get-Field $T 'status'; if ($St -isnot [string]) { $St = Get-Field $St 'state' }; if (-not $St) { $St = '-' }
    Write-Output "$(Get-Field $T 'address') $(Get-Field $T 'name') $(Get-Field $T 'agent') $St"
  }
}
if ($FailAny) { exit 1 } else { exit 0 }
