import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { buildTimeline, buildIncidents } from '../mods/agent-hq/ops-model.js';

const now = 2_000_000;
const DAY = 24 * 60 * 60_000;
const roles = JSON.parse(readFileSync(new URL('../mods/agent-hq/roles.json', import.meta.url), 'utf8'));
const worker = { id: 't2', address: 't2', name: '작업자', role: { color: '#123456' }, app: 'codex', state: 'IDLE', status: 'idle', since_ms: now - 120_000 };
const member = (fields = {}) => ({ ...worker, ...fields });
const task = (fields = {}) => ({ id: 'A', target: 't2', kind: 'task', sent_ms: 100, started_ms: null, state: 'working', nudges: 0, ...fields });
const incid = (fields = {}) => buildIncidents({ model: { members: [worker] }, terminals: [{ address: worker.address, state: 'live' }], timeline: [], usage: null, history: [], core: null, now, ...fields });
const by = (kind, fields) => incid(fields).filter((item) => item.kind === kind);
const failure = (fields = {}) => task({ state: 'failed', report_status: 'failed', report_ms: 500, ...fields });

test('타임라인은 기간의 구간을 자르고 실측 소요·병렬·재작업 수를 계산한다', () => {
  const records = [
    failure({ started_ms: 200 }),
    task({ id: 'B', target: 't3', sent_ms: 350, started_ms: 400, state: 'verified', report_ms: 650, report_status: 'done', closed_ms: 700, closed_type: 'verified' }),
    task({ id: 'C', sent_ms: 550, started_ms: 600, fix_of: 'A' }),
    task({ id: 'D', fix_of: 'C', sent_ms: 750, closed_ms: 800, closed_type: 'released', state: 'released' }),
    task({ id: 'legacy', target: '과거', report_ms: 700, report_status: 'done', state: 'done' }),
  ];
  const result = buildTimeline(records, { from: 150, to: 800, now: 900, members: [worker, { id: 't4', address: 't4', name: '다른 팀원' }] });
  const focus = result.rows.find(({ agent }) => agent === 't2');
  assert.equal(focus.name, '작업자');
  assert.equal(focus.color, '#123456');
  assert.deepEqual(focus.segments.map((s) => [s.task_id, s.kind, s.start_ms, s.end_ms, s.open]), [
    ['A', 'wait', 150, 200, false], ['A', 'work', 200, 500, false], ['A', 'error', 500, 550, false],
    ['C', 'wait', 550, 600, false], ['C', 'work', 600, 800, true],
  ]);
  assert.deepEqual(result.parallel, [{ start_ms: 400, end_ms: 500, count: 2 }, { start_ms: 600, end_ms: 650, count: 2 }]);
  assert.deepEqual([result.tasks.A.wait_ms, result.tasks.A.work_ms, result.tasks.A.total_ms, result.tasks.A.rework], [100, 300, 400, 2]);
  assert.equal(result.tasks.B.verify_ms, 50);
  assert.equal(result.tasks.C.rework, 2);
  assert.equal(result.tasks.legacy.work_ms, null);
  assert.equal(result.tasks.legacy.total_ms, 600);
  assert.equal(result.rows.find(({ agent }) => agent === 't4').segments.length, 0);
  assert.equal(result.rows.some(({ agent }) => agent === '과거'), false);
});

test('종료와 재작업이 없는 실패·차단 보고는 보고 시각에 점으로만 남는다', () => {
  const records = [failure({ target: 't4' }), failure({ id: 'blocked', target: 't4', report_status: 'blocked', report_ms: 550 })];
  const options = { from: 500, to: 600, now: 1000 };
  const { rows } = buildTimeline(records, options);
  assert.deepEqual(rows[0].segments, [
    { task_id: 'A', kind: 'error', start_ms: 500, end_ms: 500, open: false },
    { task_id: 'blocked', kind: 'error', start_ms: 550, end_ms: 550, open: false },
  ]);
  assert.deepEqual(buildTimeline(records, { ...options, from: 551 }).rows, []);
});

test('과거 터미널 행은 첫 suffix 역할의 이름과 색을 사용한다', () => {
  const expected = [
    ['old-art-codex', 'ART코덱스', '#EC4899'], ['old-codex', 'BE노예', '#22C55E'],
    ['old-agy', 'FE노예', '#3B82F6'], ['old-qa', 'QA노예', '#A855F7'],
    ['t4', 't4', '#654321'], ['current-codex', 'current-codex', '#123456'],
  ];
  const records = expected.map(([target]) => task({ id: target, target, started_ms: 200 }));
  const options = { now: 500, members: [member({ name: 'current-codex' })] };
  const config = { ...roles, fallback: { ...roles.fallback, color: '#654321' } };
  const rows = buildTimeline(records, { ...options, roles: config }).rows;
  const findRow = (target) => rows.find(({ agent }) => agent === target || (target === 'current-codex' && agent === 't2'));
  for (const [target, name, color] of expected) assert.deepEqual([findRow(target).name, findRow(target).color], [name, color]);
  assert.equal(findRow('old-art-codex').member_id, null);
  assert.equal(findRow('current-codex').member_id, 't2');
  const raw = buildTimeline(records, options).rows.find(({ agent }) => agent === 'old-codex');
  assert.deepEqual([raw.name, raw.color], ['old-codex', '#94A3B8']);
});

test('종료는 실제 종료 코드와 시그널을 구분하고 정상 종료는 열린 작업이 있을 때만 의심한다', () => {
  const ended = { address: 't2', state: 'finished', finished_ms: now - 100 };
  assert.equal(by('exited', { terminals: [{ ...ended, exit_code: 2 }] })[0].level, 'confirmed');
  assert.equal(by('exited', { terminals: [{ ...ended, signal: 'SIGTERM' }] })[0].level, 'confirmed');
  assert.equal(by('exited', { terminals: [{ ...ended, exit_code: 0 }], timeline: [task()] })[0].level, 'suspected');
  assert.deepEqual(by('exited', { terminals: [{ ...ended, exit_code: 0 }] }), []);
  assert.deepEqual(by('exited', { terminals: [ended], timeline: [task()] }), []);
});

test('코어 및 승인 장애는 실제 증거가 있을 때 확정하고 승인에는 열기만 권한다', () => {
  assert.equal(by('core', { core: 'unavailable' })[0].level, 'confirmed');
  assert.deepEqual(by('core', { core: 'main' }), []);
  const approval = by('approval', { model: { members: [member({ state: 'BLOCKED' })] } })[0];
  assert.equal(approval.level, 'confirmed');
  assert.deepEqual(approval.actions, ['open']);
  assert.equal(approval.recoverable, false);
});

test('제출 미확인과 시작 없는 3분 초과 경계를 구분하며 nudge는 2회 전에만 제공한다', () => {
  const pending = (fields) => ({ timeline: [task({ state: 'pending', ...fields })] });
  // 정상 전송의 짧은 PENDING(1분 이내)은 장애가 아니다.
  assert.deepEqual(by('no_start', pending({ pending_submit: true, sent_ms: now - 12_000 })), []);
  const confirmed = by('no_start', pending({ pending_submit: true, sent_ms: now - 60_001 }))[0];
  assert.equal(confirmed.level, 'confirmed');
  assert.ok(!confirmed.actions.includes('nudge'));
  assert.deepEqual(by('no_start', pending({ sent_ms: now - 180_000 })), []);
  assert.deepEqual(by('no_start', pending({ sent_ms: null })), []);
  const late = { sent_ms: now - 180_001, nudges: 1 };
  const suspected = by('no_start', pending(late))[0];
  assert.equal(suspected.level, 'suspected');
  assert.ok(suspected.actions.includes('nudge'));
  assert.ok(!by('no_start', pending({ ...late, nudges: 2 }))[0].actions.includes('nudge'));
});

test('직접 작업 예약은 미시작과 보고 누락 대상에서 제외한다', () => {
  const timeline = [
    task({ id: 'claim-pending', kind: 'claim', state: 'pending', pending_submit: true, sent_ms: now - 200_000 }),
    task({ id: 'claim-legacy', kind: 'claim', sent_ms: now - 200_000 }),
    task({ id: 'claim-started', kind: 'claim', sent_ms: now - 200_000, started_ms: now - 150_000 }),
  ];
  assert.deepEqual(incid({ timeline }).filter(({ kind }) => ['no_start', 'report_missing'].includes(kind)), []);
});

test('미시작 의심은 24시간 안에 전송된 작업의 살아 있는 비작업 팀원에게만 낸다', () => {
  const later = 20 * DAY;
  const ended = member({ id: 't3', address: 't3', name: '종료', state: 'OFFLINE' });
  const busy = member({ id: 't4', address: 't4', name: '작업 중', state: 'TESTING', status: 'working' });
  const unobserved = member({ id: 't5', address: 't5', name: '연결 없음' });
  const pending = (id, target, age, fields = {}) => task({ id, target, state: 'pending', sent_ms: later - age, ...fields });
  const timeline = [
    pending('boundary', 't2', DAY), pending('expired', 't2', DAY + 1),
    pending('automation-spec', 'retired-codex', 19 * DAY), pending('nonmember', 'outside', 200_000),
    pending('exited', 't3', 200_000), pending('busy', 't4', 200_000), pending('unobserved', 't5', 200_000),
    pending('explicit', 'outside', 200_000, { pending_submit: true }),
  ];
  const terminals = [{ address: 't2', state: 'live' }, { address: 't3', state: 'finished' }, { address: 't4', state: 'live' }, { address: 'outside', state: 'live' }];
  const found = by('no_start', { timeline, terminals, now: later, model: { members: [worker, ended, busy, unobserved] } });
  assert.deepEqual(found.map(({ task_id, level }) => [task_id, level]), [['boundary', 'suspected'], ['explicit', 'confirmed']]);
});

test('PENDING 미시작은 1분 초과·24시간 이내에만 내고 작업 중이면 의심으로 낮춘다', () => {
  const later = 20 * DAY;
  const pending = (age) => [task({ pending_submit: true, sent_ms: later - age })];
  assert.deepEqual(by('no_start', { now: later, timeline: pending(60_000) }), []);
  assert.equal(by('no_start', { now: later, timeline: pending(60_001) })[0].level, 'confirmed');
  assert.equal(by('no_start', { now: later, timeline: pending(DAY) })[0].level, 'confirmed');
  const [busy] = by('no_start', {
    now: later, timeline: pending(DAY), terminals: [{ address: 't2', state: 'live', status: 'working' }],
  });
  assert.equal(busy.level, 'suspected');
  assert.deepEqual(by('no_start', { now: later, timeline: pending(DAY + 1) }), []);
});

test('보고 누락은 idle 또는 done 2분과 시작 확인 여부로 구분한다', () => {
  const records = (fields) => [task({ sent_ms: now - 240_000, ...fields })];
  assert.equal(by('report_missing', { timeline: records({ started_ms: now - 125_000 }) })[0].level, 'confirmed');
  assert.equal(by('report_missing', { timeline: records({ started_ms: null }) })[0].level, 'suspected');
  assert.deepEqual(by('report_missing', { timeline: records({ started_ms: now - 120_000 + 1 }) }), []);
  assert.deepEqual(by('report_missing', { timeline: records({}), model: { members: [member({ since_ms: null })] } }), []);
  const named = by('report_missing', {
    timeline: records({ target: 'repo-codex', started_ms: now - 125_000 }),
    terminals: [{ address: 't2', name: 'repo-codex', state: 'live', status: 'idle', status_ms: now - 120_000 }],
  })[0];
  assert.equal(named.address, 't2');
  assert.equal(named.level, 'confirmed');
});

test('보고 누락은 현재 살아 있는 팀원의 상태 증거가 있어야 한다', () => {
  const timeline = [task({ sent_ms: now - 200_000, started_ms: now - 150_000 })];
  assert.deepEqual(by('report_missing', { timeline, terminals: [{ address: 't2', state: 'finished', status: 'idle' }] }), []);
  assert.deepEqual(by('report_missing', { timeline, terminals: [] }), []);
  const [incident] = by('report_missing', { timeline, terminals: [{ address: 't2', state: 'live', status: 'done', status_ms: now - 120_000 }] });
  assert.equal(incident.level, 'confirmed');
});

test('한도 수치 100과 명시 도달은 확정하고 최근 네트워크 오류는 의심한다', () => {
  const usage = (tool) => ({ tools: [{ key: 'codex', updated_ms: now, ...tool }] });
  assert.equal(by('limit', { usage: usage({ limits: [{ used_percent: 100 }] }) })[0].level, 'confirmed');
  assert.equal(by('limit', { usage: usage({ limit_reached: true }) })[0].level, 'confirmed');
  assert.deepEqual(by('limit', { usage: usage({ limits: [{ used_percent: 99.99 }] }) }), []);
  assert.equal(by('network', { usage: usage({ recent_errors: [{ kind: 'network', ms: now - 1 }] }) })[0].level, 'suspected');
  assert.deepEqual(by('network', { usage: usage({ recent_errors: [{ kind: 'network', ms: now - 1_800_001 }] }) }), []);
  assert.deepEqual(by('limit', { usage: usage({ key: 'agy', limit_reached: true }) }), []);
});

test('Antigravity 네트워크 장애만 전역 로그 기준임을 표시한다', () => {
  const recent_errors = [{ kind: 'network', ms: now - 1 }];
  const [agy] = by('network', {
    model: { members: [member({ app: 'antigravity' })] }, usage: { tools: [{ key: 'agy', recent_errors }] },
  });
  assert.equal(agy.level, 'suspected');
  assert.match(agy.cause, /전역 로그 기준/);
  const [codex] = by('network', { usage: { tools: [{ key: 'codex', recent_errors }] } });
  assert.doesNotMatch(codex.cause, /전역 로그 기준/);
});

test('작업이 연결된 장애는 종료 장애를 제외하고 재시작을 제공하지 않는다', () => {
  const timeline = [task({ pending_submit: true, sent_ms: now - 240_000, started_ms: now - 180_000 })];
  const usage = { tools: [{ key: 'codex', limit_reached: true }] };
  for (const kind of ['report_missing', 'no_start', 'limit']) {
    const [incident] = by(kind, { timeline, usage });
    assert.equal(incident.task_id, 'A');
    assert.ok(!incident.actions.includes('restart'), kind);
  }
  const [ended] = by('exited', { timeline, terminals: [{ address: 't2', state: 'finished', exit_code: 1 }] });
  assert.ok(ended.actions.includes('restart'));
  assert.ok(by('limit', { usage })[0].actions.includes('restart'));
  assert.ok(!by('limit', { usage, model: { members: [member({ state: 'WORKING', status: 'working' })] } })[0].actions.includes('restart'));
});

test('반복 실패는 같은 뿌리 보고 2건 또는 재작업 3회에 발생하고 이력을 반영한다', () => {
  const a = failure();
  const b = failure({ id: 'B', fix_of: 'A', sent_ms: 600, report_ms: 700, report_status: 'blocked' });
  assert.deepEqual(by('repeat_fail', { timeline: [a] }), []);
  const item = by('repeat_fail', { timeline: [a, b] })[0];
  assert.equal(item.level, 'confirmed');
  assert.equal(item.task_id, 'B');
  assert.ok(item.actions.includes('retry'));
  const history = [
    { key: item.key, action: 'retry', ms: 800, ok: false },
    { key: item.key, action: 'record', state: 'resolved', ms: 900, ok: true },
    { key: item.key, action: 'recheck', ms: 910, ok: true },
  ];
  const checked = by('repeat_fail', { timeline: [a, b], history })[0];
  assert.equal(checked.attempts, 1);
  assert.equal(checked.last_ok_ms, 900);
  const c = task({ id: 'C', fix_of: 'B', sent_ms: 750, started_ms: 800 });
  assert.ok(!by('repeat_fail', { timeline: [a, b, c] })[0].actions.includes('retry'));
  const records = [
    ...[a, b, c].map((r) => ({ ...r, state: 'done', report_status: 'done' })),
    failure({ id: 'D', fix_of: 'C', sent_ms: 850, report_ms: 950 }),
  ];
  const max = by('repeat_fail', { timeline: records })[0];
  assert.equal(max.level, 'confirmed');
  assert.ok(!max.actions.includes('retry'));
});

test('같은 계열에 열린 작업이 없고 마지막 작업이 종료되면 반복 실패를 해소한다', () => {
  const a = failure();
  const b = failure({ id: 'B', fix_of: 'A', sent_ms: 600, report_ms: 700 });
  const c = task({ id: 'C', fix_of: 'B', sent_ms: 800, attempt: 2 });
  assert.equal(by('repeat_fail', { timeline: [a, b] }).length, 1);
  for (const fields of [
    { state: 'done', report_status: 'done' },
    { state: 'verified', closed_type: 'verified' },
    { state: 'released', closed_type: 'released', report_status: 'failed' },
  ]) {
    const latest = { ...c, ...fields };
    assert.deepEqual(by('repeat_fail', { timeline: [a, b, latest] }), [], latest.state);
    const open = task({ id: 'open-sibling', fix_of: 'A', sent_ms: 750, attempt: 1 });
    assert.equal(by('repeat_fail', { timeline: [a, b, latest, open] }).length, 1);
  }
});

test('장시간 작업은 30분을 넘긴 경우만 의심하며 재시작을 제공하지 않는다', () => {
  const timeline = [task({ sent_ms: 100, started_ms: 150 })];
  const working = (since_ms) => ({ timeline, model: { members: [member({ state: 'WORKING', status: 'working', since_ms })] } });
  assert.deepEqual(by('stalled', working(now - 1_800_000)), []);
  const item = by('stalled', working(now - 1_800_001))[0];
  assert.equal(item.level, 'suspected');
  assert.ok(!item.actions.includes('restart'));
  assert.deepEqual(by('stalled', working(null)), []);
  assert.deepEqual(by('stalled', { ...working(now - 1_800_001), timeline: [] }), []);
});

test('터미널 이름으로 남은 옛 기록은 같은 역할의 현재 팀원 한 명과 같은 행이다', () => {
  const be = { id: 't3g', address: 't3g', name: 'BE노예', role: { key: 'backend', color: '#22C55E' } };
  const records = [task({ id: 'new', target: 't3g', started_ms: 200 }), task({ id: 'old', target: 'proj-codex', started_ms: 210 })];
  const rows = buildTimeline(records, { now: 500, members: [be], roles }).rows;
  const backend = rows.filter(({ name }) => name === 'BE노예');
  assert.equal(backend.length, 1);
  assert.deepEqual(backend[0].segments.map(({ task_id }) => task_id).sort(), ['new', 'new', 'old', 'old']);
  // 같은 역할 팀원이 둘이면 합치지 않는다(어느 쪽인지 모름).
  const two = buildTimeline(records, { now: 500, members: [be, { ...be, id: 't9', address: 't9' }], roles }).rows;
  assert.ok(two.some(({ agent }) => agent === 'proj-codex'));
});
