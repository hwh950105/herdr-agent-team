// Agent HQ 우측 상세 패널 화면 (gpui-kit 네이티브)
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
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
  sectionCard,
  stateColor,
  stateLabel,
  taskBadge,
  tc,
  withAlpha,
} from "./ui-common.js";
import { tr } from "./i18n.js";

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
    tr`확인 필요 (${alerts.length})`,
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
    kvRow(tr`입력(캐시 포함)`, formatCount(usage?.input), theme),
    kvRow(tr`그중 캐시`, formatCount(usage?.cached), theme),
    kvRow(tr`출력`, formatCount(usage?.output), theme),
  ];
  if (window && usage.input != null) rows.push(kvRow(tr`컨텍스트`, `${Math.round((usage.input / window) * 100)}% / ${formatCount(window)}`, theme));
  for (const limit of limits) {
    const span = limit.window_minutes == null ? tr`계정` : formatDuration(limit.window_minutes * 60000);
    const reset = limit.resets_ms == null ? "" : limit.resets_ms > now ? tr` · ${formatDuration(limit.resets_ms - now)} 뒤 초기화` : tr` · 초기화 시각 지남`;
    rows.push(kvRow(tr`${span} 한도`, tr`${limit.used_percent}% 사용${reset}`, theme));
  }
  rows.push(div().text_size(10).text_color(muted).child(tr`마지막 응답의 토큰 수입니다. 누적값이나 청구액이 아닙니다.`));
  return sectionCard(tr`최근 사용량`, rows, theme);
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
  if (!id) return tr`전체`;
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
        .child(div().text_size(10).text_color(muted).child(tr`전용 프롬프트 파일`))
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
              .child(tr`새로고침`),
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
            .child(promptOpen ? tr`접기` : tr`열람`),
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
    return box.child(div().text_size(10).text_color(muted).child(tr`프롬프트 파일을 읽는 중…`));
  }
  if (!promptDetail) {
    return box.child(div().text_size(10).text_color(muted).child(tr`프로젝트 경로가 연결되면 프롬프트 본문을 표시합니다.`));
  }
  if (!promptDetail.ok) {
    return box.child(div().text_size(10).text_color("#F87171").child(promptDetail.error || tr`읽기 실패`));
  }

  const lines = Array.isArray(promptDetail.lines) ? promptDetail.lines.slice(0, 80) : [];
  const truncated = (promptDetail.lineCount ?? 0) > lines.length;

  return box
    .child(
      div()
        .text_size(10)
        .text_color(muted)
        .child(tr`${promptDetail.lineCount}줄 · ${promptDetail.charCount}자${truncated ? tr` (앞 80줄 미리보기)` : ""}`),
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
  { theme, onOpen, more, promptOpen, promptDetail, loadingPrompt, onTogglePrompt, onReloadPrompt },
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
            .text_size(member.state === "BLOCKED" ? 16 : 11)
            .whitespace_nowrap()
            .font_semibold()
            .text_color(stCol)
            .child(stateLabel(member.state)),
        ),
    );

  const rows = [
    kvRow(tr`모델`, modelText(member.model), theme, member.model?.mismatch ? "#F59E0B" : undefined),
    kvRow(tr`이 상태로`, sinceDur, theme),
  ];
  if (more) {
    rows.push(
      kvRow(tr`AI 엔진`, member.program || member.app || "-", theme),
      kvRow(tr`설정 모델`, member.model?.configured ?? tr`기본값`, theme),
      kvRow(tr`실행 시간`, formatDuration(member.uptime_ms), theme),
      kvRow(tr`마지막 활동`, member.activity_ms == null ? tr`미확인` : formatAgo(now, member.activity_ms), theme),
    );
  }
  const metaBox = v_flex().w_full().gap(4).children(rows);

  const children = [header, metaBox];

  // 에이전트 전용 프롬프트 파일 카드
  if (more && member.role?.prompt) {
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

  // 현재 작업(닫은 작업은 자세히 볼 때만)
  if (member.task && (more || !member.task.closed)) {
    const tk = member.task;
    const [tkLabel, tkCol] = taskBadge(tk, theme);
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
                .child(tr`현재 작업 · ${tk.id}`),
            )
            .children([checkChip(tk)].filter(Boolean))
            .child(
              div()
                .flex_none()
                .px(tk.state === "blocked" ? 12 : 6)
                .py(tk.state === "blocked" ? 3 : 1)
                .rounded(4)
                .bg(withAlpha(tkCol, "26"))
                .text_size(tk.state === "blocked" ? 16 : 10)
                .whitespace_nowrap()
                .font_semibold()
                .text_color(tkCol)
                .child(tkLabel),
            ),
        )
        .child(
          div()
            .text_size(11)
            .text_color(fg)
            .child(clip(tk.goal || "-", more ? 160 : 70)),
        )
        .when(more, (el) => el.child(div().text_size(10).text_color(muted).child(tr`범위: ${clip(tk.scope || tr`없음`, 120)}`))),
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
        .child(div().text_size(10).text_color(muted).child(tr`에이전트 메시지`))
        .child(div().text_size(11).text_color(fg).child(clip(member.msg, more ? 160 : 70))),
    );
  }

  // 마지막 보고 요약
  if (more && lastReport) {
    children.push(
      v_flex()
        .w_full()
        .p(8)
        .gap(2)
        .rounded(6)
        .bg(raised)
        .child(div().text_size(10).text_color(muted).child(tr`마지막 보고 요약`))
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
      .child(canOpen ? tr`터미널 열기` : tr`터미널 없음 (자리 비움)`),
  );

  return sectionCard(tr`선택한 팀원`, children, theme);
}

/** 최근 작업 5개. 한 건에 두 줄까지만 쓴다. */
function renderTasksSection(model, memberMap, { theme, onSelect }) {
  const fg = tc(theme, "foreground", "#E2E8F0");
  const muted = tc(theme, "muted", "#94A3B8");
  const tasks = (model?.tasks ?? []).slice(0, 5);
  if (!tasks.length) return null;
  return sectionCard(tr`작업 현황`, tasks.map((tk, idx) => {
    const [label, col] = taskBadge(tk, theme);
    const target = memberMap.get(tk.target);
    return v_flex().id(`panel-task-${idx}`).w_full().gap(1).pl(8).border_l(2).border_color(col)
      .when(Boolean(target), (el) => el.hover((s) => s.opacity(0.8)).on_click((_e, cx) => onSelect?.(target.id, cx)))
      .child(h_flex().w_full().gap(6).items_center()
        .child(div().flex_none().text_size(10).font_semibold().text_color(col).child(label))
        .child(div().flex_1().min_w(0).text_size(10).text_color(muted).truncate().child(`${tk.id} · ${target ? memberDisplayName(tk.target, memberMap) : tk.target ?? "-"}`))
        .children([checkChip(tk)].filter(Boolean)))
      .child(div().w_full().text_size(11).text_color(fg).truncate().child(clip(tk.goal || "-", 80)));
  }), theme);
}

/** 최근 메시지 5개. 한 건에 두 줄까지만 쓴다. */
function renderEventsSection(model, memberMap, { theme, onSelect }) {
  const fg = tc(theme, "foreground", "#E2E8F0");
  const muted = tc(theme, "muted", "#94A3B8");
  const events = (model?.events ?? []).slice(0, 5);
  if (!events.length) return null;
  return sectionCard(tr`최근 메시지`, events.map((ev, idx) => {
    const col = linkColor(ev.type, ev.status);
    const from = memberMap.get(ev.from), to = memberMap.get(ev.to);
    const who = [memberDisplayName(ev.from, memberMap), ...(ev.to ? [memberDisplayName(ev.to, memberMap)] : [])].join(" → ");
    const target = from?.lead ? to ?? from : from ?? to; // 누르면 PM이 아닌 쪽 팀원을 고른다
    return v_flex().id(`panel-ev-${idx}`).w_full().gap(1).pl(8).border_l(2).border_color(col)
      .when(Boolean(target), (el) => el.hover((s) => s.opacity(0.8)).on_click((_e, cx) => onSelect?.(target.id, cx)))
      .child(h_flex().w_full().gap(6).items_center()
        .child(div().flex_none().text_size(10).font_semibold().text_color(col).child(eventTypeLabel(ev.type)))
        .child(div().flex_1().min_w(0).text_size(10).text_color(muted).truncate().child(who))
        .child(div().flex_none().text_size(10).text_color(muted).child(formatAgo(model.now, ev.ms))))
      .when(Boolean(ev.text), (el) => el.child(div().w_full().text_size(11).text_color(fg).truncate().child(clip(ev.text, 80))));
  }), theme);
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
    more = false,
    onToggleMore,
    promptOpen = false,
    promptDetail = null,
    loadingPrompt = false,
    onTogglePrompt,
    onReloadPrompt,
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
        ? tr`데이터를 불러오지 못했습니다.`
        : tr`Herdr Core 연결을 기다리는 중`);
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
          .child(tr`에이전트가 실행되면 팀원 상세와 작업 현황이 표시됩니다.`),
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
    .child(
      renderMemberDetail(activeMember, model, {
        theme,
        onOpen,
        more,
        promptOpen,
        promptDetail,
        loadingPrompt,
        onTogglePrompt,
        onReloadPrompt,
      }),
    )
    .children([renderTasksSection(model, memberMap, { theme, onSelect }), renderEventsSection(model, memberMap, { theme, onSelect })].filter(Boolean))
    .children(more && activeMember.address ? [renderUsageSection(activeMember, model.now, theme)] : [])
    .child(
      div().id("panel-more").w_full().py(5).rounded(6).border(1).border_color(tc(theme, "border", "#28304A")).text_center()
        .text_size(11).text_color(muted).hover((s) => s.opacity(0.8)).on_click((_e, cx) => onToggleMore?.(cx))
        .child(more ? tr`간단히 보기` : tr`자세히 보기`),
    );
}
