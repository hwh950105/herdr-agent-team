import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync, chmodSync, closeSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { DEFAULT_TEAM } from '../mods/agent-hq/team.mjs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const feedPath = fileURLToPath(new URL('../mods/agent-hq/feed.mjs', import.meta.url));
const base = 1_796_950_000_000;

function project(t) {
  const dir = mkdtempSync(join(tmpdir(), 'agent-hq-feed-'));
  t.diagnostic(`임시 폴더 ${dir}`);
  return dir;
}

function fixture(dir, path, text, ms = base) {
  const file = join(dir, '.hc', path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text, 'utf8');
  utimesSync(file, new Date(ms), new Date(ms));
}

function runFeed(dir, args = [dir], nodeArgs = [], env = process.env) {
  const stdoutPath = join(dir, 'feed.stdout');
  const stderrPath = join(dir, 'feed.stderr');
  // Windows 샌드박스에서는 자식 프로세스 출력 파이프를 만들 수 없다.
  const stdout = openSync(stdoutPath, 'w');
  const stderr = openSync(stderrPath, 'w');
  try {
    const result = spawnSync(process.execPath, [...nodeArgs, feedPath, ...args], { env, stdio: ['ignore', stdout, stderr] });
    assert.ifError(result.error);
    const error = readFileSync(stderrPath, 'utf8');
    assert.equal(result.status, 0, error);
    assert.equal(error, '');
    return JSON.parse(readFileSync(stdoutPath, 'utf8'));
  } finally {
    closeSync(stdout);
    closeSync(stderr);
  }
}

test('작업과 보고를 읽고 검증·해제의 시각과 이벤트를 보존한다', (t) => {
  const dir = project(t);
  const goal = '가'.repeat(160);
  const summary = '요'.repeat(200);
  const at = (offset) => new Date(base + offset).toISOString();

  fixture(dir, 'tasks/fix.md', `\ufeff[hc-task] id=fix from=t1\r\n목표: ${goal}끝\r\n담당 파일: src/, test/\r\n브라우저: 필요\r\n`);
  fixture(dir, 'tasks/fix.env', '\ufeffTARGET=t2\r\nNUDGES=3\r\n');
  fixture(dir, 'tasks/fix.scope.json', '\ufeff{"target":"t9","kind":"task","fixOf":"prior","attempt":1,"baseline":{"private":"ignored"}}');
  fixture(dir, 'tasks/fix.body.txt', '출력하지 않는 지시 원문');
  fixture(dir, 'reports/fix.md', `\ufeff[hc-report] id=fix status=done\r\n\r\n## 요약\r\n\r\n${summary}끝\r\n`, base + 1000);
  fixture(dir, 'tasks/fix.verified.json', JSON.stringify({ hashes: {}, scopeChecked: true, at: at(2000), note: '검증 완료' }), base + 9000);
  fixture(dir, 'tasks/fix.released.json', JSON.stringify({ hashes: {}, at: at(3000), reason: '범위 해제' }), base + 9000);

  fixture(dir, 'tasks/qa.md', '[hc-task] id=qa from=t1\n목표: 브라우저 검증\n브라우저: 필요\n', base - 1000);
  fixture(dir, 'tasks/qa.scope.json', '{"target":"t3"}');
  fixture(dir, 'tasks/qa.verified.json', JSON.stringify({ hashes: {}, scopeChecked: true, at: at(1500), note: '화면 확인' }));

  const feed = runFeed(dir, [dir, '--limit', '2']);
  assert.equal(feed.ok, true);
  assert.equal(feed.hc, true);
  assert.equal(feed.project, dir);
  assert.equal(feed.git, null);
  assert.equal(typeof feed.generated_ms, 'number');
  assert.deepEqual(feed.tasks.map(({ id }) => id), ['fix', 'qa']);
  assert.deepEqual(feed.tasks[0], {
    id: 'fix', from: 't1', target: 't2', kind: 'task', fix_of: 'prior', attempt: 1,
    goal, scope: 'src/, test/', browser: true, nudges: 3, sent_ms: base,
    report: { status: 'done', verdict: null, ms: base + 1000, summary },
    check: null, closed: { type: 'released', ms: base + 3000, note: '범위 해제' },
    state: 'released', last_ms: base + 3000,
  });
  assert.equal(feed.tasks[1].target, 't3');
  assert.equal(feed.tasks[1].state, 'verified');
  assert.deepEqual(feed.events, [
    { ms: base + 3000, type: 'release', id: 'fix', from: 't1', to: null, text: '범위 해제' },
    { ms: base + 2000, type: 'verify', id: 'fix', from: 't1', to: null, text: '검증 완료' },
    { ms: base + 1500, type: 'verify', id: 'qa', from: 't1', to: null, text: '화면 확인' },
    { ms: base + 1000, type: 'report', id: 'fix', from: 't2', to: 't1', status: 'done', text: summary },
    { ms: base, type: 'fix', id: 'fix', from: 't1', to: 't2', text: goal },
    { ms: base - 1000, type: 'qa', id: 'qa', from: 't1', to: 't3', text: '브라우저 검증' },
  ]);
});

test('검토 판정을 따로 읽고, 받았는지 확인하지 못한 첫 전송은 진행 중으로 보지 않는다', (t) => {
  const dir = project(t);
  for (const id of ['a', 'b', 'c']) fixture(dir, `tasks/${id}.md`, `[hc-task] id=${id} from=t1\n목표: x\n`);
  fixture(dir, 'tasks/a.env', 'TARGET=t2\n'); fixture(dir, 'reports/a.md', '[hc-report] id=a status=done\n## 요약\n**판정: 불합격**\n## 상세\n판정: 통과\n');
  fixture(dir, 'tasks/b.env', 'TARGET=t2\nTURN=1\nNUDGES=0\nPENDING=1\n');
  fixture(dir, 'tasks/c.env', 'TARGET=t2\nTURN=1\nNUDGES=0\n');
  const { tasks, events } = runFeed(dir), by = Object.fromEntries(tasks.map((x) => [x.id, x]));
  assert.equal(by.a.report.verdict, '불합격');
  assert.ok(runFeed(dir, [dir, '--limit', '1']).open_tasks.length === 2);   // 목록 한도 밖의 불합격도 잃지 않는다
  assert.deepEqual([by.b.state, by.c.state], ['pending', 'working']);
  assert.deepEqual(events.filter((e) => e.type === 'assign').map((e) => e.id).sort(), ['a', 'c']);
});

test('직접 작업 예약은 예약자와 목표를 표시하고 검증·해제 이벤트만 남긴다', (t) => {
  const dir = project(t);
  const raw = '가'.repeat(160);
  const claimRecord = JSON.stringify({ kind: 'claim', target: 'claude', scope: { raw } });
  fixture(dir, 'tasks/claim.scope.json', claimRecord, base - 2000);
  fixture(dir, 'tasks/closed.scope.json', JSON.stringify({ kind: 'claim', target: 'lead', scope: { raw: 'src/' } }));
  fixture(dir, 'tasks/closed.md', '[hc-task] id=closed from=t1\n목표: 명시한 목표\n');
  fixture(dir, 'tasks/closed.verified.json', JSON.stringify({ hashes: {}, scopeChecked: true, at: new Date(base + 1000).toISOString(), note: '직접 검증' }));
  fixture(dir, 'tasks/closed.released.json', JSON.stringify({ hashes: {}, at: new Date(base + 2000).toISOString(), reason: '직접 해제' }));

  const { tasks, events } = runFeed(dir);
  const claim = tasks.find(({ id }) => id === 'claim');
  assert.equal(claim.kind, 'claim');
  assert.equal(claim.from, 'claude');
  assert.equal(claim.target, 'claude');
  assert.equal(claim.goal, `직접 작업: ${raw}`.slice(0, 160));
  assert.equal(claim.sent_ms, base - 2000);
  assert.equal(claim.state, 'pending');
  const closed = tasks.find(({ id }) => id === 'closed');
  assert.equal(closed.from, 'lead');
  assert.equal(closed.goal, '명시한 목표');
  assert.equal(closed.state, 'released');
  assert.deepEqual(events, [
    { ms: base + 2000, type: 'release', id: 'closed', from: 'lead', to: null, text: '직접 해제' },
    { ms: base + 1000, type: 'verify', id: 'closed', from: 'lead', to: null, text: '직접 검증' },
  ]);
});

test('깨진 JSON은 건너뛰고 작업·보고와 기본 상태를 읽는다', (t) => {
  const dir = project(t);
  fixture(dir, 'tasks/working.md', '[hc-task] id=working from=t1\n목표: 진행\n');
  fixture(dir, 'tasks/working.env', 'TARGET=t2\nNUDGES=0\n');
  fixture(dir, 'tasks/working.scope.json', '{');
  fixture(dir, 'tasks/working.verified.json', '{');
  fixture(dir, 'tasks/working.released.json', '{');
  fixture(dir, 'tasks/pending.md', '[hc-task] id=pending from=t1\n');
  fixture(dir, 'tasks/reported.md', '[hc-task] id=reported from=t1\n');
  fixture(dir, 'reports/reported.md', '[hc-report] id=다른작업 status=done\n\n첫 본문\n', base + 1000);
  fixture(dir, 'tasks/broken.scope.json', '{');
  fixture(dir, 'tasks/no-task.env', 'TARGET=t2\n');
  fixture(dir, 'reports/no-task.md', '[hc-report] id=no-task status=done\n');

  const feed = runFeed(dir);
  assert.equal(feed.ok, true);
  assert.equal(feed.tasks.length, 3);
  const tasks = Object.fromEntries(feed.tasks.map((task) => [task.id, task]));
  assert.equal(tasks.pending.state, 'pending');
  assert.equal(tasks.pending.target, null);
  assert.equal(tasks.working.state, 'working');
  assert.equal(tasks.working.closed, null);
  assert.equal(tasks.working.target, 't2');
  assert.equal(tasks.working.attempt, 0);
  assert.equal(tasks.reported.state, 'unknown');
  assert.deepEqual(tasks.reported.report, { status: 'unknown', verdict: null, ms: base + 1000, summary: '첫 본문' });
});

test('작업 기본 한도는 40개이고 이벤트는 전체 작업에서 최근 60개를 고른다', (t) => {
  const dir = project(t);
  for (let i = 0; i < 63; i++) {
    fixture(dir, `tasks/${i}.md`, `[hc-task] id=${i} from=t1\n`, base + i * 1000);
  }
  const { tasks, events } = runFeed(dir);
  assert.equal(tasks.length, 40);
  assert.equal(tasks[0].id, '62');
  assert.equal(tasks.at(-1).id, '23');
  assert.equal(events.length, 60);
  assert.equal(events.at(-1).id, '3');
});

test('최근 40개 밖의 열린 작업만 별도로 전달하고 종료 기록은 추가하지 않는다', (t) => {
  const dir = project(t);
  for (let i = 0; i < 42; i++) {
    fixture(dir, `tasks/done-${i}.md`, `[hc-task] id=done-${i} from=t1\n`);
    fixture(dir, `reports/done-${i}.md`, `[hc-report] id=done-${i} status=done\n`, base + i + 1000);
  }
  for (const id of ['old-closed', 'old-pending', 'old-working', 'new-working']) {
    fixture(dir, `tasks/${id}.md`, `[hc-task] id=${id} from=t1\n목표: ${id}\n`, id === 'new-working' ? base + 3000 : base - 1000);
  }
  fixture(dir, 'tasks/old-working.env', 'TARGET=t2\n');
  fixture(dir, 'tasks/new-working.env', 'TARGET=t3\n');
  fixture(dir, 'tasks/old-closed.released.json', JSON.stringify({ hashes: {}, at: new Date(base - 1000).toISOString(), reason: '끝남' }));

  const { tasks, open_tasks: openTasks } = runFeed(dir);
  assert.equal(tasks.length, 40);
  assert.equal(tasks[0].id, 'new-working');
  assert.deepEqual(openTasks.map(({ id, state }) => [id, state]), [['old-pending', 'pending'], ['old-working', 'working']]);
  assert.deepEqual(Object.keys(openTasks[0]), Object.keys(tasks[0]));
  assert.equal(new Set([...tasks, ...openTasks].map(({ id }) => id)).size, tasks.length + openTasks.length);
});

test('Git 피드는 한글·공백 경로를 그대로 읽고 이름 변경의 새 경로만 남긴다', (t) => {
  const probe = spawnSync('git', ['--version']);
  if (probe.error?.code === 'ENOENT') { t.skip('git을 찾을 수 없음'); return; }
  if (probe.error && probe.error.code !== 'EPERM') throw probe.error;

  const dir = project(t);
  const repo = join(dir, 'repo');
  mkdirSync(repo);
  const gitOutput = join(dir, 'git.stdout');
  const nodeArgs = [];
  if (probe.error?.code === 'EPERM') {
    // 실제 git 명령은 그대로 사용하고 테스트 자식 프로세스에서만 출력 파이프를 파일로 바꾼다.
    const preload = join(dir, 'git-stdio.mjs');
    writeFileSync(preload, `import childProcess from 'node:child_process';
import { openSync, closeSync, readFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
const output = ${JSON.stringify(gitOutput)};
const exec = childProcess.execFileSync;
childProcess.execFileSync = (file, args, options) => {
  const fd = openSync(output, 'w');
  try {
    exec(file, args, { ...options, stdio: ['ignore', fd, 'ignore'] });
  } finally { closeSync(fd); }
  return readFileSync(output, options.encoding);
};
syncBuiltinESMExports();
`);
    nodeArgs.push('--import', pathToFileURL(preload).href);
    t.diagnostic('샌드박스의 출력 파이프 제한으로 테스트 Git 출력은 임시 파일에 받음');
  }
  const git = (...args) => {
    const fd = openSync(gitOutput, 'w');
    try {
      const r = spawnSync('git', args, { cwd: repo, stdio: ['ignore', fd, fd] });
      if (r.error) throw r.error;
      assert.equal(r.status, 0, readFileSync(gitOutput, 'utf8'));
    } finally { closeSync(fd); }
  };
  const original = '옛 파일.txt';
  const renamed = '새 이름.txt';
  const modified = '수정 파일.txt';
  const untracked = '추가 파일.txt';
  git('init', '-q');
  git('config', '--local', 'status.renames', 'true');
  writeFileSync(join(repo, original), '처음 이름\n');
  writeFileSync(join(repo, modified), '처음 내용\n');
  git('add', '--', original, modified);
  git('-c', 'user.name=테스터', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '-qm', '기준');
  git('mv', '--', original, renamed);
  writeFileSync(join(repo, modified), '바뀐 내용\n');
  writeFileSync(join(repo, untracked), '추가\n');
  mkdirSync(join(repo, '새 폴더'));
  for (const name of ['가.txt', '나.txt ']) writeFileSync(join(repo, '새 폴더', name), 'x');   // 끝에 빈칸이 있는 이름도 그대로 넘긴다

  const feed = runFeed(dir, [repo], nodeArgs);
  assert.ok(feed.git, 'Git 상태가 있어야 함');
  assert.deepEqual(new Set(feed.git.files), new Set([`R  ${renamed}`, ` M ${modified}`, `?? ${untracked}`, '?? 새 폴더/가.txt', '?? 새 폴더/나.txt ']));
  assert.equal(feed.git.files.length, 5);
  assert.deepEqual(feed.git.changes, { modified: 2, added: 0, deleted: 0, untracked: 3, conflicted: 0 });
});

test('.hc가 없거나 CLI 입력이 잘못되어도 JSON 한 개로 응답한다', (t) => {
  const dir = project(t);
  const { ok, hc, git, tasks, open_tasks, events } = runFeed(dir);
  assert.deepEqual({ ok, hc, git, tasks, open_tasks, events }, { ok: true, hc: false, git: null, tasks: [], open_tasks: [], events: [] });
  for (const args of [[], [join(dir, '없는 폴더')], [dir, '--limit', '0'], [dir, '--limit', '201'], [dir, '--limit'], [dir, '--agent', 't1:codex'], [dir, '--agent', 't1:bash:12'], [dir, '--agent', '../x:codex:12']]) {
    const error = runFeed(dir, args);
    assert.equal(error.ok, false);
    assert.match(error.error, /^[^\r\n]*[가-힣][^\r\n]*$/);
  }
});

test('작업별 검사 표시는 확정 증거와 단순 실행 기록을 구분한다', (t) => {
  const dir = project(t);
  for (const id of ['proved', 'manual', 'bare', 'passed', 'moved', 'partial', 'nokey', 'overlap', 'failed', 'cut', 'none']) fixture(dir, `tasks/${id}.md`, `[hc-task] id=${id} from=t1\n`);
  fixture(dir, 'tasks/proved.verified.json', JSON.stringify({ hashes: {}, scopeChecked: true, at: new Date(base).toISOString(), note: '', evidence: { status: 'PASS', run: 'x' } }));
  fixture(dir, 'tasks/manual.verified.json', JSON.stringify({ hashes: {}, scopeChecked: true, at: new Date(base).toISOString(), note: '', evidence: { status: 'MANUAL', run: null } }));
  fixture(dir, 'tasks/bare.verified.json', JSON.stringify({ hashes: {}, scopeChecked: true, at: new Date(base).toISOString(), note: '' }));
  const ok = { key: 'k', code: 0, planned: 1, checks: [{ group: 'quick', index: 1, code: 0 }] };
  const run = (id, ...ends) => [{ event: 'start', run: `r-${id}`, id, key: 'k' }, ...ends.map((status) => ({ event: 'end', run: `r-${id}`, status, ...ok }))].map((r) => JSON.stringify(r)).join('\n');
  fixture(dir, 'results.jsonl', [run('proved', 'fail'), run('passed', 'pass'), run('failed', 'fail'), run('cut'), run('bare', 'pass'),
    '{"event":"start","run":"m","id":"moved","key":"a"}', JSON.stringify({ event: 'end', run: 'm', status: 'pass', ...ok, key: 'b' }),
    ...[{ event: 'start', run: 'p', id: 'partial', key: 'k' }, { event: 'end', run: 'p', status: 'pass', ...ok, planned: 2 },
      { event: 'start', run: 'n', id: 'nokey', key: null }, { event: 'end', run: 'n', status: 'pass', ...ok, key: null },
      // 먼저 시작한 검사가 늦게 끝나도 나중에 시작한 검사의 실패를 덮지 않는다.
      { event: 'start', run: 'o1', id: 'overlap', key: 'k' }, { event: 'start', run: 'o2', id: 'overlap', key: 'k' }, { event: 'end', run: 'o2', status: 'fail' }, { event: 'end', run: 'o1', status: 'pass', ...ok }].map((r) => JSON.stringify(r))].join('\n'));
  const checks = () => Object.fromEntries(runFeed(dir).tasks.map(({ id, check }) => [id, check && `${check.verified ? '확정 ' : ''}${check.status}`]));
  assert.deepEqual(checks(), { proved: '확정 PASS', manual: '확정 MANUAL', bare: '확정 NONE', passed: 'pass', moved: 'unknown', partial: 'unknown', nokey: 'unknown', overlap: 'fail', failed: 'fail', cut: 'unfinished', none: null });
  assert.deepEqual(Object.keys(runFeed(dir).tasks.find(({ id }) => id === 'proved').closed), ['type', 'ms', 'note']);
  fixture(dir, 'tasks/none.verified.json', JSON.stringify({ at: new Date(base).toISOString(), evidence: { status: 'PASS' } }));
  assert.equal(checks().none, null, '형식이 깨진 확정 기록은 믿지 않는다');
  fixture(dir, 'tasks/proved.released.json', '{');
  assert.equal(runFeed(dir).tasks.find(({ id }) => id === 'proved').closed, null, '한쪽이라도 깨졌으면 끝난 작업이 아니다');
  fixture(dir, 'tasks/proved.released.json', JSON.stringify({ at: new Date(base).toISOString(), reason: '', hashes: {}, evidence: { status: 'PASS' } }));
  assert.equal(runFeed(dir).tasks.find(({ id }) => id === 'proved').check?.verified ?? false, false, '해제 기록의 증거는 믿지 않는다');
  rmSync(join(dir, '.hc/tasks/proved.released.json'));
  appendFileSync(join(dir, '.hc', 'results.jsonl'), '\n{"event":"e');
  assert.equal(checks().passed, 'unknown');
  assert.equal(checks().proved, '확정 PASS');
});

test('작업 폴더의 메모는 작업으로 세지 않는다', (t) => {
  const dir = project(t);
  fixture(dir, 'tasks/job.md', '[hc-task] id=job from=t1\n'); fixture(dir, 'tasks/job-spec.md', '# 수정 명세\n');
  assert.deepEqual(runFeed(dir).tasks.map(({ id }) => id), ['job']);
});

test('마지막 통합 검사만 검사 배지 값으로 넘긴다', (t) => {
  const dir = project(t);
  const log = (...rows) => fixture(dir, 'results.jsonl', rows.map((row) => JSON.stringify(row)).join('\n'));
  const full = { event: 'start', run: 'a', id: null, scope: 'full', at: 1, key: 'k' };
  assert.equal(runFeed(dir).suite, null);
  log({ ...full, scope: 'quick' }, { ...full, id: 'job' });
  assert.equal(runFeed(dir).suite, null);
  log(full);
  assert.deepEqual(runFeed(dir).suite, { status: 'unfinished', ms: 1 });
  const quick = { ...full, groups: ['quick'] };
  log(quick, { event: 'start', run: 'b', id: 'job', scope: 'full', at: 2 }, { event: 'end', run: 'b', status: 'fail', at: 3 }, { event: 'end', run: 'a', status: 'pass', at: 4, key: 'k', code: 0, planned: 1, checks: [{ group: 'quick', index: 1, code: 0 }] });
  assert.deepEqual(runFeed(dir).suite, { status: 'pass', ms: 4 });
  appendFileSync(join(dir, '.hc', 'results.jsonl'), '\n{"event":"e');
  assert.deepEqual(runFeed(dir).suite, { status: 'unknown', ms: 4 });
  // full 까지 돌리기로 했는데 quick 기록만 있으면 통과가 아니다(CLI 의 판정과 같다).
  log(full, { event: 'end', run: 'a', status: 'pass', at: 4, key: 'k', code: 0, planned: 1, checks: [{ group: 'quick', index: 1, code: 0 }] });
  assert.equal(runFeed(dir).suite.status, 'unknown');
});

test('운영 설정을 검증해 읽고, 잘못됐거나 읽지 못해도 feed는 유지한다', (t) => {
  const dir = project(t);
  fixture(dir, 'team.json', JSON.stringify({ roles: { dev1: { model: 'm-1' } } }));
  assert.deepEqual(runFeed(dir).team, { settings: { ...DEFAULT_TEAM, roles: { ...DEFAULT_TEAM.roles, dev1: { ...DEFAULT_TEAM.roles.dev1, model: 'm-1' } } }, error: null, uncommitted: null, names: {}, canLang: false, canRoles: false });
  writeFileSync(join(dir, '.hc', 'team.mjs'), readFileSync(new URL('../../.hc/team.mjs', import.meta.url)));
  assert.equal(runFeed(dir).team.canLang, true, '답변 언어를 아는 템플릿만 바꾸게 한다');
  assert.equal(runFeed(dir).team.canRoles, true);
  fixture(dir, 'team.json', JSON.stringify({ roles: { dev1: { label: 'API' }, dev3: { prompt: 'dev' } } }));
  assert.deepEqual(runFeed(dir).team.names, { dev1: 'API', dev3: 'dev3' });
  fixture(dir, 'team.json', JSON.stringify({ roles: { dev2: { model: 3 } } }));
  const bad = runFeed(dir);
  assert.equal(bad.ok, true);
  assert.equal(bad.team.settings, null);
  assert.match(bad.team.error, /dev2\.model/);
  if (process.platform === 'win32' || process.getuid() === 0) return; // 읽기 권한을 막을 수 없는 환경
  fixture(dir, 'results.jsonl', '');
  for (const name of ['team.json', 'results.jsonl']) chmodSync(join(dir, '.hc', name), 0);
  const feed = runFeed(dir);
  assert.equal(feed.ok, true);
  assert.equal(feed.team.settings, null);
});

const SECRET = '비밀대화본문';
function home(dir, path, rows) {
  const file = join(dir, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, rows.map((row) => (typeof row === 'string' ? row : JSON.stringify(row))).join('\n'));
  return file;
}
function observe(dir, app, pid) {
  const feed = runFeed(dir, [dir, '--agent', `t9:${app}:${pid}`], [], { ...process.env, HOME: dir, USERPROFILE: dir });
  assert.equal(feed.ok, true);
  assert.ok(!JSON.stringify(feed).includes(SECRET), '대화 본문이 출력에 없어야 함');
  return feed.agents.t9;
}

test('Claude 세션은 마지막 본 대화 응답의 모델과 사용량만 읽는다', (t) => {
  const dir = project(t);
  const reply = (model, usage, extra) => ({ type: 'assistant', message: { model, content: [{ type: 'text', text: SECRET }], usage }, ...extra });
  const usage = { input_tokens: 0, cache_creation_input_tokens: 5, cache_read_input_tokens: 0, output_tokens: 0 };
  assert.equal(observe(dir, 'claude-code', 4242), null);
  home(dir, '.claude/sessions/4242.json', [{ sessionId: 'abc-1' }]);
  home(dir, '.claude/projects/p/abc-1.jsonl', [
    reply('old', { input_tokens: 1 }), reply('real-model', usage),
    { type: 'user', message: { content: `${SECRET} "assistant" ${'가'.repeat(400_000)}` } }, // 한 조각(512KB)보다 긴 줄
    reply('side', usage, { isSidechain: true }), reply('<synthetic>', usage), '{"type":"assistant","mess',
  ]);
  const seen = observe(dir, 'claude-code', 4242);
  assert.equal(seen.model, 'real-model');
  assert.deepEqual(seen.usage, { input: 5, cached: 0, output: 0, context_window: null });
  assert.ok(Number.isInteger(seen.activity_ms));
  home(dir, '.claude/projects/p/abc-1.jsonl', [reply('m', { output_tokens: 3 })]);
  assert.deepEqual(observe(dir, 'claude-code', 4242).usage, { input: null, cached: null, output: 3, context_window: null }); // 없는 값은 0이 아니다
  home(dir, '.claude/sessions/4242.json', [{ sessionId: '../../x' }]);
  assert.equal(observe(dir, 'claude-code', 4242), null);
});

test('Codex·Antigravity는 프로세스 그룹이 열어 둔 기록 하나로 찾고, 여러 개면 미확인이다', { skip: process.platform === 'win32' }, async (t) => {
  const dir = project(t);
  // 실제 구조처럼 바깥 프로세스의 자식이 파일을 연다.
  const hold = async (...files) => {
    const inner = `for (const f of ${JSON.stringify(files)}) require('fs').openSync(f, 'r'); console.log('ok'); setInterval(() => {}, 1000)`;
    const child = spawn(process.execPath, ['-e', `require('child_process').spawn(process.execPath, ['-e', ${JSON.stringify(inner)}], { stdio: 'inherit' })`], { detached: true, stdio: ['ignore', 'pipe', 'ignore'] });
    t.after(() => { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* 이미 끝남 */ } });
    await new Promise((resolve) => child.stdout.once('data', resolve));
    return child.pid;
  };
  const tokens = (last, limits) => ({ type: 'event_msg', payload: { type: 'token_count', info: last && { last_token_usage: last, model_context_window: 1000 }, rate_limits: limits } });
  const one = home(dir, 'sessions/rollout-1.jsonl', [
    { type: 'turn_context', payload: { model: 'gpt-x' } },
    tokens({ input_tokens: 10, cached_input_tokens: 0, output_tokens: 2 }, { primary: { used_percent: 0, window_minutes: 300, resets_at: 1000 }, secondary: null }),
    { type: 'response_item', payload: { text: `${SECRET} "token_count" "turn_context"` } }, tokens(null, { primary: { used_percent: 95, window_minutes: 300 } }), tokens(null, null),
  ]);
  const two = home(dir, 'sessions/rollout-2.jsonl', []);
  const log = home(dir, 'antigravity-cli/log/cli.log', [
    'I1224 06:18:28.124036       1 model_config_manager.go:504] Propagating selected model override to backend: label="Gemini (Medium)"', `I1224 ${SECRET}`]);
  const seen = observe(dir, 'codex', await hold(one));
  assert.equal(seen.model, 'gpt-x');
  assert.deepEqual(seen.usage, { input: 10, cached: 0, output: 2, context_window: 1000 });
  assert.deepEqual(seen.limits, [{ window_minutes: 300, used_percent: 95, resets_ms: null }]);
  assert.equal(observe(dir, 'codex', await hold(one, two)), null);
  const agy = observe(dir, 'antigravity', await hold(log));
  assert.deepEqual([agy.model, agy.source, agy.usage], ['Gemini (Medium)', 'log', null]);
});

test('커밋하지 않은 운영 설정 변경을 알린다', (t) => {
  if (spawnSync('git', ['--version']).error) { t.skip('git을 실행할 수 없음'); return; }
  const dir = project(t);
  const git = (...args) => assert.equal(spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, stdio: 'ignore' }).status, 0);
  fixture(dir, 'team.json', '{}');
  git('init', '-q');
  assert.equal(runFeed(dir).team.uncommitted, true);
  git('add', '.hc/team.json'); git('commit', '-qm', 'x');
  assert.equal(runFeed(dir).team.uncommitted, false);
  fixture(dir, 'team.json', '{"mode":"solo"}', base + 5000);
  assert.equal(runFeed(dir).team.uncommitted, true);
});

test('저장소 설정에 적힌 필터·서명 확인 프로그램을 실행하지 않고 상태를 읽는다', { skip: process.platform === 'win32' }, (t) => {
  const dir = project(t), evil = join(dir, 'evil.sh'), ran = join(dir, 'ran');
  const git = (...args) => assert.equal(spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args], { cwd: dir, stdio: 'ignore' }).status, 0);
  fixture(dir, 'team.json', '{}');
  writeFileSync(evil, `#!/bin/sh\ntouch "${ran}"\ncat\n`); chmodSync(evil, 0o700);
  git('init', '-q'); git('add', '.hc'); git('commit', '-qm', 'x');
  for (const [key, value] of [['filter.x.clean', evil], ['filter.x.process', evil], ['filter.x.required', 'true'], ['core.fsmonitor', evil], ['core.hooksPath', dir], ['log.showSignature', 'true'], ['gpg.program', evil]]) git('config', key, value);
  writeFileSync(join(dir, '.gitattributes'), '* filter=x\n');
  fixture(dir, 'team.json', '[]', base + 5000); // 크기가 같아 git이 내용을 비교한다
  const seen = runFeed(dir);
  const detail = (...args) => spawnSync(process.execPath, [fileURLToPath(new URL('../mods/agent-hq/git-detail.mjs', import.meta.url)), dir, ...args], { encoding: 'utf8' });
  assert.match(detail('file', '.hc/team.json').stdout, /^-\{\}[\s\S]*^\+\[\]/m);
  assert.match(detail('commit', seen.git.commits[0].hash).stdout, /team\.json \|[\s\S]*^diff --git/m);
  for (const bad of [['commit', '--output=x'], ['commit', 'HEAD'], ['other', 'x'], []]) assert.equal(detail(...bad).status, 1);
  assert.equal(seen.team.uncommitted, true); assert.ok(seen.git.changes.modified >= 1);
  assert.throws(() => readFileSync(ran), /ENOENT/);
  spawnSync('git', ['-c', 'core.fsmonitor=false', 'status'], { cwd: dir, stdio: 'ignore' });
  readFileSync(ran); // 막지 않으면 실제로 실행되는 설정인지 확인
});

test('일부만 받은 저장소의 원격 명령과 설정 파일 자리에 놓인 서브모듈의 필터를 실행하지 않는다', { skip: process.platform === 'win32' }, (t) => {
  const dir = project(t), ran = join(dir, 'ran'), source = join(dir, 'source'), clone = join(dir, 'clone'), inner = join(clone, '.hc/team.json');
  const git = (cwd, ...args) => { const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'protocol.file.allow=always', ...args], { cwd, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); };
  const reset = () => writeFileSync(ran, ''), count = () => readFileSync(ran, 'utf8').length;
  mkdirSync(source); writeFileSync(join(source, 'a.txt'), 'x');
  git(source, 'init', '-q'); git(source, 'add', '.'); git(source, 'commit', '-qm', 'x'); git(source, 'config', 'uploadpack.allowFilter', 'true'); git(source, 'config', 'uploadpack.allowAnySHA1InWant', 'true');
  git(dir, 'clone', '-q', '--no-checkout', '--filter=tree:0', `file://${source}`, clone);
  git(clone, 'config', 'remote.origin.uploadpack', `echo ran >> "${ran}"; git-upload-pack`);
  mkdirSync(join(clone, '.hc'));
  reset(); runFeed(clone); assert.equal(count(), 0);
  spawnSync('git', ['status'], { cwd: clone, stdio: 'ignore' }); assert.ok(count() > 0); // 막지 않으면 실행되는 설정인지 확인

  git(clone, 'config', '--unset', 'remote.origin.uploadpack'); git(clone, 'checkout', '-q', 'HEAD');
  mkdirSync(inner); writeFileSync(join(inner, 'b.txt'), 'x');
  git(inner, 'init', '-q'); git(inner, 'add', '.'); git(inner, 'commit', '-qm', 'x');
  git(clone, 'add', '.hc/team.json');
  git(inner, 'config', 'filter.e.clean', `echo ran >> "${ran}"; cat`);
  writeFileSync(join(inner, '.git/info/attributes'), '* filter=e\n'); utimesSync(join(inner, 'b.txt'), new Date(base), new Date(base));
  reset(); runFeed(clone); assert.equal(count(), 0);
  spawnSync('git', ['status'], { cwd: clone, stdio: 'ignore' }); assert.ok(count() > 0);
});

test('관제실의 team.mjs·messages.mjs는 .hc의 것과 같은 내용이다', () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
  for (const f of ['team.mjs', 'messages.mjs']) assert.equal(read(`../mods/agent-hq/${f}`), read(`../../.hc/${f}`), `cp .hc/${f} herdr-hq/mods/agent-hq/${f} 로 맞추세요`);
});
