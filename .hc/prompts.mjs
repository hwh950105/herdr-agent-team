#!/usr/bin/env node
// 에이전트별 프롬프트 매니페스트 조회·검증·해석·결합 CLI 및 모듈 (Node 18+, 외부 의존성 없음)
// 사용법:
//   node .hc/prompts.mjs list [--json]
//   node .hc/prompts.mjs validate [--json]
//   node .hc/prompts.mjs resolve <역할또는터미널이름> [--json]
//   node .hc/prompts.mjs header <역할또는터미널이름>
//   node .hc/prompts.mjs show <역할또는터미널이름>
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_ROOT = resolve(HERE, '..');

function posixRel(p) {
  return String(p ?? '').replace(/\\/g, '/');
}

export function estimateTokens(text) {
  if (!text) return 0;
  // 한글·영문 혼합 마크다운 기준 보수적 토큰 추정 (UTF-8 바이트 약 3.2바이트당 1토큰)
  return Math.max(1, Math.ceil(Buffer.byteLength(text, 'utf8') / 3.2));
}

export function isProjectContextCustomized(text) {
  if (!text || typeof text !== 'string') return false;
  const withoutComments = text.replace(/<!--[\s\S]*?-->/g, '');
  const lines = withoutComments
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));
  if (lines.length === 0) return false;
  // 모든 항목이 '(예: ...)' 기본 예시 그대로면 아직 작성되지 않은 템플릿으로 본다.
  return lines.some((l) => !/:\s*\(예:.*\)\s*$/.test(l));
}

export function loadManifest(root = DEFAULT_ROOT) {
  const manifestPath = join(root, '.hc', 'prompts', 'manifest.json');
  if (!existsSync(manifestPath)) {
    throw new Error(`프롬프트 매니페스트가 없습니다: ${manifestPath}`);
  }
  const raw = readFileSync(manifestPath, 'utf8').replace(/^\uFEFF/, '');
  const data = JSON.parse(raw);
  if (!data || typeof data !== 'object' || !Array.isArray(data.agents)) {
    throw new Error(`매니페스트 형식이 올바르지 않습니다: ${manifestPath}`);
  }
  return { manifestPath, data };
}

// up.sh / up.ps1 의 충돌 회피 접미사(-t52, -t52-2 등)를 제거해 원래 터미널 역할 접미사를 복원한다.
export function stripCollisionSuffix(name) {
  return String(name ?? '')
    .trim()
    .replace(/-t\d+(?:-\d+)?$/i, '');
}

export function resolveAgentPrompt(root = DEFAULT_ROOT, target = '') {
  const { data } = loadManifest(root);
  const rawTokens = String(target ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (rawTokens.length === 0) return null;

  // 1) 정확히 id 또는 roleKey와 일치하는 경우 (예: 'agy', 'frontend', 'pm')
  for (const tok of rawTokens) {
    const low = tok.toLowerCase();
    const direct = data.agents.find(
      (a) => a.id.toLowerCase() === low || (a.roleKey && a.roleKey.toLowerCase() === low),
    );
    if (direct) return enrichResolved(root, data, direct);
  }

  // 2) 터미널 이름 접미사 매칭 (-art-codex, -art-agy 를 -codex, -agy 보다 먼저 검사하도록 긴 접미사 우선)
  const suffixAgents = data.agents
    .filter((a) => typeof a.match?.suffix === 'string' && a.match.suffix.length > 0)
    .sort((a, b) => b.match.suffix.length - a.match.suffix.length);

  for (const tok of rawTokens) {
    const cleaned = stripCollisionSuffix(tok).toLowerCase();
    for (const agent of suffixAgents) {
      const suf = agent.match.suffix.toLowerCase();
      if (cleaned === suf.slice(1) || cleaned.endsWith(suf)) {
        return enrichResolved(root, data, agent);
      }
    }
  }

  return null;
}

function enrichResolved(root, manifest, agent) {
  const absFile = join(root, agent.file);
  const projectRel = manifest.projectContext || '.hc/prompts/project.md';
  const absProject = join(root, projectRel);
  let projectActive = false;
  if (existsSync(absProject)) {
    try {
      projectActive = isProjectContextCustomized(readFileSync(absProject, 'utf8'));
    } catch {
      projectActive = false;
    }
  }
  return {
    ...agent,
    absFile,
    exists: existsSync(absFile),
    projectContextFile: projectRel,
    absProjectContextFile: absProject,
    projectContextActive: projectActive,
  };
}

export function buildPromptHeader(root = DEFAULT_ROOT, target = '') {
  const resolved = resolveAgentPrompt(root, target);
  if (!resolved || !resolved.exists) return '';
  const lines = [];
  if (resolved.id.startsWith('art-')) {
    lines.push(
      '[역할] 너는 이번 작업에서 이미지 생성 전용 art 에이전트다. AGENTS.md 1절의 art 금지를 따르고 이미지 파일만 만든다.',
    );
  }
  if (resolved.projectContextActive) {
    lines.push(
      `[프로젝트 프롬프트] 시작 전에 ${resolved.absProjectContextFile} 의 프로젝트 공통 규칙을 확인한다.`,
    );
  }
  lines.push(
    `[봇 지침] 시작 전에 ${resolved.absFile} 를 읽고 따른다(이 지시·AGENTS.md 와 다르면 그쪽이 우선).`,
  );
  return lines.join('\n');
}

export function renderAgentPrompt(root = DEFAULT_ROOT, target = '') {
  const resolved = resolveAgentPrompt(root, target);
  if (!resolved) {
    throw new Error(`대상 '${target}'에 해당하는 에이전트 프롬프트를 찾을 수 없습니다.`);
  }
  if (!resolved.exists) {
    throw new Error(`프롬프트 파일이 존재하지 않습니다: ${resolved.absFile}`);
  }
  const parts = [];
  if (resolved.projectContextActive && existsSync(resolved.absProjectContextFile)) {
    parts.push(readFileSync(resolved.absProjectContextFile, 'utf8').replace(/^\uFEFF/, '').trim());
  }
  parts.push(readFileSync(resolved.absFile, 'utf8').replace(/^\uFEFF/, '').trim());
  return { resolved, content: parts.join('\n\n---\n\n') + '\n' };
}

export function listPrompts(root = DEFAULT_ROOT) {
  const { data } = loadManifest(root);
  const items = data.agents.map((agent) => {
    const abs = join(root, agent.file);
    const exists = existsSync(abs);
    const text = exists ? readFileSync(abs, 'utf8').replace(/^\uFEFF/, '') : '';
    const bytes = exists ? Buffer.byteLength(text, 'utf8') : 0;
    const lines = exists ? text.split(/\r?\n/).length : 0;
    return {
      id: agent.id,
      roleKey: agent.roleKey ?? agent.id,
      name: agent.name,
      engine: agent.engine,
      file: posixRel(agent.file),
      exists,
      bytes,
      lines,
      estTokens: estimateTokens(text),
      summary: agent.summary ?? '',
    };
  });

  const projRel = data.projectContext || '.hc/prompts/project.md';
  const projAbs = join(root, projRel);
  const projExists = existsSync(projAbs);
  const projText = projExists ? readFileSync(projAbs, 'utf8').replace(/^\uFEFF/, '') : '';
  return {
    projectContext: {
      file: posixRel(projRel),
      exists: projExists,
      customized: isProjectContextCustomized(projText),
      bytes: projExists ? Buffer.byteLength(projText, 'utf8') : 0,
      estTokens: estimateTokens(projText),
    },
    agents: items,
  };
}

export function validatePrompts(root = DEFAULT_ROOT) {
  const errors = [];
  const warnings = [];
  let manifest;
  try {
    manifest = loadManifest(root).data;
  } catch (err) {
    return { ok: false, errors: [err.message], warnings, checked: 0 };
  }

  const requiredSections = Array.isArray(manifest.requiredSections) ? manifest.requiredSections : [];
  const maxBytes = Number(manifest.maxBytes) > 0 ? Number(manifest.maxBytes) : 12000;
  const seenIds = new Set();

  for (const agent of manifest.agents) {
    if (!agent?.id || typeof agent.id !== 'string') {
      errors.push('매니페스트에 id가 없는 에이전트 항목이 있습니다.');
      continue;
    }
    if (seenIds.has(agent.id)) errors.push(`중복된 에이전트 id: ${agent.id}`);
    seenIds.add(agent.id);

    const abs = join(root, agent.file ?? '');
    if (!agent.file || !existsSync(abs) || !statSync(abs).isFile()) {
      errors.push(`[${agent.id}] 프롬프트 파일이 없습니다: ${agent.file}`);
      continue;
    }
    const text = readFileSync(abs, 'utf8').replace(/^\uFEFF/, '');
    const bytes = Buffer.byteLength(text, 'utf8');
    if (bytes < 80) {
      errors.push(`[${agent.id}] 프롬프트 내용이 너무 짧습니다 (${bytes}B): ${agent.file}`);
    }
    if (bytes > maxBytes) {
      warnings.push(`[${agent.id}] 프롬프트 크기가 권장 예산(${maxBytes}B)을 초과했습니다 (${bytes}B): ${agent.file}`);
    }

    const headings = new Set(
      text
        .split(/\r?\n/)
        .map((l) => l.match(/^##\s+(.+?)\s*$/)?.[1])
        .filter(Boolean),
    );
    for (const sec of requiredSections) {
      if (!headings.has(sec)) {
        errors.push(`[${agent.id}] 필수 섹션 '## ${sec}' 누락: ${agent.file}`);
      }
    }

    if (agent.legacyRoleFile) {
      const legacyAbs = join(root, agent.legacyRoleFile);
      if (!existsSync(legacyAbs)) {
        warnings.push(`[${agent.id}] 하위 호환 브리지 파일이 없습니다: ${agent.legacyRoleFile}`);
      } else {
        const legacyText = readFileSync(legacyAbs, 'utf8');
        if (!legacyText.includes(agent.file)) {
          warnings.push(`[${agent.id}] 호환 파일(${agent.legacyRoleFile})이 정본(${agent.file})을 가리키지 않습니다.`);
        }
      }
    }

    if (agent.sessionAgentFile) {
      const sessionAbs = join(root, agent.sessionAgentFile);
      if (!existsSync(sessionAbs)) {
        errors.push(`[${agent.id}] 세션 에이전트 파일이 없습니다: ${agent.sessionAgentFile}`);
      }
    }
  }

  // 프로젝트 공통 컨텍스트 파일 점검
  if (manifest.projectContext) {
    const projAbs = join(root, manifest.projectContext);
    if (!existsSync(projAbs)) {
      warnings.push(`프로젝트 공통 프롬프트 슬롯 파일이 없습니다: ${manifest.projectContext}`);
    }
  }

  // Agent HQ roles.json이 있는 저장소면 역할별 prompt 경로 일치 여부도 교차 검증
  const hqRolesPath = join(root, 'herdr-hq', 'mods', 'agent-hq', 'roles.json');
  if (existsSync(hqRolesPath)) {
    try {
      const hqRoles = JSON.parse(readFileSync(hqRolesPath, 'utf8'));
      const byRoleKey = new Map(manifest.agents.map((a) => [a.roleKey ?? a.id, a]));
      for (const r of hqRoles.roles ?? []) {
        if (r.key === 'server') continue;
        const mapped = byRoleKey.get(r.key);
        if (!mapped) {
          warnings.push(`Agent HQ roles.json의 역할 '${r.key}'가 prompts/manifest.json에 매핑되지 않았습니다.`);
        } else if (r.prompt && posixRel(r.prompt) !== posixRel(mapped.file)) {
          errors.push(`Agent HQ roles.json(${r.key})의 prompt(${r.prompt})가 매니페스트(${mapped.file})와 다릅니다.`);
        }
      }
    } catch (err) {
      errors.push(`Agent HQ roles.json 파싱 실패: ${err.message}`);
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    checked: manifest.agents.length,
  };
}

// CLI 진입점
const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  const asJson = args.includes('--json');
  const rootIdx = args.indexOf('--root');
  let root = DEFAULT_ROOT;
  const filtered = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--json') continue;
    if (args[i] === '--root') {
      root = resolve(args[++i] ?? '.');
      continue;
    }
    filtered.push(args[i]);
  }
  const cmd = filtered[0] ?? 'list';

  try {
    if (cmd === 'list') {
      const info = listPrompts(root);
      if (asJson) {
        console.log(JSON.stringify(info, null, 2));
      } else {
        console.log('에이전트별 프롬프트 목록 (.hc/prompts/manifest.json)');
        for (const a of info.agents) {
          const st = a.exists ? `${a.lines}줄 · ${a.bytes}B · ~${a.estTokens}tok` : '파일 없음';
          console.log(`  - [${a.id}] ${a.name} -> ${a.file} (${st})`);
        }
        const p = info.projectContext;
        console.log(
          `  - [project] 공통 프로젝트 맥락 -> ${p.file} (${p.exists ? (p.customized ? '작성됨' : '기본 템플릿') : '파일 없음'})`,
        );
      }
    } else if (cmd === 'validate') {
      const res = validatePrompts(root);
      if (asJson) {
        console.log(JSON.stringify(res, null, 2));
      } else {
        if (res.ok) {
          console.log(`프롬프트 검증 통과: ${res.checked}개 에이전트 프롬프트 정상`);
        } else {
          console.error(`프롬프트 검증 실패: 오류 ${res.errors.length}건`);
          for (const e of res.errors) console.error(`  [오류] ${e}`);
        }
        for (const w of res.warnings) console.warn(`  [주의] ${w}`);
      }
      if (!res.ok) process.exitCode = 1;
    } else if (cmd === 'resolve') {
      const target = filtered.slice(1).join(' ');
      if (!target) throw new Error('사용법: prompts.mjs resolve <역할또는터미널이름>');
      const res = resolveAgentPrompt(root, target);
      if (!res) {
        if (asJson) console.log('null');
        process.exitCode = 1;
      } else if (asJson) {
        console.log(JSON.stringify(res, null, 2));
      } else {
        console.log(res.absFile);
      }
    } else if (cmd === 'header') {
      const target = filtered.slice(1).join(' ');
      if (!target) process.exit(0);
      const h = buildPromptHeader(root, target);
      if (h) process.stdout.write(`${h}\n`);
    } else if (cmd === 'show') {
      const target = filtered.slice(1).join(' ');
      if (!target) throw new Error('사용법: prompts.mjs show <역할또는터미널이름>');
      const { content } = renderAgentPrompt(root, target);
      process.stdout.write(content);
    } else {
      throw new Error(`알 수 없는 명령: ${cmd} (사용 가능: list, validate, resolve, header, show)`);
    }
  } catch (err) {
    console.error(`오류: ${err.message}`);
    process.exitCode = 1;
  }
}
