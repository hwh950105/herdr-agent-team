// Agent HQ 픽셀아트 사무실 화면 (gpui-kit 네이티브, 4px 격자)
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { duckMood, duckWidth } from "./duck.js";
import {
  clip,
  darkenHex,
  linkColor,
  safeId,
  stateColor,
  stateLabel,
  tc,
  withAlpha,
} from "./ui-common.js";

const U = 4;
const snap = (v) => Math.round(v / U) * U;
const r = (x, y, w, h, c) => div().absolute().left(x).top(y).w(w).h(h).bg(c);

const ROOM_META = {
  pm: {
    title: "PM 전용 사무실",
    accent: "#F59E0B",
    floor: "#191E36",
    wall: "#2B3556",
    glass: true,
  },
  meeting: {
    title: "회의실",
    accent: "#38BDF8",
    floor: "#162133",
    wall: "#263652",
  },
  server: {
    title: "서버·인프라실",
    accent: "#10B981",
    floor: "#121A26",
    wall: "#203044",
  },
  backend: {
    title: "백엔드 좌석",
    accent: "#22C55E",
    floor: "#151F2E",
    wall: "#25364F",
  },
  frontend: {
    title: "프론트엔드 좌석",
    accent: "#3B82F6",
    floor: "#171D34",
    wall: "#283359",
  },
  qa: {
    title: "QA·테스트 공간",
    accent: "#A855F7",
    floor: "#1C1832",
    wall: "#342A57",
  },
  lounge: {
    title: "휴게 공간",
    accent: "#EC4899",
    floor: "#1E1A2B",
    wall: "#362C47",
  },
};

const VALID_ZONES = new Set(Object.keys(ROOM_META));

function buildRooms(W, H, twoCol) {
  const pad = 12;
  const gap = 8;
  const innerW = Math.max(360, snap(W - pad * 2));

  if (twoCol) {
    const colW = snap((innerW - gap) / 2);
    const colW2 = innerW - colW - gap;
    const rowH = Math.max(144, snap(Math.max(H - pad * 2 - gap * 3, 576) / 4));
    const y0 = pad;
    const y1 = y0 + rowH + gap;
    const y2 = y1 + rowH + gap;
    const y3 = y2 + rowH + gap;
    const totalH = y3 + rowH + pad;
    return {
      canvasW: W,
      canvasH: Math.max(H, totalH),
      rooms: {
        pm: { x: pad, y: y0, w: colW, h: rowH },
        meeting: { x: pad + colW + gap, y: y0, w: colW2, h: rowH },
        backend: { x: pad, y: y1, w: colW, h: rowH },
        frontend: { x: pad + colW + gap, y: y1, w: colW2, h: rowH },
        qa: { x: pad, y: y2, w: colW, h: rowH },
        lounge: { x: pad + colW + gap, y: y2, w: colW2, h: rowH },
        server: { x: pad, y: y3, w: innerW, h: rowH },
      },
    };
  }

  const innerH = Math.max(460, snap(H - pad * 2));
  const row0H = snap((innerH - gap * 2) * 0.33);
  const row1H = snap((innerH - gap * 2) * 0.35);
  const row2H = innerH - gap * 2 - row0H - row1H;

  const topW0 = snap((innerW - gap * 2) * 0.34);
  const topW1 = snap((innerW - gap * 2) * 0.33);
  const topW2 = innerW - gap * 2 - topW0 - topW1;

  const halfW0 = snap((innerW - gap) * 0.5);
  const halfW1 = innerW - gap - halfW0;

  const y0 = pad;
  const y1 = y0 + row0H + gap;
  const y2 = y1 + row1H + gap;

  return {
    canvasW: W,
    canvasH: Math.max(H, y2 + row2H + pad),
    rooms: {
      pm: { x: pad, y: y0, w: topW0, h: row0H },
      meeting: { x: pad + topW0 + gap, y: y0, w: topW1, h: row0H },
      server: { x: pad + topW0 + gap + topW1 + gap, y: y0, w: topW2, h: row0H },
      backend: { x: pad, y: y1, w: halfW0, h: row1H },
      frontend: { x: pad + halfW0 + gap, y: y1, w: halfW1, h: row1H },
      qa: { x: pad, y: y2, w: halfW0, h: row2H },
      lounge: { x: pad + halfW0 + gap, y: y2, w: halfW1, h: row2H },
    },
  };
}

function drawRoomBase(zone, box, animate) {
  const meta = ROOM_META[zone];
  const { x, y, w, h } = box;
  const out = [];

  // 외벽과 바닥 (큰 사각형 위주로 사각형 수 절약)
  out.push(
    r(x, y, w, h, meta.wall),
    r(x + 4, y + 4, w - 8, h - 8, meta.floor),
    r(x + 4, y + 4, w - 8, 24, withAlpha(meta.wall, "66")),
  );

  // PM 전용 사무실: 유리벽 (하단·우측 벽에 반투명 하늘색 유리 띠)
  if (meta.glass) {
    out.push(
      r(x + 4, y + h - 4, w - 8, 4, "#60A5FA77"),
      r(x + w - 4, y + 4, 4, h - 8, "#60A5FA77"),
      r(x + 12, y + h - 4, Math.min(48, snap(w * 0.3)), 4, "#BAE6FDAA"),
      // 카펫
      r(x + 16, y + 36, Math.max(40, snap(w - 32)), Math.max(24, snap(h - 52)), "#231E3A"),
    );
  }

  // 방별 픽셀 가구 소품 (4px 격자)
  if (zone === "meeting") {
    const tw = Math.min(snap(w * 0.56), 140);
    const th = Math.min(snap(h * 0.34), 48);
    const tx = snap(x + (w - tw) / 2);
    const ty = snap(y + h * 0.54 - th / 2);
    // 화이트보드
    out.push(
      r(x + snap(w * 0.28), y + 8, Math.min(snap(w * 0.44), 96), 12, "#CBD5E1"),
      r(x + snap(w * 0.28) + 4, y + 12, 20, 4, "#38BDF8"),
      r(x + snap(w * 0.28) + 28, y + 12, 28, 4, "#F59E0B"),
      // 회의 테이블과 의자
      r(tx, ty, tw, th, "#334155"),
      r(tx + 4, ty + 4, tw - 8, th - 8, "#475569"),
      r(tx + 8, ty - 8, 16, 4, "#1E293B"),
      r(tx + tw - 24, ty - 8, 16, 4, "#1E293B"),
      r(tx + 8, ty + th + 4, 16, 4, "#1E293B"),
      r(tx + tw - 24, ty + th + 4, 16, 4, "#1E293B"),
    );
  } else if (zone === "server") {
    const rackCount = w >= 240 ? 3 : 2;
    const rackW = 36;
    const rackH = Math.min(84, snap(h - 44));
    const startX = snap(x + (w - (rackCount * rackW + (rackCount - 1) * 12)) / 2);
    const ry = snap(y + h - rackH - 12);
    const ledColors = ["#22C55E", "#38BDF8", "#F59E0B", "#22C55E"];
    for (let i = 0; i < rackCount; i++) {
      const rx = startX + i * (rackW + 12);
      out.push(
        r(rx, ry, rackW, rackH, "#0F172A"),
        r(rx + 4, ry + 4, rackW - 8, rackH - 8, "#1E293B"),
      );
      const rows = Math.min(4, Math.floor((rackH - 16) / 16));
      for (let k = 0; k < rows; k++) {
        const ly = ry + 10 + k * 16;
        const c = ledColors[(i + k) % ledColors.length];
        out.push(r(rx + 8, ly, rackW - 16, 8, "#0F172A"));
        const led = r(rx + 10, ly + 2, 4, 4, c);
        out.push(
          animate
            ? led.loop("opacity", {
                from: 0.2,
                to: 1,
                period: 520 + ((i * 190 + k * 270) % 700),
                easing: "ease-in-out",
              })
            : led,
        );
        out.push(r(rx + 18, ly + 2, 8, 4, "#334155"));
      }
    }
  } else if (zone === "lounge") {
    // 러그 + 소파 + 커피 머신
    const sx = x + 16;
    const sy = snap(y + h - 36);
    const sw = Math.min(88, snap(w * 0.34));
    out.push(
      r(x + 12, snap(y + h - 44), Math.max(60, snap(w - 24)), 32, "#2A213C"),
      // 소파
      r(sx, sy - 8, sw, 8, "#7C3AED"),
      r(sx, sy, sw, 16, "#9333EA"),
      r(sx - 4, sy - 4, 8, 20, "#6D28D9"),
      r(sx + sw - 4, sy - 4, 8, 20, "#6D28D9"),
      // 커피 테이블
      r(sx + sw + 16, sy + 4, 28, 12, "#78350F"),
      r(sx + sw + 22, sy, 8, 4, "#F8FAFC"),
      // 커피 머신 (우측 상단 구석)
      r(x + w - 36, y + 32, 24, 24, "#334155"),
      r(x + w - 32, y + 36, 16, 8, "#0F172A"),
      r(x + w - 28, y + 48, 8, 6, "#F4E9DC"),
    );
  } else if (zone === "qa") {
    // 체크리스트 보드 (우측 상단 벽)
    const bx = x + w - 68;
    const by = y + 8;
    out.push(
      r(bx, by, 56, 14, "#1E1B4B"),
      r(bx + 4, by + 4, 6, 6, "#22C55E"),
      r(bx + 14, by + 4, 16, 4, "#94A3B8"),
      r(bx + 34, by + 4, 6, 6, "#A855F7"),
      r(bx + 44, by + 4, 8, 4, "#CBD5E1"),
    );
  } else if (zone === "backend" || zone === "frontend") {
    // 벽면 작은 보드
    const bx = x + w - 64;
    const by = y + 8;
    out.push(
      r(bx, by, 52, 14, "#0F172A"),
      r(bx + 4, by + 4, 14, 4, meta.accent),
      r(bx + 22, by + 4, 22, 4, "#64748B"),
    );
  }

  // 한국어 방 표지판 (좌상단)
  out.push(
    h_flex()
      .absolute()
      .left(x + 8)
      .top(y + 6)
      .px(6)
      .py(2)
      .gap(6)
      .items_center()
      .bg("#0B1020CC")
      .rounded(3)
      .border(1)
      .border_color(withAlpha(meta.accent, "66"))
      .child(div().w(4).h(10).bg(meta.accent).rounded(2))
      .child(
        div()
          .text_size(11)
          .font_semibold()
          .text_color("#E2E8F0")
          .child(meta.title),
      ),
  );

  return out;
}

function drawDesk(cx, cy, accentColor, isOffline) {
  const dw = 68;
  const dh = 24;
  const dx = snap(cx - dw / 2);
  const dy = snap(cy + 8);
  const out = [
    r(dx, dy, dw, dh, isOffline ? "#1E293B" : "#334155"),
    r(dx + 4, dy + 4, dw - 8, dh - 8, isOffline ? "#162032" : "#475569"),
    // 모니터 스탠드/화면
    r(dx + 22, dy - 4, 24, 8, "#0F172A"),
    r(dx + 26, dy - 2, 16, 4, isOffline ? "#334155" : withAlpha(accentColor, "CC")),
  ];
  return out;
}

function targetZoneFor(member) {
  if (member.state === "TESTING") return "qa";
  // PM을 뺀 팀원은 실제로 움직일 때(작업·테스트·소통)와 사람이 봐야 할 때(승인 필요·오류)만 자리에 있고, 나머지는 휴게실.
  if (!member.lead && ["IDLE", "COMPLETED", "WAITING"].includes(member.state)) return "lounge";
  // PM을 뺀 팀원이 소통 중(최근 지시·보고 이벤트)이면 회의실로 간다.
  if (!member.lead && member.state === "COMMUNICATING") return "meeting";
  if (member.state === "IDLE") return "lounge";
  const z = member.role?.zone;
  return VALID_ZONES.has(z) ? z : "lounge";
}

function findRecentLinkText(model, memberId) {
  const links = Array.isArray(model?.links) ? model.links : [];
  const hit = links.find((l) => l.from === memberId || l.to === memberId);
  if (hit?.text) return clip(hit.text, 20);
  const events = Array.isArray(model?.events) ? model.events : [];
  const ev = events.find((e) => e.from === memberId || e.to === memberId);
  if (ev?.text) return clip(ev.text, 20);
  return "소통 중";
}

function memberVisual(member, model) {
  const now = model?.now ?? Date.now();
  switch (member.state) {
    case "WORKING":
      return { mood: "stab", bubble: null };
    case "TESTING":
      return { mood: "stab", bubble: { text: "테스트", color: "#A855F7" } };
    case "COMMUNICATING":
      return {
        mood: "stab",
        bubble: { text: findRecentLinkText(model, member.id), color: "#F59E0B" },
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

function drawLinkDashed(fromPt, toPt, color, animate) {
  // ㄱ자 경로: (x1, y1) -> (x2, y1) -> (x2, y2)
  const x1 = snap(fromPt.x);
  const y1 = snap(fromPt.y);
  const x2 = snap(toPt.x);
  const y2 = snap(toPt.y);
  const step = 12;
  const dots = [];

  const dx = x2 >= x1 ? step : -step;
  const hCount = Math.min(40, Math.floor(Math.abs(x2 - x1) / step));
  for (let i = 0; i <= hCount; i++) {
    dots.push(r(x1 + i * dx - 2, y1 - 2, 4, 4, color));
  }

  const dy = y2 >= y1 ? step : -step;
  const vCount = Math.min(40, Math.floor(Math.abs(y2 - y1) / step));
  for (let i = 1; i <= vCount; i++) {
    dots.push(r(x2 - 2, y1 + i * dy - 2, 4, 4, color));
  }

  // 도착점 강조 8x8 점
  dots.push(r(x2 - 4, y2 - 4, 8, 8, color));

  const group = div().absolute().left(0).top(0).w(1).h(1).children(dots);
  return animate
    ? group.loop("opacity", { from: 0.25, to: 1, period: 900, easing: "ease-in-out" })
    : group;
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
          .on_click((_e, cx) => {
            if (isSel) onOpen?.(m.id, cx);
            else onSelect?.(m.id, cx);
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

export function officeView(
  model,
  { width, height, selected, animate = true, theme, onSelect, onOpen } = {},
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
          .child("Herdr Core가 실행되고 에이전트가 연결되면 사무실이 표시됩니다."),
      );
  }

  if (W < 420) {
    return renderCompactList(model, { selected, theme, onSelect, onOpen });
  }

  const twoCol = W < 700;
  const { canvasW, canvasH, rooms } = buildRooms(W, H, twoCol);
  const layers = [];

  // 전체 배경
  layers.push(r(0, 0, canvasW, canvasH, "#0B0F1C"));

  // 방 7개 그리기
  for (const zone of Object.keys(ROOM_META)) {
    layers.push(...drawRoomBase(zone, rooms[zone], animate));
  }

  // 팀원을 방별로 묶기
  const byZone = {};
  for (const zone of Object.keys(ROOM_META)) byZone[zone] = [];
  for (const m of members) {
    byZone[targetZoneFor(m)].push(m);
  }

  // 팀원 배치 및 좌표 기록 (링크 연결선용)
  const positions = new Map();
  const memberEls = [];

  for (const zone of Object.keys(ROOM_META)) {
    const list = byZone[zone];
    if (!list.length) continue;
    const box = rooms[zone];
    const cols = list.length <= 3 ? list.length : Math.ceil(list.length / 2);
    const rows = Math.ceil(list.length / cols);
    const areaTop = box.y + 34;
    const areaH = Math.max(68, box.h - 42);
    const cellW = (box.w - 16) / cols;
    const cellH = areaH / rows;
    const charH = Math.max(30, Math.min(44, Math.floor(cellH * 0.44)));
    const charW = duckWidth(charH);

    list.forEach((m, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const cx = Math.round(box.x + 8 + cellW * (col + 0.5));
      const cy = Math.round(areaTop + cellH * (row + 0.52));
      positions.set(m.id, { x: cx, y: cy });

      const roleColor = m.role?.color ?? "#94A3B8";
      const isOffline = m.state === "OFFLINE";
      const isSelected = selected === m.id;
      const vis = memberVisual(m, model);

      // 휴게 공간(IDLE)에서는 책상 대신 소파/러그 위, 그 외에는 책상 배치
      if (zone !== "lounge" || isOffline) {
        layers.push(...drawDesk(cx, cy, roleColor, isOffline));
      }

      const cardW = Math.max(76, Math.min(124, Math.floor(cellW - 6)));
      const labelText = isOffline
        ? "자리 비움"
        : m.name || m.role?.agent || m.id;

      const badge = div()
        .px(5)
        .py(2)
        .max_w(cardW)
        .rounded(4)
        .bg(isSelected ? "#1E293B" : "#0B1020E6")
        .border(isSelected ? 2 : 1)
        .border_color(isSelected ? "#F8FAFC" : roleColor)
        .text_size(10)
        .font_semibold()
        .text_color(isOffline ? "#94A3B8" : "#F1F5F9")
        .truncate()
        .child(labelText);

      const big = m.state === "BLOCKED"; // 승인 필요: 사람이 바로 보도록 2배 이상 크게
      const bubbleEl = vis.bubble
        ? div()
            .px(big ? 12 : 6)
            .py(big ? 5 : 2)
            .when(!big, (el) => el.max_w(Math.max(cardW, 116)))
            .rounded(big ? 6 : 4)
            .bg(withAlpha(vis.bubble.color, big ? "40" : "26"))
            .border(big ? 2 : 1)
            .border_color(vis.bubble.color)
            .text_size(big ? 22 : 10)
            .font_semibold()
            .text_color(vis.bubble.color)
            .when(big, (el) => el.flex_none().whitespace_nowrap()) // 큰 글자는 자르지 않는다
            .when(!big, (el) => el.truncate())
            .child(vis.bubble.text)
        : null;

      const figureEl = !isOffline
        ? duckMood(vis.mood, charH, {
            species: m.role?.species ?? "crab",
            colors: {
              body: roleColor,
              shade: darkenHex(roleColor, 0.72),
            },
            still: !animate,
          })
        : div().w(charW).h(Math.round(charH * 0.5));

      const slotW = Math.max(cardW, charW + 8, big ? 180 : 0);
      const slotH = charH + (bubbleEl ? (big ? 64 : 44) : 26);

      memberEls.push(
        v_flex()
          .id(safeId("office-member-", m.id))
          .absolute()
          .left(Math.max(box.x + 4, Math.round(cx - slotW / 2)))
          .top(Math.max(box.y + 24, Math.round(cy - slotH * 0.62)))
          .w(slotW)
          .items_center()
          .gap(2)
          .when(isOffline, (el) => el.opacity(0.55))
          .when(isSelected, (el) =>
            el
              .rounded(6)
              .bg("#F8FAFC14")
              .border(1)
              .border_color("#F8FAFC88"),
          )
          .on_click((e, cxArg) => {
            onSelect?.(m.id, cxArg); // 한 번 클릭: 선택(오른쪽 상세)
            if ((e?.click_count ?? 1) >= 2) onOpen?.(m.id, cxArg); // 더블 클릭: 터미널 팝업
          })
          .when(Boolean(bubbleEl), (el) => el.child(bubbleEl))
          .child(figureEl)
          .child(badge),
      );
    });
  }

  // model.links 점선 연결 (방/책상 위, 캐릭터 아래 레이어)
  const linkEls = [];
  const links = Array.isArray(model.links) ? model.links : [];
  for (const lk of links) {
    const fromPt = positions.get(lk.from);
    const toPt = positions.get(lk.to);
    if (!fromPt || !toPt || lk.from === lk.to) continue;
    const col = linkColor(lk.type, resolveLinkStatus(lk, model));
    linkEls.push(drawLinkDashed(fromPt, toPt, col, animate));
  }

  // 인프라실 장식 봇 "편보현": 사용자 요청의 더미(그림만). 상태·클릭·모델 연동 없음.
  const srv = rooms.server;
  const dummyH = Math.max(28, Math.min(40, Math.floor(srv.h * 0.3)));
  const dummyX0 = srv.x + 12;
  const dummyX1 = Math.max(dummyX0, srv.x + srv.w - 72); // 이름표 폭만큼 남긴다
  const dummyBase = v_flex()
    .id("office-dummy-pyeon")
    .absolute()
    .left(dummyX0)
    .top(srv.y + Math.max(28, srv.h - dummyH - 34))
    .items_center()
    .gap(2)
    .child(duckMood("stab", dummyH, { species: "bot", colors: { body: "#64748B", shade: darkenHex("#64748B", 0.72) }, still: !animate }))
    .child(
      div().px(6).py(1).rounded(4).bg("#0B1020E6").border(1).border_color("#64748B")
        .text_size(10).font_semibold().text_color("#E2E8F0").child("편보현"),
    );
  // 랙 앞을 좌우로 순찰한다(네이티브 loop, 애니메이션 끄면 멈춤).
  const dummyEl = animate && dummyX1 > dummyX0
    ? dummyBase.loop("left", { from: dummyX0, to: dummyX1, period: 9000, easing: "ease-in-out" })
    : dummyBase;

  const canvas = div()
    .relative()
    .w(canvasW)
    .h(canvasH)
    .overflow_hidden()
    .children(layers)
    .children(linkEls)
    .child(dummyEl)
    .children(memberEls);

  if (canvasH > H) {
    return div()
      .id("office-scroll")
      .size_full()
      .bg("#0B0F1C")
      .overflow_y_scrollbar()
      .child(canvas);
  }

  return div()
    .id("office-root")
    .size_full()
    .bg("#0B0F1C")
    .overflow_hidden()
    .child(canvas);
}
