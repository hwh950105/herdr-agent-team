import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const skip = process.platform === 'win32';   // 가짜 hc가 bash 스크립트라 Windows에서는 돌릴 수 없다(up.test.mjs와 같음)
delete process.env.HC_TERMINAL_ID;   // 팀원 터미널에서 돌려도 '팀원은 거부' 검사에 걸리지 않게 한다

function fixture(state = 'idle') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hc-task-test-'));
  const dir = path.join(root, '.hc');
  fs.mkdirSync(path.join(dir, 'reports'), { recursive: true });
  for (const f of ['task.sh', 'task.mjs', 'hc.mjs', 'messages.mjs', 'team.mjs']) fs.copyFileSync(new URL(`./${f}`, import.meta.url), path.join(dir, f));
  for (const f of ['scope.mjs', 'prompts.mjs']) fs.writeFileSync(path.join(dir, f), '');
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'hc-task-bin-'));   // 프로젝트 안의 hc는 실행하지 않는다
  fs.writeFileSync(path.join(bin, 'hc'), `#!/bin/bash
case "$1" in
  wait) echo wait >> "$MOCK_CALLS"; [ -z "$MOCK_REPORT" ] || printf '[hc-report] id=abc status=done\\n' > "$MOCK_REPORT"; exit 0 ;;
  read) [ "$MOCK_READ_FAIL" = yes ] && exit 1; echo "$MOCK_SCREEN"; exit 0 ;;
  get)
    if [ "$MOCK_SEND_OK" = working ] && [ -s "$MOCK_CALLS" ]; then MOCK_STATE=working; fi
    printf '{"address":"t1","name":"%s","parent":"%s","cwd":"%s","state":"live","status":{"state":"%s","app":"%s"},"turn":%s}\\n' "$([ "$2" = t2 ] && echo "$MOCK_ME" || echo "\${MOCK_NAME-repo-dev1}")" "\${MOCK_PARENT-t2}" "\${MOCK_CWD-$MOCK_ROOT}" "$MOCK_STATE" "$MOCK_APP" "$MOCK_TURN" ;;
  send)
    printf 'send %s\\n' "$2" >> "$MOCK_CALLS"
    [ -n "$MOCK_SEND_OK" ] || exit 1
    printf '{"turn":7}\\n'
    ;;

  keys) echo keys >> "$MOCK_CALLS" ;;
esac
`, { mode: 0o700 });
  const calls = path.join(root, 'calls');
  fs.writeFileSync(calls, '');
  function run(args, extra = {}) {
    return spawnSync('/bin/bash', [path.join(dir, 'task.sh'), ...args], {
      input: '담당 파일: 없음\n', encoding: 'utf8',
      env: { ...process.env, PATH: bin + ':' + process.env.PATH, HC_TERMINAL_ID: 't2', HC_SCOPE_STATE: path.join(dir, 'tasks'),
        MOCK_ROOT: root, MOCK_CALLS: calls, MOCK_STATE: state, MOCK_TURN: '7', ...extra },
    });
  }
  return { dir, calls: () => fs.readFileSync(calls, 'utf8'), run };
}

test('전송 실패 후 같은 작업 ID는 재전송되지 않는다', { skip }, () => {
  const f = fixture();
  assert.equal(f.run(['send', 'alias', 'abc']).status, 1);
  assert.equal(f.run(['wait', 'abc', '0']).status, 4);
  assert.equal(f.run(['send', 'alias', 'abc']).status, 1);
  assert.equal(f.calls(), 'send t1\n');
});

test('화면 조회 실패 시 전송하지 않는다', { skip }, () => {
  const f = fixture();
  assert.equal(f.run(['send', 'alias', 'abc'], { MOCK_READ_FAIL: 'yes' }).status, 1);
  assert.equal(f.calls(), '');
});

test('다른 작업 ID의 보고는 점검 필요로 처리한다', { skip }, () => {
  const f = fixture();
  fs.mkdirSync(path.join(f.dir, 'tasks'));
  fs.writeFileSync(path.join(f.dir, 'tasks/abc.env'), 'TARGET=t1\nTURN=7\nNUDGES=0\n');
  fs.writeFileSync(path.join(f.dir, 'reports/abc.md'), '[hc-report] id=abcd status=done\n');
  assert.equal(f.run(['wait', 'abc', '0']).status, 4);
});

test('제출 확인이 지연되면 Enter를 보내지 않고 점검 상태를 남긴다', { skip }, () => {
  const f = fixture();
  assert.equal(f.run(['send', 'alias', 'abc'], { MOCK_SEND_OK: 'yes' }).status, 5);
  assert.equal(f.run(['nudge', 'abc']).status, 1);
  assert.equal(f.calls(), 'send t1\n');
});

test('팀원 터미널에서는 send·nudge를 보내지 않는다', { skip }, () => {
  const f = fixture();
  for (const args of [['send', 't1', 'abc'], ['nudge', 'abc']]) {
    const r = f.run(args, { MOCK_ME: 'repo-dev2' });
    assert.equal(r.status, 1); assert.match(r.stderr, /PM만/);
  }
  assert.doesNotMatch(f.calls(), /send/);
});

test('내가 띄운 이 프로젝트의 팀원에게만 보낸다', { skip }, () => {
  const f = fixture();
  for (const [env, why] of [[{ MOCK_NAME: '' }, /팀원 이름이 아님/], [{ MOCK_NAME: 'my-shell' }, /팀원 이름이 아님/], [{ MOCK_PARENT: 't7' }, /이 PM이 띄운/], [{ MOCK_CWD: os.tmpdir() }, /작업 폴더가/], [{ MOCK_CWD: '' }, /작업 폴더가/]]) {
    const r = f.run(['send', 't1', 'abc'], { MOCK_SEND_OK: 'working', ...env });
    assert.equal(r.status, 1); assert.match(r.stderr, why);
  }
  assert.equal(f.calls(), '');
  assert.equal(fs.existsSync(path.join(f.dir, 'tasks/abc.env')), false);
  assert.equal(f.run(['send', 't1', 'abc'], { MOCK_SEND_OK: 'working', MOCK_NAME: 'repo-qa-t2-2' }).status, 0);   // 이름이 겹쳐 뒤가 붙은 팀원
});

test('제출 미확인이어도 차례가 시작됐으면 wait·nudge가 기록과 예약을 확정한다', { skip }, () => {
  const f = fixture();
  assert.equal(f.run(['send', 'alias', 'abc']).status, 1);
  const env = path.join(f.dir, 'tasks/abc.env');
  assert.match(fs.readFileSync(env, 'utf8'), /PENDING=1/);
  fs.writeFileSync(path.join(f.dir, 'tasks/abc.scope.json'), '{}');
  fs.writeFileSync(path.join(f.dir, 'scope.mjs'), "import fs from 'node:fs'; fs.appendFileSync(process.env.MOCK_CALLS, process.argv.slice(2).join(' ') + '\\n');");
  // 상대가 다른 일을 시작한 것만으로는 확정하지 않는다(비슷한 작업 ID도 마찬가지).
  assert.equal(f.run(['wait', 'abc', '0'], { MOCK_TURN: '8', MOCK_SCREEN: '[hc-task] id=abc-2 from=t2' }).status, 4);
  assert.match(fs.readFileSync(env, 'utf8'), /PENDING=1/); assert.equal(f.calls(), 'send t1\n');
  assert.equal(f.run(['wait', 'abc', '0'], { MOCK_TURN: '8', MOCK_SCREEN: '[hc-task] id=abc from=t2' }).status, 2);   // 차례가 끝났는데 보고가 없음
  assert.equal(fs.readFileSync(env, 'utf8'), 'TARGET=t1\nTURN=7\nNUDGES=0\n');
  fs.writeFileSync(path.join(f.dir, 'reports/abc.md'), '[hc-report] id=abc status=done\n');
  assert.equal(f.run(['wait', 'abc', '0'], { MOCK_TURN: '8' }).status, 0);
  assert.equal(f.calls(), 'send t1\nsent abc\nsettle abc\n');
});

test('올바른 보고 파일은 알림 없이도 수신 처리한다', { skip }, () => {
  const f = fixture();
  fs.mkdirSync(path.join(f.dir, 'tasks'));
  fs.writeFileSync(path.join(f.dir, 'tasks/abc.env'), 'TARGET=t1\nTURN=7\nNUDGES=0\n');
  fs.writeFileSync(path.join(f.dir, 'reports/abc.md'), '\uFEFF[hc-report] id=abc status=done\r\n');
  assert.equal(f.run(['wait', 'abc', '0']).status, 0);
  assert.equal(f.run(['nudge', 'abc']).status, 1);
  assert.equal(f.calls(), '');
});

test('실제 주소로 한 번 보내고 작업 시작이 확인되면 보낸 기록을 확정한다', { skip }, () => {
  const f = fixture();
  assert.equal(f.run(['send', 'alias', 'abc'], { MOCK_SEND_OK: 'working' }).status, 0);
  assert.equal(f.calls(), 'send t1\n');
  assert.equal(fs.readFileSync(path.join(f.dir, 'tasks/abc.env'), 'utf8'),
    'TARGET=t1\nTURN=7\nNUDGES=0\n');
});

test('agy 로그는 실제 작업 입력이 있는 파일을 집계한다', { skip }, () => {
  const f = fixture();
  fs.mkdirSync(path.join(f.dir, 'tasks'));
  fs.writeFileSync(path.join(f.dir, 'tasks/abc.env'), 'TARGET=t1\nTURN=7\nNUDGES=0\n');
  fs.writeFileSync(path.join(f.dir, 'reports/abc.md'), '[hc-report] id=abc status=done\n');
  const older = path.join(f.dir, 'cli-original.log');
  fs.writeFileSync(older, 'HandleUserInput [hc-task] id=abc from=t2\nMonitor agy_tool_safety FINISHED\n');
  fs.utimesSync(older, new Date(0), new Date(0));
  fs.writeFileSync(path.join(f.dir, 'cli-newer.log'), '출력에서 [hc-task] id=abc from=t2 인용\n');
  const result = f.run(['wait', 'abc', '0'], { AGY_LOG_DIR: f.dir, MOCK_APP: 'antigravity' });
  assert.equal(result.status, 0);
  assert.match(result.stdout, /명령 1회.*cli-original\.log/);
});

test('agy 로그는 승인 후 샌드박스 실행과 창 없는 밖 실행을 따로 센다', { skip }, () => {
  const f = fixture();
  fs.mkdirSync(path.join(f.dir, 'tasks'));
  fs.writeFileSync(path.join(f.dir, 'tasks/abc.env'), 'TARGET=t1\nTURN=7\nNUDGES=0\n');
  fs.writeFileSync(path.join(f.dir, 'reports/abc.md'), '[hc-report] id=abc status=done\n');
  // Windows 시험 askwin1122r: ask 명령 승인 → 샌드박스 실행, 보고 샌드박스 안 실패, BypassSandbox 재시도는 창 없이 실행
  fs.writeFileSync(path.join(f.dir, 'cli-r.log'), [
    'HandleUserInput [hc-task] id=abc from=t2',
    'Monitor agy_tool_safety FINISHED: triggered=true, reason="unknown_command"',
    'Surfacing tool confirmation: "Bash"',
    '[trusted-cli-escape] escapable binaries=[]',
    'Monitor agy_tool_safety FINISHED: triggered=true, reason="unknown_command"',
    '[trusted-cli-escape] escapable binaries=[]',
    'Monitor agy_tool_safety FINISHED: triggered=true, reason="unknown_command"',
    '',
  ].join('\n'));
  const result = f.run(['wait', 'abc', '0'], { AGY_LOG_DIR: f.dir, MOCK_APP: 'antigravity' });
  assert.equal(result.status, 0);
  assert.match(result.stdout, /명령 3회, 샌드박스 안 1회, 사람 승인 창 1회, 승인 창 없이 샌드박스 밖 실행 1회/);
});

test('예약 확정에 실패하면 미확인 기록을 남겨 wait 가 다시 확정한다', { skip }, () => {
  const f = fixture(), env = path.join(f.dir, 'tasks/abc.env');
  const scope = (code) => fs.writeFileSync(path.join(f.dir, 'scope.mjs'), `if (process.argv[2] === 'sent') process.exitCode = ${code};`);
  scope(1); fs.mkdirSync(path.join(f.dir, 'tasks'), { recursive: true }); fs.writeFileSync(path.join(f.dir, 'tasks/abc.scope.json'), '{}');
  assert.notEqual(f.run(['send', 'alias', 'abc'], { MOCK_SEND_OK: 'working' }).status, 0);
  assert.match(fs.readFileSync(env, 'utf8'), /PENDING=1/);
  scope(0); fs.writeFileSync(path.join(f.dir, 'reports/abc.md'), '[hc-report] id=abc status=done\n');
  assert.equal(f.run(['wait', 'abc', '0'], { MOCK_TURN: '8' }).status, 0);
  assert.doesNotMatch(fs.readFileSync(env, 'utf8'), /PENDING/);
});

test('제출 미확인인데 상대가 일하는 중이면 기다렸다가 보고가 생기면 확정하고, 시간이 다 되면 4로 끝낸다', { skip }, () => {
  const f = fixture(), env = path.join(f.dir, 'tasks/abc.env');
  assert.equal(f.run(['send', 'alias', 'abc']).status, 1);
  const began = Date.now(), late = f.run(['wait', 'abc', '1'], { MOCK_STATE: 'working', MOCK_TURN: '8' });
  assert.equal(late.status, 4); assert.ok(Date.now() - began < 8000); assert.match(f.calls(), /wait/);
  assert.match(fs.readFileSync(env, 'utf8'), /PENDING=1/);
  f.run(['wait', 'abc', '2'], { MOCK_STATE: 'working', MOCK_TURN: '8', MOCK_REPORT: path.join(f.dir, 'reports/abc.md') });
  assert.doesNotMatch(fs.readFileSync(env, 'utf8'), /PENDING/);
});

test('영어 팀: 보낸 지시의 마무리 안내와 전송·대기 출력이 영어다', { skip }, () => {
  const f = fixture(), hangul = /[가-힣]/;
  fs.writeFileSync(path.join(f.dir, 'team.json'), '{"lang":"en"}');
  const sent = f.run(['send', 'alias', 'abc'], { MOCK_SEND_OK: 'working' });
  assert.equal(sent.status, 0, sent.stderr);
  assert.match(sent.stdout, /^Sent: /m); assert.doesNotMatch(sent.stdout + sent.stderr, hangul);
  const body = fs.readFileSync(path.join(f.dir, 'tasks/abc.md'), 'utf8').replace('담당 파일: 없음', '');
  assert.match(body, /\[Required finish[\s\S]*\[hc-report\] id=abc status=done\|failed\|blocked[\s\S]*'## Summary'/); assert.doesNotMatch(body, hangul);
  fs.writeFileSync(path.join(f.dir, 'reports/abc.md'), '[hc-report] id=abc status=done\n');
  const got = f.run(['wait', 'abc', '0'], { MOCK_TURN: '8' });
  assert.equal(got.status, 0, got.stderr); assert.match(got.stdout, /^Report received: /m); assert.doesNotMatch(got.stdout + got.stderr, hangul);
});
