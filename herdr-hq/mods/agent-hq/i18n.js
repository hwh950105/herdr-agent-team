// 화면 문구 번역. 코드에는 한국어를 그대로 쓰고 tr`…` 로 감싼다. 영어 화면이면 아래 표에서 찾고, 없으면 한국어를 그대로 보여 준다.
// 값은 {0}, {1} 순서로 들어간다. 빠진 문구는 test/i18n.test.mjs 가 찾는다.
export const LANGS = [["ko", "한국어"], ["en", "English"]];
let lang = "ko";
export const setLang = (next) => { lang = next === "en" ? "en" : "ko"; };

/** tr`${n}개` 또는 tr(상수). */
export function tr(text, ...values) {
  const key = Array.isArray(text) ? text.reduce((all, part, i) => `${all}{${i - 1}}${part}`) : String(text ?? "");
  const found = lang === "en" && Object.hasOwn(EN, key) ? EN[key] : key;
  return values.length ? found.replace(/\{(\d+)\}/g, (_all, i) => String(values[i])) : found;
}

export const EN = {
  // 상태·배지
  "자리 비움": "Away", "오류": "Error", "승인 필요": "Needs approval", "! 승인 필요": "! Needs approval", "답변 필요": "Needs an answer", "? 답변 필요": "? Needs an answer", "승인!": "Approve!", "소통 중": "Talking", "테스트 중": "Testing",
  "작업 중": "Working", "대기 중": "Waiting", "⏳ 대기": "⏳ Waiting", "완료": "Done", "휴식": "Resting", "휴식 중": "Resting", "미상": "Unknown",
  "진행 중": "In progress", "전송 확인 필요": "Delivery unconfirmed", "보고 완료": "Reported", "검증 완료": "Verified", "실패": "Failed", "막힘": "Blocked", "해제": "Released", "알 수 없음": "Unknown",
  "검토 불합격": "Review failed", "검토 조건부": "Review: conditional", "검토 통과": "Review passed", "검토 불합격 · 닫음": "Review failed · closed", "검사 증거 없음": "No check evidence", "직접 작업 중": "Working directly", "불합격": "Failed", "조건부": "Conditional", "통과": "Passed",
  "검사 통과 기록": "Checks passed", "검사 실패": "Checks failed", "검사 시간 초과": "Checks timed out", "검사 중단": "Checks stopped", "검사 취소": "Checks cancelled", "검사 종료 기록 없음": "Checks did not finish",
  "검사 기록 확인 불가": "Check record unreadable", "검사 기록 없음": "No checks yet", "새 커밋 · 다시 검사": "New commit · recheck", "검사 중이거나 중단": "Checking or stopped", "수동 확인": "Checked by hand", "검증 {0}": "Check {0}",
  "세션 기록": "from session", "로그 추정": "from log", "실행 인자": "from launch", "출처 미상": "source unknown", "미확인": "Unknown",
  "지시": "Task", "수정": "Edit", "보고": "Report", "검증": "Verify", "이벤트": "Event",
  "대기": "Queue", "진행": "Doing", "검토": "Review", "확인": "Checked", "추가": "Add", "삭제": "Delete", "미추적": "New", "충돌": "Conflict",
  // 역할(roles.json·team.mjs)
  "PM · 총괄": "PM · Lead", "풀스택 1": "Full-stack 1", "풀스택 2": "Full-stack 2", "QA · 코드 리뷰": "QA · Code review", "이미지 생성": "Images", "아트": "Art", "서버 · 상주 프로세스": "Server · Background process", "서버": "Server", "게스트": "Guest", "기타": "Other",
  // 시간
  "{0}초": "{0}s", "{0}분": "{0}m", "{0}시간": "{0}h", "{0}시간 {1}분": "{0}h {1}m", "{0}일": "{0}d", "{0}일 {1}시간": "{0}d {1}h", "방금": "just now", "{0}초 전": "{0}s ago", "{0}분 전": "{0}m ago", "{0}시간 전": "{0}h ago", "{0}일 전": "{0}d ago",
  // 상단
  "사무실": "Office", "개발 화면": "Workspace", "Git 히스토리": "Git history", "설정": "Settings", "연결 오류": "Connection error", "연결 대기 중": "Connecting", "데이터 오류": "Data error",
  // 알림(model.js)
  "승인 필요 · 터미널에서 확인할 창이 있습니다.": "Needs approval · a dialog is open in the terminal.", "{0}{1} 작업이 답을 기다립니다. 보고를 확인하세요.": "{0}{1} is waiting for an answer. Read its report.", "오류가 발생했습니다.": "An error occurred.", "{0}분간 새 활동이 없습니다.": "No activity for {0} minutes.", "30분 이상 실행 중입니다.": "Running for over 30 minutes.",
  "설정과 다른 모델입니다: 실제 {0}, 설정 {1}": "Model differs from settings: running {0}, set to {1}", "{0}({1})의 {2} 작업 보고를 확인해 주세요.": "Check the report from {0} ({1}) for {2}.", "{0}{1} 검토 결과가 {2}입니다. 처리하고 닫으세요.": "{0}{1} review result: {2}. Deal with it and close it.", "{0}({1})의 ": "{0} ({1}): ",
  "지금은 {0}로 실행 중": "Now running on {0}", "지금은 {0} 모델로 실행 중": "Now running model {0}", "기본": "default", "지금은 생각 깊이 {0}(으)로 실행 중": "Now running with effort {0}",
  // 사무실
  "작업 현황": "Tasks", "외 {0}개": "+{0} more", "Git 저장소가 아니거나 정보를 읽지 못했습니다.": "Not a Git repository, or it could not be read.", "원격 없음": "no remote", "변경 없음": "No changes",
  "팀원 현황 (좁은 화면)": "Team (narrow view)", "PM 전용 사무실": "PM office", "Git 작업실": "Git room", "서버·인프라실": "Server room", "개발실": "Dev room",
  "토토": "Toto", "봇 이름": "Bot name", "봇 이름 수정 (Enter 저장 · Esc 취소)": "Rename bot (Enter to save · Esc to cancel)", "취소": "Cancel", "저장": "Save",
  "데이터를 불러오지 못했습니다.": "Could not load data.", "Herdr Core가 실행되고 에이전트가 연결되면 사무실이 표시됩니다.": "The office appears when Herdr Core is running and an agent is connected.",
  "새 프로젝트라면 위의 개발 화면에서 터미널을 열고 node .hc/up.mjs pm 을 실행하세요. 이미 팀이 있으면 왼쪽에서 그 Workspace를 고르세요.": "New project? Open a terminal in Workspace above and run node .hc/up.mjs pm. If you already have a team, pick its space on the left.",
  "Herdr Core에 연결할 수 없습니다. 복구되면 자동으로 다시 그립니다(터미널·에이전트 세션은 그대로 유지).": "Cannot reach Herdr Core. This view returns by itself once it is back (terminals and agents keep running).", "Herdr Core 연결을 기다리는 중": "Waiting for Herdr Core", "이 Workspace에는 아직 에이전트가 없습니다.": "No agents in this space yet.",
  // 오른쪽 패널
  "확인 필요 ({0})": "Needs attention ({0})", "입력(캐시 포함)": "Input (with cache)", "그중 캐시": "Cached", "출력": "Output", "컨텍스트": "Context", "계정": "Account", " · {0} 뒤 초기화": " · resets in {0}", " · 초기화 시각 지남": " · reset time passed", "{0} 한도": "{0} limit", "{0}% 사용{1}": "{0}% used{1}",
  "마지막 응답의 토큰 수입니다. 누적값이나 청구액이 아닙니다.": "Tokens for the last reply only, not a total or a bill.", "최근 사용량": "Recent usage", "전체": "All", "전용 프롬프트 파일": "Role prompt file", "접기": "Close", "열람": "Open",
  "프롬프트 파일을 읽는 중…": "Reading the prompt file…", "프로젝트 경로가 연결되면 프롬프트 본문을 표시합니다.": "The prompt appears once a project is connected.", "읽기 실패": "Could not read", "{0}줄 · {1}자{2}": "{0} lines · {1} characters{2}", " (앞 80줄 미리보기)": " (first 80 lines)",
  "모델": "Model", "이 상태로": "In this state", "AI 엔진": "AI", "설정 모델": "Model setting", "기본값": "Default", "실행 시간": "Running for", "마지막 활동": "Last activity", "현재 작업 · {0}": "Current task · {0}", "범위: {0}": "Files: {0}", "없음": "none", "에이전트 메시지": "Agent message", "마지막 보고 요약": "Last report",
  "터미널 열기": "Open terminal", "터미널 없음 (자리 비움)": "No terminal (away)", "선택한 팀원": "Selected member", "최근 메시지": "Recent messages", "에이전트가 실행되면 팀원 상세와 작업 현황이 표시됩니다.": "Member details and tasks appear once an agent is running.", "간단히 보기": "Show less", "자세히 보기": "Show more",
  // Git
  "작업 트리 미커밋 변경 ({0}개)": "Uncommitted changes ({0})", " · 앞 {0}개만 표시": " · showing the first {0}", "브랜치: {0}{1} · 파일을 클릭하면 아래에 변경 사항이 펼쳐집니다": "Branch: {0}{1} · click a file to see its changes", "변경 파일 목록": "Changed files", "변경된 파일이 없습니다.": "No changed files.", "변경 사항을 불러오는 중...": "Loading changes...", "표시할 텍스트 변경 사항이 없습니다.": "No text changes to show.",
  "왼쪽에서 커밋을 선택하세요.": "Pick a commit on the left.", "(제목 없음)": "(no subject)", "부모: {0}": "Parent: {0}", "커밋 상세를 불러오는 중...": "Loading commit...", "변경 파일 통계": "File statistics", "Diff 미리보기{0}": "Diff preview{0}", " (앞 120줄)": " (first 120 lines)", "Git 저장소 정보가 없습니다.": "No Git repository.",
  "Git이 초기화된 프로젝트에서 작업 현황을 불러오면 커밋 히스토리가 표시됩니다.": "Commit history appears for projects that use Git.", "미커밋 {0}개 · 최근 커밋 {1}개": "{0} uncommitted · last {1} commits", "작업 트리 깨끗함 · 최근 커밋 {0}개": "Working tree clean · last {0} commits", "새로고침": "Refresh", "작업 중 변경 ({0}개)": "Work in progress ({0})",
  "수정 {0} · 추가 {1} · 삭제 {2} · 미추적 {3}": "Edit {0} · Add {1} · Delete {2} · New {3}", "커밋 기록이 없습니다.": "No commits yet.", "커밋 상세를 읽지 못했습니다 (종료 코드 {0}).": "Could not read the commit (exit code {0}).", "git show 실행 실패: {0}": "git show failed: {0}", "git diff 실행 실패 (종료 코드 {0}).": "git diff failed (exit code {0}).",
  "새 파일 내용을 읽을 수 없습니다(폴더이거나 바이너리일 수 있음).": "Could not read the new file (it may be a folder or binary).", "새 파일 미리보기{0}": "New file preview{0}", " (앞 120줄 / 전체 {0}줄)": " (first 120 of {0} lines)", " ({0}줄)": " ({0} lines)", "변경 내용 (앞 120줄 / 전체 {0}줄)": "Changes (first 120 of {0} lines)", "변경 사항 읽기 실패: {0}": "Could not read changes: {0}",
  // 한도
  "5시간": "5 hours", "주간": "Weekly", "읽지 못함": "Could not read", "읽는 중": "Loading", "읽는 중…": "Loading…", "읽는 중입니다.": "Loading.", "AI별 사용 한도. 누르면 설정을 엽니다": "Usage limits per AI. Click to open Settings", "{0} 모델": "{0} model", "{0}% 사용": "{0}% used", "아직 쓰지 않음": "Not used yet", "{0} 뒤 초기화": "Resets in {0}", "초기화됨 · 새로 읽으세요": "Reset · refresh to update", "{0} 모델 · 쓰지 않음(0% 사용)": "{0} model · unused (0% used)",
  "응답 없음": "No answer", "CLI가 없습니다": "CLI not installed", "한도 정보가 없습니다(로그인·요금제 확인)": "No limit data (check login and plan)", "한도를 읽지 못했습니다: {0}": "Could not read limits: {0}",
  // 설정
  "언어 · Language": "Language · 언어", "화면": "Screen", "에이전트 답변": "Agent replies", "화면 언어는 이 컴퓨터에만 저장됩니다. 답변 언어는 이 프로젝트의 .hc/team.json 에 저장되고 다음 지시부터 쓰입니다.": "Screen language is saved on this computer only. Reply language is saved in this project's .hc/team.json and applies from the next task.",
  "이 프로젝트의 팀 템플릿이 옛 버전이라 답변 언어를 바꿀 수 없습니다. init.mjs --update 로 갱신하세요.": "This project uses an older team template, so its reply language cannot be changed. Update it with init.mjs --update.",
  "이 프로젝트에는 .hc 폴더가 없습니다. 템플릿의 init.mjs로 먼저 배치하세요.": "This project has no .hc folder. Add the template with init.mjs first.", "프로젝트를 읽는 중입니다.": "Loading the project.", ".hc/team.json 을 직접 고치면 다시 표시됩니다.": "Fix .hc/team.json by hand and this page returns.", "다시 읽기": "Try again", "고를 수 있는 AI와 모델을 읽는 중입니다.": "Loading available AIs and models.",
  "역할": "Role", "생각 깊이": "Effort", "사용": "On", "기본 모델": "Default model", " (최신)": " (latest)", "CLI 설정 따름": "CLI setting", "직접 입력": "custom", "직접 입력…": "Enter a model…", "사용을 껐지만 아직 실행 중": "Turned off but still running", "{0}. {1} 바뀝니다.{2}": "{0}. {1} to change it.{2}", "PM은 직접 닫고 다시 열어야": "Close and reopen the PM yourself",
  "PM에게 \"인수인계 기록 남겨 줘\"라고 하세요. 닫으면 지금 대화는 새 PM에게 이어지지 않습니다.": "Ask the PM to write a handover note. The new PM does not get the current conversation.",
  "위의 적용을 누르세요. 설정을 커밋해야 PM을 다시 열 수 있습니다.": "Press Apply above. The settings must be committed before the PM can start again.",
  "같은 터미널에서 PM을 끝내고 node .hc/up.mjs pm 을 실행하세요. 다른 터미널에서 열면 지금 팀원이 이어지지 않습니다.": "In the same terminal, quit the PM and run node .hc/up.mjs pm. In another terminal, the current members are not carried over.", "적용을 누르면": "Press Apply",
  " 봇 안에서 직접 바꾼 모델이면 그 봇을 닫고 다시 띄우세요.": " If you changed the model inside the bot, close and restart that bot.", "실행 중 · {0}": "Running · {0}", "최대 {0}% 사용": "up to {0}% used", "{0} 생각 깊이": "{0} effort", "항상": "Always", "사용 중": "on", "꺼짐": "off", "모델 이름": "Model name", "저장 중…": "Saving…", "닫기": "Close",
  "사용 한도": "Usage limits", "{0} 전 확인": "checked {0} ago", "새로 읽기": "Refresh", "{0} 팀 구성": "{0} team", "프로젝트": "Project", "적용하는 중… 최대 몇 분 걸립니다": "Applying… this can take a few minutes", "아직 적용하지 않은 변경이 있습니다": "You have changes to apply", "적용": "Apply",
  "적용을 누르면 .hc/team.json 만 지금 브랜치에 커밋하고, 설정이 바뀐 봇만 닫았다가 새로 띄웁니다(그 봇의 대화는 사라집니다). 작업 중인 봇은 그대로 둡니다.": "Apply commits only .hc/team.json to the current branch and restarts only the bots whose settings changed (their conversations are lost). Busy bots are left alone.",
  "설정 파일이 없어 기본값을 보여 줍니다. 하나를 바꾸면 .hc/team.json 을 만듭니다.": "No settings file yet, so defaults are shown. Changing one creates .hc/team.json.", "운영 방식": "How the team works", "다음 지시부터 적용됩니다. 병렬과 독립 검토는 지침이며 도구가 강제하지 않습니다.": "Applies from the next task. Parallel work and independent review are guidance, not enforced.",
  "개발자": "Developer", "역할 추가": "Add a role", "역할 이름": "Role name", "역할 이름 (비우면 기본 이름)": "Role name (empty = default)", "{0} 이름 바꾸기": "Rename {0}", "{0} 역할 빼기": "Remove {0}",
  "새 봇은 PM이 .hc/up.sh(Windows .hc\\up.ps1)를 실행할 때 뜹니다. 함께 일할 수는 아래 동시 위임에서 정합니다.": "The PM starts new bots with .hc/up.sh (Windows .hc\\up.ps1). Set how many work together under At once below.",
  "이 프로젝트의 팀 템플릿이 옛 버전이라 역할을 추가하거나 이름을 바꿀 수 없습니다. init.mjs --update 로 갱신하세요.": "This project has an older team template, so roles cannot be added or renamed. Update it with init.mjs --update.",
  "작업 방식": "Mode", "단독": "Solo", "자동": "Auto", "병렬": "Parallel", "동시 위임": "At once", "검증 수준": "Checks", "작업별": "Per task", "빠른": "Quick", "독립 검토": "Review", "선택": "Optional", "필수(지침)": "Required (guidance)",
  "사용자가 여는 터미널. Herdr 앱 터미널에서 node .hc/up.mjs pm으로 시작하면 이 설정으로 열립니다.": "The terminal you open. Start it with node .hc/up.mjs pm in a Herdr terminal to use these settings.", "구현한 AI와 다른 AI를 고르면 더 독립적으로 검토합니다.": "Pick a different AI from the engineers for a more independent review.", "꺼 두어도 이미지가 필요할 때 PM이 띄웁니다.": "Even when off, the PM starts it when images are needed.",
  "저장 실패(종료 코드 {0})": "Could not save (exit code {0})", "저장하지 못했습니다: {0}": "Could not save: {0}", "적용하지 못했습니다: {0}": "Could not apply: {0}", "종료 코드 {0}": "exit code {0}", "AI·모델 목록을 읽지 못했습니다: {0}": "Could not read the AI and model list: {0}", "모델 ID (비우면 CLI 기본값)": "Model ID (empty = CLI default)",
  // 그 밖의 오류(main.js)
  "roles·fallback의 key·color·zone이 필요합니다": "roles and fallback need key, color and zone", "agent-hq: roles.json 읽기 실패, 기본 역할 사용: {0}": "agent-hq: could not read roles.json, using defaults: {0}", "작업 현황 출력을 해석하지 못했습니다(feed.mjs 종료 코드 {0})": "Could not read the task feed (feed.mjs exit code {0})",
  "작업 현황 읽기가 30초 안에 끝나지 않았습니다(git이 느릴 수 있음)": "Reading tasks took over 30 seconds (Git may be slow)", "node를 실행하지 못해 작업 현황을 읽지 못했습니다: {0}": "Could not run node to read tasks: {0}", "프롬프트 파일을 읽지 못했습니다 ({0}): {1}": "Could not read the prompt file ({0}): {1}", "Agent HQ 모델 오류: {0}": "Agent HQ model error: {0}", "Agent HQ 화면 오류({0}): {1}": "Agent HQ view error ({0}): {1}",
};
