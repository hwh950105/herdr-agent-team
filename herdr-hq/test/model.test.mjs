import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { buildModel, STATES, UNSUPPORTED } from '../mods/agent-hq/model.js';

const roles = JSON.parse(readFileSync(new URL('../mods/agent-hq/roles.json', import.meta.url), 'utf8'));
const now = 1_796_950_000_000;
const ageLimit = 600_000;
const spaces = [{ id: 'one', name: '프로젝트', active: true }, { id: 'two', name: '다른 공간' }];

function terminal(address, fields = {}) {
  return { address, name: address, parent: 'lead', state: 'live', status: 'idle', status_ms: now - 1000, ...fields };
}

function task(fields = {}) {
  return { id: 'job', from: 'lead', target: 'worker', state: 'working', sent_ms: now - 1000, last_ms: now - 1000, ...fields };
}

function event(ms, fields = {}) {
  return { from: 'lead', to: 'worker', type: 'assign', id: 'job', ms, text: '작업 지시', ...fields };
}

function model({ terminals = [], tasks = [], events = [], ...inputs } = {}) {
  const lead = terminal('lead', { parent: null, labels: { 'herdr.space': 'one' } });
  return buildModel({ terminals: [lead, ...terminals], spaces, roles, now, feed: { ok: true, tasks, events }, ...inputs });
}

const failed = { status: 'failed', ms: now - ageLimit };
const blocked = { status: 'blocked', ms: now - ageLimit };
const stateCases = [
  ['정상 종료', 'OFFLINE', { state: 'exited', exit_code: 0 }, task({ report: failed })],
  ['비정상 종료', 'ERROR', { state: 'exited', exit_code: 1, status: 'working' }],
  ['최근 실패 보고', 'ERROR', { status: 'blocked' }, task({ report: failed })],
  ['터미널 차단', 'BLOCKED', { status: 'blocked' }, null, [event(now)]],
  ['최근 차단 보고', 'BLOCKED', {}, task({ report: blocked })],
  ['최근 수신 이벤트', 'COMMUNICATING', { status: 'working' }, task({ browser: true }), [event(now - 20_000)]],
  ['최근 발신 이벤트', 'COMMUNICATING', {}, null, [event(now, { from: 'worker', to: null })]],
  ['열린 브라우저 작업', 'TESTING', { status: 'working' }, task({ browser: true })],
  ['테스트 실행기', 'TESTING', { status: 'working', foreground: { name: 'node vitest' } }],
  ['QA 역할', 'TESTING', { status: 'working', name: 'repo-qa' }],
  ['실패 보고 후 작업 중', 'WORKING', { status: 'working' }, task({ state: 'failed', report: failed })],
  ['완료한 브라우저 작업', 'WORKING', { status: 'working' }, task({ state: 'done', browser: true })],
  ['대기 중인 현재 작업', 'WAITING', { status: 'done' }, task({ state: 'pending' })],
  ['터미널 완료', 'COMPLETED', { status: 'done' }],
  ['최근 검증 완료', 'COMPLETED', {}, task({ state: 'verified', last_ms: now - 60_000 })],
  ['1분 지난 검증 완료는 휴식', 'IDLE', {}, task({ state: 'verified', last_ms: now - 60_001 })],
  ['1분 지난 터미널 완료는 휴식', 'IDLE', { status: 'done', status_ms: now - 60_001 }],
  ['지난 작업과 통신', 'IDLE', {}, task({ state: 'done', last_ms: now - ageLimit - 1 }), [event(now - 20_001)]],
  ['지난 실패 보고', 'IDLE', {}, task({ state: 'failed', report: { ...failed, ms: now - ageLimit - 1 } })],
  ['에이전트 상태 없음', 'IDLE', { status: null }],
];

for (const [label, expected, fields, currentTask, events] of stateCases) {
  test(`${label} 상태는 ${expected}이다`, () => {
    const result = model({ terminals: [terminal('worker', fields)], tasks: currentTask ? [currentTask] : [], events });
    assert.equal(result.members.find(({ id }) => id === 'worker').state, expected);
  });
}

test('리더는 활성 공간에서 live 자식 수, 상태 시각 순으로 고른다', () => {
  const inOne = { 'herdr.space': 'one' };
  const inTwo = { 'herdr.space': 'two' };
  const terminals = [
    terminal('more', { labels: inOne, status_ms: now - 100 }),
    terminal('newer', { labels: inOne, status_ms: now - 50 }),
    terminal('fewer', { labels: inOne, status_ms: now }),
    terminal('other', { labels: inTwo, status_ms: now }),
    terminal('shell', { labels: inOne, status: null }),
    terminal('more-child', { parent: 'more' }),
    terminal('more-child2', { parent: 'more' }),
    terminal('newer-child', { parent: 'newer' }),
    terminal('newer-child2', { parent: 'newer' }),
    terminal('other-child', { parent: 'other' }),
    terminal('shell-child', { parent: 'shell' }),
    terminal('recent-exit', { parent: 'newer', state: 'exited', exit_code: 0, status_ms: now - ageLimit }),
    terminal('old-exit', { parent: 'newer', state: 'exited', exit_code: 1, status_ms: now - ageLimit - 1 }),
  ];
  const input = { terminals, spaces, roles, feed: null, now };
  const result = buildModel(input);
  assert.deepEqual(result.space, { id: 'one', name: '프로젝트' });
  assert.equal(result.members.find(({ lead }) => lead).id, 'newer');
  assert.deepEqual(result.members.filter(({ address }) => address).map(({ id }) => id), ['newer', 'newer-child', 'newer-child2', 'recent-exit']);
  assert.equal(buildModel({ ...input, activeSpace: 'two' }).members.find(({ lead }) => lead).id, 'other');
  const empty = buildModel({ ...input, activeSpace: '없는 공간' });
  assert.equal(empty.space, null);
  assert.equal(empty.project, null);
  assert.ok(empty.members.every(({ address, state }) => address === null && state === 'OFFLINE'));
});

test('종료된 터미널은 종료 시각을 우선하고 없으면 상태 시각을 본다', () => {
  const result = model({ terminals: [
    terminal('recent-finish', { state: 'exited', exit_code: 1, finished_ms: now - ageLimit, status_ms: now - ageLimit - 1 }),
    terminal('old-finish', { state: 'exited', exit_code: 1, finished_ms: now - ageLimit - 1, status_ms: now - 1 }),
    terminal('missing-finish', { state: 'exited', exit_code: 0, status_ms: now - ageLimit }),
  ] });
  assert.equal(result.members.find(({ id }) => id === 'recent-finish')?.state, 'ERROR');
  assert.equal(result.members.some(({ id }) => id === 'old-finish'), false);
  assert.equal(result.members.find(({ id }) => id === 'missing-finish')?.state, 'OFFLINE');
  assert.ok(result.alerts.some(({ member, level }) => member === 'recent-finish' && level === 'error'));
});

test('최근 목록 밖의 열린 작업도 상태·건수·보고 누락 경고에 반영한다', () => {
  const recent = task({ id: 'recent', target: 'another' });
  const older = task({ id: 'overdue', state: 'pending', sent_ms: now - 600_001, last_ms: now - 600_001 });
  const result = model({ terminals: [terminal('worker')], feed: { ok: true, tasks: [recent], open_tasks: [older] } });
  const worker = result.members.find(({ id }) => id === 'worker');
  assert.deepEqual(result.tasks, [recent]);
  assert.equal(worker.task, older);
  assert.equal(worker.state, 'WAITING');
  assert.equal(worker.open_tasks, 1);
  assert.equal(result.members.find(({ lead }) => lead).open_tasks, 2);
  assert.ok(result.alerts.some(({ member, text }) => member === 'worker' && text.includes(older.id)));
});

test('그림 담당(-art-codex, -art-agy)은 백엔드·프론트 규칙(-codex, -agy)보다 먼저 맞춘다', () => {
  const result = model({ terminals: [
    terminal('c', { name: 'repo-art-codex' }),
    terminal('g', { name: 'repo-art-agy' }),
    terminal('b', { name: 'repo-codex' }),
    terminal('f', { name: 'repo-agy' }),
  ] });
  const keyOf = Object.fromEntries(result.members.filter((m) => m.address).map((m) => [m.address, m.role.key]));
  assert.deepEqual(keyOf, { lead: 'pm', c: 'art-codex', g: 'art-agy', b: 'backend', f: 'frontend' });
  assert.equal(result.members.filter((m) => m.name === 'BE노예').length, 1);
  assert.equal(result.members.filter((m) => m.name === 'FE노예').length, 1);
});

test('역할 순서와 주소순을 지키고 빈 자리, fallback, 표시 필드를 채운다', () => {
  const cwd = 'C:\\tmp\\project\\';
  const lead = terminal('lead', { labels: { 'herdr.space': 'one' }, foreground: { cwd }, cwd: 'C:\\tmp' });
  const customRole = { key: 'custom', label: '사용자 역할', agent: 'Custom', zone: 'lounge', match: { app: 'custom-app' } };
  const customRoles = { ...roles, roles: [...roles.roles, customRole] };
  const terminals = [
    lead,
    terminal('b', { name: 'repo-b-codex' }),
    terminal('a', { name: 'repo-a-codex', created_ms: now - 3000, program: { name: 'Codex' }, report: { app: 'codex', msg: '검토 중' }, cwd }),
    terminal('guest'),
    terminal('custom', { name: null, app: 'custom-app' }),
  ];
  const git = { branch: 'main' };
  const result = buildModel({ terminals, spaces, roles: customRoles, feed: { ok: true, git, tasks: [], events: [] }, now });
  assert.deepEqual(result.project, { name: 'project', dir: cwd });
  assert.equal(result.git, git);
  assert.deepEqual(result.members.map(({ id }) => id), ['lead', 'a', 'b', 'seat:frontend', 'seat:qa', 'custom', 'guest']);
  const [, a, , , emptySeat, custom, guest] = result.members;
  assert.deepEqual(a, {
    id: 'a', address: 'a', role: roles.roles.find((r) => r.key === 'backend'), lead: false, name: 'BE노예', state: 'IDLE', status: 'idle',
    since_ms: now - 1000, uptime_ms: 3000, app: 'codex', program: 'Codex', msg: '검토 중', cwd, task: null, open_tasks: 0,
  });
  assert.equal(emptySeat.state, 'OFFLINE');
  assert.equal(emptySeat.address, null);
  assert.equal(custom.role, customRole);
  assert.equal(custom.name, customRole.agent);
  assert.equal(guest.role, roles.fallback);
  assert.deepEqual(Object.keys(result.counts), ['total', ...STATES]);
  assert.equal(result.counts.total, result.members.length);
  assert.equal(result.counts.OFFLINE, 2);
  assert.equal(result.counts.IDLE, 5);
  assert.equal(result.counts.ERROR, 0);
  assert.deepEqual(result.unsupported, UNSUPPORTED);
  assert.ok(UNSUPPORTED.includes('THINKING 상태'));
});

test('현재 작업은 최근 활동 기준이며 열린 작업 수와 보고 누락 경고를 계산한다', () => {
  const overdue = task({ id: 'overdue', state: 'pending', sent_ms: now - 300_001, last_ms: now - 300_001 });
  const active = task({ id: 'active' });
  const unassigned = task({ id: 'unassigned', from: 'previous-lead', target: null });
  const result = model({
    terminals: [terminal('worker'), terminal('error', { state: 'exited', exit_code: 2 }), terminal('blocked', { status: 'blocked' })],
    tasks: [overdue, active, unassigned],
  });
  assert.equal(result.members[0].state, 'WAITING');
  assert.equal(result.members[0].open_tasks, 3);
  const worker = result.members.find(({ id }) => id === 'worker');
  assert.equal(worker.task, active);
  assert.equal(worker.open_tasks, 2);
  assert.equal(worker.state, 'WAITING');
  assert.deepEqual(result.alerts.map(({ level, member }) => [level, member]).sort(), [
    ['error', 'error'], ['warn', 'blocked'], ['warn', 'worker'],
  ]);
  assert.ok(result.alerts.every(({ text }) => text.length > 0));
});

test('링크는 최근 60초의 팀원 쌍에서 최신 8개를 고르고 표시 필드만 담는다', () => {
  const allowed = Array.from({ length: 9 }, (_, i) => event(now - i * 7500, { id: `id-${i}`, status: 'done' }));
  const events = [event(now, { to: 'outsider' }), event(now, { from: null }), event(now, { to: 'seat:qa' }), event(now - 60_001), ...allowed.slice().reverse()];
  const inputs = { terminals: [terminal('worker')], events };
  const result = model(inputs);
  assert.equal(result.events, events);
  assert.deepEqual(result.links, allowed.slice(0, 8).map(({ status, ...link }) => link));
  assert.equal(model({ ...inputs, events: [allowed[8]] }).links[0].ms, now - 60_000);
});

test('feed 대기 또는 실패 시에도 터미널 모델을 유지한다', () => {
  const terminals = [terminal('worker', { status: 'working' })];
  const waiting = model({ terminals, feed: null });
  const failure = model({ terminals, feed: { ok: false, error: '피드 읽기 실패', git: {}, tasks: [task()], events: [event(now)] } });
  assert.equal(waiting.ok, true);
  assert.equal(waiting.error, null);
  assert.equal(failure.ok, false);
  assert.equal(failure.error, '피드 읽기 실패');
  assert.equal(failure.git, null);
  assert.deepEqual(failure.tasks, []);
  assert.deepEqual(failure.events, []);
  assert.deepEqual(failure.members, waiting.members);
  assert.deepEqual(failure.alerts, [{ level: 'error', text: '피드 읽기 실패', member: null }]);
});

test('roles.json의 고정 name이 터미널 이름(프로젝트 접두사)보다 우선한다', () => {
  const result = model({ terminals: [terminal('a', { name: 'repo-codex' }), terminal('g', { name: 'repo-misc' })] });
  assert.equal(result.members.find((m) => m.id === 'a').name, 'BE노예');
  assert.equal(result.members.find((m) => m.id === 'lead').name, 'PM노예');
  assert.equal(result.members.find((m) => m.id === 'g').name, 'repo-misc'); // 고정 이름 없는 역할은 터미널 이름
});

test('에이전트가 아닌 하위 터미널(-dev 서버 등)은 server 역할이고 팀원 집계에서 빠진다', () => {
  const m = model({ terminals: [
    terminal('t9', { name: 'proj-dev', status: null }),
    terminal('t8', { name: 'watch', status: null }),
    terminal('t7', { name: 'proj-codex', status: null, app: 'codex' }),
  ] });
  const byAddr = new Map(m.members.map((x) => [x.address, x]));
  assert.equal(byAddr.get('t9').role.key, 'server');
  assert.equal(byAddr.get('t8').role.key, 'server');
  assert.equal(byAddr.get('t7').role.key, 'backend'); // 상태 보고 전 에이전트도 이름 규칙이 먼저
  assert.equal(m.counts.total, m.members.filter((x) => x.role.key !== 'server').length);
  const crashed = model({ terminals: [terminal('t9', { name: 'proj-dev', status: null, state: 'exited', exit_code: 1, finished_ms: now - 1000 })] });
  assert.ok(crashed.alerts.some((a) => a.member === 't9' && a.level === 'error'));
});
