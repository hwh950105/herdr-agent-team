#!/usr/bin/env node
// "에이전트 설정" 화면에서 고를 수 있는 값: 역할, AI, 모델 ID, 생각 깊이. 결과는 JSON 한 줄.
// 모델은 각 CLI가 알려 주는 목록만 쓴다. 읽지 못하면 빈 목록이고, 화면에서 직접 입력할 수 있다.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AIS, DEFAULT_TEAM, ROLES } from './team.mjs';

/** Codex CLI가 저장한 모델 목록(~/.codex/models_cache.json). 공개 형식이 아니라 바뀔 수 있다. */
export function codexModels(text) {
  try {
    return JSON.parse(text).models.filter((m) => m.visibility === 'list' && typeof m.slug === 'string')
      .map((m) => ({ id: m.slug, label: m.display_name ?? m.slug, efforts: (m.supported_reasoning_levels ?? []).map((l) => l.effort).filter((e) => AIS.codex.efforts.includes(e)) }));
  } catch { return []; }
}
/** `agy models` 출력: 한 줄에 '<ID> <표시 이름>'. */
export const agyModels = (text) => String(text ?? '').split(/\r?\n/).map((l) => l.match(/^([a-z0-9][\w.-]*)(?:\t|\s{2,})(\S.*)/)).filter(Boolean).map(([, id, label]) => ({ id, label: label.trim() }));

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let cache = '';
  try { cache = readFileSync(join(process.env.CODEX_HOME || join(homedir(), '.codex'), 'models_cache.json'), 'utf8'); } catch { /* Codex를 쓴 적이 없음 */ }
  const agy = spawnSync('agy', ['models'], { cwd: dirname(process.execPath), encoding: 'utf8', timeout: 15000, windowsHide: true });
  const models = {
    claude: ['Opus', 'Sonnet', 'Haiku', 'Fable'].map((label) => ({ id: label.toLowerCase(), label: `${label} (최신)` })),   // Claude Code는 목록 명령이 없다. 늘 최신 버전을 가리키는 별칭만 둔다
    codex: codexModels(cache),
    agy: agyModels(agy.stdout),
  };
  console.log(JSON.stringify({ roles: ROLES, defaults: DEFAULT_TEAM, ais: Object.fromEntries(Object.entries(AIS).map(([ai, v]) => [ai, { ...v, models: models[ai] }])) }));
}
