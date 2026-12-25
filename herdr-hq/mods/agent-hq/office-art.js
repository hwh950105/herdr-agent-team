// 사무실 그림 조각(4px 격자 픽셀아트). 상태를 모르고 좌표와 색만 받아 요소 배열을 돌려준다.
import { div } from "gpui-kit";
import { darkenHex, withAlpha } from "./ui-common.js";

const U = 4;
export const snap = (v) => Math.round(v / U) * U;
export const r = (x, y, w, h, c) => div().absolute().left(x).top(y).w(w).h(h).bg(c);

export const INK = "#3B2F2A";
export const PAPER = "#FFFDF7";
const WOOD = "#B9824F", WOOD_HI = "#D6A46E", WOOD_LO = "#8A5A34";
const LEAF = "#4C9A5B", LEAF_HI = "#73BE74", LEAF_LO = "#2F6E44";

/** 하루의 빛. tint는 바닥·가구 위에 덮는 색, sky는 위→아래 띠. */
export function daylight(now) {
  const h = new Date(now ?? Date.now()).getHours();
  if (h >= 7 && h < 17) return { key: "day", sky: ["#7CC4F0", "#A5D9F5", "#D3EEF8"], tint: null, sun: "#FFE58A", far: "#9DB9C9", near: "#7B9DB0" };
  if ((h >= 17 && h < 19) || (h >= 5 && h < 7)) return { key: "dusk", sky: ["#6E6BA8", "#E58F7B", "#F9C98B"], tint: "#7A35181F", sun: "#FFB75E", far: "#8A6A86", near: "#5F4B6B" };
  return { key: "night", sky: ["#141B3C", "#1F2A55", "#33407A"], tint: "#0B123A66", sun: "#F4F1D0", far: "#27325F", near: "#18204A" };
}

export function floor(x, y, w, h) {
  const out = [r(x, y, w, h, "#DDB483")];
  const plank = 32;
  for (let i = 0, py = y; py < y + h; i++, py += plank) {
    const ph = Math.min(plank, y + h - py);
    if (i % 2) out.push(r(x, py, w, ph, "#DAB07F"));
    out.push(r(x, py, w, 1, "#CFA36F"));
    for (let px = x + ((i * 172) % 460) + 60; px < x + w; px += 460) out.push(r(px, py, 1, ph, "#CFA36F"));
  }
  return out;
}

/** 창 하나: 하늘 띠, 해·달, 건물, 구름, 창틀. */
export function windowPane(x, y, w, h, light, animate, seed = 0) {
  const iw = w - 12, ih = h - 12;
  const inside = [
    r(0, 0, iw, ih, light.sky[0]),
    r(0, Math.round(ih * 0.38), iw, ih, light.sky[1]),
    r(0, Math.round(ih * 0.68), iw, ih, light.sky[2]),
  ];
  if (seed === 0) inside.push(r(iw - 32, 10, 16, 16, light.sun), r(iw - 28, 6, 8, 24, light.sun), r(iw - 36, 14, 24, 8, light.sun));
  if (light.key === "night") for (let i = 0; i < 6; i++) inside.push(r((i * 37 + seed * 19 + 8) % iw, (i * 23 + 6) % Math.round(ih * 0.5), 2, 2, "#FFFFFFCC"));
  const towers = [[0, 0.3], [0.14, 0.46], [0.3, 0.24], [0.46, 0.4], [0.62, 0.3], [0.78, 0.5], [0.9, 0.34]];
  towers.forEach(([fx, fh], i) => {
    const t = (fh + ((i + seed) % 3) * 0.05) * ih, bx = snap(fx * iw), bw = snap(iw * 0.15) + 4;
    inside.push(r(bx, ih - t, bw, t, i % 2 ? light.near : light.far));
    if (light.key !== "day") inside.push(r(bx + 4, ih - t + 6, 3, 3, "#FFE08A"), r(bx + bw - 9, ih - t + 14, 3, 3, "#FFE08A"));
  });
  if (light.key !== "night") {
    const cloud = div().absolute().left(12).top(12 + seed * 8).w(40).h(12).children([r(0, 4, 40, 8, "#FFFFFFD9"), r(8, 0, 20, 8, "#FFFFFFD9")]);
    inside.push(animate ? cloud.loop("left", { from: -20, to: Math.max(20, iw - 24), period: 60000 + seed * 14000, easing: "linear" }) : cloud);
  }
  return [
    r(x, y, w, h, "#FFFFFF"),
    r(x, y + h, w, 4, "#CDBB9E"),
    div().absolute().left(x + 6).top(y + 6).w(iw).h(ih).overflow_hidden().children(inside),
    r(x + Math.round(w / 2) - 2, y + 6, 4, ih, "#FFFFFF"),
    r(x - 4, y + h - 2, w + 8, 6, "#F4E8D2"),
  ];
}

export function plant(x, y, big = false) { // (x, y)는 화분 바닥 왼쪽
  if (!big) return [
    r(x, y - 12, 16, 12, "#E07A5F"), r(x, y - 12, 16, 3, "#F2A48E"),
    r(x + 4, y - 24, 8, 12, LEAF), r(x - 2, y - 20, 8, 6, LEAF_HI), r(x + 10, y - 22, 8, 6, LEAF_LO),
  ];
  return [
    r(x + 2, y, 32, 3, "#00000022"),
    r(x + 6, y - 20, 24, 20, "#F4F1EA"), r(x + 6, y - 20, 24, 4, "#FFFFFF"), r(x + 24, y - 16, 6, 16, "#D9D3C7"),
    r(x + 16, y - 44, 4, 24, LEAF_LO),
    r(x + 2, y - 44, 14, 10, LEAF), r(x - 4, y - 52, 14, 10, LEAF_HI), r(x + 20, y - 42, 16, 10, LEAF_LO),
    r(x + 22, y - 54, 14, 12, LEAF), r(x + 10, y - 62, 12, 18, LEAF_HI), r(x + 14, y - 60, 3, 14, LEAF),
  ];
}

/** 창으로 들어온 햇빛(낮에만). 계단처럼 비스듬히 떨어진다. */
export function sunbeam(x, y, w, light) {
  if (light.key !== "day") return [];
  return [0, 1, 2, 3, 4].map((i) => r(x + i * 12, y + i * 12, w, 12, "#FFF6CF55"));
}

export function rug(x, y, w, h, color) {
  return [
    div().absolute().left(x).top(y).w(w).h(h).rounded(10).bg("#F3E7D3"),
    div().absolute().left(x).top(y).w(w).h(h).rounded(10).bg(withAlpha(color, "4D")),
    div().absolute().left(x + 6).top(y + 6).w(w - 12).h(h - 12).rounded(6).border(2).border_color(withAlpha(color, "80")),
  ];
}

/** 의자 등받이(사람 뒤). */
export function chair(cx, y, color) {
  return [r(cx - 18, y, 36, 36, darkenHex(color, 0.55)), r(cx - 14, y + 4, 28, 28, darkenHex(color, 0.75))];
}

/** 책상 앞면과 상판. (x, y)는 상판 왼쪽 위. */
export function desk(x, y, w, color, lit) {
  return [
    r(x + 4, y + 50, w - 8, 4, "#00000026"),
    r(x + 6, y + 14, w - 12, 36, WOOD), r(x + 6, y + 14, w - 12, 5, WOOD_LO),
    r(x + 6, y + 46, 8, 6, WOOD_LO), r(x + w - 14, y + 46, 8, 6, WOOD_LO),
    r(x, y, w, 14, WOOD_HI), r(x, y, w, 3, "#EBC394"),
    r(x, y + 14, w, 2, lit ? color : WOOD_LO),
  ];
}

/** 책상 위 모니터. 켜져 있으면 역할마다 다른 화면을 보인다. */
export function monitor(x, bottom, kind, color, on, animate) {
  const w = 44, h = 32, y = bottom - h - 6;
  const out = [r(x + 18, bottom - 6, 8, 6, "#57534E"), r(x + 12, bottom - 2, 20, 2, "#44403C"), r(x, y, w, h, "#2B2A33"), r(x + 3, y + 3, w - 6, h - 6, on ? "#17223B" : "#3E3D48")];
  if (!on) return out.concat(r(x + 6, y + 6, 10, 2, "#FFFFFF22"));
  const bar = (dx, dy, bw, c) => r(x + dx, y + dy, bw, 3, c);
  if (kind === "dev2") out.push(r(x + 6, y + 6, 14, 20, "#F472B6"), r(x + 22, y + 6, 16, 8, "#60A5FA"), r(x + 22, y + 17, 16, 9, "#FBBF24"));
  else if (kind === "qa") for (let i = 0; i < 3; i++) out.push(r(x + 7, y + 6 + i * 7, 4, 4, i === 2 ? "#F87171" : "#4ADE80"), bar(14, 7 + i * 7, 20 - i * 4, "#CBD5E1"));
  else if (kind === "art") out.push(r(x + 6, y + 6, 32, 20, "#FDE68A"), r(x + 10, y + 14, 12, 12, "#34D399"), r(x + 24, y + 9, 8, 8, "#FB7185"));
  else out.push(bar(6, 6, 14, color), bar(10, 11, 22, "#93C5FD"), bar(10, 16, 16, "#FCD34D"), bar(6, 21, 10, color));
  if (animate) out.push(r(x + 34, y + 23, 4, 3, "#FFFFFF").loop("opacity", { from: 0, to: 1, period: 1100 }));
  return out;
}

/** 책상 위 소품: 역할마다 하나. (x, bottom)은 상판 위 왼쪽. */
export function deskProp(x, bottom, kind) {
  if (kind === "qa") return [r(x + 4, bottom - 20, 14, 14, "#57534E"), r(x + 7, bottom - 17, 8, 8, "#BAE6FD"), r(x + 16, bottom - 8, 4, 4, "#57534E"), r(x + 19, bottom - 5, 5, 5, "#92400E")];
  if (kind === "dev2") return [r(x + 6, bottom - 10, 12, 10, "#F8FAFC"), r(x + 7, bottom - 22, 3, 12, "#F472B6"), r(x + 11, bottom - 20, 3, 10, "#60A5FA"), r(x + 15, bottom - 24, 3, 14, "#FBBF24")];
  if (kind === "art") return [r(x + 2, bottom - 8, 22, 8, "#FFF7ED"), r(x + 5, bottom - 6, 4, 4, "#EF4444"), r(x + 11, bottom - 6, 4, 4, "#3B82F6"), r(x + 17, bottom - 6, 4, 4, "#22C55E")];
  return [r(x + 6, bottom - 12, 12, 12, "#FFFFFF"), r(x + 18, bottom - 9, 4, 6, "#FFFFFF"), r(x + 8, bottom - 12, 8, 3, "#7C4A2A")];
}

/** 확인할 보고 서류 더미: 한 건에 한 장(최대 9장). */
export function paperPile(x, bottom, n) {
  const out = [];
  for (let i = 0; i < Math.min(9, n); i++) {
    const dx = [0, 3, 1][i % 3], y = bottom - 5 - i * 5;
    out.push(r(x + dx, y, 32, 5, i % 2 ? "#F1E9DA" : "#FFFFFF"), r(x + dx, y + 4, 32, 1, "#BFB29C"));
  }
  return out;
}

export function easel(x, y) {
  return [r(x + 4, y + 8, 4, 56, WOOD_LO), r(x + 36, y + 8, 4, 56, WOOD_LO), r(x, y, 44, 36, "#FFFFFF"), r(x + 4, y + 4, 36, 28, "#BFE3F2"), r(x + 4, y + 20, 36, 12, LEAF_HI), r(x + 26, y + 8, 8, 8, "#FFD166"), r(x, y + 36, 44, 4, WOOD_LO)];
}

export function bookshelf(x, y, w, h) {
  const out = [r(x, y, w, h, WOOD_LO), r(x + 4, y + 4, w - 8, h - 8, "#6B4427")];
  const colors = ["#E76F51", "#F4A261", "#E9C46A", "#2A9D8F", "#457B9D", "#B56576"];
  const rows = Math.max(1, Math.floor((h - 8) / 28));
  for (let k = 0; k < rows; k++) {
    const by = y + 4 + (k + 1) * 28;
    for (let i = 0, bx = x + 7; bx < x + w - 12; i++, bx += 9) if ((i + k * 2) % 6 !== 5) out.push(r(bx, by - 18 - ((i * 3 + k) % 3) * 2, 7, 18 + ((i * 3 + k) % 3) * 2, colors[(i + k) % 6]));
    out.push(r(x + 4, by, w - 8, 3, WOOD_LO));
  }
  return out;
}

/** 회의용 원탁과 의자. */
export function roundTable(cx, cy) {
  const stool = (x, y, c) => div().absolute().left(x).top(y).w(28).h(22).rounded(8).bg(c);
  return [
    stool(cx - 70, cy - 10, "#E9A03B"), stool(cx + 42, cy - 10, "#5AA9A0"), stool(cx - 14, cy - 46, "#D97757"),
    div().absolute().left(cx - 46).top(cy - 22).w(92).h(48).rounded(24).bg(WOOD_LO),
    div().absolute().left(cx - 46).top(cy - 28).w(92).h(48).rounded(24).bg(WOOD_HI),
    r(cx - 22, cy - 14, 22, 14, "#FFFFFF"), r(cx - 18, cy - 10, 14, 2, "#94A3B8"), r(cx - 18, cy - 6, 10, 2, "#94A3B8"),
    r(cx + 12, cy - 12, 10, 10, "#FFFFFF"), r(cx + 14, cy - 12, 6, 3, "#7C4A2A"),
  ];
}

/** 카페 바: 선반, 커피 머신, 조명. */
export function cafeBar(x, y, w, light, animate) {
  const out = [
    r(x, y, w, 60, "#5B8A7D"), r(x, y + 56, w, 4, "#3F6A5F"),
    r(x + 10, y + 24, w - 20, 4, WOOD_HI),
    r(x + 4, y + 104, w - 8, 4, "#00000026"),
    r(x, y + 64, w, 40, "#F0E2CA"), r(x, y + 56, w, 10, WOOD_HI), r(x, y + 56, w, 3, "#EBC394"),
  ];
  for (let bx = x + 12; bx < x + w - 12; bx += 20) out.push(r(bx, y + 70, 2, 30, "#DCC9A8"));
  const cups = ["#FFFFFF", "#F2A48E", "#BFE3F2", "#FFFFFF", "#E9C46A"];
  for (let i = 0; i < Math.min(9, Math.floor((w - 40) / 18)); i++) out.push(r(x + 16 + i * 18, y + 14, 10, 10, cups[i % 5]));
  const mx = x + w - 76;
  out.push(r(mx, y + 28, 48, 30, "#D94F3D"), r(mx, y + 28, 48, 6, "#F07C6A"), r(mx + 6, y + 40, 36, 14, "#3A2A28"), r(mx + 18, y + 38, 12, 5, "#D6D3D1"), r(mx + 19, y + 47, 10, 8, "#FFFFFF"));
  const steam = r(mx + 23, y + 18, 3, 9, "#FFFFFFBB");
  out.push(animate ? steam.loop("opacity", { from: 0, to: 0.9, period: 2600 }) : steam);
  out.push(r(x + 16, y + 40, 30, 16, "#FFFFFFAA"), r(x + 20, y + 48, 9, 8, "#D9924E"), r(x + 32, y + 48, 9, 8, "#F2A48E"));
  return out;
}

export function armchair(cx, y, color) { // 등받이와 팔걸이(사람 뒤). y는 등받이 위
  const lo = darkenHex(color, 0.78);
  return [
    div().absolute().left(cx - 40).top(y + 66).w(80).h(5).rounded(3).bg("#00000022"),
    div().absolute().left(cx - 34).top(y).w(68).h(54).rounded(10).bg(lo),
    div().absolute().left(cx - 28).top(y + 5).w(56).h(40).rounded(7).bg(color),
    div().absolute().left(cx - 42).top(y + 26).w(16).h(40).rounded(6).bg(lo),
    div().absolute().left(cx + 26).top(y + 26).w(16).h(40).rounded(6).bg(lo),
    r(cx - 28, y + 44, 56, 22, color), r(cx - 28, y + 58, 56, 8, lo),
  ];
}

export function lamp(x, y, light) {
  const on = light.key !== "day";
  return [
    ...(on ? [div().absolute().left(x - 40).top(y - 30).w(108).h(108).rounded(54).bg("#FFD98A2E")] : []),
    r(x + 12, y + 20, 4, 60, "#57534E"), r(x + 4, y + 78, 20, 4, "#44403C"),
    r(x, y, 28, 20, on ? "#FFE7A3" : "#F6EBD3"), r(x + 4, y - 4, 20, 4, on ? "#FFF3CC" : "#FFFAEC"),
  ];
}
