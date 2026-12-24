#!/usr/bin/env node
// 에이전트 팀 종합 헬스체크·진단 도구 (Node 18+, 외부 의존성 없음, 읽기 전용)
// 사용법: node .hc/doctor.mjs [--json] [--root <경로>]
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { planOf } from './harness.mjs';
import { describeTeam, loadTeam } from './team.mjs';
import { DEFAULT_ROOT, isProjectContextCustomized, listPrompts, validatePrompts } from './prompts.mjs';

const STALE_MS = 30 * 60 * 1000; // 30분 이상 미결이면 장기 작업 경고

function hasCommand(cmd) {
  const checker = process.platform === 'win32' ? 'where' : 'which';
  const r = spawnSync(checker, [cmd], { stdio: 'ignore', windowsHide: true });
  return r.status === 0;
}

function checkTools() {
  const checks = [];
  checks.push({ name: 'node', ok: true, detail: process.version, level: 'ok' });
  for (const [cmd, required] of [
    ['git', true],
    ['jq', process.platform !== 'win32'],
    ['hc', false],
    ['ego-browser', false],
  ]) {
    const found = hasCommand(cmd);
    checks.push({
      name: cmd,
      ok: found,
      level: found ? 'ok' : required ? 'error' : 'warn',
      detail: found ? '설치됨' : required ? '필수 명령 없음' : '미설치(해당 기능 사용 시 필요)',
    });
  }
  return checks;
}

function checkConfigs(root) {
  const errors = [];
  const warnings = [];

  // 1) .hc/local.env 문법 확인
  const localEnvPath = join(root, '.hc', 'local.env');
  if (existsSync(localEnvPath)) {
    const lines = readFileSync(localEnvPath, 'utf8').split(/\r?\n/);
    let codexSeen = 0;
    let agySeen = 0;
    for (const raw of lines) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      if (line.startsWith('CODEX_MODE=')) {
        codexSeen++;
        const v = line.slice('CODEX_MODE='.length);
        if (v !== 'sandbox' && v !== 'bypass') errors.push(`.hc/local.env: CODEX_MODE 값이 유효하지 않습니다 (${v})`);
      } else if (line.startsWith('AGY_MODE=')) {
        agySeen++;
        const v = line.slice('AGY_MODE='.length);
        if (v !== 'sandbox' && v !== 'bypass') errors.push(`.hc/local.env: AGY_MODE 값이 유효하지 않습니다 (${v})`);
      }
    }
    if (codexSeen > 1) errors.push('.hc/local.env: CODEX_MODE가 중복 선언되었습니다.');
    if (agySeen > 1) errors.push('.hc/local.env: AGY_MODE가 중복 선언되었습니다.');
  }

  // 2) JSON 권한 설정 파일 파싱 및 와일드카드 오염 점검
  for (const rel of [
    '.hc/claude-qa-settings.json',
    '.hc/agy-settings.mac.json',
    '.hc/agy-settings.win.json',
  ]) {
    const abs = join(root, rel);
    if (!existsSync(abs)) {
      warnings.push(`권한 설정 파일 없음: ${rel}`);
      continue;
    }
    try {
      const text = readFileSync(abs, 'utf8').replace(/^\uFEFF/, '');
      JSON.parse(text);
      if (/command\(\*\)|regex:\.\*\)/.test(text)) {
        errors.push(`${rel}: 전체 허용 패턴(command(*) 등)이 포함되어 있습니다.`);
      }
    } catch (err) {
      errors.push(`${rel}: JSON 파싱 실패 (${err.message})`);
    }
  }

  // 3) 검사 명령: 없으면 verify가 증거를 요구하지 않는다
  if (!existsSync(join(root, '.hc', 'harness.json'))) {
    warnings.push('검사 명령 없음: .hc/harness.json 이 없어 verify 가 검사 증거를 확인하지 않습니다 (.hc/harness.example.json 참고)');
  } else {
    try { planOf(root, false); } catch (err) { errors.push(err.message); }
  }

  // 4) 루트 지침이 팀 규칙을 불러오는지: 빠지면 에이전트가 역할·안전 규칙을 모른 채 일한다
  if (!existsSync(join(root, '.hc', 'AGENTS.md'))) errors.push('팀 규칙 파일이 없습니다: .hc/AGENTS.md');
  for (const [file, refs] of [['AGENTS.md', ['.hc/AGENTS.md']], ['CLAUDE.md', ['@.hc/AGENTS.md', '@.hc/prompts/pm.md']]]) {
    const text = existsSync(join(root, file)) ? readFileSync(join(root, file), 'utf8') : '';
    const missing = refs.filter((ref) => !text.includes(ref));
    if (missing.length) errors.push(`${file} 가 팀 규칙을 불러오지 않습니다(${missing.join(', ')} 없음). 템플릿의 init.mjs 를 다시 실행하세요.`);
  }

  // 5) 팀 운영 설정
  let team = '오류';
  try { team = describeTeam(loadTeam(root)); } catch (err) { errors.push(err.message); }

  return { ok: errors.length === 0, errors, warnings, team };
}

function checkProjectSetup(root) {
  const agentsPath = join(root, 'AGENTS.md');
  let section5Customized = null; // 5절이 없는 프로젝트(기존 AGENTS.md 유지)
  if (existsSync(agentsPath)) {
    const text = readFileSync(agentsPath, 'utf8');
    const sec5 = text.split(/^##\s+5\.\s+/m)[1];
    const rows = (sec5 ?? '')
      .split(/\r?\n/)
      .filter((l) => l.startsWith('|') && !l.includes('---') && !l.includes('항목 | 값') && !l.includes('권한 우회 승인 기록'));
    if (sec5 !== undefined) section5Customized = rows.some((r) => !/\|\s*\(예:.*\)\s*\|/.test(r));
  }

  const projPromptPath = join(root, '.hc', 'prompts', 'project.md');
  const projPromptCustomized = existsSync(projPromptPath)
    ? isProjectContextCustomized(readFileSync(projPromptPath, 'utf8'))
    : false;

  return {
    agentsMdExists: existsSync(agentsPath),
    claudeMdExists: existsSync(join(root, 'CLAUDE.md')),
    section5Customized,
    projPromptCustomized,
  };
}

function checkOpenTasks(root, now = Date.now()) {
  const tasksDir = join(root, '.hc', 'tasks');
  const reportsDir = join(root, '.hc', 'reports');
  if (!existsSync(tasksDir)) {
    return { total: 0, open: [], unverifiedDone: [], stale: [] };
  }

  const ids = new Set();
  for (const name of readdirSync(tasksDir)) {
    if (name.includes('.tmp') || /\.[A-Za-z0-9]{6}$/.test(name)) continue;
    const m = name.match(/^(.+?)\.(?:scope\.json|env|md)$/);
    if (m) ids.add(m[1]);
  }

  const open = [];
  const unverifiedDone = [];
  const stale = [];

  for (const id of [...ids].sort()) {
    const verified = existsSync(join(tasksDir, `${id}.verified.json`));
    const released = existsSync(join(tasksDir, `${id}.released.json`));
    if (verified || released) continue;

    const reportPath = join(reportsDir, `${id}.md`);
    const envPath = join(tasksDir, `${id}.env`);
    const scopePath = join(tasksDir, `${id}.scope.json`);
    const mdPath = join(tasksDir, `${id}.md`);

    let sentMs = 0;
    for (const p of [envPath, scopePath, mdPath]) {
      if (existsSync(p)) {
        sentMs = Math.max(sentMs, statSync(p).mtimeMs);
      }
    }

    if (existsSync(reportPath)) {
      const header = readFileSync(reportPath, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0] ?? '';
      const st = header.match(/status=(done|failed|blocked)/)?.[1] ?? 'unknown';
      // scope 예약이 걸린 작업인데 아직 verify/release로 닫히지 않은 경우만 추적
      if (existsSync(scopePath)) {
        let entries = null;
        try { const { scope } = JSON.parse(readFileSync(scopePath, 'utf8')); if (scope.status === 'applied') entries = scope.entries; } catch { /* 읽을 수 없으면 쓰기 작업으로 본다 */ }
        const readOnly = st === 'done' && Array.isArray(entries) && entries.every((e) => /^\.hc\/qa(\/|$)/.test(e.p));
        unverifiedDone.push({ id, status: st, readOnly, ageMin: Math.round((now - sentMs) / 60000) });
      }
    } else if (existsSync(envPath) || existsSync(scopePath)) {
      const ageMs = sentMs ? now - sentMs : 0;
      const item = { id, ageMin: Math.round(ageMs / 60000) };
      open.push(item);
      if (ageMs >= STALE_MS) stale.push(item);
    }
  }

  return { total: ids.size, open, unverifiedDone, stale };
}

export function runDoctor(root = DEFAULT_ROOT, now = Date.now()) {
  const promptValidation = validatePrompts(root);
  let promptSummary = null;
  try {
    promptSummary = listPrompts(root);
  } catch {
    promptSummary = null;
  }
  const tools = checkTools();
  const configs = checkConfigs(root);
  const project = checkProjectSetup(root);
  const tasks = checkOpenTasks(root, now);

  const hasToolError = tools.some((t) => t.level === 'error');
  const ok = promptValidation.ok && configs.ok && !hasToolError;

  return {
    ok,
    root,
    prompts: {
      ...promptValidation,
      totalTokensEst: promptSummary
        ? promptSummary.agents.reduce((acc, a) => acc + a.estTokens, 0)
        : 0,
    },
    tools,
    configs,
    project,
    tasks,
  };
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const asJson = args.includes('--json');
  const rootIdx = args.indexOf('--root');
  const root = rootIdx >= 0 && args[rootIdx + 1] ? resolve(args[rootIdx + 1]) : DEFAULT_ROOT;

  const report = runDoctor(root);
  if (asJson) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`=== 에이전트 팀 진단 (Doctor) ===`);
    console.log(`경로: ${report.root}`);
    console.log(
      `1) 프롬프트 체계: ${report.prompts.ok ? '정상' : '오류'} (${report.prompts.checked}개 에이전트 · 총 ~${report.prompts.totalTokensEst} tokens)`,
    );
    for (const e of report.prompts.errors) console.error(`   [오류] ${e}`);
    for (const w of report.prompts.warnings) console.warn(`   [주의] ${w}`);

    const toolLine = report.tools
      .map((t) => `${t.name}:${t.ok ? 'OK' : t.level === 'error' ? 'ERR' : 'WARN'}`)
      .join(', ');
    console.log(`2) 런타임 도구: ${toolLine}`);

    console.log(`3) 권한·설정 파일: ${report.configs.ok ? '정상' : '오류'}`);
    for (const e of report.configs.errors) console.error(`   [오류] ${e}`);
    for (const w of report.configs.warnings) console.warn(`   [주의] ${w}`);

    console.log(
      `4) 프로젝트 맞춤 설정: AGENTS.md 5절(${{ true: '작성됨', false: '기본 예시', null: '없음, project.md 사용' }[report.project.section5Customized]}) · project.md(${report.project.projPromptCustomized ? '작성됨' : '기본 템플릿'})`,
    );

    console.log(
      `5) 작업·예약 현황: 전체 기록 ${report.tasks.total}개 · 진행 중 ${report.tasks.open.length}개 · 미검증 예약 ${report.tasks.unverifiedDone.length}개`,
    );
    if (report.tasks.stale.length > 0) {
      console.warn(
        `   [주의] 30분 이상 미보고 작업: ${report.tasks.stale.map((t) => `${t.id}(${t.ageMin}분)`).join(', ')}`,
      );
    }
    if (report.tasks.unverifiedDone.length > 0) {
      console.log(
        `   [참고] 보고 완료 후 미해제 예약(verify/release 대기): ${report.tasks.unverifiedDone.slice(0, 8).map((t) => t.id).join(', ')}${report.tasks.unverifiedDone.length > 8 ? ' 외' : ''}`,
      );
    }
    console.log(`6) 운영 설정: ${report.configs.team}`);
    console.log(`결론: ${report.ok ? '정상 (협업 준비 완료)' : '조치 필요 (위 오류 항목을 확인하세요)'}`);
  }
  if (!report.ok) process.exitCode = 1;
}
