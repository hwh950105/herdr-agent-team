// "에이전트 설정" 화면: 역할별 AI·모델·생각 깊이와 운영 방식(.hc/team.json). 저장은 main.js가 team.mjs로 한다.
import { div } from "gpui-kit";
import { Input, h_flex, v_flex } from "gpui-base";
import { restartReason } from "./model.js";
import { modelText, sectionCard, tc, withAlpha } from "./ui-common.js";

const TEAM_CHOICES = [
  ["mode", "작업 방식", [["solo", "단독"], ["auto", "자동"], ["parallel", "병렬"]]],
  ["workers", "동시 위임", [[0, "0"], [1, "1"], [2, "2"]]],
  ["verification", "검증 수준", [["adaptive", "작업별"], ["quick", "빠른"], ["full", "전체"]]],
  ["review", "독립 검토", [[false, "선택"], [true, "필수"]]],
];
const ROLE_NOTE = {
  pm: "사용자가 여는 터미널. Herdr 앱 터미널에서 .hc/up.sh pm (Windows .hc\\up.ps1 pm)으로 시작하면 이 설정으로 열립니다.",
  qa: "구현한 AI와 다른 AI를 고르면 더 독립적으로 검토합니다.",
  art: "꺼 두어도 이미지가 필요할 때 PM이 띄웁니다.",
};

export function settingsView(model, { theme, catalog, edit, onSet, onEditModel, onSaveModel, onCancelModel, onRetry }) {
  const fg = tc(theme, "foreground", "#E2E8F0");
  const muted = tc(theme, "muted", "#94A3B8");
  const accent = tc(theme, "accent", "#60A5FA");
  const note = (text, color = muted) => div().text_size(11).text_color(color).child(text);
  const page = (children) => v_flex().id("settings-root").size_full().overflow_y_scrollbar().bg(tc(theme, "canvas", "#0E1220")).p(16).gap(10).children(children);

  const { team } = model;
  if (!team) return page([note(model.project ? "이 프로젝트에는 .hc 폴더가 없습니다. 템플릿의 init.mjs로 먼저 배치하세요." : "프로젝트를 읽는 중입니다.")]);
  if (team.error) return page([sectionCard("에이전트 설정", [note(team.error, "#EF4444"), note(".hc/team.json 을 직접 고치면 다시 표시됩니다.")], theme)]);
  if (!catalog?.roles) {
    return page([sectionCard("에이전트 설정", catalog?.error
      ? [note(catalog.error, "#EF4444"), button("settings-retry", "다시 읽기", { onClick: onRetry })]
      : [note("고를 수 있는 AI와 모델을 읽는 중입니다.")], theme)]);
  }
  const settings = team.settings ?? catalog.defaults;
  const saving = Boolean(edit?.saving);

  function button(id, text, { active = false, disabled = false, onClick }) {
    return div()
      .id(id)
      .flex_none()
      .px(8)
      .py(3)
      .rounded(4)
      .bg(active ? withAlpha(accent, "2E") : tc(theme, "raised", "#1D2338"))
      .border(1)
      .border_color(active ? accent : tc(theme, "border", "#28304A"))
      .text_size(11)
      .font_semibold()
      .text_color(active ? fg : muted)
      .when(disabled, (el) => el.opacity(0.5))
      .when(!disabled && !active, (el) => el.hover((s) => s.opacity(0.85)).on_click((_e, cx) => onClick?.(cx)))
      .child(text);
  }
  const row = (label, controls) => h_flex().w_full().items_start().gap(10)
    .child(div().flex_none().w(76).pt(4).text_size(11).text_color(muted).child(label))
    .child(h_flex().flex_1().min_w(0).gap(5).items_center().flex_wrap().children(controls));
  const choices = (key, label, options, current) => row(label, options.map(([value, text]) =>
    button(`set-${key}-${value}`, text, { active: current === value, disabled: saving, onClick: (cx) => onSet(key, value ?? "default", cx) })));

  function roleCard(role) {
    const def = catalog.roles[role], set = settings.roles[role];
    const member = model.members.find((m) => m.role?.key === role && m.address);
    const ai = catalog.ais[set.ai];
    const rows = [];
    if (ROLE_NOTE[role]) rows.push(note(ROLE_NOTE[role]));
    if (role !== "pm") rows.push(choices(`roles.${role}.on`, "사용", [[true, "사용"], [false, "끔"]], set.on));
    if (set.on || role === "art") {
      rows.push(choices(`roles.${role}.ai`, "AI", def.ais.map((id) => [id, catalog.ais[id].label]), set.ai));
      if (edit?.editing === role) rows.push(...modelEditor(role, set, ai));
      else {
        rows.push(row("모델", [
          div().text_size(12).text_color(fg).child(set.model ?? "CLI 기본값"),
          button(`set-model-${role}`, "변경", { disabled: saving, onClick: (cx) => onEditModel(role, set.model, cx) }),
        ]));
      }
      const efforts = ai.models.find((m) => m.id === set.model)?.efforts ?? ai.efforts;
      rows.push(choices(`roles.${role}.effort`, "생각 깊이", [[null, "기본값"], ...efforts.map((e) => [e, e])], set.effort));
    }
    const why = restartReason(member, set, catalog.ais);
    if (why) rows.push(note(`${why}. ${role === "pm" ? "PM을 새로 열면" : "작업이 없을 때 닫고 다시 띄우면"} 바뀝니다.`, "#F59E0B"));
    else if (member && member.state !== "OFFLINE") rows.push(note(`실행 중 · ${modelText(member.model)}`));
    return sectionCard(def.label, rows, theme);
  }

  function modelEditor(role, set, ai) {
    return [
      row("모델", [[null, "CLI 기본값"], ...ai.models.map((m) => [m.id, m.id])].map(([id, text]) =>
        button(`pick-${role}-${id}`, text, { active: set.model === id, disabled: saving, onClick: (cx) => onSet(`roles.${role}.model`, id ?? "default", cx) }))),
      row("직접 입력", [
        div().w(260).on_key_down((ev, cx) => { if (["escape", "esc"].includes(String(ev?.key ?? "").toLowerCase())) onCancelModel(cx); })
          .id(`model-input-${role}`)
          .child(Input.new(edit.input).w_full().h(26).px(6).py(2).rounded(4).bg("#1E293B").border(1).border_color("#38BDF8").text_size(11).text_color("#F8FAFC")),
        button(`model-save-${role}`, saving ? "저장 중…" : "저장", { disabled: saving, onClick: onSaveModel }),
        button(`model-cancel-${role}`, "닫기", { onClick: onCancelModel }),
      ]),
    ];
  }

  return page([
    note(`${model.project?.name ?? "프로젝트"} · 역할마다 쓸 AI를 고릅니다. 바꾼 내용은 터미널을 새로 띄울 때 적용됩니다.`, fg),
    ...(edit?.error ? [note(edit.error, "#EF4444")] : []),
    ...(team.uncommitted ? [note("커밋 필요: .hc/team.json 을 커밋하기 전에는 팀 터미널을 띄울 수 없습니다. PM에게 \"설정 커밋해 줘\"라고 해도 됩니다.", "#F59E0B")] : []),
    ...(team.settings ? [] : [note("설정 파일이 없어 기본값을 보여 줍니다. 하나를 바꾸면 .hc/team.json 을 만듭니다.")]),
    ...Object.keys(catalog.roles).map(roleCard),
    sectionCard("운영 방식", [
      ...TEAM_CHOICES.map(([key, label, options]) => choices(key, label, options, settings[key])),
      note("다음 지시부터 적용됩니다. 병렬과 독립 검토는 지침이며 도구가 강제하지 않습니다."),
    ], theme),
  ]);
}
