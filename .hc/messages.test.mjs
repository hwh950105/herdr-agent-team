// 명령 출력의 번역과 영어 표시 시험. 실행: node --test .hc/messages.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { EN, field, needsBrowser, setLang, tr, verdictIn } from './messages.mjs';
import { ROLES } from './team.mjs';

const HANGUL = /[가-힣]/;
const at = (path) => new URL(path, import.meta.url);
const source = (f) => readFileSync(at(f), 'utf8').replaceAll('\r\n', '\n');   // JS는 실행할 때 템플릿 글의 CRLF를 LF로 읽는다(Windows checkout)
// init.mjs·apply.mjs 는 템플릿 저장소에만 있다.
const SOURCES = ['./guard.mjs', './hc.mjs', './team.mjs', './harness.mjs', './scope.mjs', './task.mjs', './prompts.mjs', './doctor.mjs', './up.mjs', '../init.mjs', '../herdr-hq/mods/agent-hq/apply.mjs'].filter((f) => existsSync(at(f)));

/** 소스의 tr`…` 를 표의 키로 바꾼다. ${…} 안에 또 템플릿이 있어도 된다. */
function keysOf(src) {
  const scan = (k) => {
    let key = '', n = 0;
    while (src[k] !== '`') {
      if (src[k] === '\\') { key += { n: '\n', t: '\t' }[src[k + 1]] ?? src[k + 1]; k += 2; continue; }
      if (src.startsWith('${', k)) {
        key += `{${n++}}`; k += 2;
        for (let depth = 1; depth;) {
          if (src[k] === '`') { k = scan(k + 1)[1]; continue; }
          if (src[k] === '{') depth++;
          if (src[k] === '}') depth--;
          k++;
        }
        continue;
      }
      key += src[k++];
    }
    return [key, k + 1];
  };
  return [...src.matchAll(/\btr`/g)].map((m) => scan(m.index + 3)[0]);
}

test('명령 출력은 모두 영어 번역이 있고, 넣을 값의 자리가 같다', () => {
  const keys = SOURCES.flatMap((f) => keysOf(source(f)));
  assert.ok(keys.length > 300, String(keys.length));
  const labels = Object.values(ROLES).map((r) => r.label).filter((l) => HANGUL.test(l));
  assert.deepEqual([...keys, ...labels].filter((k) => !Object.hasOwn(EN, k)), []);
  const slots = (text) => [...new Set(text.match(/\{\d+\}/g) ?? [])].sort().join();
  assert.deepEqual(Object.entries(EN).filter(([ko, en]) => slots(ko) !== slots(en) || HANGUL.test(en)), []);
});

test('화면에 내는 한국어는 모두 tr 로 감싼다', () => {
  for (const f of SOURCES) {
    const bare = source(f).split('\n').filter((l) => /(?:console\.(?:log|error)|\bdie|\bwarn|\bout|\berr|\bstop|new Refuse)\((?:'[^']*[가-힣]|`[^`]*[가-힣])/.test(l));
    assert.deepEqual(bare, [], f);
  }
});

test('지시와 보고의 표시는 한국어와 영어를 모두 읽는다', (t) => {
  t.after(() => setLang('ko'));
  assert.equal(field('Goal: x\r\nFiles: src/a.js, test/\r\n', '담당 파일'), 'src/a.js, test/');
  assert.equal(field('담당 파일: 없음', '담당 파일'), '없음');
  assert.equal(field('Profiles: a', '담당 파일'), null);
  assert.deepEqual(['브라우저: 필요', 'Browser: required', 'Browser: not required', '브라우저: 필요 없음?', 'Goal: Browser'].map(needsBrowser), [true, true, false, true, false]);
  assert.deepEqual(['판정: 통과', '**Verdict:** fail', 'Verdict: Conditional - ok', '- 최종 판정: 불합격', 'Verdict: passing', 'Verdict: pass | conditional | fail', '## Details\nVerdict: pass'].map(verdictIn),
    ['통과', '불합격', '조건부', '불합격', null, null, null]);
  for (const text of ['**판정: 통과**', '판정: 통과.', '판정: 통과\n중요 지적 없음', 'Verdict: pass', '판정: 통과\n최종 판정: **통과**']) assert.equal(verdictIn(text), '통과', text);
  // 뒤에 말이 붙은 통과는 뜻을 짐작하지 않고 PM이 읽게 한다.
  for (const text of ['판정: 통과하지 못함', '판정: 통과 (조건부)', '판정: 통과 (조건 미충족)', '판정: 통과. 병합 불가', 'Verdict: pass, but 2 tests fail', '판정: 통과 (지적 0건)', '판정: 통과 / 조건부 / 불합격',
    '판정: 통과\n최종 판정: 불합격 | 회귀 1건', '판정: 통과\n최종 판정: 보류', '판정:\n통과']) assert.equal(verdictIn(text), null, text);
  assert.equal(verdictIn('판정: 조건부 통과'), '조건부');
  // 판정 줄끼리 다르면 순서와 상관없이 나쁜 쪽으로 읽는다. null 이면 구현·조사 작업에서는 판정이 없는 것과 같아 막지 못한다.
  for (const text of ['판정: 통과\n최종 판정: 불합격', '판정: 불합격\n최종 판정: 통과', '판정: 조건부\n판정: 불합격', '판정: 보류\n판정: 불합격']) assert.equal(verdictIn(text), '불합격', text);
  assert.equal(verdictIn('Verdict: pass\nVerdict: conditional'), '조건부');
  setLang('en');
  assert.equal(tr`검사 결과: ${'통합'} ${'{0}'}`, 'Check result: 통합 {0}');
});

test('영어 팀: 지시부터 보고까지 출력과 표시가 영어다', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'hc-messages-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const d of ['.hc/tasks', '.hc/reports']) mkdirSync(join(root, d), { recursive: true });
  writeFileSync(join(root, '.hc/team.json'), '{"lang":"en"}');
  const env = { ...process.env, HC_SCOPE_ROOT: root, HC_SCOPE_STATE: join(root, '.hc/tasks'), HC_TERMINAL_ID: '' };
  const scope = (...args) => { const r = spawnSync(process.execPath, [fileURLToPath(at('./scope.mjs')), ...args], { env, encoding: 'utf8' }); assert.doesNotMatch(r.stdout + r.stderr, HANGUL); return { code: r.status, out: r.stdout + r.stderr }; };
  const start = (id, body) => { const file = join(root, `.hc/tasks/${id}.body`); writeFileSync(file, body); return scope('start', id, 't9', file); };
  const report = (id, verdict) => { writeFileSync(join(root, `.hc/tasks/${id}.env`), 'TARGET=t9\nTURN=1\n'); writeFileSync(join(root, `.hc/reports/${id}.md`), `[hc-report] id=${id} status=done\n\n## Summary\nVerdict: ${verdict}\n\n## Details\n`); };

  assert.match(start('none', 'Goal: x').out, /no 'Files:' line/);
  assert.equal(start('edit-readonly', 'Mode: review\nFiles: a.js').code, 6);
  assert.match(start('r1', 'Goal: x\nMode: review\nFiles: none').out, /\[Read-only\] This task is review[\s\S]*Verdict: pass \| conditional \| fail/);
  report('r1', 'pass');
  assert.match(scope('settle', 'r1').out, /Reservation closed: r1/);
  assert.equal(start('r2', 'Mode: verify\nFiles: none').code, 0);
  report('r2', 'fail');
  assert.match(scope('settle', 'r2').out, /'fail'.*Fix the findings/);
  assert.match(scope('status').out, /taskID\ttarget[\s\S]*r2\tt9\tdone\tfail/);
  assert.equal(start('w1', 'Files: src/').code, 0);
  report('w1', 'pass');
  assert.match(scope('verify', 'w1', 'read the diff').out, /verified: w1/);
});
