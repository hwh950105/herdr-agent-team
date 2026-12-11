import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { closeSync, mkdirSync, mkdtempSync, openSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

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

function runFeed(dir, args = [dir]) {
  const stdoutPath = join(dir, 'feed.stdout');
  const stderrPath = join(dir, 'feed.stderr');
  // Windows 샌드박스에서는 자식 프로세스 출력 파이프를 만들 수 없다.
  const stdout = openSync(stdoutPath, 'w');
  const stderr = openSync(stderrPath, 'w');
  try {
    const result = spawnSync(process.execPath, [feedPath, ...args], { stdio: ['ignore', stdout, stderr] });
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
  fixture(dir, 'tasks/fix.verified.json', JSON.stringify({ at: at(2000), note: '검증 완료' }), base + 9000);
  fixture(dir, 'tasks/fix.released.json', JSON.stringify({ at: at(3000), reason: '범위 해제' }), base + 9000);

  fixture(dir, 'tasks/qa.md', '[hc-task] id=qa from=t1\n목표: 브라우저 검증\n브라우저: 필요\n', base - 1000);
  fixture(dir, 'tasks/qa.scope.json', '{"target":"t3"}');
  fixture(dir, 'tasks/qa.verified.json', JSON.stringify({ at: at(1500), note: '화면 확인' }));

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
    report: { status: 'done', ms: base + 1000, summary },
    closed: { type: 'released', ms: base + 3000, note: '범위 해제' },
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

test('직접 작업 예약은 예약자와 목표를 표시하고 검증·해제 이벤트만 남긴다', (t) => {
  const dir = project(t);
  const raw = '가'.repeat(160);
  const claimRecord = JSON.stringify({ kind: 'claim', target: 'claude', scope: { raw } });
  fixture(dir, 'tasks/claim.scope.json', claimRecord, base - 2000);
  fixture(dir, 'tasks/closed.scope.json', JSON.stringify({ kind: 'claim', target: 'lead', scope: { raw: 'src/' } }));
  fixture(dir, 'tasks/closed.md', '[hc-task] id=closed from=t1\n목표: 명시한 목표\n');
  fixture(dir, 'tasks/closed.verified.json', JSON.stringify({ at: new Date(base + 1000).toISOString(), note: '직접 검증' }));
  fixture(dir, 'tasks/closed.released.json', JSON.stringify({ at: new Date(base + 2000).toISOString(), reason: '직접 해제' }));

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
  assert.deepEqual(tasks.reported.report, { status: 'unknown', ms: base + 1000, summary: '첫 본문' });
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

test('.hc가 없거나 CLI 입력이 잘못되어도 JSON 한 개로 응답한다', (t) => {
  const dir = project(t);
  const { ok, hc, git, tasks, events } = runFeed(dir);
  assert.deepEqual({ ok, hc, git, tasks, events }, { ok: true, hc: false, git: null, tasks: [], events: [] });
  for (const args of [[], [join(dir, '없는 폴더')], [dir, '--limit', '0'], [dir, '--limit', '201'], [dir, '--limit']]) {
    const error = runFeed(dir, args);
    assert.equal(error.ok, false);
    assert.match(error.error, /^[^\r\n]*[가-힣][^\r\n]*$/);
  }
});
