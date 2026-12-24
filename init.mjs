#!/usr/bin/env node
// 새(또는 기존) 프로젝트 폴더에 herdr-agent-team 협업 파일을 배치한다. Node 18+, 의존성 없음.
// 사용법: node <이 저장소>/init.mjs <프로젝트 폴더> [--dry-run]
// 규칙: 이미 있는 파일은 덮어쓰지 않는다(내용이 다르면 '건너뜀'으로 알린다). .gitignore는 빠진 줄만 덧붙인다.
import { appendFileSync, constants, copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const templatePath = dirname(fileURLToPath(import.meta.url));
const SRC = realpathSync.native(templatePath);
// 배치할 템플릿 파일(디렉터리는 안의 파일 전부). herdr-hq·docs·README는 프로젝트에 넣지 않는다.
const INCLUDE = ['AGENTS.md', 'CLAUDE.md', '.hc', '.claude/agents/hc-qa.md', '.claude/skills/hc-qa-review'];
// 실행 기록·로컬 승인·개인 설정과 이 저장소 전용 검사 명령(harness.json)은 배포하지 않는다.
const EXCLUDE_DIRS = ['.hc/tasks', '.hc/reports', '.hc/qa', '.hc/art', '.hc/logs', '.hc/hermes'];
const EXCLUDE_FILE = (rel) => ['.hc/local.env', '.hc/results.jsonl', '.hc/harness.json'].includes(rel) || /^\.hc\/[^/]*\.local\.json$/.test(rel);
// 협업 실행 기록과 개인 권한 파일이 커밋되지 않게 하는 최소 줄.
const GITIGNORE = ['.hc/tasks/', '.hc/reports/', '.hc/qa/', '.hc/art/', '.hc/logs/', '.hc/results.jsonl', '.hc/local.env', '.hc/*.local.json', '**/.claude/settings.local.json'];
const AGY_APPROVAL_DEFAULT = '없음 (승인하면 날짜와 함께 적고 .hc/local.env에 AGY_MODE=bypass)';

function projectAgents(file) {
  const sections = readFileSync(file, 'utf8').split(/(?=^##[ \t])/m);
  const projectSection = sections.findIndex((section) => /^\uFEFF?##[ \t]+5\.[ \t]/.test(section));
  if (projectSection >= 0) {
    sections[projectSection] = sections[projectSection].replace(
      /^(\|[ \t]*Antigravity 권한 우회 승인 기록[ \t]*\|)[^\r\n]*(\|[ \t]*)(?=\r?$)/m,
      `$1 ${AGY_APPROVAL_DEFAULT} $2`,
    );
  }
  return Buffer.from(sections.join(''));
}

/** 이 저장소의 값 대신 기본값으로 배포할 파일의 내용. 나머지는 null(그대로 복사). */
async function contentOf(rel, from) {
  if (rel === 'AGENTS.md') return projectAgents(from);
  if (rel === '.hc/team.json') return Buffer.from(`${JSON.stringify((await import(pathToFileURL(join(SRC, '.hc', 'team.mjs')))).DEFAULT_TEAM, null, 2)}\n`);
  return null;
}

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const targets = args.filter((a) => a !== '--dry-run');
if (targets.length !== 1 || args.some((a) => a.startsWith('--') && a !== '--dry-run')) {
  console.error('사용법: node init.mjs <프로젝트 폴더> [--dry-run]');
  process.exit(1);
}
const requested = resolve(targets[0]);
const pathKey = (p) => process.platform === 'win32' ? p.toLowerCase() : p;
function within(root, file) {
  const rel = relative(pathKey(root), pathKey(file));
  return rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}
function projectedRealPath(file) {
  if (lstatSync(file, { throwIfNoEntry: false })) return realpathSync.native(file);
  const parent = dirname(file);
  if (parent === file) throw new Error(`파일시스템 루트를 찾을 수 없습니다: ${file}`);
  return join(projectedRealPath(parent), basename(file));
}
let DST;
try { DST = projectedRealPath(requested); }
catch (error) {
  console.error(`대상 경로를 확인할 수 없습니다: ${requested} (${error.message})`);
  process.exit(1);
}
if (within(SRC, DST) || within(templatePath, requested)) {
  console.error(`템플릿 저장소 자신(또는 그 안)에는 배치하지 않습니다: ${requested}`);
  process.exit(1);
}

const posix = (p) => p.split(sep).join('/');
const result = { copied: [], same: [], skipped: [], refused: [] };
function refuse(root, rel, reason) {
  result.refused.push(`${root === SRC ? '원본' : '대상'} ${rel} (${reason})`);
  return null;
}
function checkedPath(root, rel) {
  let current = root;
  for (const segment of rel.split('/')) {
    current = join(current, segment);
    if (!lstatSync(current, { throwIfNoEntry: false })?.isSymbolicLink()) continue;
    let actual;
    try { actual = realpathSync.native(current); }
    catch { return refuse(root, rel, '링크의 실제 경로를 확인할 수 없음'); }
    if (!within(root, actual)) return refuse(root, rel, `루트 밖 링크: ${actual}`);
    current = actual;
  }
  return current;
}
function excluded(rel) {
  const key = pathKey(rel);
  return EXCLUDE_DIRS.some((dir) => key === dir || key.startsWith(`${dir}/`)) || EXCLUDE_FILE(key);
}
function walk(rel, ancestors = []) {
  if (excluded(rel)) return;
  const abs = checkedPath(SRC, rel);
  if (!abs || excluded(posix(relative(SRC, abs)))) return;
  if (!existsSync(abs)) throw new Error(`템플릿에 없는 경로: ${rel}`);
  if (statSync(abs).isDirectory()) {
    const key = pathKey(abs);
    if (ancestors.includes(key)) {
      refuse(SRC, rel, '순환 디렉터리 링크');
      return;
    }
    for (const name of readdirSync(abs)) walk(`${rel}/${name}`, [...ancestors, key]);
  } else files.push({ rel, from: abs });
}
const files = [];
for (const rel of INCLUDE) walk(rel);

for (const { rel, from } of files) {
  const to = checkedPath(DST, rel);
  if (!to) continue;
  const content = await contentOf(rel, from);
  if (existsSync(to)) {
    (readFileSync(to).equals(content ?? readFileSync(from)) ? result.same : result.skipped).push(rel);
    continue;
  }
  result.copied.push(rel);
  if (!dryRun) {
    mkdirSync(dirname(to), { recursive: true });
    if (content) writeFileSync(to, content, { flag: 'wx' });
    else copyFileSync(from, to, constants.COPYFILE_EXCL);
  }
}

// .gitignore: 없으면 템플릿 전체(비밀 파일 제외 규칙 포함), 있으면 빠진 최소 줄만 덧붙인다.
const giDst = checkedPath(DST, '.gitignore');
let giNote = '.gitignore 배치 거부';
if (giDst && !existsSync(giDst)) {
  const giSrc = checkedPath(SRC, '.gitignore');
  if (giSrc && !excluded(posix(relative(SRC, giSrc)))) {
    giNote = '.gitignore 새로 만듦(템플릿 전체)';
    if (!dryRun) {
      mkdirSync(dirname(giDst), { recursive: true });
      copyFileSync(giSrc, giDst, constants.COPYFILE_EXCL);
    }
  } else if (giSrc) {
    refuse(SRC, '.gitignore', '배포 제외 경로를 가리키는 링크');
  }
} else if (giDst) {
  const text = readFileSync(giDst, 'utf8');
  const have = new Set(text.split(/\r?\n/).map((l) => l.trim()));
  const missing = GITIGNORE.filter((l) => !have.has(l));
  giNote = missing.length ? `.gitignore에 ${missing.length}줄 추가: ${missing.join(' ')}` : '.gitignore 변경 없음';
  if (missing.length && !dryRun) {
    const flag = constants.O_WRONLY | constants.O_APPEND | (constants.O_NOFOLLOW ?? 0);
    appendFileSync(giDst, `${text.endsWith('\n') || text === '' ? '' : '\n'}\n# herdr-agent-team 실행 기록·로컬 설정\n${missing.join('\n')}\n`, { flag });
  }
}
const reports = checkedPath(DST, '.hc/reports');
if (reports && !dryRun) mkdirSync(reports, { recursive: true });

const head = dryRun ? '[미리보기] 실제로 쓰지 않았습니다.' : result.refused.length ? '일부 항목을 배치하지 않았습니다.' : '배치 완료.';
console.log(`${head} 대상: ${requested}`);
console.log(`- 복사 ${result.copied.length}개, 같음 ${result.same.length}개, 건너뜀(내용 다름) ${result.skipped.length}개`);
for (const rel of result.skipped) console.log(`  건너뜀: ${rel}  (기존 파일 유지. 필요하면 템플릿과 직접 비교)`);
console.log(`- ${giNote}`);
for (const item of result.refused) console.error(`  거부: ${item}`);
if (result.refused.length) process.exitCode = 1;
console.log(`다음 단계:
  1. ${posix(relative(process.cwd(), join(DST, 'AGENTS.md'))) || 'AGENTS.md'} 의 5절(기술 스택·담당·테스트 명령)과 .hc/prompts/project.md 를 채운다.
  2. node ${posix(relative(process.cwd(), join(DST, '.hc/doctor.mjs'))) || '.hc/doctor.mjs'} 로 프롬프트·설정 상태를 점검한다.
  3. Herdr 앱에서 이 폴더를 열고, 앱 안 터미널에서 claude 를 실행한 뒤 "에이전트 팀 띄워 줘" (Windows: .hc\\up.ps1, macOS: .hc/up.sh)를 요청한다.`);
