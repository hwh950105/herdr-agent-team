// 팀 운영 설정(.hc/team.json)과 지시 판정 시험. 실행: node --test .hc/team.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadTeam } from './team.mjs';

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
    const r = spawnSync(process.execPath, [SCOPE, ...args], { env: { ...process.env, HC_SCOPE_ROOT: root }, encoding: 'utf8' });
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

test('검증 수준 full은 quick 통과로 확정하지 않고, 지시문의 수준이 프로젝트 설정보다 우선한다', (t) => {
  const p = project(t, { verification: 'full' });
  const ok = [process.execPath, '-e', '0'];
  p.write('.hc/harness.json', JSON.stringify({ quick: [ok], full: [ok] }));
  p.start('A', 'src/a.js'); p.sent('A'); p.report('A', 'done');
  p.start('B', 'src/b.js', '검증 수준: quick\n'); p.sent('B'); p.report('B', 'done');
  p.run('test', 'A'); p.run('test', 'B');
  const refused = p.run('verify', 'A');
  assert.equal(refused.code, 9); assert.match(refused.err, /--full/);
  assert.equal(p.run('verify', 'B').code, 0);
  p.run('test', 'A', '--full');
  assert.equal(p.run('verify', 'A').code, 0);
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
  assert.equal(set('models.codex', 'm-1').status, 0);
  assert.equal(set('review', 'true').status, 0);
  assert.deepEqual(loadTeam(p.root), { mode: 'auto', workers: 1, verification: 'adaptive', review: true, agents: {}, models: { codex: 'm-1' } });
  const before = fs.readFileSync(file, 'utf8');
  for (const bad of [['mode', 'team'], ['workers', '3'], ['workers', '"1"'], ['nope', '1'], ['models', '{"codex":"x y"}'], ['models.codex', '--yolo'], ['models.codex', ''], ['models.gemini', 'x'], ['mode'], ['mode', 'solo', 'x']]) {
    assert.notEqual(set(...bad).status, 0, bad.join(' '));
    assert.equal(fs.readFileSync(file, 'utf8'), before);
  }
  assert.equal(set('workers', '2').status, 0);
  assert.equal(set('workers', '1').status, 0);
  assert.equal(fs.readFileSync(file, 'utf8'), before);   // 값을 되돌리면 파일도 같아져 다시 커밋할 필요가 없다
  assert.equal(set('models.codex', 'default').status, 0);
  assert.equal(loadTeam(p.root).models.codex, null);
  fs.writeFileSync(file, '{ 손으로 고치던 중');
  assert.notEqual(set('mode', 'solo').status, 0);
  assert.equal(fs.readFileSync(file, 'utf8'), '{ 손으로 고치던 중');
  assert.deepEqual(fs.readdirSync(path.join(p.root, '.hc')).filter((f) => f.endsWith('.tmp')), []);
  assert.notEqual(spawnSync(process.execPath, [TEAM, 'set', 'mode', 'solo', '--root', path.join(p.root, 'src')]).status, 0);
});

test('잘못된 설정은 추측하지 않고 거부한다', (t) => {
  const p = project(t);
  for (const bad of [{ mode: 'team' }, { workers: '2' }, { workers: 3 }, { worker: 1 }, { review: 'yes' }, { models: { gemini: 'x' } }, { models: { codex: '--yolo' } }, { models: { codex: 'a b' } }, { models: null }, []]) {
    p.configure(bad);
    assert.throws(() => loadTeam(p.root), undefined, JSON.stringify(bad));
    assert.equal(p.start('A', 'src/a.js').code, 1);
  }
  p.configure({ models: { qa: 'claude-opus-5-5[1m]', codex: null } });
  assert.deepEqual(loadTeam(p.root), { mode: 'auto', workers: 2, verification: 'adaptive', review: false, agents: {}, models: { qa: 'claude-opus-5-5[1m]', codex: null } });
});

test('꺼 둔 에이전트에는 지시를 보내지 않고 대신 맡을 담당을 알려 준다', (t) => {
  const p = project(t, { agents: { agy: 'codex', qa: 'claude' } });
  for (const [name, by] of [['x-agy', /codex 에게/], ['x-art-agy', /codex 에게/], ['x-agy-t8h-2', /codex 에게/], ['x-qa', /claim/]]) {
    const r = p.start('A', 'src/a.js', '', '--name', name);
    assert.equal(r.code, 6, name); assert.match(r.err, by);
  }
  assert.ok(!fs.existsSync(path.join(p.root, '.hc/tasks/A.scope.json')));
  assert.equal(p.start('A', 'src/a.js', '', '--name', 'x-codex').code, 0);
  assert.equal(p.start('B', 'src/b.js', '', '--name', '').code, 0);
  const team = (...args) => spawnSync(process.execPath, [path.join(path.dirname(SCOPE), 'team.mjs'), ...args, '--root', p.root], { encoding: 'utf8' });
  assert.equal(team('off').stdout, 'agy codex\nqa claude\n');
  assert.match(team().stdout, /꺼짐 agy\(대신 codex\), qa\(대신 claude\)/);
  // 대신 맡는 담당은 끌 수 없고, 자기 자신·모르는 담당은 거부한다.
  for (const bad of [['agents.codex', 'claude'], ['agents.agy', 'agy'], ['agents.agy', 'qa'], ['agents.agy', 'off'], ['agents.pi', 'on']]) assert.notEqual(team('set', ...bad).status, 0, bad.join(' '));
  assert.equal(team('set', 'agents.agy', 'on').status, 0);
  assert.equal(team('off').stdout, 'qa claude\n');
  assert.equal(p.run('release', 'B', 'x').code, 0);
  assert.equal(p.start('C', 'src/c.js', '', '--name', 'x-agy').code, 0);
});

test('QA 금지 목록은 설정을 바꾸는 모든 호출 형태에 걸리고, 읽기와 test는 막지 않는다', () => {
  const { deny } = JSON.parse(fs.readFileSync(new URL('./claude-qa-settings.json', import.meta.url), 'utf8')).permissions;
  const rules = deny.filter((r) => /team/.test(r)).map((r) => r.match(/^(\w+)\((.*)\)$/));
  const denied = (tool, command) => rules.some(([, t, glob]) => t === tool &&
    new RegExp(`^${glob.split('*').map((s) => s.replace(/[.\\/]/g, '\\$&')).join('.*')}$`).test(command));
  for (const command of ['node .hc/team.mjs set mode solo', 'node .hc/team.mjs --root . set mode solo', 'node ./.hc/team.mjs "set" mode solo',
    'node herdr-hq/mods/agent-hq/team.mjs set mode solo --root .', '.hc/task.sh team set mode solo', 'bash .hc/task.sh team --root . set mode solo']) assert.ok(denied('Bash', command), command);
  for (const command of ['node .hc\\team.mjs set mode solo', 'powershell -File .hc\\task.ps1 team set mode solo', '& .hc/task.ps1 team --root . set mode solo']) assert.ok(denied('PowerShell', command), command);
  for (const command of ['node .hc/team.mjs', '.hc/task.sh team', 'node --test .hc/team.test.mjs', '.hc/task.sh test mm1']) assert.ok(!denied('Bash', command), command);
});
