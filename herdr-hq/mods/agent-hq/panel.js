// Agent HQ 우측 상세 패널 화면 (gpui-kit 네이티브)
import { div } from "gpui-kit";
import { Input, h_flex, v_flex } from "gpui-base";
import {
  checkBadge,
  clip,
  eventTypeLabel,
  formatAgo,
  formatCount,
  formatDuration,
  linkColor,
  modelText,
  safeId,
  stateColor,
  stateLabel,
  taskStateColor,
  taskStateLabel,
  tc,
  withAlpha,
} from "./ui-common.js";

function sectionCard(title, bodyChildren, theme) {
  const surface = tc(theme, "surface", "#15192A");
  const border = tc(theme, "border", "#28304A");
  const muted = tc(theme, "muted", "#94A3B8");
  return v_flex()
    .w_full()
    .bg(surface)
    .rounded(8)
    .border(1)
    .border_color(border)
    .p(10)
    .gap(8)
    .child(
      div()
        .text_size(11)
        .font_semibold()
        .text_color(muted)
        .child(title),
    )
    .children(bodyChildren);
}

function kvRow(label, value, theme, valueColor) {
  const muted = tc(theme, "muted", "#94A3B8");
  const fg = tc(theme, "foreground", "#E2E8F0");
  return h_flex()
    .w_full()
    .items_center()
    .justify_between()
    .gap(8)
    .child(div().flex_none().text_size(11).text_color(muted).child(label))
    .child(
      div()
        .flex_1()
        .min_w(0)
        .text_size(11)
        .text_color(valueColor ?? fg)
        .truncate()
        .child(String(value ?? "-")),
    );
}

function checkChip(task) {
  const badge = checkBadge(task);
  return badge && div()
    .flex_none()
    .px(6)
    .py(1)
    .rounded(4)
    .bg(withAlpha(badge.color, "26"))
    .text_size(10)
    .whitespace_nowrap()
    .text_color(badge.color)
    .child(badge.text);
}

function renderAlertsSection(model, { theme, onSelect }) {
  const alerts = Array.isArray(model?.alerts) ? model.alerts : [];
  if (!alerts.length) return null;
  return sectionCard(
    `확인 필요 (${alerts.length})`,
    alerts.map((alert, idx) => {
      const col = alert.level === "error" ? "#EF4444" : "#F59E0B";
      return div()
        .id(`panel-alert-${idx}`)
        .w_full()
        .p(7)
        .rounded(6)
        .bg(withAlpha(col, "1F"))
        .text_size(11)
        .text_color(col)
        .when(Boolean(alert.member), (el) =>
          el.hover((s) => s.opacity(0.85)).on_click((_e, cx) => onSelect?.(alert.member, cx)),
        )
        .child(clip(alert.text, 160));
    }),
    theme,
  );
}

function renderUsageSection(member, now, theme) {
  const muted = tc(theme, "muted", "#94A3B8");
  const { usage, limits = [] } = member;
  const window = usage?.context_window;
  const rows = [
    kvRow("입력(캐시 포함)", formatCount(usage?.input), theme),
    kvRow("그중 캐시", formatCount(usage?.cached), theme),
    kvRow("출력", formatCount(usage?.output), theme),
  ];
  if (window && usage.input != null) rows.push(kvRow("컨텍스트", `${Math.round((usage.input / window) * 100)}% / ${formatCount(window)}`, theme));
  for (const limit of limits) {
    const span = limit.window_minutes == null ? "계정" : formatDuration(limit.window_minutes * 60000);
    const reset = limit.resets_ms == null ? "" : limit.resets_ms > now ? ` · ${formatDuration(limit.resets_ms - now)} 뒤 초기화` : " · 초기화 시각 지남";
    rows.push(kvRow(`${span} 한도`, `${limit.used_percent}% 사용${reset}`, theme));
  }
  rows.push(div().text_size(10).text_color(muted).child("마지막 응답의 토큰 수입니다. 누적값이나 청구액이 아닙니다."));
  return sectionCard("최근 사용량", rows, theme);
}

function findLastReportSummary(member, tasks) {
  if (member?.task?.report?.summary) return member.task.report.summary;
  if (!member?.address || !Array.isArray(tasks)) return null;
  const hit = tasks.find(
    (t) => t.target === member.address && t.report?.summary,
  );
  return hit?.report?.summary ?? null;
}

function memberDisplayName(id, memberMap) {
  if (!id) return "전체";
  const m = memberMap.get(id);
  if (!m) return id;
  return m.name || m.role?.label || m.id;
}

function renderPromptPreview(promptPath, { theme, promptOpen, promptDetail, loadingPrompt, onTogglePrompt, onReloadPrompt }) {
  const fg = tc(theme, "foreground", "#E2E8F0");
  const muted = tc(theme, "muted", "#94A3B8");
  const raised = tc(theme, "raised", "#1D2338");
  const border = tc(theme, "border", "#28304A");
  const accent = tc(theme, "accent", "#60A5FA");

  const topRow = h_flex()
    .w_full()
    .items_center()
    .justify_between()
    .gap(6)
    .flex_wrap()
    .child(
      v_flex()
        .flex_1()
        .min_w(100)
        .gap(1)
        .child(div().text_size(10).text_color(muted).child("전용 프롬프트 파일"))
        .child(div().text_size(11).font_semibold().text_color(accent).truncate().child(promptPath)),
    )
    .child(
      h_flex()
        .flex_none()
        .items_center()
        .gap(4)
        .when(Boolean(promptOpen), (el) =>
          el.child(
            div()
              .id(safeId("panel-prompt-reload-", promptPath))
              .px(6)
              .py(2)
              .rounded(4)
              .bg("#334155")
              .text_size(10)
              .font_semibold()
              .text_color("#E2E8F0")
              .hover((s) => s.opacity(0.9))
              .on_click((_e, cx) => onReloadPrompt?.(promptPath, cx))
              .child("새로고침"),
          ),
        )
        .child(
          div()
            .id(safeId("panel-prompt-toggle-", promptPath))
            .px(7)
            .py(2)
            .rounded(4)
            .bg(promptOpen ? "#1E3A8A" : "#334155")
            .border(1)
            .border_color(promptOpen ? accent : border)
            .text_size(10)
            .font_semibold()
            .text_color("#F8FAFC")
            .hover((s) => s.opacity(0.9))
            .on_click((_e, cx) => onTogglePrompt?.(promptPath, cx))
            .child(promptOpen ? "접기" : "열람"),
        ),
    );

  const box = v_flex()
    .w_full()
    .p(8)
    .gap(6)
    .rounded(6)
    .bg(raised)
    .border(1)
    .border_color(promptOpen ? withAlpha(accent, "88") : border)
    .child(topRow);

  if (!promptOpen) return box;

  if (loadingPrompt && !promptDetail) {
    return box.child(div().text_size(10).text_color(muted).child("프롬프트 파일을 읽는 중…"));
  }
  if (!promptDetail) {
    return box.child(div().text_size(10).text_color(muted).child("프로젝트 경로가 연결되면 프롬프트 본문을 표시합니다."));
  }
  if (!promptDetail.ok) {
    return box.child(div().text_size(10).text_color("#F87171").child(promptDetail.error || "읽기 실패"));
  }

  const lines = Array.isArray(promptDetail.lines) ? promptDetail.lines.slice(0, 80) : [];
  const truncated = (promptDetail.lineCount ?? 0) > lines.length;

  return box
    .child(
      div()
        .text_size(10)
        .text_color(muted)
        .child(`${promptDetail.lineCount}줄 · ${promptDetail.charCount}자${truncated ? " (앞 80줄 미리보기)" : ""}`),
    )
    .child(
      v_flex()
        .w_full()
        .p(6)
        .gap(2)
        .rounded(4)
        .bg("#0E1220")
        .border(1)
        .border_color("#1E293B")
        .children(
          lines.map((line) => {
            const trimmed = line.trim();
            if (!trimmed) return div().h(4);
            const isH1 = /^#\s+/.test(trimmed);
            const isH2 = /^##\s+/.test(trimmed);
            return div()
              .text_size(isH1 || isH2 ? 11 : 10)
              .when(isH1 || isH2, (el) => el.font_semibold())
              .text_color(isH1 ? "#F8FAFC" : isH2 ? "#38BDF8" : fg)
              .child(clip(line, 140));
          }),
        ),
    );
}

function renderMemberDetail(
  member,
  model,
  { theme, onOpen, promptOpen, promptDetail, loadingPrompt, onTogglePrompt, onReloadPrompt },
) {
  const fg = tc(theme, "foreground", "#E2E8F0");
  const muted = tc(theme, "muted", "#94A3B8");
  const raised = tc(theme, "raised", "#1D2338");
  const border = tc(theme, "border", "#28304A");
  const solidBg = tc(theme, "solid", "#3B82F6");
  const solidFg = tc(theme, "solid_foreground", "#FFFFFF");

  const stCol = stateColor(member.state, theme);
  const roleCol = member.role?.color ?? "#94A3B8";
  const now = model?.now ?? Date.now();
  const sinceDur =
    member.since_ms != null ? formatDuration(now - member.since_ms) : "-";
  const gitBranch = model?.git
    ? `${model.git.branch}${model.git.worktree ? " (worktree)" : ""}`
    : "-";
  const lastReport = findLastReportSummary(member, model?.tasks);

  const header = h_flex()
    .w_full()
    .items_center()
    .justify_between()
    .gap(8)
    .flex_wrap()
    .child(
      h_flex()
        .flex_1()
        .min_w(100)
        .items_center()
        .gap(8)
        .child(div().w(10).h(10).rounded(5).bg(roleCol).flex_none())
        .child(
          v_flex()
            .flex_1()
            .min_w(0)
            .child(
              div()
                .text_size(13)
                .font_bold()
                .text_color(fg)
                .truncate()
                .child(member.name || member.role?.agent || member.id),
            )
            .child(
              div()
                .text_size(11)
                .text_color(muted)
                .truncate()
                .child(member.role?.label ?? "-"),
            ),
        ),
    )
    .child(
      h_flex()
        .flex_none()
        .px(8)
        .py(3)
        .gap(5)
        .items_center()
        .rounded(4)
        .bg(withAlpha(stCol, "26"))
        .border(1)
        .border_color(withAlpha(stCol, "88"))
        .child(div().w(6).h(6).rounded(3).bg(stCol))
        .child(
          div()
            .text_size(member.state === "BLOCKED" ? 22 : 11)
            .whitespace_nowrap()
            .font_semibold()
            .text_color(stCol)
            .child(stateLabel(member.state)),
        ),
    );

  const metaBox = v_flex()
    .w_full()
    .gap(4)
    .child(kvRow("역할", member.role?.label ?? "-", theme))
    .child(kvRow("상태", stateLabel(member.state), theme, stCol))
    .child(kvRow("AI 엔진", member.program || member.app || "-", theme))
    .child(kvRow("모델", modelText(member.model), theme, member.model?.mismatch ? "#F59E0B" : undefined))
    .when(Boolean(member.model?.configured), (el) => el.child(kvRow("설정 모델", member.model.configured, theme)))
    .child(kvRow("프로젝트", model?.project?.name ?? "-", theme))
    .child(kvRow("브랜치·worktree", gitBranch, theme))
    .child(kvRow("실행 시간", formatDuration(member.uptime_ms), theme))
    .child(kvRow("상태 유지 시간", sinceDur, theme))
    .child(kvRow("마지막 활동", member.activity_ms == null ? "미확인" : formatAgo(now, member.activity_ms), theme));

  const children = [header, metaBox];

  // 에이전트 전용 프롬프트 파일 카드
  if (member.role?.prompt) {
    children.push(
      renderPromptPreview(member.role.prompt, {
        theme,
        promptOpen,
        promptDetail,
        loadingPrompt,
        onTogglePrompt,
        onReloadPrompt,
      }),
    );
  }

  // 현재 작업
  if (member.task) {
    const tk = member.task;
    const tkCol = taskStateColor(tk.state, theme);
    children.push(
      v_flex()
        .w_full()
        .p(8)
        .gap(4)
        .rounded(6)
        .bg(raised)
        .border(1)
        .border_color(border)
        .child(
          h_flex()
            .w_full()
            .items_center()
            .justify_between()
            .gap(6)
            .flex_wrap()
            .child(
              div()
                .flex_1()
                .min_w(100)
                .text_size(11)
                .font_semibold()
                .text_color(fg)
                .truncate()
                .child(`현재 작업 · ${tk.id}`),
            )
            .children([checkChip(tk)].filter(Boolean))
            .child(
              div()
                .flex_none()
                .px(tk.state === "blocked" ? 12 : 6)
                .py(tk.state === "blocked" ? 3 : 1)
                .rounded(4)
                .bg(withAlpha(tkCol, "26"))
                .text_size(tk.state === "blocked" ? 22 : 10)
                .whitespace_nowrap()
                .font_semibold()
                .text_color(tkCol)
                .child(taskStateLabel(tk.state)),
            ),
        )
        .child(
          div()
            .text_size(11)
            .text_color(fg)
            .child(clip(tk.goal || "-", 160)),
        )
        .child(
          div()
            .text_size(10)
            .text_color(muted)
            .child(`범위: ${clip(tk.scope || "없음", 120)}`),
        ),
    );
  }

  // 에이전트 메시지
  if (member.msg) {
    children.push(
      v_flex()
        .w_full()
        .p(8)
        .gap(2)
        .rounded(6)
        .bg(raised)
        .child(div().text_size(10).text_color(muted).child("에이전트 메시지"))
        .child(div().text_size(11).text_color(fg).child(clip(member.msg, 160))),
    );
  }

  // 마지막 보고 요약
  if (lastReport) {
    children.push(
      v_flex()
        .w_full()
        .p(8)
        .gap(2)
        .rounded(6)
        .bg(raised)
        .child(div().text_size(10).text_color(muted).child("마지막 보고 요약"))
        .child(div().text_size(11).text_color(fg).child(clip(lastReport, 200))),
    );
  }

  // 터미널 열기 버튼
  const canOpen = Boolean(member.address);
  children.push(
    h_flex()
      .id(safeId("panel-open-", member.id))
      .w_full()
      .h(30)
      .items_center()
      .justify_center()
      .rounded(6)
      .bg(canOpen ? solidBg : raised)
      .text_size(12)
      .font_semibold()
      .text_color(canOpen ? solidFg : muted)
      .when(!canOpen, (el) => el.opacity(0.5))
      .when(canOpen, (el) =>
        el
          .hover((s) => s.opacity(0.9))
          .on_click((_e, cx) => onOpen?.(member.id, cx)),
      )
      .child(canOpen ? "터미널 열기" : "터미널 없음 (자리 비움)"),
  );

  return sectionCard("선택한 팀원 상세", children, theme);
}

const TEAM_CHOICES = [
  ["mode", "작업 방식", [["solo", "단독"], ["auto", "자동"], ["parallel", "병렬"]]],
  ["workers", "동시 위임", [[0, "0"], [1, "1"], [2, "2"]]],
  ["verification", "검증 수준", [["adaptive", "작업별"], ["quick", "빠른"], ["full", "전체"]]],
  ["review", "독립 검토", [[false, "선택"], [true, "필수"]]],
];
const TEAM_AGENTS = [
  ["codex", "Codex", [["on", "사용"], ["agy", "끔 · Antigravity가 대신"], ["claude", "끔 · Claude가 대신"]]],
  ["agy", "Antigravity", [["on", "사용"], ["codex", "끔 · Codex가 대신"], ["claude", "끔 · Claude가 대신"]]],
  ["qa", "QA", [["on", "사용"], ["codex", "끔 · Codex가 대신"], ["claude", "끔 · Claude가 대신"]]],
];
const TEAM_MODELS = [["codex", "Codex 모델"], ["agy", "Antigravity 모델"], ["qa", "QA 모델"]];

function smallButton(id, text, { theme, active = false, disabled = false, onClick }) {
  const accent = tc(theme, "accent", "#60A5FA");
  return div()
    .id(id)
    .flex_none()
    .px(7)
    .py(2)
    .rounded(4)
    .bg(active ? withAlpha(accent, "2E") : tc(theme, "raised", "#1D2338"))
    .border(1)
    .border_color(active ? accent : tc(theme, "border", "#28304A"))
    .text_size(10)
    .font_semibold()
    .text_color(active ? tc(theme, "foreground", "#E2E8F0") : tc(theme, "muted", "#94A3B8"))
    .when(disabled, (el) => el.opacity(0.5))
    .when(!disabled && !active, (el) => el.hover((s) => s.opacity(0.85)).on_click((_e, cx) => onClick?.(cx)))
    .child(text);
}

function renderTeamSection(model, { theme, teamEdit, onSetTeam, onEditModel, onSaveModel, onCancelModel, onToggleTeam }) {
  const { team } = model;
  if (!team) return null; // .hc가 없는 프로젝트이거나 아직 읽는 중
  const muted = tc(theme, "muted", "#94A3B8");
  const note = (text, color = muted) => div().text_size(10).text_color(color).child(text);
  if (team.error) return sectionCard("운영 설정", [note(team.error, "#EF4444"), note(".hc/team.json 을 직접 고치면 다시 표시됩니다.")], theme);

  const { settings } = team;
  const saving = Boolean(teamEdit?.saving);
  const row = (label, controls) => h_flex()
    .w_full()
    .items_center()
    .justify_between()
    .gap(6)
    .flex_wrap()
    .child(div().flex_none().text_size(11).text_color(muted).child(label))
    .child(h_flex().gap(4).items_center().children(controls));

  const off = TEAM_AGENTS.filter(([role]) => (settings?.agents?.[role] ?? "on") !== "on").map(([, label]) => label);
  const summary = settings
    ? TEAM_CHOICES.map(([key, label, choices]) => `${label} ${choices.find(([value]) => value === settings[key])[1]}`).concat(off.length ? `꺼짐 ${off.join(", ")}` : []).join(" · ")
    : "설정 파일 없음 · 위임 제한 없음";
  const commitNote = team.uncommitted
    ? [note("커밋 필요: .hc/team.json 을 커밋하기 전에는 기동 스크립트가 터미널을 띄우지 않습니다.", "#F59E0B")]
    : [];
  const head = h_flex()
    .w_full()
    .items_center()
    .justify_between()
    .gap(6)
    .child(div().flex_1().min_w(0).text_size(11).text_color(tc(theme, "foreground", "#E2E8F0")).child(summary))
    .child(smallButton("team-toggle", teamEdit?.open ? "접기" : "변경", { theme, onClick: (cx) => onToggleTeam?.(cx) }));
  if (!teamEdit?.open) return sectionCard("운영 설정", [head, ...commitNote], theme);

  const choiceRow = (key, label, choices, current) => row(label, choices.map(([value, text]) =>
    smallButton(`team-${key}-${value}`, text, {
      theme,
      active: current === value,
      disabled: saving,
      onClick: (cx) => onSetTeam?.(key, value, cx),
    })));
  const rows = TEAM_CHOICES.map(([key, label, choices]) => choiceRow(key, label, choices, settings?.[key]));
  for (const [role, label, choices] of TEAM_AGENTS) rows.push(choiceRow(`agents.${role}`, label, choices, settings ? settings.agents?.[role] ?? "on" : null));
  for (const [role, label] of TEAM_MODELS) {
    const current = settings?.models[role] ?? null;
    if (teamEdit?.editing !== role) {
      rows.push(row(label, [
        div().max_w(150).text_size(11).truncate().text_color(tc(theme, "foreground", "#E2E8F0")).child(current ?? "CLI 기본값"),
        smallButton(`team-model-${role}`, "변경", { theme, disabled: saving, onClick: (cx) => onEditModel?.(role, current, cx) }),
      ]));
      continue;
    }
    rows.push(v_flex()
      .id(`team-model-editor-${role}`)
      .w_full()
      .gap(5)
      .on_key_down((ev, cx) => {
        if (["escape", "esc"].includes(String(ev?.key ?? "").toLowerCase())) onCancelModel?.(cx);
      })
      .child(note(`${label} (Enter 저장 · Esc 취소 · 비우면 CLI 기본값)`))
      .child(
        Input.new(teamEdit.input)
          .w_full()
          .h(26)
          .px(6)
          .py(2)
          .rounded(4)
          .bg("#1E293B")
          .border(1)
          .border_color("#38BDF8")
          .text_size(11)
          .text_color("#F8FAFC"),
      )
      .child(h_flex().gap(4).justify_end()
        .child(smallButton("team-model-cancel", "취소", { theme, onClick: (cx) => onCancelModel?.(cx) }))
        .child(smallButton("team-model-save", saving ? "저장 중…" : "저장", { theme, disabled: saving, onClick: (cx) => onSaveModel?.(cx) }))));
  }
  if (teamEdit?.error) rows.push(note(teamEdit.error, "#EF4444"));
  if (!settings) rows.push(note("설정 파일이 없어 위임을 제한하지 않습니다. 하나를 고르면 나머지는 기본값으로 .hc/team.json 을 만듭니다."));
  rows.push(...commitNote);
  rows.push(note("방식·위임 수·검증 수준·에이전트 끄기는 다음 지시부터, 모델과 다시 켜기는 다음 기동부터 적용됩니다. 병렬과 독립 검토는 지침이며 도구가 강제하지 않습니다."));
  return sectionCard("운영 설정", [head, ...rows], theme);
}

function renderTasksSection(model, memberMap, { theme, onSelect }) {
  const fg = tc(theme, "foreground", "#E2E8F0");
  const muted = tc(theme, "muted", "#94A3B8");
  const raised = tc(theme, "raised", "#1D2338");
  const hoverBg = tc(theme, "hover", "#252D48");
  const tasks = Array.isArray(model?.tasks) ? model.tasks.slice(0, 10) : [];

  if (tasks.length === 0) {
    return sectionCard(
      "작업 현황",
      [div().text_size(11).text_color(muted).child("기록된 작업이 없습니다.")],
      theme,
    );
  }

  const rows = tasks.map((tk, idx) => {
    const col = taskStateColor(tk.state, theme);
    const targetMember = tk.target ? memberMap.get(tk.target) : null;
    const targetName = targetMember
      ? targetMember.name || targetMember.role?.label || targetMember.id
      : tk.target || "-";

    return v_flex()
      .w_full()
      .p(7)
      .gap(4)
      .rounded(6)
      .bg(raised)
      .child(
        h_flex()
          .w_full()
          .items_center()
          .justify_between()
          .gap(6)
          .flex_wrap()
          .child(
            h_flex()
              .flex_1()
              .min_w(100)
              .items_center()
              .gap(6)
              .child(
                div()
                  .flex_none()
                  .text_size(11)
                  .font_semibold()
                  .text_color(fg)
                  .child(tk.id || `#${idx + 1}`),
              )
              .child(
                div()
                  .id(safeId(`panel-task-target-${idx}-`, tk.target || "none"))
                  .px(4)
                  .py(1)
                  .rounded(3)
                  .text_size(10)
                  .text_color(targetMember ? tc(theme, "accent", "#60A5FA") : muted)
                  .truncate()
                  .when(Boolean(targetMember), (el) =>
                    el
                      .hover((s) => s.bg(hoverBg))
                      .on_click((_e, cx) => onSelect?.(targetMember.id, cx)),
                  )
                  .child(targetName),
              ),
          )
          .children([checkChip(tk)].filter(Boolean))
          .child(
            div()
              .flex_none()
              .px(tk.state === "blocked" ? 12 : 6)
              .py(tk.state === "blocked" ? 3 : 1)
              .rounded(4)
              .bg(withAlpha(col, "26"))
              .text_size(tk.state === "blocked" ? 22 : 10)
                .whitespace_nowrap()
              .font_semibold()
              .text_color(col)
              .child(taskStateLabel(tk.state)),
          ),
      )
      .child(
        div()
          .text_size(11)
          .text_color(muted)
          .child(clip(tk.goal || "-", 120)),
      );
  });

  return sectionCard(`작업 현황 (${tasks.length})`, rows, theme);
}

function renderEventsSection(model, memberMap, { theme, onSelect }) {
  const fg = tc(theme, "foreground", "#E2E8F0");
  const muted = tc(theme, "muted", "#94A3B8");
  const accent = tc(theme, "accent", "#60A5FA");
  const raised = tc(theme, "raised", "#1D2338");
  const hoverBg = tc(theme, "hover", "#252D48");
  const events = Array.isArray(model?.events) ? model.events.slice(0, 12) : [];
  const now = model?.now ?? Date.now();

  if (events.length === 0) {
    return sectionCard(
      "최근 메시지",
      [div().text_size(11).text_color(muted).child("최근 메시지가 없습니다.")],
      theme,
    );
  }

  const rows = events.map((ev, idx) => {
    const col = linkColor(ev.type, ev.status);
    const fromMember = ev.from ? memberMap.get(ev.from) : null;
    const toMember = ev.to ? memberMap.get(ev.to) : null;
    const fromLabel = memberDisplayName(ev.from, memberMap);
    const toLabel = memberDisplayName(ev.to, memberMap);
    const ago = formatAgo(now, ev.ms);

    return v_flex()
      .w_full()
      .p(7)
      .gap(3)
      .rounded(6)
      .bg(raised)
      .child(
        h_flex()
          .w_full()
          .items_center()
          .gap(4)
          .flex_wrap()
          .child(
            div()
              .id(safeId(`panel-ev-from-${idx}-`, ev.from || "none"))
              .px(3)
              .py(1)
              .rounded(3)
              .text_size(10)
              .font_semibold()
              .text_color(fromMember ? accent : fg)
              .when(Boolean(fromMember), (el) =>
                el
                  .hover((s) => s.bg(hoverBg))
                  .on_click((_e, cx) => onSelect?.(fromMember.id, cx)),
              )
              .child(fromLabel),
          )
          .child(div().text_size(10).text_color(muted).child("→"))
          .child(
            div()
              .id(safeId(`panel-ev-to-${idx}-`, ev.to || "all"))
              .px(3)
              .py(1)
              .rounded(3)
              .text_size(10)
              .font_semibold()
              .text_color(toMember ? accent : fg)
              .when(Boolean(toMember), (el) =>
                el
                  .hover((s) => s.bg(hoverBg))
                  .on_click((_e, cx) => onSelect?.(toMember.id, cx)),
              )
              .child(toLabel),
          )
          .child(div().text_size(10).text_color(muted).child("·"))
          .child(
            div()
              .px(5)
              .py(1)
              .rounded(3)
              .bg(withAlpha(col, "26"))
              .text_size(10)
              .font_semibold()
              .text_color(col)
              .child(eventTypeLabel(ev.type)),
          )
          .child(div().text_size(10).text_color(muted).child(`· ${ago}`)),
      )
      .when(Boolean(ev.text), (el) =>
        el.child(
          div()
            .text_size(11)
            .text_color(fg)
            .child(clip(ev.text, 140)),
        ),
      );
  });

  return sectionCard(`최근 메시지 (${events.length})`, rows, theme);
}

function renderGitSection(model, theme) {
  const fg = tc(theme, "foreground", "#E2E8F0");
  const muted = tc(theme, "muted", "#94A3B8");
  const raised = tc(theme, "raised", "#1D2338");
  const git = model?.git;

  if (!git) {
    return sectionCard(
      "Git 변경",
      [div().text_size(11).text_color(muted).child("Git 저장소 정보가 없습니다.")],
      theme,
    );
  }

  const ch = git.changes ?? {};
  const total =
    (ch.modified ?? 0) +
    (ch.added ?? 0) +
    (ch.deleted ?? 0) +
    (ch.untracked ?? 0) +
    (ch.conflicted ?? 0);
  const parts = [];
  if (ch.modified) parts.push(`수정 ${ch.modified}`);
  if (ch.added) parts.push(`추가 ${ch.added}`);
  if (ch.deleted) parts.push(`삭제 ${ch.deleted}`);
  if (ch.untracked) parts.push(`미추적 ${ch.untracked}`);
  if (ch.conflicted) parts.push(`충돌 ${ch.conflicted}`);
  const summaryText = parts.length > 0 ? parts.join(" · ") : "변경 없음";

  const files = Array.isArray(git.files) ? git.files : [];
  const children = [
    kvRow(
      "브랜치",
      `${git.branch}${git.worktree ? " (worktree)" : ""}`,
      theme,
    ),
    kvRow("변경 개수", `${total}개 (${summaryText})`, theme),
  ];

  if (files.length > 0) {
    children.push(
      v_flex()
        .w_full()
        .p(7)
        .gap(3)
        .rounded(6)
        .bg(raised)
        .children(
          files.map((f) =>
            div()
              .text_size(10)
              .font_family("JetBrains Mono")
              .text_color(fg)
              .truncate()
              .child(String(f)),
          ),
        ),
    );
  }

  return sectionCard("Git 변경", children, theme);
}

function renderUnsupportedSection(model, theme) {
  const muted = tc(theme, "muted", "#94A3B8");
  const raised = tc(theme, "raised", "#1D2338");
  const list = Array.isArray(model?.unsupported) ? model.unsupported : [];

  if (list.length === 0) {
    return sectionCard(
      "미지원 항목",
      [div().text_size(11).text_color(muted).child("없음")],
      theme,
    );
  }

  return sectionCard(
    "미지원 항목",
    list.map((item) =>
      h_flex()
        .w_full()
        .px(7)
        .py(5)
        .items_center()
        .justify_between()
        .gap(8)
        .rounded(5)
        .bg(raised)
        .child(div().text_size(11).text_color(muted).truncate().child(String(item)))
        .child(
          div()
            .flex_none()
            .px(6)
            .py(1)
            .rounded(4)
            .bg("#64748B33")
            .text_size(10)
            .text_color("#94A3B8")
            .child("미지원"),
        ),
    ),
    theme,
  );
}

export function panelView(
  model,
  {
    width,
    height,
    selected,
    theme,
    onSelect,
    onOpen,
    promptOpen = false,
    promptDetail = null,
    loadingPrompt = false,
    onTogglePrompt,
    onReloadPrompt,
    teamEdit = null,
    onSetTeam,
    onEditModel,
    onSaveModel,
    onCancelModel,
    onToggleTeam,
  } = {},
) {
  const bg = tc(theme, "chrome", "#111524");
  const fg = tc(theme, "foreground", "#E2E8F0");
  const muted = tc(theme, "muted", "#94A3B8");
  const members = Array.isArray(model?.members) ? model.members : [];

  if (!model || model.ok === false || members.length === 0) {
    const msg =
      model?.error ||
      (model?.ok === false
        ? "데이터를 불러오지 못했습니다."
        : "Herdr Core 연결을 기다리는 중");
    return v_flex()
      .id("panel-empty")
      .size_full()
      .bg(bg)
      .items_center()
      .justify_center()
      .p(16)
      .gap(6)
      .child(
        div()
          .text_size(13)
          .font_semibold()
          .text_color(model?.ok === false ? "#EF4444" : fg)
          .child(msg),
      )
      .child(
        div()
          .text_size(11)
          .text_color(muted)
          .child("연결되면 팀원 상세와 작업 현황이 표시됩니다."),
      );
  }

  const memberMap = new Map();
  for (const m of members) {
    memberMap.set(m.id, m);
    if (m.address) memberMap.set(m.address, m);
  }

  const activeMember =
    (selected ? memberMap.get(selected) : null) ??
    members.find((m) => m.lead) ??
    members[0];

  return v_flex()
    .id("panel-root")
    .size_full()
    .bg(bg)
    .p(10)
    .gap(10)
    .overflow_y_scrollbar()
    .children([renderAlertsSection(model, { theme, onSelect })].filter(Boolean))
    .children([renderTeamSection(model, { theme, teamEdit, onSetTeam, onEditModel, onSaveModel, onCancelModel, onToggleTeam })].filter(Boolean))
    .child(
      renderMemberDetail(activeMember, model, {
        theme,
        onOpen,
        promptOpen,
        promptDetail,
        loadingPrompt,
        onTogglePrompt,
        onReloadPrompt,
      }),
    )
    .children(activeMember.address ? [renderUsageSection(activeMember, model.now, theme)] : [])
    .child(renderTasksSection(model, memberMap, { theme, onSelect }))
    .child(renderEventsSection(model, memberMap, { theme, onSelect }))
    .child(renderGitSection(model, theme))
    .child(renderUnsupportedSection(model, theme));
}
