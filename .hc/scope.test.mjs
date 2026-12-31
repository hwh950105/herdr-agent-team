// scope.mjs 모의 테스트(실제 hc·에이전트 없이 임시 폴더에서 CLI 실행). 실행: node --test .hc/scope.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isCheckConfig, parseScope, overlaps, scan } from './scope.mjs';

delete process.env.HC_TERMINAL_ID;   // 팀원 터미널에서 돌려도 '팀원은 거부' 검사에 걸리지 않게 한다

const SCOPE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'scope.mjs');

function runScope(root, args, nodeArgs = []) {
  const stdout = path.join(root, '.hc/reports/scope.stdout');
  const stderr = path.join(root, '.hc/reports/scope.stderr');
  const outFd = fs.openSync(stdout, 'w');
  try {
    const errFd = fs.openSync(stderr, 'w');
    try {
      const r = spawnSync(process.execPath, [...nodeArgs, SCOPE, ...args], {
        env: { ...process.env, HC_SCOPE_ROOT: root, HC_SCOPE_STATE: path.join(root, '.hc/tasks') }, stdio: ['ignore', outFd, errFd],
      });
      if (r.error) throw r.error;
      return { code: r.status, out: fs.readFileSync(stdout, 'utf8'), err: fs.readFileSync(stderr, 'utf8') };
    } finally { fs.closeSync(errFd); }
  } finally { fs.closeSync(outFd); }
}

function project() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'scope-test-'));
  for (const d of ['src', 'test', 'public', '.hc/tasks', '.hc/reports', '.hc/qa', '.hc/docs']) fs.mkdirSync(path.join(root, d), { recursive: true });
  for (const p of ['src/a.js', 'src/ab.js', 'test/a.test.js', 'public/index.html', '.hc/docs/lead.md', 'README.md']) fs.writeFileSync(path.join(root, p), p);
  const run = (...args) => runScope(root, args);
  const body = (id, scopeLine) => { const p = path.join(root, '.hc/tasks', `${id}.body`); fs.writeFileSync(p, `목표: x\n담당 파일: ${scopeLine}\n완료 조건: y\n`); return p; };
  const start = (id, scopeLine, ...extra) => run('start', id, 't9', body(id, scopeLine), ...extra);
  const sent = (id) => {
    fs.writeFileSync(path.join(root, '.hc/tasks', `${id}.env`), 'TARGET=t9\nTURN=1\nNUDGES=0\n');
    assert.equal(run('sent', id).code, 0);
  };
  const report = (id, st) => fs.writeFileSync(path.join(root, '.hc/reports', `${id}.md`), `[hc-report] id=${id} status=${st}\n요약: x\n`);
  const write = (p, s = 'changed') => { fs.mkdirSync(path.dirname(path.join(root, p)), { recursive: true }); fs.writeFileSync(path.join(root, p), s); };
  return { root, run, start, sent, report, write, cleanup: () => fs.rmSync(root, { recursive: true, force: true }) };
}

test('담당 파일 해석: 괄호 설명 제거, 없음, 공백 섞인 문장은 미적용', () => {
  const r = parseScope('담당 파일: src/server.js (src/ 아래 새 파일 추가 가능, src/db.js 제외), test/\n', os.tmpdir());
  assert.equal(r.status, 'applied');
  assert.deepEqual(r.entries, [{ p: 'src/server.js', dir: false }, { p: 'test', dir: true }]);
  assert.deepEqual(parseScope('담당 파일: 없음 (보고 파일만 쓴다)').entries, []);
  assert.equal(parseScope('담당 파일: 없음 (보고 파일만 쓴다)').status, 'applied');
  assert.equal(parseScope('담당 파일: C:\\x\\.hc\\qa\\v 폴더 안만 (설명)').status, 'unparsed');
  assert.equal(parseScope('담당 파일: ../밖/a.js').status, 'unparsed');
  assert.equal(parseScope('목표: 담당 파일 줄 없음').status, 'none');
  // 이름인지 설명인지 모를 괄호, 빈 값, '없음'과 경로를 함께 적은 것은 추측하지 않는다.
  for (const bad of ['src/a(b)', 'src/a(b), src/c', '', '(설명만)', '없음, src/x']) assert.equal(parseScope(`담당 파일: ${bad}`, os.tmpdir()).status, 'unparsed', bad);
  assert.deepEqual(parseScope('담당 파일: src/a.js(신규), src/b.js (참고 foo(bar), baz)', os.tmpdir()).entries.map((e) => e.p), ['src/a.js', 'src/b.js']);
});

test('절대 경로는 프로젝트 안이면 상대 경로로 바꾼다', () => {
  const root = path.join(os.tmpdir(), 'abs-root');
  const r = parseScope(`담당 파일: ${path.join(root, 'src', 'x.js')}, ${path.join(root, 'public')}\\`, root);
  assert.equal(r.status, 'applied');
  assert.deepEqual(r.entries.map((e) => e.p), ['src/x.js', 'public']);
  assert.equal(r.entries[1].dir, true);
});

test('검사 설정이 바뀌면 check와 verify가 알리되 막지 않는다', () => {
  for (const file of ['.eslintrc.json', 'eslint.config.base.mjs', 'apps/web/.eslintignore', '.prettierrc', 'biome.json', 'ruff.toml', '.flake8', '.golangci.yml', '.coveragerc', '.markdownlint-cli2.jsonc', '.stylelintrc', 'prettier.config.js', '.shellcheckrc', 'vitest.config.ts', 'jest.config.js', 'tsconfig.build.json', 'package.json', 'apps/api/package.json', 'pyproject.toml', 'Makefile', '.github/workflows/test.yml', '.hc/harness.json']) assert.ok(isCheckConfig(file), file);
  for (const file of ['src/a.js', 'src/eslint/rule.js', 'src/config.js', 'src/coverage-map.js', 'package-lock.json', 'docs/jest.md', 'src/package.json.js', 'test/a.test.js', 'src/ruffle.js', 'src/coverage.js', 'coverage.json', 'src/eslint.js', 'src/prettier.ts', 'src/ruff.py', 'src/jest.js', 'docs/eslint.md']) assert.ok(!isCheckConfig(file), file);
  const p = project();
  try {
    p.write('.eslintrc.json', '{}');
    assert.equal(p.start('t1', 'src/, .eslintrc.json').code, 0); p.sent('t1');
    p.write('src/a.js');
    assert.doesNotMatch(p.run('check', 't1').out, /검사 설정/);
    p.write('.eslintrc.json', '{"rules":{}}');
    const check = p.run('check', 't1');
    assert.equal(check.code, 0); assert.match(check.out, /주의: 검사 설정.*\.eslintrc\.json\(변경\)/);
    assert.equal(p.start('t2', 'test/').code, 0); p.sent('t2');
    p.write('.eslintrc.json', '{"rules":{"a":0}}');
    assert.doesNotMatch(p.run('check', 't2').out, /주의: 검사 설정/, '다른 작업의 변경은 그 작업에서 알린다');
    p.report('t1', 'done');
    const verify = p.run('verify', 't1', '확인함');
    assert.equal(verify.code, 0, verify.err); assert.match(verify.out, /주의: 검사 설정/);
  } finally { p.cleanup(); }
});

test('검사를 건너뛰는 표시와 비밀 키 모양이 새로 생기면 자리만 알리고 막지 않는다', () => {
  const p = project(), git = (...a) => assert.equal(spawnSync('git', ['-C', p.root, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a]).status, 0);
  const key = `ghp_${'a1B2'.repeat(9)}`;   // 저장소의 키 검사에 걸리지 않게 이어 만든다
  try {
    p.write('.gitignore', '.env\n.hc/\n');
    p.write('src/a.js', '// eslint-disable-next-line\nlet a;\n'); p.write('test/old.test.js', 'x');
    git('init', '-q'); git('add', '-A'); git('commit', '-qm', 'x');
    assert.equal(p.start('t1', 'src/, test/, docs/, .env').code, 0); p.sent('t1');
    p.write('src/a.js', '\n// eslint-disable-next-line\nlet a = 1;\n'); p.write('src/b.js', 'exit(); audit.only; const skip = false;\n');
    p.write('docs/a.md', 'test.skip 을 쓰지 마세요\n'); p.write('.env', `K=${key}\n`);
    assert.doesNotMatch(p.run('check', 't1').out, /주의/, '원래 있던 줄, 비슷한 글자, 설명 글, 무시 파일은 알리지 않는다');
    p.write('src/a.js', '// eslint-disable-next-line\nlet a = 1;\n// eslint-disable-next-line\nlet b;\n');
    p.write('test/a.test.js', `test.skip('a', () => {});\nconst k = '${key}';\n`);
    fs.unlinkSync(path.join(p.root, 'test/old.test.js'));
    git('add', '-A'); git('commit', '-qm', '확인 전에 커밋해도 시작할 때와 비교한다');
    const r = p.run('check', 't1');
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /건너뛰게 할 수 있는 표시.*src\/a\.js:3, test\/a\.test\.js:1, test\/old\.test\.js\(시험 파일 삭제\)/);
    assert.match(r.out, /비밀 키로 보이는 값.*test\/a\.test\.js:2\(GitHub\)/); assert.ok(!r.out.includes(key));
    p.report('t1', 'done');
    const v = p.run('verify', 't1', '확인함');
    assert.equal(v.code, 0, v.err); assert.match(v.out, /비밀 키로 보이는/); assert.ok(!v.out.includes(key));
    assert.match(p.run('status').out, /통합 검사: 없음/);
  } finally { p.cleanup(); }
});

test('작업 전부터 있던 표시와 이름만 바꾼 시험 파일은 새것으로 알리지 않고, 우회와 키는 따로 센다', () => {
  const p = project(), git = (...a) => assert.equal(spawnSync('git', ['-C', p.root, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a]).status, 0);
  const key = `sk_live_${'a1B2'.repeat(6)}`;
  try {
    p.write('.gitignore', '.hc/\n'); p.write('src/a.js', 'let a;\n');
    p.write('src/k.js', `const k = '${key}'; // eslint-disable-line\n`); p.write('test/old.test.js', "test.skip('a');\n");
    // git 이 아니면 새 줄인지 알 수 없다고 적는다.
    assert.equal(p.start('t0', 'test/').code, 0); p.sent('t0'); p.write('test/old.test.js', "test.skip('a');\n//\n");
    assert.match(p.run('check', 't0').out, /old\.test\.js:1\(작업 전부터 있던 줄일 수 있음\)/);
    p.run('release', 't0', 'x');
    git('init', '-q'); git('add', '-A'); git('commit', '-qm', 'x');
    p.write('src/a.js', 'let a; // eslint-disable-line\n');   // 예약 전부터 있던 커밋하지 않은 줄
    assert.equal(p.start('t1', 'src/, test/').code, 0); p.sent('t1');
    fs.renameSync(path.join(p.root, 'test/old.test.js'), path.join(p.root, 'test/new.test.js'));
    p.write('src/k.js', `\nconst k = '${key}'; // eslint-disable-line\n`); p.write('src/q.js', 'useQuery({ skip: true }); fit(box);\n');
    assert.doesNotMatch(p.run('check', 't1').out, /주의/);
    p.write('src/a.js', 'let a; // eslint-disable-line\nlet b;\n');
    assert.match(p.run('check', 't1').out, /src\/a\.js:1\(작업 전부터 있던 줄일 수 있음\)/);
    p.write('src/k.js', `const k = '${key}'; // eslint-disable-line\n`.repeat(2)); p.write('test/f.test.js', 'fdescribe(1);\ntest.fixme(1);\ntest(1, { skip: true });\n');
    const { out } = p.run('check', 't1');
    assert.match(out, /건너뛰게.*src\/k\.js:2.*f\.test\.js:1.*f\.test\.js:2.*f\.test\.js:3/);
    assert.match(out, /비밀 키로 보이는 값.*src\/k\.js:2\(Stripe\)/); assert.ok(!out.includes(key));
  } finally { p.cleanup(); }
});

test('시험이 아닌 이름으로 옮기거나 여러 개를 하나로 줄인 시험 파일은 삭제로 알린다', () => {
  const p = project(), at = (f) => path.join(p.root, f);
  try {
    p.write('root.test.js', 'root');
    for (const f of ['test/m.test.js', 'test/x.test.js', 'test/y.test.js', 'test/n.test.js']) p.write(f, /[mn]\./.test(f) ? f : 'same');
    p.write('.gitignore', '.hc/\n');
    assert.equal(spawnSync('git', ['-C', p.root, 'init', '-q']).status, 0);
    assert.equal(p.start('t1', 'src/, test/').code, 0); p.sent('t1');
    fs.renameSync(at('root.test.js'), at('renamed.test.js')); fs.renameSync(at('test/m.test.js'), at('src/m.txt')); fs.renameSync(at('test/n.test.js'), at('test/n.txt'));
    fs.renameSync(at('test/x.test.js'), at('test/z.test.js')); fs.unlinkSync(at('test/y.test.js'));
    const { out } = p.run('check', 't1');
    assert.match(out, /m\.test\.js\(시험 파일 삭제\)/); assert.match(out, /n\.test\.js\(시험 파일 삭제\)/);
    assert.equal(out.match(/[xy]\.test\.js\(시험 파일 삭제\)/g)?.length, 1, out); assert.doesNotMatch(out, /root\.test\.js\(시험/);
  } finally { p.cleanup(); }
});

test('동시에 부른 예약은 차례로 처리해 같은 파일을 한 번만 내주고, 죽은 잠금은 치운다', async () => {
  const p = project();
  try {
    const env = { ...process.env, HC_SCOPE_ROOT: p.root, HC_SCOPE_STATE: path.join(p.root, '.hc/tasks') };
    fs.writeFileSync(path.join(p.root, '.hc/tasks/reserve.lock'), String(spawnSync(process.execPath, ['-e', '']).pid));
    const codes = await Promise.all([1, 2, 3, 4, 5].map((i) => new Promise((done) => spawn(process.execPath, [SCOPE, 'claim', `c${i}`, 'src/a.js'], { env, stdio: 'ignore' }).on('close', done))));
    assert.equal(codes.filter((c) => c === 0).length, 1, String(codes));
    assert.ok(!fs.existsSync(path.join(p.root, '.hc/tasks/reserve.lock')));
  } finally { p.cleanup(); }
});

test('치우는 중인 죽은 잠금과 읽을 수 없는 잠금은 건드리지 않고, 정한 시간 뒤에 안내하며 멈춘다', () => {
  const p = project(), lock = path.join(p.root, '.hc/tasks/reserve.lock');
  process.env.HC_LOCK_WAIT_MS = '300';
  try {
    fs.writeFileSync(lock, String(spawnSync(process.execPath, ['-e', '']).pid)); fs.writeFileSync(`${lock}.reap`, '1');
    const r = p.run('claim', 'a', 'src/a.js');
    assert.equal(r.code, 1); assert.match(r.err, /reserve\.lock, .*reserve\.lock\.reap/); assert.ok(fs.existsSync(lock));
    fs.rmSync(lock); fs.mkdirSync(lock);
    assert.equal(p.run('claim', 'a', 'src/a.js').code, 1);
    fs.rmdirSync(lock); fs.rmSync(`${lock}.reap`);
    assert.equal(p.run('claim', 'a', 'src/a.js').code, 0);
  } finally { delete process.env.HC_LOCK_WAIT_MS; p.cleanup(); }
});

test('지운 줄은 새 파일 하나에만 인정하고, 시험 파일 모양을 넓게 보며, 자동으로 닫을 때도 알린다', () => {
  const p = project(), at = (f) => path.join(p.root, f), git = (...a) => assert.equal(spawnSync('git', ['-C', p.root, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a]).status, 0);
  const line = `const k = 'glpat-${'a1B2'.repeat(5)}'; // eslint-disable-line\n`;
  try {
    p.write('.gitignore', '.hc/\nold/\n'); p.write('src/one.js', line); p.write('docs/a.md', 'x // eslint-disable-line\n'); p.write('test/a.test.js', 'a'); p.write('.gitlab/b.test.js', 'b');
    git('init', '-q'); git('add', '-A'); git('commit', '-qm', 'x');
    assert.equal(p.start('t1', '없음').code, 0); p.sent('t1');
    fs.unlinkSync(at('src/one.js')); fs.unlinkSync(at('docs/a.md')); p.write('src/two.js', line); p.write('src/three.js', line); p.write('src/x.js', 'x // eslint-disable-line\n');
    fs.mkdirSync(at('test/old')); fs.renameSync(at('test/a.test.js'), at('test/old/a.test.js'));   // 무시하는 폴더
    fs.renameSync(at('.gitlab/b.test.js'), at('docs/b.test.js'));   // 시험이 돌지 않을 수 있는 다른 최상위 폴더
    p.write('test.js', 'test("a", { skip: true });\n'); p.write('tests/test_m.py', 'model.fit(x)\n');
    p.report('t1', 'done');
    const { out } = p.run('settle', 't1');
    assert.match(out, /예약 닫음/);
    assert.equal(out.match(/src\/(?:two|three)\.js:1\(GitLab\)/g)?.length, 1, out);
    const all = fs.readFileSync(at('.hc/tasks/t1.check.txt'), 'utf8');
    for (const note of ['a.test.js(시험 파일 삭제)', 'b.test.js(시험 파일 삭제)', 'src/x.js:1', 'test.js:1']) assert.ok(all.includes(note), note + all);
    assert.doesNotMatch(out, /test_m\.py:/);
  } finally { p.cleanup(); }
});

test('기록 폴더를 읽을 수 없는 샌드박스에서는 이유를 알리고 8로 끝난다', { skip: process.platform === 'win32' || process.getuid() === 0 }, () => {
  const p = project(), dir = path.join(p.root, '.hc/tasks');
  try {
    fs.chmodSync(dir, 0);
    const r = p.run('status');
    assert.equal(r.code, 8); assert.match(r.err, /샌드박스/); assert.doesNotMatch(r.err, /at .*scope\.mjs/);
    // 위 폴더부터 막혀도 '작업 없음'이라고 하지 않는다.
    fs.mkdirSync(path.join(p.root, 'blocked/state'), { recursive: true }); fs.chmodSync(path.join(p.root, 'blocked'), 0);
    const env = { ...process.env, HC_SCOPE_ROOT: p.root, HC_SCOPE_STATE: path.join(p.root, 'blocked/state') };
    fs.chmodSync(dir, 0o755);
    const doctor = () => JSON.parse(spawnSync(process.execPath, [path.join(path.dirname(SCOPE), 'doctor.mjs'), '--json', '--root', p.root], { env, encoding: 'utf8' }).stdout).tasks;
    assert.equal(spawnSync(process.execPath, [SCOPE, 'status'], { env }).status, 8);
    assert.ok(doctor().unreadable);
    // 이름만 보이고 내용은 볼 수 없는 폴더, 한쪽이 깨진 종료 기록
    const state = path.join(p.root, 'blocked/state'), put = (n, v) => fs.writeFileSync(path.join(state, n), JSON.stringify(v));
    fs.chmodSync(path.join(p.root, 'blocked'), 0o755); put('J.scope.json', {}); fs.chmodSync(state, 0o400);
    assert.ok(doctor().unreadable);
    fs.chmodSync(state, 0o755);
    put('J.verified.json', { at: '2026-01-01T00:00:00Z', note: '', scopeChecked: true, hashes: {} }); assert.equal(doctor().open.length, 0);
    put('J.released.json', {}); assert.equal(doctor().open.length, 1);
  } finally { if (fs.existsSync(path.join(p.root, 'blocked'))) fs.chmodSync(path.join(p.root, 'blocked'), 0o755); fs.chmodSync(dir, 0o755); p.cleanup(); }
});

test('겹침 판정: 접두사 문자열이 아니라 경로 단위, 대소문자 무시', () => {
  const e = (p, dir = false) => ({ p, dir });
  assert.equal(overlaps([e('src/a')], [e('src/ab')]), null);
  assert.ok(overlaps([e('src', true)], [e('src/a.js')]));
  assert.ok(overlaps([e('src/a.js')], [e('src/a.js')]));
  assert.equal(overlaps([e('src', true)], [e('srcx', true)]), null);
  assert.equal(overlaps([], [e('src', true)]), null);
  assert.ok(parseScope('담당 파일: SRC/A.js').entries[0].p === 'src/a.js');
});

test('시작 전 범위 겹침이면 거부(6), 겹치지 않으면 허용, release 후 허용', () => {
  const t = project();
  try {
    assert.equal(t.start('A', 'src/').code, 0);
    const b = t.start('B', 'src/a.js, public/');
    assert.equal(b.code, 6);
    assert.match(b.err, /범위 겹침/);
    assert.equal(t.start('C', 'public/, test/').code, 0);
    assert.equal(t.run('release', 'A', '재할당').code, 0);
    assert.equal(t.start('B2', 'src/a.js').code, 0);
  } finally { t.cleanup(); }
});

test('수정 재지시는 계열별 3회까지, 4번째는 거부(6). 이전 작업은 superseded 로 해제', () => {
  const t = project();
  try {
    assert.equal(t.start('F', 'src/a.js').code, 0); t.sent('F'); t.report('F', 'done');
    let prev = 'F';
    for (let n = 1; n <= 3; n++) {
      const r = t.start(`F${n}`, 'src/a.js', '--fix-of', prev);   // 같은 파일이지만 같은 계열이라 겹침 아님
      assert.equal(r.code, 0, r.err);
      assert.match(r.out, new RegExp(`자동 수정 ${n}/3`));
      t.sent(`F${n}`); t.report(`F${n}`, 'done');
      prev = `F${n}`;
    }
    const r4 = t.start('F4', 'src/a.js', '--fix-of', 'F3');
    assert.equal(r4.code, 6);
    assert.match(r4.err, /이미 3회/);
    const st = t.run('status', '--all').out;
    assert.match(st, /F\t.*released/);
    assert.match(st, /F3\t.*3\/3 ←F2/);
  } finally { t.cleanup(); }
});

test('verified 작업에는 --fix-of 불가', () => {
  const t = project();
  try {
    t.start('V', 'src/a.js'); t.sent('V'); t.report('V', 'done');
    assert.equal(t.run('verify', 'V', '확인').code, 0);
    assert.equal(t.start('V1', 'src/a.js', '--fix-of', 'V').code, 6);
  } finally { t.cleanup(); }
});

test('완료 후 변경 분류: 범위 안 0, 다른 작업 범위는 표시만, 범위 밖 7, 프로토콜 폴더는 무시', () => {
  const t = project();
  try {
    t.start('BE', 'src/, test/'); t.start('FE', 'public/');
    t.write('src/a.js'); t.write('test/new.test.js');
    t.write('.hc/qa/BE/shot.png'); t.write('.hc/reports/BE.md', '[hc-report] id=BE status=done');
    let r = t.run('check', 'BE');
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /변경 src\/a\.js +— 범위 안/);
    assert.match(r.out, /추가 test\/new\.test\.js +— 범위 안/);
    assert.doesNotMatch(r.out, /\.hc\/qa|\.hc\/reports/);
    t.write('public/index.html');
    r = t.run('check', 'BE');
    assert.equal(r.code, 0);
    assert.match(r.out, /public\/index\.html +— 다른 작업 범위\(FE\)/);
    t.write('.hc/docs/lead.md'); fs.rmSync(path.join(t.root, 'README.md'));
    r = t.run('check', 'BE');
    assert.equal(r.code, 7);
    assert.match(r.out, /변경 \.hc\/docs\/lead\.md +— 범위 밖/);
    assert.match(r.out, /삭제 README\.md +— 범위 밖/);
  } finally { t.cleanup(); }
});

test('의존성·캐시 폴더(.venv, __pycache__ 등)는 어느 깊이든 범위 검사에서 뺀다', () => {
  const t = project();
  try {
    t.start('BE', 'src/');
    t.write('.venv/Lib/site-packages/x/__init__.py');
    t.write('src/__pycache__/a.cpython-312.pyc');
    t.write('.pytest_cache/v/cache/nodeids');
    t.write('test/.mypy_cache/x.json'); t.write('.ruff_cache/x');
    const r = t.run('check', 'BE');
    assert.equal(r.code, 0, r.out);
    assert.doesNotMatch(r.out, /\.venv|__pycache__|_cache/);
  } finally { t.cleanup(); }
});

test('verify: done 보고만, 범위 밖 변경 있으면 거부(7), 이후 범위 파일이 바뀌면 status 에 표시', () => {
  const t = project();
  try {
    t.start('W', 'src/a.js'); t.sent('W');
    assert.equal(t.run('verify', 'W', '확인').code, 6);          // 보고 전(working)
    t.report('W', 'failed');
    assert.equal(t.run('verify', 'W', '확인').code, 6);          // failed
    t.report('W', 'done'); t.write('README.md');
    assert.equal(t.run('verify', 'W', '확인').code, 7);          // 범위 밖 변경
    t.write('README.md', 'README.md');                     // 원래대로
    t.write('src/a.js');
    const v = t.run('verify', 'W', '테스트 통과');
    assert.equal(v.code, 0, v.err + v.out);
    assert.match(t.run('status', '--all').out, /W\tt9\tverified\t/);
    t.write('src/a.js', 'again');
    assert.match(t.run('status', '--all').out, /W\tt9\tverified\*/);
  } finally { t.cleanup(); }
});

test('담당 파일을 해석할 수 없거나 줄이 없으면 예약하지 않고, 줄 없이 예약된 옛 기록의 check 는 판정 불가(8)', () => {
  const t = project();
  try {
    assert.equal(t.start('U', 'public 폴더 안만').code, 8);
    assert.equal(t.run('claim', 'U', 'src/*').code, 8);
    assert.equal(fs.existsSync(path.join(t.root, '.hc/tasks/U.scope.json')), false);
    t.write('.hc/tasks/U.body', '목표: x\n');
    const r = t.run('start', 'U', 't9', path.join(t.root, '.hc/tasks/U.body'));
    assert.equal(r.code, 8);
    assert.match(r.err, /줄이 없어/);
    assert.equal(t.start('U', '없음').code, 0);
    const old = path.join(t.root, '.hc/tasks/U.scope.json');
    fs.writeFileSync(old, JSON.stringify({ ...JSON.parse(fs.readFileSync(old, 'utf8')), scope: { status: 'none', raw: '', entries: [] } }));
    t.write('public/index.html');
    assert.equal(t.run('check', 'U').code, 8);
    t.report('U', 'done');
    assert.equal(t.run('verify', 'U', '확인').code, 8);
    assert.equal(fs.existsSync(path.join(t.root, '.hc/tasks/U.verified.json')), false);
  } finally { t.cleanup(); }
});

test('수정 지시를 옛 작업에서 다시 분기하여 횟수를 우회할 수 없다', () => {
  const t = project();
  try {
    t.start('F', 'src/a.js'); t.sent('F'); t.report('F', 'failed');
    assert.equal(t.start('F1', 'src/a.js', '--fix-of', 'F').code, 0);
    t.sent('F1'); t.report('F1', 'failed');
    assert.equal(t.start('branch', 'src/a.js', '--fix-of', 'F').code, 6);
    assert.equal(t.start('F2', 'src/a.js', '--fix-of', 'F1').code, 0);
  } finally { t.cleanup(); }
});

test('보고 전에는 다른 대상으로 같은 계열의 수정 지시를 만들 수 없다', () => {
  const t = project();
  try {
    t.start('F', 'src/a.js'); t.sent('F');
    assert.equal(t.start('F1', 'src/a.js', '--fix-of', 'F').code, 6);
  } finally { t.cleanup(); }
});

test('병렬 작업을 순서대로 verify해도 먼저 완료된 작업의 정상 변경을 위반으로 보지 않는다', () => {
  const t = project();
  try {
    t.start('BE', 'src/'); t.start('FE', 'public/');
    t.write('src/a.js'); t.write('public/index.html');
    t.report('BE', 'done'); t.report('FE', 'done');
    assert.equal(t.run('verify', 'BE', '확인').code, 0);
    const result = t.run('verify', 'FE', '확인');
    assert.equal(result.code, 0, result.out + result.err);
  } finally { t.cleanup(); }
});

test('완료된 다른 작업의 검증 이후 변경은 면제하지 않는다', () => {
  const t = project();
  try {
    t.start('A', 'src/'); t.start('B', 'public/');
    t.write('src/a.js'); t.report('A', 'done');
    assert.equal(t.run('verify', 'A', '확인').code, 0);
    t.write('src/a.js', '검증 후 다시 변경'); t.report('B', 'done');
    assert.equal(t.run('check', 'B').code, 7);
    assert.equal(t.run('verify', 'B', '확인').code, 7);
  } finally { t.cleanup(); }
});

test('해제 시점의 정확한 변경만 병렬 작업에서 면제한다', () => {
  const t = project();
  try {
    t.start('A', 'src/'); t.start('B', 'public/');
    t.write('src/a.js');
    assert.equal(t.run('release', 'A', '확인 후 인수').code, 0);
    assert.equal(t.run('check', 'B').code, 0);
    t.write('src/a.js', '해제 후 다시 변경');
    assert.equal(t.run('check', 'B').code, 7);
  } finally { t.cleanup(); }
});

test('수정 지시의 전송 실패는 부모 예약을 해제하지 않고 재시도 기준선을 보존한다', () => {
  const t = project();
  try {
    t.start('F', 'src/a.js'); t.sent('F'); t.report('F', 'failed');
    assert.equal(t.start('F1', 'src/a.js', '--fix-of', 'F').code, 0);
    assert.equal(fs.existsSync(path.join(t.root, '.hc/tasks/F.released.json')), false);
    t.write('README.md');
    assert.equal(t.start('F1', 'src/a.js', '--fix-of', 'F').code, 0);
    assert.equal(t.run('check', 'F1').code, 7);
    t.sent('F1');
    assert.equal(fs.existsSync(path.join(t.root, '.hc/tasks/F.released.json')), true);
  } finally { t.cleanup(); }
});

test('verified 이후 담당 디렉터리에 새 파일이 생겨도 변경됨으로 표시한다', () => {
  const t = project();
  try {
    t.start('V', 'src/'); t.report('V', 'done');
    assert.equal(t.run('verify', 'V', '확인').code, 0);
    t.write('src/new.js');
    assert.match(t.run('status', '--all').out, /V\tt9\tverified\*/);
  } finally { t.cleanup(); }
});

test('다른 작업 ID의 보고를 현재 작업의 done으로 인정하지 않는다', () => {
  const t = project();
  try {
    t.start('V', 'src/');
    t.write('.hc/reports/V.md', '[hc-report] id=OTHER status=done');
    assert.equal(t.run('verify', 'V', '확인').code, 6);
  } finally { t.cleanup(); }
});

test('경로 별칭으로 소유 중복을 우회할 수 없다', () => {
  const t = project();
  try {
    assert.equal(t.start('A', 'src/').code, 0);
    assert.equal(t.start('B', '././src/a.js').code, 6);
    assert.equal(parseScope('담당 파일: src/*', t.root).status, 'unparsed');
  } finally { t.cleanup(); }
});

test('claim: Claude 직접 작업도 예약되어 겹침 검사·check 대상이 된다', () => {
  const t = project();
  try {
    assert.equal(t.run('claim', 'C1', 'src/a.js', 'README.md').code, 0);
    assert.equal(t.start('X', 'src/').code, 6);
    t.write('README.md');
    assert.equal(t.run('check', 'C1').code, 0);
    assert.equal(t.run('verify', 'C1', '확인').code, 0);
    assert.equal(t.start('X2', 'src/').code, 0);
  } finally { t.cleanup(); }
});

test('보낸 작업ID로 다시 start 하면 거부, 보내기 전 재시도는 기준선을 보존한다', () => {
  const t = project();
  try {
    assert.equal(t.start('R', 'src/a.js').code, 0);
    t.write('README.md');
    assert.equal(t.start('R', 'src/a.js').code, 0);        // 전송 실패 후 같은 ID로 재시도
    assert.equal(t.run('check', 'R').code, 7);
    assert.equal(t.start('R', 'public/').code, 1);
    t.sent('R');
    assert.equal(t.start('R', 'src/a.js').code, 1);
  } finally { t.cleanup(); }
});

test('verified claim ID를 새 범위로 재사용하지 않는다', () => {
  const t = project();
  try {
    assert.equal(t.run('claim', 'C', 'src/a.js').code, 0);
    assert.equal(t.run('verify', 'C', '확인').code, 0);
    assert.equal(t.run('claim', 'C', 'public/').code, 1);
  } finally { t.cleanup(); }
});

test('scope 직접 실행도 상위 경로 작업ID를 거부한다', () => {
  const t = project();
  try {
    assert.equal(t.run('claim', '../escape', 'src/').code, 1);
  } finally { t.cleanup(); }
});

test('디렉터리 열거 및 파일 읽기 오류를 빈 스냅샷으로 숨기지 않는다', (context) => {
  const t = project();
  try {
    const originalRead = fs.readdirSync;
    context.mock.method(fs, 'readdirSync', (dir, ...args) => {
      if (dir === path.join(t.root, 'src')) throw new Error('주입한 디렉터리 읽기 실패');
      return originalRead(dir, ...args);
    });
    assert.throws(() => scan(t.root), /디렉터리 읽기 실패/);
    context.mock.restoreAll();
    const originalOpen = fs.openSync;
    context.mock.method(fs, 'openSync', (file, ...args) => {
      if (file === path.join(t.root, 'src/a.js')) throw new Error('주입한 파일 읽기 실패');
      return originalOpen(file, ...args);
    });
    assert.throws(() => scan(t.root), /파일 읽기 실패/);
  } finally { context.mock.restoreAll(); t.cleanup(); }
});

test('손상된 소유 기록을 무시하고 겹치는 작업을 시작하지 않는다', () => {
  const t = project();
  try {
    t.start('A', 'src/');
    t.write('.hc/tasks/A.scope.json', '{broken');
    assert.equal(t.start('B', 'src/').code, 8);
    t.write('.hc/tasks/A.scope.json', JSON.stringify({ id: 'A', scope: { status: 'applied', entries: [] } }));
    assert.equal(t.start('B', 'src/').code, 8);
  } finally { t.cleanup(); }
});

test('깨진 검증·해제 기록은 예약을 닫지 않고 시작과 검사를 판정 불가로 끝낸다', () => {
  const t = project();
  try {
    assert.equal(t.start('A', 'src/').code, 0);
    for (const [suffix, contents] of [
      ['verified', '{broken'],
      ['released', JSON.stringify({ at: new Date().toISOString(), reason: '중단', hashes: [] })],
    ]) {
      const marker = `.hc/tasks/A.${suffix}.json`;
      t.write(marker, contents);
      for (const r of [t.start('B', 'src/'), t.run('check', 'A'), t.run('status')]) {
        assert.equal(r.code, 8, r.out + r.err);
        assert.ok(r.err.includes(`A.${suffix}.json`), r.err);
      }
      assert.equal(fs.existsSync(path.join(t.root, '.hc/tasks/B.scope.json')), false);
      fs.renameSync(path.join(t.root, marker), path.join(t.root, `${marker}.fixture`));
    }
    assert.equal(t.start('B', 'src/').code, 6);
  } finally { t.cleanup(); }
});

test('__proto__와 constructor 파일을 기준선과 종료 시점 해시에 보존한다', () => {
  const t = project();
  try {
    t.write('__proto__', '변경 전');
    assert.equal(t.start('B', 'src/').code, 0);
    assert.equal(t.run('claim', 'A', '__proto__', 'constructor').code, 0);
    t.write('__proto__', '변경 후');
    t.write('constructor', '새 파일');
    const check = t.run('check', 'A');
    assert.equal(check.code, 0, check.out + check.err);
    assert.match(check.out, /변경 __proto__  — 범위 안/);
    assert.match(check.out, /추가 constructor  — 범위 안/);
    assert.equal(t.run('release', 'A', '중단').code, 0);
    const checkOther = t.run('check', 'B');
    assert.equal(checkOther.code, 0, checkOther.out + checkOther.err);
    assert.match(checkOther.out, /__proto__  — 다른 작업 범위\(A\)/);
    assert.match(checkOther.out, /constructor  — 다른 작업 범위\(A\)/);
  } finally { t.cleanup(); }
});

test('링크를 거치는 담당 파일은 거부하고, 링크 자체는 가리키는 곳의 변경만 본다', () => {
  const t = project();
  try {
    fs.symlinkSync(path.join(t.root, 'src'), path.join(t.root, 'alias'), process.platform === 'win32' ? 'junction' : 'dir');
    assert.equal(parseScope('담당 파일: alias/a.js', t.root).status, 'unparsed');
    assert.equal(t.start('X', 'alias/a.js').code, 8);
    assert.equal(t.start('L', 'src/').code, 0);
    t.write('src/a.js');
    assert.equal(t.run('check', 'L').code, 0);
    fs.unlinkSync(path.join(t.root, 'alias'));
    fs.symlinkSync(path.join(t.root, 'test'), path.join(t.root, 'alias'), process.platform === 'win32' ? 'junction' : 'dir');
    const r = t.run('check', 'L');
    assert.equal(r.code, 7);
    assert.match(r.out, /변경 alias /);
  } finally { t.cleanup(); }
});

test('라우트 이름의 대괄호·괄호와 이미 있는 공백 이름을 경로로 받고 겹침을 막는다', () => {
  const t = project();
  try {
    t.write('src/my file.js');
    const paths = (line) => { const r = parseScope(`담당 파일: ${line}`, t.root); return r.status === 'applied' ? r.entries.map((e) => e.p) : r.status; };
    assert.deepEqual(paths('app/[id]/page.tsx, app/(auth)/login.tsx (새 파일), app/(shop), src/my file.js'), ['app/[id]/page.tsx', 'app/(auth)/login.tsx', 'app/(shop)', 'src/my file.js']);
    assert.deepEqual(paths('(auth)/x.tsx, src/a.js(설명), src/ (a (b), c 제외)'), ['(auth)/x.tsx', 'src/a.js', 'src']);
    assert.equal(paths('src/no file.js'), 'unparsed');
    assert.equal(t.start('A', 'app/[id]/page.tsx').code, 0);
    assert.equal(t.start('B', 'app/[id]/').code, 6);
  } finally { t.cleanup(); }
});

test('git이 무시하는 폴더의 산출물은 범위 밖 변경이 아니고, 그 밖의 무시 파일과 .hc 는 계속 본다', () => {
  const t = project();
  try {
    assert.equal(spawnSync('git', ['init', '-q'], { cwd: t.root }).status, 0);
    t.write('.gitignore', 'dist/\n*.log\n.hc/logs/\n');
    t.write('logs/a.log');
    assert.equal(t.start('G', 'src/').code, 0);
    t.write('dist/out.js'); t.write('src/dist/out.js');
    assert.equal(t.run('check', 'G').code, 0);
    t.write('logs/new.js'); t.write('.hc/logs/x'); t.write('b.log');
    const r = t.run('check', 'G');
    assert.equal(r.code, 7);
    for (const f of ['logs/new.js', '.hc/logs/x', 'b.log']) assert.ok(r.out.includes(`추가 ${f} `), f);
    assert.doesNotMatch(r.out, /logs\/a\.log|dist/);
    assert.equal(t.run('claim', 'D', 'dist/').code, 0);
    assert.match(t.run('check', 'D').out, /dist\/ 는 스냅샷 제외 경로/);
  } finally { t.cleanup(); }
});

test('커밋되지 않는 git 무시 규칙을 바꿔 새 폴더를 숨기면 변경으로 잡는다', () => {
  const t = project();
  try {
    const git = (...a) => assert.equal(spawnSync('git', a, { cwd: t.root }).status, 0);
    git('init', '-q');
    assert.equal(t.start('G', 'src/').code, 0);
    assert.equal(t.run('check', 'G').code, 0);
    const exclude = path.join(t.root, '.git/info/exclude'), before = fs.existsSync(exclude) ? fs.readFileSync(exclude) : '';
    fs.mkdirSync(path.dirname(exclude), { recursive: true });
    fs.writeFileSync(exclude, 'hidden/\n'); t.write('hidden/x.js');
    assert.equal(t.run('check', 'G').code, 7);
    fs.writeFileSync(exclude, before); fs.rmSync(path.join(t.root, 'hidden'), { recursive: true });
    assert.equal(t.run('check', 'G').code, 0);
    t.write('.git/my-ignore', 'hidden/\n'); git('config', 'core.excludesFile', path.join(t.root, '.git/my-ignore')); t.write('hidden/x.js');
    assert.equal(t.run('check', 'G').code, 7);
  } finally { t.cleanup(); }
});

test('끝난 읽기 전용 작업만 저절로 닫고, 쓰기 작업·미완료는 남기며, 그동안 바뀐 파일은 알린다', () => {
  const t = project();
  const closed = (id) => fs.existsSync(path.join(t.root, '.hc/tasks', `${id}.released.json`));
  try {
    for (const [id, scope] of [['R', '없음'], ['Q', '.hc/qa/Q/'], ['W', 'src/'], ['F', '없음'], ['P', '없음']]) { assert.equal(t.start(id, scope).code, 0); t.sent(id); }
    for (const id of ['R', 'Q', 'W']) t.report(id, 'done');
    t.report('F', 'failed');
    for (const id of ['R', 'Q', 'W', 'F', 'P', 'none']) assert.equal(t.run('settle', id).code, 0, id);
    assert.deepEqual(['R', 'Q', 'W', 'F', 'P'].filter(closed), ['R', 'Q']);
    assert.match(t.run('release', 'W', '확인').out, /verify/);
    t.write('public/index.html'); t.report('P', 'done');
    assert.match(t.run('settle', 'P').out, /예약 닫음.*1개가 바뀌었습니다: public\/index\.html/);
    assert.match(fs.readFileSync(path.join(t.root, '.hc/tasks/P.released.json'), 'utf8'), /바뀐 파일 1개: public\/index\.html/);
  } finally { t.cleanup(); }
});

test('하드 링크 파일도 검사 가능한 일반 파일로 취급하지 않는다', () => {
  const t = project();
  try {
    fs.linkSync(path.join(t.root, 'src/a.js'), path.join(t.root, 'public/alias.js'));
    assert.equal(t.start('L', 'src/').code, 8);
  } finally { t.cleanup(); }
});

test('Unicode 정규화로 같은 이름이 되는 별개 파일은 조용히 덮어쓰지 않는다', (context) => {
  const t = project();
  try {
    t.write('src/\u00e9.js', '첫 번째 파일');
    t.write('src/e\u0301.js', '두 번째 파일');
    if (fs.readdirSync(path.join(t.root, 'src')).filter((name) => name.normalize('NFC') === '\u00e9.js').length < 2) {
      context.skip('파일시스템이 Unicode 정규화 별칭을 같은 파일로 취급함');
      return;
    }
    assert.equal(t.start('NFC', 'src/').code, 8);
  } finally { t.cleanup(); }
});

test('읽는 도중 계속 바뀌는 파일은 검사를 멈추지 않고 unstable 표식으로 기록한다', (context) => {
  const t = project();
  try {
    t.write('data/app.db-wal', 'wal');
    const target = path.join(t.root, 'data/app.db-wal');
    const originalStat = fs.statSync;
    let n = 0;
    context.mock.method(fs, 'statSync', (file, ...args) => {
      const st = originalStat(file, ...args);
      return file === target ? { ...st, nlink: st.nlink, size: st.size, ctimeMs: st.ctimeMs, mtimeMs: st.mtimeMs + n++ } : st;
    });
    const snap = scan(t.root);
    assert.match(snap['data/app.db-wal'], /^unstable:/);
    assert.match(snap['src/a.js'], /^[0-9a-f]{40}$/);
  } finally { context.mock.restoreAll(); t.cleanup(); }
});

// 크기·mtime 은 고정하고 ctime 만 stat 마다 바꾸는 preload. 매 scan 의 unstable 표식이 같은 문자열이 된다(표식 충돌).
function collidingProject(rel) {
  const t = project();
  t.write(rel, 'aa');
  const target = path.join(t.root, rel);
  const preload = path.join(t.root, '.hc/tasks/unstable-preload.mjs');
  fs.writeFileSync(preload, `import fs from 'node:fs';
const target = ${JSON.stringify(target)}; const orig = fs.statSync; let n = 0;
fs.statSync = (p, ...a) => { const s = orig(p, ...a); if (String(p) !== target) return s;
  return Object.assign(Object.create(Object.getPrototypeOf(s)), s, { mtimeMs: 10, ctimeMs: n++ }); };
`);
  const run = (...args) => runScope(t.root, args, ['--import', pathToFileURL(preload).href]);
  const start = (id, scopeLine) => {
    const b = path.join(t.root, '.hc/tasks', `${id}.body`);
    fs.writeFileSync(b, `목표: x\n담당 파일: ${scopeLine}\n완료 조건: y\n`);
    return run('start', id, 't9', b);
  };
  return { ...t, run, start };
}

test('unstable 표식이 같은 문자열이어도 미소유 변경을 놓치지 않는다', () => {
  const t = collidingProject('data/app.log');
  try {
    assert.equal(t.start('U', 'src/a.js').code, 0);
    assert.match(JSON.parse(fs.readFileSync(path.join(t.root, '.hc/tasks/U.scope.json'), 'utf8')).baseline['data/app.log'], /^unstable:2:10$/);
    t.write('data/app.log', 'bb');
    const r = t.run('check', 'U');
    assert.equal(r.code, 7, r.out + r.err);
    assert.match(r.out, /data\/app\.log/);
  } finally { t.cleanup(); }
});

test('unstable 파일이 담긴 verified 는 status 에서 항상 이후 변경됨으로 표시한다', () => {
  const t = collidingProject('data/app.log');
  try {
    assert.equal(t.run('claim', 'V', 'data/').code, 0);
    const v = t.run('verify', 'V', '근거');
    assert.equal(v.code, 0, v.out + v.err);
    assert.match(v.out, /경고: 계속 바뀌던 파일 data\/app\.log/);
    t.write('data/app.log', 'cc');
    assert.match(t.run('status', '--all').out, /V\t[^\n]*verified\*/);
  } finally { t.cleanup(); }
});

test('해제된 작업의 unstable 표식과 같아도 이후 변경을 그 작업 변경으로 면제하지 않는다', () => {
  const t = collidingProject('data/app.log');
  try {
    assert.equal(t.start('T', 'src/a.js').code, 0);
    assert.equal(t.run('claim', 'P', 'data/').code, 0);
    assert.equal(t.run('release', 'P', '테스트').code, 0);
    t.write('data/app.log', 'dd');
    const r = t.run('check', 'T');
    assert.equal(r.code, 7, r.out + r.err);
    assert.doesNotMatch(r.out, /다른 작업 범위\(P\)/);
  } finally { t.cleanup(); }
});

test('실행 중 프로세스가 쓰는 파일이 있어도 send 예약은 되고, 미예약이면 미소유 변경 7·예약하면 0', async () => {
  const t = project();
  const log = path.join(t.root, 'data/app.log');
  t.write('data/app.log', 'x'.repeat(1 << 20));
  const writer = spawn(process.execPath, ['-e',
    `const fs=require('fs');const p=process.argv[1];setInterval(()=>{for(let i=0;i<50;i++)fs.appendFileSync(p,'line\\n')},1)`,
    log], { stdio: 'ignore' });
  let exited = false;
  const exit = new Promise((r) => { writer.once('exit', () => { exited = true; r(); }); writer.once('error', () => { exited = true; r(); }); });
  // 고정 sleep 대신 실제로 파일이 커질 때까지 기다린다(제한 10초, writer 가 먼저 끝나면 즉시 실패).
  const grows = async () => {
    const s0 = fs.statSync(log).size;
    for (const end = Date.now() + 10000; Date.now() < end;) {
      if (exited) throw new Error('writer 가 먼저 종료됨');
      if (fs.statSync(log).size > s0) return;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error('writer 가 10초 안에 쓰지 않음');
  };
  try {
    await grows();
    assert.equal(t.start('W1', 'src/a.js').code, 0);
    await grows();
    assert.equal(t.run('check', 'W1').code, 7);
    assert.equal(t.run('release', 'W1', 'test').code, 0);
    assert.equal(t.start('W2', 'data/').code, 0);
    await grows();
    assert.equal(t.run('check', 'W2').code, 0);
  } finally {
    if (!exited) writer.kill();
    await Promise.race([exit, new Promise((r) => setTimeout(r, 5000).unref())]);
    t.cleanup();
  }
});

test('예약 기록을 저장한 뒤 임시 파일을 남기지 않는다', () => {
  const t = project();
  try {
    assert.equal(t.run('claim', 'A', 'src/').code, 0);
    assert.equal(t.run('release', 'A', '작업 중단').code, 0);
    assert.deepEqual(fs.readdirSync(path.join(t.root, '.hc/tasks')).sort(), [
      'A.released.json',
      'A.scope.json',
    ]);
  } finally { t.cleanup(); }
});

test('남은 임시 파일은 현황과 새 예약에서 무시한다', () => {
  const t = project();
  try {
    t.write('.hc/tasks/x.scope.json.123.abc.tmp', '{broken');
    const status = t.run('status');
    assert.equal(status.code, 0);
    assert.match(status.out, /예약 기록 없음/);
    assert.equal(t.start('B', 'src/').code, 0);
    assert.equal(t.run('status').code, 0);
  } finally { t.cleanup(); }
});

test('스냅샷 제외 범위는 check와 verify에서 수동 확인을 안내한다', () => {
  const t = project();
  try {
    assert.equal(t.start('qa', '.hc/qa/t1/').code, 0);
    t.write('.hc/qa/t1/result.txt');
    t.report('qa', 'done');
    for (const command of ['check', 'verify']) {
      const result = t.run(command, 'qa', '확인');
      assert.equal(result.code, 0);
      assert.match(result.out, /\.hc\/qa\/t1\/.*스냅샷 제외.*직접 확인/);
    }

    assert.equal(t.start('normal', 'src/').code, 0);
    t.write('src/a.js');
    const normal = t.run('check', 'normal');
    assert.equal(normal.code, 0);
    assert.doesNotMatch(normal.out, /스냅샷 제외/);
  } finally { t.cleanup(); }
});

test('기록은 프로젝트 밖에 두고, 처음 쓸 때 옛 기록을 옮겨 담으며, 프로젝트 안에 꾸며 넣은 확정 기록은 믿지 않는다', () => {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'hc-state-')));
  const root = path.join(base, 'proj'), tasks = path.join(root, '.hc/tasks');
  fs.mkdirSync(tasks, { recursive: true });
  const env = { ...process.env, HC_SCOPE_ROOT: root, XDG_STATE_HOME: path.join(base, 'state'), LOCALAPPDATA: path.join(base, 'state') };
  delete env.HC_SCOPE_STATE;
  const run = (...args) => spawnSync(process.execPath, [fileURLToPath(new URL('./scope.mjs', import.meta.url)), ...args], { env, encoding: 'utf8' });
  const old = { id: 'OLD', target: '(PM)', kind: 'claim', root: 'OLD', fixOf: null, attempt: 0, startedAt: new Date().toISOString(), baseline: {}, scope: { status: 'applied', raw: 'a.js', entries: [{ p: 'a.js', dir: false }] } };
  fs.writeFileSync(path.join(tasks, 'OLD.scope.json'), JSON.stringify(old));
  assert.match(run('status').stdout, /OLD/);
  assert.ok(!fs.existsSync(env.XDG_STATE_HOME));   // 읽기만 할 때는 만들지 않는다
  assert.equal(run('claim', 'NEW', 'a.js').status, 6);   // 옛 예약과 겹침
  const r = run('claim', 'NEW', 'b.js');
  assert.equal(r.status, 0, r.stderr);
  const [dir] = fs.readdirSync(path.join(env.XDG_STATE_HOME, 'hc-agents'));
  assert.match(dir, /^scope-proj-[0-9a-f]{12}$/);
  assert.deepEqual(fs.readdirSync(path.join(env.XDG_STATE_HOME, 'hc-agents', dir)).sort(), ['NEW.scope.json', 'OLD.scope.json']);
  assert.ok(!fs.existsSync(path.join(tasks, 'NEW.scope.json')));
  fs.writeFileSync(path.join(tasks, 'NEW.released.json'), JSON.stringify({ at: new Date().toISOString(), reason: '위조', hashes: {} }));
  assert.equal(run('claim', 'X', 'b.js').status, 6);
  fs.rmSync(base, { recursive: true, force: true });
});

test('팀원 터미널에서는 작업 기록을 바꾸는 명령을 거부하고, 조회와 PM의 명령은 받는다', { skip: process.platform === 'win32' }, () => {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'hc-caller-'))), root = path.join(base, 'proj'), bin = path.join(base, 'bin');
  for (const d of [path.join(root, '.hc'), bin]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(bin, 'hc'), '#!/bin/sh\nprintf \'{"address":"%s","name":"%s"}\' "$2" "$CALLER"\n', { mode: 0o700 });
  const run = (caller, ...args) => spawnSync(process.execPath, [fileURLToPath(new URL('./scope.mjs', import.meta.url)), ...args],
    { encoding: 'utf8', env: { ...process.env, PATH: `${bin}:/usr/bin:/bin`, CALLER: caller, HC_TERMINAL_ID: 't9', HC_SCOPE_ROOT: root, HC_SCOPE_STATE: path.join(base, 'state') } });
  for (const args of [['claim', 'A', 'a.js'], ['verify', 'A', 'x'], ['release', 'A', 'x']]) { const r = run('repo-dev1', ...args); assert.equal(r.status, 1); assert.match(r.stderr, /PM만/); }
  assert.equal(run('repo-dev1', 'status').status, 0);
  const pm = run('', 'claim', 'A', 'a.js');
  assert.equal(pm.status, 0, pm.stderr);
  fs.rmSync(base, { recursive: true });
});

test('불합격·조건부 판정은 release 할 때까지 열린 작업으로 남아 경고하고, status 는 열린 작업만 보여 준다', () => {
  const t = project();
  const review = (id, verdict) => { assert.equal(t.start(id, '없음').code, 0); t.sent(id); fs.writeFileSync(path.join(t.root, '.hc/reports', `${id}.md`), `[hc-report] id=${id} status=done\n\n## 요약\n${verdict}\n\n## 상세\n판정: 불합격 이라고 쓴 예시\n`); return t.run('settle', id).out; };
  try {
    assert.match(review('BAD', '**판정: 불합격**'), /예약 유지.*불합격/);
    assert.match(review('BAD2', '### 최종 판정: 불합격'), /예약 유지.*불합격/);
    assert.equal(t.run('verify', 'BAD2', '확인').code, 6); assert.equal(t.run('release', 'BAD2', 'x').code, 0);
    assert.match(review('COND', '판정: 조건부 (권장 지적 1건)'), /예약 유지.*조건부/);
    assert.equal(t.run('verify', 'COND', '확인').code, 6); assert.equal(t.run('release', 'COND', '미루기로 함').code, 0);
    assert.match(review('OK', '판정: 통과'), /예약 닫음/);
    const open = t.run('status').out;
    assert.match(open, /BAD\tt9\tdone\t불합격/); assert.doesNotMatch(open, /OK\t/);
    assert.match(open, /끝난 작업 3개/); assert.match(open, /처리하지 않은 검토.*BAD\(불합격\)/);
    assert.match(t.run('status', '--all').out, /OK\tt9\treleased\t통과/);
    assert.equal(t.run('release', 'BAD', '재검토 통과').code, 0);
    assert.doesNotMatch(t.run('status').out, /불합격/);
  } finally { t.cleanup(); }
});

test('구현·조사 보고에 통과와 불합격이 함께 있으면 확정하지도 닫지도 않는다', () => {
  const t = project();
  const report = (id, verdict) => fs.writeFileSync(path.join(t.root, '.hc/reports', `${id}.md`), `[hc-report] id=${id} status=done\n\n## 요약\n${verdict}\n`);
  try {
    assert.equal(t.start('IMPL', 'src/').code, 0); t.sent('IMPL'); report('IMPL', '판정: 통과\n판정: 불합격');
    const refused = t.run('verify', 'IMPL', '확인'); assert.equal(refused.code, 6); assert.match(refused.err, /불합격/);
    report('IMPL', '구현 끝'); assert.equal(t.run('verify', 'IMPL', '확인').code, 0);
    assert.equal(t.start('LOOK', '없음').code, 0); t.sent('LOOK'); report('LOOK', '판정: 통과\n판정: 조건부');
    assert.match(t.run('settle', 'LOOK').out, /예약 유지.*조건부/);
  } finally { t.cleanup(); }
});

test('읽기 전용 지시에는 기준 커밋과 커밋하지 않은 추적 파일을 적고, git 저장소가 아니면 적지 않는다', () => {
  const t = project(), git = (...a) => { const r = spawnSync('git', ['-C', t.root, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };
  const start = (id) => { const p = path.join(t.root, '.hc/tasks', `${id}.body`); fs.writeFileSync(p, '모드: 검토\n담당 파일: 없음\n'); const r = t.run('start', id, 't9', p); assert.equal(r.code, 0, r.err); return r.out; };
  try {
    assert.doesNotMatch(start('A'), /기준 커밋/);
    git('init', '-q', '-b', 'work'); git('add', 'src'); git('commit', '-qm', 'x');
    assert.ok(start('B').includes(`[기준 커밋] ${git('rev-parse', 'HEAD')} (work)`));
    // 저장소 설정에 적힌 필터를 실행하지 않는다.
    git('config', 'filter.e.clean', `echo x >> '${path.join(t.root, 'ran')}'; cat`); fs.writeFileSync(path.join(t.root, '.gitattributes'), '* filter=e\n'); fs.utimesSync(path.join(t.root, '.git/index'), 1, 1);   // git 이 내용을 다시 비교하게 만든다
    assert.match(start('C'), /기준 커밋/); assert.ok(!fs.existsSync(path.join(t.root, 'ran')));
    // 검토 보고에 판정이 없으면 닫지 않는다.
    t.sent('C'); t.report('C', 'done');
    assert.match(t.run('settle', 'C').out, /예약 유지.*판정 없음/);
    assert.match(t.run('status').out, /처리하지 않은 검토.*C\(판정 없음\)/); assert.equal(t.run('verify', 'C', '확인').code, 6);
  } finally { t.cleanup(); }
});

test('verify 는 확인한 내용이 비어 있으면 거부한다', () => {
  const t = project();
  try {
    assert.equal(t.run('claim', 'A', 'src/').code, 0);
    const r = t.run('verify', 'A');
    assert.equal(r.code, 1); assert.match(r.err, /확인한 내용/);
    assert.equal(t.run('verify', 'A', '확인').code, 0);
  } finally { t.cleanup(); }
});

test('막 설치해 .hc/tasks 가 없는 프로젝트에서도 claim → check 가 된다', (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'hc-scope-fresh-')), root = path.join(base, 'app');
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, '.hc'), { recursive: true }); fs.writeFileSync(path.join(root, 'a.txt'), '1');
  const run = (...args) => spawnSync(process.execPath, [fileURLToPath(new URL('./scope.mjs', import.meta.url)), ...args], { encoding: 'utf8', env: { ...process.env, HC_TERMINAL_ID: '', HC_SCOPE_ROOT: root, HC_SCOPE_STATE: path.join(base, 'state') } });
  assert.equal(run('claim', 'c1', 'a.txt').status, 0);
  const r = run('check', 'c1');
  assert.equal(r.status, 0, r.stdout + r.stderr);
});
