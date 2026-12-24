#!/usr/bin/env node
// 팀 운영 설정(.hc/team.json) 읽기·검증·수정. 의존성 없음(Node 18+). scope.mjs·doctor.mjs·up.* 가 쓴다.
// herdr-hq/mods/agent-hq/team.mjs 는 이 파일의 사본이다(관제실이 프로젝트 폴더의 코드를 실행하지 않게). 고치면 함께 복사한다.
//   node .hc/team.mjs                 지금 적용되는 설정
//   node .hc/team.mjs model <역할>    그 역할의 모델 ID 한 줄(지정이 없으면 빈 출력). 기동 스크립트용
//   node .hc/team.mjs off             꺼 둔 에이전트와 대신 맡을 담당(한 줄에 '<역할> <담당>'). 기동 스크립트용
//   node .hc/team.mjs set <항목> <값>  한 항목 수정. 항목: mode workers verification review agents.<역할> models.<역할>, 모델 값 default = 지정 해제
//   --root <폴더>                     다른 프로젝트에 적용
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export class Refuse extends Error { constructor(m, code = 6) { super(m); this.code = code; } }

const ROLES = ['codex', 'agy', 'qa'];
// agents 값: 'on' 또는 껐을 때 대신 맡을 담당. claude = 지휘자가 직접.
const SUBSTITUTES = { codex: ['agy', 'claude'], agy: ['codex', 'claude'], qa: ['codex', 'claude'] };
const oneOf = (...values) => [(v) => values.includes(v), values.join(' | ')];
const FIELDS = {
  mode: ['auto', ...oneOf('solo', 'auto', 'parallel')],
  workers: [2, ...oneOf(0, 1, 2)],
  verification: ['adaptive', ...oneOf('adaptive', 'quick', 'full')],
  review: [false, ...oneOf(true, false)],
  agents: [{}, (v) => v && typeof v === 'object' && !Array.isArray(v) && Object.entries(v).every(([r, s]) => ROLES.includes(r) && (s === 'on' || (SUBSTITUTES[r].includes(s) && (s === 'claude' || (v[s] ?? 'on') === 'on')))),
    `${ROLES.join('·')} 별 on 또는 대신 맡을 담당: ${ROLES.map((r) => `${r}→${SUBSTITUTES[r].join('|')}`).join(', ')}. 대신 맡을 담당은 켜져 있어야 함`],
  // 모델 ID는 실행 인자로 넘어가므로 '-'로 시작하거나 공백이 든 값은 받지 않는다.
  models: [{}, (v) => v && typeof v === 'object' && !Array.isArray(v) && Object.entries(v).every(([k, m]) => ROLES.includes(k) && (m === null || (typeof m === 'string' && /^[A-Za-z0-9][\w.:/[\]-]{0,199}$/.test(m)))), `${ROLES.join('·')} 별 모델 ID 또는 null`],
};
export const LEVELS = ['adaptive', 'quick', 'full'];

/** init.mjs 가 새 프로젝트에 넣는 값. 이 저장소에서 바꾼 설정은 배포하지 않는다. */
export const DEFAULT_TEAM = { ...check({}), agents: Object.fromEntries(ROLES.map((r) => [r, 'on'])), models: Object.fromEntries(ROLES.map((r) => [r, null])) };

/** 설정 파일이 없으면 null: 작업 방식·위임 수를 제한하지 않는다. */
export function loadTeam(root) {
  const file = join(root, '.hc', 'team.json');
  if (!existsSync(file)) return null;
  let data;
  try { data = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); } catch (e) { throw new Refuse(`.hc/team.json 을 해석할 수 없습니다: ${e.message}`, 1); }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Refuse('.hc/team.json 은 JSON 객체여야 합니다.', 1);
  return check(data);
}

function check(data) {
  const unknown = Object.keys(data).filter((k) => !Object.hasOwn(FIELDS, k));
  if (unknown.length) throw new Refuse(`.hc/team.json 에 모르는 항목이 있습니다: ${unknown.join(', ')} (사용 가능: ${Object.keys(FIELDS).join(', ')})`, 1);
  return Object.fromEntries(Object.entries(FIELDS).map(([key, [fallback, valid, hint]]) => {
    const value = Object.hasOwn(data, key) ? data[key] : fallback;
    if (!valid(value)) throw new Refuse(`.hc/team.json 의 ${key} 값이 올바르지 않습니다: ${JSON.stringify(value)} (${hint})`, 1);
    return [key, value];
  }));
}

/** 한 항목만 바꿔 저장한다. 결과 전체가 올바를 때만 쓰고, 지금 파일이 잘못돼 있으면 덮어쓰지 않는다. */
export function setTeam(root, key, text) {
  if (!existsSync(join(root, '.hc'))) throw new Refuse(`.hc 폴더가 없습니다: ${root}`, 1);
  const team = loadTeam(root) ?? check({});
  const [, map, role] = key.match(/^(models|agents)\.(.+)$/) ?? [];
  let next;
  if (role) next = { ...team, [map]: { ...team[map], [role]: map === 'models' && text === 'default' ? null : text } };
  else {
    let value = text;
    try { value = JSON.parse(text); } catch { /* 따옴표 없는 문자열(solo 등) */ }
    next = { ...team, [key]: value };
  }
  next = check(next);
  const file = join(root, '.hc', 'team.json');
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    writeFileSync(tmp, `${JSON.stringify(next, null, 2)}\n`, { flag: 'wx' });
    renameSync(tmp, file);
  } catch (e) { rmSync(tmp, { force: true }); throw new Refuse(`.hc/team.json 을 저장하지 못했습니다: ${e.code ?? e.message}`, 1); }
  return next;
}

/** 꺼 둔 에이전트: { 역할: 대신 맡을 담당 } */
export const offRoles = (team) => Object.fromEntries(Object.entries(team?.agents ?? {}).filter(([, s]) => s !== 'on'));

/** 터미널 이름(art·충돌 회피 접미사 포함)이 꺼 둔 에이전트면 [역할, 대신 맡을 담당]. */
export function offTarget(team, name) {
  const role = String(name ?? '').match(/-(codex|agy|qa)(?:-t[0-9][0-9a-z]*(?:-\d+)?)?$/)?.[1];
  const substitute = role && offRoles(team)[role];
  return substitute ? [role, substitute] : null;
}

export function describeTeam(team) {
  if (!team) return '없음(.hc/team.json 없음, 위임 제한 없음)';
  const models = ROLES.map((r) => `${r}=${team.models[r] ?? 'CLI 기본값'}`).join(', ');
  const off = Object.entries(offRoles(team)).map(([r, s]) => `${r}(대신 ${s})`).join(', ');
  return `방식 ${team.mode} · 동시 위임 ${team.mode === 'solo' ? 0 : team.workers} · 검증 ${team.verification} · 독립 검토 ${team.review ? '필수' : '선택'}${off ? ` · 꺼짐 ${off}` : ''} · 모델 ${models}`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const at = args.indexOf('--root');
  const [, given] = at < 0 ? [] : args.splice(at, 2);
  const [cmd, role, ...rest] = args;
  try {
    if (at >= 0 && !given) throw new Refuse('--root 에는 폴더를 지정하세요', 1);
    const root = given ? resolve(given) : resolve(dirname(fileURLToPath(import.meta.url)), '..');
    const team = cmd === 'set' && role && rest.length === 1 ? setTeam(root, role, rest[0]) : loadTeam(root);
    if (cmd === undefined || (cmd === 'set' && rest.length === 1)) console.log(describeTeam(team));
    else if (cmd === 'model' && role && !rest.length) { const m = team?.models[role]; if (m) console.log(m); }
    else if (cmd === 'off' && !role) for (const row of Object.entries(offRoles(team))) console.log(row.join(' '));
    else throw new Refuse('사용법: team.mjs [model <역할> | off | set <항목> <값>] [--root <폴더>]', 1);
  } catch (e) { console.error(e instanceof Refuse ? e.message : e.stack); process.exitCode = 1; }
}
