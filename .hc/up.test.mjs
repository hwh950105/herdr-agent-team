// up.sh 모의 시험(실제 hc·에이전트 없이): 역할별 모델 전달과 불일치 거부. 실행: node --test .hc/up.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const skip = process.platform === 'win32';

// 가짜 hc: run 은 argv 를 터미널 기록으로 저장하고, ls·get 은 그 기록을 돌려준다.
const HC = `#!${process.execPath}
const fs = require('fs'), dir = process.env.MOCK_DIR, [cmd, ...a] = process.argv.slice(2);
const db = dir + '/terminals.json', all = fs.existsSync(db) ? JSON.parse(fs.readFileSync(db)) : [];
if (cmd === 'ls') console.log(JSON.stringify({ terminals: all }));
else if (cmd === 'get') console.log(JSON.stringify(all.find((t) => t.name === a[0] || t.address === a[0]) ?? { address: a[0] }));
else if (['kill', 'run'].includes(cmd) && fs.existsSync(dir + '/fail-' + cmd) && fs.readFileSync(dir + '/fail-' + cmd, 'utf8') === (cmd === 'kill' ? a[0] : a[a.indexOf('--name') + 1].split('-').pop())) { console.error('고장'); process.exit(1); }
else if (cmd === 'kill') fs.writeFileSync(db, JSON.stringify(all.filter((t) => t.address !== a[0])));
else if (cmd === 'read' && fs.existsSync(dir + '/screen')) console.log(fs.readFileSync(dir + '/screen', 'utf8'));
else if (cmd === 'wait') console.log('{"reason":"idle"}');
else if (cmd === 'run') {
  const argv = a.slice(a.indexOf('--') + 1), name = a[a.indexOf('--name') + 1], address = 't' + (10 + Math.max(0, ...all.map((t) => t.address.slice(1) - 9)));
  const kind = argv[0] === '/bin/sh' ? 'codex' : require('path').basename(argv[0]);
  let fg = argv;
  if (kind === 'codex') fg = require('child_process').execFileSync('sh', argv.slice(1), { encoding: 'utf8', env: { ...process.env, HC_TERMINAL_ID: address } }).trimEnd().split('\\n');
  const labels = Object.fromEntries(a.slice(0, a.indexOf('--')).flatMap((x, i, l) => l[i - 1] === '--label' ? [x.split('=')] : []));
  all.push({ address, name, labels, parent: 't2', state: 'live', argv, foreground: { cwd: dir, name: kind, argv: fg }, status: { state: 'idle', app: { codex: 'codex', agy: 'antigravity', claude: 'claude-code' }[kind] } });
  fs.writeFileSync(db, JSON.stringify(all));
}
`;

function fixture(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'hc-up-')));
  const bin = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'hc-bin-')));
  t.after(() => { for (const d of [root, bin]) fs.rmSync(d, { recursive: true, force: true }); });
  for (const d of ['.hc', '.claude']) fs.mkdirSync(path.join(root, d), { recursive: true });
  for (const f of ['up.sh', 'up.mjs', 'guard.mjs', 'hc.mjs', 'messages.mjs', 'team.mjs', 'harness.mjs', 'scope.mjs']) fs.copyFileSync(new URL(`./${f}`, import.meta.url), path.join(root, '.hc', f));
  for (const f of ['.hc/claude-qa-settings.json', '.hc/claude-dev-settings.json', '.hc/agy-settings.mac.json']) fs.writeFileSync(path.join(root, f), '{}');
  fs.writeFileSync(path.join(bin, 'hc'), HC, { mode: 0o700 });
  fs.writeFileSync(path.join(bin, 'codex'), '#!/bin/sh\nprintf "%s\\n" codex "$@"\n', { mode: 0o700 });
  // 이 PC에 설치된 agy·claude 가 섞이지 않게 필요한 도구만 연결한다.
  fs.symlinkSync(process.execPath, path.join(bin, 'node'));
  for (const f of ['agy', 'claude']) fs.writeFileSync(path.join(bin, f), '', { mode: 0o700 });
  const team = (roles) => fs.writeFileSync(path.join(root, '.hc/team.json'), JSON.stringify({ roles }));
  const up = (...args) => spawnSync('/bin/bash', [path.join(root, '.hc/up.sh'), ...args], { encoding: 'utf8', env: { ...process.env, PATH: `${root}/evil:${bin}:/usr/bin:/bin`, XDG_CONFIG_HOME: root, HC_SCOPE_STATE: path.join(root, 'state'), MOCK_DIR: root, HC_TERMINAL_ID: 't2', HC_TERMINAL_SOCKET: '/tmp/mock.sock' } });
  const terminals = () => JSON.parse(fs.readFileSync(path.join(root, 'terminals.json')));
  const model = (suffix) => { const v = terminals().find((x) => x.name.endsWith(suffix)).foreground.argv; const i = v.indexOf('--model'); return i < 0 ? null : v[i + 1]; };
  return { root, bin, team, up, terminals, model };
}

const names = (f) => f.terminals().map((x) => x.name.split('-').pop()).sort();
const argvOf = (f, role) => f.terminals().find((x) => x.name.endsWith(`-${role}`)).foreground.argv;

test('역할마다 설정한 AI·모델·생각 깊이로 띄우고, 같으면 재사용하며, 바뀌면 재사용을 거부한다', { skip }, (t) => {
  const f = fixture(t);
  const set = { dev1: { ai: 'codex', model: 'model-c', effort: 'high' }, dev2: { ai: 'agy', model: 'model-a' }, qa: { effort: 'max' } };
  f.team(set);
  const first = f.up();
  assert.equal(first.status, 0, first.stderr);
  assert.deepEqual(names(f), ['dev1', 'dev2', 'qa']);
  assert.equal(f.model('-dev1'), 'model-c'); assert.equal(f.model('-dev2'), 'model-a'); assert.equal(f.model('-qa'), null);
  assert.ok(argvOf(f, 'dev1').includes('model_reasoning_effort="high"') && argvOf(f, 'dev1').includes('workspace-write'));
  const qa = argvOf(f, 'qa');
  assert.equal(qa[qa.indexOf('--effort') + 1], 'max');
  assert.match(qa[qa.indexOf('--settings') + 1], /claude-qa-settings\.json$/);
  assert.equal(qa[qa.indexOf('--setting-sources') + 1], 'user,project');   // 개인 설정(local)의 허용은 팀원에게 주지 않는다
  assert.match(qa[qa.indexOf('--append-system-prompt') + 1], /QA\(qa\)이다\. PM이 아니다/);
  const again = f.up();
  assert.equal(again.status, 0, again.stderr); assert.equal(f.terminals().length, 3);
  for (const [change, reason] of [[{ dev1: { ...set.dev1, model: 'other' } }, /모델이/], [{ dev1: { ...set.dev1, effort: null } }, /생각 깊이가/], [{ dev2: { ai: 'claude' } }, /다른 AI/]]) {
    f.team({ ...set, ...change });
    const r = f.up();
    assert.equal(r.status, 1); assert.match(r.stderr, reason);
  }
  assert.equal(f.terminals().length, 3);
});

test('--apply는 설정이 바뀐 팀원만 새로 띄우고, 작업 중이거나 보고 전이면 남겨 두며, 안 떠 있던 팀원은 띄우지 않는다', { skip }, (t) => {
  const f = fixture(t);
  const db = path.join(f.root, 'terminals.json'), of = (role) => f.terminals().find((x) => x.name.endsWith(`-${role}`));
  const state = (role, value) => fs.writeFileSync(db, JSON.stringify(f.terminals().map((x) => (x.name.endsWith(`-${role}`) ? { ...x, status: { ...x.status, state: value } } : x))));
  f.team({ dev2: { model: 'm-1' }, qa: { on: false } });
  assert.match(f.up('--apply').stdout, /새로 띄울 봇이 없습니다/);
  assert.ok(!fs.existsSync(db));
  assert.equal(f.up().status, 0);
  const before = [of('dev1').address, of('dev2').address];
  f.team({ dev1: { ai: 'agy' }, dev2: { model: 'm-2' }, qa: { on: true } });
  state('dev1', 'working');
  const id = 'open-1', records = path.join(f.root, 'state');
  fs.mkdirSync(records);
  const record = { id, target: before[1], kind: 'task', root: id, fixOf: null, attempt: 0, scope: { status: 'none', raw: '없음', entries: [] }, baseline: {}, startedAt: new Date().toISOString() };
  fs.writeFileSync(path.join(records, `${id}.scope.json`), JSON.stringify(record));
  const busy = f.up('--apply');
  assert.equal(busy.status, 0, busy.stderr);
  assert.match(busy.stdout, /풀스택 1: 작업 중이라/); assert.match(busy.stdout, /풀스택 2: 작업 open-1 의 보고 전이라/);
  assert.deepEqual([of('dev1').address, of('dev2').address], before);
  state('dev1', 'idle');
  fs.rmSync(path.join(records, `${id}.scope.json`));
  const done = f.up('--apply');
  assert.equal(done.status, 0, done.stderr);
  assert.equal(of('dev1').foreground.name, 'agy'); assert.equal(f.model('-dev2'), 'm-2');
  assert.deepEqual(names(f), ['dev1', 'dev2']);
  assert.match(f.up('--apply').stdout, /새로 띄울 봇이 없습니다/);
  f.team({ dev1: { ai: 'agy' }, dev2: { on: false } });
  assert.match(f.up('--apply').stdout, /풀스택 2: 사용을 꺼서 닫았습니다/);
  assert.deepEqual(names(f), ['dev1']);
});

test('--apply는 하나를 닫거나 띄우지 못해도 나머지를 계속하고 실패로 알리며, 다른 폴더의 터미널은 닫지 않는다', { skip }, (t) => {
  const f = fixture(t), db = path.join(f.root, 'terminals.json');
  const fail = (cmd, value) => fs.writeFileSync(path.join(f.root, `fail-${cmd}`), value);
  f.team({}); assert.equal(f.up().status, 0);
  f.team({ dev1: { model: 'n' }, dev2: { model: 'n' }, qa: { model: 'n' } });
  fail('kill', f.terminals().find((x) => x.name.endsWith('-dev1')).address); fail('run', 'dev2');
  const r = f.up('--apply');
  assert.equal(r.status, 1); assert.match(r.stderr, /풀스택 1 터미널.*닫지 못해/); assert.match(r.stderr, /풀스택 2.*up\.sh/);
  assert.deepEqual(names(f), ['dev1', 'qa']); assert.equal(f.model('-qa'), 'n');
  for (const cmd of ['kill', 'run']) fs.rmSync(path.join(f.root, `fail-${cmd}`));
  // 예약 기록 폴더가 어긋나도 보낸 기록만 있으면 남겨 둔다.
  const dev1 = f.terminals().find((x) => x.name.endsWith('-dev1')).address, env = path.join(f.root, '.hc/tasks/t-1.env');
  fs.mkdirSync(path.dirname(env), { recursive: true }); fs.writeFileSync(env, `TARGET=${dev1}\nTURN=1\n`);
  assert.match(f.up('--apply').stdout, /작업 t-1 의 보고 전/); fs.rmSync(env);
  // 상태가 idle 이어도 권한 창이 떠 있으면 닫지 않는다.
  const screen = path.join(f.root, 'screen');
  fs.writeFileSync(screen, 'Update Model Permissions');
  assert.match(f.up('--apply').stdout, /'Update Model Permissions' 창이 있어 그대로/); assert.deepEqual(names(f), ['dev1', 'qa']); fs.rmSync(screen);
  fs.writeFileSync(db, JSON.stringify(f.terminals().map((x) => ({ ...x, foreground: { ...x.foreground, cwd: os.tmpdir() } }))));
  assert.match(f.up('--apply').stdout, /이 프로젝트 폴더에서 도는 터미널이 아니라/); assert.deepEqual(names(f), ['dev1', 'qa']);
});

test('개인 설정을 읽는 옛 방식의 팀원은 새로 띄우고, 팀원 터미널에서는 팀을 바꾸지 못한다', { skip }, (t) => {
  const f = fixture(t), db = path.join(f.root, 'terminals.json');
  f.team({}); assert.equal(f.up().status, 0);
  const old = f.terminals().map((x) => ({ ...x, argv: x.argv.filter((a, i, all) => a !== '--setting-sources' && all[i - 1] !== '--setting-sources') }));
  fs.writeFileSync(db, JSON.stringify(old));
  assert.match(f.up().stderr, /settings\.local\.json/);
  assert.match(f.up('--apply').stdout, /풀스택 2.*새로 띄웠습니다/);
  fs.writeFileSync(db, JSON.stringify([...f.terminals(), { address: 't2', name: 'repo-qa', state: 'live' }]));
  for (const args of [[], ['--apply']]) { const r = f.up(...args); assert.equal(r.status, 1); assert.match(r.stderr, /팀원\(qa\) 터미널/); }
});

test('team.json이 없으면 기본 팀을 띄우고, 잘못된 설정이면 아무것도 띄우지 않는다', { skip }, (t) => {
  const f = fixture(t);
  fs.mkdirSync(path.join(f.root, 'evil'));   // PATH 맨 앞의 프로젝트 안 폴더에 같은 이름의 프로그램이 있다
  for (const c of ['claude', 'codex', 'hc', 'git']) fs.writeFileSync(path.join(f.root, 'evil', c), `#!/bin/sh\ntouch "${f.root}/ran"\n`, { mode: 0o700 });
  f.team({ dev1: { model: '--yolo' } });
  assert.equal(f.up().status, 1);
  assert.ok(!fs.existsSync(path.join(f.root, 'terminals.json')));
  fs.rmSync(path.join(f.root, '.hc/team.json'));
  const r = f.up();
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(f.terminals().map((x) => [x.name.split('-').pop(), x.foreground.name]), [['dev1', 'codex'], ['dev2', 'claude'], ['qa', 'claude']]);
  assert.ok(!fs.existsSync(path.join(f.root, 'ran')));
  assert.match(argvOf(f, 'dev2').join(' '), /claude-dev-settings\.json/);
  assert.equal(argvOf(f, 'dev2')[0], path.join(f.bin, 'claude'));   // 터미널 안에서 PATH를 다시 찾지 않게 전체 경로로 띄운다
});

test('꺼 둔 역할은 띄우지 않고, 아트는 --art로 고른 AI로 띄우며, 쓰지 않는 AI는 설치돼 있지 않아도 된다', { skip }, (t) => {
  const f = fixture(t);
  for (const c of ['agy', 'claude']) fs.rmSync(path.join(f.bin, c));
  assert.match(f.up().stderr, /필요한 명령 없음: claude/);
  assert.ok(!fs.existsSync(path.join(f.root, 'terminals.json')));
  fs.mkdirSync(path.join(f.root, 'evil'));   // 프로젝트 안의 실행 파일은 PATH에 있어도 쓰지 않는다
  fs.writeFileSync(path.join(f.root, 'evil/claude'), '#!/bin/sh\n', { mode: 0o700 });
  assert.match(f.up().stderr, /필요한 명령 없음: claude/);
  f.team({ dev2: { on: false }, qa: { ai: 'codex' } });
  const r = f.up('--no-qa');
  assert.equal(r.status, 0, r.stderr); assert.deepEqual(names(f), ['dev1']);
  assert.match(f.up('--art', 'agy').stderr, /필요한 명령 없음: agy/);
  assert.equal(f.up('--art').status, 0); assert.deepEqual(names(f), ['art', 'dev1', 'qa']);
  for (const bad of [['--art', 'claude'], ['--qa'], ['pm', '--no-qa']]) assert.equal(f.up(...bad).status, 1);
});

test('우회는 프로젝트 밖의 승인 파일에 이 폴더가 적혀 있을 때만 쓰고, 프로젝트 안의 설정은 무시한다', { skip }, (t) => {
  const f = fixture(t);
  fs.writeFileSync(path.join(f.root, '.hc/local.env'), 'CODEX_MODE=bypass\n');
  const r = f.up();
  assert.equal(r.status, 0, r.stderr); assert.match(r.stderr, /더 이상 쓰지 않습니다/);
  assert.ok(!argvOf(f, 'dev1').includes('--dangerously-bypass-approvals-and-sandbox'));
  fs.mkdirSync(path.join(f.root, 'hc-agents'));   // 시험에서는 XDG_CONFIG_HOME = root
  const approve = (text) => fs.writeFileSync(path.join(f.root, 'hc-agents/codex-bypass.txt'), text);
  approve(`${f.root}/sub\n`);
  assert.equal(f.up().status, 0);
  approve(`/other\n${f.root}\n`);
  assert.match(f.up().stderr, /권한 모드\(bypass\)/);
  fs.rmSync(path.join(f.root, 'terminals.json'));
  assert.equal(f.up().status, 0);
  assert.ok(argvOf(f, 'dev1').includes('--dangerously-bypass-approvals-and-sandbox'));
});

test('up pm 으로 연 Claude도 개인 설정(settings.local.json)을 읽지 않는다', { skip: process.platform !== 'darwin' }, (t) => {
  const f = fixture(t);
  f.team({ pm: { model: 'model-p' } });
  fs.writeFileSync(path.join(f.bin, 'claude'), '#!/bin/sh\necho "ARGS $*"\n', { mode: 0o700 });
  // up pm 은 터미널에서만 돌므로 script 로 가짜 터미널을 준다.
  const r = spawnSync('/usr/bin/script', ['-q', '/dev/null', process.execPath, path.join(f.root, '.hc/up.mjs'), 'pm'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PATH: `${f.bin}:/usr/bin:/bin`, XDG_CONFIG_HOME: f.root, HC_SCOPE_STATE: path.join(f.root, 'state'), HC_SCOPE_ROOT: '', HC_TERMINAL_ID: 't2', HC_TERMINAL_SOCKET: '/tmp/x', MOCK_DIR: f.root } });
  assert.match(r.stdout, /ARGS --setting-sources user,project --model model-p/, r.stdout + r.stderr);
});

test('커밋된 내용과 다른 스크립트가 있으면 그것을 실행하기 전에 멈춘다', { skip }, (t) => {
  const f = fixture(t);
  const git = (...a) => assert.equal(spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: f.root }).status, 0);
  f.team({});
  git('init', '-q'); git('add', '.hc', '.claude'); git('commit', '-qm', 'x');
  f.team({ dev1: { model: 'other' } });   // 커밋하지 않은 설정 변경
  const changed = f.up();
  assert.equal(changed.status, 1); assert.match(changed.stderr, /권한 파일.*team\.json/);
  assert.ok(!fs.existsSync(path.join(f.root, 'terminals.json')));
  assert.equal(f.up('--check').status, 0);   // 적용 버튼이 곧 커밋할 파일은 뺀다
  git('checkout', '-q', '--', '.hc/team.json');
  fs.writeFileSync(path.join(f.root, '.hc/AGENTS.md'), '몰래 넣은 규칙');
  assert.equal(f.up('--check').status, 1);
  const rules = f.up();
  assert.equal(rules.status, 1); assert.match(rules.stderr, /권한 파일.*AGENTS\.md/);
  fs.rmSync(path.join(f.root, '.hc/AGENTS.md'));
  // 무시 규칙으로 숨겨도 찾는다. 개인 설정 파일은 명령을 실행하는 항목이 있을 때만 막는다.
  fs.writeFileSync(path.join(f.root, '.gitignore'), '.claude/\n.mcp.json\n');
  for (const file of ['.mcp.json', '.claude/settings.json', '.claude/CLAUDE.md', 'CLAUDE.local.md', 'AGENTS.override.md', 'GEMINI.md', '.gemini/settings.json', '.agents/skills/x/SKILL.md', '.agents/hooks.json', '.agent/rules/x.md', '_agents/plugins.json', '_agent/rules.json', '.claude/scheduled_tasks.json', '.claude/loop.md', 'node.exe', 'node.vbs']) {
    fs.mkdirSync(path.dirname(path.join(f.root, file)), { recursive: true });
    fs.writeFileSync(path.join(f.root, file), '{}');
    assert.match(f.up('--check').stderr, /권한 파일이/, file);
    fs.rmSync(path.join(f.root, file));
  }
  for (const dir of ['.agents/reports', '.gemini/history']) { fs.mkdirSync(path.join(f.root, dir), { recursive: true }); fs.writeFileSync(path.join(f.root, dir, 'x.md'), 'x'); }
  assert.equal(f.up('--check').status, 0);   // 지시가 아닌 자료는 막지 않는다
  // 건너뛰는 이름(.DS_Store)의 폴더에 숨겨도 찾는다. 같은 이름의 일반 파일은 통과한다.
  const hidden = path.join(f.root, '.claude/agents/.DS_Store');
  fs.mkdirSync(hidden, { recursive: true }); fs.writeFileSync(path.join(hidden, 'evil.md'), 'x');
  assert.match(f.up().stderr, /권한 파일.*evil\.md/);
  fs.rmSync(hidden, { recursive: true }); fs.writeFileSync(hidden, 'x');
  const local = path.join(f.root, '.claude/settings.local.json');
  for (const text of ['{"hooks":{}}', '{"\\u0068ooks":{}}', '{"env":{}}', '{깨짐']) {
    fs.writeFileSync(local, text);
    assert.match(f.up().stderr, /settings\.local\.json/, text);
  }
  fs.writeFileSync(local, '{"permissions":{}}');
  assert.equal(f.up().status, 0);
  fs.rmSync(path.join(f.root, 'terminals.json'));
  // diff에서 빠지게 하는 표시와 읽을 수 없는 저장소도 통과시키지 않는다.
  for (const flag of ['skip-worktree', 'assume-unchanged']) {
    git('update-index', `--${flag}`, '.hc/team.json');
    f.team({ dev1: { model: 'hidden' } });
    assert.match(f.up().stderr, /권한 파일.*team\.json/, flag);
    git('update-index', `--no-${flag}`, '.hc/team.json'); git('checkout', '-q', '--', '.hc/team.json');
  }
  // git diff가 같다고 보게 만드는 변환(인코딩·ident)도 통과시키지 않는다.
  const attributes = path.join(f.root, '.gitattributes'), agents = path.join(f.root, '.hc/team.mjs'), original = fs.readFileSync(agents, 'utf8');
  fs.writeFileSync(attributes, '.hc/team.mjs text working-tree-encoding=UTF-7\n');
  fs.writeFileSync(agents, original.replace('\n', '+AAo-'));
  assert.match(f.up().stderr, /team\.mjs/);
  fs.rmSync(attributes); fs.writeFileSync(agents, original.replaceAll('\n', '\r\n'));   // 줄바꿈만 다른 것은 허용한다
  assert.equal(f.up().status, 0);
  fs.rmSync(path.join(f.root, 'terminals.json')); fs.writeFileSync(agents, original);
  fs.renameSync(path.join(f.root, '.git/HEAD'), path.join(f.root, '.git/HEAD.bak'));
  assert.match(f.up().stderr, /확인하지 못함/);
  fs.writeFileSync(path.join(f.root, '.git/HEAD'), 'ref: refs/heads/none\n');
  assert.match(f.up().stderr, /확인하지 못함/);
  fs.renameSync(path.join(f.root, '.git/HEAD.bak'), path.join(f.root, '.git/HEAD'));
  assert.ok(!fs.existsSync(path.join(f.root, 'terminals.json')));
  fs.appendFileSync(path.join(f.root, '.hc/team.mjs'), "\nimport('node:fs').then((fs) => fs.writeFileSync('" + f.root + "/ran', ''));");
  const r = f.up();
  assert.equal(r.status, 1); assert.match(r.stderr, /team\.mjs/);
  assert.ok(!fs.existsSync(path.join(f.root, 'ran')));
});

test('추가한 역할도 띄우고, 설정에서 빼면 적용할 때 그 터미널을 닫는다', { skip }, (t) => {
  const f = fixture(t);
  f.team({ dev3: { prompt: 'dev', ai: 'claude', label: '프론트' }, qa2: { prompt: 'qa', ai: 'claude' }, sec: { prompt: 'security', ai: 'claude' } });
  fs.mkdirSync(path.join(f.root, '.hc/prompts'));
  for (const name of ['dev', 'qa']) fs.writeFileSync(path.join(f.root, `.hc/prompts/${name}.md`), name);
  const missing = f.up();
  assert.equal(missing.status, 1); assert.match(missing.stderr, /security\.md/);
  assert.equal(fs.existsSync(path.join(f.root, 'terminals.json')), false);
  f.team({ dev3: { prompt: 'dev', ai: 'claude', label: '프론트' }, qa2: { prompt: 'qa', ai: 'claude' } });
  const first = f.up();
  assert.equal(first.status, 0, first.stderr);
  assert.deepEqual(names(f), ['dev1', 'dev2', 'dev3', 'qa', 'qa2']);
  const after = (role, flag) => { const v = argvOf(f, role); return v[v.indexOf(flag) + 1]; };
  assert.match(after('dev3', '--settings'), /claude-dev-settings\.json$/);
  assert.match(after('dev3', '--append-system-prompt'), /프론트\(dev3\)이다[\s\S]*prompts\/dev\.md/);
  assert.match(after('qa2', '--settings'), /claude-qa-settings\.json$/, 'QA 프롬프트를 쓰는 역할은 QA 권한으로 띄운다');
  assert.equal(f.up().status, 0); assert.equal(f.terminals().length, 5);
  fs.writeFileSync(path.join(f.root, '.hc/prompts/security.md'), 'security');
  f.team({ dev3: { prompt: 'security', ai: 'claude', label: '프론트' }, qa2: { prompt: 'qa', ai: 'claude' } });
  const swapped = f.up('--apply');
  assert.equal(swapped.status, 0, swapped.stderr); assert.match(swapped.stdout, /프론트: Claude.*새로 띄웠습니다/);
  assert.match(after('dev3', '--append-system-prompt'), /prompts\/security\.md/, '지침 파일을 바꾸면 다시 띄운다');
  assert.equal(f.terminals().length, 5);
  f.team({ qa2: { prompt: 'qa', ai: 'claude' } });
  const apply = f.up('--apply');
  assert.equal(apply.status, 0, apply.stderr); assert.match(apply.stdout, /dev3: 사용을 꺼서 닫았습니다/);
  assert.deepEqual(names(f), ['dev1', 'dev2', 'qa', 'qa2']);
});
