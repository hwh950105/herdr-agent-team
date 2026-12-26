// Agent HQ 사무실 화면 "미드나잇 스튜디오": 위쪽 벽(야경·작업 현황·Git), 아래 다섯 구역. 그림 조각은 office-art.js, 여기는 배치와 상태.
import { div } from "gpui-kit";
import { Input, h_flex, v_flex } from "gpui-base";
import { DUCK_CENTER, duckMood, duckWidth, speciesOf } from "./duck.js";
import { suiteLight } from "./model.js";
import {
  bookshelf, box, chairBack, coffeeTable, espressoBar, floorLamp, nightWindow, plant, pulse, r, shell, sofa, swatches, text, workdesk, zone, zoneLabel,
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
import { tr } from "./i18n.js";

const FLIGHT_MS = 1400;
const FIG_H = 56;
const DESK_Y = 100; // 작업석 안에서 책상 상판 위치(위 44px은 말풍선)
const STATION_H = 200;
const ISLAND = ["dev1", "dev2", "qa"]; // 추가한 역할(role.desk)은 그 뒤에 앉는다
const SEAT_W = 148, ISLAND_ROW = STATION_H + 8;
const islandCols = (w) => Math.max(3, Math.floor((w - 16) / SEAT_W));

/** 벽 세 칸과 구역 다섯 개의 자리. 좁으면 벽은 두 줄, 서버실·라운지는 맨 아래로 간다. seats는 개발 아일랜드의 자리 수. */
function layoutOf(W, H, seats) {
  const pad = 16, gap = 14, inner = W - pad * 2, y = 14, h = 172;
  if (W < 700) {
    const half = Math.floor((inner - gap) / 2), wallH = 396, y1 = wallH + 16, y2 = y1 + 246, devH = 34 + ISLAND_ROW * Math.ceil(seats / islandCols(inner)), y3 = y2 + devH + 14;
    return {
      wallH, canvasH: Math.max(H, y3 + 314),
      board: { x: pad, y, w: inner, h }, window: { x: pad, y: y + h + 10, w: half - 20, h }, git: { x: pad + half - 20 + gap, y: y + h + 10, w: inner - half + 20 - gap, h },
      pm: { x: pad, y: y1, w: half, h: 232 }, art: { x: pad + half + gap, y: y1, w: half, h: 232 }, dev: { x: pad, y: y2, w: inner, h: devH },
      server: { x: pad, y: y3, w: half, h: 298 }, lounge: { x: pad + half + gap, y: y3, w: half, h: 298 },
    };
  }
  const wallH = 213, y1 = wallH + 17, side = Math.round(inner * 0.305), left = inner - side - gap;
  const pmW = Math.round((left - gap) * 0.478), base = Math.max(536, H - y1 - 16), rows = Math.ceil(seats / islandCols(left));
  const h1 = Math.round((base - gap) * 0.43), h2 = Math.max(base - gap - h1, rows > 1 ? 34 + ISLAND_ROW * rows : 0), rest = h1 + gap + h2, y2 = y1 + h1 + gap;
  const winW = Math.round(inner * 0.27), boardW = Math.round(inner * 0.43);
  return {
    wallH, canvasH: Math.max(H, y1 + rest + 16),
    window: { x: pad, y, w: winW, h }, board: { x: pad + winW + gap, y, w: boardW, h },
    git: { x: pad + winW + boardW + gap * 2, y, w: inner - winW - boardW - gap * 2, h },
    pm: { x: pad, y: y1, w: pmW, h: h1 }, art: { x: pad + pmW + gap, y: y1, w: left - gap - pmW, h: h1 }, dev: { x: pad, y: y2, w: left, h: h2 },
    server: { x: pad + left + gap, y: y1, w: side, h: h1 }, lounge: { x: pad + left + gap, y: y2, w: side, h: h2 },
  };
}

const COLUMNS = [["pending", "대기", "#F59E0B"], ["working", "진행", "#3B82F6"], ["review", "검토", "#A855F7"], ["closed", "완료", "#22C55E"]];
const SUITE_COLORS = { green: "#4ADE80", yellow: "#FBBF24", red: "#F87171", off: "#94A3B8" };
/** 작업 현황 보드. 오른쪽 위는 마지막 통합 검사. */
function drawBoard(b, model, animate) {
  const { board } = model, [lit, label] = suiteLight(model), color = SUITE_COLORS[lit];
  const active = board ? board.pending.length + board.working.length + board.review.length : 0;
  const suiteW = Math.min(188, Math.round(b.w * 0.52)), colW = Math.floor((b.w - 16) / 4);
  const ago = model.suite?.ms ? ` · ${formatAgo(model.now, model.suite.ms)}` : "";
  const kids = [
    box(0, 0, b.w - 4, 30, "#1C2438", 4), text(10, 7, 56, tr`작업 현황`, 12, "#F1F5F9"), text(68, 9, 60, tr`${active}건 활성`, 10, "#94A3B8"),
    box(b.w - suiteW - 10, 5, suiteW, 20, withAlpha(color, "24"), 4, withAlpha(color, "73")),
    pulse(box(b.w - suiteW - 2, 11, 8, 8, color, 4), animate && lit !== "off"), text(b.w - suiteW + 11, 8, suiteW - 24, label.replace("검사", "통합 검사") + ago, 10, color),
  ];
  COLUMNS.forEach(([key, title, c], i) => {
    const list = board?.[key] ?? [], x = 6 + i * colW, w = colW - 4;
    kids.push(box(x, 36, w, b.h - 46, "#121826", 4, "#222C42"), box(x + 6, 43, 6, 6, c, 3), text(x + 15, 39, w - 40, tr(title), 10, "#CBD5E1"), text(x + w - 24, 39, 20, String(list.length), 10, c, "center"));
    list.slice(0, 2).forEach((task, j) => {
      const m = model.members.find((q) => q.id === task.target), y = 56 + j * 45, waiting = key === "working" && m?.state === "BLOCKED";
      const bad = waiting || (key === "review" && (task.report?.verdict === "불합격" || ["failed", "blocked"].includes(task.state)));
      const tc = bad ? "#F87171" : key === "closed" ? c : m?.role?.color ?? c;
      const tag = waiting ? tr`승인!` : bad ? tr(task.report?.verdict) || (task.state === "failed" ? tr`실패` : tr`막힘`) : key === "closed" ? task.check?.verified ? task.check.status : task.state === "released" ? tr`해제` : tr`확인` : m?.lead ? "PM" : (m?.role?.label ?? "-").split(" · ")[0];
      kids.push(
        box(x + 4, y, w - 8, 41, bad ? "#3A1D29" : "#1C2438", 4, bad ? "#EF4444A6" : "#28334D"), r(x + 4, y + 4, 3, 33, tc),
        text(x + 11, y + 4, w - 18, task.goal || task.id, 9, "#E2E8F0"),
        div().absolute().left(x + 11).top(y + 21).max_w(w - 20).px(5).py(1).rounded(3).bg("#0F172ABF").text_size(8).font_bold().text_color(tc).truncate().child(tag),
      );
    });
    if (list.length > 2) kids.push(text(x + 6, b.h - 26, w - 12, tr`외 ${list.length - 2}개`, 9, "#64748B"));
  });
  return box(b.x, b.y, b.w, b.h, "#161D2C", 6, "#7C5C3E", 2).id("office-board").overflow_hidden().children(kids);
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
    .p(8)
    .gap(4)
    .rounded(6)
    .bg("#0E131F")
    .border(2)
    .border_color("#2B3954")
    .overflow_hidden();
  if (!git) return panel.child(div().text_size(10).text_color("#94A3B8").child(tr`Git 저장소가 아니거나 정보를 읽지 못했습니다.`));
  const ch = git.changes ?? {};
  const sync = git.ahead == null ? tr`원격 없음` : `↑${git.ahead} ↓${git.behind}`;
  const chips = GIT_CHANGES.filter(([k]) => ch[k]).map(([k, label, color]) =>
    div().flex_none().px(5).py(1).rounded(3).bg(withAlpha(color, "26")).border(1).border_color(withAlpha(color, "88"))
      .text_size(9).font_semibold().text_color(color).child(`${tr(label)} ${ch[k]}`));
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
    .child(h_flex().gap(4).flex_wrap().children(chips.length ? chips : [div().text_size(9).text_color("#64748B").child(tr`변경 없음`)]))
    .children(
      files.slice(0, maxFiles).map((line) => {
        const code = line.slice(0, 2);
        const color = fileColor(code);
        return h_flex().gap(6).items_center().px(5).py(1).rounded(3).bg("#F8FAFC12").border_l(2).border_color(color).overflow_hidden()
          .child(div().flex_none().w(16).text_size(9).font_bold().text_color(color).child(code.trim() || "M"))
          .child(div().flex_1().min_w(0).text_size(9).text_color("#E2E8F0").truncate().child(line.slice(3)));
      }),
    )
    .when(total > maxFiles, (el) => el.child(div().text_size(9).text_color("#64748B").child(tr`외 ${total - Math.min(maxFiles, files.length)}개`)));
}

// 랙 3개: 실행 중인 서버(roles.json의 server 역할)가 앞에서부터 한 칸씩 차지해 녹색으로 켜지고, 나머지는 장식이다.
// 켜진 랙 클릭은 팀원과 같다(선택·더블 클릭 터미널). 4개 이상이면 마지막 랙에 +N. 랙 아래 바닥은 장식 봇이 다니는 길이다.
const RACK_SLOTS = 3;
function drawServerRacks(b, servers, { animate, selected, onSelect, onOpen }) {
  const active = servers.filter((m) => m.state !== "ERROR" && m.state !== "OFFLINE");
  const pitch = Math.floor((b.w - 24) / RACK_SLOTS), w = Math.min(72, pitch - 10), h = b.h - 34 - 66;
  const units = Math.max(1, Math.floor((h - 22) / 16));
  const out = [];
  for (let i = 0; i < RACK_SLOTS; i++) {
    const m = active[i] ?? null, isSelected = m != null && selected === m.id;
    const extra = i === RACK_SLOTS - 1 && active.length > RACK_SLOTS ? ` +${active.length - RACK_SLOTS}` : "";
    const name = m ? (m.name ?? m.id).replace(/^.*-(?=[^-]+$)/, "") + extra : tr`비어 있음`; // 프로젝트 접두사를 뗀 끝 이름
    const kids = [text(2, 3, w - 6, name, 9, m ? "#4ADE80" : "#64748B", "center")];
    for (let k = 0; k < units; k++) {
      const led = box(10, 23 + k * 16, 4, 4, m ? (k % 3 ? "#4ADE80" : "#38BDF8") : k % 4 === 1 ? "#F59E0B" : "#38BDF8", 2);
      kids.push(box(5, 19 + k * 16, w - 14, 12, "#0E1523", 2, "#23324B"), r(20, 24 + k * 16, w - 36, 2, "#1F2D45"),
        animate ? led.loop("opacity", { from: 0.25, to: 1, period: 1400 + ((i * 370 + k * 530) % 1600) }) : led);
    }
    const el = box(Math.round(b.x + 12 + pitch * (i + 0.5) - w / 2), b.y + 34, w, h, "#182234", 4, isSelected ? "#F8FAFC" : m ? "#22C55E" : "#2C3E5A", m ? 2 : 1).id(`office-rack-${i}`).children(kids);
    out.push(m ? clickable(el, m.id, onSelect, onOpen) : el);
  }
  return out;
}

function targetZoneFor(member) {
  if (member.role?.zone === "server") return "server"; // 서버는 상태와 관계없이 서버실 랙으로
  // PM을 뺀 팀원은 실제로 움직일 때(작업·테스트·소통)와 사람이 봐야 할 때(승인 필요·오류)만 자리에 있고, 나머지는 라운지에서 쉰다.
  if (!member.lead && ["IDLE", "COMPLETED", "WAITING"].includes(member.state)) return "lounge";
  return "desk";
}

// 소통 말풍선: 윗줄은 누가 누구에게, 아랫줄은 내용. 자기와 관련된 가장 최근 지시·보고를 쓴다.
function talkBubble(model, memberId) {
  const mine = (e) => e.from === memberId || e.to === memberId;
  const hit = (model?.links ?? []).find(mine) ?? (model?.events ?? []).find(mine);
  if (!hit) return { text: tr`소통 중`, color: "#F59E0B" };
  const label = (id) => {
    const m = (model?.members ?? []).find((x) => x.id === id);
    return m?.lead ? "PM" : (m?.role?.label ?? m?.name ?? "").split(" · ")[0];
  };
  return { head: [hit.from, hit.to].map(label).filter(Boolean).join(" → "), text: clip(hit.text || tr`소통 중`, 20), color: linkColor(hit.type, resolveLinkStatus(hit, model)) };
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
      return { mood: "content", bubble: { text: tr`⏳ 대기`, color: "#EAB308" } };
    case "BLOCKED":
      return { mood: "angry", bubble: { text: tr`! 승인 필요`, color: "#EF4444" } };
    case "ERROR":
      return { mood: "scowl", bubble: { text: tr`오류`, color: "#EF4444" } };
    case "COMPLETED":
      return { mood: "happy", bubble: { text: tr`완료`, color: "#22C55E" } };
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
        .child(tr`팀원 현황 (좁은 화면)`),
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

function clickable(el, id, onSelect, onOpen) {
  return el.on_click((e, cx) => {
    onSelect?.(id, cx); // 한 번 클릭: 선택(오른쪽 상세)
    if ((e?.click_count ?? 1) >= 2) onOpen?.(id, cx); // 더블 클릭: 터미널 팝업
  });
}

function bubbleOf(vis, idx, animate, w, big) {
  if (!vis.bubble) return null;
  const { color, head, dots, text: label } = vis.bubble;
  return div().px(big ? 10 : 7).py(big ? 2 : 2).max_w(w).rounded(6).bg(big ? "#B91C1C" : "#111827").border(big ? 2 : 1).border_color(big ? "#FCA5A5" : color)
    .text_size(big ? 16 : 10).font_semibold().text_color(big ? "#FFFFFF" : color)
    .when(big, (el) => el.flex_none().whitespace_nowrap()) // 승인 필요: 바로 보이게 크게, 자르지 않는다
    .when(!big && !dots, (el) => el.truncate())
    .when(Boolean(head), (el) => el.child(div().text_size(9).text_color("#94A3B8").truncate().child(head)))
    .child(dots ? typingDots(idx, animate) : label);
}

function figureOf(m, mood, animate, cx, bottom) {
  const color = m.role?.color ?? "#94A3B8";
  return div().absolute().left(Math.round(cx - duckWidth(FIG_H) * DUCK_CENTER)).top(bottom - FIG_H).child(duckMood(mood, FIG_H, {
    species: m.role?.species ?? speciesOf(m.app ?? m.ai ?? "claude"),
    colors: { body: color, shade: darkenHex(color, 0.72) },
    still: !animate,
  }));
}

const APP_NAMES = { "claude-code": "Claude", codex: "Codex", antigravity: "Antigravity" };

/** 작업석 하나. present가 false면 빈 의자와 꺼진 모니터만 남는다(라운지에서 쉬는 중·자리 비움). */
function drawStation(cell, key, m, { present, model, idx, selected, animate, onSelect, onOpen }) {
  const w = Math.min(176, Math.floor(cell.w) - 8), cx = Math.round(w / 2), color = m.role?.color ?? "#94A3B8";
  const x = Math.round(cell.x + (cell.w - w) / 2), y = Math.round(cell.y + Math.max(0, (cell.h - STATION_H) / 2));
  const blocked = m.state === "BLOCKED", offline = m.state === "OFFLINE", isSelected = selected === m.id && (present || offline);
  const vis = present ? memberVisual(m, model) : {};
  const bubble = bubbleOf(vis, idx, animate, w, blocked), check = offline ? null : checkBadge(m.task);
  const status = present ? stateLabel(m.state) : offline ? tr`자리 비움` : tr`휴식 중`, sc = present ? stateColor(m.state) : "#94A3B8";
  const goal = present && ["working", "pending"].includes(m.task?.state) ? m.task.goal : "";
  const sub = !present ? (offline ? "" : tr`라운지에서 휴식 중`) : [APP_NAMES[m.app] ?? m.program, goal].filter(Boolean).join(" · ");
  const tagW = Math.min(w - 16, 124);
  const kids = [];
  if (blocked) kids.push(pulse(box(0, 40, w, STATION_H - 50, "#EF44441F", 10, "#EF4444", 2), animate, 1800, 0.45));
  if (isSelected) kids.push(box(0, 40, w, STATION_H - 50, "#F8FAFC0F", 10, "#F8FAFCB3"));
  if (present) kids.push(box(w - 60, DESK_Y - 40, 54, 52, blocked ? "#EF444429" : "#F5A6231C", 24), figureOf(m, vis.mood, animate, cx, DESK_Y + 2));
  else kids.push(...chairBack(cx, DESK_Y - 32));
  kids.push(
    ...workdesk(4, DESK_Y, w - 8, blocked ? "#EF4444" : color, { on: present, tablet: key === "art" }),
    box(cx - Math.round(tagW / 2), DESK_Y + 19, tagW, 20, "#131926", 4, withAlpha(color, "88")), box(cx - Math.round(tagW / 2) + 7, DESK_Y + 26, 6, 6, color, 3),
    text(cx - Math.round(tagW / 2) + 18, DESK_Y + 21, tagW - 24, m.name || m.id, 10, "#F8FAFC"),
    v_flex().absolute().left(4).top(DESK_Y + 51).w(w - 8).items_center().gap(2)
      .child(div().px(12).py(1).rounded(4).bg(blocked ? "#EF4444" : withAlpha(sc, "24")).border(1).border_color(blocked ? "#FCA5A5" : withAlpha(sc, "77")).text_size(blocked ? 11 : 9).font_bold().text_color(blocked ? "#FFFFFF" : sc).child(status))
      .when(Boolean(sub), (el) => el.child(div().max_w(w - 12).text_size(9).text_color("#94A3B8").truncate().child(sub)))
      .when(Boolean(check), (el) => el.child(div().max_w(w - 12).text_size(9).text_color(check.color).truncate().child(check.text))),
  );
  if (bubble) kids.push(v_flex().absolute().left(0).top(0).w(w).h(DESK_Y - FIG_H - 2).items_center().justify_end().child(bubble));
  const el = div().id(safeId(present || offline ? "office-member-" : "office-seat-", m.id)).absolute().left(x).top(y).w(w).h(STATION_H).children(kids);
  return { el: clickable(el, m.id, onSelect, onOpen), at: { x: x + cx, y: y + DESK_Y - 18 } };
}

/** 라운지 소파 한 칸(높이 92 이상). */
function drawSofaSeat(cell, m, { model, idx, selected, animate, onSelect, onOpen }) {
  const w = Math.floor(cell.w), cx = Math.round(w / 2), x = Math.round(cell.x), y = Math.round(cell.y);
  if (!m) return { el: div().absolute().left(x).top(y).w(w).h(92).children(sofa(cx, 16, idx)) };
  const vis = memberVisual(m, model), color = m.role?.color ?? "#94A3B8", bubble = ["COMPLETED", "WAITING"].includes(m.state) ? null : bubbleOf(vis, idx, animate, w, false); // 이름표에 상태가 있으니 얼굴을 가리지 않는다
  const kids = [...sofa(cx, 16, idx), figureOf(m, vis.mood ?? "content", animate, cx, 66),
    v_flex().absolute().left(0).top(68).w(w).items_center().child(div().max_w(w - 4).px(7).py(1).rounded(4).bg("#131926").border(1).border_color(selected === m.id ? "#F8FAFC" : withAlpha(color, "88"))
      .text_size(9).font_bold().text_color(selected === m.id ? "#F8FAFC" : color).truncate().child(`${m.name || m.id} · ${stateLabel(m.state)}`))];
  if (bubble) kids.push(v_flex().absolute().left(0).top(0).w(w).items_center().child(bubble));
  const el = div().id(safeId("office-member-", m.id)).absolute().left(x).top(y).w(w).h(92).children(kids);
  return { el: clickable(el, m.id, onSelect, onOpen), at: { x: x + cx, y: y + 40 } };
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
    totoName = tr`토토`,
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
        ? tr`데이터를 불러오지 못했습니다.`
        : tr`Herdr Core 연결을 기다리는 중`);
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
            ? tr`새 프로젝트라면 위의 개발 화면에서 터미널을 열고 node .hc/up.mjs pm 을 실행하세요. 이미 팀이 있으면 왼쪽에서 그 Workspace를 고르세요.`
            : tr`Herdr Core가 실행되고 에이전트가 연결되면 사무실이 표시됩니다.`),
      );
  }

  if (W < 420) {
    return renderCompactList(model, { selected, theme, onSelect, onOpen });
  }

  const island = [...ISLAND, ...new Set(members.filter((m) => m.role?.desk).map((m) => m.role.key))], desks = ["pm", "art", ...island];
  const L = layoutOf(W, H, island.length);
  const { canvasH, server: srv, lounge } = L;

  const serving = [], sitting = [], atDesk = new Set(), owner = new Map();
  for (const m of members) {
    const zoneName = targetZoneFor(m);
    if (zoneName === "server") { serving.push(m); continue; }
    const key = desks.includes(m.role?.key) ? m.role.key : null;
    if (key && !owner.has(key)) owner.set(key, m);
    if (zoneName === "desk" && key && owner.get(key) === m) atDesk.add(key);
    else sitting.push(m); // 쉬는 팀원, 그리고 같은 역할이 둘 이상이라 책상이 없는 팀원
  }

  const running = serving.filter((m) => m.state !== "ERROR" && m.state !== "OFFLINE").length;
  const hasArt = owner.has("art"), shelfRoom = L.art.w >= 268, bar = { x: lounge.x + 12, y: lounge.y + 28, w: lounge.w - 24 };
  const rugY = bar.y + 72, rugH = lounge.y + lounge.h - rugY - 10, midY = Math.round(L.art.y + L.art.h / 2);
  const layers = [
    ...shell(W, canvasH, L.wallH), ...nightWindow(L.window.x, L.window.y, L.window.w, L.window.h, animate),
    zone(L.pm, "#1E1A17", "#F59E0B"), box(L.pm.x + 8, L.pm.y + 26, L.pm.w - 16, L.pm.h - 34, "#2B221D", 6, "#F59E0B40"), zoneLabel(L.pm, tr`PM 스튜디오`, "#FCD34D"),
    zone(L.art, "#1B191F", hasArt ? "#EC4899" : "#C89B6E"), zoneLabel(L.art, hasArt ? tr`아트 아틀리에` : tr`서재`, hasArt ? "#F9A8D4" : "#DFB88C"),
    zone(L.dev, "#161D2C", "#60A5FA"), box(L.dev.x + 8, L.dev.y + 26, L.dev.w - 16, L.dev.h - 34, "#1A2233", 8, "#28344E"), zoneLabel(L.dev, tr`개발 · QA 아일랜드`, "#93C5FD"),
    box(srv.x, srv.y, srv.w, srv.h, "#101724", 8, "#263B54", 2), zoneLabel(srv, tr`서버·인프라실`, "#67E8F9"),
    text(srv.x + srv.w - 84, srv.y + 8, 74, running ? tr`가동 중 ${running}` : tr`켜진 서버 없음`, 9, running ? "#4ADE80" : "#64748B", "center"),
    zone(lounge, "#1A2022", "#6EE7B7"), zoneLabel(lounge, tr`카페 라운지`, "#6EE7B7"),
    ...espressoBar(bar.x, bar.y, bar.w, animate), box(bar.x, rugY, bar.w, rugH, "#222B2B", 10, "#354544"),
  ];
  if (L.pm.w >= 236) layers.push(...plant(L.pm.x + 16, L.pm.y + 36));
  if (shelfRoom || !hasArt) layers.push(...bookshelf(L.art.x + 12, midY - 74), ...(hasArt ? swatches(L.art.x + 16, midY + 18) : plant(L.art.x + 44, midY + 24)));
  if (!hasArt) { // 아트를 쓰지 않을 때: 책 읽는 자리
    const cx = L.art.x + 104 + Math.round((L.art.w - 104) / 2);
    if (L.art.w >= 210) layers.push(...sofa(cx, midY - 30, 1));
    if (L.art.w >= 268) layers.push(...floorLamp(cx + 48, midY - 34, animate), ...coffeeTable(cx, midY + 42));
  }

  const ctx = { model, selected, animate, onSelect, onOpen };
  const positions = new Map(), people = [];
  const cols = Math.min(island.length, islandCols(L.dev.w)), colW = (L.dev.w - 16) / cols, rowH = (L.dev.h - 34) / Math.ceil(island.length / cols), below = (b) => ({ x: b.x + 4, y: b.y + 24, w: b.w - 8, h: b.h - 30 });
  const cells = { pm: below(L.pm), art: shelfRoom ? { ...below(L.art), x: L.art.x + 106, w: L.art.w - 110 } : below(L.art) };
  island.forEach((key, i) => { cells[key] = { x: L.dev.x + 8 + colW * (i % cols), y: L.dev.y + 26 + rowH * Math.floor(i / cols), w: colW, h: rowH }; });
  desks.forEach((key, idx) => {
    const m = owner.get(key);
    if (!m) return;
    const { el, at } = drawStation(cells[key], key, m, { ...ctx, idx, present: atDesk.has(key) && m.state !== "OFFLINE" });
    people.push(el);
    positions.set(m.id, at);
  });

  const seatCols = bar.w < 190 ? 1 : sitting.length > 4 || bar.w >= 380 ? 3 : 2, rows = Math.ceil(Math.max(seatCols, sitting.length) / seatCols);
  const spare = rugH - rows * 96, seatH = spare >= 0 ? 96 : rugH / rows; // shortcut: 8명 이상 쉬면 소파가 겹친다, 그런 팀이 생기면 라운지를 스크롤로 바꾼다
  if (spare >= 64) layers.push(...coffeeTable(bar.x + Math.round(bar.w / 2), rugY + rugH - 46), ...plant(bar.x + bar.w - 36, rugY + rugH - 46));
  for (let i = 0; i < rows * seatCols; i++) {
    const cell = { x: bar.x + (i % seatCols) * (bar.w / seatCols), y: rugY + 4 + Math.floor(i / seatCols) * seatH, w: bar.w / seatCols };
    const { el, at } = drawSofaSeat(cell, sitting[i] ?? null, { ...ctx, idx: i });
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

  // 서버실 장식 봇(기본 이름 "토토"): 클릭 시 이름을 수정할 수 있다.
  const dummyH = 36;
  const dummyX0 = srv.x + 12;
  const dummyX1 = Math.max(dummyX0, srv.x + srv.w - 72); // 이름표 폭만큼 남긴다
  const displayTotoName = clip(totoName || tr`토토`, 16);
  const dummyBase = v_flex()
    .id("office-dummy-toto")
    .absolute()
    .left(dummyX0)
    .top(srv.y + srv.h - dummyH - 24)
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
  // 랙 아래 바닥을 좌우로 순찰한다(네이티브 loop, 애니메이션 끄거나 이름 편집 중이면 멈춤).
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
            .child(tr`봇 이름 수정 (Enter 저장 · Esc 취소)`),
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
                .child(tr`취소`),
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
                .child(tr`저장`),
            ),
        )
    : null;

  const canvas = div()
    .relative()
    .w(W)
    .h(canvasH)
    .overflow_hidden()
    .children(layers)
    .child(drawBoard(L.board, model, animate))
    .child(drawGitRoom(L.git, model))
    .children(drawServerRacks(srv, serving, { animate, selected, onSelect, onOpen }))
    .child(dummyEl)
    .children(people)
    .children(docEls)
    .when(Boolean(totoEditorEl), (el) => el.child(totoEditorEl));

  if (canvasH > H) {
    return div()
      .id("office-scroll")
      .size_full()
      .bg("#181412")
      .overflow_y_scrollbar()
      .child(canvas);
  }

  return div()
    .id("office-root")
    .size_full()
    .bg("#181412")
    .overflow_hidden()
    .child(canvas);
}
