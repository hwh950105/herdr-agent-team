#!/usr/bin/env node
// 새(또는 기존) 프로젝트 폴더에 herdr-agent-team 협업 파일을 배치한다. Node 18+, 의존성 없음.
// 사용법: node <이 저장소>/init.mjs <프로젝트 폴더> [--update] [--dry-run] [--yes]
//   설치: 이미 있는 파일은 덮어쓰지 않는다. AGENTS.md·CLAUDE.md 는 관리 블록만 덧붙이고 .gitignore는 빠진 줄만 덧붙인다.
//   --update: 직접 고치지 않은 템플릿 파일만 새 내용으로 바꾸고, 템플릿에서 없어진 파일을 지운다. 고친 파일은 두고 알린다.
//             핵심 스크립트(.hc/*.mjs|sh|ps1)를 직접 고쳤으면 아무것도 바꾸지 않고 고친 부분을 보여 준다.
//             '고치지 않은 파일' = 내용이 이 저장소의 Git 기록(HEAD까지)에 있는 그 파일의 어느 버전과 같은 것.
//   터미널에서 실행하면 바꿀 내용을 보여 주고 묻는다. 이어서 답변 언어, 없는 AI 바꾸기, 커밋, PM 시작까지 하나씩 묻는다.
//   --yes 나 터미널이 아닌 곳에서는 묻지 않고 파일 배치만 한다. --dry-run 은 보여 주기만 한다.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, constants, copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const templatePath = dirname(fileURLToPath(import.meta.url));
const SRC = realpathSync.native(templatePath);
// 배치할 템플릿 파일(디렉터리는 안의 파일 전부). herdr-hq·docs·README는 프로젝트에 넣지 않는다.
const INCLUDE = ['AGENTS.md', 'CLAUDE.md', '.hc', '.claude/skills/hc-qa-review'];
// 예전에 배치했지만 이제 템플릿에 없는 경로. 업데이트 때 지우려면 기록을 함께 봐야 한다.
const RETIRED = ['.claude/agents/hc-qa.md'];
// 실행 기록·로컬 승인·개인 설정과 이 저장소 전용 검사 명령(harness.json)은 배포하지 않는다.
const EXCLUDE_DIRS = ['.hc/tasks', '.hc/reports', '.hc/qa', '.hc/art', '.hc/logs', '.hc/hermes'];
const EXCLUDE_FILE = (rel) => ['.hc/local.env', '.hc/results.jsonl', '.hc/harness.json'].includes(rel) || /^\.hc\/[^/]*\.local\.json$/.test(rel);
// 협업 실행 기록과 개인 권한 파일이 커밋되지 않게 하는 최소 줄.
const GITIGNORE = ['.hc/tasks/', '.hc/reports/', '.hc/qa/', '.hc/art/', '.hc/logs/', '.hc/results.jsonl', '.hc/local.env', '.hc/*.local.json', '**/.claude/settings.local.json'];
// 프로젝트가 채우는 파일: 있으면 업데이트도 건드리지 않는다(AGENTS.md·CLAUDE.md 는 관리 블록만).
// 서로 맞물려 동작하는 파일. 일부만 새 버전이면 명령이 없거나 검사가 빠지므로 함께 바꾸거나 모두 그대로 둔다.
const isCore = (rel) => /^\.hc\/[^/]+\.(mjs|sh|ps1)$/.test(rel) && !rel.endsWith('.test.mjs');
const OWNED = ['.hc/team.json', '.hc/prompts/project.md'];
const BLOCK = {
  'AGENTS.md': /<!-- herdr-agent-team:agents start[\s\S]*?<!-- herdr-agent-team:agents end -->/,
  'CLAUDE.md': /<!-- herdr-agent-team:claude start[\s\S]*?<!-- herdr-agent-team:claude end -->/,
};

function projectAgents(file) {
  const sections = readFileSync(file, 'utf8').split(/(?=^##[ \t])/m);
  const projectSection = sections.findIndex((section) => /^\uFEFF?##[ \t]+5\.[ \t]/.test(section));
  if (projectSection >= 0) {
    sections[projectSection] = sections[projectSection].replace(
      /^(\|[ \t]*Antigravity 권한 우회 승인 기록[ \t]*\|)[^\r\n]*(\|[ \t]*)(?=\r?$)/m,
      '$1 없음 $2',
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

// ---------- 프로젝트의 검사 명령 찾기 ----------
/** 설정 파일에서 찾은 검사 명령(.hc/harness.json 내용). 실행하지는 않는다. 없으면 null. */
function detectChecks(root) {
  const has = (file) => existsSync(join(root, file));
  const text = (file) => { try { return readFileSync(join(root, file), 'utf8').replace(/^\uFEFF/, ''); } catch { return ''; } };
  const quick = [], full = [], requires = [];
  if (has('package.json')) {
    let pkg = {};
    try { pkg = JSON.parse(text('package.json')) ?? {}; } catch { /* 해석할 수 없으면 찾지 못한 것으로 둔다 */ }
    const pm = /^(npm|pnpm|yarn|bun)@/.exec(pkg.packageManager ?? '')?.[1]
      ?? [['pnpm-lock.yaml', 'pnpm'], ['yarn.lock', 'yarn'], ['bun.lock', 'bun'], ['bun.lockb', 'bun']].find(([file]) => has(file))?.[1] ?? 'npm';
    // 끝나지 않는 명령(--watch), 소스를 고치는 명령(--fix), npm 기본 문구는 검사로 쓰지 않는다.
    const pick = (...names) => names.filter((n) => typeof pkg.scripts?.[n] === 'string' && !/--watch(All)?(?!\w|=false)|--fix|--write|no test specified/.test(pkg.scripts[n])).slice(0, 1).map((n) => [pm, 'run', n]);
    quick.push(...pick('lint'), ...pick('typecheck', 'type-check', 'check-types', 'tsc'), ...pick('test', 'test:unit'));
    full.push(...pick('build'));
    if (quick.length || full.length) requires.push('package.json', ...(pm !== 'yarn' && (pkg.dependencies || pkg.devDependencies) ? ['node_modules'] : []));
  }
  if (has('go.mod')) { quick.push(['go', 'vet', './...'], ['go', 'test', './...']); full.push(['go', 'build', './...']); }
  if (has('Cargo.toml')) { quick.push(['cargo', 'test']); full.push(['cargo', 'build']); }
  if (has('pytest.ini') || ['pyproject.toml', 'requirements.txt', 'requirements-dev.txt'].some((file) => /\bpytest\b/.test(text(file)))) {
    quick.push(has('uv.lock') ? ['uv', 'run', 'pytest'] : has('poetry.lock') ? ['poetry', 'run', 'pytest'] : [process.platform === 'win32' ? 'python' : 'python3', '-m', 'pytest']);
  }
  if (!quick.length && !full.length) return null;
  return quick.length ? { requires, quick, full } : { requires, quick: full, full: [] };   // quick 은 비울 수 없다(harness.mjs)
}
const checksText = ({ requires, quick, full }) => {
  const rows = (list) => `[${list.map((row) => JSON.stringify(row)).join(', ')}]`;
  return `{\n  "requires": ${JSON.stringify(requires)},\n  "quick": ${rows(quick)},\n  "full": ${rows(full)}\n}\n`;
};

// ---------- 템플릿의 옛 버전 ----------
const lf = (buffer) => Buffer.from(buffer.toString('latin1').replace(/\r\n/g, '\n'), 'latin1');   // Git의 줄바꿈 변환과 무관하게 비교
const blobId = (buffer) => createHash('sha1').update(`blob ${buffer.length}\0`).update(buffer).digest('hex');
const git = (...args) => spawnSync('git', ['-c', 'core.quotepath=false', '-c', 'log.showRoot=true', ...args], { cwd: SRC, encoding: 'utf8', maxBuffer: 1 << 28, windowsHide: true });
/** 경로 → 그 파일의 지난 버전 blob ID들. HEAD까지만 본다: 프로젝트가 더 새 버전이면 옛 내용으로 되돌리지 않는다. */
function templateHistory() {
  const history = new Map();
  const r = git('log', '-m', '--raw', '--no-abbrev', '--no-renames', '--format=', '--relative', 'HEAD', '--', ...INCLUDE, ...RETIRED);
  for (const line of r.status === 0 ? r.stdout.split('\n') : []) {
    const m = line.match(/^:\d+ \d+ [0-9a-f]+ ([0-9a-f]+) \w+\t(.+)$/);
    if (m && !/^0+$/.test(m[1])) history.set(m[2], (history.get(m[2]) ?? new Set()).add(m[1]));
  }
  return history;
}

/** 프로젝트 파일과 가장 비슷한 템플릿 버전의 차이(직접 고친 부분). 기록이 없으면 빈 문자열. */
function ownChanges(rel, file, history) {
  const dir = mkdtempSync(join(tmpdir(), 'hc-init-diff-'));
  try {
    const mine = join(dir, 'mine'), theirs = join(dir, 'template');
    writeFileSync(mine, lf(readFileSync(file)));
    let best = '';
    for (const id of history.get(rel) ?? []) {
      writeFileSync(theirs, lf(Buffer.from(git('cat-file', 'blob', id).stdout)));
      const text = git('diff', '--no-index', '--no-color', '--no-ext-diff', '-U0', theirs, mine).stdout.split('\n').slice(4).join('\n');
      if (text && (!best || text.length < best.length)) best = text;
    }
    return best;
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

// ---------- 인자·대상 ----------
const FLAGS = ['--dry-run', '--update', '--yes'];
const args = process.argv.slice(2);
const [dryRun, update, yes] = FLAGS.map((flag) => args.includes(flag));
const targets = args.filter((a) => !FLAGS.includes(a));
if (targets.length !== 1 || targets[0].startsWith('--')) {
  console.error('사용법: node init.mjs <프로젝트 폴더> [--update] [--dry-run] [--yes]');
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
const result = { copied: [], linked: [], updated: [], removed: [], same: [], skipped: [], refused: [] };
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

const { runDoctor } = await import(pathToFileURL(join(SRC, '.hc', 'doctor.mjs')));
if (update) {
  if (!existsSync(join(DST, '.hc', 'scope.mjs'))) {
    console.error(`설치된 적이 없는 폴더입니다. --update 없이 실행하세요: ${requested}`);
    process.exit(1);
  }
  const { open, unverifiedDone } = runDoctor(DST).tasks;
  // 보고까지 끝난 읽기 전용 작업은 고친 파일이 없어 업데이트와 부딪치지 않는다.
  const busy = [...open, ...unverifiedDone.filter((t) => !t.readOnly)];
  if (busy.length) {
    console.error(`끝나지 않은 작업이 있어 업데이트하지 않습니다: ${busy.map((t) => t.id).join(', ')}\nverify 또는 release 로 닫은 뒤 다시 실행하세요.`);
    process.exit(1);
  }
}
const history = templateHistory();
if (update && !history.size) console.error('경고: 이 템플릿 폴더의 Git 기록을 읽지 못해, 내용이 다른 파일은 모두 그대로 둡니다. git clone 으로 받은 폴더에서 실행하세요.');
const pristine = (rel, content) => Boolean(history.get(rel)?.has(blobId(lf(content))) || history.get(rel)?.has(blobId(content)));

const writes = [];   // 확인을 받은 뒤 순서대로 실행한다
const notes = [];
function create(to, content, from) {
  mkdirSync(dirname(to), { recursive: true });
  if (content) writeFileSync(to, content, { flag: 'wx' });
  else copyFileSync(from, to, constants.COPYFILE_EXCL);
}
function replace(to, content, from) {
  const tmp = `${to}.${process.pid}.tmp`;
  try {
    create(tmp, content, from);
    renameSync(tmp, to);
  } catch (error) { rmSync(tmp, { force: true }); throw error; }
}

/** 이미 있는 AGENTS.md·CLAUDE.md 의 새 내용. 관리 블록 밖은 그대로 둔다. 바꿀 수 없으면 null. */
function linkRules(rel, text, template) {
  const block = template.match(BLOCK[rel])?.[0];
  if (!block) throw new Error(`템플릿의 ${rel} 에 관리 블록이 없습니다`);
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const fit = (s) => s.replace(/\r?\n/g, eol);
  const now = text.match(BLOCK[rel])?.[0];
  if (now) return update ? text.replace(now, () => fit(block)) : text;
  if (text.includes(block.slice(0, block.indexOf(' start')))) return null;   // 시작 표시만 남은 손상된 블록
  if (update && pristine(rel, Buffer.from(text))) return fit(template);
  // 팀 규칙이 본문에 있던 옛 AGENTS.md: 1~4절을 고치지 않았으면 5절만 남기고 새 형식으로 바꾼다.
  const rules = (s) => s.replace(/\r\n/g, '\n').split(/^(?=## 5\. )/m);
  const [head, ...own] = rules(text);
  if (update && rel === 'AGENTS.md' && own.length && [...history.get(rel) ?? []].some((id) => rules(git('cat-file', 'blob', id).stdout)[0] === head)) {
    return fit(rules(template)[0] + own.join(''));
  }
  if (/^## 1\. 역할과 소유 경계/m.test(text)) notes.push(`${rel} 본문에 옛 팀 규칙이 남아 있습니다. .hc/AGENTS.md 와 겹치는 1~4절을 직접 지우세요.`);
  return `${text}${text === '' ? '' : text.endsWith('\n') ? eol : eol + eol}${fit(block)}${eol}`;
}

for (const { rel, from } of files) {
  const to = checkedPath(DST, rel);
  if (!to) continue;
  const content = await contentOf(rel, from);
  if (!existsSync(to)) {
    result.copied.push(rel);
    writes.push(() => create(to, content, from));
    continue;
  }
  const current = readFileSync(to);
  if (BLOCK[rel]) {
    const template = (content ?? readFileSync(from)).toString('utf8');
    const text = current.toString('utf8');
    const next = linkRules(rel, text, template);
    if (next === null) refuse(DST, rel, '관리 블록의 끝 표시가 없음. 블록을 지우고 다시 실행하세요');
    else if (next === text) result.same.push(rel);
    else {
      result.linked.push(rel);
      // 두 파일이 같은 파일을 가리킬 수 있어 쓰기 직전에 다시 읽는다.
      writes.push(() => replace(to, Buffer.from(linkRules(rel, readFileSync(to, 'utf8'), template))));
    }
  } else if (lf(current).equals(lf(content ?? readFileSync(from)))) result.same.push(rel);
  else if (update && !OWNED.includes(rel) && pristine(rel, current)) {
    result.updated.push(rel);
    writes.push(() => replace(to, content, from));
  } else if (!OWNED.includes(rel)) result.skipped.push(rel);
}
// 템플릿에서 없어진 파일: 고치지 않은 것만 지운다.
const present = new Set(files.map((file) => file.rel));
for (const rel of history.keys()) {
  if (present.has(rel) || BLOCK[rel] || OWNED.includes(rel) || excluded(rel)) continue;
  const to = checkedPath(DST, rel);
  if (!to || !lstatSync(to, { throwIfNoEntry: false })?.isFile()) continue;
  if (!pristine(rel, readFileSync(to))) { result.skipped.push(rel); continue; }
  result.removed.push(rel);
  writes.push(() => { rmSync(to); try { rmdirSync(dirname(to)); } catch { /* 다른 파일이 남아 있음 */ } });
}

const kept = result.skipped.filter((rel) => isCore(rel) && present.has(rel));
if (kept.length) {
  console.error(`핵심 스크립트를 직접 고친 프로젝트라 ${update ? '업데이트' : '배치'}하지 않습니다(바꾼 것 없음). 일부만 새 버전이 되면 제대로 동작하지 않습니다.`);
  for (const rel of kept) {
    const lines = ownChanges(rel, checkedPath(DST, rel), history).split('\n').filter((l) => /^[-+@]/.test(l));
    console.error(`\n${rel}: 가장 비슷한 템플릿 버전과의 차이${lines.length ? '' : '를 찾지 못했습니다'}`);
    for (const line of lines.slice(0, 40)) console.error(`  ${line}`);
    if (lines.length > 40) console.error(`  … ${lines.length - 40}줄 더 있음`);
  }
  console.error(`\n고친 내용이 필요 없으면 커밋해 둔 뒤 그 파일을 지우고 다시 실행하세요(새 버전이 배치됩니다). 필요하면 템플릿에 먼저 반영하세요.${update ? '' : ' 단순히 옛 버전이면 --update 로 실행하세요.'}`);
  process.exit(1);
}

const oldRoles = result.skipped.filter((rel) => /^\.(hc\/(roles|prompts)|claude\/agents)\//.test(rel) && !present.has(rel));
if (oldRoles.length) notes.push(`${oldRoles.join(', ')} 는 이제 아무도 읽지 않습니다. 직접 적은 지침을 .hc/prompts/project.md 로 옮기세요(역할별 규칙은 '## 풀스택', '## QA' 처럼 제목을 나눔).`);

// 검사 명령: 없을 때만 프로젝트 설정에서 찾아 적는다.
const harness = checkedPath(DST, '.hc/harness.json');
const checks = harness && !existsSync(harness) ? detectChecks(DST) : null;
if (checks) writes.push(() => create(harness, Buffer.from(checksText(checks))));

// .gitignore: 없으면 템플릿 전체(비밀 파일 제외 규칙 포함), 있으면 빠진 최소 줄만 덧붙인다.
const giDst = checkedPath(DST, '.gitignore');
let giNote = '.gitignore 배치 거부';
if (giDst && !existsSync(giDst)) {
  const giSrc = checkedPath(SRC, '.gitignore');
  if (giSrc && !excluded(posix(relative(SRC, giSrc)))) {
    giNote = '.gitignore 새로 만듦(템플릿 전체)';
    writes.push(() => create(giDst, null, giSrc));
  } else if (giSrc) {
    refuse(SRC, '.gitignore', '배포 제외 경로를 가리키는 링크');
  }
} else if (giDst) {
  const text = readFileSync(giDst, 'utf8');
  const have = new Set(text.split(/\r?\n/).map((l) => l.trim()));
  const missing = GITIGNORE.filter((l) => !have.has(l));
  giNote = missing.length ? `.gitignore에 ${missing.length}줄 추가: ${missing.join(' ')}` : '.gitignore 변경 없음';
  if (missing.length) writes.push(() => {
    const flag = constants.O_WRONLY | constants.O_APPEND | (constants.O_NOFOLLOW ?? 0);
    appendFileSync(giDst, `${text.endsWith('\n') || text === '' ? '' : '\n'}\n# herdr-agent-team 실행 기록·로컬 설정\n${missing.join('\n')}\n`, { flag });
  });
}
const reports = checkedPath(DST, '.hc/reports');

// ---------- 보여 주고 확인받기 ----------
console.log(`대상: ${requested}`);
console.log(`- 복사 ${result.copied.length}개, 갱신 ${result.updated.length}개, 삭제 ${result.removed.length}개, 같음 ${result.same.length}개, 건너뜀(내용 다름) ${result.skipped.length}개`);
for (const rel of result.linked) console.log(`  팀 규칙 연결: ${rel}  (블록 밖의 내용은 유지)`);
for (const rel of result.updated) console.log(`  갱신: ${rel}`);
for (const rel of result.removed) console.log(`  삭제: ${rel}  (템플릿에서 없어짐)`);
for (const rel of result.skipped) console.log(`  건너뜀: ${rel}  (${update ? '직접 고친 파일이라 유지. 필요하면 템플릿과 비교' : '기존 파일 유지. 템플릿 갱신은 --update'})`);
console.log(`- ${giNote}`);
if (checks) for (const group of ['quick', 'full']) console.log(`- 검사(${group}): ${checks[group].map((row) => row.join(' ')).join(' → ') || '추가 검사 없음'}`);
else if (harness && !existsSync(harness)) console.log('- 검사 명령을 찾지 못했습니다. .hc/harness.example.json 을 .hc/harness.json 으로 복사해 적기 전에는 검사 증거 없이 확정됩니다.');
for (const note of notes) console.log(`- 확인 필요: ${note}`);
for (const item of result.refused) console.error(`  거부: ${item}`);
if (result.refused.length) process.exitCode = 1;

if (dryRun) {
  console.log('[미리보기] 실제로 쓰지 않았습니다.');
  process.exit();
}
const asking = Boolean(process.stdin.isTTY) && !yes;
/** 한 줄을 묻는다. Ctrl+C·Ctrl+D 는 null. */
function ask(question) {
  const io = createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((done) => { io.once('close', () => done(null)); io.question(question).then((text) => { done(text.trim()); io.close(); }, () => done(null)); });
}
const agree = async (question) => { const text = await ask(`${question} [Y/n] `); return text !== null && /^(y(es)?)?$/i.test(text); };
if (writes.length && asking) {
  if (!/^y(es)?$/i.test(await ask('적용할까요? / Apply? [y/N] ') ?? '')) {
    console.log('취소했습니다. 바꾼 것은 없습니다.');
    process.exit(1);
  }
}
// 커밋에 사용자의 작업이 섞이지 않게, 쓰기 전에 이미 바뀌어 있던 파일을 봐 둔다.
const inDst = (...a) => spawnSync('git', ['-c', 'core.quotepath=false', ...a], { cwd: DST, encoding: 'utf8', maxBuffer: 1 << 28, windowsHide: true });
const fresh = result.copied.includes('.hc/team.json');
const touched = [...new Set([...result.copied, ...result.linked, ...result.updated, ...result.removed, ...(checks ? ['.hc/harness.json'] : []), ...(giDst && !/거부|변경 없음/.test(giNote) ? ['.gitignore'] : [])])];
const repoTop = () => { const r = inDst('rev-parse', '--show-toplevel'); return r.status === 0 ? r.stdout.trim() : null; };
const dirtyBefore = writes.length && existsSync(DST) && repoTop() ? inDst('status', '--porcelain', '--untracked-files=all', '--', ...touched).stdout.trim() : '';
for (const write of writes) write();
if (reports) mkdirSync(reports, { recursive: true });

console.log(result.refused.length ? '일부 항목을 배치하지 않았습니다.' : !writes.length ? '바꿀 것이 없습니다.' : update ? '업데이트 완료.' : '배치 완료.');

// ---------- 이어서 물어보기: 언어 → 없는 AI → 커밋 ----------
let say = (ko) => ko, committed = false;
if (asking && writes.length && !result.refused.length) {
  const { AIS, ROLES, loadTeam, setTeam } = await import(pathToFileURL(join(SRC, '.hc', 'team.mjs')));
  const { which } = await import(pathToFileURL(join(SRC, '.hc', 'hc.mjs')));
  if (fresh && await ask('에이전트 답변 언어 / Reply language: 1) 한국어  2) English [1] ') === '2') setTeam(DST, 'lang', 'en');
  if (loadTeam(DST)?.lang === 'en') say = (ko, en) => en;
  const have = Object.keys(AIS).filter((ai) => which(ai));
  const lacking = fresh ? Object.entries(loadTeam(DST).roles).filter(([, r]) => r.on && !have.includes(r.ai)) : [];
  if (lacking.length && have.length) {
    const names = lacking.map(([role, r]) => `${say(ROLES[role].label, role)}(${AIS[r.ai].label})`).join(', ');
    if (await agree(say(`설치되지 않은 AI를 쓰는 역할이 있습니다: ${names}. ${AIS[have[0]].label}(으)로 바꿀까요?`, `Some roles use an AI that is not installed: ${names}. Use ${AIS[have[0]].label} instead?`))) {
      for (const [role] of lacking) setTeam(DST, `roles.${role}.ai`, have[0]);
    }
  }
  if (dirtyBefore) console.log(say(`커밋하지 않은 변경이 있던 파일이 섞여 있어 커밋은 직접 하세요:\n${dirtyBefore}`, `Some of these files already had uncommitted changes, so please commit yourself:\n${dirtyBefore}`));
  else {
    const repo = repoTop();
    const where = repo && realpathSync.native(repo) !== realpathSync.native(DST) ? ` (${repo})` : '';   // 상위 폴더의 저장소면 어디에 커밋되는지 보인다
    if (await agree(say(`${repo ? '' : 'git 저장소를 만들고 '}팀 파일 ${touched.length}개만 커밋할까요? 커밋해야 팀을 띄울 수 있습니다.${where}`, `${repo ? 'Commit' : 'Create a git repository and commit'} only the ${touched.length} team files? The team starts only after a commit.${where}`))) {
      let bad = null;
      for (const step of [...(repo ? [] : [['init', '-q']]), ['add', '--', ...touched], ['commit', '-q', '-m', update ? 'Update herdr-agent-team' : 'Add herdr-agent-team', '--', ...touched]]) {
        const r = inDst(...step);
        if (r.status !== 0) { bad = r; break; }
      }
      committed = !bad;
      console.log(committed ? say('커밋했습니다.', 'Committed.') : `${say('커밋하지 못했습니다. 아래를 해결한 뒤 직접 커밋하세요.', 'Commit failed. Fix the problem below, then commit yourself.')}\n${(bad.stderr || bad.stdout || bad.error?.message || '').trim()}`);
    }
  }
}
const state = runDoctor(DST);
const problems = [...state.prompts.errors, ...state.configs.errors, ...state.tools.filter((t) => t.level === 'error').map((t) => `${t.name}: ${t.detail}`)];
console.log(problems.length ? `준비 상태: 조치 필요\n${problems.map((p) => `  - ${p}`).join('\n')}` : state.toInstall.length ? `준비 상태: 설치 필요(${state.toInstall.join(', ')})` : '준비 상태: 정상');
const missing = state.tools.filter((t) => t.level === 'warn');
if (missing.length) console.log(`아직 없는 도구:\n${missing.map((t) => `  - ${t.name}: ${t.detail}`).join('\n')}`);
const path = (rel) => posix(relative(process.cwd(), join(DST, rel))) || rel;
const [taskCmd, upCmd] = process.platform === 'win32' ? ['powershell -NoProfile -ExecutionPolicy Bypass -File .hc\\task.ps1', 'node .hc\\up.mjs pm'] : ['.hc/task.sh', 'node .hc/up.mjs pm'];
const first = say('PM에게 "프로젝트를 읽고 .hc/prompts/project.md를 채워서 커밋해 줘", 이어서 "에이전트 팀 띄워 줘"라고 요청한다.', 'Tell the PM: "Read the project, fill in .hc/prompts/project.md and commit it", then "Start the agent team".');
const steps = update ? [
  ...(committed ? [] : [say('git diff 로 확인하고 커밋한다. 커밋 전에는 기동 스크립트가 터미널을 띄우지 않는다.', 'Check git diff and commit. The team does not start before that.')]),
  say('떠 있던 하위 터미널은 작업이 없을 때 닫고 다시 띄운다.', 'Close team terminals that are idle and start them again.'),
] : [
  ...(state.toInstall.length ? [say(`없는 도구를 설치한다: ${state.toInstall.join(', ')}. AI는 한 번 실행해 로그인한다.`, `Install what is missing: ${state.toInstall.join(', ')}. Run each AI once to sign in.`)] : []),
  say(`${path('.hc/harness.json')} 의 검사 명령이 맞는지 확인한다. 역할별 AI는 ${taskCmd} team set roles.dev2.ai codex 처럼 바꾼다.`, `Check the test commands in ${path('.hc/harness.json')}. Change a role's AI with ${taskCmd} team set roles.dev2.ai codex.`),
  ...(committed ? [] : [say('모두 커밋한다(git 저장소가 아니면 먼저 git init). 커밋하지 않은 변경이 있으면 팀이 뜨지 않는다.', 'Commit everything (run git init first if needed). The team does not start with uncommitted changes.')]),
  say(`Herdr 앱에서 이 폴더를 열고, 앱 안 터미널에서 ${upCmd} 을 실행해 PM을 시작한다.`, `Open this folder in the Herdr app and run ${upCmd} in a terminal inside the app.`),
  first,
];
// Herdr 앱 안에서 모두 준비됐으면 바로 PM을 시작할 수 있다.
if (!update && committed && !problems.length && !state.toInstall.length && process.env.HC_TERMINAL_ID
  && await agree(say('준비됐습니다. 지금 이 터미널에서 PM을 시작할까요?', 'Ready. Start the PM in this terminal now?'))) {
  console.log(say('폴더를 믿는지 묻는 창이 뜨면 "Yes, I trust this folder"처럼 허용하는 쪽을 직접 고르세요(기본 선택은 종료일 수 있습니다).', 'If a folder-trust dialog appears, pick the "Yes, I trust this folder" option yourself (the default may be to exit).'));
  console.log(first);
  process.exitCode = spawnSync(process.execPath, [join(DST, '.hc', 'up.mjs'), 'pm'], { cwd: DST, stdio: 'inherit' }).status ?? 1;
} else console.log(`${say('다음 단계', 'Next steps')}:\n${steps.map((s, i) => `  ${i + 1}. ${s}`).join('\n')}`);
