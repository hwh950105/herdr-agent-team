// Agent HQ 상단 관제 바 화면 (높이 36px 한 줄, gpui-kit 네이티브)
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import {
  STATE_ORDER,
  clip,
  stateColor,
  stateLabel,
  tc,
  withAlpha,
} from "./ui-common.js";

export function topView(
  model,
  {
    width,
    theme,
    view = "office",
    animate = true,
    onSelectView,
    onToggleView,
    onToggleAnimate,
    onSelect,
  } = {},
) {
  const bg = tc(theme, "chrome", "#111524");
  const border = tc(theme, "border", "#28304A");
  const fg = tc(theme, "foreground", "#E2E8F0");
  const muted = tc(theme, "muted", "#94A3B8");
  const raised = tc(theme, "raised", "#1D2338");
  const hoverBg = tc(theme, "hover", "#26304D");

  const isNarrow = typeof width === "number" && width > 0 && width < 900;
  const projectName =
    model?.project?.name ||
    (model?.ok === false
      ? "연결 오류"
      : !model || !model.members?.length
        ? "연결 대기 중"
        : "");

  // 왼쪽: 타이틀 + 프로젝트명
  const left = h_flex()
    .flex_none()
    .items_center()
    .gap(8)
    .child(
      div()
        .text_size(12)
        .font_bold()
        .text_color(fg)
        .child("AI 개발팀 관제실"),
    )
    .when(Boolean(projectName), (el) =>
      el.child(
        div()
          .px(6)
          .py(2)
          .max_w(160)
          .rounded(4)
          .bg(raised)
          .border(1)
          .border_color(border)
          .text_size(11)
          .text_color(model?.ok === false ? "#EF4444" : muted)
          .truncate()
          .child(projectName),
      ),
    );

  // 가운데: 상태별 인원 칩 (0명은 숨김)
  const counts = model?.counts ?? {};
  const chips = [];
  if (model && model.ok !== false && Array.isArray(model.members) && model.members.length > 0) {
    for (const st of STATE_ORDER) {
      const n = Number(counts[st] ?? 0);
      if (n <= 0) continue;
      const col = stateColor(st, theme);
      chips.push(
        h_flex()
          .flex_none()
          .px(6)
          .py(st === "BLOCKED" ? 1 : 2)
          .gap(4)
          .items_center()
          .rounded(4)
          .bg(withAlpha(col, "22"))
          .border(1)
          .border_color(withAlpha(col, "66"))
          .child(div().w(6).h(6).rounded(3).bg(col))
          .child(
            div()
              .text_size(st === "BLOCKED" ? 22 : 11)
              .whitespace_nowrap()
              .text_color(st === "BLOCKED" ? col : fg)
              .child(`${stateLabel(st)} ${n}`),
          ),
      );
    }
  } else {
    const notice =
      model?.error ||
      (model?.ok === false ? "데이터 오류" : "Herdr Core 연결을 기다리는 중");
    chips.push(
      div()
        .text_size(11)
        .text_color(model?.ok === false ? "#EF4444" : muted)
        .truncate()
        .child(notice),
    );
  }

  const center = h_flex()
    .flex_1()
    .min_w(0)
    .items_center()
    .justify_center()
    .gap(5)
    .overflow_hidden()
    .children(chips);

  // 오른쪽: 첫 번째 알림 + 화면 전환 버튼 + 애니메이션 토글 버튼
  const firstAlert = Array.isArray(model?.alerts) ? model.alerts[0] : null;
  const alertColor =
    firstAlert?.level === "error" ? "#EF4444" : tc(theme, "blocked", "#F59E0B");

  const alertEl =
    firstAlert && !isNarrow
      ? h_flex()
          .id("top-alert-0")
          .flex_none()
          .max_w(220)
          .px(7)
          .py(2)
          .gap(5)
          .items_center()
          .rounded(4)
          .bg(withAlpha(alertColor, "26"))
          .border(1)
          .border_color(withAlpha(alertColor, "88"))
          .when(Boolean(firstAlert.member), (el) =>
            el
              .hover((s) => s.bg(withAlpha(alertColor, "3D")))
              .on_click((_e, cx) => onSelect?.(firstAlert.member, cx)),
          )
          .child(div().w(6).h(6).rounded(3).bg(alertColor).flex_none())
          .child(
            div()
              .text_size(11)
              .font_semibold()
              .text_color(alertColor)
              .truncate()
              .child(clip(firstAlert.text, 28)),
          )
      : null;

  const accent = tc(theme, "accent", "#3B82F6");
  const views = [
    { id: "office", label: "사무실" },
    { id: "dev", label: "개발 화면" },
    { id: "git", label: "Git 히스토리" },
    { id: "ops", label: "운영 관리" },
  ];
  const viewSwitch = h_flex()
    .flex_none()
    .items_center()
    .gap(3)
    .children(
      views.map((item) => {
        const active = view === item.id;
        return h_flex()
          .id(`top-view-${item.id}`)
          .flex_none()
          .h(24)
          .px(8)
          .items_center()
          .justify_center()
          .rounded(5)
          .bg(active ? withAlpha(accent, "2E") : raised)
          .border(1)
          .border_color(active ? accent : border)
          .text_size(11)
          .font_semibold()
          .text_color(active ? fg : muted)
          .hover((s) => s.bg(hoverBg))
          .on_click((_e, cx) => {
            if (onSelectView) onSelectView(item.id, cx);
            else onToggleView?.(cx);
          })
          .child(item.label);
      }),
    );

  const animBtnLabel = animate ? "애니메이션 켬" : "애니메이션 끔";
  const animBtn = h_flex()
    .id("top-toggle-animate")
    .flex_none()
    .h(24)
    .px(8)
    .items_center()
    .justify_center()
    .rounded(5)
    .bg(animate ? withAlpha(accent, "26") : raised)
    .border(1)
    .border_color(animate ? accent : border)
    .text_size(11)
    .font_semibold()
    .text_color(animate ? fg : muted)
    .hover((s) => s.bg(hoverBg))
    .on_click((_e, cx) => onToggleAnimate?.(cx))
    .child(animBtnLabel);

  const right = h_flex()
    .flex_none()
    .items_center()
    .gap(6)
    .when(Boolean(alertEl), (el) => el.child(alertEl))
    .child(viewSwitch)
    .child(animBtn);

  return h_flex()
    .id("top-root")
    .w_full()
    .h_full()
    .px(10)
    .gap(8)
    .items_center()
    .justify_between()
    .bg(bg)
    .border_b(1)
    .border_color(border)
    .child(left)
    .child(center)
    .child(right);
}
