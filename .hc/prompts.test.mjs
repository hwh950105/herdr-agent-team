// 역할 프롬프트와 진단 시험. 실행: node --test .hc/prompts.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { runDoctor } from './doctor.mjs';
import { buildPromptHeader, DEFAULT_ROOT, renderPrompt, validatePrompts } from './prompts.mjs';

function copy(t) {
  const dir = mkdtempSync(join(tmpdir(), 'hc-prompts-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const f of ['AGENTS.md', 'CLAUDE.md', '.hc/AGENTS.md', '.hc/prompts', '.hc/claude-qa-settings.json', '.hc/claude-dev-settings.json', '.hc/agy-settings.mac.json', '.hc/agy-settings.win.json']) cpSync(join(DEFAULT_ROOT, f), join(dir, f), { recursive: true });
  return dir;
}

test('배치된 역할 프롬프트가 모두 있고 필수 항목을 갖췄다', () => {
  assert.deepEqual(validatePrompts(), { ok: true, errors: [], warnings: [], checked: 5 });
});

test('지시 머리말은 터미널 이름의 역할을 알려 주고, project.md는 내용을 적었을 때만 붙인다', (t) => {
  const dir = copy(t);
  writeFileSync(join(dir, '.hc/prompts/project.md'), '# 규칙\n- 요약: (예: 예약 서비스)\n');
  const dev = buildPromptHeader(dir, 't99 myproj-dev2-t52-2');
  assert.match(dev, /\[역할\] 너는 이 팀의 풀스택 2\(dev2\)이다\. PM이 아니다/);
  assert.match(dev, /\[역할 지침\].*prompts[\\/]dev\.md/);
  assert.doesNotMatch(dev, /project\.md/);
  const edition = (text) => text.match(/dev\.md \(판 (\w{7})\)/)[1], first = edition(dev);
  writeFileSync(join(dir, '.hc/prompts/dev.md'), '바뀐 지침');
  assert.notEqual(edition(buildPromptHeader(dir, 'x-dev1')), first);
  cpSync(join(DEFAULT_ROOT, '.hc/prompts/dev.md'), join(dir, '.hc/prompts/dev.md'));
  assert.match(buildPromptHeader(dir, 't1 myproj-art'), /prompts[\\/]art\.md/);
  assert.equal(buildPromptHeader(dir, 't99 guest'), '');
  writeFileSync(join(dir, '.hc/prompts/project.md'), '# 규칙\n- 필수 검증 명령: npm run verify\n');
  assert.match(buildPromptHeader(dir, 't99 myproj-dev1'), /\[프로젝트 규칙\].*project\.md/);
  assert.match(renderPrompt(dir, 'dev1'), /npm run verify[\s\S]*## Role/);
  assert.match(renderPrompt(dir, 'investigator'), /root-cause investigator/);
  assert.throws(() => renderPrompt(dir, '../AGENTS'));
});

test('진단은 끊어진 팀 규칙, 빠진 필수 항목, 전체 허용, 무시되는 우회 설정을 알린다', (t) => {
  const dir = copy(t);
  assert.equal(runDoctor(dir).ok, true);
  const harness = (text) => { writeFileSync(join(dir, '.hc/harness.json'), text); return runDoctor(dir).configs.errors; };
  assert.ok(harness('{"quick":[["node","-v"]]}').some((e) => e.includes('full')), '마지막 통합 검사에서야 막히지 않게 full 도 본다');
  assert.deepEqual(harness('{"quick":[["node","-v"]],"full":[]}'), []);
  writeFileSync(join(dir, '.hc/team.json'), '{"roles":{"dev1":{"on":false},"qa":{"ai":"agy"}}}');
  assert.deepEqual(runDoctor(dir).tools.map((x) => x.name).filter((n) => ['claude', 'codex', 'agy'].includes(n)), ['claude', 'agy']);   // 끈 역할의 AI는 보지 않는다
  writeFileSync(join(dir, 'AGENTS.md'), '# 내 규칙\n');
  writeFileSync(join(dir, '.hc/prompts/dev.md'), '# 깨진 프롬프트\n');
  writeFileSync(join(dir, '.hc/agy-settings.mac.json'), '{"allow":["command(*)"]}');
  writeFileSync(join(dir, '.hc/local.env'), 'CODEX_MODE=bypass\n');
  const bad = runDoctor(dir);
  assert.equal(bad.ok, false);
  assert.ok(bad.configs.errors.some((e) => e.startsWith('AGENTS.md 가 팀 규칙을')));
  assert.ok(bad.prompts.errors.some((e) => e.includes('dev.md') && e.includes('필수 항목')));
  assert.ok(bad.configs.errors.some((e) => e.includes('command(*)')));
  assert.ok(bad.configs.warnings.some((w) => w.includes('local.env')));
});

test('Herdr 앱 밖에서도 prompts·doctor를 실행할 수 있다', () => {
  const env = { ...process.env, HC_SCOPE_STATE: mkdtempSync(join(tmpdir(), 'hc-state-')) };   // 샌드박스에서는 실제 기록 폴더를 읽지 못한다
  delete env.HC_TERMINAL_ID;
  const run = (...args) => spawnSync(process.execPath, [fileURLToPath(new URL('./task.mjs', import.meta.url)), '--changed-ok', ...args], { env, encoding: 'utf8' });   // 고치는 중인 저장소에서도 돈다
  assert.match(run('prompts', 'validate').stdout, /프롬프트 검증 통과|Prompts are valid/);
  assert.equal(JSON.parse(run('doctor', '--json').stdout).prompts.checked, 5);
  env.PATH = '';
  assert.deepEqual(JSON.parse(run('doctor', '--json').stdout).toInstall.includes('hc'), true);
  assert.doesNotMatch(run('doctor').stdout, /협업 준비 완료|ready to work/);   // 팀을 띄울 도구가 없으면 준비됐다고 하지 않는다
});
