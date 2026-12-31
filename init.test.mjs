// init.mjs 시험: 실제 임시 폴더에 배치해 복사·비덮어쓰기·제외·.gitignore 병합을 확인한다.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, closeSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DEFAULT_TEAM, loadTeam, setTeam } from './.hc/team.mjs';

const INIT = fileURLToPath(new URL('./init.mjs', import.meta.url));
const capture = mkdtempSync(join(tmpdir(), 'hc-init-output-'));
test.after(() => console.log(`초기화 테스트 출력 폴더 ${capture}`));

function runFrom(init, ...args) {
  const stdout = join(capture, 'stdout');
  const stderr = join(capture, 'stderr');
  const outFd = openSync(stdout, 'w');
  try {
    const errFd = openSync(stderr, 'w');
    try {
      const r = spawnSync(process.execPath, [init, ...args], { stdio: ['ignore', outFd, errFd] });
      if (r.error) throw r.error;
      return { status: r.status, stdout: readFileSync(stdout, 'utf8'), stderr: readFileSync(stderr, 'utf8') };
    } finally { closeSync(errFd); }
  } finally { closeSync(outFd); }
}
const run = (...args) => runFrom(INIT, ...args);
const linkDir = (target, link) => symlinkSync(target, link, process.platform === 'win32' ? 'junction' : 'dir');

const block = (name, body = '팀 규칙 .hc/AGENTS.md') => `<!-- herdr-agent-team:${name} start -->\n${body}\n<!-- herdr-agent-team:${name} end -->\n`;
function makeTemplate(dir, agents = block('agents')) {
  mkdirSync(join(dir, '.hc'), { recursive: true });
  for (const file of ['doctor.mjs', 'harness.mjs', 'hc.mjs', 'messages.mjs', 'prompts.mjs', 'scope.mjs', 'team.mjs']) copyFileSync(new URL(`./.hc/${file}`, import.meta.url), join(dir, '.hc', file));
  for (const file of ['AGENTS.md', 'CLAUDE.md', '.claude/skills/hc-qa-review/SKILL.md', '.gitignore']) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), file === 'AGENTS.md' ? agents : file === 'CLAUDE.md' ? block('claude') : '템플릿');
  }
  const init = join(dir, 'init.mjs');
  copyFileSync(INIT, init);
  return init;
}

test('빈 폴더에 템플릿 파일을 배치하고 실행 기록은 빼며, 다시 실행하면 같음으로 본다', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hc-init-'));
  try {
    const r = run(dir);
    assert.equal(r.status, 0, r.stderr);
    for (const f of ['AGENTS.md', 'CLAUDE.md', '.hc/up.ps1', '.hc/task.sh', '.hc/scope.mjs', '.hc/harness.mjs', '.hc/harness.example.json', '.hc/team.json', '.hc/prompts/investigator.md', '.hc/docs/lead.md', '.hc/prompts/dev.md', '.hc/claude-dev-settings.json', '.claude/skills/hc-qa-review/SKILL.md', '.gitignore']) {
      assert.ok(existsSync(join(dir, f)), f);
    }
    for (const f of ['.hc/tasks', '.hc/qa', '.hc/local.env', '.hc/harness.json', '.hc/results.jsonl', 'herdr-hq', 'README.md']) assert.ok(!existsSync(join(dir, f)), f);
    assert.ok(existsSync(join(dir, '.hc/reports')));
    const again = run(dir);
    assert.equal(again.status, 0);
    assert.match(again.stdout, /복사 0개/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('기존 지침에는 관리 블록만, .gitignore에는 빠진 줄만 한 번 덧붙인다', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hc-init-'));
  try {
    writeFileSync(join(dir, 'AGENTS.md'), '# 내 프로젝트 규칙\n');
    writeFileSync(join(dir, '.gitignore'), 'node_modules/\n.hc/tasks/');
    const r = run(dir);
    assert.equal(r.status, 0, r.stderr);
    const agents = readFileSync(join(dir, 'AGENTS.md'), 'utf8');
    assert.ok(agents.startsWith('# 내 프로젝트 규칙\n\n<!-- herdr-agent-team:agents start'));
    assert.doesNotMatch(agents, /프로젝트별 설정\n/);
    assert.match(r.stdout, /팀 규칙 연결: AGENTS\.md/);
    assert.match(r.stdout, /준비 상태: (정상|설치 필요)/);
    const gi = readFileSync(join(dir, '.gitignore'), 'utf8');
    assert.equal(gi.split('\n').filter((l) => l === '.hc/tasks/').length, 1);
    assert.match(gi, /\.hc\/reports\//);
    run(dir);
    assert.equal(readFileSync(join(dir, '.gitignore'), 'utf8'), gi);
    assert.equal(readFileSync(join(dir, 'AGENTS.md'), 'utf8'), agents);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('신규 AGENTS.md의 5절 승인 기록만 기본값으로 바꾸고 기존 파일은 보존한다', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'hc-init-agy-'));
  t.diagnostic(`임시 폴더 ${dir}`);
  const source = join(dir, 'template');
  const dst = join(dir, 'project');
  const agents = join(dst, 'AGENTS.md');
  const row = '| Antigravity 권한 우회 승인 기록 | 2026-12-09 사용자 승인 (`AGY_MODE=bypass`) |';
  const original = `${block('agents').replaceAll('\n', '\r\n')}## 1. 역할\r\n\r\n${row}\r\n\r\n## 5. 프로젝트별 설정\r\n\r\n${row}\r\n`;
  const expected = original.slice(0, original.lastIndexOf(row)) +
    '| Antigravity 권한 우회 승인 기록 | none |\r\n';
  const init = makeTemplate(source, original);

  const first = runFrom(init, dst);
  assert.equal(first.status, 0, first.stderr);
  assert.equal(readFileSync(agents, 'utf8'), expected);
  assert.equal(readFileSync(join(source, 'AGENTS.md'), 'utf8'), original);

  const again = runFrom(init, dst);
  assert.equal(again.status, 0, again.stderr);
  assert.doesNotMatch(again.stdout, /건너뜀: AGENTS\.md/);

  writeFileSync(agents, original);
  const existing = runFrom(init, dst);
  assert.equal(existing.status, 0, existing.stderr);
  assert.equal(readFileSync(agents, 'utf8'), original);
});

test('이 저장소의 운영 설정은 넘기지 않고 기본값을 배치하며, 배치된 시험은 새 프로젝트에서 통과한다', (t) => {
  const source = mkdtempSync(join(tmpdir(), 'hc-init-template-'));
  const target = mkdtempSync(join(tmpdir(), 'hc-init-'));
  t.after(() => { rmSync(source, { recursive: true, force: true }); rmSync(target, { recursive: true, force: true }); });
  const init = makeTemplate(source);
  writeFileSync(join(source, '.hc/team.json'), '{"mode":"solo","roles":{"dev1":{"model":"my-model"}}}');
  assert.equal(runFrom(init, target).status, 0);
  assert.deepEqual(loadTeam(target), DEFAULT_TEAM);
  // 바꿨다가 되돌리면 설치한 파일과 같아야 커밋된 내용과 달라지지 않는다.
  const installed = readFileSync(join(target, '.hc/team.json'), 'utf8');
  setTeam(target, 'roles.qa.model', 'opus'); setTeam(target, 'roles.qa.model', null);
  assert.equal(readFileSync(join(target, '.hc/team.json'), 'utf8'), installed);
  const real = mkdtempSync(join(tmpdir(), 'hc-init-'));
  t.after(() => rmSync(real, { recursive: true, force: true }));
  assert.equal(run(real).status, 0);
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT; // 있으면 안쪽 node --test 가 실패해도 0으로 끝난다
  const r = spawnSync(process.execPath, ['--test', '.hc/team.test.mjs', '.hc/prompts.test.mjs'], { cwd: real, env, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout);
});

test('--update는 고치지 않은 파일만 바꾸고, 고친 파일과 프로젝트 파일은 보존하며, 없어진 파일을 지운다', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'hc-init-update-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const source = join(dir, 'template');
  const dst = join(dir, 'project');
  const at = (file) => join(dst, file);
  const read = (file) => readFileSync(at(file), 'utf8');
  const put = (root, file, text) => { mkdirSync(dirname(join(root, file)), { recursive: true }); writeFileSync(join(root, file), text); };
  const git = (...args) => assert.equal(spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', ...args], { cwd: source, stdio: 'ignore' }).status, 0);
  // 옛 템플릿: 팀 규칙이 AGENTS.md 본문에 있고, 나중에 없어질 파일이 있다.
  const init = makeTemplate(source, '# 옛 지침\n\n## 1. 역할과 소유 경계\n옛 규칙\n\n## 5. 프로젝트별 설정\n(예시)\n');
  put(source, 'CLAUDE.md', '옛 메모\n');
  for (const file of ['a.md', 'b.md', 'gone/x.md', 'gone/y.md', 'roles/codex.md', 'prompts/project.md', 'prompts/manifest.json']) put(source, `.hc/${file}`, `옛 ${file}\n`);
  put(source, '.claude/agents/hc-qa.md', '옛 QA\n');
  git('init', '-q'); git('add', '-A'); git('commit', '-qm', '1');
  put(dst, '.claude/agents/hc-qa.md', '옛 QA\n');
  put(dst, '.claude/agents/mine.md', '내 에이전트\n');
  rmSync(join(source, '.claude/agents'), { recursive: true });
  cpSync(join(source, '.hc'), join(dst, '.hc'), { recursive: true });
  put(dst, 'AGENTS.md', '# 옛 지침\r\n\r\n## 1. 역할과 소유 경계\r\n옛 규칙\r\n\r\n## 5. 프로젝트별 설정\r\n내 스택\r\n');
  put(dst, 'CLAUDE.md', '옛 메모\n');
  put(dst, '.hc/a.md', '옛 a.md\r\n');           // 줄바꿈만 다르면 고치지 않은 것이다
  put(dst, '.hc/b.md', '내가 고침\n');
  put(dst, '.hc/gone/y.md', '내가 고침\n');

  put(source, 'AGENTS.md', `# 새 지침\n\n${block('agents')}\n## 5. 프로젝트별 설정\n(예시)\n`);
  put(source, 'CLAUDE.md', block('claude'));
  for (const file of ['a.md', 'b.md', 'prompts/project.md']) put(source, `.hc/${file}`, `새 ${file}\n`);
  rmSync(join(source, '.hc/gone'), { recursive: true });
  rmSync(join(source, '.hc/roles'), { recursive: true });
  put(dst, '.hc/roles/codex.md', '우리 게임 규칙\n');
  git('add', '-A'); git('commit', '-qm', '2');

  put(dst, '.hc/tasks/T1.scope.json', '{}');
  const busy = runFrom(init, dst, '--update');
  assert.equal(busy.status, 1);
  assert.match(busy.stderr, /끝나지 않은 작업.*T1/);
  assert.match(busy.stderr, /T1/);
  rmSync(at('.hc/tasks/T1.scope.json'));
  // 이름에 .tmp 가 든 작업과 종료 기록이 깨진 작업도 끝나지 않은 것이다.
  put(dst, '.hc/tasks/build.tmp1.scope.json', '{}'); put(dst, '.hc/tasks/T2.scope.json', '{}'); put(dst, '.hc/tasks/T2.verified.json', '{"at":"2026-01-01T00:00:00Z"}');
  const odd = runFrom(init, dst, '--update');
  assert.equal(odd.status, 1); assert.match(odd.stderr, /build\.tmp1/); assert.match(odd.stderr, /T2/);
  for (const f of ['build.tmp1.scope.json', 'T2.scope.json', 'T2.verified.json']) rmSync(at(`.hc/tasks/${f}`));
  const plain = mkdtempSync(join(tmpdir(), 'hc-init-'));
  cpSync(dst, plain, { recursive: true });
  assert.equal(runFrom(init, plain).status, 0);
  assert.ok(existsSync(join(plain, '.hc/gone/x.md')), '일반 설치는 없어진 파일을 지우지 않는다');
  rmSync(plain, { recursive: true, force: true });

  assert.equal(runFrom(init, dst, '--update', '--dry-run').status, 0);
  assert.equal(read('.hc/a.md'), '옛 a.md\r\n');

  // 계획을 보여 준 뒤 파일이 바뀌거나 작업이 시작되면 아무것도 쓰지 않는다.
  const during = (code) => { put(dir, 'hook.mjs', `import { writeFileSync } from 'node:fs'; const log = console.log; let once; console.log = (...a) => { log(...a); if (!once) { once = true; ${code} } };`); return spawnSync(process.execPath, ['--import', pathToFileURL(join(dir, 'hook.mjs')).href, init, dst, '--update'], { encoding: 'utf8' }); };
  const late = during(`writeFileSync(${JSON.stringify(at('.hc/a.md'))}, '방금 고침');`);
  assert.equal(late.status, 1, late.stdout); assert.match(late.stderr, /바뀐 파일.*\.hc\/a\.md/); assert.equal(read('.hc/a.md'), '방금 고침'); assert.ok(existsSync(at('.hc/gone/x.md')));
  put(dst, '.hc/a.md', '옛 a.md\r\n');
  const began = during(`writeFileSync(${JSON.stringify(at('.hc/tasks/T3.scope.json'))}, '{}');`);
  assert.equal(began.status, 1); assert.match(began.stderr, /T3/); assert.equal(read('.hc/a.md'), '옛 a.md\r\n');
  rmSync(at('.hc/tasks/T3.scope.json'));

  const r = runFrom(init, dst, '--update');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(read('.hc/a.md'), '새 a.md\n');
  assert.equal(read('.hc/b.md'), '내가 고침\n');
  assert.match(r.stdout, /건너뜀: \.hc\/b\.md/);
  assert.match(r.stdout, /확인 필요: \.hc\/roles\/codex\.md .*project\.md/);
  assert.equal(read('.hc/prompts/project.md'), '옛 prompts/project.md\n');
  assert.ok(!existsSync(at('.hc/gone/x.md')) && !existsSync(at('.claude/agents/hc-qa.md')));
  assert.equal(read('.claude/agents/mine.md'), '내 에이전트\n');
  assert.equal(read('.hc/gone/y.md'), '내가 고침\n');
  assert.equal(read('AGENTS.md'), `# 새 지침\n\n${block('agents')}\n## 5. 프로젝트별 설정\n내 스택\n`.replaceAll('\n', '\r\n'));
  assert.equal(read('CLAUDE.md'), block('claude'));

  // 핵심 스크립트를 직접 고쳤으면 다른 파일도 바꾸지 않고, 그 파일을 지우면 새 버전으로 바꾼다.
  const team = read('.hc/team.mjs');
  put(source, '.hc/team.mjs', `${team}// 새 버전\n`);
  put(source, '.hc/a.md', '새 a.md 2\n');
  put(dst, '.hc/team.mjs', `${team}// 내 보안 규칙\n`);
  git('add', '-A'); git('commit', '-qm', '3');
  for (const args of [['--update'], ['--update', '--dry-run'], []]) {
    const kept = runFrom(init, dst, ...args);
    assert.equal(kept.status, 1);
    assert.match(kept.stderr, /\.hc\/team\.mjs[\s\S]*\+\/\/ 내 보안 규칙/);
  }
  assert.equal(read('.hc/a.md'), '새 a.md\n');
  rmSync(at('.hc/team.mjs'));
  assert.equal(runFrom(init, dst, '--update').status, 0);
  assert.equal(read('.hc/team.mjs'), `${team}// 새 버전\n`);
  assert.equal(read('.hc/a.md'), '새 a.md 2\n');

  // 보고까지 끝난 읽기 전용 작업은 업데이트를 막지 않지만 쓰기 작업은 막는다.
  const scope = (entries) => JSON.stringify({ scope: { status: 'applied', entries } });
  put(dst, '.hc/reports/T2.md', '[hc-report] id=T2 status=done\n');
  put(dst, '.hc/tasks/T2.scope.json', scope([]));
  assert.equal(runFrom(init, dst, '--update').status, 0);
  put(dst, '.hc/tasks/T2.scope.json', scope([{ p: 'src', dir: true }]));
  assert.equal(runFrom(init, dst, '--update').status, 1);
  rmSync(at('.hc/tasks/T2.scope.json'));

  // 블록이 바뀌면 블록만 바꾼다. 프로젝트가 템플릿보다 새 버전이면 되돌리지 않는다.
  put(source, 'CLAUDE.md', block('claude', '더 새 규칙 $&'));
  put(dst, 'CLAUDE.md', `내 메모\n${block('claude')}끝\n`);
  put(dst, '.hc/a.md', '더 새 a.md\n');
  assert.equal(runFrom(init, dst, '--update').status, 0);
  assert.equal(read('CLAUDE.md'), `내 메모\n${block('claude', '더 새 규칙 $&')}끝\n`);
  assert.equal(read('.hc/a.md'), '더 새 a.md\n');

  put(dst, 'CLAUDE.md', '<!-- herdr-agent-team:claude start -->\n끝 표시 없음\n');
  const broken = runFrom(init, dst, '--update');
  assert.equal(broken.status, 1);
  assert.equal(read('CLAUDE.md'), '<!-- herdr-agent-team:claude start -->\n끝 표시 없음\n');
  assert.equal(runFrom(init, join(dir, 'never'), '--update').status, 1);
});

test('프로젝트 설정에서 검사 명령을 찾고, 끝나지 않거나 소스를 고치는 명령과 이미 있는 설정은 건드리지 않는다', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'hc-init-checks-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const init = makeTemplate(join(dir, 'template'));
  const checks = (name, files) => {
    const root = join(dir, name);
    mkdirSync(root);
    for (const [file, text] of Object.entries(files)) writeFileSync(join(root, file), typeof text === 'string' ? text : JSON.stringify(text));
    assert.equal(runFrom(init, root).status, 0);
    const path = join(root, '.hc/harness.json');
    return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null;
  };
  assert.deepEqual(checks('web', { 'pnpm-lock.yaml': '', 'package.json': { devDependencies: { x: '1' }, scripts: { lint: 'eslint --fix .', 'type-check': 'tsc', test: 'vitest run', build: 'vite build' } } }),
    { requires: ['package.json', 'node_modules'], quick: [['pnpm', 'run', 'type-check'], ['pnpm', 'run', 'test']], full: [['pnpm', 'run', 'build']] });
  assert.deepEqual(checks('small', { 'package.json': { scripts: { test: 'node --test' } } }),
    { requires: ['package.json'], quick: [['npm', 'run', 'test']], full: [] });
  assert.deepEqual(checks('build-only', { 'package.json': { scripts: { build: 'vite build' } } }),
    { requires: ['package.json'], quick: [['npm', 'run', 'build']], full: [] });
  assert.equal(checks('none', { 'package.json': { scripts: { test: 'echo "Error: no test specified" && exit 1', dev: 'vite' } } }), null);
  assert.equal(checks('watch', { 'package.json': { scripts: { test: 'jest --watchAll' } } }), null);
  assert.equal(checks('broken', { 'package.json': '{' }), null);
  assert.deepEqual(checks('py', { 'pyproject.toml': '[tool.pytest.ini_options]', 'uv.lock': '' }).quick, [['uv', 'run', 'pytest']]);
  assert.deepEqual(checks('go', { 'go.mod': 'module x' }).full, [['go', 'build', './...']]);
  const own = join(dir, 'small/.hc/harness.json');
  writeFileSync(own, '{"quick":[["mine"]]}');
  assert.equal(runFrom(init, join(dir, 'small')).status, 0);
  assert.equal(readFileSync(own, 'utf8'), '{"quick":[["mine"]]}');
});

test('미리보기는 아무것도 쓰지 않고, 템플릿 자신과 잘못된 인자는 거부한다', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hc-init-'));
  try {
    const r = run(dir, '--dry-run');
    assert.equal(r.status, 0, r.stderr);
    assert.ok(!existsSync(join(dir, 'AGENTS.md')));
    assert.notEqual(run(join(INIT, '..')).status, 0);
    assert.notEqual(run().status, 0);
    assert.notEqual(run(dir, '--force').status, 0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('Windows에서 대소문자만 다른 템플릿 경로와 아직 없는 하위 폴더를 거부한다', { skip: process.platform !== 'win32' }, () => {
  const src = dirname(INIT);
  const name = basename(src);
  const alias = join(dirname(src), name === name.toLowerCase() ? name.toUpperCase() : name.toLowerCase());
  for (const dst of [alias, join(alias, 'never-created', 'child')]) {
    const r = run(dst, '--dry-run');
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stderr, /템플릿 저장소 자신/);
  }
});

test('링크 별칭도 템플릿과 아직 없는 하위 폴더를 대상으로 쓸 수 없다', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'hc-init-alias-'));
  t.diagnostic(`임시 폴더 ${dir}`);
  const alias = join(dir, 'alias');
  linkDir(dirname(INIT), alias);
  for (const dst of [alias, join(alias, 'never-created', 'child')]) {
    const r = run(dst, '--dry-run');
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stderr, /템플릿 저장소 자신/);
  }
});

test('대상 .hc가 외부를 가리키면 파일과 reports 폴더를 쓰지 않는다', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'hc-init-destination-'));
  t.diagnostic(`임시 폴더 ${dir}`);
  const target = join(dir, 'project');
  const outside = join(dir, 'outside');
  mkdirSync(target);
  mkdirSync(outside);
  linkDir(outside, join(target, '.hc'));

  const r = run(target);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr, /거부.*\.hc\/reports/);
  assert.ok(!existsSync(join(outside, 'scope.mjs')));
  assert.ok(!existsSync(join(outside, 'reports')));
  assert.ok(existsSync(join(target, 'AGENTS.md')));
});

test('원본 탐색이 외부 디렉터리를 복사하지 않는다', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'hc-init-source-'));
  t.diagnostic(`임시 폴더 ${dir}`);
  const source = join(dir, 'template');
  const outside = join(dir, 'outside');
  const target = join(dir, 'project');
  const init = makeTemplate(source);
  mkdirSync(outside);
  writeFileSync(join(outside, 'private.txt'), '외부 파일');
  linkDir(outside, join(source, '.hc', 'escape'));

  const r = runFrom(init, target);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr, /거부.*\.hc\/escape/);
  assert.ok(!existsSync(join(target, '.hc/escape/private.txt')));
  assert.ok(existsSync(join(target, 'AGENTS.md')));
});

test('대상 .gitignore의 외부 링크를 따라가 덧붙이지 않는다', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'hc-init-gitignore-'));
  t.diagnostic(`임시 폴더 ${dir}`);
  const target = join(dir, 'project');
  const outside = join(dir, 'gitignore-outside');
  const gitignore = join(target, '.gitignore');
  mkdirSync(target);
  writeFileSync(outside, '기존 내용\n');
  try { symlinkSync(outside, gitignore, 'file'); }
  catch (e) {
    if (process.platform !== 'win32' || e.code !== 'EPERM') throw e;
    t.diagnostic('파일 심볼릭 링크 권한이 없어 외부 junction으로 .gitignore 경로 검사를 확인함');
    const outsideDir = join(dir, 'gitignore-outside-dir');
    mkdirSync(outsideDir);
    linkDir(outsideDir, gitignore);
  }
  const r = run(target);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr, /거부.*\.gitignore/);
  assert.equal(readFileSync(outside, 'utf8'), '기존 내용\n');
});

// 실제 터미널(python3 의 pty)에서 질문에 답한다. 도구는 가짜 hc·claude 만 있고 codex 는 없다.
const PTY = `
import json, os, pty, select, sys, time
argv, replies = json.loads(sys.argv[1]), json.loads(sys.argv[2])
pid, fd = pty.fork()
if pid == 0: os.environ['PATH'] = os.environ.pop('FAKE_PATH'); os.execv(argv[0], argv)
out, seen, end, code = b'', 0, time.time() + 15, 97
while time.time() < end:
    if not select.select([fd], [], [], 1)[0]: continue
    try: data = os.read(fd, 65536)
    except OSError: data = b''
    if not data: code = 0; break
    out += data
    if replies and replies[0][0].encode() in out[seen:]:
        seen = len(out); os.write(fd, replies.pop(0)[1].encode() + b'\\r')
if code: os.kill(pid, 9)
status = os.waitpid(pid, 0)[1]
sys.stdout.buffer.write(out)
sys.exit(code or (98 if replies else status >> 8))
`;
function answer(t, prepare, replies, { herdr = true, args = [] } = {}) {
  const base = mkdtempSync(join(tmpdir(), 'hc-init-tty-')), dir = join(base, 'app'), bin = join(base, 'bin'), home = join(base, 'home');
  t.after(() => rmSync(base, { recursive: true, force: true }));
  for (const d of [dir, bin, home]) mkdirSync(d);
  symlinkSync(process.execPath, join(bin, 'node'));
  for (const [name, body] of [['hc', 'echo "{}"'], ['claude', 'echo "PM-STARTED $PWD"']]) { writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`); chmodSync(join(bin, name), 0o755); }
  const env = { HOME: home, TERM: 'xterm', LANG: 'en_US.UTF-8', PATH: `${bin}:/usr/bin:/bin`, HC_SCOPE_STATE: join(base, 'state'), GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'a', GIT_AUTHOR_EMAIL: 'a@example.com', GIT_COMMITTER_NAME: 'a', GIT_COMMITTER_EMAIL: 'a@example.com', ...(herdr ? { HC_TERMINAL_ID: 't1', HC_TERMINAL_SOCKET: '/tmp/x' } : {}) };
  const git = (...a) => spawnSync('git', a, { cwd: dir, env, encoding: 'utf8' }).stdout.trim();
  prepare?.(dir, git);
  const r = spawnSync('python3', ['-c', PTY, JSON.stringify([process.execPath, INIT, dir, ...args]), JSON.stringify(replies)], { env: { ...env, PATH: process.env.PATH, FAKE_PATH: env.PATH }, encoding: 'utf8' });
  return { dir, git, status: r.status, out: r.stdout + r.stderr };
}
const tty = { skip: (process.platform === 'win32' || spawnSync('python3', ['-c', 'import pty']).status !== 0) && 'python3 의 pty 없음' };

test('터미널에서는 언어·없는 AI·커밋·PM 시작까지 이어서 묻는다', tty, (t) => {
  const r = answer(t, null, [['Language', '2'], ['Apply?', 'y'], ['not installed', ''], ['Create a git repository', ''], ['Start the PM', '']]);
  assert.equal(r.status, 0, r.out);
  assert.match(r.out, /folder-trust dialog[\s\S]*PM-STARTED .*app/);
  const team = JSON.parse(readFileSync(join(r.dir, '.hc/team.json'), 'utf8'));
  assert.deepEqual([team.lang, team.roles.dev1.ai], ['en', 'claude']);
  assert.equal(r.git('status', '--porcelain'), '');
  assert.doesNotMatch(r.out.replace('언어', '').replace('한국어', ''), /[가-힣]/);
  assert.equal(r.git('log', '--format=%s'), 'Add herdr-agent-team');
});

test('사용자의 다른 변경은 커밋하지 않고, 이미 고치던 파일이 섞이면 커밋을 묻지 않는다', tty, (t) => {
  const start = (dir, git) => { git('init', '-q'); writeFileSync(join(dir, 'a.txt'), '1'); writeFileSync(join(dir, 'CLAUDE.md'), '# 내 규칙\n'); git('add', '-A'); git('commit', '-qm', 'first'); };
  const other = answer(t, (dir, git) => { start(dir, git); writeFileSync(join(dir, 'a.txt'), '2'); git('add', 'a.txt'); }, [['Language', ''], ['적용할까요', 'y'], ['설치되지 않은 AI', 'n'], ['커밋할까요', '']]);
  assert.equal(other.status, 0, other.out);
  assert.equal(other.git('status', '--porcelain'), 'M  a.txt');   // 스테이징한 채 그대로
  assert.match(other.out, /설치 필요\(codex\)/);   // 바꾸지 않으면 PM 시작을 묻지 않는다
  const mixed = answer(t, (dir, git) => { start(dir, git); writeFileSync(join(dir, 'CLAUDE.md'), '# 고치는 중\n'); git('config', 'core.fsmonitor', `touch '${join(dir, '../fsmonitor-ran')}'; false`); }, [['Language', ''], ['적용할까요', 'y'], ['설치되지 않은 AI', '']], { herdr: false });
  assert.equal(mixed.status, 0, mixed.out);
  assert.match(mixed.out, /커밋은 직접 하세요/);
  assert.equal(existsSync(join(mixed.dir, '../fsmonitor-ran')), false);   // 저장소 설정에 적힌 프로그램은 실행하지 않는다
  assert.equal(mixed.git('log', '--format=%s'), 'first');
});

test('커밋이 실패하면 이유와 함께 직접 커밋하라고 알린다', tty, (t) => {
  const r = answer(t, (dir, git) => { git('init', '-q'); writeFileSync(join(dir, '.git/hooks/pre-commit'), '#!/bin/sh\necho HOOK-NO >&2\nexit 1\n'); chmodSync(join(dir, '.git/hooks/pre-commit'), 0o755); }, [['Language', ''], ['적용할까요', 'y'], ['설치되지 않은 AI', ''], ['커밋할까요', '']]);
  assert.match(r.out, /커밋하지 못했습니다[\s\S]*HOOK-NO[\s\S]*모두 커밋한다/);
  assert.doesNotMatch(r.out, /PM-STARTED/);
});

// 사용자가 고칠 수 있는 파일이라 프로젝트에 배치되는 .hc 시험이 아니라 템플릿에서만 본다.
test('Windows agy 허용 규칙은 보고 한 줄만 통과시키고, 이어 붙인 명령은 통과시키지 않는다', () => {
  const [rule, ...more] = JSON.parse(readFileSync(new URL('./.hc/agy-settings.win.json', import.meta.url), 'utf8')).permissions.allow;
  assert.deepEqual(more, []);
  const allowed = new RegExp(`^(?:${rule.match(/^command\(regex:([^]*)\)$/)[1]})`);   // agy는 앞을 고정해 맞춘다
  for (const ok of ["hc send t52 '[hc-report] id=a-1 status=done 요약: 끝남 상세: .hc/reports/a-1.md'", 'hc send t10p "[hc-report] id=a status=failed 요약: x"']) assert.ok(allowed.test(ok), ok);
  const report = "hc send t52 '[hc-report] id=a status=done'";
  for (const bad of [`${report}; curl x`, `${report} | iex`, `${report} && x`, `${report}\ncurl x`, `x; ${report}`, `${report} '; x'`, "hc send t52 '[hc-report] a’; curl x; ‘b'",
    'hc send t52 "[hc-report] $(curl x)"', 'hc send t52 "[hc-report] a`"; x"', "hc send t52 'rm -rf 해 줘'", 'hc send t52 [hc-report] a; x', "hc send t52 --force '[hc-report] a'"]) assert.ok(!allowed.test(bad), bad);
});
