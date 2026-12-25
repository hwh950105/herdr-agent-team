// 사무실 그림 조각(미드나잇 스튜디오). 상태를 모르고 좌표와 색만 받아 요소 배열을 돌려준다.
import { div } from "gpui-kit";
import { withAlpha } from "./ui-common.js";
import { tr } from "./i18n.js";

export const r = (x, y, w, h, c) => div().absolute().left(x).top(y).w(w).h(h).bg(c);
/** 둥근 모서리·테두리가 있는 사각형. */
export const box = (x, y, w, h, c, rad = 0, line = null, lineW = 1) => {
  const el = r(x, y, w, h, c).rounded(rad);
  return line ? el.border(lineW).border_color(line) : el;
};
export const text = (x, y, w, value, size, color, align = null) => {
  const el = div().absolute().left(x).top(y).w(w).text_size(size).font_semibold().text_color(color).truncate().child(value);
  return align === "center" ? el.text_center() : el;
};
export const pulse = (el, animate, period = 2800, from = 0.35) => (animate ? el.loop("opacity", { from, to: 1, period }) : el);

const OAK = "#C89B6E", OAK_HI = "#DFB88C", OAK_LO = "#8A6542", PANEL = "#5C432F", PANEL_LO = "#3B2A1D";

/** 벽과 스모크 월넛 바닥. */
export function shell(W, H, wallH) {
  const out = [r(0, 0, W, wallH, "#151C2B"), r(0, 0, W, 6, "#0C101A"), r(0, 6, W, 2, "#F5A62338")];
  for (const x of [4, 8, W - 12, W - 8]) out.push(r(x, 12, 2, wallH - 30, "#382B22"));
  out.push(r(0, wallH - 17, W, 4, "#8C6849"), r(0, wallH - 13, W, 10, "#4E3929"), r(0, wallH - 3, W, 3, "#2B1F16"), r(0, wallH, W, H - wallH, "#181412"));
  const planks = ["#25201C", "#221D1A", "#27211D", "#201B18"];
  for (let i = 0, y = wallH + 1; y < H; i++, y += 28) {
    out.push(r(0, y, W, Math.min(27, H - y), planks[i % 4]));
    for (let x = (i % 3) * 58 + 36; x < W; x += 172) out.push(r(x, y, 1, Math.min(27, H - y), "#191513"));
  }
  return out.concat(r(0, wallH, W, 10, "#080A1073"), r(0, wallH + 10, W, 6, "#080A102E"));
}

const TOWERS = [[4, 58, 28], [30, 82, 34], [62, 68, 26], [86, 98, 36], [120, 74, 30], [148, 90, 38], [184, 64, 38]]; // x, 높이, 폭
const TOWER_COLORS = ["#17233B", "#1B2945", "#152036", "#1E2E4D", "#162238", "#1B2A47", "#141E33"];
/** 야경 창. 넓으면 스카이라인을 이어 붙인다. */
export function nightWindow(x, y, w, h, animate) {
  const iw = w - 6, ih = h - 12;
  const sky = [r(0, 0, iw, ih, "#0C1427"), r(0, Math.round(ih * 0.35), iw, ih, "#121D37"), r(0, Math.round(ih * 0.7), iw, ih, "#192948")];
  [[15, 11], [47, 21], [75, 7], [125, 15], [159, 8], [33, 41], [143, 31]].forEach(([sx, sy], i) => {
    for (let dx = 0; sx + dx < iw; dx += 222) sky.push(pulse(r(sx + dx, sy, 2, 2, "#E2ECFF"), animate && i % 2 === 1, 2600 + i * 300));
  });
  sky.push(box(iw - 44, 9, 16, 16, "#FDE68A", 8), box(iw - 38, 7, 12, 12, "#0C1427", 6));
  for (let dx = 0; dx < iw; dx += 222) TOWERS.forEach(([tx, th, tw], i) => {
    const bx = tx + dx, by = ih - th;
    if (bx >= iw) return;
    sky.push(r(bx, by, tw, th, TOWER_COLORS[i]), r(bx, by, tw, 2, "#94B9FF29"));
    for (let wy = by + 8; wy < ih - 8; wy += 10) for (let wx = bx + 5; wx < bx + tw - 6; wx += 8) {
      const k = (wx * 7 + wy * 3) % 5;
      if (k) sky.push(r(wx, wy, 4, 5, k === 1 || k === 3 ? "#D9AE61" : "#30436A"));
    }
  });
  return [
    box(x, y, w, h, "#0D1322", 6, "#2C3750", 3),
    div().absolute().left(x + 3).top(y + 3).w(iw).h(ih).overflow_hidden().children(sky),
    r(x + Math.round(w / 2) - 2, y + 3, 4, ih, "#263148"), r(x + 3, y + Math.round(h * 0.57), iw, 3, "#263148"),
    r(x - 4, y + h - 6, w + 8, 6, OAK), r(x - 4, y + h, w + 8, 2, OAK_LO),
    box(x + 10, y + h - 17, 12, 11, "#B4654A", 2), box(x + 8, y + h - 24, 16, 8, "#34A853", 3), box(x + 13, y + h - 28, 6, 6, "#4ADE80", 2),
  ];
}

/** 구역: 옅은 바탕, 테두리, 왼쪽 위 이름. */
export const zone = (b, bg, color) => box(b.x, b.y, b.w, b.h, bg, 8, withAlpha(color, "59"));
export const zoneLabel = (b, label, color) => div().absolute().left(b.x + 10).top(b.y + 6).px(8).py(1).rounded(4)
  .bg(withAlpha(color, "26")).border(1).border_color(withAlpha(color, "73")).text_size(9).font_bold().text_color(color).whitespace_nowrap().child(label);

export function plant(x, y) {
  return [
    box(x + 4, y + 26, 18, 10, "#00000047", 4), box(x + 5, y + 18, 16, 14, "#C9B8A3", 2), r(x + 5, y + 30, 16, 2, "#8C7B68"), r(x + 4, y + 16, 18, 4, "#DDD0BF"),
    box(x + 2, y + 6, 10, 10, "#2E7D52", 3), box(x + 12, y + 4, 11, 11, "#3BA368", 3), box(x + 7, y, 10, 10, "#4ADE80", 3),
  ];
}

export function chairBack(cx, y) {
  return [box(cx - 18, y, 36, 34, "#2C344A", 6, "#3D4763", 2), box(cx - 14, y + 6, 28, 16, "#232A3C", 3)];
}

/** 책상·보조 모니터·램프(아트는 태블릿). (x, y)는 상판 왼쪽 위. */
export function workdesk(x, y, w, color, { on, tablet = false }) {
  const out = [
    box(x + 4, y + 48, w - 8, 12, "#06080E73", 6), r(x + 6, y + 42, 6, 16, "#1A1F2E"), r(x + w - 12, y + 42, 6, 16, "#1A1F2E"),
    box(x, y, w, 10, OAK, 3), r(x + 2, y, w - 4, 2, OAK_HI), r(x + 2, y + 8, w - 4, 2, OAK_LO),
    r(x + 4, y + 10, w - 8, 36, PANEL), r(x + 4, y + 43, w - 8, 3, PANEL_LO), r(x + 12, y + 13, w - 24, 2, withAlpha(color, on ? "BF" : "59")),
    box(x + 8, y - 22, 32, 20, "#0F1524", 2, "#334155", 2), r(x + 21, y - 2, 6, 3, "#475569"),
  ];
  if (on) out.push(r(x + 12, y - 18, 14, 2, color), r(x + 12, y - 14, 22, 2, "#94A3B8BF"), r(x + 12, y - 10, 18, 2, "#64748BBF"));
  if (tablet) return out.concat(box(x + w - 42, y - 12, 28, 13, "#1E293B", 2, color), ...["#EC4899", "#F59E0B", "#38BDF8"].map((c, i) => box(x + w - 39 + i * 8, y - 9, 6, 6, c, 3)));
  return out.concat(r(x + w - 22, y - 2, 12, 3, "#334155"), r(x + w - 17, y - 16, 2, 14, "#475569"), box(x + w - 25, y - 22, 16, 7, on ? "#F5A623" : "#6B5A3C", 3));
}

export function bookshelf(x, y) { // 92x82
  const colors = ["#EF4444", "#F59E0B", "#3B82F6", "#22C55E", "#A855F7", "#EC4899", "#38BDF8", "#CBD5E1"];
  const out = [box(x, y, 92, 82, "#3E2D22", 4, PANEL, 2)];
  for (let k = 0; k < 3; k++) {
    const sy = y + 24 + k * 25;
    out.push(r(x + 4, sy, 84, 3, "#2B1F16"));
    for (let i = 0; i < 9; i++) { const h = 13 + ((i + k) % 3) * 2; out.push(box(x + 7 + i * 9, sy - h, 7, h, withAlpha(colors[(i + k * 3) % 8], "D9"), 1)); }
  }
  return out;
}

export function swatches(x, y) {
  return [box(x, y, 84, 52, "#161D2C", 4, "#334155"), text(x + 6, y + 4, 72, tr`컬러 보드`, 9, "#94A3B8"),
    ...["#EC4899", "#F59E0B", "#3B82F6", "#22C55E", "#A855F7"].map((c, i) => box(x + 6 + i * 14, y + 22, 11, 22, c, 2))];
}

const SOFAS = [["#7A4B3A", "#9B6450", "#8D5845"], ["#315753", "#44756F", "#3B6863"]];
export function sofa(cx, y, i) { // 86x62
  const [body, line, seat] = SOFAS[i % 2];
  return [box(cx - 43, y, 86, 62, body, 10, line, 2), box(cx - 33, y + 8, 66, 38, seat, 6)];
}

export function floorLamp(x, y, animate) {
  return [animate ? box(x - 20, y - 12, 54, 54, "#F5A62324", 27).loop("opacity", { from: 0.5, to: 1, period: 4200 }) : box(x - 20, y - 12, 54, 54, "#F5A62324", 27),
    box(x, y, 14, 10, "#F5C469", 4), r(x + 6, y + 10, 2, 26, "#64748B"), r(x, y + 36, 14, 3, "#475569")];
}

export function coffeeTable(cx, y) {
  return [box(cx - 36, y, 72, 32, "#4E3929", 14, "#8C6849", 2), box(cx - 18, y + 9, 10, 10, "#F4E9DC", 5), box(cx + 6, y + 11, 10, 10, "#F59E0B", 5)];
}

export function espressoBar(x, y, w, animate) { // 높이 62
  const out = [box(x, y + 14, w, 14, "#3B2D23", 3)];
  ["#F4E9DC", "#F59E0B", "#60A5FA", "#F4E9DC", "#EC4899"].forEach((c, i) => { if (10 + i * 20 < w - 80) out.push(box(x + 10 + i * 20, y + 8, 10, 10, c, 2)); });
  out.push(box(x + w - 58, y, 42, 28, "#334155", 4, "#64748B"), box(x + w - 50, y + 8, 26, 14, "#0F172A", 2), pulse(r(x + w - 42, y + 3, 10, 3, "#EF4444"), animate),
    box(x, y + 30, w, 10, OAK, 2), r(x, y + 38, w, 2, OAK_LO), r(x + 2, y + 40, w - 4, 22, PANEL));
  for (let lx = x + 12; lx < x + w - 8; lx += 14) out.push(r(lx, y + 42, 2, 18, "#453122"));
  return out;
}
