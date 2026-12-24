#!/usr/bin/env node
// AI별 남은 한도. 각 CLI의 조회 명령만 쓰며 모델을 부르지 않는다(토큰 사용 없음). 결과는 JSON 한 줄:
// { claude|codex|agy: { rows: [{ group, label, left(%), resets_ms }], error } }
import { spawn } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const clamp = (n) => Math.max(0, Math.min(100, Math.floor(n)));
const span = (minutes) => (minutes === 300 ? '5시간' : minutes === 10080 ? '주간' : minutes % 1440 === 0 ? `${minutes / 1440}일` : `${Math.round(minutes / 60)}시간`);

/** `claude -p "/usage"`의 "Current week (all models): 15% used · … · resets Dec 25 at 12pm (…)". 시각은 이 컴퓨터의 시간대다. */
export function claudeLimits(text, now = Date.now()) {
  const rows = [];
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const m = line.match(/^Current (session|week)(?: \((.+?)\))?: (\d+(?:\.\d+)?)% used(.*)$/);
    if (!m) continue;
    const at = m[4].match(/resets (?:([A-Z][a-z]{2}) (\d+)(?:,? at |, ))?(\d+)(?::(\d+))?(am|pm)/);
    let resets_ms = null;
    if (at) {
      const d = new Date(now);
      if (at[1]) d.setMonth('JanFebMarAprMayJunJulAugSepOctNovDec'.indexOf(at[1]) / 3, Number(at[2]));
      d.setHours((Number(at[3]) % 12) + (at[5] === 'pm' ? 12 : 0), Number(at[4] ?? 0), 0, 0);
      if (d.getTime() < now - 60_000) at[1] ? d.setFullYear(d.getFullYear() + 1) : d.setDate(d.getDate() + 1); // 해·날이 바뀌는 때
      resets_ms = d.getTime();
    }
    rows.push({ group: m[2] && m[2] !== 'all models' ? m[2] : null, label: m[1] === 'session' ? '5시간' : '주간', left: clamp(100 - Number(m[3])), resets_ms });
  }
  return rows;
}

/** `codex app-server`의 account/rateLimits/read 응답. */
export function codexLimits(result) {
  return [result?.rateLimits?.primary, result?.rateLimits?.secondary].filter((l) => Number.isFinite(l?.usedPercent))
    .map((l) => ({ group: null, label: span(l.windowDurationMins ?? 0), left: clamp(100 - l.usedPercent), resets_ms: l.resetsAt ? l.resetsAt * 1000 : null }));
}

/** `agy usage --json`. Gemini와 그 밖의 모델이 한도를 따로 쓴다. */
export function agyLimits(json) {
  const rows = [];
  for (const g of json?.command?.data?.groups ?? []) {
    for (const b of g.buckets ?? []) {
      if (!Number.isFinite(b.remaining_fraction)) continue;
      const reset = Date.parse(b.reset_time ?? '');
      rows.push({ group: String(g.name).replace(/ models$/i, ''), label: b.window === '5h' ? '5시간' : b.window === 'weekly' ? '주간' : String(b.window), left: clamp(b.remaining_fraction * 100), resets_ms: Number.isFinite(reset) ? reset : null });
    }
  }
  return rows.sort((a, b) => (a.group === b.group ? (a.label === '5시간' ? -1 : 1) : 0));
}

/** 명령을 실행해 출력을 모은다. pick이 값을 돌려주면 바로 끝낸다(app-server는 스스로 끝나지 않는다). */
function ask(command, args, { input = null, pick = null } = {}) {
  return new Promise((done, fail) => {
    // Windows의 npm 설치본은 .cmd라 shell이 필요하다. 인자는 모두 이 파일의 고정 문자열이다.
    const win = process.platform === 'win32';
    const child = spawn(command, win ? args.map((a) => `"${a}"`) : args, { cwd: dirname(process.execPath), shell: win, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    let out = '';
    const end = (settle, value) => { clearTimeout(timer); child.kill(); settle(value); };
    const timer = setTimeout(() => end(fail, new Error('응답 없음')), 15000);
    child.on('error', () => end(fail, new Error('CLI가 없습니다')));
    child.stdin.on('error', () => {});
    child.stdout.setEncoding('utf8').on('data', (text) => {
      out += text;
      const hit = pick?.(out);
      if (hit) end(done, hit);
    });
    child.on('close', () => (pick ? end(fail, new Error('읽지 못함')) : end(done, out)));
    if (input) child.stdin.write(input); else child.stdin.end();
  });
}

const READ = {
  // 사용자 설정(훅 포함)을 불러오지 않고 세션 기록도 남기지 않는다.
  claude: async () => claudeLimits(await ask('claude', ['-p', '/usage', '--no-session-persistence', '--setting-sources', 'local'])),
  codex: async () => codexLimits(await ask('codex', ['app-server'], {
    input: [{ id: 1, method: 'initialize', params: { clientInfo: { name: 'agent-hq', version: '1' } } }, { method: 'initialized' }, { id: 2, method: 'account/rateLimits/read' }].map((m) => `${JSON.stringify(m)}\n`).join(''),
    pick: (out) => {
      const line = out.split('\n').slice(0, -1).find((l) => l.startsWith('{"id":2,'));
      return line && (JSON.parse(line).result ?? {});
    },
  })),
  agy: async () => agyLimits(JSON.parse(await ask('agy', ['usage', '--json']))),
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const entries = await Promise.all(Object.entries(READ).map(async ([ai, read]) => {
    try {
      const rows = await read();
      return [ai, { rows, error: rows.length ? null : '한도 정보가 없습니다(로그인·요금제 확인)' }];
    } catch (e) { return [ai, { rows: [], error: e instanceof SyntaxError ? '읽지 못함' : e.message }]; }
  }));
  console.log(JSON.stringify(Object.fromEntries(entries)));
}
