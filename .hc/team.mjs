#!/usr/bin/env node
// 팀 운영 설정(.hc/team.json) 읽기·검증·수정. 의존성 없음(Node 18+). scope.mjs·doctor.mjs·up.* 가 쓴다.
// herdr-hq/mods/agent-hq/team.mjs 는 이 파일의 사본이다(관제실이 프로젝트 폴더의 코드를 실행하지 않게). 고치면 함께 복사한다.
//   node .hc/team.mjs                 지금 적용되는 설정
//   node .hc/team.mjs set <항목> <값>  한 항목 수정. 항목: lang mode workers verification review roles.<역할>.<on|ai|model|effort|label>
//                                     model·effort 값 default = CLI 기본값. ai를 바꾸면 그 역할의 model·effort는 기본값으로 돌아간다
//   node .hc/team.mjs set roles.<새 역할>.prompt <dev|qa|art|파일 이름>   역할 추가 (예: roles.dev3.prompt dev)
//   node .hc/team.mjs set roles.<추가한 역할> remove                     역할 빼기
//   --root <폴더>                     다른 프로젝트에 적용
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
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
export function recordsDir(root) {
  const dir = stateDir(root);
  // 권한이 없어 볼 수 없는 것(샌드박스)을 없는 것으로 보면 옛 폴더를 읽고 '작업 없음'이라고 하게 된다.
  try { return statSync(dir, { throwIfNoEntry: false }) ? dir : join(root, '.hc', 'tasks'); } catch { return dir; }
}

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
/** 종료 기록(verified·released)의 형식. 깨진 기록을 끝난 작업으로 보지 않게 scope·doctor·관제실이 같이 쓴다. */
export const validEnding = (kind, value) => isObject(value) && typeof value.at === 'string' && Number.isFinite(Date.parse(value.at)) &&
  isObject(value.hashes) && Object.values(value.hashes).every((hash) => typeof hash === 'string' || hash === null) &&
  (kind === 'released' ? typeof value.reason === 'string' : typeof value.note === 'string' && typeof value.scopeChecked === 'boolean');
/** 한 작업의 종료 기록. base는 확장자를 뺀 경로. 링크이거나 형식이 깨진 것이 하나라도 있으면 broken이고, 볼 권한이 없으면 던진다. */
export function readEndings(base) {
  const found = { verified: null, released: null, broken: false };
  for (const kind of ['verified', 'released']) {
    const path = `${base}.${kind}.json`, item = lstatSync(path, { throwIfNoEntry: false });
    if (!item) continue;
    const text = item.isFile() ? readFileSync(path, 'utf8') : '';
    let value = null;
    try { value = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { /* 깨진 기록 */ }
    if (validEnding(kind, value)) found[kind] = value; else found.broken = true;
  }
  return found;
}
/** 검사 실행 기록(시작·종료)이 계획한 명령을 빠짐없이 통과했는지. harness judge와 관제실이 같이 쓴다. */
export function completeRun(first, last) {
  const groups = first.groups ?? (first.scope === 'full' ? ['quick', 'full'] : ['quick']);   // groups: 그때 실행하기로 한 묶음
  if (!Array.isArray(groups) || !['quick', 'quick,full'].includes(groups.join())) return false;   // quick 은 항상 있다
  if (!first.run || typeof first.run !== 'string' || first.run !== last.run) return false;
  if (last.code !== 0 || !Array.isArray(last.checks) || last.checks.length !== last.planned) return false;
  let at = 0;
  for (const group of groups) {
    let n = 0;
    while (last.checks[at]?.group === group && last.checks[at].index === n + 1 && last.checks[at].code === 0) { n++; at++; }
    if (!n) return false;
  }
  return at === last.checks.length;
}

/** 기본 역할 → 이름, 역할 프롬프트(.hc/prompts/<prompt>.md), 고를 수 있는 AI, 처음 값. pm은 사용자가 여는 터미널이라 끌 수 없다. */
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
const ROLE_KEY = /^(?!t\d)[a-z][a-z0-9]{0,11}$/;   // 터미널 이름의 끝이 된다: hc 제한 32자, '-t52' 꼬리와 헷갈리지 않게
const RESERVED = ['dev', 'server', 'guest'];   // 관제실이 서버와 손님을 가리키는 이름
const PROMPT = /^(?!(?:pm|investigator|project|readme)$)[a-z][a-z0-9-]{0,39}$/;
const LABEL = /^[\p{L}\p{N}](?:[\p{L}\p{N} ._·+/-]{0,18}[\p{L}\p{N}.+])?$/u;   // 시스템 프롬프트와 실행 인자에 들어간다
const isMap = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/** 역할별 설정을 검사하고 빠진 값을 채운다. */
function checkRoles(given) {
  const bad = (what) => { throw new Refuse(tr`.hc/team.json 의 roles${what}`, 1); };
  if (!isMap(given)) bad(tr` 는 객체여야 합니다`);
  const extra = Object.keys(given).filter((role) => !Object.hasOwn(ROLES, role));
  // 오타가 새 역할이 되지 않게 추가한 역할에는 prompt 를 꼭 적게 한다.
  for (const role of extra) {
    if (!isMap(given[role]) || !Object.hasOwn(given[role], 'prompt')) bad(tr`에 모르는 역할이 있습니다: ${role} (사용 가능: ${Object.keys(ROLES).join(', ')}. 역할을 추가하려면 task team set roles.<새 역할>.prompt <dev|qa|art|파일 이름>)`);
    if (!ROLE_KEY.test(role) || RESERVED.includes(role)) bad(tr`에 쓸 수 없는 역할 이름이 있습니다: ${role} (영문 소문자로 시작하는 소문자·숫자 12자 이하. ${RESERVED.join(', ')} 제외)`);
    if (typeof given[role].prompt !== 'string' || !PROMPT.test(given[role].prompt)) bad(tr`.${role}.prompt 는 dev | qa | art 또는 .hc/prompts/ 에 있는 파일 이름(확장자 제외)이어야 합니다: ${JSON.stringify(given[role].prompt)}`);
  }
  return Object.fromEntries([...Object.keys(ROLES), ...extra].map((role) => {
    const own = Object.hasOwn(given, role) ? given[role] : {};
    if (!isMap(own)) bad(tr`.${role} 는 객체여야 합니다`);
    const def = ROLES[role] ?? { ...(Object.values(ROLES).find((r) => r.prompt === own.prompt) ?? ROLES.dev2), label: role, on: true };
    const set = { label: def.label, prompt: def.prompt, on: def.on, ai: def.ai, model: null, effort: null };
    for (const key of Object.keys(own)) if (!Object.hasOwn(set, key)) bad(tr`.${role} 에 모르는 항목이 있습니다: ${key} (사용 가능: ${Object.keys(set).join(', ')})`);
    Object.assign(set, own);
    if (Object.hasOwn(ROLES, role) && set.prompt !== def.prompt) bad(tr`.${role}.prompt 는 바꿀 수 없습니다. 다른 지침을 쓰려면 역할을 추가하세요`);
    if (typeof set.label !== 'string' || !LABEL.test(set.label)) bad(tr`.${role}.label 은 글자·숫자로 시작하는 20자 이하 이름이어야 합니다: ${JSON.stringify(set.label)}`);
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
  workers: [2, ...oneOf(0, 1, 2, 3, 4, 5, 6, 7, 8)],
  verification: ['adaptive', ...oneOf('adaptive', 'quick', 'full')],
  review: [false, ...oneOf(true, false)],
};
/** 설정 파일에는 기본값과 다른 이름과 추가한 역할의 prompt만 적는다: 역할을 바꾸지 않은 파일은 이 항목들을 모르는 옛 템플릿도 읽는다. */
const slim = (roles) => Object.fromEntries(Object.entries(roles).map(([role, set]) => [role, {
  ...set, label: set.label === (ROLES[role]?.label ?? role) ? undefined : set.label, prompt: Object.hasOwn(ROLES, role) ? undefined : set.prompt,
}]));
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

/** 지금 쓰는 역할. 설정 파일이 없거나 잘못됐으면 기본 역할(잘못된 설정은 doctor 와 기동·전송이 알린다). */
export function rolesOf(root) {
  try { return loadTeam(root)?.roles ?? DEFAULT_TEAM.roles; } catch { return DEFAULT_TEAM.roles; }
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

/** team.json 의 내용. 설치와 수정이 같은 모양으로 써야 값을 되돌렸을 때 커밋된 파일과 같아진다.
 *  기본 언어는 적지 않는다: 관제실이 고친 파일을 lang을 모르는 옛 템플릿의 team.mjs도 읽을 수 있어야 한다. */
export const teamText = (team) => `${JSON.stringify({ ...team, lang: team.lang === 'ko' ? undefined : team.lang, roles: slim(team.roles) }, null, 2)}\n`;

/** 한 항목만 바꿔 저장한다. 결과 전체가 올바를 때만 쓰고, 지금 파일이 잘못돼 있으면 덮어쓰지 않는다. */
export function setTeam(root, key, text) {
  if (!existsSync(join(root, '.hc'))) throw new Refuse(tr`.hc 폴더가 없습니다: ${root}`, 1);
  const team = loadTeam(root) ?? check({});
  let value = text;
  try { value = JSON.parse(text); } catch { /* 따옴표 없는 문자열(solo 등) */ }
  let next = { ...team, [key]: value };
  const removed = text === 'remove' ? key.match(/^roles\.([^.]+)$/)?.[1] : null;
  if (removed) {
    if (Object.hasOwn(ROLES, removed) || !Object.hasOwn(team.roles, removed)) throw new Refuse(tr`추가한 역할만 뺄 수 있습니다: ${removed}. 기본 역할은 roles.<역할>.on false 로 끄세요.`, 1);
    const { [removed]: _, ...rest } = team.roles;
    next = { ...team, roles: rest };
  }
  const [, role, field] = key.match(/^roles\.([^.]+)\.([^.]+)$/) ?? [];
  if (role) {
    if (field === 'model' || field === 'effort') value = ['default', 'null'].includes(text) ? null : text;
    if (field === 'label') value = text === 'default' ? ROLES[role]?.label ?? role : text.trim();
    if (field === 'prompt') value = text;
    const now = Object.hasOwn(team.roles, role) ? team.roles[role] : {};
    const own = { ...now, [field]: value };
    // 모델 ID와 생각 깊이는 AI마다 다르므로 AI가 바뀌면 이어 쓰지 않는다.
    if (field === 'ai' && value !== now.ai) own.model = own.effort = null;
    next = { ...team, roles: { ...team.roles, [role]: own } };
  }
  next = check(next);
  const file = join(root, '.hc', 'team.json');
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    writeFileSync(tmp, teamText(next), { flag: 'wx' });
    renameSync(tmp, file);
  } catch (e) { rmSync(tmp, { force: true }); throw new Refuse(tr`.hc/team.json 을 저장하지 못했습니다: ${e.code ?? e.message}`, 1); }
  return next;
}

/** 기동 스크립트가 붙인 터미널 이름(<접두사>-<역할>, 겹칠 때 붙는 -t52·-t52-2 포함)이나 역할 이름에서 역할을 찾는다. 없으면 null. */
export const roleOf = (name, roles = ROLES) => String(name ?? '').match(new RegExp(`(?:^|-)(${Object.keys(roles).join('|')})(?:-t[0-9][0-9a-z]*(?:-\\d+)?)?$`))?.[1] ?? null;
/** 터미널 기록으로 팀원인지 본다. 띄울 때 붙인 라벨을 먼저 봐서, 설정에서 뺀 역할의 터미널도 팀원으로 안다. */
export const ROLE_LABEL = 'hc-role';
export const memberRole = (data, roles) => data?.labels?.[ROLE_LABEL] ?? roleOf(data?.name, roles);

const describeRole = ([, { label, on, ai, model, effort }]) => `${tr(label)} ${on ? [AIS[ai].label, model, effort].filter(Boolean).join(' ') : tr`꺼짐`}`;
export function describeTeam(team) {
  if (!team) return tr`없음(.hc/team.json 없음, 위임 제한 없음, 역할은 기본값)`;
  return tr`답변 언어 ${team.lang} · 방식 ${team.mode} · 동시 위임 ${team.mode === 'solo' ? 0 : team.workers} · 검증 ${team.verification} · 독립 검토 ${team.review ? tr`필수(지침)` : tr`선택`} · ${Object.entries(team.roles).map(describeRole).join(' · ')}`;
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
