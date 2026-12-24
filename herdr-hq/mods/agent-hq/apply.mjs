#!/usr/bin/env node
// "에이전트 설정"의 적용 버튼: .hc/team.json 만 커밋한 뒤 프로젝트의 `up --apply`로 설정이 바뀐 팀원만 새로 띄운다.
//   node apply.mjs --root <프로젝트> [--pm <PM 터미널 주소>]
// 이 프로그램은 샌드박스 밖에서 돈다. 프로젝트의 스크립트는 커밋된 내용과 같을 때만 실행한다(나머지 파일은 up.mjs가 스스로 검사한다).
import { spawnSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { devNull } from 'node:os';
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
const git = (...list) => call('git', ['-C', root, '-c', 'core.fsmonitor=false', '-c', `core.hooksPath=${devNull}`, ...list]);

const TEAM = '.hc/team.json', UP = '.hc/up.mjs';
try { if (!loadTeam(root)) stop('.hc/team.json 이 없습니다. 설정을 하나 바꾸면 만들어집니다.'); } catch (e) { stop(e.message); }

const committed = git('rev-parse', '--verify', '-q', `HEAD:./${UP}`), actual = git('hash-object', '--path', UP, join(root, UP));
if (committed.status !== 0 || actual.status !== 0) stop('기동 스크립트(.hc/up.mjs)가 커밋돼 있는지 확인하지 못했습니다. 템플릿 파일을 먼저 커밋하세요.');
if (committed.stdout.trim() !== actual.stdout.trim()) stop('기동 스크립트(.hc/up.mjs)가 커밋된 내용과 다릅니다. git diff 로 확인하고 커밋한 뒤 다시 누르세요.');
if (!readFileSync(join(root, UP), 'utf8').includes("'--apply'")) stop('이 프로젝트의 팀 템플릿이 옛 버전이라 적용 버튼을 쓸 수 없습니다. init.mjs --update 로 갱신하세요.');

const status = git('status', '--porcelain', '--', TEAM);
if (status.status !== 0) stop(`git 상태를 읽지 못했습니다: ${status.stderr.trim().slice(0, 200)}`);
if (status.stdout) {
  if (status.stdout.startsWith('??')) git('add', '--', TEAM);
  const r = git('commit', '--no-verify', '-q', '-m', '에이전트 팀 설정 변경', '--only', '--', TEAM);
  if (r.status !== 0) stop(`설정을 커밋하지 못했습니다: ${(r.stderr || r.stdout || '응답 없음').trim().slice(0, 200)}`);
  console.log(`설정을 커밋했습니다(${git('rev-parse', '--abbrev-ref', 'HEAD').stdout.trim()}).`);
}
if (!pm) { console.log('PM이 열려 있지 않아 봇은 건드리지 않았습니다.'); process.exit(0); }

// 앱에서 실행하면 HC_TERMINAL_SOCKET이 없다. 터미널을 하나 잠깐 띄워 값을 얻는다.
let probe = null;
try { probe = JSON.parse(call('hc', ['run', '--no-parent', '--cwd', SAFE_CWD, '--json', '--', process.execPath, '-e', 'console.log(process.env.HC_TERMINAL_SOCKET)']).stdout); } catch { /* 아래에서 알린다 */ }
if (probe?.address) call('hc', ['rm', probe.address]);
const socket = probe?.output?.trim();
if (!socket || socket === 'undefined') stop('Herdr 연결 정보를 읽지 못했습니다. PM에게 "팀 설정 적용해 줘"라고 요청하세요.');
const r = call(process.execPath, [join(root, UP), '--apply'], 200000, { HC_TERMINAL_ID: pm, HC_TERMINAL_SOCKET: socket });
process.stdout.write(r.stdout ?? '');
if (r.status !== 0) stop((r.stderr ?? '').trim() || '기동 스크립트가 끝나지 않았습니다.');
