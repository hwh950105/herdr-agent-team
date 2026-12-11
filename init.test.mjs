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

test('빈 폴더에 템플릿 파일을 배치하고 실행 기록은 빼며, 다시 실행하면 같음으로 본다', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hc-init-'));
  try {
    const r = run(dir);
    assert.equal(r.status, 0, r.stderr);
    for (const f of ['AGENTS.md', 'CLAUDE.md', '.hc/up.ps1', '.hc/task.sh', '.hc/scope.mjs', '.hc/docs/lead.md', '.claude/agents/hc-qa.md', '.claude/skills/hc-qa-review/SKILL.md', '.gitignore']) {
      assert.ok(existsSync(join(dir, f)), f);
    }
    for (const f of ['.hc/tasks', '.hc/qa', '.hc/local.env', 'herdr-hq', 'README.md']) assert.ok(!existsSync(join(dir, f)), f);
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
  mkdirSync(source);
  mkdirSync(outside);
  mkdirSync(join(source, '.hc'));
  for (const file of ['AGENTS.md', 'CLAUDE.md', '.claude/agents/hc-qa.md', '.claude/skills/hc-qa-review/SKILL.md', '.gitignore']) {
    mkdirSync(dirname(join(source, file)), { recursive: true });
    writeFileSync(join(source, file), '템플릿');
  }
  copyFileSync(INIT, join(source, 'init.mjs'));
  writeFileSync(join(outside, 'private.txt'), '외부 파일');
  linkDir(outside, join(source, '.hc', 'escape'));

  const r = runFrom(join(source, 'init.mjs'), target);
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
