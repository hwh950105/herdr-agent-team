# 프로젝트별 공통 추가 프롬프트 (`project.md`)

<!--
모든 역할이 함께 볼 프로젝트 설명과 규칙을 적는 파일입니다. 실제 값으로 채우면 지시를 보낼 때마다 읽으라는 줄이 붙습니다.
예시 줄 그대로 두면 붙지 않습니다.
-->

## 프로젝트 컨텍스트
- 서비스 한 줄 요약: (예: 멀티테넌트 SaaS 예약·정산 플랫폼)
- 아키텍처·폴더 구조: (예: `apps/web` 프론트, `apps/api` 백엔드, `packages/shared` 계약 타입)
- 공통 코딩·네이밍 규칙: (예: ESM 전용, TypeScript strict, 한국어 주석·오류 메시지)
- 계약·스키마·인증 파일 위치(PM만 고침): (예: `packages/shared/api.ts`, `db/schema.ts`, `src/auth/`)
- 개발 서버 명령·준비 문구: (예: `npm run dev` / `Ready on`)
- 필수 검증 명령: (예: `npm test`, `npm run typecheck`)
- 디자인·에셋 톤앤매너: (예: 다크 네이비 배경 `#0F172A`, 포인트 블루 `#3B82F6`, 4px 그리드)
