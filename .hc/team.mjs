#!/usr/bin/env node
// 팀 운영 설정(.hc/team.json) 읽기·검증. 의존성 없음(Node 18+). scope.mjs·doctor.mjs·up.* 가 쓴다.
//   node .hc/team.mjs                 지금 적용되는 설정
//   node .hc/team.mjs model <역할>    그 역할의 모델 ID 한 줄(지정이 없으면 빈 출력). 기동 스크립트용
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Refuse } from './harness.mjs';

const ROLES = ['codex', 'agy', 'qa'];
const oneOf = (...values) => [(v) => values.includes(v), values.join(' | ')];
const FIELDS = {
  mode: ['auto', ...oneOf('solo', 'auto', 'parallel')],
  workers: [2, ...oneOf(0, 1, 2)],
  verification: ['adaptive', ...oneOf('adaptive', 'quick', 'full')],
  review: [false, ...oneOf(true, false)],
  // 모델 ID는 실행 인자로 넘어가므로 '-'로 시작하거나 공백이 든 값은 받지 않는다.
  models: [{}, (v) => v && typeof v === 'object' && !Array.isArray(v) && Object.entries(v).every(([k, m]) => ROLES.includes(k) && (m === null || (typeof m === 'string' && /^[A-Za-z0-9][\w.:/[\]-]{0,199}$/.test(m)))), `${ROLES.join('·')} 별 모델 ID 또는 null`],
};
export const LEVELS = ['adaptive', 'quick', 'full'];

/** 설정 파일이 없으면 null: 작업 방식·위임 수를 제한하지 않는다. */
export function loadTeam(root) {
  const file = join(root, '.hc', 'team.json');
  if (!existsSync(file)) return null;
  let data;
  try { data = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); } catch (e) { throw new Refuse(`.hc/team.json 을 해석할 수 없습니다: ${e.message}`, 1); }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Refuse('.hc/team.json 은 JSON 객체여야 합니다.', 1);
  const unknown = Object.keys(data).filter((k) => !Object.hasOwn(FIELDS, k));
  if (unknown.length) throw new Refuse(`.hc/team.json 에 모르는 항목이 있습니다: ${unknown.join(', ')} (사용 가능: ${Object.keys(FIELDS).join(', ')})`, 1);
  return Object.fromEntries(Object.entries(FIELDS).map(([key, [fallback, valid, hint]]) => {
    const value = Object.hasOwn(data, key) ? data[key] : fallback;
    if (!valid(value)) throw new Refuse(`.hc/team.json 의 ${key} 값이 올바르지 않습니다: ${JSON.stringify(value)} (${hint})`, 1);
    return [key, value];
  }));
}

export function describeTeam(team) {
  if (!team) return '없음(.hc/team.json 없음, 위임 제한 없음)';
  const models = ROLES.map((r) => `${r}=${team.models[r] ?? 'CLI 기본값'}`).join(', ');
  return `방식 ${team.mode} · 동시 위임 ${team.mode === 'solo' ? 0 : team.workers} · 검증 ${team.verification} · 독립 검토 ${team.review ? '필수' : '선택'} · 모델 ${models}`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, role, ...rest] = process.argv.slice(2);
  try {
    const team = loadTeam(resolve(dirname(fileURLToPath(import.meta.url)), '..'));
    if (cmd === undefined) console.log(describeTeam(team));
    else if (cmd === 'model' && role && !rest.length) { const m = team?.models[role]; if (m) console.log(m); }
    else throw new Refuse('사용법: team.mjs [model <역할>]', 1);
  } catch (e) { console.error(e instanceof Refuse ? e.message : e.stack); process.exitCode = 1; }
}
