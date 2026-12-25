// 화면 번역 시험. 실행: node --test herdr-hq/test/i18n.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { EN, setLang, tr } from '../mods/agent-hq/i18n.js';

const MOD = new URL('../mods/agent-hq/', import.meta.url);

/** 소스의 tr`…` 를 사전 키로 바꾼다. ${…} 안에 또 템플릿이 있어도 된다. */
function keysOf(src) {
  const scan = (k) => {
    let key = '', n = 0;
    while (src[k] !== '`') {
      if (src[k] === '\\') { key += src[k + 1]; k += 2; continue; }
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

test('화면 문구와 역할 이름은 모두 영어 번역이 있고, 넣을 값의 자리가 같다', () => {
  const files = readdirSync(MOD).filter((f) => f.endsWith('.js') && f !== 'i18n.js');
  const keys = files.flatMap((f) => keysOf(readFileSync(new URL(f, MOD), 'utf8')));
  assert.ok(keys.length > 200, String(keys.length));
  // 함수 밖의 상수(상태 이름 등)는 쓰는 자리에서 tr(값)으로 번역하므로 글자 그대로 찾는다.
  const constants = files.flatMap((f) => [...readFileSync(new URL(f, MOD), 'utf8').matchAll(/^(?:export )?const [A-Z_]+ = [\s\S]*?;$/gm)]
    .flatMap(([body]) => [...body.replace(/\/\/.*$/gm, '').matchAll(/"([^"\n]*[가-힣][^"\n]*)"/g)].map((m) => m[1])));
  const { roles, fallback } = JSON.parse(readFileSync(new URL('roles.json', MOD), 'utf8'));
  const names = [...roles, fallback].flatMap((r) => [r.label, r.agent]).filter((v) => /[가-힣]/.test(v ?? ''));
  assert.deepEqual([...new Set([...keys, ...constants, ...names])].filter((k) => !Object.hasOwn(EN, k)), []);
  const slots = (text) => [...new Set(text.match(/\{\d+\}/g) ?? [])].sort().join();
  assert.deepEqual(Object.entries(EN).filter(([ko, en]) => slots(ko) !== slots(en)), []);
});

test('영어일 때만 번역하고, 표에 없는 글은 그대로 둔다', (t) => {
  t.after(() => setLang('ko'));
  assert.equal(tr`${3}분 전`, '3분 전');
  setLang('en');
  assert.equal(tr`${3}분 전`, '3m ago');
  assert.equal(tr('승인 필요'), 'Needs approval');
  assert.equal(tr('표에 없는 글'), '표에 없는 글');
  assert.equal(tr(undefined), '');
  assert.equal(tr`${'$& {1}'}초`, '$& {1}s');
});
