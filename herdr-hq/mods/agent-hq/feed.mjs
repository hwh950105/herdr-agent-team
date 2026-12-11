import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

function readFile(path) {
  try {
    const stat = statSync(path);
    if (!stat.isFile()) return null;
    return { text: readFileSync(path, 'utf8').replace(/^\uFEFF/, ''), ms: stat.mtimeMs };
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null;
    throw error;
  }
}

function readJson(path) {
  const file = readFile(path);
  if (!file) return null;
  try {
    const data = JSON.parse(file.text);
    return data && typeof data === 'object' && !Array.isArray(data) ? { ...file, data } : null;
  } catch {
    return null;
  }
}

function readReport(path, id) {
  const file = readFile(path);
  if (!file) return null;
  const [header, ...body] = file.text.split(/\r?\n/);
  const match = header.match(/^\[hc-report\]\s+id=(\S+)\s+status=(done|failed|blocked)(?:\s|$)/);
  const summaryIndex = body.findIndex((line) => /^##\s+요약\s*$/.test(line.trim()));
  const summaryLine = summaryIndex >= 0 ? body.slice(summaryIndex + 1).find((line) => line.trim()) : null;
  const isContent = (line) => line?.trim() && !/^#{1,6}\s/.test(line.trim());
  const summary = isContent(summaryLine) ? summaryLine : body.find(isContent);
  return { status: match?.[1] === id ? match[2] : 'unknown', ms: file.ms, summary: truncate(summary?.trim() ?? '', 200) };
}

function truncate(text, length) {
  return Array.from(text).slice(0, length).join('');
}

function readClosure(path, type, noteKey) {
  const file = readJson(path);
  if (!file) return null;
  const ms = Date.parse(file.data.at);
  return { type, ms: Number.isFinite(ms) ? ms : file.ms, note: file.data[noteKey] ?? '' };
}

function readTask(hc, id) {
  const prefix = join(hc, 'tasks', id);
  const scope = readJson(`${prefix}.scope.json`);
  const isClaim = scope?.data.kind === 'claim';
  const body = readFile(`${prefix}.md`);
  const sent = isClaim ? scope : body;
  if (!sent) return null;

  const env = readFile(`${prefix}.env`);
  const report = readReport(join(hc, 'reports', `${id}.md`), id);
  const verified = readClosure(`${prefix}.verified.json`, 'verified', 'note');
  const released = readClosure(`${prefix}.released.json`, 'released', 'reason');
  const closed = released ?? verified;
  const text = body?.text ?? '';
  const header = text.split(/\r?\n/, 1)[0].match(/^\[hc-task\]\s+id=(\S+)\s+from=(\S+)/);
  let goal = text.match(/^목표:[ \t]*([^\r\n]*)/m)?.[1].trim() ?? '';
  if (isClaim && !goal) {
    const rawScope = scope.data.scope?.raw;
    goal = rawScope ? `직접 작업: ${rawScope}` : '직접 작업';
  }
  const task = {
    id,
    from: isClaim ? scope.data.target ?? null : (header?.[1] === id ? header[2] : null),
    target: env?.text.match(/^TARGET=([^\r\n]*)/m)?.[1].trim() || scope?.data.target || null,
    kind: isClaim ? 'claim' : 'task',
    fix_of: scope?.data.fixOf ?? null,
    attempt: scope?.data.attempt ?? 0,
    goal: truncate(goal, 160),
    scope: text.match(/^담당 파일:[ \t]*([^\r\n]*)/m)?.[1].trim() ?? '',
    browser: /^브라우저:[ \t]*필요[ \t]*\r?$/m.test(text),
    nudges: Number(env?.text.match(/^NUDGES=(\d+)[ \t]*\r?$/m)?.[1] ?? 0),
    sent_ms: sent.ms,
    report,
    closed,
    state: closed?.type ?? report?.status ?? (env ? 'working' : 'pending'),
    last_ms: Math.max(sent.ms, report?.ms ?? sent.ms, closed?.ms ?? sent.ms),
  };

  const { from, target: to } = task;
  const events = [];
  if (!isClaim) {
    const type = task.fix_of ? 'fix' : task.browser ? 'qa' : 'assign';
    events.push({ ms: task.sent_ms, type, id, from, to, text: task.goal });
  }
  if (report) {
    events.push({ ms: report.ms, type: 'report', id, from: to, to: from, status: report.status, text: report.summary });
  }
  if (verified) events.push({ ms: verified.ms, type: 'verify', id, from, to: null, text: verified.note });
  if (released) events.push({ ms: released.ms, type: 'release', id, from, to: null, text: released.note });
  const started = Number(env?.text.match(/^STARTED_MS=(\d+)[ \t]*\r?$/m)?.[1]);
  const { goal: summary, kind, fix_of, attempt, nudges, state, sent_ms } = task;
  const timeline = {
    id, goal: summary, from, target: to, kind, fix_of, attempt, nudges, state, sent_ms,
    started_ms: Number.isSafeInteger(started) ? started : null,
    pending_submit: /^PENDING=1[ \t]*\r?$/m.test(env?.text ?? ''),
    report_ms: report?.ms ?? null, report_status: report?.status ?? null,
    closed_ms: closed?.ms ?? null, closed_type: closed?.type ?? null,
  };
  return { task, events, timeline };
}

function readTasks(hc, limit) {
  const tasks = [];
  const events = [];
  const timeline = [];
  const ids = new Set();
  try {
    for (const name of readdirSync(join(hc, 'tasks')).sort()) {
      const match = name.match(/^(.+?)(?:\.scope\.json|\.md)$/);
      if (match) ids.add(match[1]);
    }
  } catch (error) {
    if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error;
  }
  for (const id of ids) {
    const record = readTask(hc, id);
    if (!record) continue;
    tasks.push(record.task);
    events.push(...record.events);
    timeline.push(record.timeline);
  }
  tasks.sort((a, b) => b.last_ms - a.last_ms);
  events.sort((a, b) => b.ms - a.ms);
  timeline.sort((a, b) => b.sent_ms - a.sent_ms);
  const openTasks = tasks.slice(limit).filter(({ state }) => state === 'working' || state === 'pending');
  return { tasks: tasks.slice(0, limit), open_tasks: openTasks, events: events.slice(0, 60), timeline };
}

function readOpsHistory(hc) {
  const file = readFile(join(hc, 'ops', 'history.jsonl'));
  if (!file) return [];
  return file.text.replace(/\r?\n$/, '').split(/\r?\n/).slice(-200).reverse().flatMap((line) => {
    try {
      const entry = JSON.parse(line);
      return entry && typeof entry === 'object' && !Array.isArray(entry) ? [entry] : [];
    } catch { return []; }
  });
}

function readGit(cwd) {
  function git(...args) {
    return execFileSync('git', ['--no-optional-locks', '-c', 'core.fsmonitor=false', '-c', 'core.quotepath=false', ...args], {
      cwd, encoding: 'utf8', timeout: 5000, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'],
    });
  }

  try {
    const [toplevel, gitDir, commonDir] = git('rev-parse', '--show-toplevel', '--git-dir', '--git-common-dir').trimEnd().split(/\r?\n/);
    const worktree = resolve(cwd, gitDir) !== resolve(cwd, commonDir);
    let branch;
    try {
      branch = git('symbolic-ref', '--quiet', '--short', 'HEAD').trim();
    } catch {
      branch = git('rev-parse', '--short', 'HEAD').trim();
    }
    let ahead = null;
    let behind = null;
    try {
      [behind, ahead] = git('rev-list', '--left-right', '--count', '@{upstream}...HEAD').trim().split(/\s+/).map(Number);
    } catch {
      // 업스트림을 읽을 수 없으면 차이는 null로 유지한다.
    }

    const records = git('status', '--porcelain', '-z').split('\0');
    const files = [];
    const changes = { modified: 0, added: 0, deleted: 0, untracked: 0, conflicted: 0 };
    for (let i = 0; i < records.length; i++) {
      const file = records[i];
      if (!file) continue;
      files.push(file);
      const code = file.slice(0, 2);
      if (/[RC]/.test(code)) i++; // -z는 새 경로 뒤에 원래 경로를 별도 필드로 보낸다.
      if (code === '??') changes.untracked++;
      else if (code.includes('U') || code === 'AA' || code === 'DD') changes.conflicted++;
      else if (code.includes('D')) changes.deleted++;
      else if (code.includes('A')) changes.added++;
      else changes.modified++;
    }
    let commits = [];
    try {
      const rawLog = git('log', '-n', '40', '--pretty=format:%H%x1f%h%x1f%P%x1f%D%x1f%an%x1f%ct%x1f%s');
      commits = rawLog.split(/\r?\n/).filter(Boolean).map((line) => {
        const [hash, short, parentsRaw, refsRaw, author, sec, subject] = line.split('\x1f');
        const secNum = Number(sec);
        return {
          hash: hash ?? '',
          short: short ?? '',
          parents: parentsRaw ? parentsRaw.split(' ').filter(Boolean) : [],
          refs: refsRaw ? refsRaw.split(', ').map((s) => s.trim()).filter(Boolean) : [],
          author: author ?? '',
          ms: Number.isFinite(secNum) ? secNum * 1000 : null,
          subject: truncate(subject ?? '', 160),
        };
      });
    } catch {
      // 커밋이 아직 없는 초기 저장소 등에서는 빈 배열 유지
    }
    return { branch, toplevel, worktree, ahead, behind, changes, files: files.slice(0, 20), commits };
  } catch {
    return null;
  }
}

function buildFeed([dir, option, value, ...rest]) {
  if (!dir) return { ok: false, error: '프로젝트 폴더를 지정해 주세요.' };
  const timelineOnly = option === '--timeline' && value === undefined;
  const limit = option === '--limit' ? Number(value) : 40;
  if (!timelineOnly && (rest.length || (option !== undefined && (option !== '--limit' || !/^\d+$/.test(value ?? '') || limit < 1 || limit > 200)))) {
    return { ok: false, error: '--limit에는 1부터 200까지의 정수를 지정해 주세요.' };
  }
  const project = resolve(dir);
  if (!statSync(project, { throwIfNoEntry: false })?.isDirectory()) {
    return { ok: false, error: '프로젝트 폴더를 찾을 수 없습니다.' };
  }
  const hcDir = join(project, '.hc');
  const hc = statSync(hcDir, { throwIfNoEntry: false })?.isDirectory() ?? false;
  const records = hc ? readTasks(hcDir, limit) : { tasks: [], open_tasks: [], events: [], timeline: [] };
  const ops_history = hc ? readOpsHistory(hcDir) : [];
  if (timelineOnly) return { ok: true, dir: project, timeline: records.timeline, ops_history };
  return { ok: true, hc, project, generated_ms: Date.now(), git: readGit(project), ...records, ops_history };
}

let result;
try {
  result = buildFeed(process.argv.slice(2));
} catch {
  result = { ok: false, error: '프로젝트 데이터를 읽을 수 없습니다.' };
}
process.stdout.write(`${JSON.stringify(result)}\n`);
