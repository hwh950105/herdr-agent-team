# Herdr Agent Team

[English](README.md) | **한국어**

[![test](https://github.com/hwh950105/herdr-agent-team/actions/workflows/test.yml/badge.svg)](https://github.com/hwh950105/herdr-agent-team/actions/workflows/test.yml)

**[Herdr](https://herdr.dev) 안에서 Claude Code·Codex·Antigravity를 하나의 개발팀으로 씁니다.** 사용자는 PM과 대화합니다. PM이 일을 나눠 옆 터미널의 개발 담당에게 맡기고, QA가 결과를 검토합니다.

![예시 데이터로 만든 30초 시연: PM이 두 작업을 맡기고, 한 명은 승인을 기다리고, 둘 다 보고한 뒤 QA가 통과시킨다](docs/images/demo.ko.gif)

*Herdr 앱에서 골라 쓰는 관제실 Agent HQ입니다. 캐릭터는 에이전트의 실제 상태에 따라 움직입니다. 예시 데이터로 만든 30초 시연입니다.*

> **초기 버전([v0.1.0](CHANGELOG.ko.md))입니다.** 명령과 설정이 바뀔 수 있습니다. 실제 프로젝트에 쓰기 전에 권한 설정을 확인하세요.

## 무엇을 해 주나

- **AI가 아니라 역할로 나눕니다.** PM, 풀스택 2명, QA, 필요할 때 쓰는 아트가 있습니다. 역할마다 AI·모델·생각 깊이를 고릅니다.
- **서로의 파일을 건드리지 않게 합니다.** 작업마다 고칠 파일을 예약합니다. 겹치는 작업은 거부하고, 범위 밖의 변경은 알려 줍니다.
- **"완료"에는 증거가 필요합니다.** `.hc/harness.json`에 검사 명령을 적어 두면, 코드 작업은 그 검사를 통과해야 닫을 수 있습니다. 검사 명령이 없거나 PM이 직접 확인해 닫은 작업은 그렇게 표시합니다.
- **기본 권한이 좁습니다.** Codex와 Antigravity는 샌드박스에서 돌고, Claude 팀원은 push·삭제·권한 파일 수정이 금지됩니다. 다만 완전한 보안 경계는 아닙니다.
- **파일만 추가합니다.** 프로젝트에 `.hc/` 폴더가 생기고 Node 18+만 있으면 됩니다. 설치할 패키지가 없습니다. macOS와 Windows를 지원합니다.

```
사용자 ──▶ PM ──┬─ 지시 ─▶ 풀스택 1 ──┐
                ├─ 지시 ─▶ 풀스택 2 ──┼─ 보고 ─▶ PM이 파일과 검사 결과 확인 ─▶ 사용자
                └─ 지시 ─▶ QA (검토) ─┘
```

## 설치

[Herdr 앱](https://herdr.dev), Git, Node 18+가 필요합니다. 기본 팀을 쓰려면 [Claude Code](https://code.claude.com/docs/en/setup)와 [Codex CLI](https://developers.openai.com/codex/cli/)도 설치하고 로그인해 둡니다. [다른 AI로 바꿔도](#팀-바꾸기) 됩니다.

**1. 템플릿 받기** (컴퓨터마다 한 번)

```bash
git clone https://github.com/hwh950105/herdr-agent-team.git ~/herdr-agent-team
```

**2. 프로젝트에 설치하기** (새 폴더든 기존 프로젝트든). **Herdr 앱 안의 터미널**에서 실행합니다.

```bash
node ~/herdr-agent-team/init.mjs ~/work/my-app
```

하나씩 물어봅니다.

1. **언어:** 한국어(기본)나 영어. 에이전트 답변과 보고, 명령 출력에 쓰입니다.
2. **적용할까요?** 바뀔 내용을 먼저 보여 줍니다. 이미 있는 파일은 덮어쓰지 않고, `AGENTS.md`·`CLAUDE.md`·`.gitignore`에는 필요한 줄만 덧붙입니다.
3. **없는 AI:** 설치하지 않은 AI를 쓰는 역할이 있으면 설치된 AI로 바꿀지 묻습니다.
4. **커밋:** 팀 파일만 커밋합니다. 팀 파일에 커밋하지 않은 변경이 있으면 팀이 뜨지 않습니다.
5. **PM 시작:** 그 터미널에서 바로 시작합니다.

건너뛴 단계가 있으면 남은 할 일을 알려 줍니다. PM을 나중에 시작하려면 앱 안에서 프로젝트 폴더로 가 `node .hc/up.mjs pm`을 실행합니다. 자동으로 찾은 검사 명령은 `.hc/harness.json`에 있으니 맞는지 확인하세요.

Windows PowerShell에서는 `~/herdr-agent-team` 대신 `$HOME\herdr-agent-team`으로 씁니다. 잘 안 되면 [설치 안내](docs/setup.ko.md)를 보세요.

## 첫 작업

PM에게 평소 말투로 말하면 됩니다.

1. *"프로젝트를 읽고 `.hc/prompts/project.md`를 채워서 커밋해 줘."*
2. *"에이전트 팀 띄워 줘."* 처음에는 폴더 신뢰나 권한을 묻는 창에서 멈추는 것이 정상입니다. 그 터미널에서 직접 고른 뒤 다시 말하세요.
3. *"풀스택 1에게 상태 확인 API와 시험을 만들게 하고, QA에게 검토시켜 줘."*

작은 일은 PM이 혼자 하고, 나눌 수 있는 일은 팀원에게 맡깁니다.

## 팀 바꾸기

| 역할 | 기본 | 고를 수 있는 AI |
|---|---|---|
| PM | Claude | Claude·Codex·Antigravity |
| 풀스택 1 | Codex | 〃 |
| 풀스택 2 | Claude | 〃 |
| QA | Claude | 〃 (구현한 AI와 다르면 더 좋음) |
| 아트 | 꺼짐 | Codex·Antigravity |

```bash
.hc/task.sh team                               # 지금 설정 보기
.hc/task.sh team set roles.dev2.ai agy         # AI 바꾸기: claude, codex, agy(Antigravity)
.hc/task.sh team set roles.dev2.effort high    # 생각 깊이
.hc/task.sh team set roles.qa.on false         # 역할 끄기
.hc/task.sh team set roles.dev3.prompt dev     # 역할 추가: dev, qa, art 또는 .hc/prompts/ 의 파일 이름
.hc/task.sh team set roles.dev3.label 프론트엔드  # 이름 바꾸기
.hc/task.sh team set workers 3                 # 동시에 맡길 수(0~8)
```

Windows에서는 `powershell -NoProfile -ExecutionPolicy Bypass -File .hc\task.ps1 team`으로 씁니다. 바꾼 뒤 커밋하고 그 에이전트의 터미널을 다시 띄우면 적용됩니다. 어느 역할에도 쓰지 않는 AI는 설치하지 않아도 됩니다.

## 관제실 Agent HQ (선택)

템플릿 폴더에서 컴퓨터마다 한 번 설치합니다.

```bash
herdr-hq/install.sh --switch                                                      # macOS
powershell -NoProfile -ExecutionPolicy Bypass -File herdr-hq\install.ps1 -Switch  # Windows
```

누가 일하는지, 승인을 기다리는지, 끝났는지와 작업·메시지·Git 기록·사용 한도를 보여 줍니다. 역할별 AI와 모델도 바꿀 수 있습니다. `ctrl-shift-l`로 다른 레이아웃으로 돌아갑니다. 자세한 내용은 [herdr-hq](herdr-hq/README.md)에 있습니다.

## 더 알아보기

- [설치 안내](docs/setup.ko.md): 단계별 설치, 첫 실행 때 뜨는 창, 업데이트, 답변 언어
- [참고 자료](docs/reference.ko.md): 파일 구성, macOS와 Windows의 차이, 권한, 시험한 범위
- [변경 기록](CHANGELOG.ko.md) · [참여 방법](CONTRIBUTING.md) · [보안 신고](SECURITY.md)

## 라이선스

[MIT](LICENSE). Herdr·Claude Code·Codex·Antigravity 등은 각자의 라이선스를 따르며 이 저장소에 들어 있지 않습니다. Agent HQ는 [Pixel HQ](https://github.com/bnhan2710/pixel-hq)(MIT)의 그림 코드를 고쳐 씁니다([고지](herdr-hq/mods/agent-hq/NOTICE.md)).
