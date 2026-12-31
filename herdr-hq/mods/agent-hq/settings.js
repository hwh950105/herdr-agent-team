// "설정" 화면: 역할별 AI·모델·생각 깊이와 운영 방식(.hc/team.json). 저장은 main.js가 team.mjs로 한다.
import { div, svg } from "gpui-kit";
import { Button, Input, Popover, h_flex, v_flex } from "gpui-base";
import { pmSwitchSteps, restartReason } from "./model.js";
import { aiIcon, limitCard, mostUsed } from "./limits-view.js";
import { formatDuration, modelText, sectionCard, tc, withAlpha } from "./ui-common.js";
import { LANGS, tr } from "./i18n.js";

const TEAM_CHOICES = [
  ["mode", "작업 방식", [["solo", "단독"], ["auto", "자동"], ["parallel", "병렬"]]],
  ["workers", "동시 위임", [0, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => [n, String(n)])],
  ["verification", "검증 수준", [["adaptive", "작업별"], ["quick", "빠른"], ["full", "전체"]]],
  ["review", "독립 검토", [[false, "선택"], [true, "필수(지침)"]]],
];
const NEW_ROLES = [["dev", "개발자"], ["qa", "QA"]]; // 추가할 수 있는 종류 = 역할 프롬프트
const ROLE_NOTE = {
  pm: "사용자가 여는 터미널. Herdr 앱 터미널에서 node .hc/up.mjs pm으로 시작하면 이 설정으로 열립니다.",
  qa: "구현한 AI와 다른 AI를 고르면 더 독립적으로 검토합니다.",
  art: "꺼 두어도 이미지가 필요할 때 PM이 띄웁니다.",
};

export function settingsView(model, { theme, lang, catalog, limits, edit, onLang, onSet, onMenu, onEditModel, onSaveModel, onCancelModel, onRetry, onRefreshLimits, onApply }) {
  const fg = tc(theme, "foreground", "#E2E8F0");
  const muted = tc(theme, "muted", "#94A3B8");
  const accent = tc(theme, "accent", "#60A5FA");
  const note = (text, color = muted) => div().text_size(11).text_color(color).child(text);
  const row = (label, controls) => h_flex().w_full().items_start().gap(10)
    .child(div().flex_none().w(84).pt(4).text_size(11).text_color(muted).child(label))
    .child(h_flex().flex_1().min_w(0).gap(5).items_center().flex_wrap().children(controls));
  const languages = (current, disabled, pick, id) => LANGS.map(([value, text]) => button(`lang-${id}-${value}`, text, { active: current === value, disabled, onClick: (cx) => pick(value, cx) }));
  const page = (children) => v_flex().id("settings-root").size_full().overflow_y_scrollbar().bg(tc(theme, "canvas", "#0E1220")).p(16).gap(10)
    .child(sectionCard(tr`언어 · Language`, [
      row(tr`화면`, languages(lang, false, onLang, "ui")),
      // 옛 템플릿의 team.mjs는 lang을 몰라 기동이 멈추므로, 읽을 수 있는 프로젝트에서만 바꾸게 한다.
      ...(model.team && !model.team.error ? [row(tr`에이전트 답변`, languages(model.team.settings?.lang ?? "ko", !model.team.canLang || Boolean(edit?.saving || edit?.applying), (value, cx) => onSet("lang", value, cx), "team"))] : []),
      note(model.team && !model.team.canLang ? tr`이 프로젝트의 팀 템플릿이 옛 버전이라 답변 언어를 바꿀 수 없습니다. init.mjs --update 로 갱신하세요.` : tr`화면 언어는 이 컴퓨터에만 저장됩니다. 답변 언어는 이 프로젝트의 .hc/team.json 에 저장되고 다음 지시부터 쓰입니다.`),
    ], theme))
    .children(children);

  const { team } = model;
  if (!team) return page([note(model.project ? tr`이 프로젝트에는 .hc 폴더가 없습니다. 템플릿의 init.mjs로 먼저 배치하세요.` : tr`프로젝트를 읽는 중입니다.`)]);
  if (team.error) return page([sectionCard(tr`설정`, [note(tr(team.error), "#EF4444"), note(tr`.hc/team.json 을 직접 고치면 다시 표시됩니다.`)], theme)]);
  if (!catalog?.roles) {
    return page([sectionCard(tr`설정`, catalog?.error
      ? [note(catalog.error, "#EF4444"), button("settings-retry", tr`다시 읽기`, { onClick: onRetry })]
      : [note(tr`고를 수 있는 AI와 모델을 읽는 중입니다.`)], theme)]);
  }
  const settings = team.settings ?? catalog.defaults;
  const applying = Boolean(edit?.applying);
  const saving = Boolean(edit?.saving) || applying; // 적용하는 동안에는 설정을 바꾸지 않는다
  const memberOf = (role) => model.members.find((m) => m.role?.key === role && m.address && m.state !== "OFFLINE");
  // 껐는데 떠 있거나, 다른 AI·모델로 떠 있는 팀원. PM은 사용자가 여는 창이라 버튼이 건드리지 않는다.
  const stale = Object.keys(settings.roles).filter((role) => role !== "pm" && memberOf(role)
    && (settings.roles[role].on ? restartReason(memberOf(role), settings.roles[role], catalog.ais) : role !== "art"));
  // 추가한 역할의 기본값은 같은 프롬프트를 쓰는 기본 역할에서 온다.
  const aisOf = (role) => (catalog.roles[role] ?? catalog.roles[settings.roles[role].prompt] ?? catalog.roles.dev1).ais;
  const nextKey = (prompt) => { let n = prompt === "dev" ? 3 : 2; while (settings.roles[`${prompt}${n}`]) n++; return `${prompt}${n}`; };
  const canRoles = Boolean(team.canRoles);
  const applied = edit?.applied?.dir === model.project?.dir ? edit?.applied : null;

  function button(id, text, { active = false, disabled = false, strong = false, onClick }) {
    return Button.new(id)
      .flex_none()
      .px(8)
      .py(3)
      .rounded(4)
      .bg(strong ? accent : active ? withAlpha(accent, "2E") : tc(theme, "raised", "#1D2338"))
      .border(1)
      .border_color(active || strong ? accent : tc(theme, "border", "#28304A"))
      .text_size(11)
      .font_semibold()
      .text_color(strong ? "#0B1020" : active ? fg : muted)
      .when(disabled, (el) => el.opacity(0.5))
      .when(!disabled && !active, (el) => el.hover((s) => s.opacity(0.85)).focus((s) => s.border_color(accent)).on_click((_e, cx) => onClick?.(cx)))
      .child(text);
  }
  const choices = (key, label, options, current) => row(label, options.map(([value, text]) =>
    button(`set-${key}-${value}`, tr(text), { active: current === value, disabled: saving || (key === "workers" && value > 2 && !canRoles), onClick: (cx) => onSet(key, value ?? "default", cx) })));

  // 선택 상자. options: [{ value, text, hint, ai }]. 열린 상자는 하나뿐이라 이름만 edit.menu에 둔다.
  function dropdown(id, label, options, current, onPick) {
    const now = options.find((o) => o.value === current) ?? { text: String(current) };
    const open = edit?.menu === id && !saving;
    const item = (o) => {
      const on = o.value === current;
      return Button.new(`${id}-${o.value}`).w_full().h(28).px(8).flex_none().rounded(4)
        .bg(on ? withAlpha(accent, "2E") : "#00000000")
        .hover((s) => s.bg(tc(theme, "hover", "#26304D"))).focus((s) => s.bg(tc(theme, "hover", "#26304D")))
        .on_click((_e, cx) => { onMenu(null, cx); if (!on) onPick(o.value, cx); })
        .child(h_flex().w_full().h(28).gap(7).items_center()
          .when(Boolean(o.ai), (el) => el.child(aiIcon(o.ai, 13, fg)))
          .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(fg).child(o.text))
          .when(Boolean(o.hint), (el) => el.child(div().flex_none().text_size(10).text_color(o.hintColor ?? muted).child(o.hint))));
    };
    const trigger = h_flex().id(`${id}-trigger`).w_full().h(30).px(9).gap(7).items_center().rounded(6)
      .bg(tc(theme, "raised", "#1D2338")).border(1).border_color(open ? accent : tc(theme, "border", "#28304A"))
      .when(saving, (el) => el.opacity(0.5)).hover((s) => s.border_color(accent))
      .when(Boolean(now.ai), (el) => el.child(aiIcon(now.ai, 13, fg)))
      .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(fg).child(now.text))
      .child(svg("mods/workspace-chrome/chevron-down.svg").size(12).flex_none().text_color(muted));
    return Popover.new(id).anchor("top_left").open(open).accessibility_label(label)
      .on_open_change((next, cx) => { if (!saving) onMenu(next ? id : null, cx); })
      .trigger(trigger)
      .content(v_flex().id(`${id}-list`).w(250).max_h(320).overflow_y_scrollbar().p(4).gap(1).rounded(8)
        .bg(tc(theme, "surface", "#15192A")).border(1).border_color(tc(theme, "border", "#28304A")).shadow_lg()
        .children(options.map(item)));
  }

  const COLS = [[tr`역할`, 150], ["AI", 158], [tr`모델`, null], [tr`생각 깊이`, 118], [tr`사용`, 58]];
  const cell = (i, child) => (COLS[i][1] == null ? div().flex_1().min_w(120) : div().flex_none().w(COLS[i][1])).when(child != null, (el) => el.child(child));

  function roleRow(role) {
    const set = settings.roles[role], def = { ais: aisOf(role), label: tr(set.label) }, extra = !catalog.roles[role];
    const member = model.members.find((m) => m.role?.key === role && m.address);
    const ai = catalog.ais[set.ai];
    const known = ai.models.some((m) => m.id === set.model);
    const models = [
      { value: null, text: tr`기본 모델`, hint: tr`CLI 설정 따름` },
      ...ai.models.map((m) => ({ value: m.id, text: (m.label ?? m.id).replace(" (최신)", tr` (최신)`) })),
      ...(set.model && !known ? [{ value: set.model, text: set.model, hint: tr`직접 입력` }] : []),
      { value: "…", text: tr`직접 입력…` },
    ];
    const efforts = ai.models.find((m) => m.id === set.model)?.efforts ?? ai.efforts;
    const running = member && member.state !== "OFFLINE";
    const why = running && !set.on && role !== "art" ? tr`사용을 껐지만 아직 실행 중` : restartReason(member, set, catalog.ais);
    const status = why ? [tr`${why}. ${role === "pm" ? tr`PM은 직접 닫고 다시 열어야` : tr`적용을 누르면`} 바뀝니다.${role !== "pm" && member?.model?.mismatch ? tr` 봇 안에서 직접 바꾼 모델이면 그 봇을 닫고 다시 띄우세요.` : ""}`, "#F59E0B"]
      : running ? [tr`실행 중 · ${modelText(member.model)}`, muted] : [tr(ROLE_NOTE[role] ?? ""), muted];
    return v_flex().w_full().py(9).gap(5).border_t(1).border_color(tc(theme, "border", "#28304A"))
      .child(h_flex().w_full().gap(10).items_center()
        .child(cell(0, h_flex().gap(7).items_center()
          .child(div().w(7).h(7).rounded(4).flex_none().bg(running ? "#22C55E" : tc(theme, "border", "#28304A")))
          .child(div().text_size(13).font_semibold().text_color(fg).truncate().child(def.label))
          .when(canRoles, (el) => el.child(small(`role-rename-${role}`, "✎", tr`${def.label} 이름 바꾸기`, (cx) => onEditModel(`${role}.label`, def.label, cx))))
          .when(extra, (el) => el.child(small(`role-remove-${role}`, "✕", tr`${def.label} 역할 빼기`, (cx) => onSet(`roles.${role}`, "remove", cx))))))
        .child(cell(1, dropdown(`roles.${role}.ai`, `${def.label} AI`, def.ais.map((id) => {
          const used = mostUsed(limits, id);
          return { value: id, text: catalog.ais[id].label, ai: id, hint: used == null ? null : tr`최대 ${used}% 사용`, hintColor: used != null && used >= 80 ? "#F59E0B" : null };
        }), set.ai, (v, cx) => onSet(`roles.${role}.ai`, v, cx))))
        .child(cell(2, dropdown(`roles.${role}.model`, tr`${def.label} 모델`, models, set.model, (v, cx) => (v === "…" ? onEditModel(`${role}.model`, set.model, cx) : onSet(`roles.${role}.model`, v ?? "default", cx)))))
        .child(cell(3, dropdown(`roles.${role}.effort`, tr`${def.label} 생각 깊이`, [{ value: null, text: tr`기본값` }, ...efforts.map((e) => ({ value: e, text: e }))], set.effort, (v, cx) => onSet(`roles.${role}.effort`, v ?? "default", cx))))
        .child(cell(4, role === "pm" ? note(tr`항상`) : toggle(role, set.on))))
      .when(edit?.editing === `${role}.model` || edit?.editing === `${role}.label`, (el) => el.child(modelInput(role)))
      .when(Boolean(status[0]), (el) => el.child(div().pl(14).text_size(10).text_color(status[1]).child(status[0])))
      .when(Boolean(why) && role === "pm", (el) => el.children(pmSwitchSteps(team.uncommitted).map((step) => div().pl(14).text_size(11).text_color(fg).child(step))));
  }

  // 이름 옆의 작은 단추
  function small(id, mark, label, onClick) {
    return Button.new(id).flex_none().w(18).h(18).rounded(4).bg("#00000000").text_size(11).text_color(muted).accessibility_label(label)
      .when(saving, (el) => el.opacity(0.5))
      .when(!saving, (el) => el.hover((s) => s.bg(tc(theme, "hover", "#26304D"))).focus((s) => s.bg(tc(theme, "hover", "#26304D"))).on_click((_e, cx) => onClick(cx)))
      .child(mark);
  }

  function toggle(role, on) {
    return Button.new(`set-roles.${role}.on`).w(36).h(20).rounded(10).flex_none().accessibility_label(`${tr(settings.roles[role].label)} ${on ? tr`사용 중` : tr`꺼짐`}`)
      .bg(on ? accent : tc(theme, "raised", "#1D2338")).border(1).border_color(on ? accent : tc(theme, "border", "#28304A"))
      .when(saving, (el) => el.opacity(0.5))
      .focus((s) => s.border_color(fg))
      .when(!saving, (el) => el.on_click((_e, cx) => onSet(`roles.${role}.on`, !on, cx)))
      .child(div().relative().w(34).h(18).child(div().absolute().left(on ? 18 : 2).top(2).w(14).h(14).rounded(7).bg("#F8FAFC")));
  }

  function modelInput(role) {
    return row(edit.editing.endsWith(".label") ? tr`역할 이름` : tr`모델 이름`, [
      div().w(260).on_key_down((ev, cx) => { if (["escape", "esc"].includes(String(ev?.key ?? "").toLowerCase())) onCancelModel(cx); })
        .id(`model-input-${role}`)
        .child(Input.new(edit.input).w_full().h(26).px(6).py(2).rounded(4).bg("#1E293B").border(1).border_color("#38BDF8").text_size(11).text_color("#F8FAFC")),
      button(`model-save-${role}`, saving ? tr`저장 중…` : tr`저장`, { disabled: saving, onClick: onSaveModel }),
      button(`model-cancel-${role}`, tr`닫기`, { onClick: onCancelModel }),
    ]);
  }

  const heading = (text, right) => h_flex().w_full().justify_between().items_center().pt(4)
    .child(div().text_size(14).font_semibold().text_color(fg).child(text)).when(Boolean(right), (el) => el.child(right));

  return page([
    heading(tr`사용 한도`, h_flex().gap(8).items_center()
      .child(note(limits?.loading ? tr`읽는 중…` : limits?.at ? tr`${formatDuration(model.now - limits.at)} 전 확인` : ""))
      .child(button("limits-refresh", tr`새로 읽기`, { disabled: Boolean(limits?.loading), onClick: onRefreshLimits }))),
    h_flex().w_full().gap(10).items_stretch().flex_wrap().children(Object.keys(catalog.ais).map((ai) => limitCard(limits, ai, { theme, now: model.now }))),
    heading(tr`${model.project?.name ?? tr`프로젝트`} 팀 구성`, h_flex().gap(8).items_center()
      .child(note(applying ? tr`적용하는 중… 최대 몇 분 걸립니다` : team.uncommitted || stale.length ? tr`아직 적용하지 않은 변경이 있습니다` : ""))
      .child(button("team-apply", tr`적용`, { active: false, disabled: saving, onClick: onApply, strong: Boolean(team.uncommitted || stale.length) }))),
    ...(applied ? [v_flex().w_full().gap(3).p(10).rounded(6).bg(withAlpha(applied.ok ? "#22C55E" : "#EF4444", "1A")).border(1).border_color(withAlpha(applied.ok ? "#22C55E" : "#EF4444", "66"))
      .children(applied.lines.map((line) => note(line, fg)))] : []),

    ...(edit?.error ? [note(edit.error, "#EF4444")] : []),
    ...(team.uncommitted ? [note(tr`적용을 누르면 .hc/team.json 만 지금 브랜치에 커밋하고, 설정이 바뀐 봇만 닫았다가 새로 띄웁니다(그 봇의 대화는 사라집니다). 작업 중인 봇은 그대로 둡니다.`, "#F59E0B")] : []),
    ...(team.settings ? [] : [note(tr`설정 파일이 없어 기본값을 보여 줍니다. 하나를 바꾸면 .hc/team.json 을 만듭니다.`)]),
    v_flex().w_full().px(12).rounded(8).bg(tc(theme, "surface", "#15192A")).border(1).border_color(tc(theme, "border", "#28304A"))
      .child(h_flex().w_full().h(30).gap(10).items_center().children(COLS.map(([name], i) => cell(i, note(name)))))
      .children(Object.keys(settings.roles).map(roleRow))
      .child(h_flex().w_full().py(9).gap(6).items_center().flex_wrap().border_t(1).border_color(tc(theme, "border", "#28304A"))
        .child(note(tr`역할 추가`))
        .children(NEW_ROLES.map(([prompt, text]) => button(`role-add-${prompt}`, `+ ${tr(text)}`, { disabled: saving || !canRoles, onClick: (cx) => onSet(`roles.${nextKey(prompt)}.prompt`, prompt, cx) })))
        .child(note(canRoles ? tr`새 봇은 PM이 .hc/up.sh(Windows .hc\\up.ps1)를 실행할 때 뜹니다. 함께 일할 수는 아래 동시 위임에서 정합니다.` : tr`이 프로젝트의 팀 템플릿이 옛 버전이라 역할을 추가하거나 이름을 바꿀 수 없습니다. init.mjs --update 로 갱신하세요.`))),
    sectionCard(tr`운영 방식`, [
      ...TEAM_CHOICES.map(([key, label, options]) => choices(key, tr(label), options, settings[key])),
      note(tr`다음 지시부터 적용됩니다. 병렬과 독립 검토는 지침이며 도구가 강제하지 않습니다.`),
    ], theme),
  ]);
}
