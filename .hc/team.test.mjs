// 팀 운영 설정(.hc/team.json)과 지시 판정 시험. 실행: node --test .hc/team.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DEFAULT_TEAM, loadTeam, memberRole, roleOf } from './team.mjs';
import { buildPromptHeader, renderPrompt, validatePrompts } from './prompts.mjs';

delete process.env.HC_TERMINAL_ID;   // 팀원 터미널에서 돌려도 '팀원은 거부' 검사에 걸리지 않게 한다

const roles = (over = {}) => Object.fromEntries(Object.entries(DEFAULT_TEAM.roles).map(([r, v]) => [r, { ...v, ...over[r] }]));

const SCOPE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'scope.mjs');

function project(t, team) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'team-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const write = (p, s) => { const f = path.join(root, p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); };
  for (const d of ['tasks', 'reports']) fs.mkdirSync(path.join(root, '.hc', d), { recursive: true });
  for (const f of ['a', 'b', 'c', 'd']) write(`src/${f}.js`, f);
  const configure = (v) => write('.hc/team.json', JSON.stringify(v));
  if (team) configure(team);
  const run = (...args) => {
    const r = spawnSync(process.execPath, [SCOPE, ...args], { env: { ...process.env, HC_SCOPE_ROOT: root, HC_SCOPE_STATE: path.join(root, '.hc/tasks') }, encoding: 'utf8' });
    return { code: r.status, out: r.stdout, err: r.stderr };
  };
  const start = (id, files, extra = '', ...args) => { write(`.hc/tasks/${id}.body`, `목표: x\n담당 파일: ${files}\n${extra}`); return run('start', id, 't9', path.join(root, `.hc/tasks/${id}.body`), ...args); };
  const sent = (id) => { write(`.hc/tasks/${id}.env`, 'TARGET=t9\n'); assert.equal(run('sent', id).code, 0); };
  const report = (id, status) => write(`.hc/reports/${id}.md`, `[hc-report] id=${id} status=${status}\n`);
  return { root, write, configure, run, start, sent, report };
}

test('team.json이 없으면 위임 수를 제한하지 않는다', (t) => {
  const p = project(t);
  for (const f of ['a', 'b', 'c', 'd']) assert.equal(p.start(f, `src/${f}.js`).code, 0);
});

test('단독 방식과 위임 0은 지시를 거부하고 직접 작업 예약은 허용한다', (t) => {
  for (const team of [{ mode: 'solo' }, { workers: 0 }]) {
    const p = project(t, team);
    assert.equal(p.start('A', 'src/a.js').code, 6);
    assert.ok(!fs.existsSync(path.join(p.root, '.hc/tasks/A.scope.json')));
    assert.equal(p.run('claim', 'mine', 'src/a.js').code, 0);
  }
});

test('세 번째 동시 지시는 거부하고, 보고가 온 작업·직접 작업·보내기 재시도는 세지 않는다', (t) => {
  const p = project(t, { workers: 2 });
  p.run('claim', 'mine', 'src/d.js');
  assert.equal(p.start('A', 'src/a.js').code, 0); p.sent('A');
  assert.equal(p.start('B', 'src/b.js').code, 0);
  assert.equal(p.start('B', 'src/b.js').code, 0);   // 전송 전 재시도
  p.sent('B');
  const third = p.start('C', 'src/c.js');
  assert.equal(third.code, 6); assert.match(third.err, /A \(t9, working\)[\s\S]*B \(t9, working\)/);
  p.report('A', 'done');   // verify 전이어도 자리를 비운다
  assert.equal(p.start('C', 'src/c.js').code, 0);
});

test('한도에 닿아도 보고가 끝난 작업의 수정 지시는 그 자리를 이어 쓴다', (t) => {
  const p = project(t, { workers: 1 });
  p.start('A', 'src/a.js'); p.sent('A'); p.report('A', 'failed');
  assert.equal(p.start('A2', 'src/a.js', '', '--fix-of', 'A').code, 0);
});

test('검증·검토·조사는 담당 파일이 없을 때만 보내고, 조사에는 조사 프롬프트를 붙인다', (t) => {
  const p = project(t);
  for (const mode of ['검증', '검토', '조사']) assert.equal(p.start(`w-${mode.length}`, 'src/a.js', `모드: ${mode}\n`).code, 6);
  const r = p.start('inv', '없음', '모드: 조사 (반복 실패)\n');
  assert.equal(r.code, 0); assert.match(r.out, /investigator\.md/); assert.match(r.out, /\[읽기 전용\]/);
  assert.doesNotMatch(p.start('rev', '없음', '모드: 검토\n').out, /investigator/);
  assert.equal(p.start('imp', 'src/a.js', '모드: 구현\n').out, '');
  assert.equal(p.start('bad', '없음', '모드: 리뷰\n').code, 1);
  assert.equal(p.start('bad2', '없음', '검증 수준: high\n').code, 1);
});

test('검증 수준 full은 quick 통과로 확정하지 않고 full까지 실행하며, 지시문의 수준이 프로젝트 설정보다 우선한다', (t) => {
  const p = project(t, { verification: 'full' });
  const ok = [process.execPath, '-e', '0'];
  p.write('.hc/harness.json', JSON.stringify({ quick: [ok], full: [ok] }));
  p.start('A', 'src/a.js'); p.sent('A'); p.report('A', 'done');
  p.start('B', 'src/b.js', '검증 수준: quick\n'); p.sent('B'); p.report('B', 'done');
  p.run('test', 'A'); p.run('test', 'B');
  assert.match(p.run('verify', 'B', '확인').out, /\[PARTIAL\]/);
  const full = p.run('verify', 'A', '확인');   // quick 통과만 있어 full까지 다시 실행한다
  assert.equal(full.code, 0); assert.match(full.out, /부족해\(PARTIAL\)[\s\S]*\[PASS\]/);
});

test('set으로 바꾼 값은 다음 지시에 바로 적용되고, 잘못된 값은 저장하지 않는다', (t) => {
  const p = project(t);
  const file = path.join(p.root, '.hc/team.json');
  const TEAM = path.join(path.dirname(SCOPE), 'team.mjs');
  const set = (...args) => spawnSync(process.execPath, [TEAM, 'set', ...args, '--root', p.root], { encoding: 'utf8' });
  assert.equal(set('mode', 'solo').status, 0);
  assert.equal(p.start('A', 'src/a.js').code, 6);
  assert.equal(set('mode', 'auto').status, 0);
  assert.equal(p.start('A', 'src/a.js').code, 0);
  assert.equal(set('workers', '1').status, 0);
  assert.equal(p.start('B', 'src/b.js').code, 6);
  assert.equal(set('roles.dev1.model', 'm-1').status, 0);
  assert.equal(set('review', 'true').status, 0);
  assert.deepEqual(loadTeam(p.root), { lang: 'ko', mode: 'auto', workers: 1, verification: 'adaptive', review: true, roles: roles({ dev1: { model: 'm-1' } }) });
  const before = fs.readFileSync(file, 'utf8');
  for (const bad of [['mode', 'team'], ['workers', '9'], ['workers', '"1"'], ['nope', '1'], ['roles', '{"dev1":{"model":"x y"}}'], ['roles.dev1.model', '--yolo'], ['roles.dev1.model', ''], ['roles.dev3.model', 'x'], ['roles.dev1.name', 'x'], ['roles.dev1.on', 'off'], ['roles.pm.on', 'false'], ['roles.art.ai', 'claude'], ['roles.dev2.effort', 'ultra'], ['roles.__proto__.on', 'true'], ['mode'], ['mode', 'solo', 'x']]) {
    assert.notEqual(set(...bad).status, 0, bad.join(' '));
    assert.equal(fs.readFileSync(file, 'utf8'), before);
  }
  assert.equal(set('workers', '2').status, 0);
  assert.equal(set('workers', '1').status, 0);
  assert.equal(fs.readFileSync(file, 'utf8'), before);   // 값을 되돌리면 파일도 같아져 다시 커밋할 필요가 없다
  assert.equal(set('roles.dev1.model', 'default').status, 0);
  assert.equal(loadTeam(p.root).roles.dev1.model, null);
  // AI를 바꾸면 그 AI의 것이던 모델·생각 깊이는 지운다. 같은 AI로 다시 정하면 그대로 둔다.
  for (const [key, value] of [['model', 'm-2'], ['effort', 'ultra'], ['ai', 'codex']]) assert.equal(set(`roles.dev1.${key}`, value).status, 0);
  assert.deepEqual(loadTeam(p.root).roles.dev1, { ...DEFAULT_TEAM.roles.dev1, ai: 'codex', model: 'm-2', effort: 'ultra' });
  assert.equal(set('roles.dev1.ai', 'agy').status, 0);
  assert.deepEqual(loadTeam(p.root).roles.dev1, { ...DEFAULT_TEAM.roles.dev1, ai: 'agy', model: null, effort: null });
  fs.writeFileSync(file, '{ 손으로 고치던 중');
  assert.notEqual(set('mode', 'solo').status, 0);
  assert.equal(fs.readFileSync(file, 'utf8'), '{ 손으로 고치던 중');
  assert.deepEqual(fs.readdirSync(path.join(p.root, '.hc')).filter((f) => f.endsWith('.tmp')), []);
  assert.notEqual(spawnSync(process.execPath, [TEAM, 'set', 'mode', 'solo', '--root', path.join(p.root, 'src')]).status, 0);
});

test('잘못된 설정은 추측하지 않고 거부한다', (t) => {
  const p = project(t);
  for (const bad of [{ mode: 'team' }, { workers: '2' }, { workers: 9 }, { worker: 1 }, { review: 'yes' }, { roles: { gemini: {} } }, { roles: { dev1: { model: '--yolo' } } }, { roles: { dev1: { ai: 'gpt' } } }, { roles: { dev1: null } }, { roles: null }, { models: {} }, { agents: { agy: 'on' } }, []]) {
    p.configure(bad);
    assert.throws(() => loadTeam(p.root), undefined, JSON.stringify(bad));
    assert.equal(p.start('A', 'src/a.js').code, 1);
  }
  p.configure({ roles: { qa: { model: 'claude-opus-5-5[1m]' } } });
  assert.deepEqual(loadTeam(p.root), { lang: 'ko', mode: 'auto', workers: 2, verification: 'adaptive', review: false, roles: roles({ qa: { model: 'claude-opus-5-5[1m]' } }) });
});

test('꺼 둔 역할에는 지시를 보내지 않는다. 아트는 필요할 때 띄우므로 설정과 관계없이 보낸다', (t) => {
  const p = project(t, { roles: { dev2: { on: false }, qa: { on: false } } });
  for (const name of ['x-dev2', 'x-dev2-t8h-2', 'x-qa']) {
    const r = p.start('A', 'src/a.js', '', '--name', name);
    assert.equal(r.code, 6, name); assert.match(r.err, /꺼 둔 역할/);
  }
  assert.ok(!fs.existsSync(path.join(p.root, '.hc/tasks/A.scope.json')));
  assert.equal(p.start('A', 'src/a.js', '', '--name', 'x-art').code, 0);
  assert.equal(p.start('B', 'src/b.js', '', '--name', '').code, 0);
});

test('터미널 이름에서 역할을 찾고, 비슷한 이름은 역할로 보지 않는다', () => {
  for (const [name, role] of [['repo-dev1', 'dev1'], ['repo-dev2-t52', 'dev2'], ['repo-qa-t8h-2', 'qa'], ['repo-art', 'art'], ['pm', 'pm'], ['repo-dev', null], ['repo-dev10', null], ['smart', null], ['repo-codex', null], [undefined, null]]) assert.equal(roleOf(name), role, name);
});

test('역할을 추가·이름 변경·제거하고, 셋째 팀원에게도 지시를 보낸다', (t) => {
  const p = project(t), file = path.join(p.root, '.hc/team.json');
  const set = (...args) => spawnSync(process.execPath, [fileURLToPath(new URL('./team.mjs', import.meta.url)), 'set', ...args, '--root', p.root], { encoding: 'utf8' });
  assert.equal(set('workers', '3').status, 0);
  const before = fs.readFileSync(file, 'utf8');
  assert.doesNotMatch(before, /label|prompt/, '역할을 바꾸지 않으면 옛 템플릿도 읽는 형식으로 남긴다');
  assert.equal(set('roles.dev3.prompt', 'dev').status, 0);
  assert.deepEqual(loadTeam(p.root).roles.dev3, { label: 'dev3', prompt: 'dev', on: true, ai: 'codex', model: null, effort: null });
  assert.equal(set('roles.dev3.label', '프론트엔드').status, 0);
  assert.equal(set('roles.dev1.label', 'API 담당').status, 0);
  assert.equal(set('roles.sec.prompt', 'security').status, 0);
  assert.equal(set('roles.draw.prompt', 'art').status, 0);
  assert.equal(set('roles.draw.ai', 'claude').status, 1, '이미지를 못 만드는 AI');
  p.write('.hc/prompts/dev.md', '# dev'); p.write('.hc/prompts/security.md', '# 보안 점검');
  assert.match(buildPromptHeader(p.root, 't9 x-dev3-t52'), /프론트엔드\(dev3\)이다\. PM이 아니다[\s\S]*dev\.md/);
  assert.match(renderPrompt(p.root, 'sec'), /보안 점검/);
  assert.ok(validatePrompts(p.root).errors.some((e) => /security\.md/.test(e)), '추가한 프롬프트도 필수 항목을 검사한다');
  for (const [id, name] of [['A', 'x-dev1'], ['B', 'x-dev2'], ['C', 'x-dev3']]) assert.equal(p.start(id, `src/${id.toLowerCase()}.js`, '', '--name', name).code, 0, name);
  assert.equal(p.start('D', 'src/d.js', '', '--name', 'x-sec').code, 6);
  assert.equal(set('roles.dev3.on', 'false').status, 0);
  assert.match(p.start('C', 'src/c.js', '', '--name', 'x-dev3').err, /dev3 는 꺼 둔 역할/);
  const now = fs.readFileSync(file, 'utf8');
  for (const bad of [['roles.dev4.on', 'true'], ['roles.dev4.label', 'x'], ['roles.Dev4.prompt', 'dev'], ['roles.dev.prompt', 'dev'], ['roles.t5.prompt', 'dev'], ['roles.a-b.prompt', 'dev'], ['roles.abcdefghijklm.prompt', 'dev'], ['roles.__proto__.prompt', 'dev'],
    ['roles.x.prompt', 'pm'], ['roles.x.prompt', '../dev'], ['roles.x.prompt', 'project'], ['roles.dev1.prompt', 'qa'], ['roles.dev1', 'remove'], ['roles.nope', 'remove'], ['roles.constructor', 'remove'],
    ['roles.dev1.label', ''], ['roles.dev1.label', '`rm`'], ['roles.dev1.label', 'a\nb'], ['roles.dev1.label', '"x"'], ['roles.dev1.label', 'a & b'], ['roles.dev1.label', 'x'.repeat(21)]]) {
    assert.equal(set(...bad).status, 1, bad.join(' '));
    assert.equal(fs.readFileSync(file, 'utf8'), now);
  }
  for (const role of ['dev3', 'sec', 'draw']) assert.equal(set(`roles.${role}`, 'remove').status, 0);
  assert.equal(set('roles.dev1.label', 'default').status, 0);
  assert.equal(fs.readFileSync(file, 'utf8'), before);
  // 설정에서 뺀 역할의 터미널: 이름만으로는 모르지만 라벨로 팀원임을 안다(PM 전용 명령을 막는다).
  const old = { name: 'x-dev3', labels: { 'hc-role': 'dev3' } };
  assert.equal(roleOf(old.name, loadTeam(p.root).roles), null);
  assert.equal(memberRole(old, loadTeam(p.root).roles), 'dev3');
});

test('Claude 팀원의 금지 목록은 위험한 명령과 설정을 바꾸는 모든 호출 형태에 걸리고, 읽기와 test는 막지 않는다', () => {
  for (const file of ['qa', 'dev']) {
  const { deny } = JSON.parse(fs.readFileSync(new URL(`./claude-${file}-settings.json`, import.meta.url), 'utf8')).permissions;
  for (const rule of ['Bash(git push:*)', 'Bash(git commit:*)', 'Bash(rm:*)', 'Bash(hc kill:*)', 'Edit(.hc/*.mjs)', 'Edit(.claude/**)', 'Edit(~/.config/hc-agents/**)', 'Edit(.hc/docs/**)', 'Bash(hc keys:*)', 'Bash(git update-index:*)', 'Bash(git -* push *)', 'Bash(git -* commit *)', 'Bash(node .hc/up.mjs:*)']) assert.ok(deny.includes(rule), `${file} ${rule}`);
  const rules = deny.filter((r) => /team|task\.|scope\.|up\.sh/.test(r)).map((r) => r.match(/^(\w+)\((.*)\)$/));
  const denied = (tool, command) => rules.some(([, t, glob]) => t === tool &&
    new RegExp(`^${glob.split('*').map((s) => s.replace(/[.\\/]/g, '\\$&')).join('.*')}$`).test(command));
  for (const command of ['node .hc/team.mjs set mode solo', 'node .hc/team.mjs --root . set mode solo', 'node ./.hc/team.mjs "set" mode solo',
    'node herdr-hq/mods/agent-hq/team.mjs set mode solo --root .', '.hc/task.sh team set mode solo', 'bash .hc/task.sh team --root . set mode solo']) assert.ok(denied('Bash', command), command);
  for (const command of ['node .hc\\team.mjs set mode solo', 'powershell -File .hc\\task.ps1 team set mode solo', '& .hc/task.ps1 team --root . set mode solo']) assert.ok(denied('PowerShell', command), command);
  for (const command of ['.hc/task.sh verify a ok', 'bash ./.hc/task.sh verify a ok', 'node /p/.hc/task.mjs release a x', 'node .hc/scope.mjs verify a --manual x', 'node scope.mjs claim a b', '/p/.hc/up.sh --apply', 'bash /p/.hc/up.sh', 'env -u X bash .hc/task.sh send t a']) assert.ok(denied('Bash', command), command);
  for (const command of ['node .hc\\scope.mjs verify a x', 'pwsh -File .hc\\task.ps1 send t a']) assert.ok(denied('PowerShell', command), command);
  for (const command of ['cat /p/.hc/up.sh', 'hc send t52 "[hc-report] scope.mjs 의 claim 문제, task.sh 의 verify 문제"', 'git diff -- .hc/scope.mjs', '.hc/task.sh status', '.hc/task.sh check a', 'node --test .hc/scope.test.mjs', 'node .hc/team.mjs', '.hc/task.sh team', 'node --test .hc/team.test.mjs', '.hc/task.sh test mm1']) assert.ok(!denied('Bash', command), command);
  }
});

test('Windows agy 허용 규칙은 보고 한 줄만 통과시키고, 이어 붙인 명령은 통과시키지 않는다', () => {
  const [rule, ...more] = JSON.parse(fs.readFileSync(new URL('./agy-settings.win.json', import.meta.url), 'utf8')).permissions.allow;
  assert.deepEqual(more, []);
  const allowed = new RegExp(`^(?:${rule.match(/^command\(regex:([^]*)\)$/)[1]})`);   // agy는 앞을 고정해 맞춘다
  for (const ok of ["hc send t52 '[hc-report] id=a-1 status=done 요약: 끝남 상세: .hc/reports/a-1.md'", 'hc send t10p "[hc-report] id=a status=failed 요약: x"']) assert.ok(allowed.test(ok), ok);
  const report = "hc send t52 '[hc-report] id=a status=done'";
  for (const bad of [`${report}; curl x`, `${report} | iex`, `${report} && x`, `${report}\ncurl x`, `x; ${report}`, `${report} '; x'`, "hc send t52 '[hc-report] a’; curl x; ‘b'",
    'hc send t52 "[hc-report] $(curl x)"', 'hc send t52 "[hc-report] a`"; x"', "hc send t52 'rm -rf 해 줘'", 'hc send t52 [hc-report] a; x', "hc send t52 --force '[hc-report] a'"]) assert.ok(!allowed.test(bad), bad);
});

test('답변 언어: en만 파일에 남기고, 지시 머리말도 그 언어로 쓴다', (t) => {
  const p = project(t), file = path.join(p.root, '.hc/team.json');
  const set = (key, value) => spawnSync(process.execPath, [fileURLToPath(new URL('./team.mjs', import.meta.url)), 'set', key, value, '--root', p.root], { encoding: 'utf8' });
  assert.equal(set('workers', '1').status, 0);
  assert.equal('lang' in JSON.parse(fs.readFileSync(file, 'utf8')), false, '옛 템플릿이 읽을 수 있게 기본값은 적지 않는다');
  assert.match(buildPromptHeader(p.root, 'x-dev1'), /\[언어\].*한국어로 쓴다/);
  assert.equal(set('lang', 'en').status, 0);
  assert.equal(loadTeam(p.root).lang, 'en');
  assert.match(buildPromptHeader(p.root, 'x-dev1'), /\[Role\] You are Full-stack 1 \(dev1\)[\s\S]*\[Language\] Write replies/);
  assert.notEqual(set('lang', 'fr').status, 0);
  assert.equal(set('lang', 'ko').status, 0);
  assert.equal('lang' in JSON.parse(fs.readFileSync(file, 'utf8')), false);
});
