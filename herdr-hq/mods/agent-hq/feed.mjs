import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { gitEnv } from './git-env.mjs';
import { APPS, readSession } from './session.mjs';
import { SUMMARY, field, needsBrowser, verdictIn } from './messages.mjs';
import { ROLES, loadTeam, recordsDir } from './team.mjs';

const SAFE_CWD = dirname(process.execPath); // Windows는 작업 폴더의 git.exe를 먼저 실행하므로 프로젝트 폴더에서 부르지 않는다

function readFile(path) {
  try {
    const stat = statSync(path);
    if (!stat.isFile()) return null;
    return { text: readFileSync(path, 'utf8').replace(/^\uFEFF/, ''), ms: stat.mtimeMs };
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null;
    throw error;
  }
}

function readJson(path) {
  const file = readFile(path);
  if (!file) return null;
  try {
    const data = JSON.parse(file.text);
    return data && typeof data === 'object' && !Array.isArray(data) ? { ...file, data } : null;
  } catch {
    return null;
  }
}

function readReport(path, id) {
  const file = readFile(path);
  if (!file) return null;
  const [header, ...body] = file.text.split(/\r?\n/);
  const match = header.match(/^\[hc-report\]\s+id=(\S+)\s+status=(done|failed|blocked)(?:\s|$)/);
  const summaryIndex = body.findIndex((line) => SUMMARY.test(line.trim()));
  const summaryLine = summaryIndex >= 0 ? body.slice(summaryIndex + 1).find((line) => line.trim()) : null;
  const isContent = (line) => line?.trim() && !/^#{1,6}\s/.test(line.trim());
  const summary = isContent(summaryLine) ? summaryLine : body.find(isContent);
  const status = match?.[1] === id ? match[2] : 'unknown';
  return { status, verdict: status === 'done' ? verdictIn(file.text) : null, ms: file.ms, summary: truncate(summary?.trim() ?? '', 200) };
}

function truncate(text, length) {
  return Array.from(text).slice(0, length).join('');
}

function readClosure(path, type, noteKey) {
  const file = readJson(path);
  if (!file) return null;
  const ms = Date.parse(file.data.at);
  return { type, ms: Number.isFinite(ms) ? ms : file.ms, note: file.data[noteKey] ?? '', evidence: file.data.evidence?.status ?? null };
}

/** 배지용 보조 정보: 읽지 못해도 작업 현황 전체를 막지 않는다. */
function optional(read) {
  try { return read(); } catch { return null; }
}

const SUITE = Symbol('suite'); // 통합 검사(작업 ID 없는 full 실행)의 키
/** 작업별 마지막으로 시작한 검사의 결과. 기준은 .hc/harness.mjs judge와 같고, 지금 소스와 맞는지만 판정하지 않는다(판정은 scope.mjs status). */
function readChecks(hc) {
  const latest = new Map(); // 작업 ID → { first, end, broken }
  for (const line of (optional(() => readFile(join(hc, 'results.jsonl')))?.text ?? '').split('\n')) {
    if (!line.trim()) continue;
    let row = null;
    try { row = JSON.parse(line); } catch { /* 아래에서 깨진 줄로 처리 */ }
    if (row?.event === 'start') {
      latest.set(row.id, { first: row });
      if (row.id === null && row.scope === 'full') latest.set(SUITE, { first: row });
    } else if (row?.event === 'end') {
      for (const it of latest.values()) if (it.first.run === row.run) it.end = row; // 먼저 시작한 검사가 늦게 끝난 것은 버린다
    } else {
      for (const it of latest.values()) it.broken = true; // 어느 작업의 결과였는지 알 수 없다
    }
  }
  const statusOf = ({ first, end, broken }) => {
    if (broken) return 'unknown';
    if (!end) return 'unfinished';
    if (end.status !== 'pass') return ['fail', 'timeout', 'cancelled'].includes(end.status) ? end.status : 'unknown';
    // 도중에 소스가 바뀌었거나 고정할 수 없었던 검사, 계획한 명령을 다 돌리지 않은 기록은 통과로 보지 않는다.
    const complete = end.code === 0 && Array.isArray(end.checks) && end.checks.length > 0 && end.checks.length === end.planned && end.checks.every((c) => c?.code === 0);
    return first.key && first.key === end.key && complete ? 'pass' : 'unknown';
  };
  const suite = latest.get(SUITE);
  return { last: new Map([...latest].map(([id, it]) => [id, statusOf(it)])), suite: suite ? { status: statusOf(suite), ms: (suite.end ?? suite.first).at ?? null } : null };
}

/** 운영 설정과, 커밋하지 않은 변경이 있는지(있으면 기동 스크립트가 터미널을 띄우지 않는다). git이 없으면 null. */
function readTeam(project) {
  let settings = null;
  let error = null;
  let uncommitted = null;
  try { settings = loadTeam(project); } catch (e) { error = truncate(e.message, 200); }
  try {
    uncommitted = execFileSync('git', ['-C', project, '--no-optional-locks', 'status', '--porcelain', '--ignore-submodules=dirty', '--', '.hc/team.json'], {
      cwd: SAFE_CWD, env: gitEnv(project), encoding: 'utf8', timeout: 5000, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'],
    }) !== '';
  } catch { /* 저장소가 아님 */ }
  let source = '';   // 옛 템플릿의 team.mjs는 lang 항목과 추가한 역할·이름·3명 이상을 거부한다
  try { source = readFileSync(join(project, '.hc', 'team.mjs'), 'utf8'); } catch { /* 템플릿 없음 */ }
  // 사용자가 지은 이름과 추가한 역할의 이름. 기본 이름은 화면의 roles.json 것을 쓴다.
  const names = Object.fromEntries(Object.entries(settings?.roles ?? {}).filter(([role, set]) => set.label !== ROLES[role]?.label).map(([role, set]) => [role, set.label]));
  return { settings, error, uncommitted, names, canLang: /^\s*lang:/m.test(source), canRoles: /^const ROLE_KEY =/m.test(source) };
}

function readTask(hc, id, checks) {
  const prefix = join(hc, 'tasks', id);
  const record = join(recordsDir(dirname(hc)), id);   // 예약·검증 기록은 프로젝트 밖에 있다
  const scope = readJson(`${record}.scope.json`);
  const isClaim = scope?.data.kind === 'claim';
  const body = readFile(`${prefix}.md`);
  const sent = isClaim ? scope : body;
  if (!sent) return null;

  const env = readFile(`${prefix}.env`);
  const report = readReport(join(hc, 'reports', `${id}.md`), id);
  const verified = readClosure(`${record}.verified.json`, 'verified', 'note');
  const released = readClosure(`${record}.released.json`, 'released', 'reason');
  const { evidence = null, ...closed } = released ?? verified ?? {};
  const unsent = !env || /^PENDING=1\r?$/m.test(env.text);   // 아직 보내지 않았거나 상대가 받았는지 확인하지 못했다
  const text = body?.text ?? '';
  const header = text.split(/\r?\n/, 1)[0].match(/^\[hc-task\]\s+id=(\S+)\s+from=(\S+)/);
  if (!scope && !env && header?.[1] !== id) return null;   // .hc/tasks 에 둔 메모(수정 명세 등)
  let goal = field(text, '목표') ?? '';
  if (isClaim && !goal) {
    const rawScope = scope.data.scope?.raw;
    goal = rawScope ? `직접 작업: ${rawScope}` : '직접 작업';
  }
  const task = {
    id,
    from: isClaim ? scope.data.target ?? null : (header?.[1] === id ? header[2] : null),
    target: env?.text.match(/^TARGET=([^\r\n]*)/m)?.[1].trim() || scope?.data.target || null,
    kind: isClaim ? 'claim' : 'task',
    fix_of: scope?.data.fixOf ?? null,
    attempt: scope?.data.attempt ?? 0,
    goal: truncate(goal, 160),
    scope: field(text, '담당 파일') ?? '',
    browser: needsBrowser(text),
    nudges: Number(env?.text.match(/^NUDGES=(\d+)[ \t]*\r?$/m)?.[1] ?? 0),
    sent_ms: sent.ms,
    report,
    closed: closed.type ? closed : null,
    // 확정된 작업은 그때의 증거(없으면 NONE), 아니면 마지막 검사 실행 기록
    check: evidence || closed.type === 'verified' ? { status: evidence ?? 'NONE', verified: true } : checks.has(id) ? { status: checks.get(id), verified: false } : null,
    state: closed.type ?? report?.status ?? (unsent ? 'pending' : 'working'),
    last_ms: Math.max(sent.ms, report?.ms ?? sent.ms, closed.ms ?? sent.ms),
  };

  const { from, target: to } = task;
  const events = [];
  if (!isClaim && !(task.state === 'pending' && env && !task.nudges)) {   // 받았는지 모르는 첫 전송은 서류 배달로 그리지 않는다
    const type = task.fix_of ? 'fix' : task.browser ? 'qa' : 'assign';
    events.push({ ms: task.sent_ms, type, id, from, to, text: task.goal });
  }
  if (report) {
    events.push({ ms: report.ms, type: 'report', id, from: to, to: from, status: report.status, text: report.summary });
  }
  if (verified) events.push({ ms: verified.ms, type: 'verify', id, from, to: null, text: verified.note });
  if (released) events.push({ ms: released.ms, type: 'release', id, from, to: null, text: released.note });
  return { task, events };
}

function readTasks(hc, limit) {
  const tasks = [];
  const events = [];
  const ids = new Set();
  const { last: checks, suite } = readChecks(hc);
  for (const dir of new Set([join(hc, 'tasks'), recordsDir(dirname(hc))])) {
    try {
      for (const name of readdirSync(dir).sort()) {
        const match = name.match(/^(.+?)(?:\.scope\.json|\.md)$/);
        if (match) ids.add(match[1]);
      }
    } catch (error) {
      if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error;
    }
  }
  for (const id of ids) {
    const record = readTask(hc, id, checks);
    if (!record) continue;
    tasks.push(record.task);
    events.push(...record.events);
  }
  tasks.sort((a, b) => b.last_ms - a.last_ms);
  events.sort((a, b) => b.ms - a.ms);
  const openTasks = tasks.slice(limit).filter(({ state, report }) => state === 'working' || state === 'pending' || state === 'blocked' || (state === 'done' && ['불합격', '조건부'].includes(report?.verdict)));
  return { tasks: tasks.slice(0, limit), open_tasks: openTasks, events: events.slice(0, 60), suite };
}

function readGit(cwd) {
  let env = null;
  function git(...args) {
    env ??= gitEnv(cwd);
    return execFileSync('git', ['-C', cwd, '--no-optional-locks', '-c', 'core.quotepath=false', ...args], {
      cwd: SAFE_CWD, env, encoding: 'utf8', timeout: 5000, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'],
    });
  }

  try {
    const [toplevel, gitDir, commonDir] = git('rev-parse', '--show-toplevel', '--git-dir', '--git-common-dir').trimEnd().split(/\r?\n/);
    const worktree = resolve(cwd, gitDir) !== resolve(cwd, commonDir);
    let branch;
    try {
      branch = git('symbolic-ref', '--quiet', '--short', 'HEAD').trim();
    } catch {
      branch = git('rev-parse', '--short', 'HEAD').trim();
    }
    let ahead = null;
    let behind = null;
    try {
      [behind, ahead] = git('rev-list', '--left-right', '--count', '@{upstream}...HEAD').trim().split(/\s+/).map(Number);
    } catch {
      // 업스트림을 읽을 수 없으면 차이는 null로 유지한다.
    }

    // 서브모듈 안의 변경은 보지 않는다: 그 안에서 도는 git에는 env의 필터 차단이 전달되지 않는다.
    const records = git('status', '--porcelain', '-z', '--ignore-submodules=dirty').split('\0');
    const files = [];
    const changes = { modified: 0, added: 0, deleted: 0, untracked: 0, conflicted: 0 };
    for (let i = 0; i < records.length; i++) {
      const file = records[i];
      if (!file) continue;
      files.push(file);
      const code = file.slice(0, 2);
      if (/[RC]/.test(code)) i++; // -z는 새 경로 뒤에 원래 경로를 별도 필드로 보낸다.
      if (code === '??') changes.untracked++;
      else if (code.includes('U') || code === 'AA' || code === 'DD') changes.conflicted++;
      else if (code.includes('D')) changes.deleted++;
      else if (code.includes('A')) changes.added++;
      else changes.modified++;
    }
    let commits = [];
    try {
      const rawLog = git('log', '-n', '40', '--pretty=format:%H%x1f%h%x1f%P%x1f%D%x1f%an%x1f%ct%x1f%s');
      commits = rawLog.split(/\r?\n/).filter(Boolean).map((line) => {
        const [hash, short, parentsRaw, refsRaw, author, sec, subject] = line.split('\x1f');
        const secNum = Number(sec);
        return {
          hash: hash ?? '',
          short: short ?? '',
          parents: parentsRaw ? parentsRaw.split(' ').filter(Boolean) : [],
          refs: refsRaw ? refsRaw.split(', ').map((s) => s.trim()).filter(Boolean) : [],
          author: author ?? '',
          ms: Number.isFinite(secNum) ? secNum * 1000 : null,
          subject: truncate(subject ?? '', 160),
        };
      });
    } catch {
      // 커밋이 아직 없는 초기 저장소 등에서는 빈 배열 유지
    }
    return { branch, toplevel, worktree, ahead, behind, changes, files: files.slice(0, 20), commits };
  } catch {
    return null;
  }
}

function buildFeed([dir, ...options]) {
  if (!dir) return { ok: false, error: '프로젝트 폴더를 지정해 주세요.' };
  let limit = 40;
  const agents = {};
  for (let i = 0; i < options.length; i += 2) {
    const value = options[i + 1] ?? '';
    if (options[i] === '--limit' && /^\d+$/.test(value) && value >= 1 && value <= 200) limit = Number(value);
    else {
      const [, address, app, pid] = value.match(/^([\w-]+):([a-z-]+):([1-9]\d*)$/) ?? [];
      if (options[i] !== '--agent' || !APPS.includes(app)) {
        return { ok: false, error: '--limit에는 1부터 200까지의 정수, --agent에는 <주소>:<앱>:<PID>를 지정해 주세요.' };
      }
      agents[address] = readSession(app, Number(pid));
    }
  }
  const project = resolve(dir);
  if (!statSync(project, { throwIfNoEntry: false })?.isDirectory()) {
    return { ok: false, error: '프로젝트 폴더를 찾을 수 없습니다.' };
  }
  const hcDir = join(project, '.hc');
  const hc = statSync(hcDir, { throwIfNoEntry: false })?.isDirectory() ?? false;
  const records = hc ? readTasks(hcDir, limit) : { tasks: [], open_tasks: [], events: [], suite: null };
  return { ok: true, hc, project, generated_ms: Date.now(), git: readGit(project), agents, team: hc ? readTeam(project) : null, ...records };
}

let result;
try {
  result = buildFeed(process.argv.slice(2));
} catch {
  result = { ok: false, error: '프로젝트 데이터를 읽을 수 없습니다.' };
}
process.stdout.write(`${JSON.stringify(result)}\n`);
