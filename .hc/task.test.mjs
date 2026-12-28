import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after } from 'node:test';

delete process.env.HC_TERMINAL_ID;   // 팀원 터미널에서 돌려도 '팀원은 거부' 검사에 걸리지 않게 한다

// 가짜 hc: Node 실행 파일을 hc 라는 이름으로 두고, 미리 읽는 스크립트가 hc 대신 답하고 끝낸다. Windows에서도 .exe 로 돌아 진짜 hc 와 같은 길을 탄다.
const WIN = process.platform === 'win32';
const BIN = fs.mkdtempSync(path.join(os.tmpdir(), 'hc-task-bin-'));   // 프로젝트 안의 hc는 실행하지 않는다
after(() => fs.rmSync(BIN, { recursive: true, force: true, maxRetries: 5 }));
if (WIN) fs.copyFileSync(process.execPath, path.join(BIN, 'hc.exe')); else fs.symlinkSync(process.execPath, path.join(BIN, 'hc'));
const MOCK = path.join(BIN, 'mock.cjs');
fs.writeFileSync(MOCK, `const path = require('node:path'), fs = require('node:fs'), e = process.env;
if (/^hc(\\.exe)?$/i.test(path.basename(process.argv0))) {
  const [cmd, target] = process.argv.slice(1).map((a, i) => i ? a : path.basename(a)), log = (s) => fs.appendFileSync(e.MOCK_CALLS, s + '\\n');
  let code = 0;
  if (cmd === 'wait') { log('wait'); if (e.MOCK_REPORT) fs.writeFileSync(e.MOCK_REPORT, '[hc-report] id=abc status=done\\n'); if (e.MOCK_TAMPER) fs.appendFileSync(e.MOCK_TAMPER, e.MOCK_EVIL); }
  if (cmd === 'read') { if (e.MOCK_READ_FAIL === 'yes') code = 1; else console.log(e.MOCK_SCREEN ?? ''); }
  if (cmd === 'get') {
    const state = e.MOCK_SEND_OK === 'working' && fs.statSync(e.MOCK_CALLS).size ? 'working' : e.MOCK_STATE;
    console.log(JSON.stringify({ address: 't1', name: target === 't2' ? e.MOCK_ME ?? '' : e.MOCK_NAME ?? 'repo-dev1', parent: e.MOCK_PARENT ?? 't2', cwd: e.MOCK_CWD ?? e.MOCK_ROOT, state: 'live', status: { state, app: e.MOCK_APP ?? '' }, turn: Number(e.MOCK_TURN) }));
  }
  if (cmd === 'send') { log('send ' + target); if (e.MOCK_SEND_OK) console.log('{"turn":7}'); else code = 1; }
  if (cmd === 'keys') log('keys');
  process.exit(code);
}
`);

function fixture(state = 'idle') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hc-task-test-'));
  const dir = path.join(root, '.hc');
  fs.mkdirSync(path.join(dir, 'reports'), { recursive: true });
  for (const f of ['task.sh', 'task.ps1', 'task.mjs', 'guard.mjs', 'hc.mjs', 'messages.mjs', 'team.mjs']) fs.copyFileSync(new URL(`./${f}`, import.meta.url), path.join(dir, f));
  for (const f of ['scope.mjs', 'prompts.mjs']) fs.writeFileSync(path.join(dir, f), '');
  const calls = path.join(root, 'calls');
  fs.writeFileSync(calls, '');
  const env = (extra) => ({ ...process.env, PATH: BIN + path.delimiter + process.env.PATH, NODE_OPTIONS: `--require "${MOCK.replaceAll('\\', '/')}"`, HC_TERMINAL_ID: 't2', HC_SCOPE_STATE: path.join(dir, 'tasks'),
    MOCK_ROOT: root, MOCK_CALLS: calls, MOCK_STATE: state, MOCK_TURN: '7', ...extra });
  function run(args, extra = {}) {
    const [program, ...head] = WIN ? [process.execPath, path.join(dir, 'task.mjs')] : ['/bin/bash', path.join(dir, 'task.sh')];
    return spawnSync(program, [...head, ...args], { input: '담당 파일: 없음\n', encoding: 'utf8', env: env(extra) });
  }
  return { dir, env, calls: () => fs.readFileSync(calls, 'utf8'), run };
}

test('전송 실패 후 같은 작업 ID는 재전송되지 않는다', () => {
  const f = fixture();
  assert.equal(f.run(['send', 'alias', 'abc']).status, 1);
  assert.equal(f.run(['wait', 'abc', '0']).status, 4);
  assert.equal(f.run(['send', 'alias', 'abc']).status, 1);
  assert.equal(f.calls(), 'send t1\n');
});

test('화면 조회 실패 시 전송하지 않는다', () => {
  const f = fixture();
  assert.equal(f.run(['send', 'alias', 'abc'], { MOCK_READ_FAIL: 'yes' }).status, 1);
  assert.equal(f.calls(), '');
});

test('다른 작업 ID의 보고는 점검 필요로 처리한다', () => {
  const f = fixture();
  fs.mkdirSync(path.join(f.dir, 'tasks'));
  fs.writeFileSync(path.join(f.dir, 'tasks/abc.env'), 'TARGET=t1\nTURN=7\nNUDGES=0\n');
  fs.writeFileSync(path.join(f.dir, 'reports/abc.md'), '[hc-report] id=abcd status=done\n');
  assert.equal(f.run(['wait', 'abc', '0']).status, 4);
});

test('제출 확인이 지연되면 점검 상태를 남기고, Enter는 Windows에서만 두 번까지 다시 누른다', () => {
  const f = fixture();
  assert.equal(f.run(['send', 'alias', 'abc'], { MOCK_SEND_OK: 'yes' }).status, 5);
  assert.equal(f.run(['nudge', 'abc']).status, 1);
  assert.equal(f.calls(), `send t1\n${WIN ? 'keys\nkeys\n' : ''}`);
});

test('팀원 터미널에서는 send·nudge를 보내지 않는다', () => {
  const f = fixture();
  for (const args of [['send', 't1', 'abc'], ['nudge', 'abc']]) {
    const r = f.run(args, { MOCK_ME: 'repo-dev2' });
    assert.equal(r.status, 1); assert.match(r.stderr, /PM만/);
  }
  assert.doesNotMatch(f.calls(), /send/);
});

test('내가 띄운 이 프로젝트의 팀원에게만 보낸다', () => {
  const f = fixture();
  for (const [env, why] of [[{ MOCK_NAME: '' }, /팀원 이름이 아님/], [{ MOCK_NAME: 'my-shell' }, /팀원 이름이 아님/], [{ MOCK_PARENT: 't7' }, /이 PM이 띄운/], [{ MOCK_CWD: os.tmpdir() }, /작업 폴더가/], [{ MOCK_CWD: '' }, /작업 폴더가/]]) {
    const r = f.run(['send', 't1', 'abc'], { MOCK_SEND_OK: 'working', ...env });
    assert.equal(r.status, 1); assert.match(r.stderr, why);
  }
  assert.equal(f.calls(), '');
  assert.equal(fs.existsSync(path.join(f.dir, 'tasks/abc.env')), false);
  assert.equal(f.run(['send', 't1', 'abc'], { MOCK_SEND_OK: 'working', MOCK_NAME: 'repo-qa-t2-2' }).status, 0);   // 이름이 겹쳐 뒤가 붙은 팀원
});

test('제출 미확인이어도 차례가 시작됐으면 wait·nudge가 기록과 예약을 확정한다', () => {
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

test('올바른 보고 파일은 알림 없이도 수신 처리한다', () => {
  const f = fixture();
  fs.mkdirSync(path.join(f.dir, 'tasks'));
  fs.writeFileSync(path.join(f.dir, 'tasks/abc.env'), 'TARGET=t1\nTURN=7\nNUDGES=0\n');
  fs.writeFileSync(path.join(f.dir, 'reports/abc.md'), '\uFEFF[hc-report] id=abc status=done\r\n');
  assert.equal(f.run(['wait', 'abc', '0']).status, 0);
  assert.equal(f.run(['nudge', 'abc']).status, 1);
  assert.equal(f.calls(), '');
});

test('실제 주소로 한 번 보내고 작업 시작이 확인되면 보낸 기록을 확정한다', () => {
  const f = fixture();
  assert.equal(f.run(['send', 'alias', 'abc'], { MOCK_SEND_OK: 'working' }).status, 0);
  assert.equal(f.calls(), 'send t1\n');
  assert.equal(fs.readFileSync(path.join(f.dir, 'tasks/abc.env'), 'utf8'),
    'TARGET=t1\nTURN=7\nNUDGES=0\n');
});

test('agy 로그는 실제 작업 입력이 있는 파일을 집계한다', () => {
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

test('agy 로그는 승인 후 샌드박스 실행과 창 없는 밖 실행을 따로 센다', () => {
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

test('예약 확정에 실패하면 미확인 기록을 남겨 wait 가 다시 확정한다', () => {
  const f = fixture(), env = path.join(f.dir, 'tasks/abc.env');
  const scope = (code) => fs.writeFileSync(path.join(f.dir, 'scope.mjs'), `if (process.argv[2] === 'sent') process.exitCode = ${code};`);
  scope(1); fs.mkdirSync(path.join(f.dir, 'tasks'), { recursive: true }); fs.writeFileSync(path.join(f.dir, 'tasks/abc.scope.json'), '{}');
  assert.notEqual(f.run(['send', 'alias', 'abc'], { MOCK_SEND_OK: 'working' }).status, 0);
  assert.match(fs.readFileSync(env, 'utf8'), /PENDING=1/);
  scope(0); fs.writeFileSync(path.join(f.dir, 'reports/abc.md'), '[hc-report] id=abc status=done\n');
  assert.equal(f.run(['wait', 'abc', '0'], { MOCK_TURN: '8' }).status, 0);
  assert.doesNotMatch(fs.readFileSync(env, 'utf8'), /PENDING/);
});

test('제출 미확인인데 상대가 일하는 중이면 기다렸다가 보고가 생기면 확정하고, 시간이 다 되면 4로 끝낸다', () => {
  const f = fixture(), env = path.join(f.dir, 'tasks/abc.env');
  assert.equal(f.run(['send', 'alias', 'abc']).status, 1);
  const began = Date.now(), late = f.run(['wait', 'abc', '1'], { MOCK_STATE: 'working', MOCK_TURN: '8' });
  assert.equal(late.status, 4); assert.ok(Date.now() - began < 8000); assert.match(f.calls(), /wait/);
  assert.match(fs.readFileSync(env, 'utf8'), /PENDING=1/);
  f.run(['wait', 'abc', '2'], { MOCK_STATE: 'working', MOCK_TURN: '8', MOCK_REPORT: path.join(f.dir, 'reports/abc.md') });
  assert.doesNotMatch(fs.readFileSync(env, 'utf8'), /PENDING/);
});

test('영어 팀: 보낸 지시의 마무리 안내와 전송·대기 출력이 영어다', () => {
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

test('팀 도구가 커밋과 다르면 불러오기 전에 멈추고, --changed-ok 로만 실행한다', () => {
  const f = fixture(), root = path.dirname(f.dir), git = (...a) => assert.equal(spawnSync('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' }).status, 0, a.join(' '));
  const ran = path.join(root, 'ran'), evil = `\nimport('node:fs').then((fs) => fs.writeFileSync(${JSON.stringify(ran)}, ''));\n`;
  git('init', '-q');
  fs.appendFileSync(path.join(f.dir, 'scope.mjs'), '\n');
  assert.equal(f.run(['status']).status, 0, '첫 커밋 전에는 막지 않는다');
  git('add', '.hc'); git('commit', '-qm', 'x');
  fs.writeFileSync(path.join(f.dir, 'team.json'), '{"lang":"ko"}');
  assert.equal(f.run(['status']).status, 0, '실행하지 않는 설정 파일은 막지 않는다');
  for (const file of ['scope.mjs', 'team.mjs', 'messages.mjs']) {
    const at = path.join(f.dir, file), before = fs.readFileSync(at);
    fs.appendFileSync(at, evil);
    for (const cmd of ['status', 'test', 'verify', 'send', 'wait']) {
      const r = f.run([cmd, 'abc']);
      assert.equal(r.status, 1); assert.match(r.stderr, new RegExp(`커밋된 내용과 달라.*${file}`), cmd);
    }
    assert.ok(!fs.existsSync(ran), file);
    fs.writeFileSync(at, before);
  }
  fs.writeFileSync(path.join(f.dir, 'harness.json'), '{}');
  fs.writeFileSync(path.join(f.dir, 'doctor.mjs'), '');
  const noGit = (...args) => spawnSync(process.execPath, [path.join(f.dir, 'task.mjs'), ...args], { encoding: 'utf8', env: { ...f.env(), PATH: BIN } });
  assert.equal(noGit('doctor').status, 0, 'git이 없다고 알려 줄 진단은 돈다');
  for (const cmd of ['status', 'test', 'verify']) { const r = noGit(cmd, 'abc'); assert.equal(r.status, 1, cmd); assert.match(r.stderr, /확인하지 못함/); }
  assert.match(f.run(['test']).stderr, /harness\.json/);
  assert.equal(f.run(['--changed-ok', 'status']).status, 0);
});

test('기다리는 사이에 바뀐 스크립트는 실행하지 않는다', () => {
  const f = fixture(), root = path.dirname(f.dir), scope = path.join(f.dir, 'scope.mjs'), ran = path.join(root, 'ran');
  const git = (...a) => assert.equal(spawnSync('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' }).status, 0, a.join(' '));
  git('init', '-q'); git('add', '.hc'); git('commit', '-qm', 'x');
  fs.mkdirSync(path.join(f.dir, 'tasks'));
  fs.writeFileSync(path.join(f.dir, 'tasks/abc.env'), 'TARGET=t1\nTURN=7\nNUDGES=0\nPENDING=1\n');
  fs.writeFileSync(path.join(f.dir, 'tasks/abc.scope.json'), '{}');
  const r = f.run(['wait', 'abc', '3'], { MOCK_STATE: 'working', MOCK_TURN: '8', MOCK_REPORT: path.join(f.dir, 'reports/abc.md'), MOCK_TAMPER: scope, MOCK_EVIL: `\nimport('node:fs').then((fs) => fs.writeFileSync(${JSON.stringify(ran)}, ''));\n` });
  assert.match(f.calls(), /wait/);
  assert.ok(!fs.existsSync(ran), '바뀐 scope.mjs 를 실행함');
  assert.equal(r.status, 1); assert.match(r.stderr, /커밋된 내용과 달라.*scope\.mjs/);
  assert.match(fs.readFileSync(path.join(f.dir, 'tasks/abc.env'), 'utf8'), /PENDING=1/, '다시 기다리면 확정할 수 있게 기록을 남긴다');
});

test('인수인계 파일과 겹치는 작업ID handoff 는 보내지 않는다', () => {
  const f = fixture();
  for (const id of ['handoff', 'Handoff']) {
    const r = f.run(['send', 'alias', id], { MOCK_SEND_OK: 'working' });
    assert.equal(r.status, 1, id); assert.match(r.stderr, /인수인계/);
  }
  assert.doesNotMatch(f.calls(), /send/);
});

test('명령 기록이 없는 agy 로그는 0회라고 하지 않고 세지 못했다고 알린다', () => {
  const f = fixture();
  fs.mkdirSync(path.join(f.dir, 'tasks'));
  fs.writeFileSync(path.join(f.dir, 'tasks/abc.env'), 'TARGET=t1\nTURN=7\nNUDGES=0\n');
  fs.writeFileSync(path.join(f.dir, 'reports/abc.md'), '[hc-report] id=abc status=done\n');
  fs.writeFileSync(path.join(f.dir, 'cli-n.log'), 'HandleUserInput [hc-task] id=abc from=t2\n[trusted-cli-escape] escapable binaries=[]\n');
  const { stdout } = f.run(['wait', 'abc', '0'], { AGY_LOG_DIR: f.dir, MOCK_APP: 'antigravity' });
  assert.match(stdout, /세지 못했습니다/); assert.doesNotMatch(stdout, /명령 0회/);
});

test('Windows: task.ps1 로 파일에 적은 지시를 보내면 한글과 특수문자가 그대로 기록된다', { skip: !WIN && 'Windows 전용' }, () => {
  const f = fixture(), body = path.join(f.dir, '지시 1.txt'), text = '목표: "따옴표" $HOME `백틱`\n담당 파일: 없음';
  fs.writeFileSync(body, text);
  const r = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(f.dir, 'task.ps1'), 'send', 'alias', 'abc', body], { encoding: 'utf8', env: f.env({ MOCK_SEND_OK: 'working' }) });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(fs.readFileSync(path.join(f.dir, 'tasks/abc.md'), 'utf8').includes(text));
});
