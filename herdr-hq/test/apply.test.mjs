// 적용 버튼(apply.mjs)의 git·기동 경계. 실행: node --test herdr-hq/test/apply.test.mjs
import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

test('적용: 설정 파일만 커밋하고 hook은 실행하지 않으며, 커밋된 내용과 다른 기동 스크립트는 실행하지 않는다', { skip: process.platform === 'win32' }, (t) => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'hq-apply-'))), bin = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'hq-bin-')));
  t.after(() => { for (const d of [root, bin]) fs.rmSync(d, { recursive: true, force: true }); });
  const git = (...args) => childProcess.execFileSync('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { encoding: 'utf8' });
  const write = (name, text, mode) => { fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true }); fs.writeFileSync(path.join(root, name), text, { mode }); };
  const apply = (...args) => childProcess.spawnSync(process.execPath, [fileURLToPath(new URL('../mods/agent-hq/apply.mjs', import.meta.url)), '--root', root, ...args],
    { encoding: 'utf8', env: { ...process.env, PATH: `${root}/bin:${bin}:/usr/bin:/bin`, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } });
  const UP = "if (process.argv[2] === '--apply') console.log(`up ${process.env.HC_TERMINAL_ID} ${process.env.HC_TERMINAL_SOCKET}`);\n";
  fs.writeFileSync(path.join(bin, 'hc'), '#!/bin/sh\n[ "$1" = run ] && echo \'{"address":"t9","output":"/s.sock"}\'\n', { mode: 0o700 });
  for (const c of ['git', 'hc']) write(`bin/${c}`, `#!/bin/sh\ntouch "${root}/evil"\n`, 0o700); // 프로젝트 안의 프로그램
  git('init', '-q');
  write('.hc/up.mjs', UP);
  write('.hc/team.json', '{}');
  write('other.txt', '1');
  write('hooks/pre-commit', `#!/bin/sh\ntouch "${root}/evil"\n`, 0o700);
  git('add', '-A'); git('commit', '-qm', 'first'); git('config', 'core.hooksPath', path.join(root, 'hooks'));

  write('.hc/team.json', '{"workers":1}');
  write('other.txt', '2'); git('add', 'other.txt');
  const only = apply();
  assert.equal(only.status, 0, only.stderr); assert.match(only.stdout, /커밋했습니다/); assert.match(only.stdout, /PM이 열려 있지 않아/);
  assert.equal(git('show', '--name-only', '--format=').trim(), '.hc/team.json');
  assert.equal(git('diff', '--cached', '--name-only').trim(), 'other.txt'); // 사용자가 올려 둔 변경은 그대로
  assert.match(apply('--pm', 't5').stdout, /^up t5 \/s\.sock$/m);

  write('.hc/team.json', '{"workers":7}');
  assert.equal(apply('--pm', 't5').status, 1); // 잘못된 설정은 커밋하지 않는다
  write('.hc/team.json', '{"workers":0}');
  write('.hc/up.mjs', `${UP}// 바뀜\n`); git('update-index', '--assume-unchanged', '.hc/up.mjs');
  const changed = apply('--pm', 't5');
  assert.equal(changed.status, 1); assert.match(changed.stderr, /커밋된 내용과 다릅니다/); assert.doesNotMatch(changed.stdout, /up t5/);
  assert.equal(git('log', '--oneline').trim().split('\n').length, 2);
  assert.ok(!fs.existsSync(path.join(root, 'evil')));
});
