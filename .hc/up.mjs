#!/usr/bin/env node
// 하위 에이전트 터미널을 띄우거나 검사한다. Herdr 앱 안의 지휘자 터미널에서 실행한다. macOS·Windows 공통이며 up.sh·up.ps1 은 이 파일을 부르기만 한다.
//   up [--art codex|agy]... [--qa | --no-qa]   --art: 이미지 생성 전용 터미널도(필요할 때만, 두 번 쓰면 둘 다). --qa 는 예전 호환용(기본과 같음)
//   up --prefix                                터미널 이름 앞에 붙는 프로젝트 이름
// 기존 자식은 작업 폴더·역할·상태·실행 인자를 확인해 재사용하고, 하나라도 이상하면 아무것도 새로 띄우지 않는다.
// 전제: hc run 은 자식 터미널에 그 터미널 자신의 HC_TERMINAL_ID/HC_TERMINAL_SOCKET 을 넣어 준다.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
// 다음 기동에 적용되는 권한·규칙·스크립트. 커밋된 내용과 다르면 띄우지 않는다: 샌드박스 에이전트도 프로젝트 안 파일은 고칠 수 있어서,
// 몰래 넓힌 허용 목록이 적용되는 것을 막는다. git 저장소가 아니거나 첫 커밋 전이면 검사하지 않는다.
// 이 검사를 통과하기 전에는 다른 .hc 스크립트를 불러오지 않는다(아래의 동적 import).
const GUARDED = ['AGENTS.md', 'claude-qa-settings.json', 'agy-settings.mac.json', 'agy-settings.win.json', 'harness.json', 'team.json',
  'hc.mjs', 'up.mjs', 'task.mjs', 'harness.mjs', 'scope.mjs', 'team.mjs', 'prompts.mjs', 'doctor.mjs', 'up.sh', 'up.ps1', 'task.sh', 'task.ps1']
  .map((f) => `.hc/${f}`).concat('.claude/agents', '.claude/skills');
const git = (...args) => spawnSync('git', ['-c', 'core.quotepath=false', '-c', 'core.fsmonitor=false', ...args], { cwd: join(HERE, '..'), encoding: 'utf8', windowsHide: true });
function changedGuarded() {
  if (git('rev-parse', '--verify', '-q', 'HEAD').status !== 0) return [];
  const results = [git('diff', '--name-only', 'HEAD', '--', ...GUARDED), git('ls-files', '--others', '--exclude-standard', '--', ...GUARDED)];
  if (results.some((r) => r.status !== 0)) return ['(git 으로 확인하지 못함)'];
  return results.flatMap((r) => r.stdout.split('\n').filter(Boolean));
}

/** 프로젝트 이름: 소문자 a-z0-9_- 18자. 전체 터미널 이름이 hc 제한(32자) 안에 들게 한다. */
const prefixOf = (root) => basename(root).toLowerCase().replace(/[^a-z0-9_-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 18) || 'project';

const argv = process.argv.slice(2);
if (argv.length === 1 && argv[0] === '--prefix') {
  console.log(prefixOf(realpathSync.native(join(HERE, '..'))));
  process.exit(0);
}
const changed = changedGuarded();
if (changed.length) {
  console.error(`경고: 권한 파일이 커밋된 내용과 다릅니다: ${changed.join(', ')}. 누가 왜 바꿨는지 git diff 로 확인하고, 맞으면 커밋한 뒤 다시 실행하세요.`);
  process.exit(1);
}
const { ROOT, WIN, die, findDialog, has, hc, requireHerdr, run, statusOf, terminal, warn, which } = await import('./hc.mjs');
const { loadTeam, offRoles } = await import('./team.mjs');

const PREFIX = prefixOf(ROOT);
const APPS = { codex: 'codex', agy: 'antigravity', claude: 'claude-code' };
const QA_SETTINGS = join(ROOT, '.hc', 'claude-qa-settings.json');
let modes, ME;

function parseArgs(args) {
  const usage = '사용법: up [--prefix | [--art codex|agy]... [--qa | --no-qa]]';
  const art = [];
  let qa = null;
  for (let i = 0; i < args.length; i++) {
    if (['--qa', '--no-qa'].includes(args[i]) && qa === null) qa = args[i] === '--qa';
    else if (args[i] === '--art' && ['codex', 'agy'].includes(args[i + 1]) && !art.includes(args[i + 1])) art.push(args[++i]);
    else die(usage);
  }
  return { art, qa: qa ?? true };
}

/** 사용자가 승인한 권한 모드(.hc/local.env). 이 두 값 말고는 읽지 않는다. */
function readModes() {
  const modes = { codex: 'sandbox', agy: 'sandbox' };
  if (!has('.hc/local.env')) return modes;
  const text = readFileSync(join(ROOT, '.hc', 'local.env'), 'utf8');
  for (const [engine, key] of [['codex', 'CODEX_MODE'], ['agy', 'AGY_MODE']]) {
    const values = [...text.matchAll(new RegExp(`^${key}=(.*?)\\r?$`, 'gm'))].map((m) => m[1]);
    if (values.length > 1) die(`.hc/local.env의 ${key} 중복`);
    if (values.length && !['sandbox', 'bypass'].includes(values[0])) die(`.hc/local.env의 ${key}는 sandbox 또는 bypass여야 합니다.`);
    if (values.length) modes[engine] = values[0];
  }
  return modes;
}

/** 띄울 자리 { role: 이름 접미사, engine, model } */
function slotsOf({ art, qa }) {
  const team = loadTeam(ROOT);
  let slots = [{ role: 'codex', engine: 'codex' }, { role: 'agy', engine: 'agy' }, ...art.map((engine) => ({ role: `art-${engine}`, engine })), ...(qa ? [{ role: 'qa', engine: 'claude' }] : [])];
  // 꺼 둔 에이전트는 띄우지도 검사하지도 않는다. 떠 있는 터미널은 그대로 둔다.
  for (const [role, by] of Object.entries(offRoles(team))) {
    if (art.includes(role)) die(`${role} 는 운영 설정에서 꺼져 있어 --art ${role} 를 쓸 수 없습니다`);
    slots = slots.filter((s) => s.engine !== (role === 'qa' ? 'claude' : role));
    console.error(`참고: ${role} 는 운영 설정에서 꺼져 있어 띄우지 않습니다(대신: ${by}).`);
  }
  return slots.map((s) => ({ ...s, model: team?.models[s.role] ?? null }));
}

// ---------- 실행 인자 ----------
/** agy 허용 목록: 사용자 설정 폴더의 파일이 있으면 그것을, 없으면 공개 기본값(좁은 목록)을 쓴다. 넓힌 목록은 에이전트가 쓸 수 없는 프로젝트 밖에만 둔다. */
function agySettings() {
  const name = `agy-settings.${WIN ? 'win' : 'mac'}.json`;
  const fallback = join(ROOT, '.hc', name);
  const base = WIN ? process.env.APPDATA : process.env.XDG_CONFIG_HOME || join(homedir(), '.config');
  const mine = base && join(base, 'hc-agents', name);
  if (!mine || !existsSync(mine)) return fallback;
  let problem = null;
  try {
    const text = readFileSync(mine, 'utf8');
    JSON.parse(text.replace(/^\uFEFF/, ''));
    if (/command\(\*\)|regex:\.\*\)/.test(text)) problem = '전체 허용 항목(command(*) 등)이 있어';
  } catch { problem = '읽거나 해석할 수 없어'; }
  if (problem) { warn(`${mine} 을 ${problem} 쓰지 않습니다. 기본 목록으로 띄웁니다.`); return fallback; }
  console.error(`참고: agy 허용 목록으로 사용자 설정 ${mine} 를 씁니다.`);
  return mine;
}

/** 에이전트 실행 명령. 권한은 기본이 샌드박스이고, 승인한 .hc/local.env 값이 bypass일 때만 우회한다. */
function commandOf({ engine, model }) {
  const program = WIN ? which(engine) : engine;
  const pick = model ? ['--model', model] : [];
  if (engine === 'claude') return [program, '--agent', 'hc-qa', '--settings', QA_SETTINGS, ...pick];   // 세션 전체를 hc-qa 로, 권한은 이 세션에만
  if (engine === 'agy') return [program, '--settings', agySettings(), ...(modes.agy === 'bypass' ? ['--dangerously-skip-permissions'] : []), ...pick];
  const args = modes.codex === 'bypass' ? ['--dangerously-bypass-approvals-and-sandbox'] : ['-s', 'workspace-write', '-a', 'never', '-c', 'sandbox_workspace_write.network_access=true'];
  if (WIN) {
    // 보고(hc send)가 되도록 herdr-core 소켓이 파일이면 그 폴더를 쓰기 허용에 넣는다(보통은 named pipe라 해당 없음).
    const socket = process.env.HC_TERMINAL_SOCKET;
    if (modes.codex !== 'bypass' && !socket.startsWith('\\\\.\\pipe\\') && existsSync(dirname(socket))) args.push('--add-dir', dirname(socket));
    return [program, '--no-daemon', ...args, ...pick];
  }
  if (modes.codex !== 'bypass') args.push('-c', `sandbox_workspace_write.writable_roots=[${JSON.stringify(join(homedir(), '.local', 'state', 'herdr-core'))}]`);
  // Codex의 셸은 환경 변수를 물려받지 않으므로 자식 터미널 안에서 그 터미널의 주소를 설정으로 넣는다.
  // --no-daemon 은 hc 터미널 안에서 Codex를 유지하기 위해 필요하다.
  return ['sh', '-c', `exec codex --no-daemon "$@" \\
    -c "shell_environment_policy.set.HC_TERMINAL_ID=\\"$HC_TERMINAL_ID\\"" \\
    -c "shell_environment_policy.set.HC_TERMINAL_SOCKET=\\"$HC_TERMINAL_SOCKET\\""`, 'sh', ...args, ...pick];
}

/** 띄울 때의 실행 인자(hc가 기록한 argv)가 지금 설정과 같은지 본다. 다르면 이유, 같으면 null. */
function launchProblem(data, slot) {
  const args = data.argv ?? [];
  if (!args.length) return '실행 인자를 읽지 못함';
  const valueOf = (flag) => { const i = args.indexOf(flag); return i < 0 ? null : args[i + 1] ?? null; };
  const model = valueOf('--model');
  if (model !== slot.model) return `모델이 .hc/team.json 과 다름: 실행 ${model ?? 'CLI 기본값'}, 설정 ${slot.model ?? 'CLI 기본값'}`;
  if (slot.engine === 'codex') {
    const bypass = args.includes('--dangerously-bypass-approvals-and-sandbox');
    if (bypass !== (modes.codex === 'bypass')) return `CODEX_MODE=${modes.codex} 와 실행 인자의 우회 여부가 다름`;
    if (!bypass && !args.includes('workspace-write')) return 'sandbox 설정인데 샌드박스 인자(-s workspace-write)로 떠 있지 않음';
  } else if (slot.engine === 'agy') {
    if (args.includes('--dangerously-skip-permissions') !== (modes.agy === 'bypass')) return `AGY_MODE=${modes.agy} 와 실행 인자의 우회 여부가 다름`;
    if (!args.includes('--settings')) return '허용 목록(--settings) 없이 떠 있음';
  } else {
    if (valueOf('--agent') !== 'hc-qa' || !samePath(valueOf('--settings'), QA_SETTINGS)) return 'QA 에이전트(--agent hc-qa)·QA 권한 파일(--settings)로 떠 있지 않음';
    if (args.includes('--dangerously-skip-permissions') || args.includes('--permission-mode')) return 'QA가 권한 우회·모드 변경 인자로 떠 있음';
  }
  return null;
}
function samePath(a, b) {
  const real = (p) => { try { p = realpathSync.native(p); } catch { return null; } return WIN ? p.toLowerCase() : p; };
  return Boolean(a) && real(a) !== null && real(a) === real(b);
}

/** 쓸 수 있는 터미널이면 true. 아니면 이유를 알리고 false. */
function usable(target, slot, reason) {
  const reused = reason === '재사용';
  const no = (message) => { warn(`${target} ${message}`); return false; };
  const data = terminal(target);
  if (!data) return no(`조회 실패 (${reason})`);
  const status = statusOf(data), fg = data.foreground ?? {};
  const cwd = fg.cwd ?? (reused ? null : data.cwd);
  const summary = `state=${data.state} cwd=${cwd ?? '-'} app=${data.status?.app ?? '-'} fg=${fg.name ?? '-'} status=${status}`;
  const look = `${status === '-' ? '신뢰·권한 창일 수 있음. ' : ''}hc read ${target} --lines 60 으로 확인하세요.`;
  // 앱 감지가 늦으면 앞에서 도는 프로그램으로 본다. Windows의 npm 설치 Codex는 node.exe로 보이므로 인자도 본다.
  const program = (fg.name ?? '').replace(/\.(exe|cmd)$/i, '').toLowerCase();
  const matches = data.status?.app ? data.status.app === APPS[slot.engine]
    : slot.engine === 'codex' && (program === 'codex' || /@openai[\\/]codex|[\\/]codex(\.js|\.exe)?(\s|$)/.test((fg.argv ?? []).join(' ')));
  if (data.state !== 'live' || !samePath(cwd, ROOT) || !matches) return no(`재사용·준비 조건 불일치 (${reason}; ${summary}). ${look}`);
  const problem = launchProblem(data, slot);
  if (problem) return no(`실행 인자가 지금 설정과 다릅니다 (${reason}; ${problem}). 자기가 띄운 터미널이면 작업이 없을 때 hc kill ${target} 후 다시 실행하세요.`);
  if (slot.engine === 'codex') {
    // 주입한 주소가 하나 이상 있고 모두 지금 통신 대상과 같아야 한다. 다르면 보고가 엉뚱한 곳으로 간다.
    if (!WIN) for (const [key, value] of [['HC_TERMINAL_ID', data.address], ['HC_TERMINAL_SOCKET', process.env.HC_TERMINAL_SOCKET]]) {
      const start = `shell_environment_policy.set.${key}=`;
      const set = (fg.argv ?? []).filter((a, i, all) => all[i - 1] === '-c' && a.startsWith(start));
      if (!set.length || set.some((a) => a !== `${start}"${value}"`)) return no(`의 ${key} 주입값 불일치 (${reason}). Codex 보고가 엉뚱한 곳으로 갈 수 있습니다.`);
    }
    // 권한 창에서 Full Access가 골라지면 샌드박스 인자와 달리 제한 없이 돈다. 화면 기록의 마지막 선택으로 확인한다.
    // 기록이 --lines 범위 밖으로 밀려나면 찾지 못한다(lead.md 5절).
    if (modes.codex === 'sandbox') {
      const screen = hc('read', target, '--lines', '3000');
      if (!screen.ok) return no(`화면 기록을 읽지 못해 Full Access 여부를 확인할 수 없습니다 (${reason}). ${look}`);
      const choice = [...screen.text.matchAll(/^\s*•\s+Permission selection requested: (.*\S)\s*$/gm)].at(-1)?.[1];
      if (choice === 'Full Access') return no(`은(는) Full Access로 바뀌어 있습니다 (${reason}). 샌드박스 인자와 달리 제한 없이 실행됩니다. 작업이 없으면 hc kill ${target} 후 다시 실행하고, 권한 창에서는 Full Access를 고르지 마세요.`);
    }
  }
  if (status === 'working') {
    if (!reused) return no(`신규 기동 준비 미완료 (${reason}; ${summary}). ${look}`);
    console.error(`${target} 사용 중 (${reason})`);
    return true;
  }
  if (!['idle', 'done'].includes(status)) return no(`점검 필요 (${reason}; ${summary}). ${look}`);
  let dialog;
  try { dialog = findDialog(target); } catch (e) { return no(`${e.message} (${reason})`); }
  if (dialog) return no(`화면에 '${dialog}' 창이 떠 있습니다 (${reason}). 사용자가 그 터미널에서 직접 고른 뒤 다시 실행하세요.`);
  return true;
}

/** 새 터미널이 준비될 때까지 기다린다(최대 60초). 메시지로 일찍 돌아오면 남은 시간만큼 다시 기다린다. */
function settle(name) {
  const deadline = Date.now() + 60_000;
  for (;;) {
    const left = Math.floor((deadline - Date.now()) / 1000);
    if (left <= 0) return 'timeout';
    const r = hc('wait', name, '--timeout', String(left));
    if (!r.ok) return 'wait_failed';
    if (typeof r.json?.reason !== 'string') return 'invalid_wait_result';
    if (r.json.reason !== 'message') return r.json.reason;
  }
}

await run(async () => {
  const options = parseArgs(argv);
  ME = requireHerdr();
  if (!process.env.HC_TERMINAL_SOCKET) die('HC_TERMINAL_SOCKET 없음: Herdr 앱 실행 환경을 확인하세요');
  mkdirSync(join(ROOT, '.hc', 'reports'), { recursive: true });
  modes = readModes();
  const slots = slotsOf(options);
  for (const { engine, role } of slots) {
    if (!which(engine)) die(`필요한 명령 없음: ${engine} (쓰지 않는 에이전트면 task team set agents.<역할> <대신 맡을 담당> 으로 끄세요)`);
    if (role === 'qa') for (const f of ['.claude/agents/hc-qa.md', '.hc/claude-qa-settings.json']) if (!has(f)) die(`QA 설정 파일 없음: ${f}`);
  }
  if (!WIN && !which('ego-browser')) warn('ego-browser 없음. 브라우저 QA 전에 설치하세요.');

  const listed = hc('ls');
  if (!listed.ok || !Array.isArray(listed.json?.terminals)) die(`hc ls 조회 실패: ${listed.err}`);
  const { terminals } = listed.json;
  // 이름이 겹치면 '-<내 주소>'(그래도 겹치면 '-2'…)를 붙인다. 붙은 이름도 다음 실행에서 재사용한다.
  const mine = (base) => terminals.filter((t) => t.parent === ME && t.name && (t.name === base || new RegExp(`^${base}-${ME}(-\\d+)?$`).test(t.name)));
  const freeName = (base) => {
    const taken = new Set(terminals.map((t) => t.name));
    let name = base;
    for (let i = 1; taken.has(name); i++) name = `${base}-${ME}${i > 1 ? `-${i}` : ''}`;
    if (name.length > 32) die(`터미널 이름이 32자를 초과함: ${name}`);
    return name;
  };
  const missing = slots.filter((slot) => {
    const found = mine(`${PREFIX}-${slot.role}`);
    if (found.length > 1) die(`${slot.role} 하위 터미널이 여러 개입니다 (${found.map((t) => t.address).join(' ')}). 하나만 남기고 다시 실행하세요.`);
    if (found.length && !usable(found[0].address, slot, '재사용')) die('기존 터미널에 문제가 있어 아무것도 새로 띄우지 않았습니다.');
    return !found.length;
  });

  const where = terminal(ME)?.labels?.where;
  const started = [];
  for (const slot of missing) {
    const name = freeName(`${PREFIX}-${slot.role}`);
    const r = hc('run', '--bg', '--name', name, '--cwd', ROOT, ...(where ? ['--label', `where=${where}`] : []), '--', ...commandOf(slot));
    if (!r.ok) die(`${slot.role} 기동 실패: ${r.err}. 이번 실행에서 이미 띄운 터미널: ${started.map((s) => s.name).join(' ') || '없음'}`);
    started.push({ name, slot });
  }
  const failed = started.filter(({ name, slot }) => !usable(name, slot, settle(name)));
  for (const t of hc('ls').json?.terminals ?? []) if (t.parent === ME) console.log(`${t.address} ${t.name} ${t.agent} ${t.status?.state ?? t.status ?? '-'}`);
  return failed.length ? 1 : 0;
});
