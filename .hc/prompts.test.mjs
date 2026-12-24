import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { runDoctor } from './doctor.mjs';
import {
  buildPromptHeader,
  DEFAULT_ROOT,
  isProjectContextCustomized,
  listPrompts,
  renderAgentPrompt,
  resolveAgentPrompt,
  stripCollisionSuffix,
  validatePrompts,
} from './prompts.mjs';

const TASK_SH = fileURLToPath(new URL('./task.sh', import.meta.url));

test('현재 저장소의 모든 에이전트별 프롬프트가 매니페스트·필수 섹션·roles.json 정합성을 통과한다', () => {
  const res = validatePrompts(DEFAULT_ROOT);
  assert.equal(res.ok, true, res.errors.join('\n'));
  assert.deepEqual(res.errors, []);
  assert.deepEqual(res.warnings, []);
  assert.equal(res.checked, 7);

  const listed = listPrompts(DEFAULT_ROOT);
  assert.deepEqual(
    listed.agents.map((a) => a.id),
    ['pm', 'codex', 'agy', 'qa', 'investigator', 'art-codex', 'art-agy'],
  );
  assert.ok(listed.agents.every((a) => a.exists && a.bytes > 500 && a.estTokens > 100));
});

test('터미널 이름·역할 키·충돌 회피 접미사(-t52, -t52-2)에서도 정확한 프롬프트 파일을 찾는다', () => {
  assert.equal(stripCollisionSuffix('repo-codex-t52'), 'repo-codex');
  assert.equal(stripCollisionSuffix('repo-codex-t8h'), 'repo-codex');
  assert.equal(stripCollisionSuffix('repo-art-agy-t52-3'), 'repo-art-agy');

  assert.equal(resolveAgentPrompt(DEFAULT_ROOT, 'pm')?.file, '.hc/prompts/pm.md');
  assert.equal(resolveAgentPrompt(DEFAULT_ROOT, 'backend')?.file, '.hc/prompts/codex.md');
  assert.equal(resolveAgentPrompt(DEFAULT_ROOT, 'frontend')?.file, '.hc/prompts/agy.md');
  assert.equal(resolveAgentPrompt(DEFAULT_ROOT, 't99 myproj-codex')?.file, '.hc/prompts/codex.md');
  assert.equal(resolveAgentPrompt(DEFAULT_ROOT, 't99 myproj-codex-t52')?.file, '.hc/prompts/codex.md');
  assert.equal(resolveAgentPrompt(DEFAULT_ROOT, 't99 myproj-art-codex-t52-2')?.file, '.hc/prompts/art-codex.md');
  assert.equal(resolveAgentPrompt(DEFAULT_ROOT, 't99 myproj-art-agy')?.file, '.hc/prompts/art-agy.md');
  assert.equal(resolveAgentPrompt(DEFAULT_ROOT, 't99 myproj-qa')?.file, '.hc/prompts/qa.md');
  assert.equal(resolveAgentPrompt(DEFAULT_ROOT, 't99 unknown-guest'), null);
});

test('project.md 작성 여부에 따라 프롬프트 주입 헤더와 결합 본문이 달라진다', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hc-prompts-test-'));
  try {
    cpSync(join(DEFAULT_ROOT, '.hc', 'prompts'), join(dir, '.hc', 'prompts'), { recursive: true });
    mkdirSync(join(dir, '.claude', 'agents'), { recursive: true });
    writeFileSync(join(dir, '.claude', 'agents', 'hc-qa.md'), '# hc-qa\n');

    // 1) 기본 템플릿 상태에서는 [프로젝트 프롬프트] 줄을 생략한다.
    const defaultHeader = buildPromptHeader(dir, 't12 app-agy');
    assert.match(defaultHeader, /\[봇 지침\].*\.hc\/prompts\/agy\.md/);
    assert.doesNotMatch(defaultHeader, /\[프로젝트 프롬프트\]/);

    // art 역할은 [역할] 안내 줄도 함께 붙는다.
    const artHeader = buildPromptHeader(dir, 't15 app-art-codex-t1');
    assert.match(artHeader, /\[역할\] 너는 이번 작업에서 이미지 생성 전용 art 에이전트다/);
    assert.match(artHeader, /\[봇 지침\].*\.hc\/prompts\/art-codex\.md/);

    // 2) project.md에 실제 프로젝트 규칙을 적으면 자동으로 함께 주입된다.
    writeFileSync(
      join(dir, '.hc', 'prompts', 'project.md'),
      '# 프로젝트 공통 규칙\n- 필수 검증 명령: npm run verify\n',
      'utf8',
    );
    assert.equal(isProjectContextCustomized( '# 프로젝트 공통 규칙\n- 필수 검증 명령: npm run verify\n'), true);

    const customHeader = buildPromptHeader(dir, 't12 app-agy');
    assert.match(customHeader, /\[프로젝트 프롬프트\].*project\.md/);
    assert.match(customHeader, /\[봇 지침\].*agy\.md/);

    const rendered = renderAgentPrompt(dir, 'agy');
    assert.match(rendered.content, /npm run verify/);
    assert.match(rendered.content, /## 역할 정의/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('필수 섹션 누락이나 잘못된 권한 설정을 validatePrompts와 runDoctor가 감지한다', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hc-doctor-test-'));
  try {
    cpSync(join(DEFAULT_ROOT, '.hc', 'prompts'), join(dir, '.hc', 'prompts'), { recursive: true });
    mkdirSync(join(dir, '.claude', 'agents'), { recursive: true });
    writeFileSync(join(dir, '.claude', 'agents', 'hc-qa.md'), '# hc-qa\n');
    writeFileSync(join(dir, '.hc', 'claude-qa-settings.json'), '{}');
    for (const f of ['AGENTS.md', 'CLAUDE.md', '.hc/AGENTS.md']) cpSync(join(DEFAULT_ROOT, f), join(dir, f));
    writeFileSync(join(dir, '.hc', 'agy-settings.mac.json'), '{}');
    writeFileSync(join(dir, '.hc', 'agy-settings.win.json'), '{}');

    // 정상 상태
    assert.equal(runDoctor(dir).ok, true);

    // 루트 지침이 팀 규칙을 불러오지 않으면 오류다.
    writeFileSync(join(dir, 'AGENTS.md'), '# 내 규칙\n');
    assert.ok(runDoctor(dir).configs.errors.some((e) => e.startsWith('AGENTS.md 가 팀 규칙을')));

    // 필수 섹션 훼손 + local.env 오류 + command(*) 오염
    writeFileSync(join(dir, '.hc', 'prompts', 'codex.md'), '# 깨진 프롬프트\n내용만 조금 있음....................................................................................\n');
    writeFileSync(join(dir, '.hc', 'local.env'), 'CODEX_MODE=invalid_mode\n');
    writeFileSync(join(dir, '.hc', 'agy-settings.mac.json'), '{"allow":["command(*)"]}');

    const bad = runDoctor(dir);
    assert.equal(bad.ok, false);
    assert.ok(bad.prompts.errors.some((e) => e.includes('[codex]') && e.includes('필수 섹션')));
    assert.ok(bad.configs.errors.some((e) => e.includes('CODEX_MODE')));
    assert.ok(bad.configs.errors.some((e) => e.includes('command(*)')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Herdr 밖(HC_TERMINAL_ID 미설정)에서도 task.sh prompts 및 task.sh doctor를 실행할 수 있다', () => {
  const env = { ...process.env };
  delete env.HC_TERMINAL_ID;

  const p = spawnSync('/bin/bash', [TASK_SH, 'prompts', 'validate'], { env, encoding: 'utf8' });
  assert.equal(p.status, 0, p.stderr);
  assert.match(p.stdout, /프롬프트 검증 통과/);

  const d = spawnSync('/bin/bash', [TASK_SH, 'doctor', '--json'], { env, encoding: 'utf8' });
  assert.equal(d.status, 0, d.stderr);
  const parsed = JSON.parse(d.stdout);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.prompts.checked, 7);
});
