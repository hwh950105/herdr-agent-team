// 에이전트 프로세스가 쓰는 세션 기록에서 실제 모델·최근 사용량·마지막 활동 시각만 꺼낸다(읽기 전용).
// 기록 형식은 공개 API가 아니다: 찾지 못하거나 형식이 바뀌면 null(미확인)로 둔다. 대화 본문은 밖으로 내보내지 않는다.
import { spawnSync } from 'node:child_process';
import { closeSync, existsSync, fstatSync, openSync, readFileSync, readSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const CHUNK = 512 * 1024;
const MAX_TAIL = 8 * 1024 * 1024; // shortcut: 끝 8MB만 본다, 한 차례가 더 길어 모델이 미확인으로 남으면 늘린다
const num = (value) => (Number.isFinite(value) && value >= 0 ? value : null);
const name = (value) => (typeof value === 'string' && value.trim() ? value.trim().slice(0, 80) : null);

/** 파일 끝에서부터 줄을 거꾸로 넘긴다. visit이 true를 주면 멈춘다. 마지막 수정 시각을 돌려준다. */
function readBack(path, visit) {
  const fd = openSync(path, 'r');
  try {
    const stat = fstatSync(fd);
    const { size } = stat;
    const mtimeMs = Math.round(stat.mtimeMs);
    let end = size;
    let rest = Buffer.alloc(0);
    while (end > 0 && size - end < MAX_TAIL) {
      const length = Math.min(CHUNK, end);
      const chunk = Buffer.alloc(length);
      readSync(fd, chunk, 0, length, end - length);
      end -= length;
      const data = Buffer.concat([chunk, rest]);
      const cut = end > 0 ? data.indexOf(10) : -1; // 앞이 잘린 첫 줄은 다음 조각과 합친다
      if (end > 0 && cut < 0) { rest = data; continue; }
      rest = data.subarray(0, Math.max(cut, 0));
      const lines = data.subarray(cut + 1).toString('utf8').split('\n');
      for (let i = lines.length - 1; i >= 0; i--) if (visit(lines[i])) return mtimeMs;
    }
    return mtimeMs;
  } finally { closeSync(fd); }
}

function parse(line) {
  try { return JSON.parse(line); } catch { return null; } // 쓰는 중인 마지막 줄 등
}

function claude(pid) {
  const root = join(homedir(), '.claude');
  const id = parse(readFileSync(join(root, 'sessions', `${pid}.json`), 'utf8'))?.sessionId;
  if (!/^[\w-]+$/.test(id ?? '')) return null;
  const file = readdirSync(join(root, 'projects')).map((dir) => join(root, 'projects', dir, `${id}.jsonl`)).find((path) => existsSync(path));
  if (!file) return null;
  let model = null;
  let usage = null;
  const activity_ms = readBack(file, (line) => {
    if (!line.includes('"assistant"')) return false;
    const row = parse(line);
    // '<synthetic>'은 CLI가 만든 안내 응답, sidechain은 하위 에이전트의 응답이다.
    if (row?.type !== 'assistant' || row.isSidechain || !name(row.message?.model) || row.message.model.startsWith('<')) return false;
    model = name(row.message.model);
    const u = row.message.usage;
    const parts = [u?.input_tokens, u?.cache_creation_input_tokens, u?.cache_read_input_tokens].map(num);
    if (u) usage = { input: parts.includes(null) ? null : parts[0] + parts[1] + parts[2], cached: parts[2], output: num(u.output_tokens), context_window: null };
    return true;
  });
  return { model, source: 'session', activity_ms, usage, limits: [] };
}

/** 프로세스 그룹이 열어 둔 파일(codex는 node 래퍼 아래의 자식이 기록을 연다). Windows에는 lsof가 없어 빈 목록이다. */
function openFiles(pid) {
  if (process.platform === 'win32') return [];
  const run = (command, args) => spawnSync(command, args, { encoding: 'utf8', timeout: 5000 }).stdout ?? '';
  const group = run('/bin/ps', ['-o', 'pgid=', '-p', String(pid)]).trim();
  if (!/^[1-9]\d*$/.test(group)) return [];
  const lsof = existsSync('/usr/sbin/lsof') ? '/usr/sbin/lsof' : 'lsof'; // 앱에서 실행하면 PATH에 sbin이 없을 수 있다
  return [...new Set(run(lsof, ['-nP', '-a', '-g', group, '-Fn']).split('\n').filter((line) => line.startsWith('n/')).map((line) => line.slice(1)))];
}

function codex(pid) {
  const files = openFiles(pid).filter((path) => /\/rollout-[^/]+\.jsonl$/.test(path));
  if (files.length !== 1) return null; // 여러 개면 어느 것이 이 화면의 대화인지 알 수 없다
  let model = null;
  let usage = null;
  let limits = null;
  const activity_ms = readBack(files[0], (line) => {
    if ((!usage || !limits) && line.includes('"token_count"')) {
      const p = parse(line)?.payload;
      const u = p?.type === 'token_count' ? p.info?.last_token_usage : null;
      if (u && !usage) usage = { input: num(u.input_tokens), cached: num(u.cached_input_tokens), output: num(u.output_tokens), context_window: num(p.info.model_context_window) };
      if (p?.type === 'token_count' && p.rate_limits && !limits) { // 사용량 없이 한도만 오는 줄도 있다
        limits = [p.rate_limits?.primary, p.rate_limits?.secondary].filter((l) => num(l?.used_percent) !== null)
          .map((l) => ({ window_minutes: num(l.window_minutes), used_percent: l.used_percent, resets_ms: num(l.resets_at) === null ? null : l.resets_at * 1000 }));
      }
    }
    if (!model && line.includes('"turn_context"')) {
      const row = parse(line);
      if (row?.type === 'turn_context') model = name(row.payload?.model);
    }
    return Boolean(model && usage);
  });
  return { model, source: 'session', activity_ms, usage, limits: limits ?? [] };
}

function antigravity(pid) {
  const files = openFiles(pid).filter((path) => /\/antigravity-cli\/log\/[^/]+\.log$/.test(path));
  if (files.length !== 1) return null;
  let model = null;
  const activity_ms = readBack(files[0], (line) => {
    model = name(line.match(/^\S+ \S+ +\d+ model_config_manager\.go:\d+\] Propagating selected model override to backend: label="([^"]+)"/)?.[1]);
    return model !== null;
  });
  return { model, source: 'log', activity_ms, usage: null, limits: [] };
}

const READERS = { 'claude-code': claude, codex, antigravity };
export const APPS = Object.keys(READERS);

export function readSession(app, pid) {
  try { return READERS[app](pid); } catch { return null; }
}
