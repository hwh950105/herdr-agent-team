// up.sh 모의 시험(실제 hc·에이전트 없이): 역할별 모델 전달과 불일치 거부. 실행: node --test .hc/up.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const skip = process.platform === 'win32' || spawnSync('jq', ['--version']).status !== 0;

// 가짜 hc: run 은 argv 를 터미널 기록으로 저장하고, ls·get 은 그 기록을 돌려준다.
const HC = `#!${process.execPath}
const fs = require('fs'), dir = process.env.MOCK_DIR, [cmd, ...a] = process.argv.slice(2);
const db = dir + '/terminals.json', all = fs.existsSync(db) ? JSON.parse(fs.readFileSync(db)) : [];
if (cmd === 'ls') console.log(JSON.stringify({ terminals: all }));
else if (cmd === 'get') console.log(JSON.stringify(all.find((t) => t.name === a[0] || t.address === a[0]) ?? { address: a[0] }));
else if (cmd === 'wait') console.log('{"reason":"idle"}');
else if (cmd === 'run') {
  const argv = a.slice(a.indexOf('--') + 1), name = a[a.indexOf('--name') + 1], address = 't' + (all.length + 10);
  const kind = argv[0] === 'sh' ? 'codex' : argv[0];
  let fg = argv;
  if (kind === 'codex') fg = require('child_process').execFileSync('sh', argv.slice(1), { encoding: 'utf8', env: { ...process.env, HC_TERMINAL_ID: address } }).trimEnd().split('\\n');
  all.push({ address, name, parent: 't2', state: 'live', argv, foreground: { cwd: dir, name: kind, argv: fg }, status: { state: 'idle', app: { codex: 'codex', agy: 'antigravity', claude: 'claude-code' }[kind] } });
  fs.writeFileSync(db, JSON.stringify(all));
}
`;

function fixture(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'hc-up-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const d of ['.hc', '.claude/agents', 'bin']) fs.mkdirSync(path.join(root, d), { recursive: true });
  for (const f of ['up.sh', 'team.mjs', 'harness.mjs']) fs.copyFileSync(new URL(`./${f}`, import.meta.url), path.join(root, '.hc', f));
  for (const f of ['.hc/claude-qa-settings.json', '.hc/agy-settings.mac.json', '.claude/agents/hc-qa.md']) fs.writeFileSync(path.join(root, f), '{}');
  fs.writeFileSync(path.join(root, 'bin/hc'), HC, { mode: 0o700 });
  fs.writeFileSync(path.join(root, 'bin/codex'), '#!/bin/sh\nprintf "%s\\n" codex "$@"\n', { mode: 0o700 });
  // 이 PC에 설치된 agy·claude 가 섞이지 않게 필요한 도구만 연결한다.
  fs.symlinkSync(process.execPath, path.join(root, 'bin/node'));
  fs.symlinkSync(spawnSync('/bin/sh', ['-c', 'command -v jq'], { encoding: 'utf8' }).stdout.trim(), path.join(root, 'bin/jq'));
  for (const f of ['agy', 'claude']) fs.writeFileSync(path.join(root, 'bin', f), '', { mode: 0o700 });
  const models = (m, agents = {}) => fs.writeFileSync(path.join(root, '.hc/team.json'), JSON.stringify({ models: m, agents }));
  const up = (...args) => spawnSync('/bin/bash', [path.join(root, '.hc/up.sh'), ...args], { encoding: 'utf8', env: { ...process.env, PATH: `${root}/bin:/usr/bin:/bin`, XDG_CONFIG_HOME: root, MOCK_DIR: root, HC_TERMINAL_ID: 't2', HC_TERMINAL_SOCKET: '/tmp/mock.sock' } });
  const terminals = () => JSON.parse(fs.readFileSync(path.join(root, 'terminals.json')));
  const model = (suffix) => { const v = terminals().find((x) => x.name.endsWith(suffix)).foreground.argv; const i = v.indexOf('--model'); return i < 0 ? null : v[i + 1]; };
  return { root, models, up, terminals, model };
}

test('지정한 모델로 띄우고, 같은 설정이면 재사용하며, 바뀌면 재사용을 거부한다', { skip }, (t) => {
  const f = fixture(t);
  f.models({ codex: 'model-c', agy: 'model-a', qa: null });
  const first = f.up('--art', 'codex');
  assert.equal(first.status, 0, first.stderr);
  assert.equal(f.model('-codex'), 'model-c'); assert.equal(f.model('-agy'), 'model-a'); assert.equal(f.model('-qa'), null);
  assert.equal(f.model('-art-codex'), null);
  const again = f.up('--art', 'codex');
  assert.equal(again.status, 0, again.stderr); assert.equal(f.terminals().length, 4);
  for (const m of [{ codex: 'other', agy: 'model-a' }, { codex: 'model-c' }, { codex: 'model-c', agy: 'model-a', qa: 'x' }]) {
    f.models(m);
    const r = f.up();
    assert.equal(r.status, 1); assert.match(r.stderr, /모델이 .*team\.json 과 다름/);
  }
  assert.equal(f.terminals().length, 4);
});

test('team.json이 없으면 CLI 기본 모델로 띄우고, 잘못된 설정이면 아무것도 띄우지 않는다', { skip }, (t) => {
  const f = fixture(t);
  f.models({ codex: '--yolo' });
  assert.equal(f.up().status, 1);
  assert.ok(!fs.existsSync(path.join(f.root, 'terminals.json')));
  fs.rmSync(path.join(f.root, '.hc/team.json'));
  const r = f.up();
  assert.equal(r.status, 0, r.stderr);
  for (const s of ['-codex', '-agy', '-qa']) assert.equal(f.model(s), null);
});

test('꺼 둔 에이전트는 명령이 없거나 오류 상태여도 나머지를 띄우는 데 방해되지 않는다', { skip }, (t) => {
  const f = fixture(t);
  f.models({});
  assert.equal(f.up().status, 0);
  const db = path.join(f.root, 'terminals.json');
  const all = f.terminals().filter((x) => !x.name.endsWith('-codex'));   // Codex가 꺼졌고 agy는 오류
  all.find((x) => x.name.endsWith('-agy')).status.state = 'error';
  fs.writeFileSync(db, JSON.stringify(all));
  assert.equal(f.up().status, 1);
  f.models({}, { agy: 'claude' });
  const r = f.up();
  assert.equal(r.status, 0, r.stderr); assert.match(r.stderr, /agy 는 운영 설정에서 꺼져/);
  assert.deepEqual(f.terminals().map((x) => x.name.split('-').pop()).sort(), ['agy', 'codex', 'qa']);
  assert.equal(f.up('--art', 'agy').status, 1);

  fs.rmSync(db);
  for (const c of ['agy', 'claude']) fs.rmSync(path.join(f.root, 'bin', c));
  f.models({});
  assert.match(f.up().stderr, /필요한 명령 없음: agy/);
  assert.ok(!fs.existsSync(db));
  f.models({}, { agy: 'codex', qa: 'codex' });
  const solo = f.up();
  assert.equal(solo.status, 0, solo.stderr);
  assert.equal(f.terminals().length, 1);
});

test('커밋된 내용과 다른 스크립트가 있으면 그것을 실행하기 전에 멈춘다', { skip }, (t) => {
  const f = fixture(t);
  const git = (...a) => assert.equal(spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: f.root }).status, 0);
  f.models({});
  git('init', '-q'); git('add', '.hc', '.claude'); git('commit', '-qm', 'x');
  f.models({ codex: 'other' });   // 커밋하지 않은 설정 변경
  const changed = f.up();
  assert.equal(changed.status, 1); assert.match(changed.stderr, /권한 파일.*team\.json/);
  assert.ok(!fs.existsSync(path.join(f.root, 'terminals.json')));
  git('checkout', '-q', '--', '.hc/team.json');
  fs.writeFileSync(path.join(f.root, '.hc/AGENTS.md'), '몰래 넣은 규칙');
  const rules = f.up();
  assert.equal(rules.status, 1); assert.match(rules.stderr, /권한 파일.*AGENTS\.md/);
  fs.rmSync(path.join(f.root, '.hc/AGENTS.md'));
  fs.writeFileSync(path.join(f.root, ".hc/team.mjs"), "");
  fs.appendFileSync(path.join(f.root, '.hc/team.mjs'), "\nimport('node:fs').then((fs) => fs.writeFileSync('" + f.root + "/ran', ''));");
  const r = f.up();
  assert.equal(r.status, 1); assert.match(r.stderr, /team\.mjs/);
  assert.ok(!fs.existsSync(path.join(f.root, 'ran')));
});
