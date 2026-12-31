#!/usr/bin/env node
// 작업별 쓰기 범위 예약·변경 검사·검증 기록. 의존성 없음(Node 18+). task.ps1·task.sh 가 부르며 PM만 쓴다.
//   start   <작업ID> <대상> <지시문파일> [--fix-of <이전ID>] [--name <터미널 이름>]   보내기 직전: 범위 겹침·수정 횟수·작업 방식·꺼 둔 에이전트·위임 수 검사, 기준선 저장
//   claim   <작업ID> <경로>...                                PM이 직접 고칠 파일을 예약(보내지 않음)
//   check   <작업ID>                                          기준선 이후 바뀐 파일을 범위별로 분류
//   test    [<작업ID>] [--full]                               .hc/harness.json 의 검사 실행·기록. 작업ID가 없으면 통합 검사
//   verify  <작업ID> <확인한 내용>                            check 통과 + 보고 done 이면 verified 기록. 검사 증거가 없거나 낡았으면 먼저 검사를 실행
//   verify  <작업ID> --manual <사유>                          검사로 증명할 수 없는 작업(문서·이미지·읽기 전용)의 확정
//   release <작업ID> <사유>                                   검증 없이 예약 해제(포기·재할당 등)
//   settle  <작업ID>                                          (wait 내부용) 끝난 읽기 전용 작업의 예약을 닫는다
//   status  [--all]                                           열린 작업의 상태 표(--all 은 끝난 작업까지). 불합격 판정은 release 할 때까지 열려 있다
// 종료 코드: 0 정상 / 1 사용법·오류 / 6 거부(범위 겹침·수정 한도·작업 방식·위임 수·상태) / 7 범위 밖 변경 / 8 범위 해석 불가로 판정 불가 / 9 검사 증거 부족
// 한계: 공유 폴더라 '누가' 바꿨는지는 알 수 없다. 진행 중인 어떤 작업의 범위에도 없는 변경만 위반으로 본다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { WIN, sleep, terminal, which } from './hc.mjs';
import { field, tr, valueOf, verdictIn } from './messages.mjs';
import { Refuse, alive, configText, judge, planOf, runChecks } from './harness.mjs';
import { LEVELS, loadTeam, memberRole, recordsDir, roleOf, rolesOf, stateDir, validEnding } from './team.mjs';

const SAFE_CWD = path.dirname(process.execPath);   // Windows는 PATH보다 작업 폴더의 실행 파일을 먼저 찾으므로 프로젝트 폴더에서 git을 부르지 않는다

export const MAX_FIX = 3;
const ROOT = process.env.HC_SCOPE_ROOT
  ? path.resolve(process.env.HC_SCOPE_ROOT)
  : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TASKS = path.join(ROOT, '.hc', 'tasks');
const REPORTS = path.join(ROOT, '.hc', 'reports');
// 프로토콜이 쓰는 공유 산출물과 대형 폴더만 뺀다(.hc 전체를 빼지 않는다: 스크립트·문서 변경은 감시).
// .omx/ 는 Codex 플러그인(oh-my-codex)이 차례마다 쓰는 상태 폴더라 범위 밖 변경으로 오탐된다.
const SKIP_PREFIX = ['.hc/tasks/', '.hc/reports/', '.hc/qa/', '.hc/art/', '.hc/results.jsonl/', '.omx/'];
// 의존성·바이트코드·도구 캐시 폴더는 이름으로 뺀다(어느 깊이든). 테스트 한 번에 수십~수천 개가 생겨 범위 검사를 막는다.
// .venv 안을 고치는 변경도 node_modules처럼 감시하지 않으므로 의존성 변경은 지시문과 실제 파일로 확인한다.
const SKIP_NAME = new Set(['.git', 'node_modules', '.venv', '__pycache__', '.pytest_cache', '.mypy_cache', '.ruff_cache']);

const out = (s = '') => process.stdout.write(s + '\n');
const err = (s) => process.stderr.write(s + '\n');

// ---------- 경로 ----------
const norm = (p) => p.normalize('NFC').toLowerCase();   // 대소문자만 다른 범위는 보수적으로 같은 것으로 본다
const hasSkippedPrefix = (p) => SKIP_PREFIX.some((prefix) => (norm(p) + '/').startsWith(prefix));
const under = (file, dir) => { const d = dir.replace(/\/$/, ''); return file === d || file.startsWith(d + '/'); };

/** '담당 파일:' 줄을 경로 목록으로 바꾼다. 해석이 안 되면 status='unparsed'(검사 미적용). */
export function parseScope(body, root = ROOT) {
  const raw = field(body, '담당 파일');
  if (raw === null) return { status: 'none', entries: [], raw: '' };
  let text = raw;
  // 뒤가 끝·공백·쉼표인 괄호는 설명이라 지운다. 경로의 일부(app/(auth)/, app/(auth))는 남긴다.
  // 이름에 바로 붙은 영문 괄호(src/a(b))는 이름인지 설명인지 알 수 없어 남겨 두고 아래에서 파일이 있는지 본다.
  const note = (all, slash, inner, at, whole) => {
    const before = whole.slice(0, at), nested = before.split('(').length > before.split(')').length;
    return /^[\w.@-]+$/.test(inner) && (slash || (!nested && /[^\s,，、]$/.test(before))) ? all : `${slash} `;
  };
  for (let prev = ''; prev !== text;) { prev = text; text = text.replace(/(\/?)\(([^()]*)\)(?=[\s,，、)]|$)/g, note); }
  const entries = [];
  let none = false;
  for (let tok of text.split(/[,，、]/)) {
    tok = tok.trim().replace(/^[`'"]+|[`'"]+$/g, '');
    if (!tok) continue;
    if (/^(없음|none|-)$/i.test(tok)) { none = true; continue; }
    if (/[^/]\([\w.@-]+\)$/.test(tok) && !fs.existsSync(path.resolve(root, tok))) return { status: 'unparsed', entries: [], raw };
    // 공백·glob 문자는 그 이름의 파일이 실제로 있을 때만 경로로 본다. []는 app/[id]/ 같은 라우트 이름이라 받는다.
    if (/[\s*?{}]/.test(tok) && !fs.existsSync(path.resolve(root, tok))) return { status: 'unparsed', entries: [], raw };
    let p = tok.replace(/\\/g, '/');
    const isAbs = /^[A-Za-z]:\//.test(p) || p.startsWith('/');
    if (isAbs) {
      const rel = path.relative(root, path.resolve(p)).replace(/\\/g, '/');
      if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return { status: 'unparsed', entries: [], raw };
      p = rel + (tok.endsWith('/') || tok.endsWith('\\') ? '/' : '');
    }
    p = p.replace(/^\.\//, '');
    if (!p || p.split('/').includes('..')) return { status: 'unparsed', entries: [], raw };
    let dir = p.endsWith('/');
    if (!dir) { try { dir = fs.statSync(path.join(root, p)).isDirectory(); } catch {} }
    p = path.relative(root, path.resolve(root, p)).replace(/\\/g, '/');
    if (!p || p === '..' || p.startsWith('../') || path.isAbsolute(p)) return { status: 'unparsed', entries: [], raw };
    let ancestor = root;
    for (const part of p.split('/')) {
      ancestor = path.join(ancestor, part);
      if (fs.existsSync(ancestor) && fs.lstatSync(ancestor).isSymbolicLink()) return { status: 'unparsed', entries: [], raw };
    }
    entries.push({ p: norm(p.replace(/\/+$/, '')), dir });
  }
  if (none === entries.length > 0) return { status: 'unparsed', entries: [], raw };   // 빈 값이거나 '없음'과 경로를 함께 적음
  return { status: 'applied', entries, raw };
}

export function overlaps(a, b) {
  for (const x of a) for (const y of b) {
    if (x.p === y.p || (x.dir && under(y.p, x.p)) || (y.dir && under(x.p, y.p))) return `${x.p}${x.dir ? '/' : ''} ↔ ${y.p}${y.dir ? '/' : ''}`;
  }
  return null;
}
const covers = (entries, file) => { const n = norm(file); return entries.some((e) => e.p === n || (e.dir && under(n, e.p))); };
const hashAt = (snapshot, file) => Object.hasOwn(snapshot, file) ? snapshot[file] : undefined;
const ownedSnapshot = (rec, now) => Object.fromEntries(
  [...new Set([...Object.keys(rec.baseline), ...Object.keys(now)])]
    .filter((k) => covers(rec.scope.entries, k)).map((k) => [k, hashAt(now, k) ?? null]),
);

// ---------- 파일 스냅샷 ----------
// 읽는 도중 바뀐 파일(실행 중 서버의 DB WAL·로그 등)은 몇 번 다시 읽고, 끝내 고정되지 않으면
// 'unstable:' 표식을 기록한다. 표식은 내용 해시가 아니므로 same() 비교에서 항상 '다름'이다
// (예약하지 않았으면 미소유 변경 7, verified 는 항상 별표, 종료 작업 면제 불가).
// 검사 전체를 멈추지 않아 다른 파일의 판정과 send 가 막히지 않는다.
const READ_TRIES = 3;
export const isUnstable = (h) => typeof h === 'string' && h.startsWith('unstable:');
const same = (a, b) => a === b && !isUnstable(a);
function hashStable(a, r) {
  let after;
  for (let i = 0; i < READ_TRIES; i++) {
    const before = fs.statSync(a);
    if (before.nlink > 1) throw new Refuse(tr`하드 링크 파일은 소유 경계를 검사할 수 없습니다: ${r}`, 8);
    const hash = crypto.createHash('sha1');
    const fd = fs.openSync(a, 'r');
    try {
      const buffer = Buffer.allocUnsafe(512 * 1024);
      let size;
      while ((size = fs.readSync(fd, buffer, 0, buffer.length, null)) > 0) hash.update(buffer.subarray(0, size));
    } finally { fs.closeSync(fd); }
    after = fs.statSync(a);
    if (before.size === after.size && before.mtimeMs === after.mtimeMs && before.ctimeMs === after.ctimeMs) return hash.digest('hex');
  }
  return `unstable:${after.size}:${after.mtimeMs}`;
}

/** git이 무시하는 폴더(dist/ 등, 끝에 /). 협업·권한 파일이 있는 .hc/·.claude/ 는 무시 대상이어도 감시한다. git 저장소가 아니면 없음. */
function ignoredDirs(root) {
  const git = (args, input) => {
    const r = spawnSync('git', ['-C', root, '-c', 'core.fsmonitor=false', ...args], { cwd: SAFE_CWD, input, encoding: 'utf8', maxBuffer: 1 << 28, windowsHide: true });
    return r.status === 0 ? r.stdout.split('\0').filter(Boolean) : [];
  };
  const dirs = git(['ls-files', '--others', '--ignored', '--exclude-standard', '--directory', '-z']).filter((p) => p.endsWith('/') && !/^\.(hc|claude)\//i.test(p));
  // 안의 파일이 모두 무시돼 묶여 나온 폴더는 빼고, 폴더 자체가 무시 대상인 것만 남긴다(나중에 생긴 파일을 놓치지 않게).
  return dirs.length ? git(['check-ignore', '-z', '--stdin'], dirs.join('\0')).map(norm) : [];
}

/** 커밋되지 않는 무시 규칙(.git/info/exclude, core.excludesFile)의 식별값. 이 규칙으로 폴더를 검사에서 숨기면 변경으로 드러나게 한다. */
function localIgnoreHash(root) {
  const git = (...args) => { const r = spawnSync('git', ['-C', root, ...args], { cwd: SAFE_CWD, encoding: 'utf8', windowsHide: true }); return r.status === 0 ? r.stdout.trim() : ''; };
  const exclude = git('rev-parse', '--git-path', 'info/exclude');
  if (!exclude) return null;   // git 저장소가 아니다
  const personal = git('config', '--type=path', '--get', 'core.excludesFile') || path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'git', 'ignore');
  const read = (p) => { try { return fs.readFileSync(path.resolve(root, p), 'utf8'); } catch { return ''; } };
  return crypto.createHash('sha1').update(JSON.stringify([read(exclude), personal, read(personal)])).digest('hex');
}

export function scan(root = ROOT) {
  const ignored = new Set(ignoredDirs(root));
  const snap = Object.create(null);
  const rules = localIgnoreHash(root);
  if (rules) snap['.git/info/exclude'] = rules;
  const seen = new Map();
  const walk = (abs, rel) => {
    const names = fs.readdirSync(abs, { withFileTypes: true });
    for (const d of names) {
      if (SKIP_NAME.has(d.name)) continue;
      const r = rel ? `${rel}/${d.name}` : d.name;
      const key = r;   // 실제 경로를 보존하고 소유 비교용 정규화와 분리한다.
      if (hasSkippedPrefix(key)) continue;
      const canonical = norm(key);
      if (seen.has(canonical)) throw new Refuse(tr`정규화하면 같은 경로가 되는 파일을 검사할 수 없습니다: ${seen.get(canonical)} ↔ ${key}`, 8);
      seen.set(canonical, key);
      const a = path.join(abs, d.name);
      if (d.isSymbolicLink()) snap[key] = `link:${fs.readlinkSync(a)}`;   // 따라가지 않고 가리키는 곳만 비교한다
      else if (d.isDirectory()) { if (!ignored.has(`${canonical}/`)) walk(a, r); }
      else if (d.isFile()) {
        snap[key] = hashStable(a, r);
      }
    }
  };
  walk(root, '');
  return snap;
}

// ---------- 검사 증거 ----------
// git이 무시하는 파일(빌드 산출물 등)은 검사 도중 바뀌는 것이 정상이라 소스 식별값에서 뺀다. git 저장소가 아니면 빼지 않는다.
function sourceOf(now) {
  const files = Object.keys(now);
  const r = spawnSync('git', ['-C', ROOT, 'check-ignore', '-z', '--stdin'], { cwd: SAFE_CWD, input: files.join('\0'), encoding: 'utf8', maxBuffer: 1 << 28, windowsHide: true });
  const ignored = new Set(r.status === 0 ? r.stdout.split('\0') : []);
  return Object.fromEntries(files.filter((k) => !ignored.has(k)).map((k) => [k, now[k]]));
}
// 공유 폴더라 작업 판정은 그 작업의 담당 파일만 본다(다른 작업의 변경으로 무효가 되지 않게).
// 통합 검사와 담당 파일이 없는 작업은 프로젝트 전체를 본다.
function sourceKey(rec, source) {
  const files = Object.keys(source).filter((k) => !rec?.scope.entries.length || covers(rec.scope.entries, k)).sort();
  if (files.some((k) => isUnstable(source[k]))) return null;
  return crypto.createHash('sha256').update(JSON.stringify([configText(ROOT), files.map((k) => [k, source[k]])])).digest('hex');
}

// ---------- 작업 기록 ----------
const f = (id, ext) => path.join(ext.endsWith('.json') ? recordsDir(ROOT) : TASKS, `${id}.${ext}`);
const validId = (id) => typeof id === 'string' && /^[A-Za-z0-9._-]+$/.test(id) && id !== '.' && id !== '..';
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const validDate = (value) => typeof value === 'string' && Number.isFinite(Date.parse(value));
const validHashes = (value) => isObject(value) && Object.values(value).every((hash) => typeof hash === 'string');
const validScope = (scope) => isObject(scope) && ['applied', 'none', 'unparsed'].includes(scope.status) &&
  typeof scope.raw === 'string' && Array.isArray(scope.entries) && scope.entries.every((entry) =>
    isObject(entry) && typeof entry.p === 'string' && entry.p.length > 0 && typeof entry.dir === 'boolean');
const readJson = (p, valid) => {
  try {
    const item = fs.lstatSync(p, { throwIfNoEntry: false });
    if (!item) return null;
    if (item.isFile()) {
      const value = JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
      if (isObject(value) && valid(value)) return value;
    }
  } catch (e) {
    if (['EPERM', 'EACCES'].includes(e.code)) throw e;   // 샌드박스: 아래 CLI 가 따로 안내한다
  }   // 해석할 수 없는 기록도 판정 불가다
  throw new Refuse(tr`판정 불가: 기록을 읽을 수 없거나 형식이 올바르지 않습니다: ${p}`, 8);
};
/** 기록 폴더를 처음 만들 때 옛 위치(.hc/tasks)의 기록을 한 번만 옮겨 담는다(원본은 남는다). */
function ensureState() {
  const dir = stateDir(ROOT);
  if (fs.existsSync(dir)) return;
  const tmp = `${dir}.${process.pid}.tmp`;
  fs.mkdirSync(tmp, { recursive: true, mode: 0o700 });
  for (const n of fs.existsSync(TASKS) ? fs.readdirSync(TASKS) : []) if (/\.(scope|verified|released)\.json$/.test(n)) fs.copyFileSync(path.join(TASKS, n), path.join(tmp, n));
  try { fs.renameSync(tmp, dir); } catch (e) { fs.rmSync(tmp, { recursive: true, force: true }); if (!fs.existsSync(dir)) throw e; }   // 동시에 실행한 다른 명령이 먼저 만들었다
}
const LOCK_WAIT = Number(process.env.HC_LOCK_WAIT_MS) || 60_000;   // 시험에서만 줄인다
/** 예약은 겹침을 본 뒤에 기록을 쓰므로 한 번에 하나만 한다. 동시에 부르면 둘 다 통과하지 않게 차례를 기다린다. */
async function withLock(work) {
  ensureState();
  const lock = path.join(stateDir(ROOT), 'reserve.lock'), reap = `${lock}.reap`;
  const take = (file) => {   // 이미 있으면 그 오류를 돌려준다
    try { fs.writeFileSync(file, String(process.pid), { flag: 'wx' }); return null; }
    catch (e) { if (e.code === 'EEXIST' || (WIN && ['EPERM', 'EBUSY'].includes(e.code))) return e; throw e; }
  };
  const dead = () => { try { const owner = Number(fs.readFileSync(lock, 'utf8')); return owner > 0 && !alive(owner); } catch { return false; } };
  for (const end = Date.now() + LOCK_WAIT; ; await sleep(100)) {
    const busy = take(lock);
    if (!busy) break;
    // 죽은 잠금은 한 명만, 다시 확인하고 치운다. 둘이 함께 치우면 그사이 다른 예약이 잡은 잠금까지 지운다.
    if (dead() && !take(reap)) { try { if (dead()) fs.rmSync(lock, { force: true }); } finally { fs.rmSync(reap, { force: true }); } continue; }
    if (Date.now() < end) continue;
    if (busy.code !== 'EEXIST') throw busy;
    throw new Refuse(tr`다른 예약이 끝나지 않아 멈췄습니다. 실행 중인 예약이 없으면 다음을 모두 지우고 다시 하세요: ${[lock, reap].filter((p) => fs.existsSync(p)).join(', ')}`, 1);
  }
  try { return work(); } finally { fs.rmSync(lock, { force: true }); }
}
const writeJson = (id, ext, o) => {
  ensureState();
  const p = f(id, ext);
  const tmp = `${p}.${process.pid}.${crypto.randomUUID()}.tmp`;
  const fd = fs.openSync(tmp, 'wx');
  try {
    try {
      fs.writeFileSync(fd, JSON.stringify(o, null, 1));
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmp, p);
  } catch (error) {
    try { fs.unlinkSync(tmp); } catch { /* 최초 저장 오류를 호출자에게 전달한다. */ }
    throw error;
  }
};
const load = (id) => readJson(f(id, 'scope.json'), (r) =>
  validId(r.id) && r.id === id && typeof r.target === 'string' && r.target.length > 0 &&
  ['task', 'claim'].includes(r.kind) && validId(r.root) && (r.fixOf === null || validId(r.fixOf)) &&
  Number.isInteger(r.attempt) && r.attempt >= 0 && r.attempt <= MAX_FIX && validDate(r.startedAt) &&
  validScope(r.scope) && validHashes(r.baseline));
const readEndings = (id) => ({
  // 형식 기준은 team.mjs readEndings 와 같고, 깨졌으면 판정 불가로 멈춘다.
  verified: readJson(f(id, 'verified.json'), (v) => validEnding('verified', v)),
  released: readJson(f(id, 'released.json'), (r) => validEnding('released', r)),
});
const isDone = (id) => {
  const { verified, released } = readEndings(id);
  return Boolean(verified || released);
};

export function reportStatus(id) {
  try {
    const first = fs.readFileSync(path.join(REPORTS, `${id}.md`), 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0];
    const m = first.match(/^\[hc-report\] id=([A-Za-z0-9._-]+) status=(done|failed|blocked)(?:\s|$)/);
    return m && m[1] === id ? m[2] : 'unknown';
  } catch { return null; }
}
/** 검토 보고의 '판정:'. 판정 줄이 없으면 null. */
function verdictOf(id) {
  if (!reportStatus(id)) return null;
  return verdictIn(fs.readFileSync(path.join(REPORTS, `${id}.md`), 'utf8'));
}
/** 검토·검증 보고를 받아들이지 않을 이유. 없으면 null. */
function verdictProblem(rec) {
  if (recordState(rec, {}) !== 'done') return null;
  const verdict = verdictOf(rec.id);
  if (verdict === '불합격' || (verdict === '조건부' && isReadOnly(rec))) return verdict;
  return !verdict && ['검토', '검증'].includes(rec.mode) ? '판정 없음' : null;
}
export function stateOf(rec) {
  return recordState(rec, readEndings(rec.id));
}
function recordState(rec, { verified, released }) {
  if (released) return 'released';
  if (verified) return 'verified';
  if (rec.kind === 'claim') return 'working';
  const r = reportStatus(rec.id);
  if (r) return r;
  // 아직 보내지 않았거나(기록 없음) 상대가 받았는지 확인하지 못했으면(PENDING=1) pending
  try { return /^PENDING=1\r?$/m.test(fs.readFileSync(f(rec.id, 'env'), 'utf8')) ? 'pending' : 'working'; } catch { return 'pending'; }
}
function allRecords() {
  let names = [];
  const dir = recordsDir(ROOT);
  try { names = fs.readdirSync(dir); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  return names.filter((n) => n.endsWith('.scope.json')).map((n) => load(n.slice(0, -'.scope.json'.length))).filter(Boolean)
    .sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
}
/** 이 터미널이 맡고 아직 보고하지 않은 작업 ID. 없으면 null. */
export function openTaskOf(address) {
  const record = allRecords().find((r) => r.kind === 'task' && r.target === address && ['working', 'pending'].includes(stateOf(r)));
  if (record) return record.id;
  // 관제실과 PM의 환경 변수가 달라 예약 기록 폴더가 어긋나도, 보낸 기록(.env)만 있고 보고가 없으면 열린 작업으로 본다.
  const sent = (fs.existsSync(TASKS) ? fs.readdirSync(TASKS) : []).filter((n) => n.endsWith('.env')).map((n) => n.slice(0, -4));
  return sent.find((id) => validId(id) && fs.readFileSync(f(id, 'env'), 'utf8').split(/\r?\n/).includes(`TARGET=${address}`) && !reportStatus(id) && !isDone(id)) ?? null;
}
const active = (exceptRoot) => allRecords().filter((r) => !isDone(r.id) && r.root !== exceptRoot);

const READ_ONLY = ['검증', '검토', '조사'];
/** 지시문의 '모드:'·'검증 수준:' 줄. 없으면 구현·프로젝트 설정을 따른다. */
function directive(body) {
  const pick = (name) => field(body, name)?.match(/^[^\s(]*/)[0] ?? null;
  const mode = valueOf(pick('모드') ?? '구현'), level = pick('검증 수준');
  if (!['구현', ...READ_ONLY].includes(mode)) throw new Refuse(tr`모드: 는 구현 | ${READ_ONLY.map(tr).join(' | ')} 중 하나여야 합니다: ${mode || tr`(빈 값)`}`, 1);
  if (level !== null && !LEVELS.includes(level)) throw new Refuse(tr`검증 수준: 은 ${LEVELS.join(' | ')} 중 하나여야 합니다: ${level || tr`(빈 값)`}`, 1);
  return { mode, level };
}
/** 팀 설정에 따라 새 지시를 보내도 되는지 본다. 보고가 온 작업은 verify 전이어도 자리를 차지하지 않는다. */
function checkTeam(id, name) {
  const team = loadTeam(ROOT);
  if (!team) return;
  if (team.mode === 'solo') throw new Refuse(tr`단독 방식(.hc/team.json 의 mode=solo)이라 위임하지 않습니다. 직접 작업은 claim 으로 예약하세요.`);
  const role = roleOf(name, team.roles);
  if (role && !team.roles[role].on && role !== 'art') throw new Refuse(tr`${role} 는 꺼 둔 역할입니다(.hc/team.json 의 roles). 켜져 있는 다른 담당에게 보내거나 직접 claim 으로 예약하고 하세요.`);
  const busy = allRecords().filter((r) => r.kind === 'task' && r.id !== id && ['working', 'pending'].includes(stateOf(r)));
  if (busy.length >= team.workers) {
    throw new Refuse(tr`동시 위임 한도 ${team.workers}개(.hc/team.json 의 workers)에 도달했습니다.${busy.length ? tr`\n${busy.map((r) => `  ${r.id} (${r.target}, ${stateOf(r)})`).join('\n')}\n끝나기를 기다리거나, 보내지 않은 작업이면 release 하세요.` : ''}`);
  }
}

const git = (...args) => { const r = spawnSync('git', ['-C', ROOT, ...args], { cwd: SAFE_CWD, encoding: 'utf8', windowsHide: true }); return r.status === 0 ? r.stdout.trim() : ''; };
const headCommit = () => git('rev-parse', '--verify', 'HEAD');
/** 읽기 전용 지시에 붙일 기준 커밋. 검토하는 동안 HEAD가 옮겨 가도 같은 내용을 보게 한다. git 저장소가 아니거나 커밋이 없으면 빈 문자열.
 *  작업 폴더와 비교하는 git 명령(status·diff)은 저장소 설정의 필터·서브모듈·원격 명령을 실행하므로 쓰지 않는다. */
function baseline() {
  const head = headCommit();
  return head && tr`\n[기준 커밋] ${head} (${git('branch', '--show-current') || tr`브랜치 없음`}). 지시문의 HEAD·최신 커밋은 이 커밋을 뜻한다. 작업 폴더에는 커밋하지 않은 변경이 있을 수 있다.`;
}

function reserve({ id, target, name, body, fixOf, kind }) {
  if (fs.existsSync(f(id, 'env'))) throw new Refuse(tr`이미 보낸 작업ID입니다: ${id}`, 1);
  const scope = parseScope(body);
  if (scope.status === 'unparsed') throw new Refuse(tr`담당 파일을 경로로 해석할 수 없어 예약하지 않습니다: ${scope.raw || tr`(빈 값)`}\n형식: "담당 파일: src/a.js, test/", 고칠 파일이 없으면 "담당 파일: 없음" (괄호 설명은 한 칸 띄어서, 공백이 있는 이름은 이미 있는 파일만, 링크를 거치는 경로는 실제 경로로)`, 8);
  if (scope.status === 'none') throw new Refuse(tr`'담당 파일:' 줄이 없어 보내지 않습니다. 고칠 파일을 적으세요: "담당 파일: src/a.js, test/", 없으면 "담당 파일: 없음"`, 8);
  const { mode, level } = kind === 'claim' ? { mode: '구현', level: null } : directive(body);
  if (READ_ONLY.includes(mode) && scope.entries.length) throw new Refuse(tr`모드: ${tr(mode)} 는 읽기 전용입니다. '담당 파일: 없음' 으로 보내세요.`);
  const existing = load(id);
  if (existing) {
    if (isDone(id) || reportStatus(id) || existing.target !== target || existing.fixOf !== (fixOf || null) || JSON.stringify(existing.scope) !== JSON.stringify(scope)) throw new Refuse(tr`이미 예약된 작업ID입니다: ${id}`, 1);
  } else if (isDone(id)) {
    throw new Refuse(tr`이미 끝난 작업ID입니다: ${id}`, 1);
  }
  if (kind !== 'claim') checkTeam(id, name);
  let root = existing?.root ?? id, attempt = existing?.attempt ?? 0;
  if (fixOf && !existing) {
    const old = load(fixOf);
    if (!old) throw new Refuse(tr`--fix-of 대상 기록이 없습니다: ${fixOf}`, 1);
    if (readEndings(fixOf).verified) throw new Refuse(tr`${fixOf} 는 이미 verified 입니다. 새 문제면 --fix-of 없이 새 작업으로 보내세요.`);
    const family = allRecords().filter((r) => r.root === old.root);
    const latest = family.reduce((a, b) => a.attempt >= b.attempt ? a : b);
    if (latest.id !== fixOf) throw new Refuse(tr`수정은 계열의 마지막 작업 ${latest.id} 에서만 이어갈 수 있습니다.`);
    if (!['done', 'failed', 'blocked'].includes(reportStatus(fixOf))) throw new Refuse(tr`${fixOf} 의 최종 보고를 먼저 확인하세요.`);
    root = old.root; attempt = old.attempt + 1;
    if (attempt > MAX_FIX) {
      throw new Refuse(tr`중단: ${root} 계열의 자동 수정이 이미 ${MAX_FIX}회입니다(${fixOf} 까지). 더 재지시하지 말고 원인과 시도 내역을 사용자에게 보고하세요.`);
    }
  }
  const hits = [];
  for (const r of active(root)) {
    if (r.id === id || r.scope.status !== 'applied') continue;
    const o = overlaps(scope.entries, r.scope.entries);
    if (o) hits.push(`  ${r.id} (${r.target}, ${stateOf(r)}): ${o}`);
  }
  if (hits.length) throw new Refuse(tr`범위 겹침: ${id} 의 담당 파일이 진행 중인 작업과 겹칩니다. 순서를 나누거나 범위를 조정하세요.\n${hits.join('\n')}`);
  if (existing) return { root: existing.root, attempt: existing.attempt, mode };
  writeJson(id, 'scope.json', { id, target, kind: kind || 'task', root, fixOf: fixOf || null, attempt, mode, level, scope, head: headCommit(), baseline: scan(), startedAt: new Date().toISOString() });
  return { root, attempt, mode };
}

/** 기준선 이후 변경을 분류한다. */
export function classify(id) {
  const rec = load(id);
  if (!rec) throw new Refuse(tr`예약 기록이 없습니다: ${id} (task send 로 보낸 작업이 아니거나 scope.mjs 가 없던 때의 작업)`, 1);
  const now = scan();
  const keys = new Set([...Object.keys(rec.baseline), ...Object.keys(now)]);
  const others = allRecords().map((r) => {
    const { verified, released } = readEndings(r.id);
    return { r, ended: verified || released };
  }).filter(({ r, ended }) => r.id !== id && r.scope.status === 'applied' && (!ended || Date.parse(ended.at) >= Date.parse(rec.startedAt)));
  const rows = [];
  for (const k of [...keys].sort()) {
    const a = hashAt(rec.baseline, k), b = hashAt(now, k);
    if (same(a, b)) continue;
    const kindOf = a === undefined ? tr`추가` : b === undefined ? tr`삭제` : tr`변경`;
    let where;
    if (rec.scope.status === 'applied' && covers(rec.scope.entries, k)) where = 'own';
    else {
      const o = others.filter(({ r, ended }) => covers(r.scope.entries, k) &&
        (!ended || same(hashAt(ended.hashes, k), b ?? null)))
        .map(({ r }) => r.id);
      where = o.length ? `other:${o.join(',')}` : 'unowned';
    }
    rows.push({ file: k, kind: kindOf, gone: b === undefined, where });
  }
  return { rec, rows, now };
}

// 고치면 검사가 느슨해질 수 있는 파일. 정상적인 변경도 많아 막지 않고 알리기만 한다. shortcut: 이름으로만 고르므로 다른 이름의 설정은 모른다. 코드 속 예외는 아래 contentNotes 가 본다.
const CHECK_CONFIG = new RegExp(`(^|/)(${[
  '\\.?(eslint|prettier|stylelint|markdownlint|oxlint|commitlint|jshint|nyc|c8|pylint)(rc|ignore|-cli2|\\.config)(\\.[\\w-]+)*',
  '\\.(flake8|coveragerc|ruff|biome|golangci|rubocop|markdownlint|markdownlint-cli2|oxlintrc|shellcheckrc)(\\.[\\w-]+)*', '(biome|ruff|golangci)\\.(jsonc?|toml|ya?ml)',
  '(vite|vitest|jest|playwright|cypress|karma|ava|webdriver|wdio)\\.(config|workspace)(\\.[\\w-]+)+', '\\.mocharc(\\.\\w+)?', '(ts|js)config(\\.[\\w-]+)*\\.json',
  'package\\.json', 'pyproject\\.toml', 'setup\\.cfg', 'tox\\.ini', 'pytest\\.ini', '\\.?mypy\\.ini', 'phpunit\\.xml(\\.dist)?', 'phpstan\\.neon(\\.dist)?', 'makefile', '\\.pre-commit-config\\.ya?ml',
].join('|')})$|^\\.github/workflows/|^\\.husky/|^\\.hc/harness\\.json$`, 'i');
export const isCheckConfig = (file) => CHECK_CONFIG.test(file);

// 바뀐 파일의 내용에서 새로 생긴 줄만 알린다. shortcut: 모양이 분명한 것만 찾으므로 알림이 없다고 안전한 것은 아니다. 약해진 단언은 QA가 본다.
const BYPASS = /\b(?:test|it|describe|suite|context|t)(?:\.concurrent)?\.(?:skip|only|fixme|skipIf|runIf)\b|\bx(?:it|describe|test)\(|\bpytest\.(?:mark\.)?(?:skip|xfail)|@unittest\.skip|@(?:Disabled|Ignore)\b|\bt\.Skip(?:Now)?\(|#\[ignore\b|eslint-disable|@ts-(?:ignore|nocheck|expect-error)|biome-ignore|# ?noqa\b|# ?type: ?ignore|\bnolint\b|pylint: ?disable|rubocop:disable|(?:istanbul|c8|v8) ignore/;
const BYPASS_IN_TEST = /(?<![.\w])f(?:it|describe)\(|\bskip: ?true\b|\b(?:test|it)\.todo\b/;   // 일반 코드에도 흔한 모양이라 시험 파일에서만 본다
const SECRETS = [
  ['Anthropic', /\bsk-ant-[\w-]{20,}/], ['OpenAI', /\bsk-(?:proj-[\w-]{20,}|[A-Za-z0-9]{20,})/], ['GitHub', /\bgh[pousr]_[A-Za-z0-9]{36}|\bgithub_pat_\w{40,}/],
  ['AWS', /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/], ['Google', /\bAIza[\w-]{35}/], ['Slack', /\bxox[abprs]-[\w-]{10,}/],
  ['Stripe', /\b[sr]k_live_[A-Za-z0-9]{16,}/], ['Supabase', /\bsb_secret_[\w-]{20,}/], ['npm', /\bnpm_[A-Za-z0-9]{36}\b/], ['GitLab', /\bglpat-[\w-]{20,}/], ['private key', /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----/],
];
const TEST_FILE = /(^|\/)test(-[^/]+)?\.[cm]?[jt]sx?$|(^|\/)(tests?|__tests__|specs?)\/|[._-](test|spec)\.\w+$|(^|\/)test_[^/]+\.py$/i;
const MAX_TEXT = 1 << 20;
/** 검사를 건너뛰게 하는 표시와 비밀 키 모양이 새로 생긴 자리. 비밀 값은 절대 돌려주지 않는다. git이 무시하는 파일(.env 등)은 보지 않는다. */
function contentNotes(rec, rows, now) {
  const mine = rows.filter((r) => !r.where.startsWith('other:') && !r.file.startsWith('.git/'));
  const visible = new Set(Object.keys(sourceOf(Object.fromEntries(mine.map((r) => [r.file, r.kind])))));
  const bypass = [], secrets = [];
  // 작업을 시작할 때의 커밋에 있던 내용. 필터를 실행하지 않는 cat-file 로 읽고, 없는 객체를 원격에서 받지 않는다.
  const committed = (file) => {
    const r = spawnSync('git', ['-C', ROOT, 'cat-file', 'blob', `${rec.head || 'HEAD'}:./${file}`], { cwd: SAFE_CWD, env: { ...process.env, GIT_NO_LAZY_FETCH: '1' }, maxBuffer: 1 << 28, windowsHide: true });
    return r.status === 0 ? r.stdout : null;
  };
  const linesOf = (blob) => (blob ? blob.toString('utf8').split(/\r?\n/).map((l) => l.trim()) : []);
  const sha1 = (data) => crypto.createHash('sha1').update(data).digest('hex');
  // 이름만 바꾼 시험 파일은 지운 것이 아니다. 최상위 폴더와 시험 이름 형식(test_, .test.js 등)이 그대로인 것만, 새 파일 하나에 지운 파일 하나씩 짝짓는다.
  const testKey = (file, hash) => `${hash} ${file.includes('/') ? file.split('/', 1)[0] : ''} ${/(^|\/)test_[^/]+$/i.test(file)} ${file.match(/(?:[._-](?:test|spec))?\.\w+$/i)?.[0]}`;
  const created = mine.filter((r) => !r.gone && visible.has(r.file) && TEST_FILE.test(r.file) && hashAt(rec.baseline, r.file) === undefined).map((r) => testKey(r.file, hashAt(now, r.file)));
  // 지워진 파일의 줄: 옮긴 줄을 새것으로 보지 않는다. 모든 새 파일이 나눠 써서, 여러 곳에 복사한 줄은 하나만 빠진다.
  const isDocFile = (file) => /\.(md|mdx|txt|rst)$/i.test(file);
  let moved = null;   // 파일마다 git을 부르므로 필요할 때 한 번만 만든다
  const movedLines = () => {
    if (moved) return moved;
    const gone = mine.filter((r) => r.gone).map((r) => ({ doc: isDocFile(r.file), lines: linesOf(committed(r.file)) }));
    return moved = new Map([[bypass, gone.flatMap((g) => (g.doc ? [] : g.lines))], [secrets, gone.flatMap((g) => g.lines)]]);
  };
  for (const { file, gone } of mine) {
    if (!visible.has(file)) continue;
    if (gone) {
      const i = created.indexOf(testKey(file, hashAt(rec.baseline, file)));
      if (i >= 0) created.splice(i, 1); else if (TEST_FILE.test(file)) bypass.push(tr`${file}(시험 파일 삭제)`);
      continue;
    }
    let lines;
    try {
      const at = path.join(ROOT, file), info = fs.lstatSync(at);
      if (!info.isFile() || info.size > MAX_TEXT) continue;
      const text = fs.readFileSync(at, 'utf8');
      if (text.includes('\0')) continue;
      lines = text.split(/\r?\n/);
    } catch { continue; }   // 그사이 지워졌거나 읽을 수 없으면 범위 검사가 알린다
    const isDoc = isDocFile(file);
    const found = lines.flatMap((line, i) => [
      ...(!isDoc && (BYPASS.test(line) || (TEST_FILE.test(file) && BYPASS_IN_TEST.test(line))) ? [{ line, at: `${file}:${i + 1}`, list: bypass }] : []),
      ...SECRETS.filter(([, shape]) => shape.test(line)).slice(0, 1).map(([kind]) => ({ line, at: `${file}:${i + 1}(${kind})`, list: secrets })),
    ]);
    if (!found.length) continue;
    const old = committed(file), start = hashAt(rec.baseline, file);
    // 예약에는 내용이 아니라 해시만 있다. 시작할 때의 파일이 커밋과 달랐으면(또는 커밋이 없으면) 어느 줄이 새것인지 알 수 없다.
    const known = start === undefined || (old && [sha1(old), sha1(old.toString('utf8').replace(/\r?\n/g, '\r\n'))].includes(start));
    const before = old || start !== undefined ? new Map([[bypass, linesOf(old)], [secrets, linesOf(old)]]) : movedLines();
    for (const { line, at, list } of found) {
      const rest = before.get(list), i = rest.indexOf(line.trim());
      if (i >= 0) rest.splice(i, 1);   // 같은 줄을 하나 더 늘린 것은 새것이다
      else list.push(known ? at : tr`${at}(작업 전부터 있던 줄일 수 있음)`);
    }
  }
  const show = (list) => list.slice(0, 5).join(', ') + (list.length > 5 ? tr` 외 ${list.length - 5}개` : '');
  return [
    ...(bypass.length ? [tr`주의: 검사를 건너뛰게 할 수 있는 표시가 새로 생겼습니다: ${show(bypass)}. 문제를 고치는 대신 검사를 피하지 않았는지 확인하세요.`] : []),
    ...(secrets.length ? [tr`주의: 비밀 키로 보이는 값이 새로 생겼습니다: ${show(secrets)}. 진짜 키면 커밋하지 말고 지운 뒤 새로 발급하세요(값은 표시하지 않음).`] : []),
  ];
}

function cmdCheck(id, { quiet, classified } = {}) {
  const { rec, rows, now } = classified || classify(id);
  const lines = [tr`검사: ${id} (${rec.target}) 범위=${rec.scope.status === 'applied' ? rec.scope.entries.map((e) => e.p + (e.dir ? '/' : '')).join(', ') || tr`(없음)` : tr`미적용`}`];
  const ignored = rec.scope.entries.length ? ignoredDirs(ROOT) : [];
  const excluded = rec.scope.entries.filter((entry) => hasSkippedPrefix(entry.p) || ignored.some((dir) => under(entry.p, dir)));
  if (!rows.length && (!excluded.length || excluded.length < rec.scope.entries.length)) {
    lines.push(tr`  기준선 이후 바뀐 파일 없음`);
  }
  if (excluded.length) {
    const paths = excluded.map((entry) => entry.p + (entry.dir ? '/' : '')).join(', ');
    lines.push(tr`참고: 담당 범위 중 ${paths} 는 스냅샷 제외 경로라 검사하지 않았습니다. 보고의 파일 경로를 직접 확인하세요.`);
  }
  for (const r of rows) {
    const tag = r.where === 'own' ? tr`범위 안` : r.where === 'unowned' ? tr`범위 밖 ✗` : tr`다른 작업 범위(${r.where.slice(6)})`;
    lines.push(`  ${r.kind} ${r.file}  — ${tag}`);
  }
  const loosened = rows.filter((r) => !r.where.startsWith('other:') && isCheckConfig(r.file));
  const notes = contentNotes(rec, rows, now);
  if (loosened.length) notes.unshift(tr`주의: 검사 설정이 들어 있을 수 있는 파일이 바뀌었습니다: ${loosened.map((r) => `${r.file}(${r.kind})`).join(', ')}. 코드를 고치는 대신 검사를 느슨하게 하지 않았는지 diff로 확인하세요.`);
  lines.push(...notes);
  const unowned = rows.filter((r) => r.where === 'unowned').length;
  let code = 0;
  if (rec.scope.status !== 'applied') { lines.push(tr`판정 불가: 담당 파일을 해석할 수 없어 범위 검사를 할 수 없습니다(직접 diff로 확인).`); code = 8; }
  else if (unowned) { lines.push(tr`범위 밖 변경 ${unowned}건: 통합을 멈추고 누가 바꿨는지 확인하세요(공유 폴더라 변경자는 도구로 알 수 없음).`); code = 7; }
  else lines.push(tr`범위 밖 변경 없음.`);
  const text = lines.join('\n');
  fs.mkdirSync(TASKS, { recursive: true });   // 첫 send 전에는 없다
  fs.writeFileSync(f(id, 'check.txt'), text + '\n');
  if (!quiet) out(text); else if (quiet === 'notes' && notes.length) out(notes.join('\n'));
  return code;
}

async function cmdTest(id, full) {
  const rec = id === null ? null : load(id);
  if (id !== null && !rec) throw new Refuse(tr`예약 기록이 없습니다: ${id}`, 1);
  planOf(ROOT, full);   // 설정 오류는 파일을 읽기 전에 알린다
  const seen = [];
  const { status } = await runChecks(ROOT, { id, full, keyOf: () => { seen.push(sourceOf(scan())); return sourceKey(rec, seen.at(-1)); } });
  const [before, after] = seen;
  const result = judge(ROOT, id, sourceKey(rec, after)).status;
  out(tr`검사 결과: ${id ?? tr`통합`} ${result}`);
  if (result === 'NOT_VERIFIED') {
    const moved = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((k) => !same(hashAt(before, k), hashAt(after, k)));
    err(tr`검사 도중 소스가 바뀌었거나 기록이 온전하지 않아 통과로 보지 않습니다.${moved.length ? tr` 바뀐 파일: ${moved.slice(0, 5).join(', ')}${moved.length > 5 ? tr` 외 ${moved.length - 5}개` : ''}` : ''}`);
  }
  return { fail: 1, timeout: 124, cancelled: 130 }[status] ?? (['PASS', 'PARTIAL'].includes(result) ? 0 : 9);
}

async function cmdVerify(id, note, manual) {
  const rec = load(id);
  if (!rec) throw new Refuse(tr`예약 기록이 없습니다: ${id}`, 1);
  const st = stateOf(rec);
  if (st === 'verified' || st === 'released') throw new Refuse(tr`${id} 는 이미 ${st} 입니다.`);
  if (rec.kind !== 'claim' && st !== 'done') throw new Refuse(tr`${id} 의 보고 상태가 ${st} 입니다. done 보고만 verified 로 기록할 수 있습니다.`);
  const problem = verdictProblem(rec);
  if (problem) throw new Refuse(tr`${id} 의 검토 결과가 '${tr(problem)}'이라 verified 로 기록하지 않습니다. 보고를 읽고 처리한 뒤 release ${id} <처리 결과> 로 닫으세요.`);
  let classified;
  const checkScope = (quiet) => {
    classified = classify(id);
    const code = cmdCheck(id, { classified, quiet });
    if (code !== 0) throw new Refuse(tr`범위 검사가 통과하지 않아 verified 로 기록하지 않습니다.`, code);
  };
  checkScope();
  let evidence = null;   // harness.json 이 없는 프로젝트는 증거를 요구하지 않는다
  if (manual) evidence = { status: 'MANUAL', run: null };
  else if (configText(ROOT) !== null) {
    planOf(ROOT, false);   // 필요한 경로(requires)가 사라졌으면 예전 통과 기록도 믿지 않는다
    const full = (rec.level ?? loadTeam(ROOT)?.verification) === 'full';
    const enough = () => {
      evidence = judge(ROOT, id, sourceKey(rec, sourceOf(classified.now)));
      return evidence.status === 'PASS' || (evidence.status === 'PARTIAL' && !full);
    };
    if (!enough()) {
      if (evidence.status === 'RUNNING') throw new Refuse(tr`${id} 의 검사가 이미 실행 중입니다. 끝난 뒤 다시 하세요.`, 9);
      out(tr`검사 증거가 부족해(${evidence.status}) 검사를 먼저 실행합니다.`);
      await cmdTest(id, full);
      checkScope(true);   // 검사 중에 바뀐 파일도 본다
      if (!enough()) throw new Refuse(tr`검사를 통과하지 못해 verified 로 기록하지 않습니다(${evidence.status}). 검사로 증명할 수 없는 작업이면 verify ${id} --manual "<확인한 내용>"`, 9);
    }
  }
  const hashes = ownedSnapshot(rec, classified.now);
  writeJson(id, 'verified.json', { at: new Date().toISOString(), note: note || '', scopeChecked: true, ...(evidence && { evidence }), hashes });
  const unstable = Object.keys(hashes).filter((k) => isUnstable(hashes[k]));
  out(`verified: ${id}${evidence ? ` [${evidence.status}]` : tr` [검사 없음: .hc/harness.json 이 없어 증거를 확인하지 않았습니다]`}${unstable.length ? tr` (경고: 계속 바뀌던 파일 ${unstable.join(', ')} 은 내용 해시가 없어 status 에서 항상 변경됨으로 표시)` : ''}`);
  return 0;
}

/** 담당 파일이 없거나 증거 폴더(.hc/qa/)뿐인 지시. 고친 파일이 없으므로 확정할 결과도 없다. */
const isReadOnly = (rec) => rec.kind === 'task' && rec.scope.status === 'applied' && rec.scope.entries.every((e) => under(e.p, '.hc/qa'));

/** 끝난 읽기 전용 작업의 예약을 닫는다. 검증 기록이 아니므로 verified 가 아닌 released 로 남긴다. 해당하지 않으면 아무것도 하지 않는다. */
function cmdSettle(id) {
  const rec = load(id);
  if (!rec || !isReadOnly(rec) || stateOf(rec) !== 'done') return 0;
  const problem = verdictProblem(rec);
  if (problem) {
    out(tr`예약 유지: ${id} 의 검토 결과가 '${tr(problem)}'입니다. ${problem === '불합격' ? tr`지적을 고치고 다시 검토받은` : problem === '조건부' ? tr`남은 지적을 고치거나 미루기로 정한` : tr`보고 요약에서 '판정: 통과 | 조건부 | 불합격' 줄을 찾지 못했습니다. 보고를 읽고 판단한`} 뒤 release ${id} <처리 결과> 로 닫으세요.`);
    return 0;
  }
  const classified = classify(id);
  cmdCheck(id, { classified, quiet: 'notes' });
  // 공유 폴더라 다른 사람이 바꾼 것이 대부분이다. 열어 두면 아무도 닫지 않으므로 닫되, 바뀐 파일을 알리고 사유에 남긴다.
  const strays = classified.rows.filter((r) => r.where === 'unowned').map((r) => r.file);
  const names = strays.slice(0, 5).join(', ') + (strays.length > 5 ? tr` 외 ${strays.length - 5}개` : '');
  writeJson(id, 'released.json', { at: new Date().toISOString(), reason: strays.length ? tr`읽기 전용 작업 완료(자동). 그동안 바뀐 파일 ${strays.length}개: ${names}` : tr`읽기 전용 작업 완료(자동)`, hashes: ownedSnapshot(rec, classified.now) });
  out(strays.length ? tr`예약 닫음: ${id} (읽기 전용). 주의: 그동안 예약되지 않은 파일 ${strays.length}개가 바뀌었습니다: ${names}. 이 작업이 바꾼 것이 아닌지 확인하세요(공유 폴더라 도구로는 알 수 없음).` : tr`예약 닫음: ${id} (읽기 전용, 바뀐 파일 없음)`);
  return 0;
}

function cmdStatus(all) {
  const recs = allRecords().map((r) => ({ r, endings: readEndings(r.id) }));
  const now = scan();
  const source = configText(ROOT) === null ? null : sourceOf(now);
  out(recs.length ? tr`작업ID\t대상\t상태\t판정\t수정\t범위\t검사` : tr`예약 기록 없음`);
  const open = recs.filter(({ endings }) => !endings.verified && !endings.released);
  for (const { r, endings } of all ? recs : open) {
    let st = recordState(r, endings);
    if (st === 'verified') {
      const { hashes } = endings.verified;
      const current = ownedSnapshot(r, now);
      const keys = new Set([...Object.keys(current), ...Object.keys(hashes)]);
      if ([...keys].some((k) => !same(hashAt(current, k), hashAt(hashes, k)))) st = tr`verified*(이후 변경됨)`;
    }
    const fix = r.attempt ? `${r.attempt}/${MAX_FIX} ←${r.fixOf}` : '-';
    const sc = r.scope.status === 'applied' ? r.scope.entries.map((e) => e.p + (e.dir ? '/' : '')).join(', ') || tr`(없음)` : tr`미적용`;
    const ended = endings.verified || endings.released;
    const proof = endings.verified ? endings.verified.evidence?.status ?? 'NONE' : ended || !source ? '-' : judge(ROOT, r.id, sourceKey(r, source)).status;
    out(`${r.id}\t${r.target}\t${st}\t${tr(verdictOf(r.id) ?? '-')}\t${fix}\t${sc}\t${proof}`);
  }
  if (!all && open.length < recs.length) out(tr`끝난 작업 ${recs.length - open.length}개는 생략했습니다(전체: status --all).`);
  const failed = open.map(({ r }) => [r.id, verdictProblem(r)]).filter(([, problem]) => problem);
  if (failed.length) out(tr`주의: 처리하지 않은 검토가 있습니다: ${failed.map(([id, problem]) => `${id}(${tr(problem)})`).join(', ')}`);
  out(source ? tr`통합 검사: ${judge(ROOT, null, sourceKey(null, source)).status}` : tr`통합 검사: 없음 (.hc/harness.json 이 없어 검사 증거를 확인하지 않습니다)`);
  return 0;
}

// ---------- CLI ----------
async function main(argv) {
  const [cmd, ...a] = argv;
  if (cmd && cmd !== 'status' && cmd !== 'test') {
    if (!validId(a[0])) throw new Refuse(tr`작업ID는 영문·숫자·._- 조합이어야 합니다.`, 1);
    const fixIndex = a.indexOf('--fix-of');
    if (fixIndex >= 0 && !validId(a[fixIndex + 1])) throw new Refuse(tr`--fix-of 작업ID가 올바르지 않습니다.`, 1);
  }
  // 작업 기록은 PM만 바꾼다. shortcut: 팀원이 HC_TERMINAL_ID 를 지우고 부르면 알아채지 못한다. 실수와 우회 표기를 막는 용도이고, 확실히 막으려면 OS 샌드박스가 필요하다.
  if (['start', 'claim', 'sent', 'verify', 'release'].includes(cmd) && process.env.HC_TERMINAL_ID && which('hc')) {
    const role = memberRole(terminal(process.env.HC_TERMINAL_ID), rolesOf(ROOT));
    if (role && role !== 'pm') throw new Refuse(tr`${cmd} 는 PM만 실행합니다(지금 터미널: ${role}). 필요하면 보고에 적어 PM에게 요청하세요.`, 1);
  }
  const need = (n, u) => { if (a.length < n) throw new Refuse(tr`사용법: scope.mjs ${u}`, 1); };
  switch (cmd) {
    case 'start': {
      need(3, tr`start <작업ID> <대상> <지시문파일> [--fix-of <이전ID>] [--name <터미널 이름>]`);
      const [id, target, file] = a;
      if (!target) throw new Refuse(tr`작업 대상이 필요합니다.`, 1);
      const i = a.indexOf('--fix-of'); const fixOf = i >= 0 ? a[i + 1] : null;
      if (i >= 0 && !fixOf) throw new Refuse(tr`--fix-of 뒤에 이전 작업ID가 필요합니다`, 1);
      const n = a.indexOf('--name'); const name = n >= 0 ? a[n + 1] : null;
      const body = fs.readFileSync(file, 'utf8');
      const { root, attempt, mode } = await withLock(() => reserve({ id, target, name, body, fixOf }));
      if (mode === '조사') out(tr`[원인 조사] 시작 전에 ${path.join(ROOT, '.hc', 'prompts', 'investigator.md')} 를 읽고 따른다. 이 작업에서는 평소 봇 지침보다 우선한다.`);
      if (READ_ONLY.includes(mode)) out(tr`[읽기 전용] 이번 작업은 ${tr(mode)}이다. 보고와 .hc/qa/${id}/ 증거, 재현용 프로젝트 밖 임시 폴더 말고는 파일을 쓰지 않는다.${mode === '조사' ? '' : tr` 보고의 '## 요약' 첫 줄에 '판정: 통과 | 조건부 | 불합격' 중 하나만 쓰고, 설명은 다음 줄에 적는다.`}${baseline()}`);
      if (fixOf) out(tr`[수정 재지시] 이전 작업: ${fixOf} (같은 계열 ${root} 의 자동 수정 ${attempt}/${MAX_FIX}회째). 이전 지시: .hc/tasks/${fixOf}.md / 이전 보고: .hc/reports/${fixOf}.md. 이전에 시도한 방법을 반복하지 말고, 마지막 회차에 확신이 없으면 추측 수정 대신 blocked 로 보고한다.`);
      return 0;
    }
    case 'claim': {
      need(2, tr`claim <작업ID> <경로>...`);
      const [id, ...paths] = a;
      await withLock(() => reserve({ id, target: 'pm', body: tr`담당 파일: ${paths.join(', ')}`, kind: 'claim' }));
      out(tr`예약: ${id} (PM 직접 작업) ${paths.join(', ')}`);
      return 0;
    }
    case 'sent': {
      need(1, tr`sent <작업ID> (task 스크립트 내부용)`);
      const rec = load(a[0]);
      if (!rec || !fs.existsSync(f(rec.id, 'env'))) throw new Refuse(tr`전송 기록이 있어야 확정할 수 있습니다.`, 1);
      readEndings(rec.id);
      if (rec.fixOf && !isDone(rec.fixOf)) {
        const old = load(rec.fixOf);
        if (!old) throw new Refuse(tr`이전 예약 기록이 없습니다: ${rec.fixOf}`, 8);
        writeJson(rec.fixOf, 'released.json', { at: new Date().toISOString(), reason: `superseded by ${rec.id}`, hashes: ownedSnapshot(old, scan()) });
      }
      return 0;
    }
    case 'check': need(1, tr`check <작업ID>`); return cmdCheck(a[0]);
    case 'test': {
      const ids = a.filter((x) => x !== '--full');
      if (ids.length > 1 || (ids.length && (!validId(ids[0]) || ids[0].startsWith('-')))) throw new Refuse(tr`사용법: scope.mjs test [<작업ID>] [--full]`, 1);
      return cmdTest(ids[0] ?? null, a.includes('--full'));
    }
    case 'verify': {
      need(1, tr`verify <작업ID> <확인한 내용> | verify <작업ID> --manual <사유>`);
      const manual = a[1] === '--manual';
      const note = a.slice(manual ? 2 : 1).join(' ').trim();
      if (!note) throw new Refuse(tr`직접 확인한 내용을 적어야 합니다: verify <작업ID> "<확인한 내용>"`, 1);
      return cmdVerify(a[0], note, manual);
    }
    case 'release': {
      need(2, tr`release <작업ID> <사유>`);
      const rec = load(a[0]);
      if (!rec) throw new Refuse(tr`예약 기록이 없습니다: ${a[0]}`, 1);
      if (isDone(rec.id)) throw new Refuse(tr`${rec.id} 는 이미 끝난 예약입니다.`);
      writeJson(a[0], 'released.json', { at: new Date().toISOString(), reason: a.slice(1).join(' '), hashes: ownedSnapshot(rec, scan()) });
      out(tr`해제: ${a[0]}`);
      if (!isReadOnly(rec) && reportStatus(rec.id) === 'done') out(tr`참고: release 는 검증 기록을 남기지 않습니다. 결과를 받아들일 때는 verify <작업ID> 를 쓰세요(검사 실행부터 기록까지 한 번에 합니다).`);
      return 0;
    }
    case 'settle': need(1, tr`settle <작업ID> (task 스크립트 내부용)`); return cmdSettle(a[0]);
    case 'status': return cmdStatus(a.includes('--all'));
    default: throw new Refuse(tr`사용법: scope.mjs start|claim|test|check|verify|release|status ...`, 1);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exitCode = await main(process.argv.slice(2)); }
  catch (e) {
    // 샌드박스의 팀원은 프로젝트 밖의 예약 기록을 읽지 못한다.
    if (['EPERM', 'EACCES'].includes(e.code) && e.path?.startsWith(path.dirname(stateDir(ROOT)))) e = new Refuse(tr`이 터미널(샌드박스)에서는 프로젝트 밖의 작업 기록을 읽거나 쓸 수 없습니다: ${e.path}\n작업ID 없이 test 로 검사를 돌리거나, 결과를 보고해 PM이 실행하게 하세요.`, 8);
    err(e instanceof Refuse ? e.message : tr`오류: ${e.stack || e}`); process.exitCode = e instanceof Refuse ? e.code : 1;
  }
}
