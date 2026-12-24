#!/usr/bin/env node
// "에이전트 설정"의 적용 버튼: .hc/team.json 만 커밋한 뒤 프로젝트의 `up --apply`로 설정이 바뀐 팀원만 새로 띄운다.
//   node apply.mjs --root <프로젝트> [--pm <PM 터미널 주소>]
// 이 프로그램은 샌드박스 밖에서 돈다. 프로젝트 폴더의 스크립트는 에이전트가 고칠 수 있으므로 실행하지 않고, 커밋된 .hc/*.mjs 를 프로젝트 밖에 꺼내 그 사본을 실행한다.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { devNull, homedir } from 'node:os';
import { delimiter, dirname, isAbsolute, join, relative, sep } from 'node:path';
import { loadTeam } from './team.mjs';

const stop = (message) => { console.error(message); process.exit(1); };
const args = process.argv.slice(2);
const valueOf = (flag) => { const i = args.indexOf(flag); return i < 0 ? null : args[i + 1] ?? null; };
if (!valueOf('--root')) stop('사용법: apply.mjs --root <프로젝트> [--pm <주소>]');
const root = realpathSync.native(valueOf('--root')), pm = valueOf('--pm');
const SAFE_CWD = dirname(process.execPath);
// 에이전트가 고칠 수 있는 프로젝트 안의 git·hc는 실행하지 않는다.
const outside = (d) => { try { d = realpathSync.native(d); } catch { return false; } const rel = relative(root, d); return isAbsolute(rel) || rel === '..' || rel.startsWith(`..${sep}`); };
const env = { ...process.env, LC_ALL: 'C', PATH: (process.env.PATH ?? '').split(delimiter).filter((d) => isAbsolute(d) && outside(d)).join(delimiter) };
const call = (command, list, timeout = 20000, more = {}) => spawnSync(command, list, { cwd: SAFE_CWD, env: { ...env, ...more }, encoding: 'utf8', timeout, windowsHide: true });
// hook은 프로젝트 안의 파일일 수 있어(husky 등) 실행하지 않는다.
const GIT = ['-C', root, '--no-replace-objects', '-c', 'core.fsmonitor=false', '-c', `core.hooksPath=${devNull}`];
const git = (...list) => call('git', [...GIT, ...list]);
// 저장소 설정의 필터(filter.*.clean 등)는 임의의 프로그램이고, git은 파일 목록을 저장할 때도 부른다. 모두 빈 값으로 덮어 끈다.
const filters = git('config', '-z', '--name-only', '--get-regexp', '^filter\\.');
if (![0, 1].includes(filters.status)) stop(`git 설정을 읽지 못했습니다: ${(filters.stderr || filters.error?.message || '').trim().slice(0, 200)}`);
const keys = [...new Set(filters.stdout.split('\0').filter(Boolean))];
Object.assign(env, { GIT_CONFIG_COUNT: String(keys.length) }, ...keys.map((k, i) => ({ [`GIT_CONFIG_KEY_${i}`]: k, [`GIT_CONFIG_VALUE_${i}`]: k.endsWith('.required') ? 'false' : '' })));

const TEAM = '.hc/team.json';
const text = (r, message) => { if (r.status !== 0) stop(`${message}: ${(r.stderr || r.error?.message || '응답 없음').trim().slice(0, 200)}`); return r.stdout.trim(); };
let settings;
try {
  if (!loadTeam(root)) stop('.hc/team.json 이 없습니다. 설정을 하나 바꾸면 만들어집니다.');
  settings = readFileSync(join(root, TEAM), 'utf8').replaceAll('\r\n', '\n');
} catch (e) { stop(e.message); }

const head = text(git('rev-parse', '--verify', 'HEAD^{commit}'), '커밋을 읽지 못했습니다. 템플릿 파일을 먼저 커밋하세요');
const scripts = text(git('ls-tree', head, '.hc/'), '커밋된 기동 스크립트를 읽지 못했습니다').split('\n')
  .map((l) => l.match(/^100\d+ blob (\w+)\t\.hc\/([\w-]+\.mjs)$/)).filter(Boolean)
  .map(([, id, name]) => { const r = git('cat-file', 'blob', id); if (r.status !== 0) stop(`커밋된 ${name} 을 읽지 못했습니다.`); return { name, code: r.stdout }; });
const up = scripts.find((s) => s.name === 'up.mjs')?.code;
if (!up) stop('기동 스크립트(.hc/up.mjs)가 커밋돼 있지 않습니다. 템플릿 파일을 먼저 커밋하세요.');
if (!up.includes("'--apply'") || !up.includes('HC_SCOPE_ROOT')) stop('이 프로젝트의 팀 템플릿이 옛 버전이라 적용 버튼을 쓸 수 없습니다. init.mjs --update 로 갱신하세요.');

// 사용자 설정 폴더(우회 승인 파일을 두는 곳). 임시 폴더는 샌드박스 에이전트도 쓸 수 있어 쓰지 않는다.
const config = process.platform === 'win32' ? process.env.APPDATA : process.env.XDG_CONFIG_HOME || join(homedir(), '.config');
if (!config || !outside(config)) stop('프로젝트 밖의 사용자 설정 폴더를 찾지 못했습니다.');
mkdirSync(join(config, 'hc-agents'), { recursive: true });
const work = mkdtempSync(join(config, 'hc-agents', 'apply-'));
process.on('exit', () => rmSync(work, { recursive: true, force: true }));

const saved = git('cat-file', 'blob', `${head}:./${TEAM}`);
if (saved.status !== 0 || saved.stdout.replaceAll('\r\n', '\n') !== settings) {
  for (const ref of ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'REBASE_HEAD']) if (git('rev-parse', '--verify', '-q', ref).status === 0) stop('병합·리베이스가 진행 중이라 커밋하지 않았습니다. 끝낸 뒤 다시 누르세요.');
  // git commit은 저장소 설정에 적힌 필터·서명 프로그램을 실행할 수 있어 쓰지 않는다. 임시 목록에 이 파일만 바꿔 커밋을 만든다.
  const failed = '설정을 커밋하지 못했습니다', index = { GIT_INDEX_FILE: join(work, 'index') };
  const plain = (more, ...list) => text(call('git', [...GIT, ...list], 20000, more), failed);
  writeFileSync(join(work, 'team.json'), settings);
  const blob = plain({}, 'hash-object', '-w', '--no-filters', join(work, 'team.json'));
  const entry = `100644,${blob},${plain({}, 'rev-parse', '--show-prefix')}${TEAM}`;
  plain(index, 'read-tree', head);
  plain(index, 'update-index', '--add', '--cacheinfo', entry);
  const commit = plain({}, 'commit-tree', plain(index, 'write-tree'), '-p', head, '-m', '에이전트 팀 설정 변경');
  // 사용자의 스테이징 목록을 먼저 맞춘다. 커밋한 뒤에 실패하면 옛 설정이 남아 다음 커밋이 설정을 되돌린다.
  plain({}, 'update-index', '--add', '--cacheinfo', entry);
  plain({}, 'update-ref', '-m', 'commit: 에이전트 팀 설정 변경', 'HEAD', commit, head);   // 그 사이 다른 커밋이 생겼으면 실패한다
  console.log(`설정을 커밋했습니다(${plain({}, 'rev-parse', '--abbrev-ref', 'HEAD')}).`);
}
if (!pm) { console.log('PM이 열려 있지 않아 봇은 건드리지 않았습니다.'); process.exit(0); }

// 앱에서 실행하면 HC_TERMINAL_SOCKET이 없다. 터미널을 하나 잠깐 띄워 값을 얻는다.
let probe = null;
try { probe = JSON.parse(call('hc', ['run', '--no-parent', '--cwd', SAFE_CWD, '--json', '--', process.execPath, '-e', 'console.log(process.env.HC_TERMINAL_SOCKET)']).stdout); } catch { /* 아래에서 알린다 */ }
if (probe?.address) call('hc', ['rm', probe.address]);
const socket = probe?.output?.trim();
if (!socket || socket === 'undefined') stop('Herdr 연결 정보를 읽지 못했습니다. PM에게 "팀 설정 적용해 줘"라고 요청하세요.');
mkdirSync(join(work, '.hc'));
for (const { name, code } of scripts) writeFileSync(join(work, '.hc', name), code);
const r = call(process.execPath, [join(work, '.hc', 'up.mjs'), '--apply'], 300000, { HC_SCOPE_ROOT: root, HC_TERMINAL_ID: pm, HC_TERMINAL_SOCKET: socket });
process.stdout.write(r.stdout ?? '');
if (r.status !== 0) stop((r.stderr ?? '').trim() || '기동 스크립트가 끝나지 않았습니다.');
