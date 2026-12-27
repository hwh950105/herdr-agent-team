// AI별 사용 한도 표시: 왼쪽 하단 줄(footerView)과 설정 화면의 카드(limitCard). 값은 limits.mjs가 읽는다.
import { div, image, svg } from "gpui-kit";
import { Button, h_flex, v_flex } from "gpui-base";
import { formatDuration, tc } from "./ui-common.js";
import { tr } from "./i18n.js";

const AI = {
  claude: { label: "Claude", icon: "icons/claude.svg" },
  codex: { label: "Codex", icon: "icons/codex.svg", picture: true },
  agy: { label: "Antigravity", icon: "icons/antigravity.svg" },
};
const SHORT = { "5시간": "5h", "주간": "wk" };
const levelColor = (left, normal) => (left <= 5 ? "#EF4444" : left <= 20 ? "#F59E0B" : normal);
export const aiIcon = (ai, size, color) => (AI[ai].picture // 여러 색 그림은 svg()로 칠하면 네모가 된다
  ? image(AI[ai].icon).w(size).h(size).flex_none()
  : svg(AI[ai].icon).size(size).flex_none().text_color(color));
/** 가장 많이 쓴 한도의 쓴 비율(%). 모르면 null. */
export const mostUsed = (limits, ai) => {
  const rows = limits?.data?.[ai]?.rows ?? [];
  return rows.length ? 100 - Math.min(...rows.map((r) => r.left)) : null;
};

/** 왼쪽 하단: AI마다 한 줄, 쓴 비율. */
export function footerView(limits, { theme, onOpen }) {
  const fg = tc(theme, "foreground", "#E2E8F0");
  const muted = tc(theme, "muted", "#94A3B8");
  const hover = tc(theme, "hover", "#26304D");
  const line = (ai) => {
    const info = limits?.data?.[ai];
    // Antigravity는 모델 묶음마다 한도가 따로다. 여기에는 기본 모델이 쓰는 첫 묶음(Gemini)만 보여 준다.
    const rows = (info?.rows ?? []).filter((r, _i, all) => r.group === all[0].group);
    return h_flex().h(20).gap(8).items_center().overflow_hidden()
      .child(aiIcon(ai, 14, muted))
      .children(rows.map((r) => h_flex().flex_none().gap(3).items_center().whitespace_nowrap().text_size(12)
        .child(div().text_color(levelColor(r.left, fg)).child(`${100 - r.left}%`))
        .child(div().text_color(muted).child(SHORT[r.label] ?? tr(r.label)))))
      .when(!rows.length, (el) => el.child(div().text_size(11).text_color(muted).truncate().child(info?.error ?? (limits?.error ? tr`읽지 못함` : tr`읽는 중`))));
  };
  return h_flex().id("limits-footer").size_full().px(8).gap(4).items_center().overflow_hidden()
    .child(Button.new("limits-open").flex_1().min_w(0).px(6).py(4).rounded(6).overflow_hidden()
      .accessibility_label(tr`AI별 사용 한도. 누르면 설정을 엽니다`)
      .hover((s) => s.bg(hover)).focus((s) => s.bg(hover)).on_click((_e, cx) => onOpen(cx))
      .child(v_flex().w_full().items_start().children(Object.keys(AI).map(line))));
}

/** 설정 화면: AI 하나의 한도 카드. */
export function limitCard(limits, ai, { theme, now }) {
  const fg = tc(theme, "foreground", "#E2E8F0");
  const muted = tc(theme, "muted", "#94A3B8");
  const info = limits?.data?.[ai];
  const all = info?.rows ?? [];
  // 둘째부터의 모델 묶음은 전혀 쓰지 않았으면 한 줄로 줄인다.
  const unused = [...new Set(all.map((r) => r.group))].slice(1).filter((g) => all.every((r) => r.group !== g || r.left === 100));
  const rows = all.filter((r) => !unused.includes(r.group));
  const body = rows.map((r, i) => v_flex().gap(3)
    .when(r.group != null && r.group !== rows[i - 1]?.group, (el) => el.child(div().text_size(10).text_color(muted).child(tr`${r.group} 모델`)))
    .child(h_flex().w_full().justify_between().items_center().text_size(11)
      .child(div().text_color(muted).child(tr(r.label)))
      .child(div().font_semibold().text_color(levelColor(r.left, fg)).child(tr`${100 - r.left}% 사용`)))
    .child(div().relative().w_full().h(6).rounded(3).bg(tc(theme, "raised", "#1D2338")).overflow_hidden()
      .child(div().absolute().left(0).top(0).h(6).w(`${100 - r.left}%`).rounded(3).bg(levelColor(r.left, tc(theme, "accent", "#60A5FA")))))
    .child(div().text_size(10).text_color(muted).child(
      r.resets_ms == null ? tr`아직 쓰지 않음` : r.resets_ms > now ? tr`${formatDuration(r.resets_ms - now)} 뒤 초기화` : tr`초기화됨 · 새로 읽으세요`)));
  return v_flex().flex_1().min_w(190).p(12).gap(10).rounded(8).bg(tc(theme, "surface", "#15192A")).border(1).border_color(tc(theme, "border", "#28304A"))
    .child(h_flex().gap(7).items_center().child(aiIcon(ai, 15, fg)).child(div().text_size(13).font_semibold().text_color(fg).child(AI[ai].label)))
    .children(body)
    .children(unused.map((g) => div().text_size(10).text_color(muted).child(tr`${g} 모델 · 쓰지 않음(0% 사용)`)))
    .when(!rows.length, (el) => el.child(div().text_size(11).text_color(muted).child(info?.error ?? limits?.error ?? tr`읽는 중입니다.`)));
}
