import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { tr } from "./i18n.js";
// Agent HQ 화면 공통 상수 및 유틸리티 (gpui-kit 전용, 부수 효과 없음)

export const STATE_ORDER = [
  "ERROR",
  "BLOCKED",
  "ASKING",
  "COMMUNICATING",
  "TESTING",
  "WORKING",
  "WAITING",
  "COMPLETED",
  "IDLE",
  "OFFLINE",
];

export const STATE_LABELS = {
  OFFLINE: "자리 비움",
  ERROR: "오류",
  BLOCKED: "승인 필요",
  ASKING: "답변 필요",
  COMMUNICATING: "소통 중",
  TESTING: "테스트 중",
  WORKING: "작업 중",
  WAITING: "대기 중",
  COMPLETED: "완료",
  IDLE: "휴식",
};

export function stateLabel(state) {
  return tr(STATE_LABELS[state]) || String(state ?? tr`미상`);
}

export function stateColor(state, theme) {
  const t = theme ?? {};
  switch (state) {
    case "BLOCKED":
      return t.blocked ?? "#EF4444";
    case "WORKING":
      return t.working ?? "#3B82F6";
    case "COMPLETED":
      return t.done ?? "#22C55E";
    case "IDLE":
      return t.idle ?? "#94A3B8";
    case "ERROR":
      return "#EF4444";
    case "ASKING":
      return "#F97316";
    case "TESTING":
      return "#A855F7";
    case "COMMUNICATING":
      return "#F59E0B";
    case "WAITING":
      return "#EAB308";
    case "OFFLINE":
      return "#64748B";
    default:
      return t.muted ?? "#94A3B8";
  }
}

export const TASK_STATE_LABELS = {
  working: "진행 중",
  pending: "전송 확인 필요",
  done: "보고 완료",
  verified: "검증 완료",
  failed: "실패",
  blocked: "답변 필요",
  released: "해제",
  unknown: "알 수 없음",
};

export function taskStateLabel(state) {
  return tr(TASK_STATE_LABELS[state]) || String(state ?? "-");
}

/** 작업 배지의 [글자, 색]. 끝난 검토는 판정이 통과가 아니면 판정을 보여 주고, 닫힌 검토는 취소와 구분되게 늘 판정을 보여 준다. */
export function taskBadge(task, theme) {
  if (task.state === "released") {
    const closed = { "통과": [tr`검토 통과`, "#22C55E"], "조건부": [tr`검토 조건부`, "#EAB308"], "불합격": [tr`검토 불합격 · 닫음`, "#EF4444"] }[task.report?.verdict];
    if (closed) return closed;
  }
  const verdict = task.state === "done" ? task.report?.verdict : null;
  if (verdict === "불합격") return [tr`검토 불합격`, "#EF4444"];
  if (task.kind === "claim" && task.state === "pending") return [tr`직접 작업 중`, taskStateColor("working", theme)];
  if (verdict === "조건부") return [tr`검토 조건부`, "#EAB308"];
  return [taskStateLabel(task.state), taskStateColor(task.state, theme)];
}

export function taskStateColor(state, theme) {
  const t = theme ?? {};
  switch (state) {
    case "working":
      return t.working ?? "#3B82F6";
    case "pending":
      return "#EAB308";
    case "done":
      return t.done ?? "#22C55E";
    case "verified":
      return "#10B981";
    case "failed":
      return "#EF4444";
    case "blocked":
      return t.blocked ?? "#EF4444";
    case "released":
      return "#64748B";
    default:
      return t.muted ?? "#94A3B8";
  }
}

// 확정된 증거(verified)와 단순 실행 기록을 다른 말로 구분한다. 기록만으로는 지금 소스가 통과한다고 할 수 없다.
const CHECK_LABELS = {
  pass: ["검사 통과 기록", "#94A3B8"],
  fail: ["검사 실패", "#EF4444"],
  timeout: ["검사 시간 초과", "#EF4444"],
  cancelled: ["검사 중단", "#EAB308"],
  unfinished: ["검사 종료 기록 없음", "#EAB308"],
};

export function checkBadge(task) {
  const check = task?.check;
  if (!check) return null;
  if (check.verified) {
    if (check.status === "NONE") return { text: tr`검사 증거 없음`, color: "#EAB308" };
    return check.status === "MANUAL"
      ? { text: tr`수동 확인`, color: "#EAB308" }
      : { text: tr`검증 ${check.status}`, color: check.status === "PASS" ? "#22C55E" : "#EAB308" };
  }
  const [text, color] = CHECK_LABELS[check.status] ?? [tr`검사 기록 확인 불가`, "#EAB308"];
  return { text: tr(text), color };
}

const MODEL_SOURCES = { session: "세션 기록", log: "로그 추정", launch: "실행 인자" };

export function modelText(model) {
  return model?.name ? `${model.name} (${tr(MODEL_SOURCES[model.source]) || tr`출처 미상`})` : tr`미확인`;
}

/** 값 없음(null)은 '—', 0은 '0'으로 구분한다. */
export function formatCount(n) {
  return Number.isFinite(n) ? String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",") : "—";
}

export const EVENT_TYPE_LABELS = {
  assign: "지시",
  qa: "QA",
  fix: "수정",
  report: "보고",
  verify: "검증",
  release: "해제",
};

export function eventTypeLabel(type) {
  return tr(EVENT_TYPE_LABELS[type]) || String(type ?? tr`이벤트`);
}

export function linkColor(type, status) {
  switch (type) {
    case "assign":
      return "#3B82F6";
    case "qa":
      return "#A855F7";
    case "fix":
      return "#F97316";
    case "report":
      return status === "failed" || status === "blocked" ? "#EF4444" : "#22C55E";
    case "verify":
      return "#EAB308";
    default:
      return "#94A3B8";
  }
}

export function tc(theme, key, fallback) {
  const v = theme?.[key];
  return typeof v === "string" && v.startsWith("#") ? v : fallback;
}

export function withAlpha(hex, alphaHex) {
  if (typeof hex !== "string" || !hex.startsWith("#")) return "#94A3B8" + alphaHex;
  if (hex.length === 7) return hex + alphaHex;
  if (hex.length === 9) return hex.slice(0, 7) + alphaHex;
  if (hex.length === 4) {
    const r = hex[1], g = hex[2], b = hex[3];
    return `#${r}${r}${g}${g}${b}${b}${alphaHex}`;
  }
  return "#94A3B8" + alphaHex;
}

export function darkenHex(hex, factor = 0.72) {
  if (typeof hex !== "string" || !hex.startsWith("#")) return "#475569";
  let h = hex.slice(1);
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  if (h.length < 6) return "#475569";
  const r = Math.max(0, Math.min(255, Math.round(parseInt(h.slice(0, 2), 16) * factor)));
  const g = Math.max(0, Math.min(255, Math.round(parseInt(h.slice(2, 4), 16) * factor)));
  const b = Math.max(0, Math.min(255, Math.round(parseInt(h.slice(4, 6), 16) * factor)));
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return "#475569";
  return "#" + [r, g, b].map((n) => n.toString(16).padStart(2, "0")).join("");
}

export function clip(text, maxLen) {
  if (text == null) return "";
  const s = String(text).replace(/\s+/g, " ").trim();
  if (s.length <= maxLen) return s;
  return s.slice(0, Math.max(1, maxLen - 1)) + "…";
}

export function formatDuration(ms) {
  if (ms == null || Number.isNaN(ms)) return "-";
  const sec = Math.max(0, Math.floor(ms / 1000));
  if (sec < 60) return tr`${sec}초`;
  const min = Math.floor(sec / 60);
  if (min < 60) return tr`${min}분`;
  const hr = Math.floor(min / 60);
  const remMin = min % 60;
  if (hr < 24) return remMin > 0 ? tr`${hr}시간 ${remMin}분` : tr`${hr}시간`;
  const day = Math.floor(hr / 24);
  const remHr = hr % 24;
  return remHr > 0 ? tr`${day}일 ${remHr}시간` : tr`${day}일`;
}

export function formatAgo(now, ms) {
  if (now == null || ms == null || Number.isNaN(now - ms)) return "-";
  const diff = Math.max(0, now - ms);
  if (diff < 10000) return tr`방금`;
  const sec = Math.floor(diff / 1000);
  if (sec < 60) return tr`${sec}초 전`;
  const min = Math.floor(sec / 60);
  if (min < 60) return tr`${min}분 전`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return tr`${hr}시간 전`;
  return tr`${Math.floor(hr / 24)}일 전`;
}

export function safeId(prefix, raw) {
  return prefix + String(raw ?? "none").replace(/[^a-zA-Z0-9_-]/g, "_");
}

export function memberShortName(member) {
  if (!member) return "-";
  const label = member.role?.label;
  if (label && member.name) return `${label} (${member.name})`;
  return member.name || label || member.id || "-";
}

export function sectionCard(title, bodyChildren, theme) {
  const surface = tc(theme, "surface", "#15192A");
  const border = tc(theme, "border", "#28304A");
  const muted = tc(theme, "muted", "#94A3B8");
  return v_flex()
    .w_full()
    .bg(surface)
    .rounded(8)
    .border(1)
    .border_color(border)
    .p(10)
    .gap(8)
    .child(
      div()
        .text_size(11)
        .font_semibold()
        .text_color(muted)
        .child(title),
    )
    .children(bodyChildren);
}
