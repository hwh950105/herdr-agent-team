// Agent HQ 사무실 화면: 햇살 드는 한 공간(벽·작업석·서버실·카페). 그림 조각은 office-art.js, 여기는 배치와 상태.
import { div } from "gpui-kit";
import { Input, h_flex, v_flex } from "gpui-base";
import { DUCK_CENTER, duckMood, duckWidth, speciesOf } from "./duck.js";
import {
  INK, PAPER, armchair, bookshelf, cafeBar, chair, daylight, desk, deskProp, easel, floor,
  lamp, monitor, paperPile, plant, r, roundTable, rug, snap, sunbeam, windowPane,
} from "./office-art.js";
import {
  checkBadge,
  clip,
  darkenHex,
  formatAgo,
  linkColor,
  safeId,
  stateColor,
  stateLabel,
  tc,
  withAlpha,
} from "./ui-common.js";
import { suiteLight } from "./model.js";

const FLIGHT_MS = 1400;
const FIG_H = 60;
const STATION_H = 172; // 말풍선 54 + 캐릭터 + 책상
const DESK_Y = 104;
const SEATS = ["pm", "table", "art", "dev1", "dev2", "qa"]; // 3열 2행. table은 회의 탁자

/** 벽(위)·작업석 6칸·서버실·카페의 자리. 좁으면 서버실과 카페가 작업석 아래로 내려간다. */
function layoutOf(W, H) {
  const narrow = W < 700, pad = 12;
  const wallH = narrow ? 300 : 184;
  const sideW = narrow ? W - pad * 2 : Math.max(268, snap(W * 0.31));
  const deskW = narrow ? W - pad * 2 : W - sideW - pad * 3;
  const top = wallH + 12;
  const bottomH = narrow ? 352 : 0;
  const deskH = Math.max(narrow ? STATION_H * 2 + 40 : 536, H - top - pad - (narrow ? bottomH + pad : 0));
  const canvasH = Math.max(H, top + deskH + pad + (narrow ? bottomH + pad : 0));
  const seats = {};
  SEATS.forEach((key, i) => {
    seats[key] = { x: pad + (i % 3) * (deskW / 3), y: top + Math.floor(i / 3) * (deskH / 2), w: deskW / 3, h: deskH / 2 };
  });
  const srvH = Math.max(176, snap(deskH * 0.36));
  const y2 = top + deskH + pad, half = snap((W - pad * 3) / 2);
  return {
    narrow, wallH, canvasH, seats,
    server: narrow ? { x: pad, y: y2, w: half, h: bottomH } : { x: W - sideW - pad, y: top, w: sideW, h: srvH },
    lounge: narrow
      ? { x: pad * 2 + half, y: y2, w: W - pad * 3 - half, h: bottomH }
      : { x: W - sideW - pad, y: top + srvH + pad, w: sideW, h: deskH - srvH - pad },
  };
}

const sign = (x, y, text, color) => h_flex().absolute().left(x).top(y).px(7).py(2).gap(5).items_center().rounded(4).bg(PAPER).border(1).border_color("#D9C7A6")
  .child(div().w(6).h(6).rounded(3).bg(color))
  .child(div().text_size(10).font_bold().text_color(INK).whitespace_nowrap().child(text));

function drawSuiteLight(x, y, w, model, animate) {
  const [lit, text] = suiteLight(model);
  const cx = Math.round(w / 2);
  const bulbs = [["red", "#EF4444"], ["yellow", "#FACC15"], ["green", "#22C55E"]].map(([key, color], i) => {
    const bulb = div().absolute().left(cx - 11).top(10 + i * 27).w(22).h(22).rounded(11).bg(lit === key ? color : "#4B4A55");
    return lit === key && key !== "green" && animate ? bulb.loop("opacity", { from: 0.45, to: 1, period: 1600 }) : bulb;
  });
  return div().id("office-suite").absolute().left(x).top(y).w(w).h(146).children([
    r(cx - 20, 0, 40, 94, "#2B2A33"), r(cx - 16, 4, 32, 86, "#383742"), ...bulbs,
    v_flex().absolute().left(0).top(98).w(w).items_center()
      .child(div().text_size(9).font_bold().text_color(INK).text_center().child(text))
      .child(div().text_size(9).text_color("#6B5B4B").child(model?.suite?.ms ? formatAgo(model.now, model.suite.ms) : "")),
  ]);
}

const BOARD = [["pending", "대기", "#FDE68A"], ["working", "진행", "#BFDBFE"], ["review", "검토", "#FBCFE8"], ["closed", "완료", "#BBF7D0"]];
function drawBoard(x, y, w, h, board) {
  const colW = Math.floor((w - 20) / 4), max = Math.max(1, Math.floor((h - 46) / 22));
  return div().id("office-board").absolute().left(x).top(y).w(w).h(h).bg("#A9713F").child(
    h_flex().absolute().left(5).top(5).w(w - 10).h(h - 10).bg("#F3E3C6").px(5).py(5).items_start().children(
      BOARD.map(([key, label, color]) => {
        const list = board?.[key] ?? [];
        const shown = list.length > max ? max - 1 : list.length;
        return v_flex().w(colW).flex_none().px(2).gap(3)
          .child(h_flex().gap(4).items_center().child(div().text_size(10).font_bold().text_color(INK).child(label)).child(div().text_size(10).font_bold().text_color("#9A5B2C").child(String(list.length))))
          .children(list.slice(0, shown).map((task) => div().w_full().h(19).px(4).py(3).bg(!task.closed && (task.report?.verdict === "불합격" || ["failed", "blocked"].includes(task.state)) ? "#FCA5A5" : color)
            .text_size(9).text_color(INK).truncate().child(task.goal || task.id)))
          .when(list.length > shown, (el) => el.child(div().text_size(9).text_color("#7C6248").child(`외 ${list.length - shown}개`)));
      }),
    ),
  );
}

// 벽 화면: 실제 저장소 정보(브랜치·원격 차이·변경 수·수정 중인 파일)
const GIT_CHANGES = [
  ["modified", "수정", "#F59E0B"],
  ["added", "추가", "#22C55E"],
  ["deleted", "삭제", "#EF4444"],
  ["untracked", "미추적", "#94A3B8"],
  ["conflicted", "충돌", "#F43F5E"],
];
function drawGitRoom(box, model) {
  const git = model?.git;
  const panel = v_flex()
    .id("office-git")
    .absolute()
    .left(box.x)
    .top(box.y)
    .w(box.w)
    .h(box.h)
    .p(6)
    .gap(4)
    .rounded(4)
    .bg("#0B1222")
    .border(4)
    .border_color("#2B2A33")
    .overflow_hidden();
  if (!git) return panel.child(div().text_size(10).text_color("#94A3B8").child("Git 저장소가 아니거나 정보를 읽지 못했습니다."));
  const ch = git.changes ?? {};
  const sync = git.ahead == null ? "원격 없음" : `↑${git.ahead} ↓${git.behind}`;
  const chips = GIT_CHANGES.filter(([k]) => ch[k]).map(([k, label, color]) =>
    div().flex_none().px(5).py(1).rounded(3).bg(withAlpha(color, "26")).border(1).border_color(withAlpha(color, "88"))
      .text_size(9).font_semibold().text_color(color).child(`${label} ${ch[k]}`));
  // 지금 수정 중인 파일(git status --porcelain 줄: 앞 2글자 상태 + 경로). 칸이 모자라면 "외 N개".
  const maxFiles = Math.max(1, Math.floor((box.h - 80) / 20));
  const files = Array.isArray(git.files) ? git.files : [];
  const total = GIT_CHANGES.reduce((n, [k]) => n + (ch[k] ?? 0), 0);
  const fileColor = (code) => (code === "??" ? "#94A3B8" : code.includes("U") ? "#F43F5E" : code.includes("D") ? "#EF4444" : code.includes("A") ? "#22C55E" : "#F59E0B");
  return panel
    .child(
      h_flex().w_full().gap(6).items_center()
        .child(div().flex_initial().min_w(0).px(6).py(2).rounded(3).bg("#14532D").border(1).border_color("#22C55E").text_size(11).font_bold().text_color("#BBF7D0").truncate()
          .child(`${git.branch}${git.worktree ? " (worktree)" : ""}`))
        .child(div().flex_none().text_size(10).font_semibold().text_color(git.ahead || git.behind ? "#FBBF24" : "#94A3B8").child(sync)),
    )
    .child(h_flex().gap(4).flex_wrap().children(chips.length ? chips : [div().text_size(9).text_color("#64748B").child("변경 없음")]))
    .children(
      files.slice(0, maxFiles).map((line) => {
        const code = line.slice(0, 2);
        const color = fileColor(code);
        return h_flex().gap(6).items_center().px(5).py(1).rounded(3).bg("#F8FAFC12").border_l(2).border_color(color).overflow_hidden()
          .child(div().flex_none().w(16).text_size(9).font_bold().text_color(color).child(code.trim() || "M"))
          .child(div().flex_1().min_w(0).text_size(9).text_color("#E2E8F0").truncate().child(line.slice(3)));
      }),
    )
    .when(total > maxFiles, (el) => el.child(div().text_size(9).text_color("#64748B").child(`외 ${total - Math.min(maxFiles, files.length)}개`)));
}

// 인프라실 랙 3개: 실행 중인 서버(roles.json의 server 역할)가 앞에서부터 한 칸씩 차지해 녹색으로 켜지고,
// 나머지 칸은 평소처럼 여러 색 불이 깜빡이는 장식 랙으로 보인다. 켜진 랙 클릭은 팀원과 같다(선택·더블 클릭 터미널). 4개 이상이면 마지막 랙에 +N.
const RACK_SLOTS = 3;
const IDLE_LEDS = ["#22C55E", "#38BDF8", "#F59E0B", "#22C55E"];
function drawServerRacks(box, servers, { animate, selected, onSelect, onOpen }) {
  const active = servers.filter((m) => m.state !== "ERROR" && m.state !== "OFFLINE");
  const rackW = 44, gap = 14, on = "#22C55E";
  const rackH = Math.min(116, snap(box.h - 76));
  const startX = snap(box.x + (box.w - (RACK_SLOTS * rackW + (RACK_SLOTS - 1) * gap)) / 2);
  const ry = snap(box.y + box.h - rackH - 30);
  const rows = Math.min(6, Math.floor((rackH - 16) / 16));
  const out = [];
  for (let i = 0; i < RACK_SLOTS; i++) {
    const m = active[i] ?? null;
    const units = [];
    for (let k = 0; k < rows; k++) {
      // 빈 랙은 예전 장식 랙처럼 여러 색 불이 깜빡이고, 서버가 켜진 랙은 녹색으로만 깜빡인다.
      const led = r(6, 12 + k * 16, 4, 4, m ? on : IDLE_LEDS[(i + k) % IDLE_LEDS.length]);
      const period = m ? 600 + ((i * 170 + k * 230) % 600) : 520 + ((i * 190 + k * 270) % 700);
      units.push(
        r(4, 10 + k * 16, rackW - 8, 8, "#0F172A"),
        animate ? led.loop("opacity", { from: m ? 0.25 : 0.2, to: 1, period, easing: "ease-in-out" }) : led,
        r(14, 12 + k * 16, rackW - 22, 4, "#334155"),
      );
    }
    const isSelected = m != null && selected === m.id;
    const rack = div().relative().w(rackW).h(rackH).bg("#1E293B")
      .border(isSelected ? 2 : 1).border_color(isSelected ? "#F8FAFC" : m ? on : "#0F172A").children(units);
    let el = v_flex().id(`office-rack-${i}`).absolute().left(startX + i * (rackW + gap) - 8).top(ry).w(rackW + 16).items_center().gap(3).child(rack);
    if (m) {
      const extra = i === RACK_SLOTS - 1 && active.length > RACK_SLOTS ? ` +${active.length - RACK_SLOTS}` : "";
      const name = (m.name ?? m.id).replace(/^.*-(?=[^-]+$)/, "") + extra; // 프로젝트 접두사를 뗀 끝 이름(dev 등)
      el = el
        .on_click((e, cxArg) => {
          onSelect?.(m.id, cxArg);
          if ((e?.click_count ?? 1) >= 2) onOpen?.(m.id, cxArg);
        })
        .child(div().px(4).py(1).max_w(rackW + 16).rounded(4).bg("#0B1020E6").border(1).border_color(on)
          .text_size(9).font_semibold().text_color("#E2E8F0").truncate().child(name));
    }
    out.push(el);
  }
  return out;
}

function targetZoneFor(member) {
  if (member.role?.zone === "server") return "server"; // 서버는 상태와 관계없이 서버실 랙으로
  // PM을 뺀 팀원은 실제로 움직일 때(작업·테스트·소통)와 사람이 봐야 할 때(승인 필요·오류)만 자리에 있고, 나머지는 카페에서 쉰다.
  if (!member.lead && ["IDLE", "COMPLETED", "WAITING"].includes(member.state)) return "lounge";
  return "desk";
}

// 소통 말풍선: 윗줄은 누가 누구에게, 아랫줄은 내용. 자기와 관련된 가장 최근 지시·보고를 쓴다.
function talkBubble(model, memberId) {
  const mine = (e) => e.from === memberId || e.to === memberId;
  const hit = (model?.links ?? []).find(mine) ?? (model?.events ?? []).find(mine);
  if (!hit) return { text: "소통 중", color: "#F59E0B" };
  const label = (id) => {
    const m = (model?.members ?? []).find((x) => x.id === id);
    return m?.lead ? "PM" : (m?.role?.label ?? m?.name ?? "").split(" · ")[0];
  };
  return { head: [hit.from, hit.to].map(label).filter(Boolean).join(" → "), text: clip(hit.text || "소통 중", 20), color: linkColor(hit.type, resolveLinkStatus(hit, model)) };
}

// "...!!!"를 잘라 보이는 폭만 왕복시켜 ". → .. → ... → ...!!!"로 보이게 한다(네이티브 loop, 다시 그리기 없음).
// 팀원마다 주기를 조금씩 달리해 동시에 깜빡이지 않게 한다.
function typingDots(idx, animate) {
  const text = div().text_size(18).font_bold().whitespace_nowrap().child("...!!!");
  if (!animate) return div().w(18).h(26).overflow_hidden().child(text);
  return div().h(26).overflow_hidden().child(text)
    .loop("width", { from: 6, to: 30, period: 2400 + (idx % 3) * 400, easing: "linear" });
}

function memberVisual(member, model) {
  const now = model?.now ?? Date.now();
  switch (member.state) {
    // 일하는 동안은 말 대신 점·느낌표만(". .. ... !!!"), 테스트는 보라색.
    case "WORKING":
      return { mood: "stab", bubble: { dots: true, text: "...", color: "#38BDF8" } };
    case "TESTING":
      return { mood: "stab", bubble: { dots: true, text: "...", color: "#A855F7" } };
    case "COMMUNICATING":
      return {
        mood: "stab",
        bubble: talkBubble(model, member.id),
      };
    case "WAITING":
      return { mood: "content", bubble: { text: "⏳ 대기", color: "#EAB308" } };
    case "BLOCKED":
      return { mood: "angry", bubble: { text: "! 승인 필요", color: "#EF4444" } };
    case "ERROR":
      return { mood: "scowl", bubble: { text: "오류", color: "#EF4444" } };
    case "COMPLETED":
      return { mood: "happy", bubble: { text: "완료", color: "#22C55E" } };
    case "IDLE": {
      const waited = member.since_ms != null ? now - member.since_ms : 0;
      return { mood: waited > 120000 ? "snooze" : "content", bubble: null };
    }
    case "OFFLINE":
    default:
      return { mood: null, bubble: null };
  }
}

// 지시·보고 서류. landed가 false면 보낸 자리에 그리고, 다음 그리기에서 받는 자리로 옮기면 transition이 날려 보낸다.
// loop는 왕복이라 방향이 헷갈려 쓰지 않는다.
function drawDelivery(doc, fromPt, toPt, color, { landed, animate }) {
  const at = landed ? toPt : fromPt;
  const line = (y, w) => r(4, y, w, 2, "#64748B");
  const el = div().id(safeId("office-doc-", doc.key)).absolute()
    .left(at.x + 34 + doc.slot * 8).top(at.y - 6 - doc.slot * 4)
    .w(20).h(24).rounded(2).bg("#F8FAFC").border(1).border_color(color)
    .children([r(0, 0, 18, 6, color), line(10, 10), line(14, 10), line(18, 6)]);
  return animate
    ? el.transition("left", { duration: FLIGHT_MS, easing: "ease-in-out" }).transition("top", { duration: FLIGHT_MS, easing: "ease-in-out" })
    : el;
}

function resolveLinkStatus(link, model) {
  if (link.status) return link.status;
  if (link.type !== "report") return null;
  const events = Array.isArray(model?.events) ? model.events : [];
  const ev = events.find((e) => e.id === link.id && e.type === "report" && e.status);
  if (ev?.status) return ev.status;
  const tasks = Array.isArray(model?.tasks) ? model.tasks : [];
  const t = tasks.find((tk) => tk.id === link.id);
  return t?.report?.status ?? null;
}

function renderCompactList(model, { selected, theme, onSelect, onOpen }) {
  const bg = tc(theme, "canvas", "#0F1322");
  const cardBg = tc(theme, "surface", "#161B2E");
  const border = tc(theme, "border", "#2B344D");
  const fg = tc(theme, "foreground", "#E2E8F0");
  const muted = tc(theme, "muted", "#94A3B8");
  const members = Array.isArray(model?.members) ? model.members : [];

  return v_flex()
    .id("office-compact-root")
    .size_full()
    .bg(bg)
    .p(10)
    .gap(6)
    .overflow_y_scrollbar()
    .child(
      div()
        .text_size(12)
        .font_semibold()
        .text_color(muted)
        .child("팀원 현황 (좁은 화면)"),
    )
    .children(
      members.map((m) => {
        const isSel = selected === m.id;
        const stCol = stateColor(m.state, theme);
        const roleCol = m.role?.color ?? "#94A3B8";
        return h_flex()
          .id(safeId("office-compact-", m.id))
          .w_full()
          .px(10)
          .py(8)
          .gap(8)
          .items_center()
          .justify_between()
          .bg(isSel ? tc(theme, "selected", "#1E293B") : cardBg)
          .rounded(6)
          .border(isSel ? 2 : 1)
          .border_color(isSel ? "#F8FAFC" : withAlpha(roleCol, "88"))
          .when(m.state === "OFFLINE", (el) => el.opacity(0.6))
          .hover((s) => s.bg(tc(theme, "hover", "#1E263D")))
          .on_click((e, cx) => {
            onSelect?.(m.id, cx);
            if ((e?.click_count ?? 1) >= 2) onOpen?.(m.id, cx);
          })
          .child(
            h_flex()
              .flex_1()
              .min_w(0)
              .gap(8)
              .items_center()
              .child(div().w(8).h(8).rounded(4).bg(roleCol).flex_none())
              .child(
                v_flex()
                  .flex_1()
                  .min_w(0)
                  .child(
                    div()
                      .text_size(12)
                      .font_semibold()
                      .text_color(fg)
                      .truncate()
                      .child(m.name || m.role?.agent || m.id),
                  )
                  .child(
                    div()
                      .text_size(10)
                      .text_color(muted)
                      .truncate()
                      .child(m.role?.label ?? ""),
                  ),
              ),
          )
          .child(
            h_flex()
              .flex_none()
              .px(6)
              .py(2)
              .gap(4)
              .items_center()
              .rounded(4)
              .bg(withAlpha(stCol, "26"))
              .child(div().w(6).h(6).rounded(3).bg(stCol))
              .child(
                div()
                  .text_size(11)
                  .font_semibold()
                  .text_color(stCol)
                  .child(stateLabel(m.state)),
              ),
          );
      }),
    );
}

const clickable = (el, id, onSelect, onOpen) => el.on_click((e, cx) => {
  onSelect?.(id, cx); // 한 번 클릭: 선택(오른쪽 상세)
  if ((e?.click_count ?? 1) >= 2) onOpen?.(id, cx); // 더블 클릭: 터미널 팝업
});

function bubbleOf(vis, idx, animate, w, big) {
  if (!vis.bubble) return null;
  const { color, head, dots, text } = vis.bubble;
  return div().px(big ? 12 : 7).py(big ? 4 : 2).max_w(w).rounded(big ? 8 : 6)
    .bg(big ? color : "#FFFFFF").border(2).border_color(color)
    .text_size(big ? 22 : 10).font_semibold().text_color(big ? "#FFFFFF" : INK)
    .when(big, (el) => el.flex_none().whitespace_nowrap()) // 승인 필요: 바로 보이게 크게, 자르지 않는다
    .when(!big && !dots, (el) => el.truncate())
    .when(Boolean(head), (el) => el.child(div().text_size(9).text_color("#6B5B4B").truncate().child(head)))
    .child(dots ? typingDots(idx, animate) : text);
}

function figureOf(m, mood, animate) {
  const color = m.role?.color ?? "#94A3B8";
  return duckMood(mood, FIG_H, {
    species: m.role?.species ?? speciesOf(m.app ?? m.ai ?? "claude"),
    colors: { body: color, shade: darkenHex(color, 0.72) },
    still: !animate,
  });
}

function nameplate(m, w, isSelected, away) {
  const check = m.state === "OFFLINE" ? null : checkBadge(m.task);
  return v_flex().w(w).items_center().gap(2)
    .child(div().px(6).py(1).max_w(w).rounded(3).bg(isSelected ? INK : PAPER).border(2).border_color(m.role?.color ?? "#94A3B8")
      .text_size(10).font_bold().text_color(isSelected ? "#FFFFFF" : away ? "#7C6F64" : INK).truncate().child(m.state === "OFFLINE" ? `${m.name || m.id} · 자리 비움` : m.name || m.id))
    .when(Boolean(check) && !away, (el) => el.child(div().px(4).rounded(3).bg("#2B2A33").max_w(w).text_size(9).text_color(check.color).truncate().child(check.text)));
}

/** 작업석 하나. present가 false면 의자와 꺼진 모니터만 남는다(휴게 중·자리 비움). */
function drawStation(cell, key, m, { present, model, idx, selected, animate, onSelect, onOpen }) {
  const w = Math.min(208, Math.floor(cell.w) - 4), cx = Math.round(w / 2);
  const dw = Math.min(176, w - 8), dx = Math.round(cx - dw / 2);
  const x = Math.round(cell.x + (cell.w - w) / 2), y = Math.round(cell.y + Math.max(0, (cell.h - STATION_H) / 2));
  const color = m.role?.color ?? "#94A3B8";
  const vis = present ? memberVisual(m, model) : { mood: null, bubble: null };
  const bubble = bubbleOf(vis, idx, animate, w, m.state === "BLOCKED");
  const isSelected = selected === m.id && (present || m.state === "OFFLINE"); // 쉬는 중이면 카페 쪽만 강조한다
  const figLeft = Math.round(cx - duckWidth(FIG_H) * DUCK_CENTER);
  const pile = key === "pm" ? model.board?.review?.length ?? 0 : 0;
  let el = div().id(safeId(present || m.state === "OFFLINE" ? "office-member-" : "office-seat-", m.id)).absolute().left(x).top(y).w(w).h(STATION_H)
    .when(isSelected, (s) => s.rounded(8).bg("#FFFFFF66").border(2).border_color("#FFFFFF"))
    .children(chair(cx, DESK_Y - 34, color))
    .when(present, (s) => s.child(div().absolute().left(figLeft).top(DESK_Y - FIG_H + 8).child(figureOf(m, vis.mood, animate))))
    .children(desk(dx, DESK_Y, dw, color, present));
  if (dw >= 128) el = el.children(monitor(dx + 4, DESK_Y + 6, key, color, present, animate));
  el = el.children(pile ? paperPile(dx + dw - 40, DESK_Y + 6, pile) : deskProp(dx + dw - 30, DESK_Y + 6, key));
  if (bubble) el = el.child(v_flex().absolute().left(0).top(0).w(w).h(DESK_Y - FIG_H + 4).items_center().justify_end().child(bubble));
  if (pile) el = el.child(div().absolute().left(dx + dw - 60).top(DESK_Y - 8 - Math.min(9, pile) * 5).px(4).rounded(3).bg("#D94F3D").text_size(9).font_bold().text_color("#FFFFFF").whitespace_nowrap().child(`확인할 보고 ${pile}`));
  el = clickable(el.child(div().absolute().left(dx).top(DESK_Y + 21).child(nameplate(m, dw, isSelected, !present))), m.id, onSelect, onOpen);
  return { el, at: { x: x + cx, y: y + DESK_Y } };
}

function drawLoungeSeat(cell, m, { model, idx, selected, animate, onSelect, onOpen }) {
  const w = Math.floor(cell.w), cx = Math.round(w / 2), top = 26;
  const x = Math.round(cell.x), y = Math.round(cell.y);
  const chairs = armchair(cx, top + 6, ["#E9A03B", "#5AA9A0", "#D97757", "#7C9CCB"][idx % 4]);
  if (!m) return { el: div().absolute().left(x).top(y).w(w).h(112).children(chairs) };
  const vis = memberVisual(m, model), isSelected = selected === m.id;
  const bubble = bubbleOf(vis, idx, animate, w, false);
  const el = div().id(safeId("office-member-", m.id)).absolute().left(x).top(y).w(w).h(116)
    .when(isSelected, (s) => s.rounded(8).bg("#FFFFFF66").border(2).border_color("#FFFFFF"))
    .children(chairs)
    .child(div().absolute().left(Math.round(cx - duckWidth(FIG_H) * DUCK_CENTER)).top(top).child(figureOf(m, vis.mood ?? "content", animate)))
    .when(Boolean(bubble), (s) => s.child(v_flex().absolute().left(0).top(0).w(w).items_center().child(bubble)))
    .child(div().absolute().left(2).top(top + 58).child(nameplate(m, w - 4, isSelected, false)));
  return { el: clickable(el, m.id, onSelect, onOpen), at: { x: x + cx, y: y + 64 } };
}

function drawWall(L, W, model, light, animate) {
  const { wallH, narrow } = L, y = 14, h = 146;
  const out = [r(0, 0, W, wallH, "#F6EAD3"), r(0, 0, W, 6, "#E8D5B2"), r(0, wallH - 14, W, 14, "#FFFFFF"), r(0, wallH - 2, W, 4, "#B98D5B")];
  const lightW = 88;
  if (narrow) {
    out.push(...windowPane(16, y, W - lightW - 40, 122, light, animate));
    out.push(drawSuiteLight(W - lightW - 12, y, lightW, model, animate));
    const bw = Math.floor((W - 34) * 0.56);
    return { out, board: { x: 12, y: 158, w: bw, h: 122 }, git: { x: 22 + bw, y: 158, w: W - 34 - bw, h: 122 } };
  }
  const boardW = Math.min(380, Math.max(268, snap(W * 0.33))), gitW = Math.min(320, Math.max(212, snap(W * 0.26)));
  const winW = W - boardW - gitW - lightW - 12 * 5 - 4;
  const n = winW > 380 ? 2 : 1, each = Math.floor((winW - (n - 1) * 16) / n);
  for (let i = 0; i < n; i++) if (each >= 60) out.push(...windowPane(16 + i * (each + 16), y, each, h, light, animate, i));
  const bx = 16 + winW + 12;
  out.push(drawSuiteLight(bx + boardW + 6, y, lightW, model, animate));
  return { out, board: { x: bx, y, w: boardW, h }, git: { x: bx + boardW + 6 + lightW + 6, y, w: gitW, h } };
}

export function officeView(
  model,
  {
    width,
    height,
    selected,
    animate = true,
    deliveries = [],
    landed = new Set(),
    theme,
    onSelect,
    onOpen,
    totoName = "토토",
    totoEditing = false,
    totoInput = null,
    onEditToto,
    onSaveToto,
    onCancelToto,
  } = {},
) {
  const W = Math.max(200, Math.round(width || 800));
  const H = Math.max(200, Math.round(height || 560));
  const bg = tc(theme, "canvas", "#0E1220");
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
      .id("office-empty")
      .size_full()
      .bg(bg)
      .items_center()
      .justify_center()
      .p(20)
      .gap(8)
      .child(
        div()
          .text_size(14)
          .font_semibold()
          .text_color(model?.ok === false ? "#EF4444" : fg)
          .child(msg),
      )
      .child(
        div()
          .text_size(12)
          .text_color(muted)
          .child(model && model.ok !== false && model.error
            ? "새 프로젝트라면 위의 개발 화면에서 터미널을 열고 node .hc/up.mjs pm 을 실행하세요. 이미 팀이 있으면 왼쪽에서 그 Workspace를 고르세요."
            : "Herdr Core가 실행되고 에이전트가 연결되면 사무실이 표시됩니다."),
      );
  }

  if (W < 420) {
    return renderCompactList(model, { selected, theme, onSelect, onOpen });
  }

  const L = layoutOf(W, H);
  const { canvasH, wallH, seats, server: srv, lounge } = L;
  const light = daylight(model.now);
  const wall = drawWall(L, W, model, light, animate);

  const resting = [], serving = [], atDesk = new Map(), extra = [], owner = new Map();
  for (const m of members) {
    const zone = targetZoneFor(m);
    if (zone === "server") { serving.push(m); continue; }
    const key = SEATS.includes(m.role?.key) && m.role.key !== "table" ? m.role.key : null;
    if (key && !owner.has(key)) owner.set(key, m);
    if (zone === "lounge") resting.push(m);
    else if (key && owner.get(key) === m) atDesk.set(key, m);
    else extra.push(m); // 같은 역할이 둘 이상이면 카페에 함께 앉는다
  }

  // 바닥과 고정 가구
  const layers = [...floor(0, wallH, W, canvasH - wallH), ...wall.out, ...sunbeam(24, wallH + 2, Math.min(220, snap(W * 0.2)), light)];
  for (const key of SEATS) {
    const c = seats[key];
    const color = key === "table" ? "#E9C46A" : owner.get(key)?.role?.color ?? "#A8A29E";
    const rw = snap(Math.min(232, c.w - 12)), rh = key === "table" ? 136 : 112;
    if (key !== "art" || owner.has("art")) layers.push(...rug(snap(c.x + (c.w - rw) / 2), snap(c.y + c.h / 2 - (key === "table" ? 68 : 16)), rw, rh, color));
  }
  const t = seats.table, a = seats.art;
  layers.push(...roundTable(Math.round(t.x + t.w / 2), Math.round(t.y + t.h / 2 + 6)));
  if (!owner.has("art")) { // 아트가 없으면 책장과 화분이 있는 서가
    const bw = snap(Math.min(136, a.w - 48)), by = snap(a.y + a.h / 2 - 56);
    layers.push(...bookshelf(snap(a.x + 8), by, bw, 96), ...plant(snap(a.x + 16) + bw, by + 96, true));
  } else if (a.h > 230) layers.push(...easel(snap(a.x + a.w - 60), snap(a.y + 20)));
  if (seats.pm.h > 250) layers.push(...plant(snap(seats.pm.x + 18), snap(seats.pm.y + 66), true));

  // 서버실: 유리벽 안의 어두운 방
  layers.push(
    r(srv.x, srv.y, srv.w, srv.h, "#8FB8C9"), r(srv.x + 4, srv.y + 4, srv.w - 8, srv.h - 8, "#26384A"),
    r(srv.x + 4, srv.y + srv.h - 40, srv.w - 8, 36, "#1D2C3B"),
    r(srv.x + 4, srv.y + 4, 3, srv.h - 8, "#CDE9F2"), r(srv.x + srv.w - 40, srv.y + 4, 14, srv.h - 8, "#FFFFFF12"), r(srv.x + srv.w - 20, srv.y + 4, 6, srv.h - 8, "#FFFFFF12"),
    sign(srv.x + 12, srv.y + 10, "서버실", "#22D3EE"),
  );
  // 카페
  layers.push(...rug(lounge.x, lounge.y + 90, lounge.w, lounge.h - 92, "#5AA9A0"), ...cafeBar(lounge.x, lounge.y, lounge.w, light, animate));
  if (light.tint) layers.push(r(0, wallH, W, canvasH - wallH, light.tint));
  if (seats.pm.h > 250) layers.push(...lamp(snap(seats.pm.x + seats.pm.w - 32), snap(seats.pm.y + 24), light)); // 어두워진 바닥 위에서 켜진다

  const ctx = { model, selected, animate, onSelect, onOpen };
  const positions = new Map(), people = [];
  SEATS.forEach((key, idx) => {
    if (key === "table" || !owner.has(key)) return;
    const m = owner.get(key), present = atDesk.has(key) && m.state !== "OFFLINE";
    const { el, at } = drawStation(seats[key], key, m, { ...ctx, idx, present });
    people.push(el);
    positions.set(m.id, at);
  });
  const sitting = resting.concat(extra);
  const cols = sitting.length > 6 ? 4 : sitting.length > 4 || lounge.w >= 380 ? 3 : 2, rows = Math.max(2, Math.ceil(sitting.length / cols));
  const seatTop = lounge.y + 112, seatH = Math.min(150, (lounge.h - 116) / rows);
  for (let i = 0; i < Math.max(cols * 2, sitting.length); i++) {
    const cell = { x: lounge.x + 4 + (i % cols) * ((lounge.w - 8) / cols), y: seatTop + Math.floor(i / cols) * seatH, w: (lounge.w - 8) / cols };
    const { el, at } = drawLoungeSeat(cell, sitting[i] ?? null, { ...ctx, idx: i });
    people.push(el);
    if (at) positions.set(sitting[i].id, at);
  }

  const docEls = [];
  for (const doc of deliveries) {
    const fromPt = positions.get(doc.from);
    const toPt = positions.get(doc.to);
    if (!fromPt || !toPt) continue;
    docEls.push(drawDelivery(doc, fromPt, toPt, linkColor(doc.type, resolveLinkStatus(doc, model)), { landed: !animate || landed.has(doc.key), animate }));
  }

  // 인프라실 장식 봇(기본 이름 "토토"): 클릭 시 이름을 수정할 수 있다.
  const dummyH = Math.max(28, Math.min(40, Math.floor(srv.h * 0.3)));
  const dummyX0 = srv.x + 12;
  const dummyX1 = Math.max(dummyX0, srv.x + srv.w - 72); // 이름표 폭만큼 남긴다
  const displayTotoName = clip(totoName || "토토", 16);
  const dummyBase = v_flex()
    .id("office-dummy-toto")
    .absolute()
    .left(dummyX0)
    .top(srv.y + Math.max(28, srv.h - dummyH - 34))
    .items_center()
    .gap(2)
    .on_click((_e, clickCx) => onEditToto?.(clickCx))
    .child(duckMood("stab", dummyH, { species: "bot", colors: { body: "#64748B", shade: darkenHex("#64748B", 0.72) }, still: !animate }))
    .child(
      div()
        .px(6)
        .py(1)
        .rounded(4)
        .bg("#0B1020E6")
        .border(1)
        .border_color(totoEditing ? "#38BDF8" : "#64748B")
        .text_size(10)
        .font_semibold()
        .text_color("#E2E8F0")
        .child(displayTotoName),
    );
  // 랙 앞을 좌우로 순찰한다(네이티브 loop, 애니메이션 끄거나 이름 편집 중이면 멈춤).
  const dummyEl = !totoEditing && animate && dummyX1 > dummyX0
    ? dummyBase.loop("left", { from: dummyX0, to: dummyX1, period: 9000, easing: "ease-in-out" })
    : dummyBase;

  const edW = Math.min(224, Math.max(156, srv.w - 16));
  const edX = Math.max(8, Math.min(W - edW - 8, srv.x + Math.round((srv.w - edW) / 2)));
  const edY = Math.max(8, srv.y + 28);
  const totoEditorEl = totoEditing && totoInput
    ? v_flex()
        .id("office-toto-editor")
        .absolute()
        .left(edX)
        .top(edY)
        .w(edW)
        .p(8)
        .gap(6)
        .rounded(6)
        .bg("#0B1020F5")
        .border(1)
        .border_color("#38BDF8")
        .on_key_down((ev, keyCx) => {
          const k = String(ev?.key ?? "").toLowerCase();
          if (k === "escape" || k === "esc") onCancelToto?.(keyCx);
        })
        .child(
          div()
            .text_size(10)
            .font_semibold()
            .text_color("#94A3B8")
            .child("봇 이름 수정 (Enter 저장 · Esc 취소)"),
        )
        .child(
          Input.new(totoInput)
            .w(edW - 18)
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
        .child(
          h_flex()
            .gap(6)
            .justify_end()
            .child(
              div()
                .id("office-toto-cancel")
                .px(8)
                .py(3)
                .rounded(4)
                .bg("#334155")
                .text_size(10)
                .font_semibold()
                .text_color("#E2E8F0")
                .on_click((_e, clickCx) => onCancelToto?.(clickCx))
                .child("취소"),
            )
            .child(
              div()
                .id("office-toto-save")
                .px(8)
                .py(3)
                .rounded(4)
                .bg("#0284C7")
                .text_size(10)
                .font_semibold()
                .text_color("#F8FAFC")
                .on_click((_e, clickCx) => onSaveToto?.(clickCx))
                .child("저장"),
            ),
        )
    : null;

  const canvas = div()
    .relative()
    .w(W)
    .h(canvasH)
    .overflow_hidden()
    .children(layers)
    .child(drawBoard(wall.board.x, wall.board.y, wall.board.w, wall.board.h, model.board))
    .child(drawGitRoom(wall.git, model))
    .children(drawServerRacks(srv, serving, { animate, selected, onSelect, onOpen }))
    .child(dummyEl)
    .children(people)
    .children(docEls)
    .when(Boolean(totoEditorEl), (el) => el.child(totoEditorEl));

  if (canvasH > H) {
    return div()
      .id("office-scroll")
      .size_full()
      .bg("#DDB483")
      .overflow_y_scrollbar()
      .child(canvas);
  }

  return div()
    .id("office-root")
    .size_full()
    .bg("#DDB483")
    .overflow_hidden()
    .child(canvas);
}
