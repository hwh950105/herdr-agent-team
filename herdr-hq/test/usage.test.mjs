import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, closeSync, mkdirSync, mkdtempSync, openSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../mods/agent-hq/usage.mjs', import.meta.url));
const fixture = (file) => readFileSync(new URL('./fixtures-ops/' + file, import.meta.url), 'utf8');
const environment = (t) => {
  const root = mkdtempSync(join(tmpdir(), 'agent-hq-usage-'));
  t.diagnostic('임시 폴더 ' + root);
  const project = join(root, 'project');
  const temp = join(root, 'tmp');
  mkdirSync(project);
  mkdirSync(temp);
  const env = { ...process.env, CODEX_HOME: join(root, 'codex'), CLAUDE_CONFIG_DIR: join(root, 'claude'),
    AGENT_HQ_AGY_HOME: join(root, 'agy'), TMP: temp, TEMP: temp, TMPDIR: temp };
  function put(path, text) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
    return path;
  }
  function run() {
    const stdoutPath = join(root, 'stdout');
    const stderrPath = join(root, 'stderr');
    const stdout = openSync(stdoutPath, 'w');
    const stderr = openSync(stderrPath, 'w');
    try {
      const child = spawnSync(process.execPath, [cli, project], { env, stdio: ['ignore', stdout, stderr] });
      if (child.error) throw child.error;
      assert.equal(child.status, 0, readFileSync(stderrPath, 'utf8'));
      const raw = readFileSync(stdoutPath, 'utf8');
      assert.equal(raw.trimEnd().split('\n').length, 1);
      assert.doesNotMatch(raw, /example\.invalid|private|account_fixture/i);
      assert.ok(!raw.includes(JSON.stringify(root).slice(1, -1)));
      const output = JSON.parse(raw);
      assert.equal(output.ok, true);
      return Object.fromEntries(output.tools.map((tool) => [tool.key, tool]));
    } finally { closeSync(stdout); closeSync(stderr); }
  }
  return { project, env, put, run, cache: join(temp, 'agent-hq', 'usage-cache-v1.json') };
};

test('도구별 모델·토큰·실제 비용과 최신 계정 한도를 읽고 미지원 값을 표시한다', (t) => {
  const f = environment(t);
  const now = Date.now();
  const stamp = (ms) => new Date(now - ms).toISOString();
  const codex = fixture('codex.jsonl').replace('"__PROJECT__"', JSON.stringify(f.project))
    .replace('2026-01-01T12:03:00Z', stamp(20_000));
  f.put(join(f.env.CODEX_HOME, 'sessions', '2026', 'rollout-project.jsonl'), codex);
  const account = [
    { timestamp: stamp(10_000), type: 'session_meta', payload: { id: '22222222-private', cwd: join(f.project, 'other') } },
    { timestamp: stamp(9000), type: 'event_msg', payload: { type: 'token_count', rate_limits: {
      primary: { used_percent: 92, window_minutes: 300, resets_at: 1790000000 },
      secondary: { used_percent: 30, window_minutes: 10080 }, plan_type: 'plus',
      credits: { balance: '2', has_credits: true, unlimited: false }, rate_limit_reached_type: 'rate_limit', account_id: 'account_fixture',
    } } },
  ].map((record) => JSON.stringify(record)).join('\n') + '\n';
  f.put(join(f.env.CODEX_HOME, 'sessions', '2026', 'rollout-other.jsonl'), account);
  const encoded = f.project.replace(/[^A-Za-z0-9]/g, '-');
  f.put(join(f.env.CLAUDE_CONFIG_DIR, 'projects', encoded, 'abcdef01-1111-2222-3333-444444444444.jsonl'), fixture('claude.jsonl'));
  f.put(join(f.env.AGENT_HQ_AGY_HOME, 'log', 'cli-fixture.log'), fixture('agy.txt'));
  const { codex: c, claude, agy } = f.run();
  assert.equal(c.model, 'gpt-fixture');
  assert.deepEqual(c.sessions.map(({ id, tokens }) => ({ id, tokens })), [
    { id: '11111111', tokens: { input: 20, output: 6, cache_read: 5, cache_write: 0, reasoning: 2 } },
  ]);
  assert.deepEqual(c.limits, [
    { name: '5시간', used_percent: 92, window_minutes: 300, resets_ms: 1790000000000 },
    { name: '7일', used_percent: 30, window_minutes: 10080, resets_ms: null },
  ]);
  assert.equal(c.limit_reached, true);
  assert.equal(c.plan, 'plus');
  assert.deepEqual(c.credits, { balance: '2', unlimited: false, has_credits: true });
  assert.equal(c.recent_errors[0]?.kind, 'network');
  assert.equal(c.cost, null);
  assert.ok(c.unsupported.cost);
  assert.equal(claude.model, 'claude-fixture');
  assert.deepEqual(claude.sessions[0].tokens, { input: 17, output: 6, cache_read: 3, cache_write: 2, reasoning: null });
  assert.deepEqual(claude.cost, { usd: 0.125, source: 'totalCostUSD', session: 'abcdef01' }); // 값을 남긴 세션을 함께 보인다
  assert.deepEqual(claude.sessions[0].cost, { usd: 0.125, source: 'totalCostUSD' });
  assert.equal(claude.limits, null);
  assert.ok(claude.unsupported.limits);
  assert.equal(agy.model, 'agy-fixture-latest');
  assert.equal(agy.limits, null);
  assert.equal(agy.cost, null);
  assert.ok(agy.unsupported.tokens && agy.unsupported.cost && agy.unsupported.limits);
});

test('캐시에서 이미 읽은 접두부를 재합산하지 않고 추가한 행과 잘린 파일을 처리한다', (t) => {
  const f = environment(t);
  const file = f.put(join(f.env.CODEX_HOME, 'sessions', 'rollout-cache.jsonl'),
    fixture('codex.jsonl').replace('"__PROJECT__"', JSON.stringify(f.project)));
  assert.equal(f.run().codex.model, 'gpt-fixture');
  const first = Object.values(JSON.parse(readFileSync(f.cache, 'utf8')).files)[0];
  assert.equal(first.offset, statSync(file).size);
  const line = JSON.stringify({ timestamp: new Date().toISOString(), type: 'turn_context', payload: { model: 'gpt-appended' } });
  appendFileSync(file, line.slice(0, -4));
  assert.equal(f.run().codex.model, 'gpt-fixture');
  const partial = Object.values(JSON.parse(readFileSync(f.cache, 'utf8')).files)[0];
  assert.equal(partial.offset, first.offset);
  appendFileSync(file, line.slice(-4) + '\n');
  assert.equal(f.run().codex.model, 'gpt-appended');
  const next = Object.values(JSON.parse(readFileSync(f.cache, 'utf8')).files)[0];
  assert.equal(next.offset, statSync(file).size);
  writeFileSync(file, JSON.stringify({ type: 'session_meta', payload: { id: '33333333-private', cwd: f.project } }) + '\n');
  const reset = f.run().codex;
  assert.equal(reset.model, null);
  assert.equal(reset.sessions[0].tokens, null);
  assert.equal(reset.sessions[0].id, '33333333');
});

test('로컬 기록이 없으면 모든 도구가 null과 한국어 미지원 사유를 반환한다', (t) => {
  const f = environment(t);
  for (const tool of Object.values(f.run())) {
    assert.deepEqual(tool.sessions, []);
    assert.equal(tool.model, null);
    assert.equal(tool.limits, null);
    assert.equal(tool.limit_reached, null);
    assert.equal(tool.cost, null);
    assert.deepEqual(tool.recent_errors, []);
    for (const key of ['limits', 'tokens', 'cost', 'model']) assert.match(tool.unsupported[key], /[가-힣]/);
  }
});

test('Antigravity의 최근 오류에 전역 범위 표시를 내보낸다', (t) => {
  const f = environment(t);
  const at = new Date(Date.now() - 1000);
  const stale = new Date(Date.now() - 31 * 60_000);
  f.put(join(f.env.AGENT_HQ_AGY_HOME, 'log', 'cli-fixture.log'), [
    stale.toISOString() + ' ERROR ECONNRESET',
    at.toISOString() + ' ERROR ECONNRESET example.invalid',
    '',
  ].join('\n'));
  const { agy } = f.run();
  assert.deepEqual(agy.recent_errors, [{
    ms: at.getTime(), kind: 'network', text: '로컬 로그에 네트워크 오류가 기록됐습니다.', scope: 'global',
  }]);
  assert.deepEqual(f.run().agy.recent_errors, agy.recent_errors);
});
