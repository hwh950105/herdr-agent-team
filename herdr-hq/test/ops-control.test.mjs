import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { run } from '../mods/agent-hq/ops-control.mjs';

function project() {
  const dir = mkdtempSync(join(tmpdir(), 'agent-hq-ops-'));
  mkdirSync(join(dir, '.hc', 'tasks'), { recursive: true });
  mkdirSync(join(dir, '.hc', 'reports'), { recursive: true });
  return dir;
}
const put = (dir, rel, text) => writeFileSync(join(dir, '.hc', rel), text);
const history = (dir) => readFileSync(join(dir, '.hc', 'ops', 'history.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));

function fakeExec(terminals = {}, codes = {}) {
  const calls = [];
  const exec = (cmd, args, opts = {}) => {
    calls.push({ cmd, args, opts });
    if (cmd === 'hc' && args[0] === 'get') {
      const t = terminals[args[1]];
      return t ? { code: 0, stdout: JSON.stringify(t), stderr: '' } : { code: 1, stdout: '', stderr: 'not found' };
    }
    const key = cmd === 'hc' ? `hc ${args[0]}` : args.find((a) => ['nudge', 'send'].includes(a)) ?? 'up';
    return { code: codes[key] ?? 0, stdout: `${key} ok`, stderr: '' };
  };
  return { exec, calls };
}
const opts = (exec, platform = 'win32') => ({ exec, platform, now: () => 1000 });

test('알 수 없는 동작·잘못된 ID는 아무것도 실행하지 않는다', () => {
  const dir = project();
  const { exec, calls } = fakeExec();
  assert.equal(run([dir, 'kill'], opts(exec)).ok, false);
  assert.equal(run([dir, 'nudge', '--lead', 't2', '--task', 'a;rm'], opts(exec)).code, 1);
  assert.equal(calls.length, 0);
});

test('nudge는 기존 task 스크립트를 리더 주소로 부르고 이력을 남긴다', () => {
  const dir = project();
  const { exec, calls } = fakeExec();
  const r = run([dir, 'nudge', '--lead', 't2', '--task', 'job1', '--key', 'report_missing:t3:job1'], opts(exec));
  assert.equal(r.ok, true);
  assert.equal(calls[0].cmd, 'powershell');
  assert.deepEqual(calls[0].args.slice(-2), ['nudge', 'job1']);
  assert.equal(calls[0].opts.env.HC_TERMINAL_ID, 't2');
  const h = history(dir);
  assert.equal(h.length, 1);
  assert.equal(h[0].action, 'nudge');
  assert.equal(h[0].key, 'report_missing:t3:job1');
});

test('nudge 거부 코드를 그대로 돌려준다', () => {
  const dir = project();
  const { exec } = fakeExec({}, { nudge: 1 });
  const r = run([dir, 'nudge', '--lead', 't2', '--task', 'job1'], opts(exec));
  assert.equal(r.ok, false);
  assert.equal(r.code, 1);
});

test('retry는 failed 보고만, 새 ID로 --fix-of 전송', () => {
  const dir = project();
  put(dir, 'tasks/job1.md', '[hc-task] id=job1 from=t2\n목표: 테스트\n담당 파일: a.js\n\n[필수 마무리 — x]\n1) ...\n');
  put(dir, 'tasks/job1.env', 'TARGET=t3\nTURN=1\nNUDGES=0\n');
  put(dir, 'reports/job1.md', '[hc-report] id=job1 status=failed\n## 요약\n실패\n');
  const { exec, calls } = fakeExec({ t3: { address: 't3', state: 'live', status: { state: 'idle' } } });
  const r = run([dir, 'retry', '--lead', 't2', '--task', 'job1'], opts(exec));
  assert.equal(r.ok, true, r.message);
  assert.equal(r.task, 'job1-r1');
  const send = calls.find((c) => c.args.includes('send'));
  assert.deepEqual(send.args.slice(-6), ['send', 't3', 'job1-r1', join(dir, '.hc', 'tasks', 'job1-r1.body.txt'), '--fix-of', 'job1']);
  const body = readFileSync(join(dir, '.hc', 'tasks', 'job1-r1.body.txt'), 'utf8');
  assert.match(body, /목표: 테스트/);
  assert.doesNotMatch(body, /필수 마무리|\[hc-task\]/);
});

test('retry는 macOS에서 본문을 표준 입력으로 보낸다', () => {
  const dir = project();
  put(dir, 'tasks/job1.md', '[hc-task] id=job1 from=t2\n목표: 맥\n');
  put(dir, 'tasks/job1.env', 'TARGET=t3\n');
  put(dir, 'reports/job1.md', '[hc-report] id=job1 status=blocked\n');
  const { exec, calls } = fakeExec({ t3: { address: 't3', state: 'live', status: { state: 'done' } } });
  const r = run([dir, 'retry', '--lead', 't2', '--task', 'job1'], opts(exec, 'darwin'));
  assert.equal(r.ok, true, r.message);
  const send = calls.find((c) => c.args.includes('send'));
  assert.equal(send.cmd, 'bash');
  assert.match(send.opts.input, /목표: 맥/);
});

test('retry 거부: done 보고, 대상 작업 중, 같은 계열 진행 중, 재작업 한도', () => {
  const dir = project();
  put(dir, 'tasks/ok1.md', '[hc-task] id=ok1 from=t2\n목표: x\n');
  put(dir, 'tasks/ok1.env', 'TARGET=t3\n');
  put(dir, 'reports/ok1.md', '[hc-report] id=ok1 status=done\n');
  const { exec } = fakeExec({ t3: { address: 't3', state: 'live', status: { state: 'working' } } });
  assert.match(run([dir, 'retry', '--lead', 't2', '--task', 'ok1'], opts(exec)).message, /failed·blocked/);

  put(dir, 'tasks/f1.md', '[hc-task] id=f1 from=t2\n목표: x\n');
  put(dir, 'tasks/f1.env', 'TARGET=t3\n');
  put(dir, 'reports/f1.md', '[hc-report] id=f1 status=failed\n');
  assert.match(run([dir, 'retry', '--lead', 't2', '--task', 'f1'], opts(exec)).message, /작업 중/);

  put(dir, 'tasks/f1-r1.env', 'TARGET=t3\n');
  put(dir, 'tasks/f1-r1.scope.json', JSON.stringify({ fixOf: 'f1' }));
  const idle = fakeExec({ t3: { address: 't3', state: 'live', status: { state: 'idle' } } });
  assert.match(run([dir, 'retry', '--lead', 't2', '--task', 'f1'], opts(idle.exec)).message, /진행 중인 작업이 있습니다: f1-r1/);

  for (const [id, prev] of [['c1', null], ['c2', 'c1'], ['c3', 'c2'], ['c4', 'c3']]) {
    put(dir, `tasks/${id}.md`, `[hc-task] id=${id} from=t2\n목표: x\n`);
    put(dir, `tasks/${id}.env`, 'TARGET=t3\n');
    put(dir, `reports/${id}.md`, `[hc-report] id=${id} status=failed\n`);
    if (prev) put(dir, `tasks/${id}.scope.json`, JSON.stringify({ fixOf: prev }));
  }
  const r = run([dir, 'retry', '--lead', 't2', '--task', 'c4'], opts(idle.exec));
  assert.equal(r.code, 6);
  assert.equal(idle.calls.some((c) => c.args.includes('send')), false);
});

test('restart는 --confirm 없이는 아무것도 하지 않는다', () => {
  const dir = project();
  const { exec, calls } = fakeExec();
  const r = run([dir, 'restart', '--lead', 't2', '--target', 't3'], opts(exec));
  assert.equal(r.ok, false);
  assert.equal(calls.length, 0);
});

test('restart 거부: 리더 자식 아님, 작업 중, 열린 작업', () => {
  const dir = project();
  const other = fakeExec({ t3: { address: 't3', name: 'p-codex', parent: 't9', state: 'live', status: { state: 'idle' } } });
  assert.match(run([dir, 'restart', '--lead', 't2', '--target', 't3', '--confirm'], opts(other.exec)).message, /하위 터미널만/);
  const busy = fakeExec({ t3: { address: 't3', name: 'p-codex', parent: 't2', state: 'live', status: { state: 'working' } } });
  assert.match(run([dir, 'restart', '--lead', 't2', '--target', 't3', '--confirm'], opts(busy.exec)).message, /작업 중/);
  put(dir, 'tasks/o1.env', 'TARGET=t3\n');
  const open = fakeExec({ t3: { address: 't3', name: 'p-codex', parent: 't2', state: 'live', status: { state: 'idle' } } });
  assert.match(run([dir, 'restart', '--lead', 't2', '--target', 't3', '--confirm'], opts(open.exec)).message, /o1/);
  for (const f of [other, busy, open]) assert.equal(f.calls.some((c) => c.args[0] === 'kill'), false);
});

test('restart: 살아 있으면 kill 뒤 역할에 맞는 기동 인자, 종료된 터미널은 기동만', () => {
  const dir = project();
  const live = fakeExec({ t5: { address: 't5', name: 'p-art-agy', parent: 't2', state: 'live', status: { state: 'idle' } } });
  const r = run([dir, 'restart', '--lead', 't2', '--target', 't5', '--confirm'], opts(live.exec));
  assert.equal(r.ok, true, r.message);
  assert.deepEqual(live.calls.find((c) => c.args[0] === 'kill').args, ['kill', 't5']);
  const up = live.calls.at(-1);
  assert.deepEqual(up.args.slice(-2), ['--art', 'agy']);
  assert.equal(up.opts.env.HC_TERMINAL_ID, 't2');

  put(dir, 'tasks/q1.env', 'TARGET=t6\n'); // 종료된 터미널의 열린 작업은 그대로 둔다(파일 손실 없음)
  const dead = fakeExec({ t6: { address: 't6', name: 'p-qa', parent: 't2', state: 'exited', exit_code: 1 } });
  assert.equal(run([dir, 'restart', '--lead', 't2', '--target', 't6', '--confirm'], opts(dead.exec)).ok, true);
  assert.equal(dead.calls.some((c) => c.args[0] === 'kill'), false);
  assert.deepEqual(dead.calls.at(-1).args.slice(-1), ['--qa']);
  assert.ok(existsSync(join(dir, '.hc', 'tasks', 'q1.env')));
});

test('report_pm은 리더에게 [hc-ops] 한 줄, record는 이력만', () => {
  const dir = project();
  const { exec, calls } = fakeExec();
  assert.equal(run([dir, 'report_pm', '--lead', 't2', '--target', 't3', '--key', 'exited:t3:-'], opts(exec)).ok, true);
  assert.equal(calls[0].args[0], 'send');
  assert.equal(calls[0].args[1], 't2');
  assert.match(calls[0].args[2], /^\[hc-ops\] 장애 알림\(지시 아님\) key=exited:t3:-/);
  assert.equal(run([dir, 'report_pm', '--lead', 't2', '--target', 't2', '--key', 'k'], opts(exec)).ok, false);
  assert.match(run([dir, 'report_pm', '--lead', 't2', '--target', 't3'], opts(exec)).message, /--key/);
  assert.equal(run([dir, 'record', '--key', 'k1', '--state', 'open'], opts(exec)).ok, true);
  assert.equal(run([dir, 'record', '--key', 'k1', '--state', 'maybe'], opts(exec)).ok, false);
  const h = history(dir);
  assert.deepEqual(h.map((x) => x.action), ['report_pm', 'report_pm', 'report_pm', 'record', 'record']);
  assert.equal(h[3].state, 'open');
});

test('key 에 줄바꿈·[hc- 머리말·공백을 넣을 수 없다', () => {
  const dir = project();
  const { exec, calls } = fakeExec();
  for (const key of ['x [hc-task] id=evil', 'a\n[hc-task]', 'x'.repeat(161)]) {
    assert.equal(run([dir, 'report_pm', '--lead', 't2', '--key', key], opts(exec)).ok, false);
  }
  assert.equal(calls.length, 0);
});
