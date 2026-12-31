import { tr } from './i18n.js';
export const STATES = ['OFFLINE', 'ERROR', 'BLOCKED', 'ASKING', 'COMMUNICATING', 'TESTING', 'WORKING', 'WAITING', 'COMPLETED', 'IDLE'];
export const UNSUPPORTED = ['THINKING 상태', '누적 사용량·청구액', 'Antigravity 사용량', '테스트 로그 상세'];

const TEN_MINUTES = 600_000;
const THIRTY_MINUTES = 1_800_000;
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
  const name = terminal.name?.replace(/-t[0-9][0-9a-z]*(-\d+)?$/, ''); // 이름이 겹칠 때 up.mjs가 붙이는 '-<PM 주소>'(team.mjs roleOf와 같은 규칙)
  return Boolean(match && (
    (match.lead === true && terminal === lead) ||
    (match.suffix && name?.endsWith(match.suffix)) ||
    (match.app && match.app === terminalApp(terminal)) ||
    // agent:false = 에이전트 상태를 보고하지 않는 터미널(hc run --bg로 띄운 서버·watch 등)
    (match.agent === false && terminal !== lead && terminal.status == null && !terminalApp(terminal))
  ));
}

/** 관측한 모델이 없으면 실행 인자로 대신하고, 그것도 없으면 null(미확인). */
function memberModel(terminal, session, configured) {
  const argv = terminal?.foreground?.argv ?? [];
  const launched = argv[argv.indexOf('--model') + 1];
  const [name, source] = session?.model ? [session.model, session.source]
    : argv.includes('--model') && launched ? [launched, 'launch'] : [null, null];
  // 로그의 표시 이름은 모델 ID와 형식이 달라 비교하지 않는다. 설정은 'opus' 같은 별칭이거나 날짜가 빠진 ID일 수 있다.
  const wanted = configured?.toLowerCase().replace(/\[.*\]$/, '');
  const actual = name?.toLowerCase().replace(/\[.*\]$/, '');
  const mismatch = Boolean(wanted && actual && source !== 'log' &&
    actual !== wanted && !actual.startsWith(`${wanted}-`) && !actual.split('-').includes(wanted));
  return { name, source, configured: configured ?? null, mismatch };
}

/** 이 터미널을 띄울 때 고른 모델과 생각 깊이(고르지 않았으면 null). 실행 인자에서 AI를 찾지 못하면 null(모름). 기준은 .hc/up.mjs launchProblem과 같다. */
function launchOf(terminal) {
  const argv = terminal?.foreground?.argv ?? [];
  const program = /(?:^|[\\/])(?:node|bun|sh|bash|zsh|cmd)(?:\.exe)?$/i.test(argv[0] ?? '') ? argv[1] : argv[0];   // npm으로 설치한 CLI는 node가 앞에 온다
  if (!/(?:^|[\\/])(?:claude|codex|agy)(?:\.(?:exe|cmd|bat|js))?$/i.test(program ?? '')) return null;
  const valueOf = (flag) => { const i = argv.indexOf(flag); return i < 0 ? null : argv[i + 1] ?? null; };
  return { model: valueOf('--model'), effort: valueOf('--effort') ?? argv.map((a) => a.match(/^model_reasoning_effort="?([^"]*)"?$/)?.[1]).find(Boolean) ?? null };
}

function memberState(terminal, role, task, waiting, communicating, now) {
  if (!terminal) return 'OFFLINE';
  if (terminal.state !== 'live') return terminal.exit_code === 0 ? 'OFFLINE' : 'ERROR';

  const { status } = terminal;
  const report = task?.report;
  if (status === 'error') return 'ERROR'; // CLI가 알린 오류(로그인·지역 제한·한도 등)
  const recentReport = status !== 'working' && !task?.closed && isRecent(report?.ms, now, TEN_MINUTES);
  if (recentReport && report.status === 'failed') return 'ERROR';
  if (status === 'blocked') return 'BLOCKED'; // 화면의 권한·신뢰 창
  if (recentReport && report.status === 'blocked') return 'ASKING'; // 보고로 답을 기다린다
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

const EXTRA_COLORS = ['#14B8A6', '#F97316', '#84CC16', '#6366F1', '#EAB308', '#F472B6', '#0EA5E9', '#D946EF'];
/** roles.json의 역할에 프로젝트가 지은 이름과 추가한 역할(.hc/team.json)을 얹는다. */
export function withTeamRoles(roles, team) {
  const names = team?.names ?? {}, known = new Set(roles.roles.map((r) => r.key));
  const renamed = roles.roles.map((r) => (Object.hasOwn(names, r.key) ? { ...r, name: names[r.key], label: names[r.key] } : r));
  const extra = Object.entries(team?.settings?.roles ?? {}).filter(([key, set]) => !known.has(key) && set.prompt).map(([key, set], i) => ({
    key, name: names[key] ?? key, label: names[key] ?? key, color: EXTRA_COLORS[i % EXTRA_COLORS.length], prompt: `.hc/prompts/${set.prompt}.md`,
    zone: set.prompt === 'qa' ? 'qa' : key, seat: true, match: { suffix: `-${key}` },
  }));
  return { ...roles, roles: [...renamed, ...extra] };
}

export function buildModel({ terminals, spaces, activeSpace, roles: baseRoles, feed, now, since = new Map() }) {
  const ok = feed?.ok !== false;
  const roles = withTeamRoles(baseRoles, ok ? feed?.team : null);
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
    // 가장 나중에 맡긴 작업: 옛 작업을 나중에 닫거나 닫지 않고 두어도 새 작업의 상태를 가리지 않는다.
    if (!current || task.sent_ms > current.sent_ms) currentTasks.set(task.target, task);
  }
  for (const task of openTasks) openCounts.set(task.target, (openCounts.get(task.target) ?? 0) + 1);

  const communicating = new Set();
  for (const event of events) {
    if (isRecent(event.ms, now, 20_000)) {
      communicating.add(event.from);
      communicating.add(event.to);
    }
  }

  const teamRoles = (ok ? feed?.team?.settings?.roles : null) ?? {};
  function member(terminal, role) {
    const address = terminal?.address ?? null;
    const isLead = terminal != null && terminal === lead;
    const task = terminal ? currentTasks.get(address) ?? null : null;
    const count = isLead ? openTasks.length : (openCounts.get(address) ?? 0);
    const session = (ok && address != null ? feed?.agents?.[address] : null) ?? null;
    const setting = teamRoles[role.key] ?? null;   // roles.json의 key = team.json의 역할
    const waiting = isLead ? count > 0 : isOpen(task);
    return {
      id: address ?? `seat:${role.key}`,
      address,
      role,
      lead: isLead,
      name: role.name || terminal?.name || role.agent, // roles.json의 고정 이름 우선(프로젝트 접두사 숨김)
      state: memberState(terminal, role, task, waiting, communicating.has(address), now),
      status: terminal?.status ?? null,
      since_ms: since.get(address) ?? terminal?.status_ms ?? null,
      uptime_ms: terminal?.created_ms == null ? null : now - terminal.created_ms,
      app: terminalApp(terminal),
      ai: setting?.ai ?? null, // 설정한 AI. 빈 자리의 캐릭터에 쓴다
      program: terminal?.program?.name ?? null,
      model: memberModel(terminal, session, terminal ? setting?.model : null),
      launch: isLead ? null : launchOf(terminal), // PM은 사용자가 직접 열어 실행 인자가 설정과 달라도 된다
      activity_ms: session?.activity_ms ?? null,
      usage: session?.usage ?? null,
      limits: session?.limits ?? [],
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
    else if (role.seat && teamRoles[role.key]?.on !== false) members.push(member(null, role));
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
    const add = (rank, level, text) => alerts.push({ rank, level, text: `${m.name}(${m.id}) ${text}`, member: m.id });
    if (m.state === 'BLOCKED') add(0, 'warn', tr`승인 필요 · 터미널에서 확인할 창이 있습니다.`);
    if (m.state === 'ERROR') add(1, 'error', tr`오류가 발생했습니다.`);
    if (m.status === 'working' && m.state !== 'OFFLINE' && m.state !== 'ERROR' && m.since_ms != null) {
      // 안내만 한다. 활동 시각을 모르면 무활동이라고 하지 않는다.
      const quiet = m.activity_ms == null ? 0 : now - Math.max(m.since_ms, m.activity_ms);
      if (quiet >= TEN_MINUTES) add(2, 'warn', tr`${Math.floor(quiet / ONE_MINUTE)}분간 새 활동이 없습니다.`);
      else if (now - m.since_ms >= THIRTY_MINUTES) add(3, 'warn', tr`30분 이상 실행 중입니다.`);
    }
    if (m.model.mismatch) add(5, 'warn', tr`설정과 다른 모델입니다: 실제 ${m.model.name}, 설정 ${m.model.configured}`);
  }
  if (!ok) alerts.push({ rank: 1, level: 'error', text: error, member: null });
  for (const task of openTasks) {
    const m = membersByAddress.get(task.target);
    if (m?.status === 'idle' && now - task.sent_ms >= 300_000) {
      alerts.push({ rank: 4, level: 'warn', text: tr`${m.name}(${m.id})의 ${task.id} 작업 보고를 확인해 주세요.`, member: m.id });
    }
  }

  for (const task of taskRecords) {
    if (task.state === 'blocked') {   // 닫을 때까지 알린다. 그 팀원이 다음 일을 시작해도 질문을 놓치지 않게
      const m = membersByAddress.get(task.target);
      alerts.push({ rank: 0, level: 'warn', text: tr`${m ? tr`${m.name}(${m.id})의 ` : ''}${task.id} 작업이 답을 기다립니다. 보고를 확인하세요.`, member: m?.id ?? null });
    }
    if (task.state !== 'done' || !['불합격', '조건부'].includes(task.report?.verdict)) continue;
    const m = membersByAddress.get(task.target);
    alerts.push({ rank: 4, level: 'warn', text: tr`${m ? tr`${m.name}(${m.id})의 ` : ''}${task.id} 검토 결과가 ${tr(task.report.verdict)}입니다. 처리하고 닫으세요.`, member: m?.id ?? null });
  }

  alerts.sort((a, b) => a.rank - b.rank);

  return {
    ok, error, now,
    project: dir ? { name: dir.replace(/[/\\]+$/, '').split(/[/\\]/).pop() || dir, dir } : null,
    space: active ? { id: active.id, name: active.name } : null,
    git: (ok ? feed?.git : null) ?? null,
    team: (ok ? feed?.team : null) ?? null,
    suite: (ok ? feed?.suite : null) ?? null, board: boardOf(taskRecords, now),
    members, tasks, events, links, counts, alerts: alerts.map(({ rank, ...alert }) => alert), unsupported: UNSUPPORTED,
  };
}

/** 사무실 작업 보드의 네 칸(최신순). review는 보고가 왔지만 아직 확정·해제하지 않은 것, closed는 오늘(24시간) 끝난 것. */
export function boardOf(tasks, now) {
  const board = { pending: [], working: [], review: [], closed: [] };
  for (const task of [...tasks].sort((a, b) => b.last_ms - a.last_ms)) {
    if (task.state === 'pending' && task.kind !== 'claim') board.pending.push(task);
    else if (isOpen(task)) board.working.push(task);
    else if (!task.closed) board.review.push(task);
    else if (isRecent(task.closed.ms, now, 86_400_000)) board.closed.push(task);
  }
  return board;
}

/** 마지막 통합 검사 → [켤 불, 설명]. 통과 뒤에 새 커밋이 있으면 다시 검사해야 한다. */
export function suiteLight(model) {
  const suite = model?.suite;
  if (!suite) return ['off', tr`검사 기록 없음`];
  if (suite.status === 'fail' || suite.status === 'timeout') return ['red', suite.status === 'fail' ? tr`검사 실패` : tr`검사 시간 초과`];
  if (suite.status === 'pass') return (model.git?.commits?.[0]?.ms ?? 0) > suite.ms ? ['yellow', tr`새 커밋 · 다시 검사`] : ['green', tr`검사 통과 기록`];
  return ['yellow', suite.status === 'unfinished' ? tr`검사 중이거나 중단` : suite.status === 'cancelled' ? tr`검사 취소` : tr`검사 기록 확인 불가`];
}

/** 사무실에 그릴 서류. 작업마다 가장 최근 것만 남겨 보고가 오면 지시 서류를 대신한다. slot은 같은 자리에 쌓이는 순서(최대 4장). */
export function deliveriesOf(links) {
  const seen = new Set(), stacked = new Map(), out = [];
  for (const link of links ?? []) { // links는 최신순
    if (link.from === link.to || seen.has(link.id)) continue;
    seen.add(link.id);
    const slot = stacked.get(link.to) ?? 0;
    if (slot > 3) continue;
    stacked.set(link.to, slot + 1);
    out.push({ ...link, slot, key: `${link.id}|${link.type}` }); // 시각은 넣지 않는다: 보고 파일을 다시 저장해도 또 날아가지 않게
  }
  return out;
}

const APP_AI = { "claude-code": "claude", codex: "codex", antigravity: "agy" };

/** 떠 있는 터미널이 설정과 달라 다시 띄워야 하면 그 이유, 아니면 null. */
export function restartReason(member, set, ais) {
  if (!member?.address || member.state === "OFFLINE") return null;
  const running = APP_AI[member.app];
  if (running && running !== set.ai) return tr`지금은 ${ais[running].label}로 실행 중`;
  if (member.model?.mismatch) return tr`지금은 ${member.model.name} 모델로 실행 중`;
  const { launch } = member;
  if (!launch) return null;
  if (launch.model !== (set.model ?? null)) return tr`지금은 ${launch.model ?? tr`기본`} 모델로 실행 중`;
  return launch.effort !== (set.effort ?? null) ? tr`지금은 생각 깊이 ${launch.effort ?? tr`기본값`}(으)로 실행 중` : null;
}

/** 떠 있는 PM이 설정과 다를 때 사용자가 할 일. 팀원은 PM 터미널 주소에 딸려 있어 같은 터미널에서 다시 열어야 이어진다. */
export const pmSwitchSteps = (uncommitted) => [
  tr`PM에게 "인수인계 기록 남겨 줘"라고 하세요. 닫으면 지금 대화는 새 PM에게 이어지지 않습니다.`,
  ...(uncommitted ? [tr`위의 적용을 누르세요. 설정을 커밋해야 PM을 다시 열 수 있습니다.`] : []),
  tr`같은 터미널에서 PM을 끝내고 node .hc/up.mjs pm 을 실행하세요. 다른 터미널에서 열면 지금 팀원이 이어지지 않습니다.`,
].map((step, i) => `${i + 1}. ${step}`);

const DEV_COLUMNS = ['dev1', 'dev2', 'qa'];
/** 개발실 책상 배열: 3열 2줄, 여섯 명을 넘으면 4열로 늘리고 모자라면 줄을 더한다. */
export function devGrid(count) {
  const cols = count > 6 ? 4 : 3;
  return { cols, rows: Math.max(2, Math.ceil(count / cols)) };
}
/** 팀원마다 책상 번호. 풀스택 1·2·QA는 자기 열에 먼저 앉고, 나머지(아트·추가한 역할·게스트)는 남는 자리에 앉는다. */
export function assignDevSeats(list, { cols, rows }) {
  const free = Array.from({ length: cols * rows }, (_, k) => k), slots = new Map();
  const take = (m, i) => { if (i >= 0) slots.set(m, free.splice(i, 1)[0]); };
  for (const m of list) { const want = DEV_COLUMNS.indexOf(m.role?.zone); if (want >= 0) take(m, free.findIndex((k) => k % cols === want)); }
  for (const m of list) if (!slots.has(m)) take(m, 0);
  return list.map((m) => slots.get(m));
}
