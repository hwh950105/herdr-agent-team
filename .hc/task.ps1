# Windows: .hc\task.mjs 를 부른다. 사용법과 종료 코드는 그 파일의 머리말에 있다.
# 실행: powershell -NoProfile -ExecutionPolicy Bypass -File .hc\task.ps1 ...
param([Parameter(ValueFromRemainingArguments = $true)][string[]]$A)
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { [Console]::Error.WriteLine('경고: node 가 필요합니다'); exit 1 }
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch {}
# Windows PowerShell 5.1(과 7.2 이하)은 외부 프로그램 인자 속 큰따옴표를 이스케이프하지 않으므로 Windows 명령줄 규칙으로 직접 바꾼다.
$Passing = Get-Variable -Name PSNativeCommandArgumentPassing -ValueOnly -ErrorAction SilentlyContinue
if ($null -eq $Passing -or "$Passing" -eq 'Legacy') {
  $A = @($A | Where-Object { $null -ne $_ } | ForEach-Object {
    $S = [regex]::Replace($_, '(\\*)"', { param($M) ($M.Groups[1].Value * 2) + '\"' })
    if ($S -match '\s') { $S = [regex]::Replace($S, '(\\+)$', '$1$1') }
    $S
  })
}
& node (Join-Path $PSScriptRoot 'task.mjs') @A
exit $LASTEXITCODE
