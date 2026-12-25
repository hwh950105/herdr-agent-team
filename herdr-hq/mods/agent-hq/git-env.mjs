// 관제실이 프로젝트의 git을 부를 때 쓰는 환경 변수. 이 프로그램은 샌드박스 밖에서 돌므로, 에이전트가 고칠 수 있는 저장소 설정에 적힌 프로그램
// (필터·hook·fsmonitor·서명 확인)을 git이 실행하지 않게 모두 빈 값으로 덮는다. git status 도 내용을 비교하면서 필터를 부른다.
import { execFileSync } from 'node:child_process';
import { devNull } from 'node:os';
import { dirname } from 'node:path';

export function gitEnv(root, env = process.env) {
  let names = '';
  try {
    names = execFileSync('git', ['-C', root, 'config', '-z', '--name-only', '--get-regexp', '^filter\\.'], { cwd: dirname(process.execPath), env, encoding: 'utf8', timeout: 5000, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
  } catch (error) {
    if (error.status !== 1) throw error; // 1 = 필터 설정이 없음
  }
  const off = [['core.fsmonitor', 'false'], ['core.hooksPath', devNull], ['log.showSignature', 'false'],
    ...[...new Set(names.split('\0').filter(Boolean))].map((name) => [name, name.endsWith('.required') ? 'false' : ''])];
  return { ...env, GIT_CONFIG_COUNT: String(off.length), ...Object.fromEntries(off.flatMap(([key, value], i) => [[`GIT_CONFIG_KEY_${i}`, key], [`GIT_CONFIG_VALUE_${i}`, value]])) };
}
