// 검사 증거(test → verify) 시험. 임시 폴더에서 scope.mjs CLI를 실제로 실행한다. 실행: node --test .hc/harness.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { judge } from './harness.mjs';
import { system32 } from './hc.mjs';

delete process.env.HC_TERMINAL_ID;   // 팀원 터미널에서 돌려도 '팀원은 거부' 검사에 걸리지 않게 한다

const SCOPE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'scope.mjs');
const js = (code) => [process.execPath, '-e', code];
const OK = js('0');

function project(t, config = { quick: [OK], full: [OK] }, { git = false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'harness-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const write = (p, s) => { const f = path.join(root, p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); };
  for (const d of ['tasks', 'reports']) fs.mkdirSync(path.join(root, '.hc', d), { recursive: true });
  write('src/a.js', 'a'); write('web/b.js', 'b');
  const configure = (c) => write('.hc/harness.json', JSON.stringify(c));
  if (config) configure(config);
  if (git) { write('.gitignore', 'dist/\n'); assert.equal(spawnSync('git', ['init', '-q'], { cwd: root }).status, 0); }
  const env = { ...process.env, HC_SCOPE_ROOT: root, HC_SCOPE_STATE: path.join(root, '.hc/tasks') };
  const run = (...args) => {
    const r = spawnSync(process.execPath, [SCOPE, ...args], { env, encoding: 'utf8' });
    return { code: r.status, out: r.stdout, err: r.stderr };
  };
  const results = path.join(root, '.hc/results.jsonl');
  const row = (id) => run('status', '--all').out.split('\n').find((l) => l.startsWith(`${id}\t`)).split('\t').at(-1);
  return { root, run, write, configure, env, results, row };
}

test('harness.json이 없으면 증거 없이도 예전처럼 verify 되고 test는 설정을 안내한다', (t) => {
  const p = project(t, null);
  p.run('claim', 'A', 'src/');
  const r = p.run('test', 'A');
  assert.equal(r.code, 1); assert.match(r.err, /harness\.example\.json/);
  assert.equal(p.run('verify', 'A', '확인').code, 0);
  assert.equal(p.row('A'), 'NONE');
  assert.match(p.run('status').out, /통합 검사: 없음/);
});

test('verify는 증거가 없으면 검사를 실행하고, 실패하면 9로 거부하며, 충분한 증거가 있으면 다시 돌리지 않는다', (t) => {
  const p = project(t);
  p.run('claim', 'A', 'src/'); p.run('claim', 'B', 'web/');
  p.run('claim', 'cfg', '.hc/harness.json');
  p.configure({ quick: [js('process.exit(3)')], full: [OK] });
  const failed = p.run('verify', 'A', '확인');
  assert.equal(failed.code, 9); assert.match(failed.out, /NOT_RUN/); assert.match(failed.err, /FAIL/);
  assert.equal(p.row('A'), 'FAIL');
  p.run('release', 'cfg', '시험');
  p.configure({ quick: [OK], full: [OK] });
  p.run('claim', 'cfg2', '.hc/harness.json');
  assert.match(p.run('verify', 'A', '확인').out, /verified: A \[PARTIAL\]/);
  assert.equal(p.run('test', 'B', '--full').code, 0);
  assert.equal(p.row('B'), 'PASS');
  const lines = fs.readFileSync(p.results, 'utf8').length;
  assert.match(p.run('verify', 'B', '확인').out, /\[PASS\]/);
  assert.equal(fs.readFileSync(p.results, 'utf8').length, lines);
  assert.equal(JSON.parse(fs.readFileSync(path.join(p.root, '.hc/tasks/B.verified.json'))).evidence.status, 'PASS');
});

test('다른 작업의 변경은 작업 증거를 무효로 만들지 않지만 통합 증거는 무효로 만든다', (t) => {
  const p = project(t);
  p.run('claim', 'A', 'src/'); p.run('claim', 'B', 'web/');
  assert.equal(p.run('test', 'A', '--full').code, 0);
  assert.equal(p.run('test', '--full').code, 0);
  assert.match(p.run('status').out, /통합 검사: PASS/);
  p.write('web/b.js', 'b2');
  assert.equal(p.row('A'), 'PASS');
  assert.match(p.run('status').out, /통합 검사: STALE/);
  p.write('src/new.js', 'x');
  assert.equal(p.row('A'), 'STALE');
  assert.match(p.run('verify', 'A', '확인').out, /STALE[\s\S]*verified: A \[PARTIAL\]/);
});

test('verify가 실행한 검사가 범위 밖 파일을 바꾸면 확정하지 않고, 검증 수준이 full이면 full까지 실행한다', (t) => {
  const p = project(t, { quick: [js("require('fs').writeFileSync('web/b.js', 'x')")], full: [OK] });
  p.run('claim', 'A', 'src/');
  assert.equal(p.run('verify', 'A', '확인').code, 7);
  assert.ok(!fs.existsSync(path.join(p.root, '.hc/tasks/A.verified.json')));
  const q = project(t);
  q.write('.hc/team.json', JSON.stringify({ verification: 'full' }));
  q.run('claim', 'A', 'src/');
  assert.match(q.run('verify', 'A', '확인').out, /\[PASS\]/);
});

test('검사 명령이 바뀌면 이전 통과는 STALE이다', (t) => {
  const p = project(t);
  p.run('claim', 'A', 'src/'); p.run('test', 'A');
  p.configure({ quick: [js('1')], full: [OK] });
  assert.equal(p.row('A'), 'STALE');
});

test('검사 도중 담당 파일이 바뀌면 통과로 보지 않고 바뀐 파일을 알린다', (t) => {
  const p = project(t, { quick: [js("require('fs').writeFileSync('src/a.js', 'changed')")] });
  p.run('claim', 'A', 'src/');
  const r = p.run('test', 'A');
  assert.equal(r.code, 9); assert.match(r.err, /src\/a\.js/);
  assert.equal(p.row('A'), 'NOT_VERIFIED');
});

test('git이 무시하는 빌드 산출물은 소스 변경으로 보지 않는다', (t) => {
  const p = project(t, { quick: [OK], full: [js("require('fs').mkdirSync('dist',{recursive:true});require('fs').writeFileSync('dist/o.js', String(Math.random()))")] }, { git: true });
  const r = p.run('test', '--full');
  assert.equal(r.code, 0, r.err); assert.match(r.out, /통합 PASS/);
});

test('첫 실패에서 멈추고, 빈 그룹·빠진 경로·잘못된 형식은 실행 전에 거부한다', (t) => {
  const p = project(t, { quick: [js('process.exit(1)'), js("require('fs').writeFileSync('ran','')")] });
  assert.equal(p.run('test').code, 1);
  assert.ok(!fs.existsSync(path.join(p.root, 'ran')));
  const before = fs.readFileSync(p.results, 'utf8');
  for (const c of [{ quick: [] }, { quick: ['npm test'] }, { quick: [OK], requires: ['none.txt'] }]) { p.configure(c); assert.equal(p.run('test').code, 1); }
  p.configure({ quick: [OK] }); assert.equal(p.run('test', '--full').code, 1);
  p.configure({ quick: [], full: [OK] }); assert.equal(p.run('test', '--full').code, 1);
  assert.equal(p.run('test', '--ful').code, 1);
  assert.equal(fs.readFileSync(p.results, 'utf8'), before);
  p.configure({ quick: [['no-such-command-hc']] });
  assert.equal(p.run('test').code, 1);
});

test('--manual은 사유가 있어야 하고 수동 확인으로 남지만 범위 밖 변경은 통과시키지 않는다', (t) => {
  const p = project(t);
  p.run('claim', 'A', 'src/');
  assert.equal(p.run('verify', 'A', '--manual').code, 1);
  p.write('web/b.js', 'x');
  assert.equal(p.run('verify', 'A', '--manual', '문서').code, 7);
  p.write('web/b.js', 'b');
  assert.equal(p.run('verify', 'A', '--manual', '문서').code, 0);
  assert.equal(p.row('A'), 'MANUAL');
});

test('Windows 기본 프로그램은 작업 폴더에서 찾지 않게 전체 경로로 부른다', () => {
  assert.match(system32('cmd.exe'), /^[A-Za-z]:\\.*\\System32\\cmd\.exe$/i);
});

test('시간 초과는 하위 프로세스까지 끝내고 TIMEOUT으로 남긴다', { skip: process.platform === 'win32' }, (t) => {
  const p = project(t, { quick: [['sh', '-c', 'sleep 30 & echo $! > pid; wait']] });
  p.env.HARNESS_TIMEOUT = '1';
  p.run('claim', 'A', 'src/');
  assert.equal(p.run('test', 'A').code, 124);
  assert.equal(p.row('A'), 'TIMEOUT');
  const pid = Number(fs.readFileSync(path.join(p.root, 'pid'), 'utf8'));
  assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' });
});

test('실행 중은 RUNNING, 중단은 CANCELLED, 기록 없이 죽은 실행도 CANCELLED', { skip: process.platform === 'win32' }, async (t) => {
  const p = project(t, { quick: [['sh', '-c', 'echo $$ > pid; echo ready; exec sleep 30']] });
  p.run('claim', 'A', 'src/');
  for (const signal of ['SIGTERM', 'SIGKILL']) {
    const child = spawn(process.execPath, [SCOPE, 'test', 'A'], { env: p.env, stdio: ['ignore', 'pipe', 'ignore'] });
    const exit = new Promise((r) => child.on('exit', r));
    await new Promise((r) => child.stdout.on('data', (d) => { if (/^ready$/m.test(String(d))) r(); }));
    assert.equal(p.row('A'), 'RUNNING');
    child.kill(signal);
    const code = await exit;
    if (signal === 'SIGTERM') assert.equal(code, 130);
    assert.equal(p.row('A'), 'CANCELLED');
  }
  process.kill(Number(fs.readFileSync(path.join(p.root, 'pid'), 'utf8')));   // SIGKILL로 부모를 잃은 시험용 sleep 정리
});

test('추가 검사가 없다고 full을 비워 두면 quick만 한 번 돌리고 통합 통과로 본다', (t) => {
  const p = project(t, { quick: [js("require('fs').appendFileSync('.hc/tasks/n','x')")], full: [] });
  const r = p.run('test', '--full');
  assert.equal(r.code, 0, r.err); assert.match(r.out, /통합 PASS/);
  assert.equal(fs.readFileSync(path.join(p.root, '.hc/tasks/n'), 'utf8'), 'x');
});

test('예약이 없어도 status는 통합 검사 결과를 보여 준다', (t) => {
  const p = project(t);
  assert.equal(p.run('test', '--full').code, 0);
  assert.match(p.run('status').out, /예약 기록 없음[^]*통합 검사: PASS/);
});

test('기록 판정: 불완전한 성공, 깨진 줄, 다시 실행한 뒤의 회복', (t) => {
  const p = project(t);
  const start = (run, scope = 'full') => ({ v: 1, event: 'start', run, id: 'A', scope, pid: 1, key: 'k' });
  const check = (group, index, code = 0) => ({ group, index, code, ms: 1 });
  const end = (run, checks, extra = {}) => ({ v: 1, event: 'end', run, status: 'pass', code: 0, planned: checks.length, checks, key: 'k', ...extra });
  const put = (...rows) => { fs.writeFileSync(p.results, rows.map((r) => (typeof r === 'string' ? r : JSON.stringify(r))).join('\n')); return judge(p.root, 'A', 'k').status; };
  const good = [check('quick', 1), check('full', 1)];
  assert.equal(put(start('1'), end('1', good)), 'PASS');
  assert.equal(put(start('1'), end('1', [check('quick', 1)])), 'NOT_VERIFIED');
  assert.equal(put(start('1'), end('1', [check('full', 1), check('quick', 1)])), 'NOT_VERIFIED');
  assert.equal(put(start('1'), end('1', [check('quick', 2), check('full', 1)])), 'NOT_VERIFIED');
  assert.equal(put(start('1'), end('1', good, { planned: 3 })), 'NOT_VERIFIED');
  assert.equal(put(start('1'), end('1', good, { code: 1 })), 'NOT_VERIFIED');
  assert.equal(put({ ...start('1'), groups: ['quick'] }, end('1', [check('quick', 1)])), 'PASS');
  for (const groups of [[], 1, null, ['full']]) assert.equal(put({ ...start('1'), groups }, end('1', groups === null ? [check('quick', 1)] : [])), 'NOT_VERIFIED');
  assert.equal(put({ ...start('1'), groups: ['quick', 'full'] }, end('1', [check('quick', 1)])), 'NOT_VERIFIED');
  assert.equal(put({ ...start('1'), key: null }, end('1', good, { key: null })), 'NOT_VERIFIED');
  assert.equal(put(start('1'), end('1', good), '{"event":'), 'NOT_VERIFIED');
  assert.equal(put({ ...start('1'), run: undefined }, end('1', good, { run: undefined })), 'NOT_VERIFIED');
  assert.equal(put({ ...start('1'), groups: ['quick', 'quick'] }, end('1', [check('quick', 1), check('quick', 1)])), 'NOT_VERIFIED');
  assert.equal(put(start('1'), '{"event":', start('2'), end('2', good)), 'PASS');
  assert.equal(put(start('1'), end('1', good), start('2'), end('2', [check('quick', 1, 1)], { status: 'fail', code: 1 })), 'FAIL');
});

test('필요한 경로가 사라지면 예전 통과 기록으로 verify 하지 않는다', (t) => {
  const p = project(t, { quick: [OK], requires: ['deps'] });
  fs.mkdirSync(path.join(p.root, 'deps'));
  p.run('claim', 'A', 'src/');
  assert.equal(p.run('test', 'A').code, 0);
  fs.rmSync(path.join(p.root, 'deps'), { recursive: true });
  const r = p.run('verify', 'A', '확인');
  assert.equal(r.code, 1); assert.match(r.err, /필요한 경로가 없습니다: deps/);
});
