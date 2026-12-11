const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const MAX_REWORK = 3;
const FALLBACK_COLOR = '#94A3B8';
const FINISH_FAILURE = new Set(['failed', 'blocked']);
const OPEN_STATES = new Set(['pending', 'working']);
const RECOVERY_ACTIONS = new Set(['nudge', 'retry', 'restart', 'report_pm']);
const APP_KEY = { 'claude-code': 'claude', codex: 'codex', antigravity: 'agy' };

const time = (value) => Number.isFinite(value) ? value : null;
const isOpen = (record) => OPEN_STATES.has(record?.state);
const isWorking = (member, status) => status === 'working' || ['WORKING', 'TESTING'].includes(member?.state);
const hasReport = (record) => time(record?.report_ms) !== null || record?.report_status != null;
const duration = (start, end) => start !== null && end !== null && end >= start ? end - start : null;

function groupTasks(records) {
  const byId = new Map(records.map((record) => [record.id, record]));
  const roots = new Map();
  const children = new Map();
  const groups = new Map();
  for (const record of records) {
    const seen = new Set();
    let root = record.id;
    while (byId.get(root)?.fix_of && !seen.has(root) && !roots.has(root)) {
      seen.add(root);
      root = byId.get(root).fix_of;
    }
    if (seen.has(root)) {
      const path = [...seen];
      root = path.slice(path.indexOf(root)).sort()[0]; // 순환에 들어 있는 작업으로 뿌리를 고정한다.
    }
    root = roots.get(root) ?? root;
    for (const id of seen) roots.set(id, root);
    roots.set(record.id, root);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(record);
    if (record.fix_of) {
      if (!children.has(record.fix_of)) children.set(record.fix_of, []);
      children.get(record.fix_of).push(record);
    }
  }
  return { groups, children };
}

function overlappingWork(rows) {
  const changes = new Map();
  for (const { segments } of rows) {
    for (const segment of segments) {
      if (segment.kind !== 'work') continue;
      changes.set(segment.start_ms, (changes.get(segment.start_ms) ?? 0) + 1);
      changes.set(segment.end_ms, (changes.get(segment.end_ms) ?? 0) - 1);
    }
  }
  const parallel = [];
  let count = 0;
  let start = null;
  for (const [end, delta] of [...changes].sort(([a], [b]) => a - b)) {
    if (start !== null && end > start && count >= 2) {
      const last = parallel.at(-1);
      if (last?.end_ms === start && last.count === count) last.end_ms = end;
      else parallel.push({ start_ms: start, end_ms: end, count });
    }
    start = end;
    count += delta;
  }
  return parallel;
}

export function buildTimeline(records, { now, from, to, members = [], roles }) {
  const startOfPeriod = time(from) ?? -Infinity;
  const endOfPeriod = time(to) ?? now;
  const { groups, children } = groupTasks(records);
  const rows = new Map();
  const byName = new Map();
  const byRole = new Map(); // 역할 key → 그 역할의 현재 팀원 행(한 명일 때만 합친다)
  for (const member of members) {
    const agent = member.address ?? member.id ?? member.name;
    if (!agent) continue;
    rows.set(agent, { agent, member_id: member.id ?? null, name: member.name ?? agent, color: member.role?.color ?? FALLBACK_COLOR, segments: [] });
    if (member.name && !byName.has(member.name)) byName.set(member.name, agent);
    const key = member.role?.key;
    if (key) byRole.set(key, byRole.has(key) ? null : agent);
  }
  const tasks = [];
  for (const family of groups.values()) {
    const rework = family.filter((record) => record.fix_of).length;
    for (const record of family) {
      const { id, target, report_status, closed_type } = record;
      const sent = time(record.sent_ms);
      const started = time(record.started_ms);
      const reported = time(record.report_ms);
      const closed = time(record.closed_ms);
      const workEnd = reported ?? now;
      const verified = report_status === 'done' && closed_type === 'verified';
      const segments = [];
      const add = (kind, start, end, open = false) => {
        if (start === null || end === null) return;
        const start_ms = Math.max(start, startOfPeriod);
        const end_ms = Math.min(end, endOfPeriod);
        const point = kind === 'error' && start === end && start >= startOfPeriod && start <= endOfPeriod;
        if (end_ms > start_ms || point) segments.push({ task_id: id, kind, start_ms, end_ms, open });
      };
      if (started !== null) {
        add('wait', sent, started);
        add('work', started, workEnd, reported === null);
      }
      if (verified) add('verify', reported, closed);
      if (reported !== null && FINISH_FAILURE.has(report_status)) {
        const next = (children.get(id) ?? []).map((r) => time(r.sent_ms));
        const endings = [...next, closed].filter((end) => end !== null && end >= reported);
        add('error', reported, endings.length ? Math.min(...endings) : reported);
      }
      if (target && segments.length) {
        const agent = rows.has(target) ? target : byName.get(target) ?? target;
        let row = agent;
        if (!rows.has(row)) {
          const role = roles?.roles?.find(({ match }) => match?.suffix && agent.endsWith(match.suffix));
          // 터미널 이름으로 남은 옛 기록: 같은 역할의 현재 팀원이 한 명이면 그 행에 합친다(주소·이름 두 줄 방지).
          const same = role ? byRole.get(role.key) : null;
          if (same) row = same;
          else rows.set(row, { agent, member_id: null, name: role?.name || agent, color: role?.color ?? roles?.fallback?.color ?? FALLBACK_COLOR, segments: [] });
        }
        rows.get(row).segments.push(...segments);
      }
      tasks.push([id, {
        ...record, wait_ms: duration(sent, started), work_ms: duration(started, workEnd),
        verify_ms: verified ? duration(reported, closed) : null,
        total_ms: duration(sent, closed ?? reported ?? now), rework,
      }]);
    }
  }
  const ordered = [...rows.values()];
  for (const row of ordered) row.segments.sort((a, b) => a.start_ms - b.start_ms || a.end_ms - b.end_ms);
  return { rows: ordered, parallel: overlappingWork(ordered), tasks: Object.fromEntries(tasks) };
}

export function buildIncidents({ model, terminals = [], timeline = [], usage, history = [], core, now }) {
  const result = [];
  const members = new Map((model?.members ?? []).filter((m) => m.address).map((m) => [m.address, m]));
  const liveData = new Map(terminals.map((terminal) => [terminal.address, terminal]));
  const aliases = new Map();
  for (const member of members.values()) {
    for (const name of new Set([member.name, liveData.get(member.address)?.name])) {
      if (!name) continue;
      aliases.set(name, aliases.has(name) ? null : member);
    }
  }
  const targetMember = (target) => members.get(target) ?? aliases.get(target);
  const open = new Map();
  const historyByKey = new Map();
  const { groups } = groupTasks(timeline);
  const families = new Map();
  for (const family of groups.values()) {
    const latest = family.reduce((a, b) => (b.attempt ?? 0) > (a.attempt ?? 0) ||
      ((b.attempt ?? 0) === (a.attempt ?? 0) && (b.sent_ms ?? 0) >= (a.sent_ms ?? 0)) ? b : a);
    const failures = family.filter((record) => FINISH_FAILURE.has(record.report_status));
    const rework = Math.max(family.filter((record) => record.fix_of).length, ...family.map((record) => time(record.attempt) ?? 0));
    const fact = { latest, failures, rework, hasOpen: family.some(isOpen) };
    for (const record of family) families.set(record.id, fact);
  }
  for (const task of timeline) {
    if (!isOpen(task)) continue;
    const target = targetMember(task.target)?.address ?? task.target;
    if (!open.has(target)) open.set(target, []);
    open.get(target).push(task);
  }
  for (const entry of history) {
    if (!entry?.key) continue;
    const fact = historyByKey.get(entry.key) ?? { attempts: 0, last_ok_ms: null };
    if (RECOVERY_ACTIONS.has(entry.action)) fact.attempts++;
    if (entry.action === 'record' && entry.state === 'resolved' && entry.ok === true && time(entry.ms) !== null) {
      fact.last_ok_ms = fact.last_ok_ms === null ? entry.ms : Math.max(fact.last_ok_ms, entry.ms);
    }
    historyByKey.set(entry.key, fact);
  }

  function add(kind, level, member, record, since, cause) {
    const address = member?.address ?? record?.target ?? null;
    const task_id = record?.id ?? null;
    const key = [kind, address ?? '-', task_id ?? '-'].join(':');
    const actions = kind === 'approval' ? ['open'] : ['open', 'recheck'];
    if (kind !== 'approval') {
      if ((kind === 'report_missing' || (kind === 'no_start' && level === 'suspected')) &&
          time(record?.nudges) !== null && record.nudges < 2 && !hasReport(record)) actions.push('nudge');
      const family = families.get(task_id);
      if (family && family.latest.id === task_id && FINISH_FAILURE.has(record.report_status) &&
          family.rework < MAX_REWORK && !family.hasOpen) actions.push('retry');
      const status = liveData.get(address)?.status ?? member?.status;
      if (address && (kind === 'exited' || (task_id === null && !isWorking(member, status) && (status != null || member?.state != null)))) actions.push('restart');
      if (address && member && !member.lead) actions.push('report_pm');
    }
    result.push({
      key, kind, level, member_id: member?.id ?? null, address, name: member?.name ?? address ?? (kind === 'core' ? 'Herdr Core' : '대상 미상'),
      task_id, since_ms: time(since) ?? now, cause, recoverable: actions.some((action) => ['nudge', 'retry', 'restart'].includes(action)),
      actions, ...(historyByKey.get(key) ?? { attempts: 0, last_ok_ms: null }),
      log: address ? 'hc read ' + address + ' --lines 100' : '',
    });
  }

  if (core === 'unavailable') add('core', 'confirmed', null, null, now, 'Herdr Core 레이아웃이 unavailable입니다.');
  for (const member of members.values()) {
    const terminal = liveData.get(member.address);
    const tasks = open.get(member.address) ?? [];
    const task = tasks.find((r) => r.id === member.task?.id) ??
      tasks.reduce((a, b) => !a || (b.sent_ms ?? 0) > (a.sent_ms ?? 0) ? b : a, null);
    const stateSince = time(terminal?.status_ms) ?? time(member.since_ms);
    const status = terminal?.status ?? member.status;
    if (typeof terminal?.state === 'string' && terminal.state !== 'live') {
      const code = time(terminal.exit_code);
      const signal = typeof terminal.signal === 'string' ? terminal.signal.length > 0 : Number.isFinite(terminal.signal) && terminal.signal !== 0;
      const since = time(terminal.finished_ms) ?? stateSince;
      if ((code !== null && code !== 0) || signal) {
        add('exited', 'confirmed', member, task, since, '터미널이 비정상 종료했습니다. 코드 ' + (code ?? '기록 없음') + ', 신호 ' + (signal ? terminal.signal : '없음') + '.');
      } else if (code === 0 && task) add('exited', 'suspected', member, task, since, '종료 코드 0이고 열린 작업이 남아 있습니다.');
    }
    if (member.state === 'BLOCKED') add('approval', 'confirmed', member, member.task ?? task, stateSince, '팀원 상태가 BLOCKED입니다.');
    if (member.state === 'WORKING' && stateSince !== null && now - stateSince > 30 * MINUTE && task && !hasReport(task)) {
      add('stalled', 'suspected', member, task, stateSince, 'WORKING 상태가 ' + Math.floor((now - stateSince) / MINUTE) + '분 동안 유지됐고 작업 보고가 없습니다.');
    }
    if (terminal?.state === 'live' && ['idle', 'done'].includes(status) && stateSince !== null) {
      for (const record of tasks) {
        const start = time(record.started_ms);
        const assigned = start ?? time(record.sent_ms);
        if (record.kind !== 'task' || record.state !== 'working' || hasReport(record) || assigned === null) continue;
        const since = Math.max(stateSince, assigned);
        if (now - since >= 2 * MINUTE) {
          add('report_missing', start === null ? 'suspected' : 'confirmed', member, record, since, status + ' 상태가 ' + Math.floor((now - since) / MINUTE) + '분 이어졌고 보고가 없습니다.');
        }
      }
    }
    const app = member.app ?? terminal?.app ?? terminal?.report?.app;
    const tool = (usage?.tools ?? []).find((entry) => Object.hasOwn(APP_KEY, app) && entry.key === APP_KEY[app]);
    if (tool) {
      const limit = tool.limits?.find((entry) => Number.isFinite(entry.used_percent) && entry.used_percent >= 100);
      if (tool.limit_reached === true || limit) {
        add('limit', 'confirmed', member, task, tool.updated_ms, limit ? '기록된 한도 사용률이 ' + limit.used_percent + '%입니다.' : '도구 로그에 한도 도달이 기록됐습니다.');
      }
      const network = tool.recent_errors?.filter((error) => error.kind === 'network' && time(error.ms) !== null && error.ms <= now && now - error.ms <= 30 * MINUTE)
        .sort((a, b) => b.ms - a.ms)[0];
      if (network) {
        const cause = tool.key === 'agy' ? '최근 30분에 네트워크 오류가 기록됐습니다(전역 로그 기준).' : '최근 30분 도구 로그에 네트워크 오류가 있습니다.';
        add('network', 'suspected', member, task, network.ms, cause);
      }
    }
  }
  for (const task of timeline) {
    if (task.kind !== 'task' || !isOpen(task)) continue;
    const sent = time(task.sent_ms);
    if (sent === null) continue;
    const age = now - sent;
    if (age <= MINUTE || age > DAY) continue;
    const member = targetMember(task.target);
    const terminal = liveData.get(member?.address ?? task.target);
    const status = terminal?.status ?? member?.status;
    const working = isWorking(member, status);
    if (task.pending_submit === true) {
      const cause = working ? '대상이 작업 중이며 작업 기록에 PENDING=1이 남아 있습니다.' : '작업 기록에 PENDING=1이 1분 넘게 남아 있습니다.';
      add('no_start', working ? 'suspected' : 'confirmed', member, task, sent, cause);
      continue;
    }
    if (member && terminal?.state === 'live' && (status != null || member.state != null) && !working &&
        time(task.started_ms) === null && age > 3 * MINUTE && !hasReport(task)) {
      add('no_start', 'suspected', member, task, sent, '전송 후 ' + Math.floor(age / MINUTE) + '분이 지났고 시작 기록이 없습니다.');
    }
  }
  for (const { latest, failures, rework, hasOpen } of new Set(families.values())) {
    if (failures.length < 2 && rework < MAX_REWORK) continue;
    if (!hasOpen && (latest.report_status === 'done' || ['verified', 'released'].includes(latest.closed_type ?? latest.state))) continue;
    add('repeat_fail', 'confirmed', targetMember(latest.target), latest, time(latest.report_ms) ?? time(latest.sent_ms),
      '같은 작업 계열에 실패·차단 보고 ' + failures.length + '건, 재작업 ' + rework + '회가 기록됐습니다.');
  }
  return result;
}
