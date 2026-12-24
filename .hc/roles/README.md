# 봇별 지침 호환 폴더 (`.hc/roles/`)

> **단일 진실 공급원(SSOT) 이전 안내:** 모든 에이전트(PM `pm.md` 포함)의 프롬프트는 이제 **`.hc/prompts/`** 디렉터리와 `.hc/prompts/manifest.json`에서 통합 관리됩니다. 자세한 구조와 검증 명령은 `.hc/prompts/README.md`를 보세요.

이 폴더의 파일들은 기존 경로(`.hc/roles/<역할>.md`)를 참조하는 스크립트·문서와의 하위 호환을 위해 유지되며, 각각 대응하는 `.hc/prompts/<역할>.md`로 위임합니다.

| 대상 이름 끝 | 정본 프롬프트 파일 | 호환 브리지 파일 |
|---|---|---|
| (리더 Claude) | `.hc/prompts/pm.md` | - |
| `-art-codex` | `.hc/prompts/art-codex.md` | `.hc/roles/art-codex.md` |
| `-art-agy` | `.hc/prompts/art-agy.md` | `.hc/roles/art-agy.md` |
| `-codex` | `.hc/prompts/codex.md` | `.hc/roles/codex.md` |
| `-agy` | `.hc/prompts/agy.md` | `.hc/roles/agy.md` |
| `-qa` | `.hc/prompts/qa.md` | `.hc/roles/qa.md` |
