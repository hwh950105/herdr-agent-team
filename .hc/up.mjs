#!/usr/bin/env node
// 역할별 에이전트 터미널을 띄우거나 검사한다. 역할마다 쓸 AI·모델은 .hc/team.json 이 정한다. macOS·Windows 공통이며 up.sh·up.ps1 은 이 파일을 부르기만 한다.
//   up [--art [codex|agy]] [--no-qa]           PM 터미널에서 실행. --art: 꺼 둔 이미지 담당도 이번에 띄운다(AI를 적으면 설정보다 우선)
//   up --apply                                 떠 있는 팀원 중 설정이 바뀐 것만 닫고 새로 띄운다. 작업 중이면 그대로 두고, 안 떠 있던 팀원은 띄우지 않는다
//   up pm                                      지금 터미널에서 설정된 AI로 PM을 시작한다
//   up --check                                 권한 파일이 커밋된 내용과 같은지만 본다(team.json 제외. 적용 버튼이 설정을 커밋하기 전에 쓴다)
//   up --prefix                                터미널 이름 앞에 붙는 프로젝트 이름
// 기존 자식은 작업 폴더·역할·상태·실행 인자를 확인해 재사용하고, 하나라도 이상하면 아무것도 새로 띄우지 않는다.
// 전제: hc run 은 자식 터미널에 그 터미널 자신의 HC_TERMINAL_ID/HC_TERMINAL_SOCKET 을 넣어 준다.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, readlinkSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, delimiter, dirname, isAbsolute, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

// 관제실의 적용 버튼은 커밋에서 꺼낸 사본을 프로젝트 밖에서 실행하며 프로젝트 폴더를 HC_SCOPE_ROOT 로 알려 준다.
const PROJECT = realpathSync.native(process.env.HC_SCOPE_ROOT || join(dirname(fileURLToPath(import.meta.url)), '..'));
const inProject = (dir) => { try { dir = realpathSync.native(dir); } catch { return false; } const rel = relative(PROJECT, dir); return !isAbsolute(rel) && rel !== '..' && !rel.startsWith(`..${sep}`); };
// 상대 경로와 프로젝트 안의 폴더(node_modules/.bin 등)는 에이전트가 고칠 수 있으므로 거기 있는 git·hc·CLI를 실행하지 않는다.
process.env.PATH = (process.env.PATH ?? '').split(delimiter).filter((d) => isAbsolute(d) && !inProject(d)).join(delimiter);
// 다음 기동에 적용되는 권한·규칙·스크립트. 커밋된 내용과 다르면 띄우지 않는다: 샌드박스 에이전트도 프로젝트 안 파일은 고칠 수 있어서,
// 몰래 넓힌 허용 목록이나 hook이 샌드박스 밖에서 실행되는 것을 막는다. git 저장소가 아니거나 첫 커밋 전이면 검사하지 않는다.
// 이 검사를 통과하기 전에는 다른 .hc 스크립트를 불러오지 않는다(아래의 동적 import).
const GUARDED = ['AGENTS.md', 'claude-qa-settings.json', 'claude-dev-settings.json', 'agy-settings.mac.json', 'agy-settings.win.json', 'harness.json', 'team.json', 'prompts', 'docs',
  'hc.mjs', 'messages.mjs', 'up.mjs', 'task.mjs', 'harness.mjs', 'scope.mjs', 'team.mjs', 'prompts.mjs', 'doctor.mjs', 'up.sh', 'up.ps1', 'task.sh', 'task.ps1']
  .map((f) => `.hc/${f}`).concat('AGENTS.md', 'AGENTS.override.md', 'CLAUDE.md', 'CLAUDE.local.md', 'GEMINI.md', '.mcp.json', '.codex',
    ...['CLAUDE.md', 'settings.json', 'rules', 'agents', 'skills', 'commands', 'hooks', 'output-styles', 'workflows', 'loop.md', 'scheduled_tasks.json'].map((f) => `.claude/${f}`),
    // .agents 전체는 보지 않는다: 보고서·그림 같은 자료와 agy의 실행 기록도 여기에 쌓인다. AI가 지시·설정으로 읽는 것만 본다.
    ...['.agents', '.agent', '_agents', '_agent', '.gemini'].flatMap((d) => ['AGENTS.md', 'GEMINI.md', 'settings.json', 'config', 'extensions', 'skills', 'skills.json', 'rules', 'rules.json', 'workflows', 'agents', 'commands', 'plugins', 'plugins.json', 'hooks', 'hooks.json', 'mcp_config.json'].map((f) => `${d}/${f}`)),
    // Windows의 npm 설치 CLI(.cmd)는 node 를 이름만으로 불러 작업 폴더의 것을 먼저 실행한다(PATHEXT 순서. .js 는 npm이 뺀다).
    ['com', 'exe', 'bat', 'cmd', 'vbs', 'vbe', 'jse', 'wsf', 'wsh', 'msc', 'py', 'pyw'].map((ext) => `node.${ext}`));
// 아래 검사를 통과하기 전에는 messages.mjs 도 실행할 수 없어 설정의 글자만 읽어 언어를 고른다.
const english = (() => { try { return /"lang"\s*:\s*"en"/.test(readFileSync(join(PROJECT, '.hc', 'team.json'), 'utf8')); } catch { return false; } })();
const say = (ko, en) => (english ? en : ko);
// Windows는 PATH보다 작업 폴더의 git.exe 를 먼저 실행하므로 프로젝트 폴더에서 부르지 않고 -C 로 지정한다.
const git = (...args) => spawnSync('git', ['-C', PROJECT, '-c', 'core.quotepath=false', '-c', 'core.fsmonitor=false', ...args], { cwd: dirname(process.execPath), env: { ...process.env, LC_ALL: 'C' }, encoding: 'utf8', windowsHide: true });
// settings.local.json 에 있어도 되는 항목. 나머지는 명령을 실행하거나(hooks·statusLine 등) 환경을 바꿀 수 있어 사람이 확인한다.
const LOCAL_KEYS = ['$schema', 'permissions', 'model', 'effortLevel', 'outputStyle', 'language', 'alwaysThinkingEnabled', 'attribution', 'includeCoAuthoredBy', 'spinnerTipsEnabled', 'enabledMcpjsonServers', 'disabledMcpjsonServers'];
function changedGuarded() {
  const head = git('rev-parse', '--verify', '-q', 'HEAD');
  const noRepo = /not a git repository/.test(head.stderr ?? '') && !existsSync(join(PROJECT, '.git'));
  // HEAD가 없는 브랜치를 가리켜도 1이므로, 커밋이 하나도 없는지까지 본다.
  const all = git('rev-list', '--all', '--max-count=1');
  if (noRepo || (head.status === 1 && all.status === 0 && !all.stdout.trim())) {
    console.error(say('참고: 첫 커밋이 없어 권한 파일이 바뀌었는지 확인하지 못했습니다. 템플릿 파일을 커밋하면 다음부터 확인합니다.', 'Note: there is no first commit yet, so changes to permission files could not be checked. Commit the template files to enable the check.'));
    return [];
  }
  // 커밋된 내용의 해시와 파일의 원래 바이트를 직접 비교한다. git diff는 .gitattributes(인코딩·필터·ident)로 바꾼 뒤 비교하므로 고친 파일도 같다고 할 수 있다.
  const tree = git('--no-replace-objects', 'ls-tree', '-r', '-z', 'HEAD', '--', ...GUARDED);
  if (head.status !== 0 || tree.status !== 0) return [say('(git 으로 확인하지 못함)', '(git could not check)')];
  const committed = new Map(tree.stdout.split('\0').filter(Boolean).map((l) => { const [, mode, id, file] = l.match(/^(\d+) \w+ (\w+)\t([^]*)$/); return [file.normalize('NFC'), { link: mode === '120000', id }]; }));
  const changed = [];
  const visit = (file) => {
    const full = join(PROJECT, file), info = lstatSync(full, { throwIfNoEntry: false });
    if (!info || (info.isFile() && basename(file) === '.DS_Store')) return;
    if (info.isDirectory()) { for (const name of readdirSync(full)) visit(`${file}/${name}`); return; }
    const key = file.normalize('NFC'), saved = committed.get(key), link = info.isSymbolicLink();
    committed.delete(key);
    // Windows는 커밋된 링크를 대상 경로가 적힌 일반 파일로 풀 수 있다(core.symlinks=false).
    const unpacked = process.platform === 'win32' && saved?.link && info.isFile();
    if (!saved || (saved.link !== link && !unpacked) || !(link || info.isFile())) { changed.push(file); return; }
    const raw = link ? Buffer.from(readlinkSync(full)) : readFileSync(full);
    const same = (data) => createHash(saved.id.length === 64 ? 'sha256' : 'sha1').update(`blob ${data.length}\0`).update(data).digest('hex') === saved.id;
    // 줄바꿈(CRLF) 차이만 허용한다: Windows의 autocrlf.
    if (!same(raw) && (saved.link || !same(Buffer.from(raw.toString('latin1').replaceAll('\r\n', '\n'), 'latin1')))) changed.push(file);
  };
  GUARDED.forEach(visit);
  changed.push(...[...committed.keys()].map((file) => `${file} ${say('(없어짐)', '(missing)')}`));
  // 개인 설정이라 커밋하지 않는 파일. 명령을 실행하는 항목이 있으면 사람이 확인해야 한다.
  const local = join(PROJECT, '.claude', 'settings.local.json');
  if (existsSync(local)) {
    let extra;
    try { extra = Object.keys(JSON.parse(readFileSync(local, 'utf8').replace(/^\uFEFF/, ''))).filter((k) => !LOCAL_KEYS.includes(k)); } catch { extra = [say('해석할 수 없음', 'cannot be parsed')]; }
    if (extra.length) changed.push(`.claude/settings.local.json ${say(`(확인이 필요한 항목: ${extra.join(', ')}. 직접 넣은 것이면 사용자 설정 ~/.claude/settings.json 으로 옮기세요)`, `(entries to review: ${extra.join(', ')}. If you added them, move them to your user settings ~/.claude/settings.json)`)}`);
  }
  return changed;
}

/** 프로젝트 이름: 소문자 a-z0-9_- 18자. 전체 터미널 이름이 hc 제한(32자) 안에 들게 한다. */
const prefixOf = (root) => basename(root).toLowerCase().replace(/[^a-z0-9_-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 18) || 'project';

const argv = process.argv.slice(2);
if (argv.length === 1 && argv[0] === '--prefix') {
  console.log(prefixOf(PROJECT));
  process.exit(0);
}
const onlyCheck = argv.length === 1 && argv[0] === '--check';
const changed = changedGuarded().filter((file) => !onlyCheck || file !== '.hc/team.json');
if (changed.length) {
  console.error(say(`경고: 권한 파일이 커밋된 내용과 다릅니다: ${changed.join(', ')}. 누가 왜 바꿨는지 git diff 로 확인하고, 맞으면 커밋한 뒤 다시 실행하세요. 커밋하지 않을 개인 파일이면 프로젝트 밖의 사용자 설정(~/.claude, ~/.gemini 등)으로 옮기세요.`, `Warning: permission files differ from the committed version: ${changed.join(', ')}. Check with git diff who changed them and why. If the change is right, commit it and run this again. Move personal files you will not commit to your user settings outside the project (~/.claude, ~/.gemini, ...).`));
  process.exit(1);
}
if (onlyCheck) process.exit(0);
const { tr } = await import('./messages.mjs');
const { ROOT, WIN, die, findDialog, hc, requireHerdr, run, statusOf, system32, terminal, warn, which } = await import('./hc.mjs');
const { AIS, DEFAULT_TEAM, ROLE_LABEL, ROLES, loadTeam, memberRole, rolesOf, stateDir } = await import('./team.mjs');
const { openTaskOf } = await import('./scope.mjs');
delete process.env.HC_SCOPE_ROOT;   // 띄우는 터미널에 물려주지 않는다

const PREFIX = prefixOf(ROOT);
const APPS = { codex: 'codex', agy: 'antigravity', claude: 'claude-code' };
const claudeSettings = (slot) => join(ROOT, '.hc', `claude-${slot.prompt === 'qa' ? 'qa' : 'dev'}-settings.json`);
let modes, ME;

function parseArgs(args) {
  const options = { pm: false, art: null, qa: true, apply: false };
  if (args.length === 1 && args[0] === 'pm') return { ...options, pm: true };
  if (args.length === 1 && args[0] === '--apply') return { ...options, apply: true };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--no-qa') options.qa = false;
    else if (args[i] === '--art' && !options.art) options.art = ROLES.art.ais.includes(args[i + 1]) ? args[++i] : 'default';
    else die(tr`사용법: up [pm | --prefix | --apply | [--art [codex|agy]] [--no-qa]]`);
  }
  return options;
}

/** 사용자 설정 폴더. 에이전트가 고칠 수 있는 프로젝트 안의 파일로는 권한을 넓히지 않는다. */
const configDir = () => { const base = WIN ? process.env.APPDATA : process.env.XDG_CONFIG_HOME || join(homedir(), '.config'); return base ? join(base, 'hc-agents') : null; };

/** 사용자가 승인한 권한 모드: 사용자 설정 폴더의 <codex|agy>-bypass.txt 에 이 프로젝트의 절대 경로가 한 줄로 있으면 bypass. */
function readModes() {
  const dir = configDir();
  const approved = (ai) => {
    const file = dir && join(dir, `${ai}-bypass.txt`);
    return Boolean(file) && existsSync(file) && readFileSync(file, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).some((line) => line.trim() && samePath(line.trim(), ROOT));
  };
  const modes = Object.fromEntries(['codex', 'agy'].map((ai) => [ai, approved(ai) ? 'bypass' : 'sandbox']));
  const old = join(ROOT, '.hc', 'local.env');
  for (const [, key] of existsSync(old) ? readFileSync(old, 'utf8').matchAll(/^(CODEX|AGY)_MODE=bypass\r?$/gm) : []) {
    const ai = key.toLowerCase();
    if (modes[ai] !== 'bypass') warn(tr`.hc/local.env 의 ${key}_MODE=bypass 는 더 이상 쓰지 않습니다(에이전트가 고칠 수 있는 위치). 샌드박스로 띄웁니다. 우회를 유지하려면 사용자가 직접 ${dir && join(dir, `${ai}-bypass.txt`)} 에 이 프로젝트 경로를 한 줄로 적으세요: ${ROOT}`);
  }
  return modes;
}

/** 띄울 자리 { role, label, prompt, on, ai, model, effort } */
function slotsOf({ pm, art, qa, apply }) {
  const { roles } = loadTeam(ROOT) ?? DEFAULT_TEAM;
  const slot = (role) => ({ role, ...roles[role] });
  if (pm) return [slot('pm')];
  const members = Object.keys(roles).filter((role) => role !== 'pm').map(slot);
  if (apply) return members;   // 끈 역할도 떠 있으면 닫아야 한다
  return members
    .map((s) => s.role !== 'art' || !art ? s : { ...s, on: true, ...(art === 'default' || art === s.ai ? {} : { ai: art, model: null, effort: null }) })
    .filter((s) => s.on && (s.role !== 'qa' || qa));   // 꺼 둔 역할은 띄우지도 검사하지도 않는다. 떠 있는 터미널은 그대로 둔다.
}

// ---------- 실행 인자 ----------
/** agy 허용 목록: 사용자 설정 폴더의 파일이 있으면 그것을, 없으면 공개 기본값(좁은 목록)을 쓴다. 넓힌 목록은 에이전트가 쓸 수 없는 프로젝트 밖에만 둔다. */
function agySettings() {
  const name = `agy-settings.${WIN ? 'win' : 'mac'}.json`;
  const fallback = join(ROOT, '.hc', name);
  const mine = configDir() && join(configDir(), name);
  if (!mine || !existsSync(mine)) return fallback;
  let problem = null;
  try {
    const text = readFileSync(mine, 'utf8');
    JSON.parse(text.replace(/^\uFEFF/, ''));
    if (/command\(\*\)|regex:\.\*\)/.test(text)) problem = tr`전체 허용 항목(command(*) 등)이 있어`;
  } catch { problem = tr`읽거나 해석할 수 없어`; }
  if (problem) { warn(tr`${mine} 을 ${problem} 쓰지 않습니다. 기본 목록으로 띄웁니다.`); return fallback; }
  console.error(tr`참고: agy 허용 목록으로 사용자 설정 ${mine} 를 씁니다.`);
  return mine;
}

const effortArgs = (ai, effort) => ai === 'codex' ? ['-c', `model_reasoning_effort="${effort}"`] : ['--effort', effort];

/** 에이전트 실행 명령. 권한은 기본이 샌드박스이고, 사용자가 승인한 프로젝트에서만 우회한다. PM Codex는 샌드박스가 막는 일(커밋 등)을 사용자에게 묻는다. */
function commandOf({ role, label, prompt, ai, model, effort }) {
  const program = which(ai);   // 터미널 안에서 PATH를 다시 찾지 않게 찾은 경로를 그대로 넘긴다
  const pick = [...(model ? ['--model', model] : []), ...(effort ? effortArgs(ai, effort) : [])];
  if (ai === 'claude') {
    // CLAUDE.md 는 모든 Claude 세션에 PM 지침을 불러오므로, 팀원 세션에는 PM이 아님을 시스템 프롬프트로 알린다. 권한은 이 세션에만 적용된다.
    // local(.claude/settings.local.json)은 PM도 읽지 않는다: 커밋되지 않고 다른 에이전트가 고칠 수 있어, 거기에 적힌 허용이 이 세션의 권한을 넓힌다.
    const own = [program, '--setting-sources', 'user,project'];
    if (role === 'pm') return [...own, ...pick];
    return [...own, '--settings', claudeSettings({ prompt }), '--append-system-prompt',
      tr`너는 이 프로젝트 에이전트 팀의 ${tr(label)}(${role})이다. PM이 아니다. CLAUDE.md 가 불러온 .hc/prompts/pm.md 는 PM용이므로 따르지 말고 .hc/prompts/${prompt}.md 를 읽고 따른다. [hc-task] 지시가 없으면 스스로 작업을 시작하지 않는다.`, ...pick];
  }
  if (ai === 'agy') return [program, '--settings', agySettings(), ...(modes.agy === 'bypass' ? ['--dangerously-skip-permissions'] : []), ...pick];
  const args = modes.codex === 'bypass' ? ['--dangerously-bypass-approvals-and-sandbox'] : ['-s', 'workspace-write', '-a', role === 'pm' ? 'on-request' : 'never', '-c', 'sandbox_workspace_write.network_access=true'];
  if (WIN) {
    // 보고(hc send)가 되도록 herdr-core 소켓이 파일이면 그 폴더를 쓰기 허용에 넣는다(보통은 named pipe라 해당 없음).
    const socket = process.env.HC_TERMINAL_SOCKET;
    if (modes.codex !== 'bypass' && !socket.startsWith('\\\\.\\pipe\\') && existsSync(dirname(socket))) args.push('--add-dir', dirname(socket));
    return [program, '--no-daemon', ...args, ...pick];
  }
  if (modes.codex !== 'bypass') args.push('-c', `sandbox_workspace_write.writable_roots=${JSON.stringify([join(homedir(), '.local', 'state', 'herdr-core'), ...(role === 'pm' ? [dirname(stateDir(ROOT))] : [])])}`);
  // Codex의 셸은 환경 변수를 물려받지 않으므로 자식 터미널 안에서 그 터미널의 주소를 설정으로 넣는다.
  // --no-daemon 은 hc 터미널 안에서 Codex를 유지하기 위해 필요하다.
  return ['/bin/sh', '-c', `exec "$0" --no-daemon "$@" \\
    -c "shell_environment_policy.set.HC_TERMINAL_ID=\\"$HC_TERMINAL_ID\\"" \\
    -c "shell_environment_policy.set.HC_TERMINAL_SOCKET=\\"$HC_TERMINAL_SOCKET\\""`, program, ...args, ...pick];
}

/** 이 터미널을 띄울 때 고른 AI. Codex는 macOS에서 /bin/sh, npm 설치본은 Windows에서 cmd.exe·node 를 거쳐 뜬다. */
const runningAi = ({ argv: a = [] }) => a.slice(0, 4).map((p) => basename(p).replace(/\.(exe|cmd|bat|js)$/i, '').toLowerCase()).find((p) => p in AIS) ?? null;

/** 띄울 때의 실행 인자(hc가 기록한 argv)가 지금 설정과 같은지 본다. 다르면 이유, 같으면 null. */
function launchProblem(data, slot) {
  const args = data.argv ?? [];
  if (!args.length) return tr`실행 인자를 읽지 못함`;
  const valueOf = (flag) => { const i = args.indexOf(flag); return i < 0 ? null : args[i + 1] ?? null; };
  const model = valueOf('--model');
  if (model !== slot.model) return tr`모델이 .hc/team.json 과 다름: 실행 ${model ?? tr`CLI 기본값`}, 설정 ${slot.model ?? tr`CLI 기본값`}`;
  const effort = slot.ai === 'codex' ? args.map((a) => a.match(/^model_reasoning_effort="(.*)"$/)?.[1]).find(Boolean) ?? null : valueOf('--effort');
  if (effort !== slot.effort) return tr`생각 깊이가 .hc/team.json 과 다름: 실행 ${effort ?? tr`CLI 기본값`}, 설정 ${slot.effort ?? tr`CLI 기본값`}`;
  if (slot.ai === 'codex') {
    const bypass = args.includes('--dangerously-bypass-approvals-and-sandbox');
    if (bypass !== (modes.codex === 'bypass')) return tr`승인된 권한 모드(${modes.codex})와 실행 인자의 우회 여부가 다름`;
    if (!bypass && !args.includes('workspace-write')) return tr`sandbox 설정인데 샌드박스 인자(-s workspace-write)로 떠 있지 않음`;
  } else if (slot.ai === 'agy') {
    if (args.includes('--dangerously-skip-permissions') !== (modes.agy === 'bypass')) return tr`승인된 권한 모드(${modes.agy})와 실행 인자의 우회 여부가 다름`;
    if (!samePath(valueOf('--settings'), agySettings())) return tr`지금 쓰는 허용 목록(--settings)과 다른 파일로 떠 있음`;
  } else {
    if (!samePath(valueOf('--settings'), claudeSettings(slot)) || !args.includes('--append-system-prompt')) return tr`이 역할의 권한 파일(--settings)·역할 안내(--append-system-prompt)로 떠 있지 않음`;
    if (valueOf('--setting-sources') !== 'user,project') return tr`개인 설정(settings.local.json)을 읽는 옛 방식으로 떠 있음`;
    if (args.includes('--dangerously-skip-permissions') || args.includes('--permission-mode')) return tr`권한 우회·모드 변경 인자로 떠 있음`;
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
  if (!data) return no(tr`조회 실패 (${tr(reason)})`);
  const status = statusOf(data), fg = data.foreground ?? {};
  const cwd = fg.cwd ?? (reused ? null : data.cwd);
  const summary = `state=${data.state} cwd=${cwd ?? '-'} app=${data.status?.app ?? '-'} fg=${fg.name ?? '-'} status=${status}`;
  const look = tr`${status === '-' ? tr`신뢰·권한 창일 수 있음. ` : ''}hc read ${target} --lines 60 으로 확인하세요.`;
  // 앱 감지가 늦으면 앞에서 도는 프로그램으로 본다. Windows의 npm 설치 Codex는 node.exe로 보이므로 인자도 본다.
  const program = (fg.name ?? '').replace(/\.(exe|cmd)$/i, '').toLowerCase();
  const matches = data.status?.app ? data.status.app === APPS[slot.ai]
    : slot.ai === 'codex' && (program === 'codex' || /@openai[\\/]codex|[\\/]codex(\.js|\.exe)?(\s|$)/.test((fg.argv ?? []).join(' ')));
  if (data.state === 'live' && data.status?.app && !matches) return no(tr`는 ${slot.role} 의 설정(${AIS[slot.ai].label})과 다른 AI입니다 (${tr(reason)}; ${summary}). 자기가 띄운 터미널이면 작업이 없을 때 hc kill ${target} 후 다시 실행하세요.`);
  if (data.state !== 'live' || !samePath(cwd, ROOT) || !matches) return no(tr`재사용·준비 조건 불일치 (${tr(reason)}; ${summary}). ${look}`);
  const problem = launchProblem(data, slot);
  if (problem) return no(tr`실행 인자가 지금 설정과 다릅니다 (${tr(reason)}; ${problem}). 자기가 띄운 터미널이면 작업이 없을 때 hc kill ${target} 후 다시 실행하세요.`);
  if (slot.ai === 'codex') {
    // 주입한 주소가 하나 이상 있고 모두 지금 통신 대상과 같아야 한다. 다르면 보고가 엉뚱한 곳으로 간다.
    if (!WIN) for (const [key, value] of [['HC_TERMINAL_ID', data.address], ['HC_TERMINAL_SOCKET', process.env.HC_TERMINAL_SOCKET]]) {
      const start = `shell_environment_policy.set.${key}=`;
      const set = (fg.argv ?? []).filter((a, i, all) => all[i - 1] === '-c' && a.startsWith(start));
      if (!set.length || set.some((a) => a !== `${start}"${value}"`)) return no(tr`의 ${key} 주입값 불일치 (${tr(reason)}). Codex 보고가 엉뚱한 곳으로 갈 수 있습니다.`);
    }
    // 권한 창에서 Full Access가 골라지면 샌드박스 인자와 달리 제한 없이 돈다. 화면 기록의 마지막 선택으로 확인한다.
    // 기록이 --lines 범위 밖으로 밀려나면 찾지 못한다(permissions.md).
    if (modes.codex === 'sandbox') {
      const screen = hc('read', target, '--lines', '3000');
      if (!screen.ok) return no(tr`화면 기록을 읽지 못해 Full Access 여부를 확인할 수 없습니다 (${tr(reason)}). ${look}`);
      const choice = [...screen.text.matchAll(/^\s*•\s+Permission selection requested: (.*\S)\s*$/gm)].at(-1)?.[1];
      if (choice === 'Full Access') return no(tr`은(는) Full Access로 바뀌어 있습니다 (${tr(reason)}). 샌드박스 인자와 달리 제한 없이 실행됩니다. 작업이 없으면 hc kill ${target} 후 다시 실행하고, 권한 창에서는 Full Access를 고르지 마세요.`);
    }
  }
  if (status === 'working') {
    if (!reused) return no(tr`신규 기동 준비 미완료 (${tr(reason)}; ${summary}). ${look}`);
    console.error(tr`${target} 사용 중 (${tr(reason)})`);
    return true;
  }
  if (!['idle', 'done'].includes(status)) return no(tr`점검 필요 (${tr(reason)}; ${summary}). ${look}`);
  let dialog;
  try { dialog = findDialog(target); } catch (e) { return no(`${e.message} (${tr(reason)})`); }
  if (dialog) return no(tr`화면에 '${dialog}' 창이 떠 있습니다 (${tr(reason)}). 사용자가 그 터미널에서 직접 고른 뒤 다시 실행하세요.`);
  return true;
}

/** 새 터미널이 준비될 때까지 기다린다(최대 60초). 사람이 골라야 하는 창이 뜨면 더 기다리지 않는다. */
function settle(name) {
  const deadline = Date.now() + 60_000;
  for (;;) {
    const left = Math.floor((deadline - Date.now()) / 1000);
    if (left <= 0) return 'timeout';
    const r = hc('wait', name, '--timeout', String(Math.min(left, 5)));
    if (!r.ok) return 'wait_failed';
    if (typeof r.json?.reason !== 'string') return 'invalid_wait_result';
    if (!['message', 'timeout'].includes(r.json.reason)) return r.json.reason;
    try { const dialog = findDialog(name); if (dialog) return tr`'${dialog}' 창`; } catch { /* 아직 화면이 없음 */ }
  }
}

/** 지금 터미널을 PM으로 쓴다. 끝날 때까지 기다린다. */
function startPm(slot) {
  if (!process.stdin.isTTY) die(tr`up pm 은 사용자가 Herdr 앱의 터미널에서 직접 실행합니다`);
  process.on('SIGINT', () => {});   // Ctrl+C는 안에서 도는 CLI가 처리한다
  const [program, ...args] = commandOf(slot);
  // npm이 만든 .cmd 는 cmd.exe 를 거쳐야 실행된다.
  const r = /\.(cmd|bat)$/i.test(program) ? spawnSync(system32('cmd.exe'), ['/d', '/c', program, ...args], { cwd: ROOT, stdio: 'inherit' }) : spawnSync(program, args, { cwd: ROOT, stdio: 'inherit' });
  if (r.error) die(tr`${program} 를 실행하지 못했습니다: ${r.error.message}`);
  return r.status ?? 1;
}

await run(async () => {
  const options = parseArgs(argv);
  ME = requireHerdr();
  if (!process.env.HC_TERMINAL_SOCKET) die(tr`HC_TERMINAL_SOCKET 없음: Herdr 앱 실행 환경을 확인하세요`);
  const caller = memberRole(terminal(ME), rolesOf(ROOT));
  if (caller && caller !== 'pm') die(tr`팀원(${caller}) 터미널에서는 팀을 띄우거나 바꾸지 않습니다. PM에게 요청하세요.`);
  mkdirSync(join(ROOT, '.hc', 'reports'), { recursive: true });
  modes = readModes();
  const slots = slotsOf(options);
  for (const slot of slots) {
    const { role, ai, on } = slot;
    if (options.apply && !on) continue;
    if (!which(ai)) die(tr`필요한 명령 없음: ${ai} (${tr(slot.label)}. 다른 AI를 쓰려면 task team set roles.${role}.ai <claude|codex|agy>)`);
    if (ai === 'claude' && role !== 'pm' && !existsSync(claudeSettings(slot))) die(tr`권한 파일 없음: ${claudeSettings(slot)}`);
    if (!Object.hasOwn(ROLES, role) && !existsSync(join(ROOT, '.hc', 'prompts', `${slot.prompt}.md`))) die(tr`${tr(slot.label)} 의 프롬프트 파일이 없습니다: .hc/prompts/${slot.prompt}.md`);
  }
  if (options.pm) return startPm(slots[0]);
  if (!WIN && !which('ego-browser')) warn(tr`ego-browser 없음. 브라우저 QA 전에 설치하세요.`);

  const listed = hc('ls');
  if (!listed.ok || !Array.isArray(listed.json?.terminals)) die(tr`hc ls 조회 실패: ${listed.err}`);
  let { terminals } = listed.json;
  // 이름이 겹치면 '-<내 주소>'(그래도 겹치면 '-2'…)를 붙인다. 붙은 이름도 다음 실행에서 재사용한다.
  const mine = (base) => terminals.filter((t) => t.parent === ME && t.name && (t.name === base || new RegExp(`^${base}-${ME}(-\\d+)?$`).test(t.name)));
  const freeName = (base) => {
    const taken = new Set(terminals.map((t) => t.name));
    let name = base;
    for (let i = 1; taken.has(name); i++) name = `${base}-${ME}${i > 1 ? `-${i}` : ''}`;
    if (name.length > 32) die(tr`터미널 이름이 32자를 초과함: ${name}`);
    return name;
  };
  const where = terminal(ME)?.labels?.where;
  const started = [], lost = [];
  const start = (slot) => {
    const name = freeName(`${PREFIX}-${slot.role}`);
    const r = hc('run', '--bg', '--name', name, '--cwd', ROOT, '--label', `${ROLE_LABEL}=${slot.role}`, ...(where ? ['--label', `where=${where}`] : []), '--', ...commandOf(slot));
    if (r.ok) started.push({ name, slot });
    return r;
  };
  let closed = 0, kept = 0;
  if (options.apply) {
    // 설정에서 뺀 역할의 터미널은 띄울 때 붙인 라벨로 찾아 '사용 끔'처럼 닫는다.
    const known = new Set(slots.map((slot) => slot.role));
    const gone = terminals.filter((t) => t.parent === ME && t.name?.startsWith(`${PREFIX}-`)).map((t) => terminal(t.address)?.labels?.[ROLE_LABEL]).filter((role) => role && !known.has(role));
    slots.push(...[...new Set(gone)].map((role) => ({ role, label: role, on: false })));
    const found = slots.map((slot) => ({ slot, label: tr(slot.label), list: mine(`${PREFIX}-${slot.role}`) }));
    for (const { label, list } of found) if (list.length > 1) die(tr`${label} 터미널이 여러 개입니다 (${list.map((t) => t.address).join(' ')}). 하나만 남기고 다시 실행하세요.`);
    // 한 명씩 닫고 바로 띄운다. 하나가 실패해도 나머지는 계속한다.
    for (const { slot, label, list } of found) {
      const data = list.length ? terminal(list[0].address) : null;
      if (!data || data.state !== 'live' || (slot.role === 'art' && !slot.on)) continue;   // 아트는 꺼 두어도 PM이 필요할 때 띄운 것일 수 있다
      const why = !slot.on ? tr`사용 끔` : runningAi(data) !== slot.ai ? tr`다른 AI` : launchProblem(data, slot);
      if (!why) continue;
      const task = openTaskOf(data.address), here = samePath(data.foreground?.cwd ?? data.cwd, ROOT);
      let dialog = null;   // 상태가 idle 로 보여도 권한·신뢰 창이 떠 있을 수 있다
      try { dialog = findDialog(data.address); } catch { dialog = tr`읽을 수 없는`; }
      if (!here || task || dialog || !['idle', 'done'].includes(statusOf(data))) {
        console.log(tr`${label}: ${!here ? tr`이 프로젝트 폴더에서 도는 터미널이 아니라` : task ? tr`작업 ${task} 의 보고 전이라` : statusOf(data) === 'working' ? tr`작업 중이라` : dialog ? tr`화면에 '${dialog}' 창이 있어` : tr`화면에 확인할 창이 있을 수 있어`} 그대로 두었습니다. ${here ? tr`끝난 뒤 다시 적용하세요.` : ''}`);
        kept++;
        continue;
      }
      const kill = hc('kill', data.address);
      if (!kill.ok) { lost.push(tr`${label} 터미널(${data.address})을 닫지 못해 예전 설정으로 남아 있습니다: ${kill.err}`); continue; }
      closed++;
      terminals = terminals.filter((t) => t.address !== data.address);   // 닫은 터미널의 이름을 다시 쓴다
      if (!slot.on) { console.log(tr`${label}: 사용을 꺼서 닫았습니다.`); continue; }
      const r = start(slot);
      if (r.ok) console.log(tr`${label}: ${AIS[slot.ai].label} ${slot.model ?? tr`기본 모델`}(으)로 새로 띄웠습니다.`);
      else lost.push(tr`${label}을(를) 닫은 뒤 다시 띄우지 못했습니다: ${r.err}. 적용을 다시 눌러도 열리지 않으니 PM 터미널에서 .hc/up.sh(Windows .hc\\up.ps1)를 실행하세요.`);
    }
  }
  const missing = options.apply ? [] : slots.filter((slot) => {
    const found = mine(`${PREFIX}-${slot.role}`);
    if (found.length > 1) die(tr`${slot.role} 하위 터미널이 여러 개입니다 (${found.map((t) => t.address).join(' ')}). 하나만 남기고 다시 실행하세요.`);
    if (found.length && !usable(found[0].address, slot, '재사용')) die(tr`기존 터미널에 문제가 있어 아무것도 새로 띄우지 않았습니다.`);
    return !found.length;
  });

  for (const slot of missing) {
    const r = start(slot);
    if (!r.ok) die(tr`${slot.role} 기동 실패: ${r.err}. 이번 실행에서 이미 띄운 터미널: ${started.map((s) => s.name).join(' ') || tr`없음`}`);
  }
  const failed = started.filter(({ name, slot }) => !usable(name, slot, settle(name)));
  if (options.apply) {
    lost.forEach(warn);
    if (!closed && !kept && !lost.length) console.log(tr`새로 띄울 봇이 없습니다. 봇 안에서 직접 바꾼 모델은 그 봇을 닫고 다시 띄워야 바뀝니다.`);
    return failed.length || lost.length ? 1 : 0;
  }
  for (const t of hc('ls').json?.terminals ?? []) if (t.parent === ME) console.log(`${t.address} ${t.name} ${t.agent} ${t.status?.state ?? t.status ?? '-'}`);
  return failed.length ? 1 : 0;
});
