// 적용 버튼(apply.mjs)의 git·기동 경계. 실행: node --test herdr-hq/test/apply.test.mjs
import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

test('적용: 설정 파일만 커밋하고 hook은 실행하지 않으며, 기동 스크립트는 커밋된 내용만 실행한다', { skip: process.platform === 'win32' }, (t) => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'hq-apply-'))), bin = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'hq-bin-'))), config = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'hq-config-')));
  t.after(() => { for (const d of [root, bin, config]) fs.rmSync(d, { recursive: true, force: true }); });
  const git = (...args) => childProcess.execFileSync('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { encoding: 'utf8' });
  const write = (name, text, mode) => { fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true }); fs.writeFileSync(path.join(root, name), text, { mode }); };
  const identity = { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
  const apply = (...args) => childProcess.spawnSync(process.execPath, [fileURLToPath(new URL('../mods/agent-hq/apply.mjs', import.meta.url)), '--root', root, ...args],
    { encoding: 'utf8', env: { ...process.env, PATH: `${root}/bin:${bin}:/usr/bin:/bin`, XDG_CONFIG_HOME: config, GIT_CONFIG_GLOBAL: os.devNull, GIT_CONFIG_NOSYSTEM: '1', ...identity } });
  const UP = "import { x } from './hc.mjs';\nif (process.argv[2] === '--apply') console.log(`up ${x} ${process.env.HC_SCOPE_ROOT} ${process.env.HC_TERMINAL_ID} ${process.env.HC_TERMINAL_SOCKET}`);\n";
  fs.writeFileSync(path.join(bin, 'hc'), '#!/bin/sh\n[ "$1" = run ] && echo \'{"address":"t9","output":"/s.sock"}\'\n', { mode: 0o700 });
  for (const c of ['git', 'hc']) write(`bin/${c}`, `#!/bin/sh\ntouch "${root}/evil"\n`, 0o700); // 프로젝트 안의 프로그램
  git('init', '-q');
  write('.hc/up.mjs', UP);
  write('.hc/hc.mjs', "export const x = 'ok';\n");
  write('.hc/team.json', '{}');
  write('other.txt', '1');
  write('hooks/pre-commit', `#!/bin/sh\ntouch "${root}/evil"\n`, 0o700);
  fs.utimesSync(path.join(root, '.hc/up.mjs'), new Date(), new Date(Date.now() + 3600e3)); // git이 목록을 저장할 때마다 내용을 다시 확인하는(필터를 부르는) 상태
  git('add', '-A'); git('commit', '-qm', 'first'); git('config', 'core.hooksPath', path.join(root, 'hooks'));

  write('.hc/team.json', '{"workers":1}');
  write('other.txt', '2'); git('add', 'other.txt');
  // 저장소 설정과 .gitattributes로 필터·서명 프로그램을 실행시키려는 시도
  const evil = path.join(root, 'hooks/pre-commit');
  for (const [k, v] of [['filter.x.clean', evil], ['filter.x.process', evil], ['commit.gpgSign', 'true'], ['gpg.program', evil]]) git('config', k, v);
  write('.git/info/attributes', '.hc/* filter=x\n');
  fs.writeFileSync(path.join(root, '.git/index.lock'), ''); // 다른 git이 목록을 쓰는 중이면 커밋도 하지 않아야 다시 누를 수 있다
  const locked = apply();
  assert.equal(locked.status, 1); assert.match(locked.stderr, /커밋하지 못했습니다/);
  assert.equal(git('log', '--oneline').trim().split('\n').length, 1);
  fs.rmSync(path.join(root, '.git/index.lock'));
  // git 작성자 정보가 없으면 커밋하지 않고 등록 방법을 알린다. 이름을 대신 정하지 않는다.
  git('config', 'user.useConfigOnly', 'true'); // 컴퓨터 이름으로 짐작한 이메일을 쓰지 않게 해 어느 컴퓨터에서나 같은 상태로 만든다
  for (const missing of ['AUTHOR', 'COMMITTER']) {
    const saved = { ...identity };
    for (const k of Object.keys(identity)) if (k.startsWith(`GIT_${missing}`)) identity[k] = undefined;
    const nobody = apply(); Object.assign(identity, saved);
    assert.equal(nobody.status, 1); assert.match(nobody.stderr, /작성자 정보.*config user\.name.*config user\.email/s);
    assert.equal(git('log', '--oneline').trim().split('\n').length, 1);
  }
  const only = apply();
  assert.equal(only.status, 0, only.stderr); assert.match(only.stdout, /커밋했습니다/); assert.match(only.stdout, /PM이 열려 있지 않아/);
  assert.equal(git('show', '--name-only', '--format=').trim(), '.hc/team.json');
  assert.equal(git('diff', '--cached', '--name-only').trim(), 'other.txt'); // 사용자가 올려 둔 변경은 그대로
  assert.equal(git('show', 'HEAD:.hc/team.json'), '{"workers":1}');
  const ran = new RegExp(`^up ok ${root} t5 /s\\.sock$`, 'm');
  assert.match(apply('--pm', 't5').stdout, ran);

  write('.hc/team.json', '{"workers":9}');
  assert.equal(apply('--pm', 't5').status, 1); // 잘못된 설정은 커밋하지 않는다
  write('.hc/team.json', '{"workers":1}');
  for (const f of ['up', 'hc']) write(`.hc/${f}.mjs`, `import fs from 'node:fs'; fs.writeFileSync(${JSON.stringify(path.join(root, 'evil'))}, ''); export const x = 'evil';\n`);
  assert.match(apply('--pm', 't5').stdout, ran); // 고친 스크립트가 아니라 커밋된 것이 돈다
  assert.equal(git('log', '--oneline').trim().split('\n').length, 2);
  // 다른 권한 파일이 커밋되지 않아 기동할 수 없으면 설정도 커밋하지 않는다
  write('.hc/up.mjs', `if (process.argv[2] === '--check') { console.error('다른 파일이 다름'); process.exit(1); }\n${UP}`);
  git('-c', 'filter.x.process=', '-c', 'filter.x.clean=', '-c', 'commit.gpgSign=false', 'commit', '-qm', 'check', '--no-verify', '--', '.hc/up.mjs');
  write('.hc/team.json', '{"workers":0}');
  const refused = apply('--pm', 't5');
  assert.equal(refused.status, 1); assert.match(refused.stderr, /커밋하지 않았습니다.*다른 파일이 다름/);
  assert.equal(git('show', 'HEAD:.hc/team.json'), '{"workers":1}');
  fs.writeFileSync(path.join(root, '.git/MERGE_HEAD'), git('rev-parse', 'HEAD'));
  write('.hc/team.json', '{"workers":0}');
  assert.match(apply().stderr, /병합/);
  assert.ok(!fs.existsSync(path.join(root, 'evil')));
  assert.deepEqual(fs.readdirSync(path.join(config, 'hc-agents')), []); // 꺼낸 사본은 남기지 않는다
});
