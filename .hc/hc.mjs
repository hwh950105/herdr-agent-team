// up.mjs·task.mjs 공용: Herdr의 hc 명령을 부르고 JSON 결과를 읽는다. 의존성 없음(Node 18+). 직접 실행하지 않는다.
import { spawnSync } from 'node:child_process';
import { realpathSync, statSync } from 'node:fs';
import { delimiter, dirname, isAbsolute, join, relative, sep, win32 } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tr } from './messages.mjs';

export const WIN = process.platform === 'win32';
/** 외부 프로그램을 부를 때의 작업 폴더. Windows는 PATH보다 작업 폴더의 실행 파일을 먼저 찾으므로 프로젝트 폴더에서 부르지 않는다. */
export const SAFE_CWD = dirname(process.execPath);
export const ROOT = realpathSync.native(process.env.HC_SCOPE_ROOT || join(dirname(fileURLToPath(import.meta.url)), '..'));

/** 사용자에게 보여 주고 끝낼 오류. */
export class Stop extends Error { constructor(message, code = 1) { super(message); this.code = code; } }
export const die = (message) => { throw new Stop(message); };
export const warn = (message) => console.error(tr`경고: ${message}`);
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 최상위에서 부른다. Stop은 메시지만, 나머지 오류는 스택까지 보여 준다. */
export async function run(main) {
  try { process.exitCode = await main() ?? 0; }
  catch (e) {
    if (e instanceof Stop) warn(e.message); else console.error(e.stack ?? e);
    process.exitCode = e.code > 0 ? e.code : 1;
  }
}

/** Windows 기본 프로그램의 전체 경로. 이름만 쓰면 작업 폴더(프로젝트)에 심은 같은 이름의 파일이 먼저 실행된다. */
export const system32 = (name) => win32.join(process.env.SystemRoot || 'C:\\Windows', 'System32', name);

/** 실행 파일의 전체 경로. 없으면 null. Windows의 npm 전역 설치는 .cmd 이므로 .exe → .cmd → .bat 순으로 찾는다. */
export function which(name) {
  // 상대 경로와 프로젝트 안은 믿지 않는다(에이전트가 고칠 수 있다).
  const outside = (d) => { try { d = realpathSync.native(d); } catch { return false; } const rel = relative(ROOT, d); return isAbsolute(rel) || rel === '..' || rel.startsWith(`..${sep}`); };
  const dirs = (process.env.PATH ?? '').split(delimiter).filter((d) => isAbsolute(d) && outside(d));
  for (const ext of WIN ? ['.exe', '.cmd', '.bat'] : ['']) {
    for (const dir of dirs) {
      const file = join(dir, name + ext);
      try { if (statSync(file).isFile() && (WIN || statSync(file).mode & 0o111)) return file; } catch { /* 없음 */ }
    }
  }
  return null;
}

/** hc 실행 결과 { ok, text, err, json }. 파이프로 부르면 hc가 JSON으로 답한다(read 는 글). */
let hcPath;
export function hc(...args) {
  hcPath ??= which('hc') ?? die(tr`필요한 명령 없음: hc (Herdr 앱과 함께 설치되는 herdr-core)`);
  const r = spawnSync(hcPath, args, { cwd: SAFE_CWD, encoding: 'utf8', maxBuffer: 1 << 28, windowsHide: true });
  if (r.error) die(tr`hc 를 실행하지 못했습니다: ${r.error.message}`);
  let json = null;
  try { json = JSON.parse(r.stdout); } catch { /* 글로 답하는 명령 */ }
  return { ok: r.status === 0, text: r.stdout, err: r.stderr.trim(), json };
}
/** 터미널 정보. 조회하지 못하면 null. */
export const terminal = (target) => { const r = hc('get', target); return r.ok ? r.json : null; };
export const statusOf = (data) => data?.status?.state ?? '-';

export function requireHerdr() {
  if (!which('hc')) die(tr`필요한 명령 없음: hc (Herdr 앱과 함께 설치되는 herdr-core)`);
  if (!process.env.HC_TERMINAL_ID) die(tr`Herdr 앱 밖에서 실행 중입니다 (HC_TERMINAL_ID 없음). Herdr 앱 안의 터미널에서 실행하세요.`);
  return process.env.HC_TERMINAL_ID;
}

// 사람이 골라야 하는 창(권한·신뢰·명령 승인). Codex 첫 실행의 권한 선택 창은 떠 있어도 상태가 idle로 보이므로 화면으로 판단한다.
const DIALOG = /Update Model Permissions|Trust this folder|Do you trust the contents|Do you trust the files|Requesting permission for|Run this command\?|Hooks need review/;
// 짧고 흔한 문구는 화면 속 일반 글에 걸리지 않게 창이 뜨는 마지막 15줄에서만 본다.
const DIALOG_TAIL = /Update available|Update now|enter confirm|enter continue/;
/** 떠 있는 창의 문구 또는 null. 화면을 읽지 못하면 창이 없다고 보지 않고 멈춘다. */
export function findDialog(target) {
  const r = hc('read', target);
  if (!r.ok) die(tr`${target} 화면을 읽지 못했습니다. 입력 전에 상태와 화면을 확인하세요`);
  const tail = r.text.replace(/\n$/, '').split('\n').slice(-15).join('\n');
  return (r.text.match(DIALOG) ?? tail.match(DIALOG_TAIL))?.[0] ?? null;
}
