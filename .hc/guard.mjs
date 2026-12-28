// up.mjs·task.mjs 공용: 권한·규칙·스크립트가 커밋된 내용과 같은지 본다. 다른 .hc 스크립트를 불러오지 않는다. 직접 실행하지 않는다.
// 한계: 부르는 쪽(up·task)과 이 파일까지 고치면 막지 못하고, 검사 명령이 실행하는 프로젝트 코드는 보지 않는다.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, readdirSync, readlinkSync, realpathSync } from 'node:fs';
import { basename, delimiter, dirname, isAbsolute, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

// 관제실의 적용 버튼은 커밋에서 꺼낸 사본을 프로젝트 밖에서 실행하며 프로젝트 폴더를 HC_SCOPE_ROOT 로 알려 준다.
export const PROJECT = realpathSync.native(process.env.HC_SCOPE_ROOT || join(dirname(fileURLToPath(import.meta.url)), '..'));
const inProject = (dir) => { try { dir = realpathSync.native(dir); } catch { return false; } const rel = relative(PROJECT, dir); return !isAbsolute(rel) && rel !== '..' && !rel.startsWith(`..${sep}`); };
// 상대 경로와 프로젝트 안의 폴더(node_modules/.bin 등)는 에이전트가 고칠 수 있으므로 거기 있는 git·hc·CLI를 실행하지 않는다.
process.env.PATH = (process.env.PATH ?? '').split(delimiter).filter((d) => isAbsolute(d) && !inProject(d)).join(delimiter);
// 다음 기동에 적용되는 권한·규칙·스크립트. 커밋된 내용과 다르면 띄우지 않는다: 샌드박스 에이전트도 프로젝트 안 파일은 고칠 수 있어서,
// 몰래 넓힌 허용 목록이나 hook이 샌드박스 밖에서 실행되는 것을 막는다. git 저장소가 아니거나 첫 커밋 전이면 검사하지 않는다.
// 이 검사를 통과하기 전에는 다른 .hc 스크립트를 불러오지 않는다(up.mjs·task.mjs 의 동적 import).
const GUARDED = ['AGENTS.md', 'claude-qa-settings.json', 'claude-dev-settings.json', 'agy-settings.mac.json', 'agy-settings.win.json', 'harness.json', 'team.json', 'prompts', 'docs',
  'guard.mjs', 'hc.mjs', 'messages.mjs', 'up.mjs', 'task.mjs', 'harness.mjs', 'scope.mjs', 'team.mjs', 'prompts.mjs', 'doctor.mjs', 'up.sh', 'up.ps1', 'task.sh', 'task.ps1']
  .map((f) => `.hc/${f}`).concat('AGENTS.md', 'AGENTS.override.md', 'CLAUDE.md', 'CLAUDE.local.md', 'GEMINI.md', '.mcp.json', '.codex',
    ...['CLAUDE.md', 'settings.json', 'rules', 'agents', 'skills', 'commands', 'hooks', 'output-styles', 'workflows', 'loop.md', 'scheduled_tasks.json'].map((f) => `.claude/${f}`),
    // .agents 전체는 보지 않는다: 보고서·그림 같은 자료와 agy의 실행 기록도 여기에 쌓인다. AI가 지시·설정으로 읽는 것만 본다.
    ...['.agents', '.agent', '_agents', '_agent', '.gemini'].flatMap((d) => ['AGENTS.md', 'GEMINI.md', 'settings.json', 'config', 'extensions', 'skills', 'skills.json', 'rules', 'rules.json', 'workflows', 'agents', 'commands', 'plugins', 'plugins.json', 'hooks', 'hooks.json', 'mcp_config.json'].map((f) => `${d}/${f}`)),
    // Windows의 npm 설치 CLI(.cmd)는 node 를 이름만으로 불러 작업 폴더의 것을 먼저 실행한다(PATHEXT 순서. .js 는 npm이 뺀다).
    ['com', 'exe', 'bat', 'cmd', 'vbs', 'vbe', 'jse', 'wsf', 'wsh', 'msc', 'py', 'pyw'].map((ext) => `node.${ext}`));
// 아래 검사를 통과하기 전에는 messages.mjs 도 실행할 수 없어 설정의 글자만 읽어 언어를 고른다.
const english = (() => { try { return /"lang"\s*:\s*"en"/.test(readFileSync(join(PROJECT, '.hc', 'team.json'), 'utf8')); } catch { return false; } })();
export const say = (ko, en) => (english ? en : ko);
// Windows는 PATH보다 작업 폴더의 git.exe 를 먼저 실행하므로 프로젝트 폴더에서 부르지 않고 -C 로 지정한다.
const git = (...args) => spawnSync('git', ['-C', PROJECT, '-c', 'core.quotepath=false', '-c', 'core.fsmonitor=false', ...args], { cwd: dirname(process.execPath), env: { ...process.env, LC_ALL: 'C' }, encoding: 'utf8', windowsHide: true });
// settings.local.json 에 있어도 되는 항목. 나머지는 명령을 실행하거나(hooks·statusLine 등) 환경을 바꿀 수 있어 사람이 확인한다.
const LOCAL_KEYS = ['$schema', 'permissions', 'model', 'effortLevel', 'outputStyle', 'language', 'alwaysThinkingEnabled', 'attribution', 'includeCoAuthoredBy', 'spinnerTipsEnabled', 'enabledMcpjsonServers', 'disabledMcpjsonServers'];
/** 커밋된 내용과 다른 파일. 첫 커밋 전이면 알리고(quiet 이면 조용히) 빈 목록. */
export function changedGuarded({ files = GUARDED, quiet = false } = {}) {
  const head = git('rev-parse', '--verify', '-q', 'HEAD');
  const noRepo = /not a git repository/.test(head.stderr ?? '') && !existsSync(join(PROJECT, '.git'));
  // HEAD가 없는 브랜치를 가리켜도 1이므로, 커밋이 하나도 없는지까지 본다.
  const all = git('rev-list', '--all', '--max-count=1');
  if (noRepo || (head.status === 1 && all.status === 0 && !all.stdout.trim())) {
    if (!quiet) console.error(say('참고: 첫 커밋이 없어 권한 파일이 바뀌었는지 확인하지 못했습니다. 템플릿 파일을 커밋하면 다음부터 확인합니다.', 'Note: there is no first commit yet, so changes to permission files could not be checked. Commit the template files to enable the check.'));
    return [];
  }
  // 커밋된 내용의 해시와 파일의 원래 바이트를 직접 비교한다. git diff는 .gitattributes(인코딩·필터·ident)로 바꾼 뒤 비교하므로 고친 파일도 같다고 할 수 있다.
  const tree = git('--no-replace-objects', 'ls-tree', '-r', '-z', 'HEAD', '--', ...files);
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
  files.forEach(visit);
  changed.push(...[...committed.keys()].map((file) => `${file} ${say('(없어짐)', '(missing)')}`));
  if (files !== GUARDED) return changed;
  // 개인 설정이라 커밋하지 않는 파일. 명령을 실행하는 항목이 있으면 사람이 확인해야 한다.
  const local = join(PROJECT, '.claude', 'settings.local.json');
  if (existsSync(local)) {
    let extra;
    try { extra = Object.keys(JSON.parse(readFileSync(local, 'utf8').replace(/^\uFEFF/, ''))).filter((k) => !LOCAL_KEYS.includes(k)); } catch { extra = [say('해석할 수 없음', 'cannot be parsed')]; }
    if (extra.length) changed.push(`.claude/settings.local.json ${say(`(확인이 필요한 항목: ${extra.join(', ')}. 직접 넣은 것이면 사용자 설정 ~/.claude/settings.json 으로 옮기세요)`, `(entries to review: ${extra.join(', ')}. If you added them, move them to your user settings ~/.claude/settings.json)`)}`);
  }
  return changed;
}

/** task 가 샌드박스 밖에서 실행하는 것: .hc 의 스크립트와 검사 명령. 설정·프롬프트·문서는 실행하지 않으므로 up 에서만 본다. */
// git이 설치돼 있지 않으면 비교할 것이 없으므로 통과시킨다(무엇이 없는지 알려 주는 doctor도 돌아야 한다). up 은 이때도 거부한다.
export const changedTools = () => (git('--version').error?.code === 'ENOENT' ? [] : changedGuarded({ files: GUARDED.filter((f) => /^\.hc\/([\w-]+\.(mjs|sh|ps1)|harness\.json)$|^node\./.test(f)), quiet: true }));
