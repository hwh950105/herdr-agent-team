#!/usr/bin/env node
// 역할 프롬프트(.hc/prompts/<역할>.md) 찾기·검사. 의존성 없음(Node 18+). 역할 목록은 team.mjs(기본 역할과 .hc/team.json 에 추가한 역할).
//   node .hc/prompts.mjs [list]                   파일과 크기
//   node .hc/prompts.mjs validate                 필수 항목·크기 검사
//   node .hc/prompts.mjs header <터미널 이름>      지시문 앞에 붙일 줄. 팀 터미널이 아니면 빈 출력
//   node .hc/prompts.mjs show <역할|터미널 이름>   실제로 적용되는 프롬프트
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tr, useLang } from './messages.mjs';
import { roleOf, rolesOf } from './team.mjs';

export const DEFAULT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SECTIONS = [['Role', '역할 정의'], ['Scope', '담당 범위'], ['Limits', '금지 경계'], ['Quality bar', '작업 및 품질 기준'], ['Reporting', '보고 및 소통 규칙']];   // 한국어 제목: 프로젝트가 직접 고쳐 둔 옛 프롬프트
const MAX_BYTES = 12000;   // 지시마다 읽으므로 짧게 유지한다
const promptsOf = (root) => [...new Set(Object.values(rolesOf(root)).map((r) => r.prompt)), 'investigator'];

const fileOf = (root, name) => join(root, '.hc', 'prompts', `${name}.md`);
const read = (file) => existsSync(file) ? readFileSync(file, 'utf8').replace(/^\uFEFF/, '') : null;

/** project.md 에 예시가 아닌 내용이 있는가. */
export function isProjectContextCustomized(text) {
  return (text ?? '').replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/).map((l) => l.trim())
    .some((l) => l && !l.startsWith('#') && !/:\s*\((?:예:|e\.g\.).*\)\s*$/.test(l));
}
const projectFile = (root) => { const file = fileOf(root, 'project'); return isProjectContextCustomized(read(file)) ? file : null; };

export function listPrompts(root = DEFAULT_ROOT) {
  return promptsOf(root).map((name) => { const text = read(fileOf(root, name)); return { name, file: `.hc/prompts/${name}.md`, bytes: text === null ? null : Buffer.byteLength(text) }; });
}

export function validatePrompts(root = DEFAULT_ROOT) {
  const errors = [], warnings = [];
  for (const { name, file, bytes } of listPrompts(root)) {
    if (bytes === null) { errors.push(tr`프롬프트 파일이 없습니다: ${file}`); continue; }
    if (bytes > MAX_BYTES) warnings.push(tr`${file} 이 너무 깁니다(${bytes}B, 권장 ${MAX_BYTES}B 이하)`);
    const headings = read(fileOf(root, name)).split(/\r?\n/).map((l) => l.match(/^##\s+(.+?)\s*$/)?.[1]);
    const missing = SECTIONS.filter((names) => !names.some((n) => headings.includes(n))).map(([name]) => name);
    if (missing.length) errors.push(tr`${file} 에 필수 항목이 없습니다: ${missing.join(', ')}`);
  }
  return { ok: errors.length === 0, errors, warnings, checked: promptsOf(root).length };
}

export function buildPromptHeader(root, target) {
  const roles = rolesOf(root), role = String(target).split(/\s+/).map((name) => roleOf(name, roles)).find(Boolean);
  if (!role) return '';
  useLang(root);
  const project = projectFile(root);
  // 판: 내용이 바뀌면 달라진다. 지시마다 같은 파일을 다시 읽지 않게 하되, 고친 내용은 놓치지 않게 한다.
  const edition = (file) => tr`${file} (판 ${createHash('sha1').update(read(file) ?? '').digest('hex').slice(0, 7)})`;
  return [
    tr`[역할] 너는 이 팀의 ${tr(roles[role].label)}(${role})이다.${role === 'pm' ? '' : tr` PM이 아니다.`}`,
    tr`[공동 규칙] 이 세션에서 아직 읽지 않았으면 먼저 ${join(root, '.hc', 'AGENTS.md')} 를 끝까지 읽고 따른다.`,
    ...(project ? [tr`[프로젝트 규칙] 시작 전에 ${edition(project)} 를 확인한다.`] : []),
    tr`[역할 지침] 시작 전에 ${edition(fileOf(root, roles[role].prompt))} 를 읽고 따른다(이 지시·.hc/AGENTS.md 와 다르면 그쪽이 우선).`,
    tr`[언어] 규칙 문서는 영어지만 답변, 보고 파일, 보고 메시지는 한국어로 쓴다. 표시는 이 지시문의 표기(담당 파일:, 판정:, ## 요약 등)를 따른다.`,
    tr`위 파일은 이 세션에서 같은 판을 이미 읽었고 내용이 대화에 남아 있으면 다시 읽지 않는다.`,
  ].join('\n');
}

export function renderPrompt(root, target) {
  const roles = rolesOf(root), role = roleOf(target, roles), name = role ? roles[role].prompt : target;
  if (!promptsOf(root).includes(name)) throw new Error(tr`모르는 역할입니다: ${target} (사용 가능: ${[...Object.keys(roles), 'investigator'].join(', ')})`);
  const text = read(fileOf(root, name));
  if (text === null) throw new Error(tr`프롬프트 파일이 없습니다: .hc/prompts/${name}.md`);
  const project = projectFile(root);
  return `${[...(project ? [read(project)] : []), text].map((t) => t.trim()).join('\n\n---\n\n')}\n`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd = 'list', ...rest] = process.argv.slice(2);
  try {
    if (cmd === 'list') {
      for (const { file, bytes } of listPrompts()) console.log(`${file}\t${bytes === null ? tr`없음` : `${bytes}B`}`);
      console.log(`.hc/prompts/project.md\t${projectFile(DEFAULT_ROOT) ? tr`작성됨` : tr`예시 그대로(지시에 붙이지 않음)`}`);
    } else if (cmd === 'validate') {
      const { ok, errors, warnings, checked } = validatePrompts();
      for (const w of warnings) console.error(tr`[주의] ${w}`);
      for (const e of errors) console.error(tr`[오류] ${e}`);
      if (ok) console.log(tr`프롬프트 검증 통과: ${checked}개`); else process.exitCode = 1;
    } else if (cmd === 'header' && rest.length) {
      const text = buildPromptHeader(DEFAULT_ROOT, rest.join(' '));
      if (text) console.log(text);
    } else if (cmd === 'show' && rest.length === 1) process.stdout.write(renderPrompt(DEFAULT_ROOT, rest[0]));
    else throw new Error(tr`사용법: prompts.mjs [list | validate | header <터미널 이름> | show <역할>]`);
  } catch (e) { console.error(tr`오류: ${e.message}`); process.exitCode = 1; }
}
