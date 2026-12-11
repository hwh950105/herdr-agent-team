import { createHash, randomUUID } from 'node:crypto';
import { closeSync, fstatSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';

const now = Date.now();
const weekAgo = now - 7 * 24 * 60 * 60_000;
const halfHourAgo = now - 30 * 60_000;
const cachePath = join(tmpdir(), 'agent-hq', 'usage-cache-v1.json');
const isObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const nonnegative = (x) => Number.isFinite(x) && x >= 0 ? x : null;
const timestamp = (x) => typeof x === 'string' && Number.isFinite(Date.parse(x)) ? Date.parse(x) : null;
const hash = (value) => createHash('sha256').update(value).digest('hex');
const pathKey = (file) => hash(process.platform === 'win32' ? resolve(file).toLowerCase() : resolve(file));
const modelName = (value) => typeof value === 'string' && /^[\p{L}\d][\p{L}\d._+ ():–-]{0,119}$/u.test(value) ? value : null;
const shortId = (value) => typeof value === 'string' && /^[A-Za-z0-9_-]{8,128}$/.test(value) ? value.slice(0, 8) : null;
const boolean = (value) => typeof value === 'boolean' ? value : null;
const newest = (a, b) => b && (!a || b.ms >= a.ms) ? b : a;
const keys = ['input', 'output', 'cache_read', 'cache_write', 'reasoning'];

function parse(line) {
  try { return JSON.parse(line); } catch { return null; }
}

function filesAt(root, pattern, recursive = false) {
  const files = [];
  let failed = false;
  function walk(dir) {
    let entries;
    try { entries = readdirSync(dir, { withFileTypes: true }); }
    catch (error) { if (error.code !== 'ENOENT' || dir !== root) failed = true; return; }
    for (const item of entries) {
      const path = join(dir, item.name);
      if (item.isDirectory() && recursive) walk(path);
      else if (item.isFile() && pattern.test(item.name)) {
        try {
          const stat = statSync(path);
          if (stat.isFile() && stat.mtimeMs >= weekAgo) files.push({ path, stat });
        } catch (error) { if (error.code !== 'ENOENT') failed = true; }
      }
    }
  }
  walk(root);
  files.sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs || a.path.localeCompare(b.path));
  return { files, failed };
}

function readCache() {
  try {
    const data = parse(readFileSync(cachePath, 'utf8'));
    if (data?.version === 1 && isObject(data.files)) return data.files;
  } catch { /* 캐시가 없어도 원본에서 다시 계산한다. */ }
  return {};
}

function saveCache(entries) {
  const temp = cachePath + '.' + randomUUID() + '.tmp';
  try {
    mkdirSync(dirname(cachePath), { recursive: true });
    const current = readCache();
    for (const [key, value] of Object.entries(entries)) {
      if (!current[key] || current[key].mtimeMs <= value.mtimeMs) current[key] = value;
    }
    const files = Object.fromEntries(Object.entries(current).filter(([, value]) => value?.mtimeMs >= weekAgo));
    writeFileSync(temp, JSON.stringify({ version: 1, files }), { flag: 'wx', mode: 0o600 });
    renameSync(temp, cachePath);
  } catch {
    try { unlinkSync(temp); } catch { /* 캐시 쓰기 실패는 원본 집계 결과에 영향을 주지 않는다. */ }
  }
}

function fresh() {
  return { id: null, project: null, model: null, tokens: null, messages: {}, limits: null, cost: null, updated: null, errors: [] };
}

function readIncremental(file, previous, consume) {
  const matches = (stat) => previous && previous.identity === stat.dev + ':' + stat.ino &&
    Number.isSafeInteger(previous.offset) && previous.offset >= 0 && previous.offset <= previous.size &&
    stat.size >= previous.size && (stat.size > previous.size || stat.mtimeMs === previous.mtimeMs) &&
    isObject(previous.data) && Array.isArray(previous.data.errors);
  if (matches(file.stat) && previous.offset === file.stat.size && previous.size === file.stat.size) {
    return { entry: previous, data: previous.data };
  }
  const fd = openSync(file.path, 'r');
  try {
    const stat = fstatSync(fd);
    const reuse = matches(stat);
    const data = reuse ? previous.data : fresh();
    data.errors = data.errors.filter(({ ms }) => ms >= halfHourAgo);
    let offset = reuse ? previous.offset : 0;
    let position = offset;
    let pending = [];
    while (position < stat.size) {
      const buffer = Buffer.allocUnsafe(Math.min(1024 * 1024, stat.size - position));
      const length = readSync(fd, buffer, 0, buffer.length, position);
      if (!length) break;
      const bytes = buffer.subarray(0, length);
      let start = 0;
      for (let end = bytes.indexOf(10); end !== -1; end = bytes.indexOf(10, start)) {
        const fragment = bytes.subarray(start, end);
        const line = pending.length ? Buffer.concat([...pending, fragment]) : fragment;
        consume(data, line.toString('utf8').replace(/^\uFEFF|\r$/g, ''), stat.mtimeMs);
        pending = [];
        start = end + 1;
        offset = position + start;
      }
      if (start < length) pending.push(bytes.subarray(start));
      position += length;
    }
    // 개행 없는 끝 행은 표시에는 쓰되 캐시에는 확정하지 않는다.
    let displayed = data;
    if (pending.length) {
      displayed = structuredClone(data);
      consume(displayed, Buffer.concat(pending).toString('utf8').replace(/^\uFEFF|\r$/g, ''), stat.mtimeMs);
    }
    const entry = { size: stat.size, mtimeMs: stat.mtimeMs, offset, identity: stat.dev + ':' + stat.ino, data };
    return { entry, data: displayed };
  } finally { closeSync(fd); }
}

function tokenValues(values) {
  const tokens = Object.fromEntries(keys.map((key, i) => [key, nonnegative(values[i])]));
  return Object.values(tokens).some((value) => value !== null) ? tokens : null;
}

function errorKind(...fields) {
  const text = fields.filter((value) => typeof value === 'string').join(' ');
  if (/\b429\b|rate[_ -]?limit|usage[_ -]?limit|quota(?:[_ -]?exceeded)?/i.test(text)) return 'limit';
  if (/ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|network[_ -]?(?:error|failure)|connection[_ -]?(?:reset|failed|error|refused|timed out)|stream[_ -]?disconnected|fetch failed|dns failure|socket hang up/i.test(text)) return 'network';
  return 'other';
}

function addError(data, ms, kind) {
  if (ms === null || ms < halfHourAgo || ms > now) return;
  const text = { network: '로컬 로그에 네트워크 오류가 기록됐습니다.', limit: '로컬 로그에 사용 한도 오류가 기록됐습니다.', other: '로컬 로그에 오류 이벤트가 기록됐습니다.' }[kind];
  data.errors.push({ ms, kind, text });
}

function rateWindow(window) {
  const minutes = nonnegative(window?.window_minutes);
  const percent = nonnegative(window?.used_percent);
  if (!minutes || percent === null) return null;
  const reset = nonnegative(window.resets_at);
  return {
    name: minutes === 300 ? '5시간' : minutes === 10080 ? '7일' : minutes + '분',
    used_percent: percent, window_minutes: minutes, resets_ms: reset === null ? null : reset * 1000,
  };
}

function rateLimits(rate) {
  const limits = [rateWindow(rate.primary), rateWindow(rate.secondary)].filter(Boolean);
  const credit = rate.credits;
  const balance = typeof credit?.balance === 'string' && /^-?\d+(?:\.\d+)?$/.test(credit.balance) ? credit.balance : null;
  const unlimited = boolean(credit?.unlimited);
  const has_credits = boolean(credit?.has_credits);
  const credits = [balance, unlimited, has_credits].some((v) => v !== null) ? { balance, unlimited, has_credits } : null;
  const reached = typeof rate.rate_limit_reached_type === 'string' && rate.rate_limit_reached_type.length > 0;
  return {
    limits: limits.length ? limits : null,
    limit_reached: reached || rate.spend_control_reached === true ? true : boolean(rate.limit_reached) ?? boolean(rate.spend_control_reached),
    plan: typeof rate.plan_type === 'string' && /^[a-z0-9_-]{1,32}$/i.test(rate.plan_type) ? rate.plan_type : null,
    credits,
  };
}

function codexLine(data, line, mtime) {
  // 대형 요청 본문은 파싱하지 않는다. 실제 집계 필드를 담은 행만 JSON으로 읽는다.
  if (!/"(?:session_meta|turn_context|event_msg|error|stream_error)"/.test(line)) return;
  const event = parse(line);
  const p = event?.payload;
  if (!isObject(p)) return;
  const at = timestamp(event.timestamp);
  const ms = at ?? mtime;
  if (event.type === 'session_meta' && typeof p.cwd === 'string') {
    data.project = pathKey(p.cwd);
    data.id = shortId(p.id);
    data.updated = Math.max(data.updated ?? 0, ms);
  } else if (event.type === 'turn_context') {
    const value = modelName(p.model);
    if (value) {
      data.model = newest(data.model, { ms, value });
      data.updated = Math.max(data.updated ?? 0, ms);
    }
  } else if (event.type === 'event_msg' && p.type === 'token_count') {
    const usage = p.info?.total_token_usage;
    if (isObject(usage)) {
      const value = tokenValues([usage.input_tokens, usage.output_tokens, usage.cached_input_tokens, usage.cache_write_input_tokens, usage.reasoning_output_tokens]);
      if (value) {
        data.tokens = newest(data.tokens, { ms, value });
        data.updated = Math.max(data.updated ?? 0, ms);
      }
    }
    if (isObject(p.rate_limits)) data.limits = newest(data.limits, { ms, value: rateLimits(p.rate_limits) });
  } else if (['error', 'stream_error'].includes(event.type) ||
    (event.type === 'event_msg' && ['error', 'stream_error', 'usage_limit_reached', 'turn_aborted'].includes(p.type))) {
    const info = p.codex_error_info;
    const code = isObject(info) ? Object.keys(info).join(' ') : info;
    const kind = errorKind(p.type, p.message, p.error, p.error?.message, p.reason, code);
    if (p.type !== 'turn_aborted' || kind !== 'other') addError(data, at, kind);
  }
}

function claudeLine(data, line, mtime) {
  if (!/"(?:assistant|system|cost-state|result)"|"isApiErrorMessage"/.test(line)) return;
  const event = parse(line);
  if (!isObject(event)) return;
  const at = timestamp(event.timestamp);
  const ms = at ?? mtime;
  const message = event.message;
  if (event.type === 'assistant' && isObject(message)) {
    const model = modelName(message.model);
    if (model) {
      data.model = newest(data.model, { ms, value: model });
      data.updated = Math.max(data.updated ?? 0, ms);
    }
    const usage = message.usage;
    if (isObject(usage) && typeof message.id === 'string' && message.id) {
      const value = tokenValues([usage.input_tokens, usage.output_tokens, usage.cache_read_input_tokens,
        usage.cache_creation_input_tokens, usage.output_tokens_details?.thinking_tokens]);
      if (value) {
        const id = hash(message.id);
        const prev = data.messages[id];
        if (!prev || ms >= prev.ms) {
          data.messages[id] = { ms, value: Object.fromEntries(keys.map((key) => [key, value[key] ?? prev?.value[key] ?? null])) };
        }
        data.updated = Math.max(data.updated ?? 0, ms);
      }
    }
  }
  if (event.type === 'cost-state' || event.type === 'assistant' || event.type === 'result') {
    const fields = event.type === 'cost-state' ? [['totalCostUSD', event.totalCostUSD]] :
      [['costUSD', event.costUSD], ['message.costUSD', message?.costUSD], ['total_cost_usd', event.total_cost_usd]];
    const cost = fields.find(([, value]) => nonnegative(value) !== null);
    if (cost && event.hasUnknownModelCost !== true) data.cost = newest(data.cost, { ms, value: { source: cost[0], usd: cost[1] } });
  }
  if (event.isApiErrorMessage === true || (event.type === 'system' && event.subtype === 'api_error')) {
    addError(data, at, errorKind(event.error, event.error?.type, event.error?.message, message?.content?.[0]?.text, event.message));
  }
}

function agyLine(data, line, mtime) {
  const at = timestamp(line.match(/^\s*\[?(\d{4}-\d{2}-\d{2}T[\d:.]+(?:Z|[+-]\d{2}:\d{2}))\b/)?.[1]);
  const model = modelName(line.match(/model override to backend: label="([^"]+)"/)?.[1]);
  if (model) data.model = { ms: at ?? mtime, value: model };
  if (/\b(?:ERROR|FATAL)\b/i.test(line)) addError(data, at, errorKind(line));
}

function sumClaude(messages) {
  const totals = keys.map(() => null);
  for (const { value } of Object.values(messages)) {
    keys.forEach((key, i) => {
      if (nonnegative(value[key]) !== null) totals[i] = (totals[i] ?? 0) + value[key];
    });
  }
  return tokenValues(totals);
}

const home = homedir();
const sources = [
  { key: 'claude', label: 'Claude Code', read: claudeLine, pattern: /\.jsonl$/, root: (project) =>
    join(process.env.CLAUDE_CONFIG_DIR || join(home, '.claude'), 'projects', project.replace(/[^A-Za-z0-9]/g, '-')) },
  { key: 'codex', label: 'Codex', read: codexLine, pattern: /^rollout-.*\.jsonl$/, root: () =>
    join(process.env.CODEX_HOME || join(home, '.codex'), 'sessions') },
  { key: 'agy', label: 'Antigravity', read: agyLine, pattern: /^cli-.*\.log$/, root: () =>
    join(process.env.AGENT_HQ_AGY_HOME || join(home, '.gemini', 'antigravity-cli'), 'log') },
];

function collect(source, project, cache, updates) {
  const { key, label } = source;
  const inventory = filesAt(source.root(project), source.pattern, key === 'codex');
  let failed = inventory.failed;
  const candidates = key === 'agy' ? inventory.files.slice(0, 1) : inventory.files;
  const projectKey = pathKey(project);
  let rate = null;
  let cost = null;
  let model = null;
  const sessions = [];
  const errors = [];
  for (const file of candidates) {
    try {
      const id = hash(key + ':' + file.path);
      const { data, entry } = readIncremental(file, cache[id], source.read);
      if (entry !== cache[id]) updates[id] = entry;
      if (key === 'codex') {
        rate = newest(rate, data.limits);
        if (data.project !== projectKey) continue;
      }
      errors.push(...data.errors);
      model = newest(model, data.model);
      const sessionId = key === 'agy' ? null : key === 'codex' ? data.id ?? shortId(basename(file.path).match(/-([0-9a-f]{8}(?:-[0-9a-f]+){4})\.jsonl$/i)?.[1]) : shortId(basename(file.path, '.jsonl'));
      // 비용은 그 값을 남긴 세션의 것이다. 도구 전체 비용처럼 보이지 않게 세션 ID를 함께 둔다.
      if (data.cost) cost = newest(cost, { ...data.cost, value: { ...data.cost.value, session: sessionId } });
      if (key === 'agy') continue;
      if (sessionId) sessions.push({
        id: sessionId, model: data.model?.value ?? null, updated_ms: data.updated ?? entry.mtimeMs,
        tokens: key === 'codex' ? data.tokens?.value ?? null : sumClaude(data.messages),
        cost: data.cost?.value ?? null,
      });
    } catch { failed = true; }
  }
  sessions.sort((a, b) => b.updated_ms - a.updated_ms);
  const recent_errors = errors.filter(({ ms }) => ms >= halfHourAgo && ms <= now).sort((a, b) => b.ms - a.ms)
    .map((entry) => key === 'agy' ? { ...entry, scope: 'global' } : entry);
  const shown = sessions.slice(0, 3);
  const latest = shown.length ? shown[0].model : model?.value ?? null;
  const limits = rate?.value.limits ?? null;
  const limit_reached = rate?.value.limit_reached ?? null;
  const plan = rate?.value.plan ?? null;
  const credits = rate?.value.credits ?? null;
  const unsupported = {};
  if (!latest) unsupported.model = '선택한 범위의 최근 기록에서 모델 값을 찾지 못했습니다.';
  if (!shown.some((session) => session.tokens)) unsupported.tokens = key === 'agy' ? 'Antigravity 로그에 토큰 집계가 없습니다.' : '선택한 프로젝트에서 읽을 수 있는 토큰 집계가 없습니다.';
  for (const field of keys) {
    if (shown.some((session) => session.tokens && session.tokens[field] === null)) unsupported['tokens.' + field] = '일부 세션 원본에 이 토큰 항목이 없습니다.';
  }
  if (!limits) unsupported.limits = key === 'codex' ? '최근 로그에 한도 창 값이 없습니다.' : '이 도구의 로컬 기록에 사용 한도 창이 없습니다.';
  else if (limits.some((window) => window.resets_ms === null)) unsupported['limits.resets_ms'] = '일부 한도 창에 초기화 시각이 없습니다.';
  if (limit_reached === null) unsupported.limit_reached = '원본에 명시된 한도 도달 상태가 없습니다.';
  if (plan === null) unsupported.plan = '원본에서 요금제 값을 찾지 못했습니다.';
  if (!credits) unsupported.credits = '원본에서 크레딧 값을 찾지 못했습니다.';
  if (!cost) unsupported.cost = '원본에서 실제 비용 값을 찾지 못했습니다.';
  const times = [shown[0]?.updated_ms, model?.ms, rate?.ms, cost?.ms, recent_errors[0]?.ms].filter(Number.isFinite);
  if (!times.length) unsupported.updated_ms = '사용량 집계에 사용할 원본 시각이 없습니다.';
  return {
    key, label, model: latest, updated_ms: times.length ? Math.max(...times) : null,
    sessions: shown, limits, limit_reached, plan, credits, cost: cost?.value ?? null, unsupported,
    recent_errors, error: failed ? '일부 로컬 사용 기록을 읽지 못했습니다.' : null,
  };
}

function buildUsage([dir, ...rest]) {
  if (!dir || rest.length) return { ok: false, error: '프로젝트 폴더 하나를 지정해 주세요.' };
  const project = resolve(dir);
  if (!statSync(project, { throwIfNoEntry: false })?.isDirectory()) return { ok: false, error: '프로젝트 폴더를 찾을 수 없습니다.' };
  const cache = readCache();
  const updates = {};
  const tools = sources.map((source) => collect(source, project, cache, updates));
  if (Object.keys(updates).length) saveCache(updates);
  return { ok: true, generated_ms: now, tools };
}

let result;
try { result = buildUsage(process.argv.slice(2)); }
catch { result = { ok: false, error: '사용량 데이터를 읽을 수 없습니다.' }; }
process.stdout.write(JSON.stringify(result) + '\n');
