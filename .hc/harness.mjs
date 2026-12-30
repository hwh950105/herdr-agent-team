// 프로젝트 검사 명령 실행과 증거 판정. 의존성 없음(Node 18+). scope.mjs 의 test·verify·status 가 쓴다.
// 설정 .hc/harness.json: { "requires": ["package.json"], "quick": [["npm","test"]], "full": [["npm","run","build"]] } (추가 검사가 없으면 "full": [])
// 기록 .hc/results.jsonl: 시작·종료를 JSON 한 줄씩. 명령의 출력 본문은 저장하지 않는다.
// 한계: 쓰기 권한이 있는 에이전트는 기록을 위조할 수 있다. 실수로 빠뜨린 검증을 막는 장치이지 보안 경계가 아니다.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { system32 } from './hc.mjs';
import { tr } from './messages.mjs';
import { Refuse } from './team.mjs';

export { Refuse };

const MAX_SECONDS = 1800;
const configPath = (root) => path.join(root, '.hc', 'harness.json');
const resultsPath = (root) => path.join(root, '.hc', 'results.jsonl');

/** 설정 원문. 파일이 없으면 null(증거 검사를 쓰지 않는 프로젝트). */
export function configText(root) {
  try { return fs.readFileSync(configPath(root), 'utf8').replace(/^\uFEFF/, ''); }
  catch (e) { if (e.code === 'ENOENT') return null; throw e; }
}

/** 실행할 명령 목록. 하나라도 빠지거나 형식이 틀리면 실행 전에 거부한다(일부만 돌고 통과로 남지 않게). */
export function planOf(root, full) {
  const text = configText(root);
  if (text === null) throw new Refuse(tr`.hc/harness.json 이 없습니다. .hc/harness.example.json 을 복사해 프로젝트의 검사 명령을 적으세요.`, 1);
  let config;
  try { config = JSON.parse(text); } catch (e) { throw new Refuse(tr`.hc/harness.json 을 해석할 수 없습니다: ${e.message}`, 1); }
  const requires = config?.requires ?? [];
  if (!Array.isArray(requires) || !requires.every((p) => typeof p === 'string' && p)) throw new Refuse(tr`.hc/harness.json 의 requires 는 경로 배열이어야 합니다.`, 1);
  for (const p of requires) if (!fs.existsSync(path.join(root, p))) throw new Refuse(tr`검사 전에 필요한 경로가 없습니다: ${p}`, 1);
  return (full ? ['quick', 'full'] : ['quick']).flatMap((group) => {
    const rows = config?.[group];
    if (group === 'full' && Array.isArray(rows) && !rows.length) return [];   // 추가 검사가 없다고 명시한 것
    if (!Array.isArray(rows) || !rows.length) throw new Refuse(tr`.hc/harness.json 의 ${group} 에 검사 명령이 없습니다.`, 1);
    return rows.map((row, i) => {
      if (!Array.isArray(row) || !row.length || !row.every((s) => typeof s === 'string') || !row[0]) throw new Refuse(tr`.hc/harness.json 의 ${group} ${i + 1}번째 명령은 문자열 배열이어야 합니다.`, 1);
      return { group, index: i + 1, row };
    });
  });
}

function append(root, record) {
  // 앞에도 줄바꿈을 둔다: 직전 기록이 쓰다 끊겼어도 이번 줄은 온전하다.
  fs.appendFileSync(resultsPath(root), `\n${JSON.stringify(record)}\n`, { mode: 0o600 });
}

function start(row, root) {
  const options = { cwd: root, stdio: ['ignore', 'inherit', 'inherit'] };
  if (process.platform !== 'win32') return spawn(row[0], row.slice(1), { ...options, detached: true });   // 프로세스 그룹째 끝내기 위해 분리
  // Windows의 npm.cmd 등은 셸이 있어야 실행된다. shortcut: 인자 안의 %는 환경 변수로 풀린다, 그런 명령이 필요하면 .cmd 파일로 감싼다.
  return spawn(row.map((s) => (/^[\w.\-:/\\=@]+$/.test(s) ? s : `"${s.replace(/"/g, '\\"')}"`)).join(' '), { ...options, shell: true });
}

function kill(child, signal) {
  if (!child.pid) return;
  if (process.platform === 'win32') { spawnSync(system32('taskkill.exe'), ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); return; }
  try { process.kill(-child.pid, signal); } catch (e) { if (e.code !== 'ESRCH' && e.code !== 'EPERM') throw e; }
}

/** 명령을 순서대로 실행하고 기록한다. 첫 실패에서 멈춘다. keyOf()는 지금 소스의 식별값(고정할 수 없으면 null). */
export async function runChecks(root, { id, full, keyOf }) {
  const plan = planOf(root, full);
  const run = crypto.randomUUID();
  const limit = Math.min(MAX_SECONDS, Number(process.env.HARNESS_TIMEOUT) > 0 ? Number(process.env.HARNESS_TIMEOUT) : MAX_SECONDS) * 1000;
  const checks = [];
  let status = 'pass', code = 0, child = null, stopped = null, force = null;
  const stop = (why) => {
    if (stopped) return;
    stopped = why;
    if (child) { const target = child; kill(target, 'SIGTERM'); force = setTimeout(() => kill(target, 'SIGKILL'), 4000).unref(); }
  };
  const cancel = () => stop('cancelled');
  const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'];
  for (const s of signals) process.on(s, cancel);
  try {
    append(root, { v: 1, event: 'start', run, at: Date.now(), id, scope: full ? 'full' : 'quick', groups: [...new Set(plan.map((p) => p.group))], pid: process.pid, by: process.env.HC_TERMINAL_ID ?? null, key: keyOf() });
    for (const { group, index, row } of plan) {
      if (stopped) break;
      console.log(`[${group} ${index}] ${row.join(' ')}`);
      const began = Date.now();
      code = await new Promise((resolve) => {
        child = start(row, root);
        const timer = setTimeout(() => stop('timeout'), limit);
        const done = (c) => { clearTimeout(timer); resolve(c); };
        child.on('error', (e) => { console.error(tr`실행하지 못했습니다: ${row[0]} (${e.code ?? e.message})`); done(127); });
        child.on('exit', (c) => done(c ?? 1));
      });
      clearTimeout(force);   // 이미 끝난 프로세스의 번호에 다시 신호를 보내지 않는다
      if (stopped) { kill(child, 'SIGKILL'); code = stopped === 'timeout' ? 124 : 130; }   // 남은 하위 프로세스 정리
      child = null;
      checks.push({ group, index, code, ms: Date.now() - began });
      if (code !== 0) break;
    }
    if (stopped === 'cancelled') code = 130;
    status = stopped ?? (code === 0 ? 'pass' : 'fail');
    append(root, { v: 1, event: 'end', run, at: Date.now(), status, code, planned: plan.length, checks, key: keyOf() });
  } finally { for (const s of signals) process.off(s, cancel); }
  return { status, code };
}

export const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

function complete(first, last) {
  const groups = first.groups ?? (first.scope === 'full' ? ['quick', 'full'] : ['quick']);   // groups: 그때 실행하기로 한 묶음
  if (!Array.isArray(groups) || groups[0] !== 'quick') return false;   // quick 은 항상 있다
  if (last.code !== 0 || !Array.isArray(last.checks) || last.checks.length !== last.planned) return false;
  let at = 0;
  for (const group of groups) {
    let n = 0;
    while (last.checks[at]?.group === group && last.checks[at].index === n + 1 && last.checks[at].code === 0) { n++; at++; }
    if (!n) return false;
  }
  return at === last.checks.length;
}

/** id(통합 검사는 null)의 마지막 실행을 지금 소스 식별값과 비교해 판정한다. */
export function judge(root, id, key) {
  let text = '';
  try { text = fs.readFileSync(resultsPath(root), 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  let first = null, last = null, broken = false;
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    let r = null;
    try { r = JSON.parse(line); } catch { /* 아래에서 깨진 줄로 처리 */ }
    if (r?.event === 'start' && r.id === id) { first = r; last = null; broken = false; }
    else if (r?.event === 'end') { if (first && r.run === first.run) last = r; }
    else if (r?.event !== 'start') broken = true;   // 이 작업의 결과였을 수도 있으므로 다시 돌릴 때까지 믿지 않는다.
  }
  const result = (status) => ({ status, run: first?.run ?? null });
  if (broken) return result('NOT_VERIFIED');
  if (!first) return result('NOT_RUN');
  if (!last) return result(alive(first.pid) ? 'RUNNING' : 'CANCELLED');
  if (['fail', 'timeout', 'cancelled'].includes(last.status)) return result(last.status.toUpperCase());
  if (last.status !== 'pass' || !first.key || first.key !== last.key || !complete(first, last)) return result('NOT_VERIFIED');
  if (first.key !== key) return result('STALE');
  return result(first.scope === 'full' ? 'PASS' : 'PARTIAL');
}
