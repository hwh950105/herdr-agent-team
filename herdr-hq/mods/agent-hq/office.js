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
  git: {
    title: "Git 작업실",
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
  dev: {
    title: "개발실",
    accent: "#60A5FA",
    floor: "#161D31",
    wall: "#283456",
  },
  lounge: {
    title: "휴게 공간",
    accent: "#EC4899",
    floor: "#1E1A2B",
    wall: "#362C47",
  },
};

const VALID_ZONES = new Set(Object.keys(ROOM_META));
// 리모델링: 백엔드·프론트·QA 좌석을 하나의 개발실로 합쳤다. roles.json의 zone 값은 그대로 두고 여기서 모은다.
const ZONE_ALIAS = { backend: "dev", frontend: "dev", qa: "dev", art: "dev" }; // art는 팀 열 없이 남는 빈 좌석에 앉는다.

function buildRooms(W, H, twoCol) {
  const pad = 12;
  const gap = 8;
  const innerW = Math.max(360, snap(W - pad * 2));

  if (twoCol) {
    const colW = snap((innerW - gap) / 2);
    const colW2 = innerW - colW - gap;
    const topRowH = Math.max(176, snap(H * 0.24));
    const devH = Math.max(336, snap(H * 0.46));
    const botRowH = Math.max(208, snap(H * 0.28));
    const y0 = pad;
    const y1 = y0 + topRowH + gap;
    const y2 = y1 + devH + gap;
    const totalH = y2 + botRowH + pad;
    return {
      canvasW: W,
      canvasH: Math.max(H, totalH),
      rooms: {
        pm: { x: pad, y: y0, w: colW, h: topRowH },
        git: { x: pad + colW + gap, y: y0, w: colW2, h: topRowH },
        dev: { x: pad, y: y1, w: innerW, h: devH },
        lounge: { x: pad, y: y2, w: colW, h: botRowH },
        server: { x: pad + colW + gap, y: y2, w: colW2, h: botRowH },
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

  // 휴게실은 바로 위 서버·인프라실과 같은 폭·같은 열, 개발실은 PM실+Git 작업실 폭.
  const devW = topW0 + gap + topW1;
  const loungeW = topW2;

  const y0 = pad;
  const y1 = y0 + row0H + gap;
  const y2 = y1 + row1H + gap;

  return {
    canvasW: W,
    canvasH: Math.max(H, y2 + row2H + pad),
    rooms: {
      pm: { x: pad, y: y0, w: topW0, h: row0H },
      git: { x: pad + topW0 + gap, y: y0, w: topW1, h: row0H },
      server: { x: pad + topW0 + gap + topW1 + gap, y: y0, w: topW2, h: row0H },
      dev: { x: pad, y: y1, w: devW, h: row1H + gap + row2H },
      lounge: { x: pad + devW + gap, y: y1, w: loungeW, h: row1H + gap + row2H },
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
  if (zone === "server") {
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
    // 휴게실 인테리어: 위 벽(책장·TV·커피바), 아래(러그·소파·테이블·조명), 구석 화분. 가운데는 캐릭터 자리로 비운다.
    const compact = w < 280 || h < 250;
    const top = y + 30;
    const bottom = snap(y + h - 10);
    const sw = Math.min(compact ? 84 : 104, snap(w * 0.38));
    const sx = x + 16;
    const sy = bottom - (compact ? 22 : 28);
    const plant = (px, py) => [
      r(px + 2, py + 18, 16, 14, "#92400E"), r(px, py + 16, 20, 4, "#B45309"),
      r(px + 6, py, 8, 18, "#15803D"), r(px, py + 6, 8, 8, "#22C55E"), r(px + 12, py + 4, 8, 10, "#16A34A"),
    ];
    // 책장(좌상단)
    const books = ["#F87171", "#60A5FA", "#FBBF24", "#34D399", "#A78BFA", "#F472B6"];
    const shelfH = compact ? 36 : 52;
    out.push(r(x + 12, top, 60, shelfH, "#3F2A1E"), r(x + 16, top + 4, 52, compact ? 12 : 20, "#1F1410"));
    if (!compact) out.push(r(x + 16, top + 28, 52, 20, "#1F1410"));
    books.forEach((c, k) => {
      out.push(r(x + 18 + k * 8, top + 6 + (k % 2) * 2, 6, (compact ? 10 : 16) - (k % 2) * 2, c));
      if (!compact) out.push(r(x + 18 + k * 8, top + 32 + ((k + 1) % 2) * 4, 6, 16 - ((k + 1) % 2) * 4, books[(k + 3) % 6]));
    });
    // 벽걸이 TV(위 가운데 — 폭이 충분할 때만)
    if (w >= 280) {
      const tvW = Math.min(88, snap(w * 0.28));
      const tvX = snap(x + (w - tvW) / 2);
      const screen = r(tvX + 4, top + 4, tvW - 8, 36, "#1D4ED8");
      out.push(r(tvX, top, tvW, 44, "#0F172A"), animate ? screen.loop("opacity", { from: 0.55, to: 1, period: 2400, easing: "ease-in-out" }) : screen,
        r(tvX + 10, top + 12, 24, 4, "#93C5FD"), r(tvX + 10, top + 20, 40, 4, "#BFDBFE"), r(snap(tvX + tvW / 2 - 8), top + 44, 16, 4, "#334155"));
    }
    // 커피바: 커피 머신 + 정수기(우상단)
    const cbx = x + w - (compact ? 44 : 76);
    const steam = r(cbx + 12, top - 6, 4, 8, "#E2E8F0");
    out.push(r(cbx - 4, top + (compact ? 28 : 36), compact ? 36 : 72, 6, "#78350F"),
      r(cbx, top + 2, 28, compact ? 26 : 32, "#334155"), r(cbx + 4, top + 6, 20, 8, "#0F172A"), r(cbx + 10, top + (compact ? 18 : 24), 8, 8, "#F4E9DC"),
      animate ? steam.loop("opacity", { from: 0, to: 0.8, period: 1600, easing: "ease-in-out" }) : steam);
    if (!compact) {
      out.push(r(cbx + 40, top - 8, 20, 16, "#7DD3FC"), r(cbx + 38, top + 8, 24, 28, "#E2E8F0"), r(cbx + 44, top + 16, 4, 4, "#EF4444"), r(cbx + 52, top + 16, 4, 4, "#3B82F6"));
    }
    // 러그 + 소파 + 쿠션 + 테이블 + 머그 + 스탠드 조명(아래)
    const rugH = compact ? 32 : 44;
    out.push(r(x + 12, bottom - rugH, Math.max(60, snap(w - 24)), rugH, "#2A213C"));
    if (!compact) out.push(r(x + 20, bottom - 36, Math.max(44, snap(w - 40)), 28, "#3B2A55"));
    out.push(
      r(sx, sy - 6, sw, 6, "#7C3AED"), r(sx, sy, sw, 14, "#9333EA"), r(sx - 4, sy - 4, 8, 18, "#6D28D9"), r(sx + sw - 4, sy - 4, 8, 18, "#6D28D9"),
      r(sx + 8, sy - 4, 14, 6, "#F9A8D4"), r(sx + sw - 22, sy - 4, 14, 6, "#FDE68A"));
    if (sx + sw + 48 < x + w - 16) {
      out.push(r(sx + sw + 12, sy + 4, 28, 10, "#78350F"), r(sx + sw + 16, sy, 8, 4, "#F8FAFC"), r(sx + sw + 28, sy, 8, 4, "#FCA5A5"));
    }
    if (!compact) {
      const lx = x + w - 40;
      const glow = r(lx - 8, bottom - 76, 28, 20, "#FDE68A33");
      out.push(animate ? glow.loop("opacity", { from: 0.5, to: 1, period: 3000, easing: "ease-in-out" }) : glow,
        r(lx - 4, bottom - 72, 20, 12, "#FDE68A"), r(lx + 4, bottom - 60, 4, 48, "#94A3B8"), r(lx - 4, bottom - 14, 20, 4, "#64748B"));
      out.push(...plant(x + 14, top + 60), ...plant(x + w - 34, top + 52));
    }
  } else if (zone === "dev") {
    // 벽면 칸반 보드: 백엔드(초록)·프론트(파랑)·QA(보라) 줄
    const bx = x + w - 100;
    const by = y + 8;
    out.push(
      r(bx, by, 88, 14, "#0F172A"),
      r(bx + 4, by + 4, 22, 6, "#22C55E"),
      r(bx + 32, by + 4, 22, 6, "#3B82F6"),
      r(bx + 60, by + 4, 22, 6, "#A855F7"),
    );
    // 개발실 인테리어: 위 벽(창문·화이트보드·시계, y+32..70), 아래 벽(서류장·프린터·정수기·화분, bottom-48..bottom). 가운데 좌석 6개 영역은 비운다.
    const top = y + 32;
    const bottom = snap(y + h - 8);
    const winCount = w >= 480 ? 2 : 1;
    for (let k = 0; k < winCount; k++) {
      const wx = x + 16 + k * 72;
      out.push(r(wx, top, 60, 36, "#334155"), r(wx + 4, top + 4, 52, 28, "#0C1A3A"), r(wx + 28, top + 4, 4, 28, "#334155"),
        r(wx + 12, top + 10, 4, 4, "#FDE68A"), r(wx + 40, top + 18, 4, 4, "#E2E8F0"));
    }
    // 화이트보드(위 가운데): 할 일 줄과 포스트잇
    const wbW = Math.min(144, Math.max(88, snap(w * 0.22)));
    const wbX = snap(x + (w - wbW) / 2);
    out.push(r(wbX, top, wbW, 38, "#94A3B8"), r(wbX + 4, top + 4, wbW - 8, 30, "#F1F5F9"),
      r(wbX + 10, top + 8, snap(wbW * 0.38), 4, "#3B82F6"), r(wbX + 10, top + 16, snap(wbW * 0.5), 4, "#64748B"), r(wbX + 10, top + 24, snap(wbW * 0.28), 4, "#22C55E"),
      r(wbX + wbW - 26, top + 6, 14, 12, "#FDE047"), r(wbX + wbW - 20, top + 20, 12, 10, "#F9A8D4"));
    // 벽시계(우상단, 칸반 아래)
    const ckX = x + w - 48;
    const hand = r(ckX + 12, top + 6, 4, 10, "#0F172A");
    out.push(r(ckX + 2, top + 2, 24, 24, "#E2E8F0"), r(ckX + 6, top + 6, 16, 16, "#F8FAFC"),
      animate ? hand.loop("opacity", { from: 0.3, to: 1, period: 1000, easing: "linear" }) : hand, r(ckX + 12, top + 12, 6, 4, "#0F172A"));
    // 아래 벽: 서류장 2개(좌), 프린터, 정수기, 화분(우) — 높이 48px 이내로 억제해 2행 좌석과 분리
    for (let k = 0; k < 2; k++) {
      const fx = x + 16 + k * 34;
      out.push(r(fx, bottom - 44, 30, 44, "#475569"), r(fx + 4, bottom - 40, 22, 12, "#64748B"), r(fx + 4, bottom - 24, 22, 12, "#64748B"),
        r(fx + 11, bottom - 35, 8, 2, "#CBD5E1"), r(fx + 11, bottom - 19, 8, 2, "#CBD5E1"));
    }
    const prX = x + 94;
    const prLed = r(prX + 34, bottom - 24, 4, 4, "#22C55E");
    out.push(r(prX - 4, bottom - 14, 52, 14, "#334155"), r(prX, bottom - 30, 44, 16, "#CBD5E1"), r(prX + 6, bottom - 34, 32, 4, "#F8FAFC"), r(prX + 6, bottom - 20, 22, 4, "#475569"),
      animate ? prLed.loop("opacity", { from: 0.2, to: 1, period: 1400, easing: "ease-in-out" }) : prLed);
    const wcX = x + w - 76;
    out.push(r(wcX, bottom - 48, 18, 12, "#7DD3FC"), r(wcX - 2, bottom - 36, 22, 36, "#E2E8F0"), r(wcX + 4, bottom - 30, 4, 4, "#3B82F6"), r(wcX + 10, bottom - 30, 4, 4, "#EF4444"));
    const pX = x + w - 40;
    out.push(r(pX + 2, bottom - 12, 16, 12, "#92400E"), r(pX, bottom - 14, 20, 4, "#B45309"),
      r(pX + 6, bottom - 34, 8, 22, "#15803D"), r(pX, bottom - 28, 8, 8, "#22C55E"), r(pX + 12, bottom - 30, 8, 10, "#16A34A"));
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

// 개발실 고정 좌석 6개: 열 = 팀(백엔드·프론트·QA), 행 2줄. 팀원 배치와 빈 책상이 같은 좌표를 쓴다.
const DEV_TEAMS = [
  { zone: "backend", color: "#22C55E" },
  { zone: "frontend", color: "#3B82F6" },
  { zone: "qa", color: "#A855F7" },
];
function devSeats(box) {
  // 위 벽 소품(y+32..70)과 아래 벽 소품(y+h-56..y+h-8) 사이의 안전 영역에만 좌석 2줄을 배치한다.
  const areaTop = box.y + 82;
  const areaH = Math.max(140, box.h - 144);
  const cellW = (box.w - 16) / 3;
  const cellH = areaH / 2;
  const seats = [];
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 3; col++) {
      seats.push({ col, row, cellW, cellH, cx: Math.round(box.x + 8 + cellW * (col + 0.5)), cy: Math.round(areaTop + cellH * (row + 0.52)) });
    }
  }
  return seats;
}
// 팀 열의 빈자리부터, 없으면 아무 빈자리. 6명을 넘으면 null(기존 격자 배치로 돌아감).
function assignDevSeats(list) {
  if (list.length > 6) return null;
  const taken = new Array(6).fill(false);
  const pick = (want) => {
    for (let k = 0; k < 6; k++) if (!taken[k] && (want < 0 || k % 3 === want)) { taken[k] = true; return k; }
    return -1;
  };
  return list.map((m) => {
    const want = DEV_TEAMS.findIndex((t) => t.zone === m.role?.zone);
    const k = pick(want);
    return k >= 0 ? k : pick(-1);
  });
}

// Git 작업실: 실제 저장소 정보(model.git: 브랜치·원격 차이·변경 수·최근 커밋)를 칠판에. 사람 배치 없음.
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
    .left(box.x + 8)
    .top(box.y + 30)
    .w(box.w - 16)
    .h(box.h - 38)
    .p(6)
    .gap(4)
    .rounded(4)
    .bg("#0B1222")
    .border(2)
    .border_color("#334155")
    .overflow_hidden();
  if (!git) return panel.child(div().text_size(10).text_color("#94A3B8").child("Git 저장소가 아니거나 정보를 읽지 못했습니다."));
  const ch = git.changes ?? {};
  const sync = git.ahead == null ? "원격 없음" : `↑${git.ahead} ↓${git.behind}`;
  const chips = GIT_CHANGES.filter(([k]) => ch[k]).map(([k, label, color]) =>
    div().flex_none().px(5).py(1).rounded(3).bg(withAlpha(color, "26")).border(1).border_color(withAlpha(color, "88"))
      .text_size(9).font_semibold().text_color(color).child(`${label} ${ch[k]}`));
  // 지금 수정 중인 파일(git status --porcelain 줄: 앞 2글자 상태 + 경로). 칸이 모자라면 "외 N개".
  const maxFiles = Math.max(1, Math.floor((box.h - 110) / 20));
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

function targetZoneFor(member) {
  if (member.state === "TESTING") return "dev";
  // PM을 뺀 팀원은 실제로 움직일 때(작업·테스트·소통)와 사람이 봐야 할 때(승인 필요·오류)만 자리에 있고, 나머지는 휴게실.
  if (!member.lead && ["IDLE", "COMPLETED", "WAITING"].includes(member.state)) return "lounge";
  // 소통 중(최근 지시·보고)은 자기 자리에서 점선 연결·말풍선으로만 보인다(회의실 없음).
  const z = ZONE_ALIAS[member.role?.zone] ?? member.role?.zone;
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

  // 방 5개 그리기(PM·Git 작업실·서버·개발실·휴게실)
  for (const zone of Object.keys(ROOM_META)) {
    layers.push(...drawRoomBase(zone, rooms[zone], animate));
  }
  layers.push(drawGitRoom(rooms.git, model));

  // 팀원을 방별로 묶기
  const byZone = {};
  for (const zone of Object.keys(ROOM_META)) byZone[zone] = [];
  for (const m of members) {
    byZone[targetZoneFor(m)].push(m);
  }

  // 팀원 배치 및 좌표 기록 (링크 연결선용)
  const positions = new Map();
  const memberEls = [];

  // 개발실 책상 6개는 사람이 없어도 그린다(팀 색 모니터, 빈자리는 어둡게).
  const seats = devSeats(rooms.dev);
  const devSlot = assignDevSeats(byZone.dev);
  const occupied = new Set(devSlot ?? []);
  // 팀 열마다 옅은 팀 색 바닥(러그)
  const devBox = rooms.dev;
  for (let c = 0; c < 3; c++) {
    const cw = (devBox.w - 16) / 3;
    layers.push(r(snap(devBox.x + 8 + cw * c + cw * 0.18), devBox.y + 80, snap(cw * 0.64), Math.max(40, devBox.h - 142), withAlpha(DEV_TEAMS[c].color, "12")));
  }
  seats.forEach((st, k) => {
    // 의자(책상 뒤) + 책상 + 머그
    layers.push(r(st.cx - 14, st.cy - 6, 28, 14, "#1E293B"), r(st.cx - 10, st.cy - 12, 20, 8, "#273449"));
    layers.push(...drawDesk(st.cx, st.cy, DEV_TEAMS[st.col].color, !occupied.has(k)));
    layers.push(r(snap(st.cx + 20), snap(st.cy + 12), 6, 6, "#F8FAFC"));
  });

  for (const zone of Object.keys(ROOM_META)) {
    const list = byZone[zone];
    if (!list.length) continue;
    const box = rooms[zone];
    const seatMode = zone === "dev" && devSlot;
    const compactLounge = zone === "lounge" && (box.w < 280 || box.h < 250);
    const cols = seatMode ? 3 : list.length <= 3 ? list.length : Math.ceil(list.length / 2);
    const rows = seatMode ? 2 : Math.ceil(list.length / cols);
    const areaTop = zone === "lounge"
      ? box.y + (compactLounge ? 72 : 112)
      : zone === "dev"
        ? box.y + 82
        : box.y + 38;
    const areaH = zone === "lounge"
      ? Math.max(68, box.h - (compactLounge ? 118 : 176))
      : zone === "dev"
        ? Math.max(140, box.h - 144)
        : Math.max(68, box.h - 46);
    const cellW = (box.w - 16) / cols;
    const cellH = areaH / rows;
    const charH = Math.max(30, Math.min(44, Math.floor(cellH * 0.44)));
    const charW = duckWidth(charH);

    list.forEach((m, idx) => {
      const seat = seatMode ? seats[devSlot[idx]] : null;
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const cx = seat ? seat.cx : Math.round(box.x + 8 + cellW * (col + 0.5));
      const cy = seat ? seat.cy : Math.round(areaTop + cellH * (row + 0.52));
      positions.set(m.id, { x: cx, y: cy });

      const roleColor = m.role?.color ?? "#94A3B8";
      const isOffline = m.state === "OFFLINE";
      const isSelected = selected === m.id;
      const vis = memberVisual(m, model);

      // 휴게 공간(IDLE)에서는 책상 대신 소파/러그 위, 그 외에는 책상 배치
      if (!seatMode && (zone !== "lounge" || isOffline)) {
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
            .when(!big && !vis.bubble.dots, (el) => el.truncate())
            .child(vis.bubble.dots ? typingDots(idx, animate) : vis.bubble.text)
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
      const maxLeft = Math.max(box.x + 4, box.x + box.w - slotW - 4);

      memberEls.push(
        v_flex()
          .id(safeId("office-member-", m.id))
          .absolute()
          .left(Math.min(maxLeft, Math.max(box.x + 4, Math.round(cx - slotW / 2))))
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

  // 인프라실 장식 봇 "토토": 사용자 요청의 더미(그림만). 상태·클릭·모델 연동 없음.
  const srv = rooms.server;
  const dummyH = Math.max(28, Math.min(40, Math.floor(srv.h * 0.3)));
  const dummyX0 = srv.x + 12;
  const dummyX1 = Math.max(dummyX0, srv.x + srv.w - 72); // 이름표 폭만큼 남긴다
  const dummyBase = v_flex()
    .id("office-dummy-toto")
    .absolute()
    .left(dummyX0)
    .top(srv.y + Math.max(28, srv.h - dummyH - 34))
    .items_center()
    .gap(2)
    .child(duckMood("stab", dummyH, { species: "bot", colors: { body: "#64748B", shade: darkenHex("#64748B", 0.72) }, still: !animate }))
    .child(
      div().px(6).py(1).rounded(4).bg("#0B1020E6").border(1).border_color("#64748B")
        .text_size(10).font_semibold().text_color("#E2E8F0").child("토토"),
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
