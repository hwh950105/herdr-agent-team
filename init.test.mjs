// init.mjs 시험: 실제 임시 폴더에 배치해 복사·비덮어쓰기·제외·.gitignore 병합을 확인한다.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const INIT = new URL('./init.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const run = (...args) => spawnSync(process.execPath, [INIT, ...args], { encoding: 'utf8' });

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
