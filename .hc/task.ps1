# Windows: [hc-task] 보내기·기다리기·보고 확인을 한 곳에서 처리한다. Claude(지시하는 쪽)가 쓴다. (macOS는 task.sh)
#   task.ps1 send  <대상> <작업ID> <지시문파일>   지시문 본문 파일에 머리줄과 '필수 마무리'를 붙여 보낸다
#   task.ps1 wait  <작업ID> [초]                  대상의 그 차례가 끝날 때까지 기다린 뒤 보고 파일을 확인한다 (기본 1800초)
#   task.ps1 nudge <작업ID>                       보고 없이 멈춘 대상에게 이어서 끝내고 보고하라고 다시 보낸다 (최대 2번)
# 실행: powershell -NoProfile -ExecutionPolicy Bypass -File .hc\task.ps1 <명령> ...
# wait 종료 코드: 0 보고 있음 / 2 보고 누락(차례는 끝남) / 3 시간 초과(아직 작업 중, 완료 아님)
#                 4 점검 필요(blocked·종료 등. 보고 파일이 있어도 대상이 blocked면 4) / 1 사용법·조회 오류
# send·nudge 종료 코드: 0 보냄(차례 시작 확인) / 5 미제출(Enter를 2번 더 눌러도 차례가 시작되지 않음) / 1 오류
#                      6 보내지 않음(담당 파일 범위 겹침, --fix-of 수정 한도 3회 초과, 단독 방식, 동시 위임 한도 등)
#   task.ps1 send ... --fix-of <이전ID>   같은 문제의 수정 재지시. 계열별 최대 3회(scope.mjs)
#   task.ps1 test|check|verify|release|claim|status ...   검사 실행·범위 검사·verified 기록 (.hc\scope.mjs, lead.md 3절)
#   task.ps1 prompts [list|validate|show <역할>]     에이전트별 프롬프트 목록·검증·미리보기 (.hc\prompts.mjs)
#   task.ps1 team                                    지금 적용되는 팀 운영 설정 (.hc\team.json)
#   task.ps1 doctor [--json]                         에이전트 팀 종합 헬스체크 (.hc\doctor.mjs)
# 보고 메시지(hc send)는 빠질 수 있으므로 완료 판단은 보고 파일(.hc\reports\<작업ID>.md)로 한다.
param([Parameter(ValueFromRemainingArguments = $true)][string[]]$A)

# Herdr 앱 밖(일반 PowerShell·CI)에서도 prompts / team / doctor 는 바로 실행할 수 있게 한다.
$EarlyCmd = if ($A -and $A.Count -ge 1) { $A[0] } else { '' }
if ($EarlyCmd -in 'prompts', 'team', 'doctor') {
  if (-not (Get-Command node -ErrorAction SilentlyContinue)) { [Console]::Error.WriteLine('경고: node 가 필요합니다'); exit 1 }
  $ScriptFile = Join-Path $PSScriptRoot "$EarlyCmd.mjs"
  $RestArgs = if ($A.Count -gt 1) { $A[1..($A.Count - 1)] } else { @() }
  & node $ScriptFile @RestArgs
  exit $LASTEXITCODE
}

. (Join-Path $PSScriptRoot 'hc.ps1')
$Me = $Script:Me; $Root = $Script:Root
$Tasks = Join-Path $Root '.hc\tasks'
$Reports = Join-Path $Root '.hc\reports'
New-Item -ItemType Directory -Force -Path $Tasks, $Reports | Out-Null
$Utf8 = New-Object System.Text.UTF8Encoding($false)

function Test-Id([string]$Id) { if ($Id -notmatch '^[A-Za-z0-9._-]+$') { Fail "작업ID는 영문·숫자·._- 만 쓸 수 있습니다: $Id" } }

# 받는 쪽(Windows의 Codex·agy) 셸은 PowerShell이므로 보고 명령은 작은따옴표로 감싼다.
function Get-Footer([string]$Id) {
  $Rp = Join-Path $Reports "$Id.md"
  return @"

[필수 마무리 — 차례를 끝내기 전 마지막 두 행동]
1) 보고 본문을 $Rp 파일에 UTF-8로 쓴다. 첫 줄은 [hc-report] id=$Id status=done|failed|blocked
   둘째 줄부터 '## 요약'을 10줄 이내로: 결론, 실제 문제(파일:줄), 검증 결과 한 줄. 지휘자는 보통 여기까지만 읽는다.
   그 아래 '## 상세'에 변경 파일 / 검증(실행한 명령과 결과, 미검증 항목 포함) / 남은 위험. 긴 로그·diff 전문은 붙이지 않고 경로만 적는다.
2) 셸에서 실행: hc send $Me '[hc-report] id=$Id status=<상태> 요약: <한 줄> 상세: .hc/reports/$Id.md'
   요약 한 줄에는 ; | & $ `` ' 기호와 실행한 명령을 쓰지 않는다(명령은 1)의 파일에만 적는다. 보고가 권한 확인에 걸리거나 셸에서 실행되지 않게 한다).
- 단계가 여러 개면 모든 단계를 끝낸 뒤 한 번만 보고한다. 단계 사이에서 차례를 끝내지 않는다.
- 끝까지 못 하면(막힘·실패·범위 밖·질문) 그 시점까지의 결과로 status=blocked 또는 failed 보고를 한다.
- 보고 없이 차례를 끝내지 않는다. 읽기 전용 지시에서도 2)는 실행한다. hc send 가 실패하면 1)의 파일은 그대로 두고 화면에 [hc-report] 전송 실패 라고 쓴다.
- 착수·진행 상황을 hc send 로 따로 알리지 않는다. 지시한 쪽에 보내는 메시지는 마지막 보고 한 번뿐이다.
"@
}

function Send-Msg([string]$Target, [string]$Text) {   # 보내고 turn 을 돌려준다
  $R = Invoke-Hc @('send', '--json', $Target, $Text)
  if ($R.Code -ne 0) { Fail "$Target 로 전송 실패: $($R.Err) $($R.Text)" }
  $Turn = Get-Field $R.Json 'turn'
  if ($null -eq $Turn) { return -1 } else { return [int]$Turn }
}

# P6: Codex 등은 hc send 의 붙여넣기 뒤 Enter를 놓칠 때가 있다(입력란에 본문만 남음).
# 보낸 뒤 상대가 차례를 시작했는지(working 또는 turn 증가) 확인하고, 아니면 hc keys 로 Enter를 다시 누른다.
function Confirm-Submitted([string]$Target, [int]$Before) {
  for ($Try = 0; $Try -le 2; $Try++) {
    $Until = (Get-Date).AddSeconds(6)
    while ((Get-Date) -lt $Until) {
      $D = Get-Terminal $Target
      if ($null -eq $D) { return $false }
      $S = "$(Get-Field $D 'status.state')"
      $Cur = Get-Field $D 'turn'; $Cur = if ($null -eq $Cur) { 0 } else { [int]$Cur }
      if ($S -eq 'working' -or $Cur -gt $Before) { return $true }
      if ($S -and $S -notin 'idle', 'done') { return $true }   # blocked 등은 wait 가 점검 필요로 알린다
      Start-Sleep -Milliseconds 700
    }
    if ($Try -lt 2) {
      # Enter 직전에 창을 다시 본다. 승인·신뢰·업데이트 창이면(또는 화면을 못 읽으면) 누르지 않고 미제출로 둔다.
      $Dlg = Find-Dialog $Target
      if ($Dlg) { [Console]::Error.WriteLine("알림: $Target 화면에 '$Dlg' 창이 있어 Enter를 누르지 않습니다."); return $false }
      [Console]::Error.WriteLine("알림: $Target 이(가) 지시를 시작하지 않아 Enter를 다시 누릅니다 ($($Try + 1)/2)")
      $null = Invoke-Hc @('keys', $Target, 'enter')
    }
  }
  return $false
}

function Read-Env([string]$Id) {
  $F = Join-Path $Tasks "$Id.env"
  if (-not (Test-Path -LiteralPath $F)) { Fail "보낸 기록이 없습니다: $Id" }
  $H = @{}
  foreach ($L in Get-Content -LiteralPath $F) { $i = $L.IndexOf('='); if ($i -gt 0) { $H[$L.Substring(0, $i)] = $L.Substring($i + 1) } }
  return $H
}
# PENDING=1: 보냈지만 제출(차례 시작)을 확인하지 못함. BEFORE는 보내기 직전 차례 번호로, 나중에 시작 여부를 판정한다.
function Write-Env([string]$Id, [string]$Target, [int]$Turn, [int]$Nudges, [int]$Pending = 0, [int]$Before = -1) {
  $Text = "TARGET=$Target`nTURN=$Turn`nNUDGES=$Nudges`n"
  if ($Pending) { $Text += "PENDING=1`nBEFORE=$Before`n" }
  [IO.File]::WriteAllText((Join-Path $Tasks "$Id.env"), $Text, $Utf8)
}
# 제출 미확인 기록을 다시 판정한다. 차례가 시작됐으면 기록을 확정하고(예약 sent 포함) $true.
function Resolve-Pending([string]$Id, [hashtable]$E) {
  if ($E['PENDING'] -ne '1') { return $true }
  $T = $E['TARGET']; $Before = [int]$E['BEFORE']
  $D = Get-Terminal $T
  if ($null -eq $D) { return $false }
  $Cur = Get-Field $D 'turn'; $Cur = if ($null -eq $Cur) { 0 } else { [int]$Cur }
  if ("$(Get-Field $D 'status.state')" -ne 'working' -and $Cur -le $Before) { return $false }
  Write-Env $Id $T ([int]$E['TURN']) ([int]$E['NUDGES'])
  if (Test-Path -LiteralPath (Join-Path $Tasks "$Id.scope.json")) {
    $null = Invoke-Node @((Join-Path $PSScriptRoot 'scope.mjs'), 'sent', $Id)
    if ($LASTEXITCODE -ne 0) { Write-Output '제출은 확인했지만 예약 확정에 실패했습니다. 기록과 화면을 확인하세요.'; exit $LASTEXITCODE }
  }
  $E.Remove('PENDING')
  return $true
}
# node 실행: stdout 줄을 돌려주고 stderr 는 그대로 화면에 낸다. $LASTEXITCODE 는 node 의 종료 코드.
# (PowerShell 5.1 은 Stop 모드에서 외부 프로그램의 stderr 를 오류로 바꿔 멈추므로 잠시 Continue 로 둔다.)
function Invoke-Node([string[]]$NArgs) {
  $Safe = @($NArgs | ForEach-Object { Protect-Arg $_ })
  $Prev = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
  try { $Raw = & node @Safe 2>&1 } finally { $ErrorActionPreference = $Prev }
  $Code = $LASTEXITCODE
  $Lines = @()
  foreach ($L in @($Raw)) { if ($L -is [System.Management.Automation.ErrorRecord]) { [Console]::Error.WriteLine("$L") } elseif ($null -ne $L) { $Lines += "$L" } }
  $global:LASTEXITCODE = $Code
  return $Lines
}
function Test-Report([string]$Rp) { (Test-Path -LiteralPath $Rp) -and (Get-Item -LiteralPath $Rp).Length -gt 0 }

# agy 작업이면 agy 로그에서 그 작업 구간의 명령 실행·승인 창·샌드박스 밖 실행 횟수를 세어 보여 준다(종료 코드와 무관). task.sh와 같은 규칙.
# Auto 모드는 샌드박스 밖 실행을 사람이 아니라 검토 에이전트가 승인할 수 있어서, 보고만으로는 우회 여부를 알 수 없다.
# 명령 판정마다 하나로 분류한다: 사람 승인 창 > 샌드박스 안 실행 > 둘 다 없음(승인 창 없이 샌드박스 밖). 로그 기반 추정, agy 1.5.14 기준.
# 구간: 이 작업의 [hc-task] 머리줄(nudge 포함)이 들어온 입력부터, 다른 [hc-task] 머리줄 입력 전까지.
function Show-AgyLogSummary([string]$Id, [string]$Target) {
  try {
    $D = Get-Terminal $Target
    if ($null -eq $D -or "$(Get-Field $D 'status.app')" -ne 'antigravity') { return }
    $Dir = if ($env:AGY_LOG_DIR) { $env:AGY_LOG_DIR } else { Join-Path $env:USERPROFILE '.gemini\antigravity-cli\log' }
    if (-not (Test-Path -LiteralPath $Dir -PathType Container)) { return }
    $Key = "[hc-task] id=$Id from="
    $Log = $null
    foreach ($F in @(Get-ChildItem -LiteralPath $Dir -Filter 'cli-*.log' | Where-Object { -not $_.PSIsContainer } | Sort-Object LastWriteTime -Descending)) {
      if (Select-String -LiteralPath $F.FullName -SimpleMatch -Pattern $Key -Quiet) { $Log = $F; break }
    }
    if ($null -eq $Log) { Write-Output "agy 로그: $Id 기록을 찾지 못했습니다 ($Dir)"; return }
    $Inside = $false; $Cmd = 0; $Sb = 0; $Ask = 0; $Out = 0; $Open = $false; $A = $false; $S = $false
    # agy가 쓰는 중인 로그도 읽도록 쓰기 공유를 허용해 연다.
    $Fs = New-Object IO.FileStream($Log.FullName, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::ReadWrite)
    $Rd = New-Object IO.StreamReader($Fs, [Text.Encoding]::UTF8)
    try {
      while ($null -ne ($L = $Rd.ReadLine())) {
        if ($L.Contains('HandleUserInput') -and $L.Contains('[hc-task] id=')) { $Inside = $L.Contains($Key) }
        if (-not $Inside) { continue }
        if ($L.Contains('Monitor agy_tool_safety FINISHED') -and $L -notmatch 'reason="(allowed_tool|unsupported_tool)') {
          if ($Open) { if ($A) { $Ask++ } elseif ($S) { $Sb++ } else { $Out++ } }
          $Cmd++; $Open = $true; $A = $false; $S = $false
        }
        if ($L.Contains('escapable binaries=')) { $S = $true }
        if ($L.Contains('Surfacing tool confirmation')) { $A = $true }
      }
    } finally { $Rd.Dispose() }
    if ($Open) { if ($A) { $Ask++ } elseif ($S) { $Sb++ } else { $Out++ } }
    Write-Output "agy 로그(추정): 명령 ${Cmd}회, 샌드박스 안 ${Sb}회, 사람 승인 창 ${Ask}회, 승인 창 없이 샌드박스 밖 실행 ${Out}회 — $($Log.FullName)"
    if ($Out -gt 0) { Write-Output '  ↳ 승인 창 없이 샌드박스 밖에서 실행된 명령은 allow 규칙에 맞았거나 Auto 검토 에이전트가 승인한 것입니다(사람 승인 창이 뜬 명령은 승인 창 수에만 셉니다). 필요하면 로그의 BypassSandbox 줄을 확인하세요.' }
  } catch {
    Write-Output "agy 로그 요약 실패: $($_.Exception.Message)"
  }
}

$Cmd = if ($A -and $A.Count -ge 1) { $A[0] } else { '' }
switch ($Cmd) {
  'send' {
    $FixOf = $null
    if ($A.Count -eq 6 -and $A[4] -eq '--fix-of') { $FixOf = $A[5]; Test-Id $FixOf }
    elseif ($A.Count -ne 4) { Fail '사용법: task.ps1 send <대상> <작업ID> <지시문파일> [--fix-of <이전작업ID>]' }
    $T = $A[1]; $Id = $A[2]; $BodyFile = $A[3]
    Test-Id $Id
    if ((Test-Path -LiteralPath (Join-Path $Tasks "$Id.env")) -or (Test-Path -LiteralPath (Join-Path $Reports "$Id.md"))) { Fail "이미 쓴 작업ID입니다: $Id (새 작업ID를 쓰세요)" }
    if (-not (Test-Path -LiteralPath $BodyFile)) { Fail "지시문 파일이 없습니다: $BodyFile" }
    $Body = [IO.File]::ReadAllText((Resolve-Path -LiteralPath $BodyFile).ProviderPath, [Text.Encoding]::UTF8).TrimEnd()
    if (-not $Body) { Fail '지시문 본문이 비었습니다' }
    $S = Get-State $T
    if ($S -eq 'working') { Fail "$T 작업 중입니다. 먼저 끝나기를 기다리세요" }
    if ($S -ne 'idle' -and $S -ne 'done') { Fail "$T 상태=$S. hc read $T --lines 60 으로 화면을 확인하세요" }
    $Dlg = Find-Dialog $T; if ($Dlg) { Fail "$T 화면에 '$Dlg' 창이 떠 있습니다. 보내면 본문이 창에 입력됩니다. 사용자가 직접 고른 뒤 다시 보내세요" }
    $TName = "$(Get-Field (Get-Terminal $T) 'name')"
    # 쓰기 범위 예약(겹침·수정 횟수 검사, 기준선 저장). 거부되면 보내지 않는다. 수정 재지시면 머리말을 붙인다.
    $Scope = Join-Path $PSScriptRoot 'scope.mjs'
    if (Get-Command node -ErrorAction SilentlyContinue) {
      $SArgs = @($Scope, 'start', $Id, $T, (Resolve-Path -LiteralPath $BodyFile).ProviderPath)
      if ($FixOf) { $SArgs += @('--fix-of', $FixOf) }
      if ($TName) { $SArgs += @('--name', $TName) }
      $Head = Invoke-Node $SArgs
      if ($LASTEXITCODE -ne 0) { Write-Output "보내지 않음(scope 거부, 코드 $LASTEXITCODE): 위 메시지를 확인하세요."; exit $LASTEXITCODE }
      if ($Head) { $Body = "$(@($Head) -join "`n")`n$Body" }
    } elseif ($FixOf) { Fail 'node 가 없어 --fix-of 수정 횟수 검사를 할 수 없습니다' }
    else { [Console]::Error.WriteLine('경고: node 없음. 쓰기 범위 검사 미적용으로 보냅니다.') }
    # 에이전트별 프롬프트(.hc\prompts\<역할>.md + project.md)를 먼저 읽게 한다. prompts.mjs가 없으면 정적 경로로 폴백한다.
    $PromptsScript = Join-Path $PSScriptRoot 'prompts.mjs'
    $PHead = $null
    if ((Test-Path -LiteralPath $PromptsScript) -and (Get-Command node -ErrorAction SilentlyContinue)) {
      $POut = Invoke-Node @($PromptsScript, 'header', "$T $TName")
      if ($LASTEXITCODE -eq 0 -and $POut) { $PHead = (@($POut) -join "`n").Trim() }
    }
    if ($PHead) {
      $Body = "$PHead`n$Body"
    } else {
      if ($T -match '-art(-.*)?$' -or $TName -match '-art(-.*)?$') { $Body = "[역할] 너는 이번 작업에서 이미지 생성 전용 art 에이전트다. .hc/AGENTS.md 1절의 art 금지를 따르고 이미지 파일만 만든다.`n$Body" }
      $CleanT = $T -replace '-t\d[\da-z]*(-\d+)?$', ''
      $CleanName = $TName -replace '-t\d[\da-z]*(-\d+)?$', ''
      $RoleKey = $null
      foreach ($K in 'art-codex', 'art-agy', 'codex', 'agy', 'qa') { if ($CleanT -like "*-$K" -or $CleanName -like "*-$K") { $RoleKey = $K; break } }
      if ($RoleKey) {
        $PromptFile = Join-Path $Root ".hc\prompts\$RoleKey.md"
        if (Test-Path -LiteralPath $PromptFile) { $Body = "[봇 지침] 시작 전에 $PromptFile 를 읽고 따른다(이 지시·.hc/AGENTS.md 와 다르면 그쪽이 우선).`n$Body" }
      }
    }
    # 브라우저 지시는 규칙 문서를 먼저 읽게 한다(.hc/AGENTS.md에는 요약만 있다).
    if ($Body -match '(?m)^\s*브라우저:\s*필요') { $Body = "[브라우저 검증] 시작 전에 $(Join-Path $Root '.hc\docs\browser-qa.md') 를 끝까지 읽고 그 규칙을 따른다.`n$Body" }
    $Msg = "[hc-task] id=$Id from=$Me`n$Body`n$(Get-Footer $Id)"
    [IO.File]::WriteAllText((Join-Path $Tasks "$Id.md"), $Msg, $Utf8)   # 원문 보관: 다시 보낼 때 상대가 다시 읽을 수 있게
    $Before = Get-Field (Get-Terminal $T) 'turn'; $Before = if ($null -eq $Before) { 0 } else { [int]$Before }
    # 보내기 전에 '미확인' 기록부터 남긴다. 전송 도중 끊겨도 같은 ID를 다시 쓰지 못하게.
    Write-Env $Id $T -1 0 1 $Before
    $Turn = Send-Msg $T $Msg
    Write-Env $Id $T $Turn 0 1 $Before
    if (-not (Confirm-Submitted $T $Before)) {
      Write-Output "미제출: $T 에 본문은 보냈지만 차례가 시작되지 않았습니다(기록 PENDING=1, 예약 확정 보류). hc read $T --lines 40 으로 입력란을 확인하세요. 시작된 뒤 task.ps1 wait $Id 가 기록을 확정합니다. 미실행이 확실하면 task.ps1 release $Id 미전송 후 새 ID로 보내세요."
      exit 5
    }
    # 제출이 확인된 뒤에만 기록과 예약을 확정한다(수정 재지시면 직전 예약도 이때 풀린다).
    if (-not (Resolve-Pending $Id (Read-Env $Id))) { Write-Output "보냄(제출 확정 보류, PENDING=1): $T id=$Id. task.ps1 wait $Id 가 확정하거나 4로 알립니다."; exit 0 }
    Write-Output "보냄: $T id=$Id (turn=$Turn). 기다리기: task.ps1 wait $Id"
    exit 0
  }
  'wait' {
    if ($A.Count -lt 2 -or $A.Count -gt 3) { Fail '사용법: task.ps1 wait <작업ID> [초]' }
    $Id = $A[1]; Test-Id $Id
    $Limit = if ($A.Count -eq 3) { [int]$A[2] } else { 1800 }
    $E = Read-Env $Id
    $T = $E['TARGET']; $Turn = if ($E['TURN']) { [int]$E['TURN'] } else { -1 }
    $Rp = Join-Path $Reports "$Id.md"
    if (-not (Resolve-Pending $Id $E)) {
      Write-Output "점검 필요: $Id 는 제출 미확인 기록(PENDING=1)입니다. hc read $T --lines 40 으로 입력란·창을 확인하세요. 시작되면 다시 wait, 미실행이 확실하면 task.ps1 release $Id 미전송 후 새 ID로 보내세요."
      exit 4
    }
    $Deadline = (Get-Date).AddSeconds($Limit)
    while ($true) {
      if (Test-Report $Rp) {
        # 보고 파일이 먼저 생겨도 그 차례가 끝날 때까지는 기다린다(마무리 중일 수 있음).
        if ((Get-State $T) -ne 'working') { break }
      }
      $D = Get-Terminal $T
      if ($null -eq $D) { Write-Output "점검 필요: $T 조회 실패(종료됐을 수 있음). hc ls --all 로 확인하세요"; exit 4 }
      $S = "$(Get-Field $D 'status.state')"; if (-not $S) { $S = '-' }
      $Cur = Get-Field $D 'turn'; $Cur = if ($null -eq $Cur) { 0 } else { [int]$Cur }
      # blocked 검사를 차례 종료 판정보다 먼저 한다. 승인 창에서 멈춘 것을 '보고 누락'으로 오판하지 않게.
      if ($S -notin 'working', 'idle', 'done') { Write-Output "점검 필요: $T 상태=$S (승인·신뢰 창일 수 있음). hc read $T --lines 60 으로 보고 사용자에게 알리세요"; Show-AgyLogSummary $Id $T; exit 4 }
      if ($S -ne 'working' -and $Cur -gt $Turn) { break }
      $Left = [int][Math]::Floor(($Deadline - (Get-Date)).TotalSeconds)
      if ($Left -le 0) { Write-Output "시간 초과: $T 아직 끝나지 않았습니다(완료 아님). 다시 task.ps1 wait $Id"; exit 3 }
      if ($S -eq 'working') { $null = Invoke-Hc @('wait', $T, '--json', '--timeout', "$([Math]::Min($Left, 300))") }
      else { Start-Sleep -Seconds 2 }   # 아직 지시를 받기 전(차례가 넘어가기 전)
    }
    if (Test-Report $Rp) {
      $First = "$(Get-Content -LiteralPath $Rp -TotalCount 1 -Encoding UTF8)".TrimStart([char]0xFEFF).Trim()
      if ($First -notmatch ('^\[hc-report\] id=' + [regex]::Escape($Id) + ' status=(done|failed|blocked)(\s|$)')) {
        Write-Output "점검 필요: $Rp 첫 줄이 보고 형식이 아니거나 ID가 다릅니다: $First"
        Write-Output "→ 상대가 아직 쓰는 중이거나 형식을 틀렸습니다. 파일을 열어 보고, 고쳐질 때까지 nudge 로 다시 보내지 마세요."
        exit 4
      }
      Write-Output "보고 있음: $First"
      Write-Output "파일: $Rp"
      # 요약만 보여 준다(둘째 줄부터 '## 상세' 전까지, 최대 12줄). 상세는 필요할 때만 파일을 연다.
      $Lines = @(Get-Content -LiteralPath $Rp -Encoding UTF8 | Select-Object -Skip 1)
      $Cut = [Array]::FindIndex([string[]]$Lines, [Predicate[string]]{ param($l) $l -match '^## 상세' })
      if ($Cut -ge 0) { $Lines = @($Lines | Select-Object -First $Cut) }
      $Lines | Select-Object -First 12 | ForEach-Object { Write-Output $_ }
      Show-AgyLogSummary $Id $T
      # P8: 보고 파일을 쓴 뒤 보고 명령 승인 창 등에서 멈춘 경우를 구분한다.
      $S = Get-State $T
      if ($S -notin 'idle', 'done') {
        Write-Output "점검 필요: 보고 파일은 있지만 $T 상태=$S (보고 명령 승인 창일 수 있음). hc read $T --lines 40 으로 보고 사용자에게 알리세요"
        exit 4
      }
      # 끝난 읽기 전용 작업은 예약을 닫는다. 실패해도 보고 수신은 유효하다.
      if (Test-Path -LiteralPath (Join-Path $Tasks "$Id.scope.json")) { Invoke-Node @((Join-Path $PSScriptRoot 'scope.mjs'), 'settle', $Id) | ForEach-Object { Write-Output $_ } }
      exit 0
    }
    Write-Output "보고 누락: $T 의 차례가 끝났지만 $Rp 가 없습니다. 화면 마지막 부분:"
    $R = Invoke-Hc @('read', $T, '--lines', '40')
    @($R.Text -split "`n" | Where-Object { $_.Trim() } | Select-Object -Last 15) | ForEach-Object { Write-Output $_ }
    Show-AgyLogSummary $Id $T
    Write-Output "→ 화면에 결과만 남기고 멈춘 것입니다. task.ps1 nudge $Id 로 이어서 끝내고 보고하라고 보내세요."
    exit 2
  }
  'nudge' {
    if ($A.Count -ne 2) { Fail '사용법: task.ps1 nudge <작업ID>' }
    $Id = $A[1]; Test-Id $Id
    $E = Read-Env $Id
    $T = $E['TARGET']; $N = if ($E['NUDGES']) { [int]$E['NUDGES'] } else { 0 }
    if (-not (Resolve-Pending $Id $E)) { Fail "$Id 는 제출 미확인 기록(PENDING=1)이라 다시 보내지 않습니다. hc read $T --lines 40 으로 확인하세요" }
    $Rp = Join-Path $Reports "$Id.md"
    if (Test-Report $Rp) { Fail "이미 보고 파일이 있습니다: $Rp" }
    if ($N -ge 2) { Fail "이미 2번 다시 보냈습니다. 화면을 확인하고 사용자에게 알리세요 (hc read $T --lines 100)" }
    $S = Get-State $T
    if ($S -ne 'idle' -and $S -ne 'done') { Fail "$T 상태=$S. 다시 보낼 수 없습니다" }
    $Dlg = Find-Dialog $T; if ($Dlg) { Fail "$T 화면에 '$Dlg' 창이 떠 있습니다. 보내면 본문이 창에 입력됩니다. 사용자가 직접 고른 뒤 다시 보내세요" }
    $Orig = Join-Path $Tasks "$Id.md"
    $Msg = "[hc-task] id=$Id from=$Me (이어서)`n이 작업의 보고 파일이 아직 없다. 원래 지시 원문은 $Orig 에 있다. 그 지시의 남은 단계가 있으면 이어서 끝까지 하고, 이미 끝났으면 바로 보고한다.`n$(Get-Footer $Id)"
    $Before = Get-Field (Get-Terminal $T) 'turn'; $Before = if ($null -eq $Before) { 0 } else { [int]$Before }
    $Turn = Send-Msg $T $Msg
    Write-Env $Id $T $Turn ($N + 1) 1 $Before
    if (-not (Confirm-Submitted $T $Before)) { Write-Output "미제출: $T 에 다시 보냈지만 차례가 시작되지 않았습니다(PENDING=1). hc read $T --lines 40 으로 확인하세요."; exit 5 }
    $null = Resolve-Pending $Id (Read-Env $Id)
    Write-Output "다시 보냄($($N + 1)/2): $T id=$Id. 기다리기: task.ps1 wait $Id"
    exit 0
  }
  { $_ -in 'test', 'check', 'verify', 'release', 'claim', 'status' } {
    # 범위 검사·검증 기록은 scope.mjs 하나가 맡는다(macOS task.sh 와 같은 구현).
    if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Fail 'node 가 필요합니다' }
    $Rest = if ($A.Count -gt 1) { $A[1..($A.Count - 1)] } else { @() }
    $Out = Invoke-Node (@((Join-Path $PSScriptRoot 'scope.mjs'), $Cmd) + $Rest)
    $Code = $LASTEXITCODE
    if ($Out) { $Out | ForEach-Object { Write-Output $_ } }
    exit $Code
  }
  default { Fail '사용법: task.ps1 send <대상> <작업ID> <지시문파일> [--fix-of <이전ID>] | wait <작업ID> [초] | nudge <작업ID> | test|check|verify|release|claim|status ... | prompts [list|validate|show <역할>] | team | doctor [--json]' }
}
