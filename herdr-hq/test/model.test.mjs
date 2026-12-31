import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { agyModels, codexModels } from '../mods/agent-hq/catalog.mjs';
import { agyLimits, claudeLimits, codexLimits } from '../mods/agent-hq/limits.mjs';
import { assignDevSeats, boardOf, buildModel, deliveriesOf, devGrid, pmSwitchSteps, restartReason, STATES, suiteLight, UNSUPPORTED } from '../mods/agent-hq/model.js';
import { AIS } from '../mods/agent-hq/team.mjs';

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
  ['CLI 오류', 'ERROR', { status: 'error' }, task()],
  ['터미널 차단', 'BLOCKED', { status: 'blocked' }, null, [event(now)]],
  ['막혔다는 최근 보고', 'ASKING', {}, task({ report: blocked })],
  ['막혔다는 보고 뒤 권한 창', 'BLOCKED', { status: 'blocked' }, task({ report: blocked })],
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

test('터미널 이름의 역할로 자리를 정하고, 어떤 AI가 맡았는지는 따로 알려 준다', () => {
  const settings = { roles: { dev1: { on: true, ai: 'codex' }, qa: { on: true, ai: 'agy' } } };
  const result = model({ terminals: [terminal('a', { name: 'repo-art', app: 'codex' }), terminal('b', { name: 'repo-dev1', app: 'claude-code' })], feed: { ok: true, tasks: [], events: [], team: { settings } } });
  const by = Object.fromEntries(result.members.map((m) => [m.role.key, [m.app, m.ai]]));
  assert.deepEqual([by.art, by.dev1, by.qa], [['codex', null], ['claude-code', 'codex'], [null, 'agy']]);
});

test('이름이 겹쳐 PM 주소가 붙은 팀원도 제 역할로 보고, 불합격 검토는 알린다', () => {
  const report = { status: 'done', verdict: '불합격', ms: now };
  const result = model({ terminals: [terminal('a', { name: 'repo-dev1-t52' }), terminal('b', { name: 'repo-qa-t52-2' })], tasks: [task({ target: 'b', state: 'done', report })] });
  const role = (id) => result.members.find((m) => m.id === id).role.key;
  assert.deepEqual([role('a'), role('b')], ['dev1', 'qa']);
  assert.ok(result.alerts.some((a) => a.member === 'b' && a.text.includes('불합격')));
});

test('역할 순서와 주소순을 지키고 빈 자리, fallback, 표시 필드를 채운다', () => {
  const cwd = 'C:\\tmp\\project\\';
  const lead = terminal('lead', { labels: { 'herdr.space': 'one' }, foreground: { cwd }, cwd: 'C:\\tmp' });
  const customRole = { key: 'custom', label: '사용자 역할', agent: 'Custom', zone: 'lounge', match: { app: 'custom-app' } };
  const customRoles = { ...roles, roles: [...roles.roles, customRole] };
  const terminals = [
    lead,
    terminal('b', { name: 'repo-b-dev1' }),
    terminal('a', { name: 'repo-a-dev1', created_ms: now - 3000, program: { name: 'Codex' }, report: { app: 'codex', msg: '검토 중' }, cwd }),
    terminal('guest'),
    terminal('custom', { name: null, app: 'custom-app' }),
  ];
  const git = { branch: 'main' };
  const result = buildModel({ terminals, spaces, roles: customRoles, feed: { ok: true, git, tasks: [], events: [] }, now });
  assert.deepEqual(result.project, { name: 'project', dir: cwd });
  assert.equal(result.git, git);
  assert.deepEqual(result.members.map(({ id }) => id), ['lead', 'a', 'b', 'seat:dev2', 'seat:qa', 'custom', 'guest']);
  const [, a, , , emptySeat, custom, guest] = result.members;
  assert.deepEqual(a, {
    id: 'a', address: 'a', role: roles.roles.find((r) => r.key === 'dev1'), lead: false, name: 'Dev 1', state: 'IDLE', status: 'idle',
    since_ms: now - 1000, uptime_ms: 3000, app: 'codex', ai: null, program: 'Codex', msg: '검토 중', cwd, task: null, open_tasks: 0,
    model: { name: null, source: null, configured: null, mismatch: false }, launch: null, activity_ms: null, usage: null, limits: [],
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

test('서류는 작업마다 최신 것만 남기고 같은 자리에 4장까지 쌓는다', () => {
  const link = (id, type, ms, from = 'pm', to = 'w') => ({ id, type, ms, from, to });
  const docs = deliveriesOf([link('a', 'report', 9, 'w', 'pm'), link('b', 'fix', 8), link('a', 'assign', 7), link('c', 'assign', 6), link('z', 'assign', 5, 'w', 'w'), ...['d', 'e', 'f'].map((id) => link(id, 'assign', 4))]);
  assert.deepEqual(docs.map(({ id, type, to, slot }) => [id, type, to, slot]), [
    ['a', 'report', 'pm', 0], ['b', 'fix', 'w', 0], ['c', 'assign', 'w', 1], ['d', 'assign', 'w', 2], ['e', 'assign', 'w', 3],
  ]);
  assert.equal(new Set(docs.map((d) => d.key)).size, docs.length);
  assert.deepEqual(deliveriesOf(undefined), []);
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
  const result = model({ terminals: [terminal('a', { name: 'repo-dev1' }), terminal('g', { name: 'repo-misc' })] });
  assert.equal(result.members.find((m) => m.id === 'a').name, 'Dev 1');
  assert.equal(result.members.find((m) => m.id === 'lead').name, 'PM');
  assert.equal(result.members.find((m) => m.id === 'g').name, 'repo-misc'); // 고정 이름 없는 역할은 터미널 이름
});

test('에이전트가 아닌 하위 터미널(-dev 서버 등)은 server 역할이고 팀원 집계에서 빠진다', () => {
  const m = model({ terminals: [
    terminal('t9', { name: 'proj-dev', status: null }),
    terminal('t8', { name: 'watch', status: null }),
    terminal('t7', { name: 'proj-dev1', status: null, app: 'codex' }),
  ] });
  const byAddr = new Map(m.members.map((x) => [x.address, x]));
  assert.equal(byAddr.get('t9').role.key, 'server');
  assert.equal(byAddr.get('t8').role.key, 'server');
  assert.equal(byAddr.get('t7').role.key, 'dev1'); // 상태 보고 전 에이전트도 이름 규칙이 먼저
  assert.equal(m.counts.total, m.members.filter((x) => x.role.key !== 'server').length);
  const crashed = model({ terminals: [terminal('t9', { name: 'proj-dev', status: null, state: 'exited', exit_code: 1, finished_ms: now - 1000 })] });
  assert.ok(crashed.alerts.some((a) => a.member === 't9' && a.level === 'error'));
});

const MIN = 60_000;
const watched = (since, activity, fields = {}) => model({
  terminals: [terminal('worker', { status: 'working', status_ms: now - since, ...fields })],
  feed: { ok: true, tasks: [], events: [], agents: { worker: activity == null ? null : { model: null, source: 'session', activity_ms: now - activity, usage: null, limits: [] } } },
}).alerts.map(({ text }) => text.replace(/^\S+ /, ''));

test('무활동은 정확히 10분, 장시간은 정확히 30분부터 안내하고 무활동이 우선한다', () => {
  assert.deepEqual(watched(10 * MIN - 1, 20 * MIN), []); // 차례를 시작한 뒤의 시간만 센다
  assert.deepEqual(watched(20 * MIN, 10 * MIN - 1), []);
  assert.deepEqual(watched(20 * MIN, 10 * MIN), ['10분간 새 활동이 없습니다.']);
  assert.deepEqual(watched(30 * MIN - 1, 0), []);
  assert.deepEqual(watched(30 * MIN, 0), ['30분 이상 실행 중입니다.']);
  assert.deepEqual(watched(40 * MIN, 12 * MIN), ['12분간 새 활동이 없습니다.']);
  assert.deepEqual(watched(20 * MIN, null), []); // 활동 시각을 모르면 무활동이라고 하지 않는다
  assert.deepEqual(watched(30 * MIN, null), ['30분 이상 실행 중입니다.']);
  assert.deepEqual(watched(40 * MIN, 40 * MIN, { status: 'idle' }), []);
});

test('상태가 바뀐 시각(since)이 있으면 표시와 장시간 안내에 쓴다', () => {
  const result = model({ terminals: [terminal('worker', { status: 'working', status_ms: now })], since: new Map([['worker', now - 30 * MIN]]) });
  assert.equal(result.members.find(({ id }) => id === 'worker').since_ms, now - 30 * MIN);
  assert.equal(result.alerts.length, 1);
});

test('막혔다는 보고는 그 팀원이 다음 일을 시작해도 닫을 때까지 알린다', () => {
  const old = task({ id: 'asked', state: 'blocked', report: { status: 'blocked', ms: now - 60 * 60_000 }, last_ms: now - 60 * 60_000 });
  const alerts = (...tasks) => model({ terminals: [terminal('worker', { status: 'working' })], tasks }).alerts.filter(({ text }) => text.includes('답을 기다립니다'));
  const [alert, ...more] = alerts(old, task({ id: 'next', last_ms: now }));
  assert.match(alert.text, /asked/); assert.equal(alert.member, 'worker'); assert.deepEqual(more, []);
  assert.deepEqual(alerts({ ...old, state: 'released' }), []);
});

test('알림은 승인 대기, 오류, 무활동, 장시간, 보고 누락, 모델 불일치 순이다', () => {
  const session = (fields) => ({ model: 'other', source: 'session', activity_ms: now, usage: null, limits: [], ...fields });
  const result = model({
    terminals: [
      terminal('a-qa', { name: 'p-qa' }), terminal('b-late'), terminal('c-long', { status: 'working', status_ms: now - 30 * MIN }),
      terminal('d-quiet', { status: 'working', status_ms: now - 30 * MIN }), terminal('e-error', { state: 'exited', exit_code: 1 }), terminal('f-blocked', { status: 'blocked' }),
    ],
    feed: { ok: true, events: [], tasks: [task({ target: 'b-late', sent_ms: now - 6 * MIN })], team: { settings: { roles: { qa: { model: 'opus' } } } },
      agents: { 'a-qa': session(), 'c-long': session(), 'd-quiet': session({ activity_ms: now - 30 * MIN }) } },
  });
  assert.deepEqual(result.alerts.map(({ member }) => member), ['f-blocked', 'e-error', 'd-quiet', 'c-long', 'b-late', 'a-qa']);
  assert.ok(result.alerts.every((alert) => !('rank' in alert)));
});

test('운영 설정에서 끈 역할의 빈 자리는 세지 않고, 떠 있으면 보여 준다', () => {
  const feed = { ok: true, tasks: [], events: [], team: { settings: { roles: { dev2: { on: false } } } } };
  assert.deepEqual(model({ feed }).members.map(({ id }) => id), ['lead', 'seat:dev1', 'seat:qa']);
  assert.ok(model({ feed, terminals: [terminal('t3', { name: 'p-dev2' })] }).members.some(({ id }) => id === 't3'));
});

test('모델은 세션 기록, 실행 인자, 미확인 순으로 쓰고 설정과 다를 때만 표시한다', () => {
  const see = (session, configured, argv) => model({
    terminals: [terminal('worker', { name: 'p-dev1', foreground: { argv } })],
    feed: { ok: true, tasks: [], events: [], agents: { worker: session && { activity_ms: null, usage: null, limits: [], ...session } }, team: { settings: { roles: { dev1: { model: configured } } } } },
  }).members.find(({ id }) => id === 'worker').model;
  assert.deepEqual(see(null, null, ['codex']), { name: null, source: null, configured: null, mismatch: false });
  assert.deepEqual(see(null, 'm-1', ['codex', '--model', 'm-1']), { name: 'm-1', source: 'launch', configured: 'm-1', mismatch: false });
  assert.deepEqual(see({ model: 'm-2', source: 'session' }, 'm-1', ['codex', '--model', 'm-1']), { name: 'm-2', source: 'session', configured: 'm-1', mismatch: true });
  for (const [actual, wanted] of [['claude-opus-5-5-20261001', 'claude-opus-5-5'], ['claude-opus-5-5', 'opus'], ['claude-opus-5-5', 'claude-opus-5-5[1m]']]) {
    assert.equal(see({ model: actual, source: 'session' }, wanted).mismatch, false, wanted);
  }
  assert.equal(see({ model: 'claude-opus-5-55', source: 'session' }, 'claude-opus-5-5').mismatch, true);
  assert.equal(see({ model: 'Gemini (High)', source: 'log' }, 'gemini-high').mismatch, false); // 표시 이름은 비교하지 않는다
});

test('실행 중인 AI나 모델이 설정과 다르면 다시 띄우라고 알린다', () => {
  const live = { address: 't1', state: 'WAITING', app: 'codex', model: { name: 'm-1', mismatch: false } };
  assert.equal(restartReason(live, { ai: 'codex' }, AIS), null);
  assert.match(restartReason(live, { ai: 'claude' }, AIS), /Codex/);
  assert.match(restartReason({ ...live, model: { name: 'm-1', mismatch: true } }, { ai: 'codex' }, AIS), /m-1/);
  assert.equal(restartReason({ ...live, state: 'OFFLINE' }, { ai: 'claude' }, AIS), null);
  assert.equal(restartReason(undefined, { ai: 'claude' }, AIS), null);
  // 실행 인자로 고른 모델·생각 깊이가 설정(기본값 포함)과 다를 때
  const started = (argv, set) => restartReason({ ...model({ terminals: [terminal('t1', { name: 'p-dev1', foreground: { argv } })] }).members.find(({ id }) => id === 't1'), app: set.ai }, set, AIS);
  assert.match(started(['/x/claude', '--model', 'opus'], { ai: 'claude', model: null }), /opus/);
  assert.match(started(['/x/agy', '--model', 'g-1'], { ai: 'agy', model: 'g-2' }), /g-1/);
  assert.match(started(['/x/codex', '-c', 'model_reasoning_effort="high"'], { ai: 'codex', effort: 'low' }), /high/);
  assert.equal(started(['/x/codex', '--model', 'm', '-c', 'model_reasoning_effort="high"'], { ai: 'codex', model: 'm', effort: 'high' }), null);
  assert.equal(started(['/bin/ls', 'codex'], { ai: 'codex', model: 'm' }), null);
  assert.match(started(['/usr/bin/node', '/lib/codex.js', '--model', 'a'], { ai: 'codex', model: 'm' }), /a/);
  assert.equal(started(['/bin/zsh'], { ai: 'claude', model: 'opus' }), null, '실행 인자를 모르면 알리지 않는다');
});

test('닫은 작업은 답변 필요로 보이지 않고, 가장 나중에 맡긴 작업을 현재 작업으로 고른다', () => {
  const see = (...tasks) => model({ terminals: [terminal('worker')], tasks }).members.find(({ id }) => id === 'worker');
  const asked = task({ id: 'old', sent_ms: now - 9000, state: 'blocked', report: blocked });
  assert.equal(see(asked).state, 'ASKING');
  const closed = { ...asked, state: 'released', closed: { type: 'released', ms: now }, last_ms: now };
  assert.notEqual(see(closed).state, 'ASKING');
  assert.equal(see(closed, task({ id: 'new', state: 'working', last_ms: now - 5000 })).task.id, 'new');
  assert.equal(see(task({ id: 'old', sent_ms: now - 9000 }), task({ id: 'new', state: 'failed', report: failed })).state, 'ERROR', '닫지 않은 옛 작업이 새 실패 보고를 가리지 않는다');
});

test('CLI가 알려 준 목록에서 고를 수 있는 모델만 뽑고, 읽지 못하면 빈 목록이다', () => {
  const cache = { models: [{ slug: 'a', visibility: 'list', supported_reasoning_levels: [{ effort: 'high' }, { effort: 'unknown' }] }, { slug: 'b', visibility: 'hide' }] };
  assert.deepEqual(codexModels(JSON.stringify(cache)), [{ id: 'a', label: 'a', efforts: ['high'] }]);
  assert.deepEqual(codexModels('깨짐'), []);
  assert.deepEqual(agyModels('Fetching available models...\ngemini-4-x\tGemini X\nError: no login\n'), [{ id: 'gemini-4-x', label: 'Gemini X' }]);
  assert.deepEqual(agyModels(undefined), []);
});

test('CLI마다 다른 한도 표시를 남은 비율과 초기화 시각으로 맞춘다', () => {
  const at = new Date(2026, 11, 31, 22, 0).getTime();
  const text = 'You are…\n\nCurrent session: 70% used · 2h 16m of 5h · resets 12:40am (X/Y)\nCurrent week (all models): 15% used · resets Jan 2 at 12pm (X/Y)\nCurrent week (Sonnet only): 100% used · resets Jan 2, 1pm (X/Y)\n  70%  Start fresh';
  assert.deepEqual(claudeLimits(text, at), [
    { group: null, label: '5시간', left: 30, resets_ms: new Date(2027, 0, 1, 0, 40).getTime() },
    { group: null, label: '주간', left: 85, resets_ms: new Date(2027, 0, 2, 12, 0).getTime() },
    { group: 'Sonnet only', label: '주간', left: 0, resets_ms: new Date(2027, 0, 2, 13, 0).getTime() },
  ]);
  assert.deepEqual(claudeLimits('Not logged in', at), []);
  assert.deepEqual(codexLimits({ rateLimits: { primary: { usedPercent: 3, windowDurationMins: 300, resetsAt: 10 }, secondary: { usedPercent: 88, windowDurationMins: 10080, resetsAt: null } } }), [
    { group: null, label: '5시간', left: 97, resets_ms: 10_000 }, { group: null, label: '주간', left: 12, resets_ms: null },
  ]);
  assert.deepEqual(codexLimits({}), []);
  const buckets = [{ window: 'weekly', remaining_fraction: 0.989, reset_time: '1970-01-01T00:00:01Z' }, { window: '5h', remaining_fraction: 1 }];
  assert.deepEqual(agyLimits({ command: { data: { groups: [{ name: 'Gemini Models', buckets }] } } }), [
    { group: 'Gemini', label: '5시간', left: 100, resets_ms: null }, { group: 'Gemini', label: '주간', left: 98, resets_ms: 1000 },
  ]);
  assert.deepEqual(agyLimits({}), []);
});

test('작업 보드는 닫지 않은 보고를 검토에, 하루 안에 닫은 것만 완료에 둔다', () => {
  const day = 86_400_000;
  const board = boardOf([
    task({ id: 'sent', state: 'pending' }), task({ id: 'claim', state: 'pending', kind: 'claim' }), task({ id: 'run' }),
    task({ id: 'old', state: 'done', last_ms: now - 5000 }), task({ id: 'failed', state: 'failed' }),
    task({ id: 'today', state: 'verified', closed: { ms: now - day } }), task({ id: 'past', state: 'released', closed: { ms: now - day - 1 } }),
  ], now);
  assert.deepEqual(Object.fromEntries(Object.entries(board).map(([key, list]) => [key, list.map(({ id }) => id)])),
    { pending: ['sent'], working: ['claim', 'run'], review: ['failed', 'old'], closed: ['today'] });
});

test('검사 배지는 통과 뒤에 새 커밋이 없을 때만 초록이다', () => {
  const light = (status, commit = 1) => suiteLight({ suite: { status, ms: 5 }, git: { commits: [{ ms: commit }] } })[0];
  assert.equal(suiteLight({ suite: null })[0], 'off');
  assert.deepEqual([light('pass'), light('pass', 6), light('fail'), light('timeout'), light('cancelled'), light('unfinished'), light('unknown')],
    ['green', 'yellow', 'red', 'red', 'yellow', 'yellow', 'yellow']);
  assert.equal(suiteLight({ suite: { status: 'pass', ms: 5 }, git: null })[0], 'green');
});

test('추가한 역할은 자기 자리를 얻고, 지은 이름이 화면에 쓰인다', () => {
  const settings = { roles: { dev1: { on: true, ai: 'codex' }, dev3: { prompt: 'dev', on: true, ai: 'claude' }, qa2: { prompt: 'qa', on: true, ai: 'agy' }, off: { prompt: 'dev', on: false, ai: 'agy' } } };
  const { members } = model({ terminals: [terminal('a', { name: 'repo-dev3-t52' }), terminal('b', { name: 'repo-qa2', status: 'working' })],
    feed: { ok: true, tasks: [], events: [], team: { settings, names: { dev1: 'API', dev3: '프론트', qa2: 'qa2', off: 'off' } } } });
  const of = (key) => members.find((m) => m.role.key === key);
  assert.deepEqual([of('dev3').address, of('dev3').name, of('dev3').role.prompt], ['a', '프론트', '.hc/prompts/dev.md']);
  assert.equal(of('qa2').state, 'TESTING');
  assert.equal(of('dev1').name, 'API');
  assert.equal(of('off'), undefined);
});

test('개발실은 몇 명이든 책상이 겹치지 않고, 풀스택 1·2·QA는 자기 열에 앉는다', () => {
  const zones = ['art', 'dev1', 'dev2', 'qa', 'dev3', 'qa', 'qa', 'qa', undefined, 'dev4', 'dev5', 'dev6', 'dev7', 'dev8'];
  for (let n = 0; n <= zones.length; n++) {
    const grid = devGrid(n), seats = assignDevSeats(zones.slice(0, n).map((zone) => ({ role: { zone } })), grid);
    assert.equal(new Set(seats).size, n);
    assert.ok(seats.every((k) => k >= 0 && k < grid.cols * grid.rows), `${n}명`);
    if (n >= 4) assert.deepEqual(seats.slice(1, 4).map((k) => k % grid.cols), [0, 1, 2]);
  }
  assert.deepEqual([devGrid(4), devGrid(7), devGrid(9)], [{ cols: 3, rows: 2 }, { cols: 4, rows: 2 }, { cols: 4, rows: 3 }]);
});

test('작업 배지: 닫힌 검토는 판정을, 증거 없는 확정은 증거가 없다고, 막힌 작업은 답변이 필요하다고 보여 준다', async (t) => {
  // ui-common.js 가 쓰는 앱 전용 모듈만 빈 것으로 바꿔 불러온다.
  const dir = mkdtempSync(join(tmpdir(), 'ahq-badge-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
  for (const file of ['ui-common.js', 'i18n.js']) copyFileSync(new URL(`../mods/agent-hq/${file}`, import.meta.url), join(dir, file));
  for (const [name, body] of [['gpui-kit', 'export const div = null;'], ['gpui-base', 'export const v_flex = null;']]) {
    mkdirSync(join(dir, 'node_modules', name), { recursive: true });
    writeFileSync(join(dir, 'node_modules', name, 'package.json'), '{"type":"module","exports":"./index.js"}');
    writeFileSync(join(dir, 'node_modules', name, 'index.js'), body);
  }
  const { STATE_ORDER, checkBadge, taskBadge } = await import(pathToFileURL(join(dir, 'ui-common.js')).href);
  assert.deepEqual([...STATE_ORDER].sort(), [...STATES].sort());
  const label = (state, verdict) => taskBadge({ state, report: { verdict } })[0];
  assert.deepEqual(['통과', '조건부', '불합격', null].map((v) => label('released', v)), ['검토 통과', '검토 조건부', '검토 불합격 · 닫음', '해제']);
  assert.deepEqual([label('done', '불합격'), label('blocked', null), label('verified', null)], ['검토 불합격', '답변 필요', '검증 완료']);
  const check = (status, verified = true) => checkBadge({ check: { status, verified } }).text;
  assert.deepEqual([check('NONE'), check('MANUAL'), check('PASS'), check('unknown', false)], ['검사 증거 없음', '수동 확인', '검증 PASS', '검사 기록 확인 불가']);
});

test('PM을 바꾸는 순서는 설정을 아직 커밋하지 않았을 때만 적용 단계를 넣는다', () => {
  assert.deepEqual(pmSwitchSteps(true).map((s) => s.slice(0, 2)), ['1.', '2.', '3.']);
  assert.match(pmSwitchSteps(true)[1], /적용/);
  assert.equal(pmSwitchSteps(false).length, 2); assert.match(pmSwitchSteps(false)[1], /^2\. 같은 터미널에서.*up\.mjs pm/);
});
