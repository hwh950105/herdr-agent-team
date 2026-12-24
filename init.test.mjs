// init.mjs 시험: 실제 임시 폴더에 배치해 복사·비덮어쓰기·제외·.gitignore 병합을 확인한다.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { closeSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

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

function makeTemplate(dir, agents = '템플릿') {
  mkdirSync(join(dir, '.hc'), { recursive: true });
  for (const file of ['AGENTS.md', 'CLAUDE.md', '.claude/agents/hc-qa.md', '.claude/skills/hc-qa-review/SKILL.md', '.gitignore']) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), file === 'AGENTS.md' ? agents : '템플릿');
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
    for (const f of ['AGENTS.md', 'CLAUDE.md', '.hc/up.ps1', '.hc/task.sh', '.hc/scope.mjs', '.hc/harness.mjs', '.hc/harness.example.json', '.hc/team.json', '.hc/prompts/investigator.md', '.hc/docs/lead.md', '.claude/agents/hc-qa.md', '.claude/skills/hc-qa-review/SKILL.md', '.gitignore']) {
      assert.ok(existsSync(join(dir, f)), f);
    }
    for (const f of ['.hc/tasks', '.hc/qa', '.hc/local.env', '.hc/harness.json', '.hc/results.jsonl', 'herdr-hq', 'README.md']) assert.ok(!existsSync(join(dir, f)), f);
    assert.ok(existsSync(join(dir, '.hc/reports')));
    const again = run(dir);
    assert.equal(again.status, 0);
    assert.match(again.stdout, /복사 0개/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('기존 파일은 덮어쓰지 않고 .gitignore에는 빠진 줄만 한 번 덧붙인다', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hc-init-'));
  try {
    writeFileSync(join(dir, 'AGENTS.md'), '# 내 프로젝트 규칙\n');
    writeFileSync(join(dir, '.gitignore'), 'node_modules/\n.hc/tasks/');
    const r = run(dir);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(readFileSync(join(dir, 'AGENTS.md'), 'utf8'), '# 내 프로젝트 규칙\n');
    assert.match(r.stdout, /건너뜀: AGENTS\.md/);
    const gi = readFileSync(join(dir, '.gitignore'), 'utf8');
    assert.equal(gi.split('\n').filter((l) => l === '.hc/tasks/').length, 1);
    assert.match(gi, /\.hc\/reports\//);
    run(dir);
    assert.equal(readFileSync(join(dir, '.gitignore'), 'utf8'), gi);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('신규 AGENTS.md의 5절 승인 기록만 기본값으로 바꾸고 기존 파일은 보존한다', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'hc-init-agy-'));
  t.diagnostic(`임시 폴더 ${dir}`);
  const source = join(dir, 'template');
  const dst = join(dir, 'project');
  const agents = join(dst, 'AGENTS.md');
  const row = '| Antigravity 권한 우회 승인 기록 | 2026-12-09 사용자 승인 (`AGY_MODE=bypass`) |';
  const original = `## 1. 역할\r\n\r\n${row}\r\n\r\n## 5. 프로젝트별 설정\r\n\r\n${row}\r\n`;
  const expected = original.slice(0, original.lastIndexOf(row)) +
    '| Antigravity 권한 우회 승인 기록 | 없음 (승인하면 날짜와 함께 적고 .hc/local.env에 AGY_MODE=bypass) |\r\n';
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
  assert.match(existing.stdout, /건너뜀: AGENTS\.md/);
});

test('이 저장소의 운영 설정은 넘기지 않고 기본값을 배치하며, 배치된 시험은 새 프로젝트에서 통과한다', (t) => {
  const source = mkdtempSync(join(tmpdir(), 'hc-init-template-'));
  const target = mkdtempSync(join(tmpdir(), 'hc-init-'));
  t.after(() => { rmSync(source, { recursive: true, force: true }); rmSync(target, { recursive: true, force: true }); });
  const init = makeTemplate(source);
  copyFileSync(new URL('./.hc/team.mjs', import.meta.url), join(source, '.hc/team.mjs'));
  writeFileSync(join(source, '.hc/team.json'), '{"mode":"solo","models":{"codex":"my-model"}}');
  assert.equal(runFrom(init, target).status, 0);
  assert.deepEqual(JSON.parse(readFileSync(join(target, '.hc/team.json'), 'utf8')), { mode: 'auto', workers: 2, verification: 'adaptive', review: false, models: { codex: null, agy: null, qa: null } });
  const real = mkdtempSync(join(tmpdir(), 'hc-init-'));
  t.after(() => rmSync(real, { recursive: true, force: true }));
  assert.equal(run(real).status, 0);
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT; // 있으면 안쪽 node --test 가 실패해도 0으로 끝난다
  const r = spawnSync(process.execPath, ['--test', '.hc/team.test.mjs', '.hc/prompts.test.mjs'], { cwd: real, env, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout);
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
