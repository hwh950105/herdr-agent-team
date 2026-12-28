#!/usr/bin/env node
// [hc-task] 보내기·기다리기·보고 확인. PM이 쓴다. macOS·Windows 공통이며 task.sh·task.ps1 은 이 파일을 부르기만 한다.
//   send  <대상> <작업ID> [지시문파일] [--fix-of <이전ID>]  본문(파일이 없으면 표준입력)에 머리줄과 '필수 마무리'를 붙여 보낸다
//   wait  <작업ID> [초]    대상의 그 차례가 끝날 때까지 기다린 뒤 보고 파일을 확인한다(기본 1800초)
//   nudge <작업ID>         보고 없이 멈춘 대상에게 이어서 끝내고 보고하라고 다시 보낸다(최대 2번)
//   test|check|verify|release|claim|status ...   검사 실행·범위 검사·확정(scope.mjs)
//   --changed-ok <명령> ...  커밋하지 않은 팀 도구(.hc 스크립트·harness.json)로도 실행한다. 직접 고친 것을 시험할 때만 쓴다
//   prompts | team | doctor ...                  프롬프트·운영 설정·진단. Herdr 앱 밖에서도 된다
// wait 종료 코드: 0 보고 있음 / 2 보고 누락(차례는 끝남) / 3 시간 초과(아직 작업 중) / 4 점검 필요(승인 창·종료 등. 보고가 있어도 같다) / 1 오류
// send·nudge 종료 코드: 0 보냄(차례 시작 확인) / 5 제출 여부 확인 필요 / 6 보내지 않음(범위 겹침·수정 한도·작업 방식 등, scope.mjs) / 8 보내지 않음(담당 파일 줄이 없거나 해석 불가) / 1 오류
// 보고 메시지(hc send)는 빠질 수 있으므로 완료 판단은 보고 파일(.hc/reports/<작업ID>.md)로 한다.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join, relative, sep } from 'node:path';
import { changedTools, gitMissing, say } from './guard.mjs';

// 샌드박스 안의 팀원이 고친 스크립트나 검사 명령을 PM이 샌드박스 밖에서 실행하지 않게, 다른 .hc 스크립트를 불러오기 전에 본다.
const argv = process.argv.slice(2);
const changedOk = argv[0] === '--changed-ok';
if (changedOk) argv.shift();
function refuseChanged() {
  // git이 없으면 비교할 수 없어 거부하되, 무엇이 없는지 알려 주는 doctor 만 돌게 한다.
  if (changedOk || (argv[0] === 'doctor' && gitMissing())) return;
  const changed = changedTools();
  if (changed.length) {
    console.error(say(`경고: 팀 도구가 커밋된 내용과 달라 실행하지 않았습니다: ${changed.join(', ')}. 누가 왜 바꿨는지 git diff 로 확인하고, 맞으면 커밋한 뒤 다시 실행하세요. 직접 고친 것을 커밋 전에 시험할 때만 명령 앞에 --changed-ok 를 붙이세요.`, `Warning: not run, because team tools differ from the committed version: ${changed.join(', ')}. Check with git diff who changed them and why. If the change is right, commit it and run this again. Put --changed-ok before the command only to try your own change before committing it.`));
    process.exit(1);
  }
}
refuseChanged();
const { memberRole, recordsDir, roleOf, rolesOf } = await import('./team.mjs');
const { DETAILS, needsBrowser, tr } = await import('./messages.mjs');
const { ROOT, WIN, Stop, die, findDialog, hc, requireHerdr, run, sleep, statusOf, terminal } = await import('./hc.mjs');

const TASKS = join(ROOT, '.hc', 'tasks');
const REPORTS = join(ROOT, '.hc', 'reports');
const CMD = WIN ? '.hc\\task.ps1' : '.hc/task.sh';
let ME;

const checkId = (id) => { if (!/^[A-Za-z0-9._-]+$/.test(id ?? '')) die(tr`작업ID는 영문·숫자·._- 만 쓸 수 있습니다: ${id}`); return id; };
const taskFile = (id, ext) => join(TASKS, `${id}.${ext}`);
const reportFile = (id) => join(REPORTS, `${id}.md`);
const hasReport = (id) => { try { return statSync(reportFile(id)).size > 0; } catch { return false; } };

/** .hc 의 스크립트 실행. capture 면 표준출력을 돌려주고, 아니면 화면에 그대로 낸다. */
function node(script, args, capture = false) {
  refuseChanged();   // wait 는 오래 기다리므로 그사이 바뀐 스크립트를 실행하지 않게 부를 때마다 본다
  const r = spawnSync(process.execPath, [join(ROOT, '.hc', script), ...args], { stdio: ['ignore', capture ? 'pipe' : 'inherit', 'inherit'], encoding: 'utf8', maxBuffer: 1 << 28, windowsHide: true });
  if (r.error) die(tr`${script} 를 실행하지 못했습니다: ${r.error.message}`);
  return { code: r.status ?? 1, out: (r.stdout ?? '').trimEnd() };
}

function footer(id) {
  return tr`
[필수 마무리 — 차례를 끝내기 전 마지막 두 행동]
1) 보고 본문을 ${reportFile(id)} 파일에 UTF-8로 쓴다. 첫 줄은 [hc-report] id=${id} status=done|failed|blocked
   둘째 줄부터 '## 요약'을 10줄 이내로: 결론, 실제 문제(파일:줄), 검증 결과 한 줄. PM은 보통 여기까지만 읽는다.
   그 아래 '## 상세'에 (역할에 정해진 보고 형식이 있으면 그 형식, 없으면) 변경 파일 / 검증(실행한 명령과 결과, 미검증 항목 포함) / 남은 위험. 긴 로그·diff 전문은 붙이지 않고 경로만 적는다.
2) 셸에서 실행: hc send ${ME} '[hc-report] id=${id} status=<상태> 요약: <한 줄> 상세: .hc/reports/${id}.md'
   요약 한 줄에는 ; | & $ \` ' 기호와 실행한 명령을 쓰지 않는다(명령은 1)의 파일에만 적는다. 보고가 권한 확인에 걸리거나 셸에서 실행되지 않게 한다).
- 단계가 여러 개면 모든 단계를 끝낸 뒤 한 번만 보고한다. 단계 사이에서 차례를 끝내지 않는다.
- 끝까지 못 하면(막힘·실패·범위 밖·질문) 그 시점까지의 결과로 status=blocked 또는 failed 보고를 한다. 끝까지 했고 제안이나 질문이 덧붙는 것은 done이다.
- 보고 없이 차례를 끝내지 않는다. 읽기 전용 지시에서도 2)는 실행한다. hc send 가 실패하면 1)의 파일은 그대로 두고 화면에 [hc-report] 전송 실패 라고 쓴다.
- 착수·진행 상황을 hc send 로 따로 알리지 않는다. 지시한 쪽에 보내는 메시지는 마지막 보고 한 번뿐이다.`;
}

// ---------- 전송 기록(.env): TARGET·TURN(보낸 차례)·NUDGES, 제출을 확인하기 전에는 PENDING=1 ----------
function readEnv(id) {
  let text;
  try { text = readFileSync(taskFile(id, 'env'), 'utf8'); } catch { die(tr`보낸 기록이 없습니다: ${id}`); }
  const pick = (key) => text.match(new RegExp(`^${key}=(.*?)\\r?$`, 'm'))?.[1];
  return { target: pick('TARGET'), turn: Number(pick('TURN') || -1), nudges: Number(pick('NUDGES') || 0), pending: pick('PENDING') === '1' };
}
function writeEnv(id, { target, turn, nudges, pending }, first = false) {
  const text = `TARGET=${target}\nTURN=${turn}\nNUDGES=${nudges}\n${pending ? 'PENDING=1\n' : ''}`;
  if (first) {
    try { writeFileSync(taskFile(id, 'env'), text, { flag: 'wx' }); }
    catch (e) { die(e.code === 'EEXIST' ? tr`이미 전송 기록이 있는 작업입니다: ${id}` : tr`전송 기록을 쓰지 못했습니다: ${e.message}`); }
    return;
  }
  const tmp = taskFile(id, `env.${process.pid}.tmp`);
  writeFileSync(tmp, text);
  renameSync(tmp, taskFile(id, 'env'));
}

function refuseDialog(target) {
  const dialog = findDialog(target);
  if (dialog) die(tr`${target} 화면에 '${dialog}' 창이 떠 있습니다. 보내면 본문이 창에 입력됩니다. 사용자가 직접 고른 뒤 다시 보내세요`);
}

/** 기동 스크립트가 띄운 내 팀원인지 본다. 사용자 개인 터미널이나 다른 프로젝트의 팀원에게 지시가 가는 것을 막는다. */
function refuseStranger(data) {
  const role = roleOf(data.name, rolesOf(ROOT)), cwd = data.foreground?.cwd ?? data.cwd;
  const inside = () => { try { const rel = relative(realpathSync.native(ROOT), realpathSync.native(cwd)); return !isAbsolute(rel) && rel !== '..' && !rel.startsWith(`..${sep}`); } catch { return false; } };
  const why = !role || role === 'pm' ? tr`팀원 이름이 아님` : data.parent !== ME ? tr`이 PM이 띄운 터미널이 아님` : !inside() ? tr`작업 폴더가 이 프로젝트가 아님: ${cwd ?? '-'}` : null;
  if (why) die(tr`${data.address} (${data.name ?? tr`이름 없음`}) 에는 작업을 보내지 않습니다(${why}). 기동 스크립트로 띄운 팀원에게만 보내세요`);
}

/** 상대가 차례를 시작했는지(working 또는 차례 증가) 확인한다. */
async function submitted(target, before) {
  for (let tries = 0; ; tries++) {
    for (const end = Date.now() + 6000; Date.now() < end; await sleep(700)) {
      const data = terminal(target);
      if (!data) return false;
      if (statusOf(data) === 'working' || (data.turn ?? 0) > before) return true;
      if (!['idle', 'done'].includes(statusOf(data))) return false;
    }
    // Windows에서는 붙여넣기 뒤 Enter를 놓칠 때가 있어(입력란에 본문만 남음) 두 번까지 다시 누른다. 창이 떠 있으면 누르지 않는다.
    if (!WIN || tries >= 2 || findDialog(target)) return false;
    console.error(tr`알림: ${target} 이(가) 지시를 시작하지 않아 Enter를 다시 누릅니다 (${tries + 1}/2)`);
    hc('keys', target, 'enter');
  }
}

/** 보내고 제출을 확인해 기록을 확정한다. 전송 도중 끊겨도 같은 ID를 다시 쓰지 못하게 미확인 기록부터 남긴다. */
async function deliver(id, target, message, nudges) {
  const data = terminal(target);
  if (data?.address !== target || data.state !== 'live' || !['idle', 'done'].includes(statusOf(data))) die(tr`${target} 에 작업을 보낼 수 있는 상태가 아닙니다`);
  refuseStranger(data);
  refuseDialog(target);
  const before = data.turn ?? 0;
  writeEnv(id, { target, turn: before, nudges, pending: true }, nudges === 0);
  const sent = hc('send', target, message);
  if (!sent.ok) die(tr`${target} 로 전송 실패${sent.err ? `(${sent.err})` : ''}. 전송 여부 미확인: ${id}. 화면과 보고 파일을 먼저 확인하세요`);
  if (!await submitted(target, before)) {
    console.log(tr`제출 여부 미확인: ${id}. hc read ${target} --lines 40 으로 화면을 확인하세요.`);
    throw new Stop(tr`${id} 의 예약과 기록은 그대로 둡니다. 시작되면 wait 가 확정합니다`, 5);
  }
  confirmReservation(id);   // 기록 확정보다 먼저: 사이에서 끊기면 PENDING 이 남아 wait 가 다시 확정한다
  writeEnv(id, { target, turn: sent.json?.turn ?? before, nudges });
}

function confirmReservation(id) {
  if (!existsSync(join(recordsDir(ROOT), `${id}.scope.json`))) return;
  const { code } = node('scope.mjs', ['sent', id]);
  if (code) throw new Stop(tr`전송은 됐지만 예약 확정에 실패했습니다: ${id}. 중복 전송하지 말고 기록과 화면을 확인하세요`, code);
}
/** 제출 미확인 기록을 다시 판정한다. 상대가 다른 일을 시작한 것일 수 있으므로 차례가 시작됐고 화면에 이 작업의 머리줄이나 보고가 있을 때만 기록과 예약을 확정한다. */
function resolvePending(id) {
  const env = readEnv(id);
  if (!env.pending) return true;
  const data = terminal(env.target);
  if (!data || (statusOf(data) !== 'working' && (data.turn ?? 0) <= env.turn)) return false;
  if (!hasReport(id) && !hc('read', env.target, '--lines', '3000').text?.replace(/\s+/g, '').includes(`[hc-task]id=${id}from=`)) return false;   // 좁은 화면의 줄바꿈은 무시한다
  confirmReservation(id);
  writeEnv(id, { ...env, pending: false });
  return true;
}

async function send(args) {
  const at = args.indexOf('--fix-of');
  const fixOf = at < 0 ? null : checkId(args.splice(at, 2)[1]);
  if (args.length < 2 || args.length > 3) die(tr`사용법: ${CMD} send <대상> <작업ID> [지시문파일] [--fix-of <이전작업ID>]  (파일이 없으면 표준입력)`);
  const [name, id, file] = args;
  checkId(id);
  if (id.toLowerCase() === 'handoff') die(tr`작업ID ${id} 는 PM의 인수인계 파일(.hc/reports/handoff.md)과 겹쳐 쓸 수 없습니다`);
  if (existsSync(taskFile(id, 'env')) || existsSync(reportFile(id))) die(tr`이미 쓴 작업ID입니다: ${id} (새 작업ID를 쓰세요)`);
  let body;
  try { body = readFileSync(file ?? 0, 'utf8').replace(/^\uFEFF/, '').trimEnd(); } catch (e) { die(tr`지시문을 읽지 못했습니다: ${e.message}`); }
  if (!body) die(tr`지시문 본문이 비었습니다`);
  const data = terminal(name);
  if (data?.state !== 'live' || !data.address) die(tr`${name} 조회 실패(종료됐을 수 있음)`);
  refuseStranger(data);
  const target = data.address, status = statusOf(data);
  if (status === 'working') die(tr`${target} 작업 중입니다. 먼저 끝나기를 기다리세요`);
  if (!['idle', 'done'].includes(status)) die(tr`${target} 상태=${status}. hc read ${target} --lines 60 으로 화면을 확인하세요`);
  refuseDialog(target);
  // 쓰기 범위 예약(겹침·수정 횟수 검사, 기준선 저장). 거부되면 보내지 않는다. 수정 재지시·읽기 전용이면 머리말을 돌려준다.
  writeFileSync(taskFile(id, 'body'), `${body}\n`);
  const scope = node('scope.mjs', ['start', id, target, taskFile(id, 'body'), ...(fixOf ? ['--fix-of', fixOf] : []), ...(data.name ? ['--name', data.name] : [])], true);
  if (scope.code) { console.log(tr`보내지 않음(scope 거부, 코드 ${scope.code}): 위 메시지를 확인하세요.`); return scope.code; }
  const prompt = node('prompts.mjs', ['header', `${target} ${data.name ?? ''}`], true);
  if (prompt.code) die(tr`역할 프롬프트 머리말을 만들지 못해 보내지 않습니다(prompts validate 로 확인). 예약은 release 로 푸세요`);
  const browser = needsBrowser(body) ? tr`[브라우저 검증] 시작 전에 ${join(ROOT, '.hc', 'docs', 'browser-qa.md')} 를 끝까지 읽고 그 규칙을 따른다.` : '';
  const message = [`[hc-task] id=${id} from=${ME}`, browser, prompt.out, scope.out, body, footer(id)].filter(Boolean).join('\n');
  writeFileSync(taskFile(id, 'md'), `${message}\n`);   // 원문 보관: 다시 보낼 때 상대가 다시 읽을 수 있게
  await deliver(id, target, message, 0);
  console.log(tr`보냄: ${target} id=${id}. 기다리기: ${CMD} wait ${id}`);
  return 0;
}

async function wait(args) {
  if (args.length < 1 || args.length > 2 || !/^\d+$/.test(args[1] ?? '0')) die(tr`사용법: ${CMD} wait <작업ID> [초]`);
  const id = checkId(args[0]);
  const { target } = readEnv(id);
  const deadline = Date.now() + Number(args[1] ?? 1800) * 1000;
  while (!resolvePending(id)) {
    // 머리줄이 화면에서 밀려났을 수 있으니, 일하는 중이면 끝나거나 보고가 생길 때까지 기다렸다가 다시 본다.
    const left = Math.ceil((deadline - Date.now()) / 1000);
    if (left > 0 && statusOf(terminal(target)) === 'working') { hc('wait', target, '--timeout', String(Math.min(left, 300))); await sleep(500); continue; }
    console.log(tr`점검 필요: ${id} 제출 여부 미확인. ${reportFile(id)} 및 hc read ${target} --lines 40 을 확인하세요. 미실행이 확실하면 ${CMD} release ${id} 미전송 후 새 ID로 보내세요`);
    return 4;
  }
  const { turn } = readEnv(id);
  for (;;) {
    const data = terminal(target), status = statusOf(data);
    // 보고 파일이 먼저 생겨도 그 차례가 끝날 때까지는 기다린다(마무리 중일 수 있음).
    if (hasReport(id) && status !== 'working') break;
    if (!data) { console.log(tr`점검 필요: ${target} 조회 실패(종료됐을 수 있음). hc ls --all 로 확인하세요`); return 4; }
    // 승인 창에서 멈춘 것을 '보고 누락'으로 오판하지 않게 차례 종료보다 먼저 본다.
    if (!['working', 'idle', 'done'].includes(status)) {
      console.log(tr`점검 필요: ${target} 상태=${status} (승인·신뢰 창일 수 있음). hc read ${target} --lines 60 으로 보고 사용자에게 알리세요`);
      agyLogSummary(id, target);
      return 4;
    }
    if (status !== 'working' && (data.turn ?? 0) > turn) break;
    const left = Math.ceil((deadline - Date.now()) / 1000);
    if (left <= 0) { console.log(tr`시간 초과: ${target} 아직 끝나지 않았습니다(완료 아님). 다시 ${CMD} wait ${id}`); return 3; }
    if (status === 'working') hc('wait', target, '--timeout', String(Math.min(left, 300)));
    else await sleep(2000);   // 아직 지시를 받기 전(차례가 넘어가기 전)
  }
  if (!hasReport(id)) {
    console.log(tr`보고 누락: ${target} 의 차례가 끝났지만 ${reportFile(id)} 가 없습니다. 화면 마지막 부분:`);
    console.log(hc('read', target, '--lines', '40').text.split('\n').filter((l) => l.trim()).slice(-15).join('\n'));
    agyLogSummary(id, target);
    console.log(tr`→ 화면에 결과만 남기고 멈춘 것입니다. ${CMD} nudge ${id} 로 이어서 끝내고 보고하라고 보내세요.`);
    return 2;
  }
  const [first, ...rest] = readFileSync(reportFile(id), 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/);
  const m = first.match(/^\[hc-report\] id=([A-Za-z0-9._-]+) status=(done|failed|blocked)(?:\s|$)/);
  if (m?.[1] !== id) { console.log(tr`점검 필요: 보고 헤더 또는 작업 ID 불일치. 파일: ${reportFile(id)}`); return 4; }
  console.log(tr`보고 있음: ${first}\n파일: ${reportFile(id)}`);
  // 요약만 보여 준다('## 상세' 전까지, 최대 12줄). 상세는 필요할 때만 파일을 연다.
  const detail = rest.findIndex((l) => DETAILS.test(l));
  const summary = (detail < 0 ? rest : rest.slice(0, detail)).slice(0, 12).join('\n').trimEnd();
  if (summary) console.log(summary);
  agyLogSummary(id, target);
  const status = statusOf(terminal(target));
  if (!['idle', 'done'].includes(status)) {
    console.log(tr`점검 필요: 보고 파일은 있지만 ${target} 상태=${status} (보고 명령 승인 창일 수 있음). hc read ${target} --lines 40 으로 보고 사용자에게 알리세요`);
    return 4;
  }
  // 끝난 읽기 전용 작업은 예약을 닫는다. 실패해도 보고 수신은 유효하다.
  if (existsSync(join(recordsDir(ROOT), `${id}.scope.json`))) node('scope.mjs', ['settle', id]);
  return 0;
}

async function nudge(args) {
  if (args.length !== 1) die(tr`사용법: ${CMD} nudge <작업ID>`);
  const id = checkId(args[0]);
  const { target, nudges } = readEnv(id);
  if (hasReport(id)) die(tr`이미 보고 파일이 있습니다: ${reportFile(id)}`);
  if (!resolvePending(id)) die(tr`제출 여부 미확인: ${id}. 화면을 먼저 확인하세요`);
  if ((terminal(target)?.turn ?? 0) <= readEnv(id).turn) die(tr`이전 차례의 종료를 확인하지 못했습니다: ${id}`);
  if (nudges >= 2) die(tr`이미 2번 다시 보냈습니다. 화면을 확인하고 사용자에게 알리세요 (hc read ${target} --lines 100)`);
  await deliver(id, target, tr`[hc-task] id=${id} from=${ME} (이어서)
이 작업의 보고 파일이 아직 없다. 원래 지시 원문은 ${taskFile(id, 'md')} 에 있다. 그 지시의 남은 단계가 있으면 이어서 끝까지 하고, 이미 끝났으면 바로 보고한다.
${footer(id)}`, nudges + 1);
  console.log(tr`다시 보냄: ${target} id=${id}. 기다리기: ${CMD} wait ${id}`);
  return 0;
}

/** agy 작업이면 로그에서 그 작업 구간의 명령 실행·승인 창·샌드박스 밖 실행 횟수를 세어 보여 준다(종료 코드와 무관, agy 1.5.14 로그 기준 추정).
 *  Auto 모드는 샌드박스 밖 실행을 사람이 아니라 검토 에이전트가 승인할 수 있어서, 보고만으로는 우회 여부를 알 수 없다. */
function agyLogSummary(id, target) {
  if (terminal(target)?.status?.app !== 'antigravity') return;
  const dir = process.env.AGY_LOG_DIR || join(homedir(), '.gemini', 'antigravity-cli', 'log');
  const key = `[hc-task] id=${id} from=`;
  try {
    if (!existsSync(dir)) return;
    const logs = readdirSync(dir).filter((n) => /^cli-.*\.log$/.test(n)).map((n) => join(dir, n))
      .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
    const isTask = (line) => line.includes('HandleUserInput') && line.includes(key);
    let lines;
    const log = logs.find((f) => { const l = readFileSync(f, 'utf8').split('\n'); return l.some(isTask) && (lines = l); });
    if (!log) { console.log(tr`agy 로그: ${id} 기록을 찾지 못했습니다 (${dir})`); return; }
    // 구간: 이 작업의 머리줄이 든 입력부터 다른 작업의 머리줄 전까지. 명령마다 사람 승인 창 > 샌드박스 안 > 둘 다 없음 중 하나로 센다.
    let inside = false, command = null;
    const commands = [];
    for (const line of lines) {
      if (line.includes('HandleUserInput') && line.includes('[hc-task] id=')) inside = line.includes(key);
      if (!inside) continue;
      if (line.includes('Monitor agy_tool_safety FINISHED') && !/reason="(allowed_tool|unsupported_tool)/.test(line)) commands.push(command = {});
      if (line.includes('escapable binaries=') && command) command.sandbox = true;
      if (line.includes('Surfacing tool confirmation') && command) command.asked = true;
    }
    if (!commands.length) { console.log(tr`agy 로그: 명령 기록이 없어 샌드박스 밖 실행을 세지 못했습니다(agy 1.6.4는 이 기록을 남기지 않음). 필요하면 그 터미널 화면에서 확인하세요 — ${log}`); return; }
    const asked = commands.filter((c) => c.asked).length, boxed = commands.filter((c) => !c.asked && c.sandbox).length, outside = commands.length - asked - boxed;
    console.log(tr`agy 로그(추정): 명령 ${commands.length}회, 샌드박스 안 ${boxed}회, 사람 승인 창 ${asked}회, 승인 창 없이 샌드박스 밖 실행 ${outside}회 — ${log}`);
    if (outside) console.log(tr`  ↳ 승인 창 없이 샌드박스 밖에서 실행된 명령은 allow 규칙에 맞았거나 Auto 검토 에이전트가 승인한 것입니다. 필요하면 로그의 BypassSandbox 줄을 확인하세요.`);
  } catch (e) { console.log(tr`agy 로그 요약 실패: ${e.message}`); }
}

await run(async () => {
  const [cmd, ...args] = argv;
  if (['prompts', 'team', 'doctor'].includes(cmd)) return node(`${cmd}.mjs`, args).code;
  if (['test', 'check', 'verify', 'release', 'claim', 'status'].includes(cmd)) return node('scope.mjs', [cmd, ...args]).code;
  const command = { send, wait, nudge }[cmd];
  if (!command) die(tr`사용법: ${CMD} send <대상> <작업ID> [지시문파일] [--fix-of <이전ID>] | wait <작업ID> [초] | nudge <작업ID> | test|check|verify|release|claim|status ... | prompts [list|validate|show <역할>] | team | doctor [--json]`);
  ME = requireHerdr();
  const role = command === wait ? null : memberRole(terminal(ME), rolesOf(ROOT));   // 금지 목록은 실행 표기를 다 막지 못하므로 여기서도 거부한다
  if (role && role !== 'pm') die(tr`${cmd} 는 PM만 실행합니다(지금 터미널: ${role}). 필요하면 보고에 적어 PM에게 요청하세요.`);
  for (const dir of [TASKS, REPORTS]) mkdirSync(dir, { recursive: true });
  return command(args);
});
