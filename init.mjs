#!/usr/bin/env node
// 새(또는 기존) 프로젝트 폴더에 herdr-agent-team 협업 파일을 배치한다. Node 18+, 의존성 없음.
// 사용법: node <이 저장소>/init.mjs <프로젝트 폴더> [--dry-run]
// 규칙: 이미 있는 파일은 덮어쓰지 않는다(내용이 다르면 '건너뜀'으로 알린다). .gitignore는 빠진 줄만 덧붙인다.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, appendFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = dirname(fileURLToPath(import.meta.url));
// 배치할 템플릿 파일(디렉터리는 안의 파일 전부). herdr-hq·docs·README는 프로젝트에 넣지 않는다.
const INCLUDE = ['AGENTS.md', 'CLAUDE.md', '.hc', '.claude/agents/hc-qa.md', '.claude/skills/hc-qa-review'];
// 실행 기록·로컬 승인·개인 설정은 배포하지 않는다.
const EXCLUDE_DIRS = new Set(['.hc/tasks', '.hc/reports', '.hc/qa', '.hc/art', '.hc/logs', '.hc/hermes']);
const EXCLUDE_FILE = (rel) => rel === '.hc/local.env' || /^\.hc\/[^/]*\.local\.json$/.test(rel);
// 협업 실행 기록과 개인 권한 파일이 커밋되지 않게 하는 최소 줄.
const GITIGNORE = ['.hc/tasks/', '.hc/reports/', '.hc/qa/', '.hc/art/', '.hc/logs/', '.hc/local.env', '.hc/*.local.json', '**/.claude/settings.local.json'];

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const targets = args.filter((a) => a !== '--dry-run');
if (targets.length !== 1 || args.some((a) => a.startsWith('--') && a !== '--dry-run')) {
  console.error('사용법: node init.mjs <프로젝트 폴더> [--dry-run]');
  process.exit(1);
}
const DST = resolve(targets[0]);
if (DST === SRC || DST.startsWith(SRC + sep)) {
  console.error(`템플릿 저장소 자신(또는 그 안)에는 배치하지 않습니다: ${DST}`);
  process.exit(1);
}

const posix = (p) => p.split(sep).join('/');
function walk(rel, out) {
  const abs = join(SRC, rel);
  if (!existsSync(abs)) throw new Error(`템플릿에 없는 경로: ${rel}`);
  if (statSync(abs).isDirectory()) {
    if (EXCLUDE_DIRS.has(rel)) return;
    for (const name of readdirSync(abs)) walk(posix(join(rel, name)), out);
  } else if (!EXCLUDE_FILE(rel)) out.push(rel);
}
const files = [];
for (const rel of INCLUDE) walk(rel, files);

const result = { copied: [], same: [], skipped: [] };
for (const rel of files) {
  const from = join(SRC, rel);
  const to = join(DST, rel);
  if (existsSync(to)) {
    (readFileSync(to).equals(readFileSync(from)) ? result.same : result.skipped).push(rel);
    continue;
  }
  result.copied.push(rel);
  if (!dryRun) {
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(from, to);
  }
}

// .gitignore: 없으면 템플릿 전체(비밀 파일 제외 규칙 포함), 있으면 빠진 최소 줄만 덧붙인다.
const giDst = join(DST, '.gitignore');
let giNote;
if (!existsSync(giDst)) {
  giNote = '.gitignore 새로 만듦(템플릿 전체)';
  if (!dryRun) copyFileSync(join(SRC, '.gitignore'), giDst);
} else {
  const have = new Set(readFileSync(giDst, 'utf8').split(/\r?\n/).map((l) => l.trim()));
  const missing = GITIGNORE.filter((l) => !have.has(l));
  giNote = missing.length ? `.gitignore에 ${missing.length}줄 추가: ${missing.join(' ')}` : '.gitignore 변경 없음';
  if (missing.length && !dryRun) {
    const text = readFileSync(giDst, 'utf8');
    appendFileSync(giDst, `${text.endsWith('\n') || text === '' ? '' : '\n'}\n# herdr-agent-team 실행 기록·로컬 설정\n${missing.join('\n')}\n`);
  }
}
if (!dryRun) mkdirSync(join(DST, '.hc', 'reports'), { recursive: true });

const head = dryRun ? '[미리보기] 실제로 쓰지 않았습니다.' : '배치 완료.';
console.log(`${head} 대상: ${DST}`);
console.log(`- 복사 ${result.copied.length}개, 같음 ${result.same.length}개, 건너뜀(내용 다름) ${result.skipped.length}개`);
for (const rel of result.skipped) console.log(`  건너뜀: ${rel}  (기존 파일 유지. 필요하면 템플릿과 직접 비교)`);
console.log(`- ${giNote}`);
console.log(`다음 단계:
  1. ${posix(relative(process.cwd(), join(DST, 'AGENTS.md'))) || 'AGENTS.md'} 의 5절(기술 스택·담당·테스트 명령)을 채운다.
  2. Herdr 앱에서 이 폴더를 열고, 앱 안 터미널에서 claude 를 실행한다.
  3. Claude에게 "에이전트 팀 띄워 줘" (Windows: .hc\\up.ps1 --qa, macOS: .hc/up.sh --qa). 첫 실행의 신뢰·권한 창은 직접 고른다.`);
