// Agent HQ 픽셀아트 사무실 화면 (gpui-kit 네이티브, 4px 격자)
import { div } from "gpui-kit";
import { Input, h_flex, v_flex } from "gpui-base";
import { duckMood, duckWidth, speciesOf } from "./duck.js";
import {
  checkBadge,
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
const FLIGHT_MS = 1400;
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
// 리모델링: 풀스택 1·2·QA 좌석을 하나의 개발실로 합쳤다. roles.json의 zone 값은 그대로 두고 여기서 모은다.
const ZONE_ALIAS = { dev1: "dev", dev2: "dev", qa: "dev", art: "dev" }; // art는 팀 열 없이 남는 빈 좌석에 앉는다.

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
    // 랙 3개는 drawServerRacks가 그린다(실행 중인 서버만 불이 켜진다).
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
    const compact = w < 480;
    const wide = w >= 560;
    // 바닥 타일 무늬 (은은한 격자선, 사각형 수 최소화)
    const floorTop = y + 76;
    const floorBot = snap(y + h - 54);
    const floorH = Math.max(0, floorBot - floorTop);
    if (floorH >= 48) {
      const hStep = compact ? 48 : 40;
      for (let ty = floorTop + hStep; ty < floorBot - 8; ty += hStep) {
        out.push(r(x + 8, snap(ty), w - 16, 4, "#1C2640"));
      }
      const vStep = compact ? 64 : 56;
      for (let tx = x + vStep; tx < x + w - 16; tx += vStep) {
        out.push(r(snap(tx), floorTop, 4, floorH, "#1A233B"));
      }
    }
    // 천장 조명 바 (위 벽과 좌석 영역 사이)
    const lightCount = compact ? 2 : 3;
    const lightW = compact ? 44 : 56;
    for (let k = 0; k < lightCount; k++) {
      const lx = snap(x + ((k + 0.5) * w) / lightCount - lightW / 2);
      const ly = y + 72;
      out.push(
        r(lx - 4, ly + 4, lightW + 8, 8, "#60A5FA14"),
        r(lx, ly, lightW, 4, "#334155"),
        r(lx + 4, ly, lightW - 8, 4, "#BAE6FD88"),
      );
    }
    // 벽면 칸반 보드: 백엔드(초록)·프론트(파랑)·QA(보라) 줄
    const bx = x + w - 100;
    const by = y + 8;
    out.push(
      r(bx, by, 88, 14, "#0F172A"),
      r(bx + 4, by + 4, 22, 6, "#22C55E"),
      r(bx + 32, by + 4, 22, 6, "#3B82F6"),
      r(bx + 60, by + 4, 22, 6, "#A855F7"),
    );
    // 개발실 인테리어: 위 벽(창문·포스터·화이트보드·빌드 상태등·시계, y+32..70), 아래 벽(서류장·프린터·공용 선반·정수기·화분, bottom-48..bottom).
    const top = y + 32;
    const bottom = snap(y + h - 8);
    const winCount = w >= 480 ? 2 : 1;
    for (let k = 0; k < winCount; k++) {
      const wx = x + 16 + k * 72;
      out.push(
        r(wx, top, 60, 36, "#334155"),
        r(wx + 4, top + 4, 52, 28, "#0C1A3A"),
        r(wx + 28, top + 4, 4, 28, "#334155"),
        r(wx + 12, top + 10, 4, 4, "#FDE68A"),
        r(wx + 40, top + 18, 4, 4, "#E2E8F0"),
      );
    }
    // 화이트보드(위 가운데): 할 일 줄과 포스트잇
    const wbW = Math.min(144, Math.max(88, snap(w * 0.22)));
    const wbX = snap(x + (w - wbW) / 2);
    out.push(
      r(wbX, top, wbW, 38, "#94A3B8"),
      r(wbX + 4, top + 4, wbW - 8, 30, "#F1F5F9"),
      r(wbX + 10, top + 8, snap(wbW * 0.38), 4, "#3B82F6"),
      r(wbX + 10, top + 16, snap(wbW * 0.5), 4, "#64748B"),
      r(wbX + 10, top + 24, snap(wbW * 0.28), 4, "#22C55E"),
      r(wbX + wbW - 26, top + 6, 14, 12, "#FDE047"),
      r(wbX + wbW - 20, top + 20, 12, 10, "#F9A8D4"),
    );
    // 벽 장식 포스터 (창문과 화이트보드 사이 여백이 충분할 때)
    const winRight = x + 16 + winCount * 72;
    if (wide && wbX - winRight >= 40) {
      const postX = snap((winRight + wbX) / 2 - 14);
      out.push(
        r(postX, top + 2, 28, 32, "#1E293B"),
        r(postX + 4, top + 6, 20, 24, "#0F172A"),
        r(postX + 6, top + 8, 12, 4, "#22C55E"),
        r(postX + 6, top + 14, 16, 4, "#3B82F6"),
        r(postX + 6, top + 20, 10, 4, "#A855F7"),
        r(postX + 18, top + 20, 4, 4, "#F59E0B"),
      );
    }
    // 벽시계(우상단, 칸반 아래)
    const ckX = x + w - 48;
    const hand = r(ckX + 12, top + 6, 4, 10, "#0F172A");
    out.push(
      r(ckX + 2, top + 2, 24, 24, "#E2E8F0"),
      r(ckX + 6, top + 6, 16, 16, "#F8FAFC"),
      animate ? hand.loop("opacity", { from: 0.3, to: 1, period: 1000, easing: "linear" }) : hand,
      r(ckX + 12, top + 12, 6, 4, "#0F172A"),
    );
    // 벽걸이 빌드·테스트 상태 모니터 (화이트보드와 시계 사이 여백이 충분할 때)
    if (!compact && ckX - (wbX + wbW) >= 48) {
      const bmX = snap((wbX + wbW + ckX) / 2 - 18);
      const bmLed = r(bmX + 26, top + 10, 4, 4, "#22C55E");
      out.push(
        r(bmX, top + 2, 36, 30, "#0F172A"),
        r(bmX + 4, top + 6, 28, 22, "#1E293B"),
        r(bmX + 6, top + 10, 16, 4, "#38BDF8"),
        animate ? bmLed.loop("opacity", { from: 0.25, to: 1, period: 1800, easing: "ease-in-out" }) : bmLed,
        r(bmX + 6, top + 16, 12, 4, "#A855F7"),
        r(bmX + 22, top + 16, 8, 4, "#22C55E"),
        r(bmX + 6, top + 22, 20, 4, "#334155"),
      );
    }
    // 아래 벽: 서류장(좌), 프린터, 공용 낮은 선반(중앙), 정수기, 화분(우) — 높이 48px 이내
    const cabCount = compact ? 1 : 2;
    for (let k = 0; k < cabCount; k++) {
      const fx = x + 16 + k * 34;
      out.push(
        r(fx, bottom - 44, 30, 44, "#475569"),
        r(fx + 4, bottom - 40, 22, 12, "#64748B"),
        r(fx + 4, bottom - 24, 22, 12, "#64748B"),
        r(fx + 11, bottom - 35, 8, 2, "#CBD5E1"),
        r(fx + 11, bottom - 19, 8, 2, "#CBD5E1"),
      );
    }
    const prX = x + 16 + cabCount * 34 + 10;
    const wcX = x + w - 76;
    if (prX + 52 < wcX - 8) {
      const prLed = r(prX + 34, bottom - 24, 4, 4, "#22C55E");
      out.push(
        r(prX - 4, bottom - 14, 52, 14, "#334155"),
        r(prX, bottom - 30, 44, 16, "#CBD5E1"),
        r(prX + 6, bottom - 34, 32, 4, "#F8FAFC"),
        r(prX + 6, bottom - 20, 22, 4, "#475569"),
        animate ? prLed.loop("opacity", { from: 0.2, to: 1, period: 1400, easing: "ease-in-out" }) : prLed,
      );
    }
    // 아래 벽 중앙 낮은 공용 선반 (책·장비 박스·미니 화분, 폭 여유가 있을 때만)
    const shelfLeft = prX + 64;
    const shelfRight = wcX - 16;
    if (!compact && shelfRight - shelfLeft >= 84) {
      const shW = Math.min(120, snap(shelfRight - shelfLeft));
      const shX = snap((shelfLeft + shelfRight - shW) / 2);
      out.push(
        r(shX, bottom - 28, shW, 28, "#293548"),
        r(shX + 4, bottom - 24, shW - 8, 10, "#0F172A"),
        r(shX + 4, bottom - 10, shW - 8, 6, "#1E293B"),
        // 팀 색 바인더·도서
        r(shX + 8, bottom - 22, 6, 8, "#22C55E"),
        r(shX + 16, bottom - 22, 6, 8, "#3B82F6"),
        r(shX + 24, bottom - 22, 6, 8, "#A855F7"),
        r(shX + 32, bottom - 20, 6, 6, "#F59E0B"),
        // 장비 박스 + 위쪽 작은 화분
        r(shX + shW - 36, bottom - 22, 24, 8, "#475569"),
        r(shX + shW - 32, bottom - 20, 8, 4, "#94A3B8"),
        r(shX + 12, bottom - 34, 12, 6, "#92400E"),
        r(shX + 14, bottom - 40, 8, 6, "#22C55E"),
      );
    }
    out.push(
      r(wcX, bottom - 48, 18, 12, "#7DD3FC"),
      r(wcX - 2, bottom - 36, 22, 36, "#E2E8F0"),
      r(wcX + 4, bottom - 30, 4, 4, "#3B82F6"),
      r(wcX + 10, bottom - 30, 4, 4, "#EF4444"),
    );
    const pX = x + w - 40;
    out.push(
      r(pX + 2, bottom - 12, 16, 12, "#92400E"),
      r(pX, bottom - 14, 20, 4, "#B45309"),
      r(pX + 6, bottom - 34, 8, 22, "#15803D"),
      r(pX, bottom - 28, 8, 8, "#22C55E"),
      r(pX + 12, bottom - 30, 8, 10, "#16A34A"),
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

// 개발실 전용 책상: 의자 + 듀얼 모니터 + 키보드·마우스 + 팀별 소품(머그·화분·포스트잇·노트)
function drawDevDesk(st, accentColor, isOffline, compact) {
  const maxW = Math.max(60, snap(st.cellW - 14));
  const dw = Math.min(compact ? 72 : 108, maxW);
  const dh = compact ? 24 : 28;
  const dx = snap(st.cx - dw / 2);
  const dy = snap(st.cy + 8);
  const scrCol = isOffline ? "#263248" : withAlpha(accentColor, "D9");
  const scrHi = isOffline ? "#334155" : "#F1F5F9CC";
  const wideDesk = dw >= 92;
  const out = [
    // 의자 (책상 뒤, 팀 색 등받이 포인트)
    r(snap(st.cx - 16), snap(st.cy - 6), 32, 14, "#1E293B"),
    r(snap(st.cx - 12), snap(st.cy - 12), 24, 8, "#273449"),
    r(snap(st.cx - 8), snap(st.cy - 12), 16, 4, withAlpha(accentColor, isOffline ? "33" : "88")),
    // 책상 그림자·상판·하이라이트 테두리·데스크 매트
    r(dx + 4, dy + dh, dw - 8, 4, "#080C18AA"),
    r(dx, dy, dw, dh, isOffline ? "#1E293B" : "#3B4A66"),
    r(dx + 4, dy + 4, dw - 8, dh - 8, isOffline ? "#162032" : "#526380"),
    r(dx + 4, dy + 4, dw - 8, 2, isOffline ? "#1E293B" : "#6B7E9E"),
    r(snap(st.cx - (wideDesk ? 22 : 18)), dy + 8, wideDesk ? 44 : 36, dh - 12, isOffline ? "#111827" : "#1E293B"),
    // 키보드 + 마우스
    r(snap(st.cx - (wideDesk ? 16 : 14)), dy + 12, wideDesk ? 26 : 22, 6, "#0F172A"),
    r(snap(st.cx - (wideDesk ? 14 : 12)), dy + 14, wideDesk ? 22 : 18, 2, isOffline ? "#334155" : "#94A3B8"),
    r(snap(st.cx + (wideDesk ? 14 : 12)), dy + 12, 4, 6, isOffline ? "#334155" : "#CBD5E1"),
  ];
  // 듀얼 모니터 (좌·우 2대 + 스탠드 목)
  const m1W = wideDesk ? 30 : dw >= 76 ? 24 : 20;
  const m2W = wideDesk ? 24 : dw >= 76 ? 20 : 16;
  const mH = wideDesk ? 10 : 8;
  const mGap = 4;
  const mStart = snap(st.cx - (m1W + mGap + m2W) / 2);
  const mTop = dy - (wideDesk ? 6 : 4);
  out.push(
    r(mStart + Math.floor(m1W / 2) - 2, dy + 2, 4, 4, "#1E293B"),
    r(mStart + m1W + mGap + Math.floor(m2W / 2) - 2, dy + 2, 4, 4, "#1E293B"),
    r(mStart, mTop, m1W, mH, "#0F172A"),
    r(mStart + 2, mTop + 2, m1W - 4, mH - 4, scrCol),
    r(mStart + 4, mTop + 2, Math.max(4, m1W - 12), 2, scrHi),
    r(mStart + m1W + mGap, mTop, m2W, mH, "#0F172A"),
    r(mStart + m1W + mGap + 2, mTop + 2, m2W - 4, mH - 4, scrCol),
  );
  // 팀마다 다른 책상 소품 (좁은 책상에서는 오른쪽 1개만)
  const rightPropX = dx + dw - 14;
  const leftPropX = dx + 6;
  if (st.col === 0) {
    // 백엔드: 커피 머그 + (여유 시) 터미널 노트
    out.push(r(rightPropX, dy + 10, 6, 6, "#F8FAFC"), r(rightPropX + 2, dy + 12, 2, 2, "#92400E"));
    if (dw >= 76) {
      out.push(r(leftPropX, dy + 8, 10, 12, "#0F172A"), r(leftPropX + 2, dy + 10, 6, 2, "#22C55E"), r(leftPropX + 2, dy + 14, 4, 2, "#94A3B8"));
    }
  } else if (st.col === 1) {
    // 프론트엔드: 미니 화분 + (여유 시) 컬러 포스트잇
    out.push(r(rightPropX, dy + 12, 6, 6, "#B45309"), r(rightPropX, dy + 8, 6, 4, "#22C55E"));
    if (dw >= 76) {
      out.push(r(leftPropX, dy + 8, 6, 6, "#FDE047"), r(leftPropX + 4, dy + 12, 6, 6, "#F472B6"));
    }
  } else {
    // QA: 체크리스트 노트 + (여유 시) 노란 머그
    out.push(
      r(rightPropX - 2, dy + 8, 8, 12, "#E2E8F0"),
      r(rightPropX, dy + 10, 4, 2, "#A855F7"),
      r(rightPropX, dy + 14, 4, 2, "#EF4444"),
    );
    if (dw >= 76) {
      out.push(r(leftPropX, dy + 10, 6, 6, "#FBBF24"), r(leftPropX + 2, dy + 12, 2, 2, "#78350F"));
    }
  }
  return out;
}

// 개발실 고정 좌석 6개: 열 = 팀(풀스택 1·2·QA), 행 2줄. 팀원 배치와 빈 책상이 같은 좌표를 쓴다.
const DEV_TEAMS = [
  { zone: "dev1", color: "#22C55E" },
  { zone: "dev2", color: "#3B82F6" },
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

// 인프라실 랙 3개: 실행 중인 서버(roles.json의 server 역할)가 앞에서부터 한 칸씩 차지해 녹색으로 켜지고,
// 나머지 칸은 평소처럼 여러 색 불이 깜빡이는 장식 랙으로 보인다. 켜진 랙 클릭은 팀원과 같다(선택·더블 클릭 터미널). 4개 이상이면 마지막 랙에 +N.
const RACK_SLOTS = 3;
const IDLE_LEDS = ["#22C55E", "#38BDF8", "#F59E0B", "#22C55E"];
function drawServerRacks(box, servers, { animate, selected, onSelect, onOpen }) {
  const active = servers.filter((m) => m.state !== "ERROR" && m.state !== "OFFLINE");
  const rackW = 44, gap = 14, on = "#22C55E";
  const rackH = Math.min(84, snap(box.h - 70));
  const startX = snap(box.x + (box.w - (RACK_SLOTS * rackW + (RACK_SLOTS - 1) * gap)) / 2);
  const ry = snap(box.y + box.h - rackH - 30);
  const rows = Math.min(4, Math.floor((rackH - 16) / 16));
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
  if (member.role?.zone === "server") return "server"; // 서버는 상태와 관계없이 인프라실 랙으로
  if (member.state === "TESTING") return "dev";
  // PM을 뺀 팀원은 실제로 움직일 때(작업·테스트·소통)와 사람이 봐야 할 때(승인 필요·오류)만 자리에 있고, 나머지는 휴게실.
  if (!member.lead && ["IDLE", "COMPLETED", "WAITING"].includes(member.state)) return "lounge";
  // 소통 중(최근 지시·보고)은 자기 자리에서 서류·말풍선으로만 보인다(회의실 없음).
  const z = ZONE_ALIAS[member.role?.zone] ?? member.role?.zone;
  return VALID_ZONES.has(z) ? z : "lounge";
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

  // 개발실 책상 6개는 사람이 없어도 그린다(팀 색 듀얼 모니터, 빈자리는 어둡게).
  const seats = devSeats(rooms.dev);
  const devSlot = assignDevSeats(byZone.dev);
  const occupied = new Set(devSlot ?? []);
  const devBox = rooms.dev;
  const devCompact = devBox.w < 480;
  const devRugTop = devBox.y + 80;
  const devRugH = Math.max(40, devBox.h - 142);
  const cw = (devBox.w - 16) / 3;
  // 팀 열마다 은은한 카펫(매우 옅은 내부 면 + 팀 색 얇은 테두리만 살려 책상이 묻히지 않게)
  for (let c = 0; c < 3; c++) {
    const col = DEV_TEAMS[c].color;
    const rx = snap(devBox.x + 8 + cw * c + cw * (devCompact ? 0.14 : 0.17));
    const rw = Math.max(40, snap(cw * (devCompact ? 0.72 : 0.66)));
    layers.push(
      r(rx, devRugTop, rw, devRugH, withAlpha(col, "0A")),
      // 테두리 4면만 팀 색 포인트
      r(rx, devRugTop, rw, 2, withAlpha(col, "44")),
      r(rx, devRugTop + devRugH - 2, rw, 2, withAlpha(col, "38")),
      r(rx, devRugTop + 2, 2, Math.max(8, devRugH - 4), withAlpha(col, "28")),
      r(rx + rw - 2, devRugTop + 2, 2, Math.max(8, devRugH - 4), withAlpha(col, "28")),
    );
  }
  // 1행·2행 사이 중앙 바닥 케이블 트레이 라인
  const midY = snap(devRugTop + devRugH / 2);
  layers.push(r(devBox.x + 16, midY, Math.max(40, devBox.w - 32), 4, "#0F172A88"));
  // 팀 열 사이 칸막이 파티션 (+ 폭이 충분하면 중앙 교차점에 작은 공용 선반/화분)
  const partW = devCompact ? 4 : 8;
  for (let p = 1; p <= 2; p++) {
    const px = snap(devBox.x + 8 + cw * p - partW / 2);
    const py = devRugTop + 8;
    const ph = Math.max(32, devRugH - 16);
    layers.push(
      r(px, py, partW, ph, "#1E293B"),
      r(px, py, partW, 4, "#475569"),
      r(px, py + ph - 4, partW, 4, "#475569"),
    );
    if (!devCompact) {
      layers.push(
        r(px + 2, py + 4, partW - 4, ph - 8, "#2D3A54"),
        r(px + 2, snap(py + ph * 0.25), partW - 4, 8, withAlpha(DEV_TEAMS[p - 1].color, "88")),
        r(px + 2, snap(py + ph * 0.72), partW - 4, 8, withAlpha(DEV_TEAMS[p].color, "88")),
      );
    }
    if (devBox.w >= 540) {
      // 파티션 중앙 작은 공용 선반 + 미니 화분
      layers.push(
        r(px - 4, midY - 6, 16, 14, "#334155"),
        r(px - 2, midY - 4, 12, 10, "#1E293B"),
        r(px, midY - 2, 8, 6, "#92400E"),
        r(px, midY - 6, 8, 4, "#22C55E"),
      );
    }
  }
  seats.forEach((st, k) => {
    layers.push(...drawDevDesk(st, DEV_TEAMS[st.col].color, !occupied.has(k), devCompact));
  });

  for (const zone of Object.keys(ROOM_META)) {
    const list = byZone[zone];
    if (!list.length || zone === "server") continue; // 서버는 캐릭터가 아니라 랙으로 그린다(아래)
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
      const check = isOffline ? null : checkBadge(m.task);
      const checkEl = check && div().max_w(cardW).text_size(9).text_color(check.color).truncate().child(check.text);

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
            .when(Boolean(vis.bubble.head), (el) => el.child(div().text_size(9).text_color("#E2E8F0").truncate().child(vis.bubble.head)))
            .child(vis.bubble.dots ? typingDots(idx, animate) : vis.bubble.text)
        : null;

      const figureEl = !isOffline
        ? duckMood(vis.mood, charH, {
            species: m.role?.species ?? speciesOf(m.app ?? m.ai ?? "claude"),
            colors: {
              body: roleColor,
              shade: darkenHex(roleColor, 0.72),
            },
            still: !animate,
          })
        : div().w(charW).h(Math.round(charH * 0.5));

      const slotW = Math.max(cardW, charW + 8, big ? 180 : 0);
      const slotH = charH + (bubbleEl ? (big ? 64 : vis.bubble.head ? 58 : 44) : 26) + (checkEl ? 14 : 0);
      const maxLeft = Math.max(box.x + 4, box.x + box.w - slotW - 4);

      const left = Math.min(maxLeft, Math.max(box.x + 4, Math.round(cx - slotW / 2)));
      const memberEl =
        v_flex()
          .id(safeId("office-member-", m.id))
          .absolute()
          .left(left)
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
          .child(badge)
          .when(Boolean(checkEl), (el) => el.child(checkEl));
      // 휴게 공간: 자기 칸 안에서 천천히 좌우로 거닌다(네이티브 .loop, 다시 그리지 않음). 팀원마다 주기를 달리해 엇갈리게.
      const stroll = zone === "lounge" && animate && !isOffline
        ? Math.max(0, Math.min(28, Math.floor((cellW - slotW) / 2) + 12))
        : 0;
      memberEls.push(
        stroll > 0
          ? memberEl.loop("left", {
              from: Math.max(box.x + 4, left - stroll),
              to: Math.min(maxLeft, left + stroll),
              period: 5200 + (idx % 4) * 1300,
              easing: "ease-in-out",
            })
          : memberEl,
      );
    });
  }

  // 지시·보고 서류(캐릭터 위 레이어)
  const docEls = [];
  for (const doc of deliveries) {
    const fromPt = positions.get(doc.from);
    const toPt = positions.get(doc.to);
    if (!fromPt || !toPt) continue;
    docEls.push(drawDelivery(doc, fromPt, toPt, linkColor(doc.type, resolveLinkStatus(doc, model)), { landed: !animate || landed.has(doc.key), animate }));
  }

  // 인프라실 장식 봇(기본 이름 "토토"): 클릭 시 이름을 수정할 수 있다.
  const srv = rooms.server;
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
  const edX = Math.max(8, Math.min(canvasW - edW - 8, srv.x + Math.round((srv.w - edW) / 2)));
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
    .w(canvasW)
    .h(canvasH)
    .overflow_hidden()
    .children(layers)
    .children(drawServerRacks(rooms.server, byZone.server, { animate, selected, onSelect, onOpen }))
    .child(dummyEl)
    .children(memberEls)
    .children(docEls)
    .when(Boolean(totoEditorEl), (el) => el.child(totoEditorEl));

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
