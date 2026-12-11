// Agent HQ 제어 계층(CONTRACT.md 7.5). 화면은 읽기만 하고, 복구 동작은 이 스크립트가 기존 작업·기동 스크립트를 불러 처리한다.
// 승인 창을 누르거나 권한 검사를 건너뛰지 않는다. 작업 파일을 지우거나 고치지 않고 .hc/ops/history.jsonl 에 덧붙이기만 한다.
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ID = /^[A-Za-z0-9._-]+$/;
const KEY = /^[A-Za-z0-9._:-]{1,160}$/; // 장애 key: 줄바꿈·[hc- 머리말을 메시지에 끼워 넣지 못하게
const ACTIONS = new Set(['recheck', 'nudge', 'retry', 'restart', 'report_pm', 'record']);
const MAX_FIX = 3; // scope.mjs 와 같은 재작업 한도(최종 판단은 scope.mjs 가 다시 한다)
const ROLE_SUFFIX = [['-art-codex', ['--art', 'codex']], ['-art-agy', ['--art', 'agy']], ['-codex', []], ['-agy', []], ['-qa', ['--qa']]];

function defaultExec(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true, timeout: opts.timeout ?? 120000, env: opts.env, input: opts.input, cwd: opts.cwd });
  return { code: r.error ? -1 : r.status ?? -1, stdout: r.stdout ?? '', stderr: (r.stderr ?? '') + (r.error ? String(r.error.message) : '') };
}

function parseArgs(argv) {
  const [dir, action, ...rest] = argv;
  const o = { dir, action, confirm: false };
  for (let i = 0; i < rest.length; i++) {
    const k = rest[i];
    if (k === '--confirm') { o.confirm = true; continue; }
    const v = rest[i + 1];
    if (!['--lead', '--task', '--target', '--key', '--state'].includes(k) || v == null) throw new Error(`알 수 없는 인자: ${k}`);
    o[k.slice(2)] = v; i++;
  }
  return o;
}

const readText = (p) => { try { return readFileSync(p, 'utf8').replace(/^﻿/, ''); } catch { return null; } };
const readJson = (p) => { try { return JSON.parse(readText(p)); } catch { return null; } };
const envVar = (text, k) => text?.match(new RegExp(`^${k}=([^\\r\\n]*)`, 'm'))?.[1].trim() ?? null;

function taskInfo(hc, id) {
  const t = join(hc, 'tasks', id);
  const env = readText(`${t}.env`);
  const report = readText(join(hc, 'reports', `${id}.md`));
  const status = report?.split(/\r?\n/, 1)[0].match(new RegExp(`^\\[hc-report\\] id=${id.replace(/[.]/g, '\\.')} status=(done|failed|blocked)`))?.[1] ?? (report ? 'unknown' : null);
  const closed = existsSync(`${t}.verified.json`) || existsSync(`${t}.released.json`);
  const scope = readJson(`${t}.scope.json`);
  return { id, env, target: envVar(env, 'TARGET'), status, closed, fixOf: scope?.fixOf ?? null, open: env != null && !report && !closed };
}

function rootOf(hc, id) {
  const seen = new Set();
  let cur = id;
  while (!seen.has(cur)) {
    seen.add(cur);
    const f = taskInfo(hc, cur).fixOf;
    if (!f || !ID.test(f)) return { root: cur, depth: seen.size - 1 };
    cur = f;
  }
  return { root: cur, depth: seen.size - 1 };
}

function allTaskIds(hc) {
  try { return [...new Set(readdirSync(join(hc, 'tasks')).map((n) => n.match(/^(.+?)\.(?:env|md|scope\.json)$/)?.[1]).filter((x) => x && ID.test(x)))]; } catch { return []; }
}

// 원래 지시 본문: Windows 는 <ID>.body.txt, 없으면 <ID>.md 에서 머리줄과 필수 마무리를 뗀다.
function originalBody(hc, id) {
  const body = readText(join(hc, 'tasks', `${id}.body.txt`));
  if (body?.trim()) return body.trim();
  const md = readText(join(hc, 'tasks', `${id}.md`));
  if (!md) return null;
  const lines = md.split(/\r?\n/);
  if (/^\[hc-task\]/.test(lines[0])) lines.shift();
  const end = lines.findIndex((l) => l.startsWith('[필수 마무리'));
  const text = (end >= 0 ? lines.slice(0, end) : lines).filter((l) => !l.startsWith('[브라우저 검증] 시작 전에')).join('\n').trim();
  return text || null;
}

function terminal(exec, addr) {
  const r = exec('hc', ['get', addr, '--json'], { timeout: 15000 });
  if (r.code !== 0) return null;
  try { return JSON.parse(r.stdout); } catch { return null; }
}

function taskScript(root, platform) {
  return platform === 'win32'
    ? { cmd: 'powershell', pre: ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(root, '.hc', 'task.ps1')] }
    : { cmd: 'bash', pre: [join(root, '.hc', 'task.sh')] };
}

function upScript(root, platform) {
  return platform === 'win32'
    ? { cmd: 'powershell', pre: ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(root, '.hc', 'up.ps1')] }
    : { cmd: 'bash', pre: [join(root, '.hc', 'up.sh')] };
}

const clip = (s, n = 300) => Array.from(String(s ?? '').replace(/\s+/g, ' ').trim()).slice(0, n).join('');
const out = (ok, code, message, extra = {}) => ({ ok, code, message: clip(message, 400), ...extra });

export function run(argv, deps = {}) {
  const exec = deps.exec ?? defaultExec;
  const now = deps.now ?? Date.now;
  const platform = deps.platform ?? process.platform;
  let o;
  try { o = parseArgs(argv); } catch (e) { return out(false, 1, e.message); }
  if (!o.dir || !ACTIONS.has(o.action)) return out(false, 1, `사용법: ops-control.mjs <폴더> <${[...ACTIONS].join('|')}> --lead <주소> ...`);
  const root = resolve(o.dir);
  const hc = join(root, '.hc');
  try { if (!statSync(hc).isDirectory()) throw 0; } catch { return out(false, 1, `.hc 폴더가 없습니다: ${root}`); }
  for (const k of ['lead', 'task', 'target']) if (o[k] != null && !ID.test(o[k])) return out(false, 1, `${k} 값이 올바르지 않습니다`);
  if (o.key != null && !KEY.test(o.key)) return out(false, 1, 'key 값이 올바르지 않습니다(영문·숫자·._:- 160자 이내)');
  if (o.action !== 'record' && o.action !== 'recheck' && !o.lead) return out(false, 1, '--lead 가 필요합니다');
  const env = { ...process.env, ...(o.lead ? { HC_TERMINAL_ID: o.lead } : {}) };

  const result = act(o, { exec, platform, root, hc, env });
  try {
    mkdirSync(join(hc, 'ops'), { recursive: true });
    appendFileSync(join(hc, 'ops', 'history.jsonl'), `${JSON.stringify({
      ms: now(), action: o.action, key: o.key ?? null, task: result.task ?? o.task ?? null, target: o.target ?? null,
      state: o.action === 'record' ? o.state ?? null : undefined, ok: result.ok, code: result.code, message: result.message,
    })}\n`);
  } catch (e) {
    return { ...result, message: clip(`${result.message} (이력 기록 실패: ${e.message})`, 400) };
  }
  return result;
}

function act(o, { exec, platform, root, hc, env }) {
  switch (o.action) {
    case 'recheck':
      return out(true, 0, '상태를 다시 읽습니다.');
    case 'record':
      if (!o.key || !['open', 'resolved'].includes(o.state)) return out(false, 1, 'record 에는 --key 와 --state open|resolved 가 필요합니다');
      return out(true, 0, `장애 ${o.state === 'open' ? '열림' : '해소'}: ${clip(o.key, 120)}`);
    case 'nudge': {
      if (!o.task) return out(false, 1, '--task 가 필요합니다');
      const s = taskScript(root, platform);
      const r = exec(s.cmd, [...s.pre, 'nudge', o.task], { env, cwd: root });
      return out(r.code === 0, r.code, (r.stdout + r.stderr) || `nudge 종료 코드 ${r.code}`);
    }
    case 'retry': {
      if (!o.task) return out(false, 1, '--task 가 필요합니다');
      const t = taskInfo(hc, o.task);
      if (t.status !== 'failed' && t.status !== 'blocked') return out(false, 1, `재시도는 failed·blocked 로 보고된 작업만 할 수 있습니다(현재: ${t.status ?? '보고 없음'})`);
      if (!t.target || !ID.test(t.target)) return out(false, 1, '원래 작업의 대상을 알 수 없습니다');
      const { root: base, depth } = rootOf(hc, o.task);
      if (depth >= MAX_FIX) return out(false, 6, `재작업 한도(${MAX_FIX}회)에 도달했습니다. 사용자에게 알리세요`);
      const busy = allTaskIds(hc).map((id) => taskInfo(hc, id)).find((x) => x.open && rootOf(hc, x.id).root === base);
      if (busy) return out(false, 1, `같은 작업 계열에 진행 중인 작업이 있습니다: ${busy.id}`);
      const d = terminal(exec, t.target);
      if (!d) return out(false, 1, `대상 터미널을 찾을 수 없습니다: ${t.target}`);
      if (d.state === 'live' && d.status?.state === 'working') return out(false, 1, `대상이 작업 중입니다: ${t.target}`);
      const body = originalBody(hc, o.task);
      if (!body) return out(false, 1, '원래 지시 본문을 찾을 수 없습니다');
      let n = 1, id;
      do { id = `${base}-r${n++}`; } while (existsSync(join(hc, 'tasks', `${id}.env`)) || existsSync(join(hc, 'tasks', `${id}.md`)) || existsSync(join(hc, 'reports', `${id}.md`)));
      const text = `재시도: 이전 작업 ${o.task} 이(가) ${t.status} 로 보고됐다. 먼저 .hc/reports/${o.task}.md 를 읽고 원인을 해결한 뒤 아래 원래 지시를 수행한다.\n${body}\n`;
      const s = taskScript(root, platform);
      let r;
      if (platform === 'win32') {
        const file = join(hc, 'tasks', `${id}.body.txt`);
        writeFileSync(file, `﻿${text}`, 'utf8');
        r = exec(s.cmd, [...s.pre, 'send', t.target, id, file, '--fix-of', o.task], { env, cwd: root });
      } else {
        r = exec(s.cmd, [...s.pre, 'send', t.target, id, '--fix-of', o.task], { env, cwd: root, input: text });
      }
      return out(r.code === 0, r.code, (r.stdout + r.stderr) || `send 종료 코드 ${r.code}`, { task: id });
    }
    case 'restart': {
      if (!o.target) return out(false, 1, '--target 이 필요합니다');
      if (!o.confirm) return out(false, 1, '재시작은 사용자 확인(--confirm)이 필요합니다');
      if (o.target === o.lead) return out(false, 1, '리더 터미널은 재시작하지 않습니다');
      const d = terminal(exec, o.target);
      if (!d) return out(false, 1, `대상 터미널을 찾을 수 없습니다: ${o.target}`);
      if (String(d.parent ?? '') !== o.lead) return out(false, 1, '기동 스크립트가 띄운 이 리더의 하위 터미널만 재시작합니다');
      const hit = ROLE_SUFFIX.find(([suf]) => String(d.name ?? '').endsWith(suf));
      if (!hit) return out(false, 1, `역할을 알 수 없는 터미널입니다: ${d.name ?? o.target}`);
      const live = d.state === 'live';
      if (live && d.status?.state === 'working') return out(false, 1, '작업 중인 터미널은 재시작하지 않습니다. 끝난 뒤 다시 시도하세요');
      if (live) {
        const open = allTaskIds(hc).map((id) => taskInfo(hc, id)).find((x) => x.open && (x.target === d.address || x.target === d.name));
        if (open) return out(false, 1, `보고되지 않은 작업(${open.id})이 있어 재시작하지 않습니다. 먼저 보고 재요청이나 터미널 확인을 하세요`);
        const k = exec('hc', ['kill', d.address], { timeout: 30000 });
        if (k.code !== 0) return out(false, k.code, `종료 실패: ${k.stdout}${k.stderr}`);
      }
      const s = upScript(root, platform);
      const r = exec(s.cmd, [...s.pre, ...hit[1]], { env, cwd: root, timeout: 180000 });
      return out(r.code === 0, r.code, (r.stdout + r.stderr) || `기동 스크립트 종료 코드 ${r.code}`);
    }
    case 'report_pm': {
      if (!o.key) return out(false, 1, 'report_pm 에는 --key 가 필요합니다');
      if (o.target && o.target === o.lead) return out(false, 1, '리더 자신의 장애는 PM 보고 대상이 아닙니다');
      // 알림일 뿐 지시가 아니다. 누가 실행했는지는 단정하지 않는다.
      const text = `[hc-ops] 장애 알림(지시 아님) key=${o.key} target=${o.target ?? '-'} task=${o.task ?? '-'} — Agent HQ 제어 스크립트 실행`;
      const r = exec('hc', ['send', o.lead, text], { timeout: 30000 });
      return out(r.code === 0, r.code, r.code === 0 ? 'PM에게 장애를 보고했습니다.' : `보고 전송 실패: ${r.stdout}${r.stderr}`);
    }
  }
  return out(false, 1, '알 수 없는 동작');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.stdout.write(`${JSON.stringify(run(process.argv.slice(2)))}\n`);
}
