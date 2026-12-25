#!/usr/bin/env node
// 팀 운영 설정(.hc/team.json) 읽기·검증·수정. 의존성 없음(Node 18+). scope.mjs·doctor.mjs·up.* 가 쓴다.
// herdr-hq/mods/agent-hq/team.mjs 는 이 파일의 사본이다(관제실이 프로젝트 폴더의 코드를 실행하지 않게). 고치면 함께 복사한다.
//   node .hc/team.mjs                 지금 적용되는 설정
//   node .hc/team.mjs set <항목> <값>  한 항목 수정. 항목: lang mode workers verification review roles.<역할>.<on|ai|model|effort>
//                                     model·effort 값 default = CLI 기본값. ai를 바꾸면 그 역할의 model·effort는 기본값으로 돌아간다
//   --root <폴더>                     다른 프로젝트에 적용
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tr, useLang } from './messages.mjs';

export class Refuse extends Error { constructor(m, code = 6) { super(m); this.code = code; } }

/** 예약·검증 기록(*.scope.json, *.verified.json, *.released.json)을 두는 프로젝트 밖 폴더. 프로젝트 안에 두면 에이전트가 고쳐 검사를 통과한 것처럼 꾸밀 수 있다.
 *  shortcut: 폴더 이름이 프로젝트 경로에서 나오므로 프로젝트를 옮기면 옛 기록이 이어지지 않는다. 옮기는 일이 잦아지면 이름을 바꾸는 명령을 추가한다. */
export function stateDir(root) {
  if (process.env.HC_SCOPE_STATE) return resolve(process.env.HC_SCOPE_STATE);
  const base = process.platform === 'win32' ? process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local') : process.env.XDG_STATE_HOME || join(homedir(), '.local', 'state');
  let real = resolve(root);
  try { real = realpathSync.native(real); } catch { /* 없는 폴더 */ }
  return join(base, 'hc-agents', `scope-${basename(real).replace(/[^A-Za-z0-9_-]/g, '_')}-${createHash('sha256').update(real).digest('hex').slice(0, 12)}`);
}
/** 기록을 읽을 폴더. 밖으로 옮기기 전(처음 쓰기 전)이면 옛 위치인 .hc/tasks. */
export const recordsDir = (root) => { const dir = stateDir(root); return existsSync(dir) ? dir : join(root, '.hc', 'tasks'); };

/** 역할 → 이름, 역할 프롬프트(.hc/prompts/<prompt>.md), 고를 수 있는 AI, 처음 값. pm은 사용자가 여는 터미널이라 끌 수 없다. */
export const ROLES = {
  pm: { label: 'PM', prompt: 'pm', ais: ['claude', 'codex', 'agy'], ai: 'claude', on: true },
  dev1: { label: '풀스택 1', prompt: 'dev', ais: ['claude', 'codex', 'agy'], ai: 'codex', on: true },
  dev2: { label: '풀스택 2', prompt: 'dev', ais: ['claude', 'codex', 'agy'], ai: 'claude', on: true },
  qa: { label: 'QA', prompt: 'qa', ais: ['claude', 'codex', 'agy'], ai: 'claude', on: true },
  art: { label: '아트', prompt: 'art', ais: ['codex', 'agy'], ai: 'codex', on: false },
};
/** AI → 이름과 생각 깊이로 넘길 수 있는 값(각 CLI의 --help, Codex는 모델 목록 기준). */
export const AIS = {
  claude: { label: 'Claude', efforts: ['low', 'medium', 'high', 'xhigh', 'max'] },
  codex: { label: 'Codex', efforts: ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'] },
  agy: { label: 'Antigravity', efforts: ['low', 'medium', 'high', 'xhigh', 'max'] },
};
const MODEL_ID = /^[A-Za-z0-9][\w.:/[\]-]{0,199}$/;   // 실행 인자로 넘어가므로 '-'로 시작하거나 공백이 든 값은 받지 않는다
const isMap = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/** 역할별 설정을 검사하고 빠진 값을 채운다. */
function checkRoles(given) {
  const bad = (what) => { throw new Refuse(tr`.hc/team.json 의 roles${what}`, 1); };
  if (!isMap(given)) bad(tr` 는 객체여야 합니다`);
  for (const role of Object.keys(given)) if (!Object.hasOwn(ROLES, role)) bad(tr`에 모르는 역할이 있습니다: ${role} (사용 가능: ${Object.keys(ROLES).join(', ')})`);
  return Object.fromEntries(Object.entries(ROLES).map(([role, def]) => {
    const own = Object.hasOwn(given, role) ? given[role] : {};
    if (!isMap(own)) bad(tr`.${role} 는 객체여야 합니다`);
    const set = { on: def.on, ai: def.ai, model: null, effort: null };
    for (const key of Object.keys(own)) if (!Object.hasOwn(set, key)) bad(tr`.${role} 에 모르는 항목이 있습니다: ${key} (사용 가능: ${Object.keys(set).join(', ')})`);
    Object.assign(set, own);
    if (typeof set.on !== 'boolean' || (role === 'pm' && !set.on)) bad(tr`.${role}.on 은 ${role === 'pm' ? tr`true (PM은 끌 수 없음)` : 'true | false'} 여야 합니다`);
    if (!def.ais.includes(set.ai)) bad(tr`.${role}.ai 는 ${def.ais.join(' | ')} 여야 합니다: ${JSON.stringify(set.ai)}`);
    if (set.model !== null && !(typeof set.model === 'string' && MODEL_ID.test(set.model))) bad(tr`.${role}.model 은 모델 ID 또는 null 이어야 합니다: ${JSON.stringify(set.model)}`);
    if (set.effort !== null && !AIS[set.ai].efforts.includes(set.effort)) bad(tr`.${role}.effort 는 ${AIS[set.ai].efforts.join(' | ')} 또는 null 이어야 합니다: ${JSON.stringify(set.effort)}`);
    return [role, set];
  }));
}

const oneOf = (...values) => [(v) => values.includes(v), values.join(' | ')];
const FIELDS = {
  lang: ['ko', ...oneOf('ko', 'en')],   // 에이전트가 답변·보고에 쓰는 언어
  mode: ['auto', ...oneOf('solo', 'auto', 'parallel')],
  workers: [2, ...oneOf(0, 1, 2)],
  verification: ['adaptive', ...oneOf('adaptive', 'quick', 'full')],
  review: [false, ...oneOf(true, false)],
};
export const LEVELS = ['adaptive', 'quick', 'full'];

/** init.mjs 가 새 프로젝트에 넣는 값. 이 저장소에서 바꾼 설정은 배포하지 않는다. */
export const DEFAULT_TEAM = check({});

/** 설정 파일이 없으면 null: 작업 방식·위임 수를 제한하지 않는다. */
export function loadTeam(root) {
  const file = join(root, '.hc', 'team.json');
  if (!existsSync(file)) return null;
  let data;
  try { data = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); } catch (e) { throw new Refuse(tr`.hc/team.json 을 해석할 수 없습니다: ${e.message}`, 1); }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Refuse(tr`.hc/team.json 은 JSON 객체여야 합니다.`, 1);
  return check(data);
}

function check(data) {
  if ('agents' in data || 'models' in data) throw new Refuse(tr`.hc/team.json 이 옛 형식입니다(agents·models). 두 항목을 지우고 task team set roles.<역할>.<on|ai|model|effort> 로 다시 정하세요.`, 1);
  const unknown = Object.keys(data).filter((k) => k !== 'roles' && !Object.hasOwn(FIELDS, k));
  if (unknown.length) throw new Refuse(tr`.hc/team.json 에 모르는 항목이 있습니다: ${unknown.join(', ')} (사용 가능: ${Object.keys(FIELDS).join(', ')}, roles)`, 1);
  const base = Object.fromEntries(Object.entries(FIELDS).map(([key, [fallback, valid, hint]]) => {
    const value = Object.hasOwn(data, key) ? data[key] : fallback;
    if (!valid(value)) throw new Refuse(tr`.hc/team.json 의 ${key} 값이 올바르지 않습니다: ${JSON.stringify(value)} (${hint})`, 1);
    return [key, value];
  }));
  return { ...base, roles: checkRoles(Object.hasOwn(data, 'roles') ? data.roles : {}) };
}

/** 한 항목만 바꿔 저장한다. 결과 전체가 올바를 때만 쓰고, 지금 파일이 잘못돼 있으면 덮어쓰지 않는다. */
export function setTeam(root, key, text) {
  if (!existsSync(join(root, '.hc'))) throw new Refuse(tr`.hc 폴더가 없습니다: ${root}`, 1);
  const team = loadTeam(root) ?? check({});
  let value = text;
  try { value = JSON.parse(text); } catch { /* 따옴표 없는 문자열(solo 등) */ }
  let next = { ...team, [key]: value };
  const [, role, field] = key.match(/^roles\.([^.]+)\.([^.]+)$/) ?? [];
  if (role) {
    if (field === 'model' || field === 'effort') value = ['default', 'null'].includes(text) ? null : text;
    const own = { ...team.roles[role], [field]: value };
    // 모델 ID와 생각 깊이는 AI마다 다르므로 AI가 바뀌면 이어 쓰지 않는다.
    if (field === 'ai' && value !== team.roles[role]?.ai) own.model = own.effort = null;
    next = { ...team, roles: { ...team.roles, [role]: own } };
  }
  next = check(next);
  const file = join(root, '.hc', 'team.json');
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    // 기본 언어는 적지 않는다: 관제실이 고친 파일을 lang을 모르는 옛 템플릿의 team.mjs도 읽을 수 있어야 한다.
    writeFileSync(tmp, `${JSON.stringify({ ...next, lang: next.lang === 'ko' ? undefined : next.lang }, null, 2)}\n`, { flag: 'wx' });
    renameSync(tmp, file);
  } catch (e) { rmSync(tmp, { force: true }); throw new Refuse(tr`.hc/team.json 을 저장하지 못했습니다: ${e.code ?? e.message}`, 1); }
  return next;
}

/** 기동 스크립트가 붙인 터미널 이름(<접두사>-<역할>, 겹칠 때 붙는 -t52·-t52-2 포함)이나 역할 이름에서 역할을 찾는다. 없으면 null. */
export const roleOf = (name) => String(name ?? '').match(/(?:^|-)(pm|dev1|dev2|qa|art)(?:-t[0-9][0-9a-z]*(?:-\d+)?)?$/)?.[1] ?? null;

const describeRole = (role, { on, ai, model, effort }) => `${tr(ROLES[role].label)} ${on ? [AIS[ai].label, model, effort].filter(Boolean).join(' ') : tr`꺼짐`}`;
export function describeTeam(team) {
  if (!team) return tr`없음(.hc/team.json 없음, 위임 제한 없음, 역할은 기본값)`;
  return tr`답변 언어 ${team.lang} · 방식 ${team.mode} · 동시 위임 ${team.mode === 'solo' ? 0 : team.workers} · 검증 ${team.verification} · 독립 검토 ${team.review ? tr`필수` : tr`선택`} · ${Object.entries(team.roles).map((r) => describeRole(...r)).join(' · ')}`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const at = args.indexOf('--root');
  const [, given] = at < 0 ? [] : args.splice(at, 2);
  const [cmd, key, ...rest] = args;
  try {
    if (at >= 0 && !given) throw new Refuse(tr`--root 에는 폴더를 지정하세요`, 1);
    const root = given ? resolve(given) : resolve(dirname(fileURLToPath(import.meta.url)), '..');
    useLang(root);
    const team = cmd === 'set' && key && rest.length === 1 ? setTeam(root, key, rest[0]) : loadTeam(root);
    if (cmd === undefined || (cmd === 'set' && rest.length === 1)) console.log(describeTeam(team));
    else throw new Refuse(tr`사용법: team.mjs [set <항목> <값>] [--root <폴더>]`, 1);
  } catch (e) { console.error(e instanceof Refuse ? e.message : e.stack); process.exitCode = 1; }
}
