// 관제실 Git 화면의 상세: 커밋 하나(git show)나 파일 하나의 변경(git diff)을 그대로 출력한다. 읽기 전용.
//   node git-detail.mjs <프로젝트> commit <해시>  |  node git-detail.mjs <프로젝트> file <저장소 기준 경로>
// 화면(main.js)에서 git을 직접 부르면 저장소 설정에 적힌 프로그램이 샌드박스 밖에서 실행될 수 있어 여기서 막고 부른다(git-env.mjs).
import { spawnSync } from 'node:child_process';
import { dirname } from 'node:path';
import { gitEnv } from './git-env.mjs';

const [dir, kind, value] = process.argv.slice(2);
const usage = !dir || !value || !(kind === 'file' || (kind === 'commit' && /^[0-9a-f]{40,64}$/.test(value)));
if (usage) { console.error('사용법: git-detail.mjs <프로젝트> commit <해시> | file <경로>'); process.exit(1); }

const env = gitEnv(dir);
// 서브모듈 안에서 도는 git에는 필터 차단이 전달되지 않으므로 안을 들여다보지 않는다.
const SAFE = ['--no-ext-diff', '--no-textconv', '--submodule=short', '--ignore-submodules=dirty'];
const git = (...args) => spawnSync('git', ['-C', dir, '--no-optional-locks', '-c', 'core.quotepath=false', ...args], { cwd: dirname(process.execPath), env, encoding: 'utf8', timeout: 10000, maxBuffer: 1 << 26, windowsHide: true });

let r;
if (kind === 'commit') r = git('show', ...SAFE, '--stat', '--patch', '--format=', value);
else {
  const path = `:(top,literal)${value}`;
  r = git('diff', ...SAFE, 'HEAD', '--', path);
  if (r.status !== 0) r = git('diff', ...SAFE, '--', path);   // 첫 커밋 전
}
process.stdout.write(r.stdout ?? '');
if (r.status !== 0) { process.stderr.write(r.stderr || r.error?.message || ''); process.exitCode = 1; }
