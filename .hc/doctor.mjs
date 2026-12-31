#!/usr/bin/env node
// 에이전트 팀 종합 헬스체크·진단 도구 (Node 18+, 외부 의존성 없음, 읽기 전용)
// 사용법: node .hc/doctor.mjs [--json] [--root <경로>]
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { planOf } from './harness.mjs';
import { which } from './hc.mjs';
import { tr } from './messages.mjs';
import { AIS, describeTeam, loadTeam, recordsDir, readEndings, rolesOf } from './team.mjs';
import { DEFAULT_ROOT, isProjectContextCustomized, validatePrompts } from './prompts.mjs';

const STALE_MS = 30 * 60 * 1000; // 30분 이상 미결이면 장기 작업 경고

function checkTools(root) {
  const checks = [];
  checks.push({ name: 'node', ok: true, detail: process.version, level: 'ok' });
  for (const [cmd, required] of [
    ['git', true],
    ['hc', false],
    ...(process.platform === 'win32' ? [] : [['ego-browser', false]]),   // Windows의 브라우저 검증은 Playwright
  ]) {
    const found = Boolean(which(cmd));
    checks.push({
      name: cmd,
      ok: found,
      level: found ? 'ok' : required ? 'error' : 'warn',
      start: cmd === 'hc',
      detail: found ? tr`설치됨` : required ? tr`필수 명령 없음` : cmd === 'hc' ? tr`Herdr 앱이 없습니다. https://herdr.dev 에서 설치하세요` : tr`미설치(브라우저 검증을 할 때만 필요)`,
    });
  }
  const roles = rolesOf(root);   // 설정 오류는 checkConfigs 가 알린다
  for (const ai of Object.keys(AIS)) {
    const users = Object.keys(roles).filter((r) => roles[r].on && roles[r].ai === ai).map((r) => tr(roles[r].label));
    if (!users.length) continue;
    const ok = Boolean(which(ai));
    checks.push({ name: ai, ok, level: ok ? 'ok' : 'warn', start: true, detail: ok ? tr`설치됨` : tr`${users.join('·')} 이(가) 쓰는 ${AIS[ai].label} CLI가 없어 기동이 멈춥니다. 설치하거나 다른 AI로 바꾸세요(team set roles.<역할>.ai <AI>)` });
  }
  return checks;
}

function checkConfigs(root) {
  const errors = [];
  const warnings = [];

  // 1) 우회 승인은 프로젝트 밖에서만 읽는다
  const localEnv = join(root, '.hc', 'local.env');
  if (existsSync(localEnv) && /^(CODEX|AGY)_MODE=bypass\r?$/m.test(readFileSync(localEnv, 'utf8'))) warnings.push(tr`.hc/local.env 의 우회 설정은 더 이상 쓰지 않습니다(.hc/docs/permissions.md).`);

  // 2) JSON 권한 설정 파일 파싱 및 와일드카드 오염 점검
  for (const rel of [
    '.hc/claude-qa-settings.json',
    '.hc/claude-dev-settings.json',
    '.hc/agy-settings.mac.json',
    '.hc/agy-settings.win.json',
  ]) {
    const abs = join(root, rel);
    if (!existsSync(abs)) {
      warnings.push(tr`권한 설정 파일 없음: ${rel}`);
      continue;
    }
    try {
      const text = readFileSync(abs, 'utf8').replace(/^\uFEFF/, '');
      JSON.parse(text);
      if (/command\(\*\)|regex:\.\*\)/.test(text)) {
        errors.push(tr`${rel}: 전체 허용 패턴(command(*) 등)이 포함되어 있습니다.`);
      }
    } catch (err) {
      errors.push(tr`${rel}: JSON 파싱 실패 (${err.message})`);
    }
  }

  // 3) 검사 명령: 없으면 verify가 증거를 요구하지 않는다
  if (!existsSync(join(root, '.hc', 'harness.json'))) {
    warnings.push(tr`검사 명령 없음: .hc/harness.json 이 없어 verify 가 검사 증거를 확인하지 않습니다 (.hc/harness.example.json 참고)`);
  } else {
    try { planOf(root, true); } catch (err) { errors.push(err.message); }
  }

  // 4) 루트 지침이 팀 규칙을 불러오는지: 빠지면 에이전트가 역할·안전 규칙을 모른 채 일한다
  if (!existsSync(join(root, '.hc', 'AGENTS.md'))) errors.push(tr`팀 규칙 파일이 없습니다: .hc/AGENTS.md`);
  for (const [file, refs] of [['AGENTS.md', ['.hc/AGENTS.md']], ['CLAUDE.md', ['@.hc/AGENTS.md', '@.hc/prompts/pm.md']]]) {
    const text = existsSync(join(root, file)) ? readFileSync(join(root, file), 'utf8') : '';
    const missing = refs.filter((ref) => !text.includes(ref));
    if (missing.length) errors.push(tr`${file} 가 팀 규칙을 불러오지 않습니다(${missing.join(', ')} 없음). 템플릿의 init.mjs 를 다시 실행하세요.`);
  }

  // 5) 팀 운영 설정
  let team = tr`오류`;
  try { team = describeTeam(loadTeam(root)); } catch (err) { errors.push(err.message); }

  return { ok: errors.length === 0, errors, warnings, team };
}

/** 샌드박스에서는 프로젝트 밖의 기록이 있어도 읽지 못한다. 작업이 없는 것으로 보이면 안 된다. */
function checkOpenTasks(root) {
  try { return openTasksIn(root); }
  catch (e) { if (!['EPERM', 'EACCES'].includes(e.code)) throw e; return { total: 0, open: [], unverifiedDone: [], stale: [], unreadable: recordsDir(root) }; }
}
function openTasksIn(root, now = Date.now()) {
  const tasksDir = join(root, '.hc', 'tasks');
  const reportsDir = join(root, '.hc', 'reports');
  const records = recordsDir(root);
  const names = [tasksDir, records].flatMap((d) => { try { return readdirSync(d); } catch (e) { if (['ENOENT', 'ENOTDIR'].includes(e.code)) return []; throw e; } });
  // 깨진 종료 기록은 닫힌 것으로 보지 않는다(scope.mjs 도 판정 불가로 멈춘다).
  const ended = (id) => { const { verified, released, broken } = readEndings(join(records, id)); return !broken && Boolean(verified || released); };
  const has = (p) => Boolean(statSync(p, { throwIfNoEntry: false }));   // existsSync 는 볼 권한이 없는 것도 없다고 한다

  const ids = new Set();
  for (const name of names) {
    const m = name.match(/^(.+?)\.(?:scope\.json|env|md)$/);
    if (m) ids.add(m[1]);
  }

  const open = [];
  const unverifiedDone = [];
  const stale = [];

  for (const id of [...ids].sort()) {
    if (ended(id)) continue;

    const reportPath = join(reportsDir, `${id}.md`);
    const envPath = join(tasksDir, `${id}.env`);
    const scopePath = join(records, `${id}.scope.json`);
    const mdPath = join(tasksDir, `${id}.md`);

    let sentMs = 0;
    for (const p of [envPath, scopePath, mdPath]) {
      if (has(p)) {
        sentMs = Math.max(sentMs, statSync(p).mtimeMs);
      }
    }

    if (existsSync(reportPath)) {
      const header = readFileSync(reportPath, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0] ?? '';
      const st = header.match(/status=(done|failed|blocked)/)?.[1] ?? 'unknown';
      // scope 예약이 걸린 작업인데 아직 verify/release로 닫히지 않은 경우만 추적
      if (has(scopePath)) {
        let entries = null;
        try { const { scope } = JSON.parse(readFileSync(scopePath, 'utf8')); if (scope.status === 'applied') entries = scope.entries; } catch { /* 읽을 수 없으면 쓰기 작업으로 본다 */ }
        const readOnly = st === 'done' && Array.isArray(entries) && entries.every((e) => /^\.hc\/qa(\/|$)/.test(e.p));
        unverifiedDone.push({ id, status: st, readOnly, ageMin: Math.round((now - sentMs) / 60000) });
      }
    } else if (has(envPath) || has(scopePath)) {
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
  const tools = checkTools(root);
  const configs = checkConfigs(root);
  const tasks = checkOpenTasks(root, now);

  const hasToolError = tools.some((t) => t.level === 'error');
  const ok = promptValidation.ok && configs.ok && !hasToolError;

  return {
    ok,
    root,
    prompts: promptValidation,
    tools,
    toInstall: tools.filter((t) => t.start && !t.ok).map((t) => t.name),   // 없으면 팀이 뜨지 않는다
    configs,
    projectPrompt: existsSync(join(root, '.hc', 'prompts', 'project.md')) && isProjectContextCustomized(readFileSync(join(root, '.hc', 'prompts', 'project.md'), 'utf8')),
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
    console.log(tr`=== 에이전트 팀 진단 (Doctor) ===`);
    console.log(tr`경로: ${report.root}`);
    console.log(
      tr`1) 프롬프트 체계: ${report.prompts.ok ? tr`정상` : tr`오류`} (${report.prompts.checked}개)`,
    );
    for (const e of report.prompts.errors) console.error(tr`   [오류] ${e}`);
    for (const w of report.prompts.warnings) console.warn(tr`   [주의] ${w}`);

    const toolLine = report.tools
      .map((t) => `${t.name}:${t.ok ? 'OK' : t.level === 'error' ? 'ERR' : 'WARN'}`)
      .join(', ');
    console.log(tr`2) 런타임 도구: ${toolLine}`);
    for (const t of report.tools.filter((t) => t.level !== 'ok')) console.warn(tr`   [주의] ${t.name}: ${t.detail}`);

    console.log(tr`3) 권한·설정 파일: ${report.configs.ok ? tr`정상` : tr`오류`}`);
    for (const e of report.configs.errors) console.error(tr`   [오류] ${e}`);
    for (const w of report.configs.warnings) console.warn(tr`   [주의] ${w}`);

    console.log(tr`4) 프로젝트 설명(.hc/prompts/project.md): ${report.projectPrompt ? tr`작성됨` : tr`예시 그대로`}`);

    if (report.tasks.unreadable) console.warn(tr`5) 작업·예약 현황: 확인 못 함. 이 터미널(샌드박스)에서는 프로젝트 밖의 기록을 읽을 수 없습니다: ${report.tasks.unreadable}`);
    else console.log(
      tr`5) 작업·예약 현황: 전체 기록 ${report.tasks.total}개 · 진행 중 ${report.tasks.open.length}개 · 미검증 예약 ${report.tasks.unverifiedDone.length}개`,
    );
    if (report.tasks.stale.length > 0) {
      console.warn(
        tr`   [주의] 30분 이상 미보고 작업: ${report.tasks.stale.map((t) => tr`${t.id}(${t.ageMin}분)`).join(', ')}`,
      );
    }
    if (report.tasks.unverifiedDone.length > 0) {
      console.log(
        tr`   [참고] 보고 완료 후 미해제 예약(verify/release 대기): ${report.tasks.unverifiedDone.slice(0, 8).map((t) => t.id).join(', ')}${report.tasks.unverifiedDone.length > 8 ? tr` 외` : ''}`,
      );
    }
    console.log(tr`6) 운영 설정: ${report.configs.team}`);
    console.log(tr`결론: ${!report.ok ? tr`조치 필요 (위 오류 항목을 확인하세요)` : report.toInstall.length ? tr`설치 필요 (팀을 띄우려면 ${report.toInstall.join(', ')} 가 있어야 합니다)` : tr`정상 (협업 준비 완료)`}`);
  }
  if (!report.ok) process.exitCode = 1;
}
