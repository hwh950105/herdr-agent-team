export const STATES = ['OFFLINE', 'ERROR', 'BLOCKED', 'COMMUNICATING', 'TESTING', 'WORKING', 'WAITING', 'COMPLETED', 'IDLE'];
export const UNSUPPORTED = ['THINKING 상태', '토큰 사용량·한도', '모델명', '테스트 로그 상세'];

const TEN_MINUTES = 600_000;
const ONE_MINUTE = 60_000;
const isOpen = (task) => task?.state === 'working' || task?.state === 'pending';
const isRecent = (ms, now, window) => Number.isFinite(ms) && ms <= now && now - ms <= window;
const terminalCwd = (terminal) => terminal?.foreground?.cwd || terminal?.cwd || null;
const terminalApp = (terminal) => terminal?.app ?? terminal?.report?.app ?? null;

function selectTeam(terminals, spaceId, now) {
  const children = new Map();
  for (const terminal of terminals) {
    if (terminal.parent == null || terminal.parent === terminal.address) continue;
    if (!children.has(terminal.parent)) children.set(terminal.parent, []);
    children.get(terminal.parent).push(terminal);
  }
  const candidates = terminals.filter((terminal) =>
    spaceId != null && terminal.labels?.['herdr.space'] === spaceId && terminal.state === 'live' && terminal.status);
  const liveChildren = (terminal) => children.get(terminal.address)?.filter((child) => child.state === 'live').length ?? 0;
  const lead = candidates.sort((a, b) => liveChildren(b) - liveChildren(a) || (b.status_ms ?? 0) - (a.status_ms ?? 0))[0];
  if (!lead) return { lead: null, team: candidates };
  const team = (children.get(lead.address) ?? []).filter((child) =>
    child.state === 'live' || isRecent(child.finished_ms ?? child.status_ms, now, TEN_MINUTES));
  return { lead, team: [lead, ...team] };
}

function roleMatches(role, terminal, lead) {
  const match = role.match;
  return Boolean(match && (
    (match.lead === true && terminal === lead) ||
    (match.suffix && terminal.name?.endsWith(match.suffix)) ||
    (match.app && match.app === terminalApp(terminal)) ||
    // agent:false = 에이전트 상태를 보고하지 않는 터미널(hc run --bg로 띄운 서버·watch 등)
    (match.agent === false && terminal !== lead && terminal.status == null && !terminalApp(terminal))
  ));
}

function memberState(terminal, role, task, waiting, communicating, now) {
  if (!terminal) return 'OFFLINE';
  if (terminal.state !== 'live') return terminal.exit_code === 0 ? 'OFFLINE' : 'ERROR';

  const { status } = terminal;
  const report = task?.report;
  const recentReport = status !== 'working' && isRecent(report?.ms, now, TEN_MINUTES);
  if (recentReport && report.status === 'failed') return 'ERROR';
  if (status === 'blocked' || (recentReport && report.status === 'blocked')) return 'BLOCKED';
  if (communicating) return 'COMMUNICATING';
  if (status === 'working') {
    const testing = (isOpen(task) && task.browser === true) ||
      /pytest|vitest|jest|playwright/i.test(terminal.foreground?.name ?? '') || role.zone === 'qa';
    return testing ? 'TESTING' : 'WORKING';
  }
  if (waiting) return 'WAITING';
  // 완료 표시는 1분만, 그 뒤엔 휴식(IDLE). 이미 1초마다 다시 그리므로 추가 비용 없음.
  if ((status === 'done' && isRecent(terminal.status_ms, now, ONE_MINUTE)) ||
    (['done', 'verified'].includes(task?.state) && isRecent(task.last_ms, now, ONE_MINUTE))) {
    return 'COMPLETED';
  }
  return 'IDLE';
}

export function buildModel({ terminals, spaces, activeSpace, roles, feed, now }) {
  const ok = feed?.ok !== false;
  const error = ok ? null : feed.error;
  const tasks = (ok ? feed?.tasks : null) ?? [];
  const events = (ok ? feed?.events : null) ?? [];
  const active = activeSpace == null ? spaces.find((space) => space.active) : spaces.find((space) => space.id === activeSpace);
  const { lead, team } = selectTeam(terminals, activeSpace ?? active?.id, now);
  const dir = terminalCwd(lead);

  const currentTasks = new Map();
  const taskRecords = tasks.concat(ok ? feed?.open_tasks ?? [] : []);
  const openTasks = taskRecords.filter(isOpen);
  const openCounts = new Map();
  for (const task of taskRecords) {
    const current = currentTasks.get(task.target);
    if (!current || task.last_ms > current.last_ms) currentTasks.set(task.target, task);
  }
  for (const task of openTasks) openCounts.set(task.target, (openCounts.get(task.target) ?? 0) + 1);

  const communicating = new Set();
  for (const event of events) {
    if (isRecent(event.ms, now, 20_000)) {
      communicating.add(event.from);
      communicating.add(event.to);
    }
  }

  function member(terminal, role) {
    const address = terminal?.address ?? null;
    const isLead = terminal != null && terminal === lead;
    const task = terminal ? currentTasks.get(address) ?? null : null;
    const count = isLead ? openTasks.length : (openCounts.get(address) ?? 0);
    const waiting = isLead ? count > 0 : isOpen(task);
    return {
      id: address ?? `seat:${role.key}`,
      address,
      role,
      lead: isLead,
      name: role.name || terminal?.name || role.agent, // roles.json의 고정 이름 우선(프로젝트 접두사 숨김)
      state: memberState(terminal, role, task, waiting, communicating.has(address), now),
      status: terminal?.status ?? null,
      since_ms: terminal?.status_ms ?? null,
      uptime_ms: terminal?.created_ms == null ? null : now - terminal.created_ms,
      app: terminalApp(terminal),
      program: terminal?.program?.name ?? null,
      msg: terminal?.report?.msg ?? null,
      cwd: terminalCwd(terminal),
      task,
      open_tasks: terminal ? count : 0,
    };
  }

  const byRole = new Map(roles.roles.concat(roles.fallback).map((role) => [role, []]));
  for (const terminal of team.sort((a, b) => a.address.localeCompare(b.address))) {
    const role = roles.roles.find((candidate) => roleMatches(candidate, terminal, lead)) ?? roles.fallback;
    byRole.get(role).push(member(terminal, role));
  }
  const members = [];
  for (const [role, occupants] of byRole) {
    if (occupants.length) members.push(...occupants);
    else if (role.seat) members.push(member(null, role));
  }

  const membersByAddress = new Map(members.filter(({ address }) => address != null).map((m) => [m.address, m]));
  const links = events.filter(({ from, to, ms }) => membersByAddress.has(from) && membersByAddress.has(to) && isRecent(ms, now, 60_000))
    .sort((a, b) => b.ms - a.ms).slice(0, 8)
    .map(({ from, to, type, id, ms, text }) => ({ from, to, type, id, ms, text }));

  const counts = { total: members.filter((m) => m.role?.zone !== 'server').length };
  for (const state of STATES) counts[state] = 0;
  const alerts = [];
  for (const m of members) {
    if (m.role?.zone !== 'server') counts[m.state]++; // 서버는 팀원 인원·상태 집계에서 뺀다(오류 알림은 남김)
    if (m.state === 'ERROR') alerts.push({ level: 'error', text: `${m.name}(${m.id})에서 오류가 발생했습니다.`, member: m.id });
    if (m.state === 'BLOCKED') alerts.push({ level: 'warn', text: `${m.name}(${m.id})의 작업이 막혔습니다.`, member: m.id });
  }
  if (!ok) alerts.push({ level: 'error', text: error, member: null });
  for (const task of openTasks) {
    const m = membersByAddress.get(task.target);
    if (m?.status === 'idle' && now - task.sent_ms >= 300_000) {
      alerts.push({ level: 'warn', text: `${m.name}(${m.id})의 ${task.id} 작업 보고를 확인해 주세요.`, member: m.id });
    }
  }

  return {
    ok, error, now,
    project: dir ? { name: dir.replace(/[/\\]+$/, '').split(/[/\\]/).pop() || dir, dir } : null,
    space: active ? { id: active.id, name: active.name } : null,
    git: (ok ? feed?.git : null) ?? null,
    members, tasks, events, links, counts, alerts, unsupported: UNSUPPORTED,
  };
}
