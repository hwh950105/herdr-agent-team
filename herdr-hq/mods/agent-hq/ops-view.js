// Agent HQ 운영 관리 화면 (AI 사용량 · 작업 타임라인 · 장애 관리, gpui-kit 네이티브)
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import {
  clip,
  formatAgo,
  formatDuration,
  safeId,
  taskStateColor,
  taskStateLabel,
  tc,
  withAlpha,
} from "./ui-common.js";

const TABS = [
  { id: "usage", label: "AI 사용량" },
  { id: "timeline", label: "작업 타임라인" },
  { id: "incidents", label: "장애 관리" },
];

const PERIODS = [
  { id: "today", label: "오늘" },
  { id: "24h", label: "최근 24시간" },
  { id: "7d", label: "최근 7일" },
  { id: "all", label: "전체" },
];

const INCIDENT_KIND_LABELS = {
  exited: "프로세스 종료",
  core: "Core 연결 끊김",
  approval: "승인 대기",
  no_start: "작업 미시작",
  report_missing: "보고 누락",
  limit: "한도 도달",
  network: "네트워크 오류",
  repeat_fail: "반복 실패",
  stalled: "응답 정체",
};

const ACTION_LABELS = {
  open: "터미널 열기",
  recheck: "상태 다시 확인",
  nudge: "보고 재요청",
  retry: "작업 재시도 요청",
  restart: "에이전트 재시작 요청",
  report_pm: "PM에게 장애 보고",
};

function formatDateTime(ms) {
  if (ms == null || Number.isNaN(ms)) return "-";
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatTimeShort(ms) {
  if (ms == null || Number.isNaN(ms)) return "-";
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatNumber(n) {
  if (n == null || Number.isNaN(Number(n))) return "-";
  return Number(n).toLocaleString("en-US");
}

function formatReset(resetsMs, now) {
  if (resetsMs == null || Number.isNaN(resetsMs)) return "초기화 시각 정보 없음";
  const diff = resetsMs - now;
  if (diff <= 0) return `초기화됨 (${formatTimeShort(resetsMs)})`;
  return `${formatDuration(diff)} 후 초기화 (${formatTimeShort(resetsMs)})`;
}

function limitBarColor(usedPercent) {
  if (usedPercent >= 95) return "#EF4444";
  if (usedPercent >= 80) return "#F59E0B";
  return "#22C55E";
}

function renderEmptyBox(id, title, subtitle, theme, isError = false) {
  const fg = tc(theme, "foreground", "#E2E8F0");
  const muted = tc(theme, "muted", "#94A3B8");
  const surface = tc(theme, "surface", "#15192A");
  const border = tc(theme, "border", "#28304A");
  return v_flex()
    .id(id)
    .w_full()
    .p(16)
    .gap(6)
    .items_center()
    .justify_center()
    .rounded(8)
    .bg(surface)
    .border(1)
    .border_color(isError ? "#EF444466" : border)
    .child(
      div()
        .text_size(13)
        .font_semibold()
        .text_color(isError ? "#FCA5A5" : fg)
        .child(title),
    )
    .when(Boolean(subtitle), (el) =>
      el.child(div().text_size(11).text_color(muted).child(subtitle)),
    );
}

function renderUsageTab(usage, now, theme) {
  const fg = tc(theme, "foreground", "#E2E8F0");
  const muted = tc(theme, "muted", "#94A3B8");
  const surface = tc(theme, "surface", "#15192A");
  const raised = tc(theme, "raised", "#1D2338");
  const border = tc(theme, "border", "#28304A");

  if (!usage) {
    return renderEmptyBox(
      "ops-usage-loading",
      "AI 사용량 정보를 불러오는 중입니다.",
      "로컬 기록(Codex · Claude Code · Antigravity)을 읽고 있습니다.",
      theme,
    );
  }
  if (usage.ok === false) {
    return renderEmptyBox(
      "ops-usage-err",
      usage.error || "AI 사용량 정보를 읽지 못했습니다.",
      "새로고침을 눌러 다시 시도할 수 있습니다.",
      theme,
      true,
    );
  }
  const tools = Array.isArray(usage.tools) ? usage.tools : [];
  if (tools.length === 0) {
    return renderEmptyBox(
      "ops-usage-empty",
      "표시할 AI 도구 기록이 없습니다.",
      "최근 7일 안에 실행된 에이전트 세션이 있으면 자동으로 표시됩니다.",
      theme,
    );
  }

  return v_flex()
    .w_full()
    .gap(10)
    .children(
      tools.map((tool, tIdx) => {
        const unsup = tool.unsupported ?? {};
        const limits = Array.isArray(tool.limits) ? tool.limits : null;
        const sessions = Array.isArray(tool.sessions) ? tool.sessions.slice(0, 3) : [];
        const errors = Array.isArray(tool.recent_errors) ? tool.recent_errors : [];
        const hasTokens = sessions.some((s) => s?.tokens != null);

        return v_flex()
          .id(safeId(`ops-tool-${tIdx}-`, tool.key))
          .flex_none()
          .w_full()
          .p(12)
          .gap(8)
          .rounded(8)
          .bg(surface)
          .border(1)
          .border_color(tool.limit_reached ? "#EF444488" : border)
          // 도구 헤더
          .child(
            h_flex()
              .w_full()
              .items_center()
              .justify_between()
              .gap(8)
              .flex_wrap()
              .child(
                h_flex()
                  .items_center()
                  .gap(6)
                  .flex_wrap()
                  .child(
                    div()
                      .text_size(13)
                      .font_bold()
                      .text_color(fg)
                      .child(tool.label || tool.key || "-"),
                  )
                  .when(Boolean(tool.plan), (el) =>
                    el.child(
                      div()
                        .px(5)
                        .py(1)
                        .rounded(4)
                        .bg("#38BDF826")
                        .text_size(10)
                        .font_semibold()
                        .text_color("#7DD3FC")
                        .child(String(tool.plan)),
                    ),
                  )
                  .when(tool.limit_reached === true, (el) =>
                    el.child(
                      div()
                        .px(6)
                        .py(1)
                        .rounded(4)
                        .bg("#EF444433")
                        .border(1)
                        .border_color("#EF4444")
                        .text_size(10)
                        .font_bold()
                        .text_color("#FCA5A5")
                        .child("한도 도달"),
                    ),
                  ),
              )
              .child(
                div()
                  .text_size(10)
                  .text_color(muted)
                  .child(
                    tool.updated_ms != null
                      ? `갱신: ${formatAgo(now, tool.updated_ms)} (${formatTimeShort(tool.updated_ms)})`
                      : "갱신 기록 없음",
                  ),
              ),
          )
          // 도구 읽기 오류
          .when(Boolean(tool.error), (el) =>
            el.child(
              div()
                .w_full()
                .px(8)
                .py(5)
                .rounded(5)
                .bg("#EF44441A")
                .border(1)
                .border_color("#EF444455")
                .text_size(11)
                .text_color("#FCA5A5")
                .child(String(tool.error)),
            ),
          )
          // 모델 · 비용 · 크레딧 요약
          .child(
            v_flex()
              .w_full()
              .p(8)
              .gap(4)
              .rounded(6)
              .bg(raised)
              .child(
                h_flex()
                  .w_full()
                  .justify_between()
                  .gap(8)
                  .child(div().flex_none().text_size(11).text_color(muted).child("모델"))
                  .child(
                    div()
                      .flex_1()
                      .min_w(0)
                      .text_size(11)
                      .font_family("JetBrains Mono")
                      .text_color(tool.model ? fg : muted)
                      .truncate()
                      .child(
                        tool.model
                          ? String(tool.model)
                          : `미지원 — ${unsup.model || "로컬 기록 없음"}`,
                      ),
                  ),
              )
              .child(
                h_flex()
                  .w_full()
                  .justify_between()
                  .gap(8)
                  .child(div().flex_none().text_size(11).text_color(muted).child("비용"))
                  .child(
                    div()
                      .flex_1()
                      .min_w(0)
                      .text_size(11)
                      .text_color(tool.cost ? fg : muted)
                      .truncate()
                      .child(
                        tool.cost != null
                          ? `$${Number(tool.cost.usd ?? 0).toFixed(4)} (${tool.cost.session ? `세션 ${tool.cost.session}의 기록값` : "기록값"}, ${tool.cost.source || "원본"})`
                          : `미지원 — ${unsup.cost || "원본 비용 기록 없음"}`,
                      ),
                  ),
              )
              .when(tool.credits != null, (el) =>
                el.child(
                  h_flex()
                    .w_full()
                    .justify_between()
                    .gap(8)
                    .child(div().flex_none().text_size(11).text_color(muted).child("크레딧"))
                    .child(
                      div()
                        .text_size(11)
                        .text_color(fg)
                        .child(
                          tool.credits.unlimited
                            ? "무제한"
                            : tool.credits.has_credits
                              ? `잔액 ${tool.credits.balance ?? "0"}`
                              : "크레딧 없음",
                        ),
                    ),
                ),
              ),
          )
          // 한도 진행 바
          .child(
            v_flex()
              .w_full()
              .gap(6)
              .child(div().text_size(11).font_semibold().text_color(muted).child("구독 한도"))
              .when(limits == null || limits.length === 0, (el) =>
                el.child(
                  div()
                    .w_full()
                    .px(8)
                    .py(6)
                    .rounded(5)
                    .bg(raised)
                    .text_size(11)
                    .text_color(muted)
                    .child(`미지원 — ${unsup.limits || "로컬 한도 기록 없음"}`),
                ),
              )
              .when(limits != null && limits.length > 0, (el) =>
                el.children(
                  limits.map((lm, lIdx) => {
                    const hasPct = typeof lm?.used_percent === "number" && Number.isFinite(lm.used_percent);
                    const used = hasPct ? Math.max(0, Math.min(100, Math.round(lm.used_percent))) : null;
                    const rem = used != null ? Math.max(0, 100 - used) : null;
                    const barCol = used != null ? limitBarColor(used) : "#64748B";
                    return v_flex()
                      .id(safeId(`ops-limit-${tIdx}-${lIdx}-`, lm?.name || "w"))
                      .w_full()
                      .p(8)
                      .gap(4)
                      .rounded(6)
                      .bg(raised)
                      .child(
                        h_flex()
                          .w_full()
                          .items_center()
                          .justify_between()
                          .gap(8)
                          .child(
                            div()
                              .text_size(11)
                              .font_semibold()
                              .text_color(fg)
                              .child(lm?.name || `${lm?.window_minutes ?? "-"}분`),
                          )
                          .child(
                            div()
                              .text_size(11)
                              .font_semibold()
                              .text_color(barCol)
                              .child(
                                used != null
                                  ? `사용 ${used}% · 남음 ${rem}%`
                                  : "사용률 정보 없음",
                              ),
                          ),
                      )
                      .when(used != null, (b) =>
                        b.child(
                          div()
                            .w_full()
                            .h(8)
                            .rounded(4)
                            .bg("#0B0F1C")
                            .overflow_hidden()
                            .child(
                              div()
                                .h_full()
                                .w(`${used}%`)
                                .rounded(4)
                                .bg(barCol),
                            ),
                        ),
                      )
                      .child(
                        div()
                          .text_size(10)
                          .text_color(muted)
                          .child(formatReset(lm?.resets_ms, now)),
                      );
                  }),
                ),
              ),
          )
          // 토큰 / 세션
          .child(
            v_flex()
              .w_full()
              .gap(5)
              .child(div().text_size(11).font_semibold().text_color(muted).child("최근 세션 토큰"))
              .when(!hasTokens, (el) =>
                el.child(
                  div()
                    .w_full()
                    .px(8)
                    .py(6)
                    .rounded(5)
                    .bg(raised)
                    .text_size(11)
                    .text_color(muted)
                    .child(`미지원 — ${unsup.tokens || "로컬 토큰 기록 없음"}`),
                ),
              )
              .when(hasTokens, (el) =>
                el.children(
                  sessions.map((s, sIdx) => {
                    const tk = s?.tokens;
                    const total = tk
                      ? (tk.input ?? 0) + (tk.output ?? 0) + (tk.cache_read ?? 0) + (tk.cache_write ?? 0)
                      : null;
                    return v_flex()
                      .id(safeId(`ops-sess-${tIdx}-${sIdx}-`, s?.id || "s"))
                      .w_full()
                      .px(8)
                      .py(6)
                      .gap(3)
                      .rounded(5)
                      .bg(raised)
                      .child(
                        h_flex()
                          .w_full()
                          .justify_between()
                          .gap(6)
                          .child(
                            div()
                              .text_size(10)
                              .font_family("JetBrains Mono")
                              .font_semibold()
                              .text_color("#7DD3FC")
                              .child(`${s?.id || "-"} · ${s?.model || tool.model || "-"}`),
                          )
                          .child(
                            div()
                              .text_size(10)
                              .text_color(muted)
                              .child(formatAgo(now, s?.updated_ms)),
                          ),
                      )
                      .child(
                        div()
                          .text_size(10)
                          .text_color(fg)
                          .child(
                            tk
                              ? `합계 ${formatNumber(total)} (입력 ${formatNumber(tk.input)} · 출력 ${formatNumber(tk.output)} · 캐시읽기 ${formatNumber(tk.cache_read)} · 캐시쓰기 ${formatNumber(tk.cache_write)}${tk.reasoning ? ` · 추론 ${formatNumber(tk.reasoning)}` : ""})`
                              : `미지원 — ${unsup.tokens || "토큰 정보 없음"}`,
                          ),
                      );
                  }),
                ),
              ),
          )
          // 최근 30분 오류
          .when(errors.length > 0, (el) =>
            el.child(
              v_flex()
                .w_full()
                .gap(4)
                .child(div().text_size(11).font_semibold().text_color("#FCA5A5").child(`최근 오류 (${errors.length})`))
                .children(
                  errors.slice(0, 5).map((er, eIdx) =>
                    h_flex()
                      .id(`ops-tool-err-${tIdx}-${eIdx}`)
                      .w_full()
                      .px(8)
                      .py(4)
                      .gap(6)
                      .items_center()
                      .rounded(5)
                      .bg("#EF44441A")
                      .child(
                        div()
                          .flex_none()
                          .px(5)
                          .py(1)
                          .rounded(3)
                          .bg("#EF444433")
                          .text_size(9)
                          .font_semibold()
                          .text_color("#FCA5A5")
                          .child(er.kind === "limit" ? "한도" : er.kind === "network" ? "네트워크" : "오류"),
                      )
                      .child(
                        div()
                          .flex_1()
                          .min_w(0)
                          .text_size(10)
                          .text_color(fg)
                          .truncate()
                          .child(clip(er.text || "-", 120)),
                      )
                      .child(
                        div()
                          .flex_none()
                          .text_size(10)
                          .text_color(muted)
                          .child(formatAgo(now, er.ms)),
                      ),
                  ),
                ),
            ),
          );
      }),
    );
}

function renderTimelineTab(
  timeline,
  { width, now, theme, period, project, projects, selectedTask, onSelectPeriod, onSelectProject, onSelectTask },
) {
  const fg = tc(theme, "foreground", "#E2E8F0");
  const muted = tc(theme, "muted", "#94A3B8");
  const surface = tc(theme, "surface", "#15192A");
  const raised = tc(theme, "raised", "#1D2338");
  const hoverBg = tc(theme, "hover", "#26304D");
  const border = tc(theme, "border", "#28304A");
  const accent = tc(theme, "accent", "#3B82F6");

  // 필터 바 (기간 + 프로젝트)
  const filterBar = h_flex()
    .w_full()
    .p(8)
    .gap(8)
    .items_center()
    .justify_between()
    .flex_wrap()
    .rounded(8)
    .bg(surface)
    .border(1)
    .border_color(border)
    .child(
      h_flex()
        .items_center()
        .gap(4)
        .flex_wrap()
        .child(div().text_size(10).text_color(muted).child("기간"))
        .children(
          PERIODS.map((p) => {
            const active = period === p.id;
            return h_flex()
              .id(`ops-period-${p.id}`)
              .px(7)
              .py(3)
              .rounded(4)
              .bg(active ? withAlpha(accent, "2E") : raised)
              .border(1)
              .border_color(active ? accent : border)
              .text_size(10)
              .font_semibold()
              .text_color(active ? fg : muted)
              .hover((s) => s.bg(hoverBg))
              .on_click((_e, cx) => onSelectPeriod?.(p.id, cx))
              .child(p.label);
          }),
        ),
    )
    .when(Array.isArray(projects) && projects.length > 0, (el) =>
      el.child(
        h_flex()
          .items_center()
          .gap(4)
          .flex_wrap()
          .child(div().text_size(10).text_color(muted).child("프로젝트"))
          .children(
            projects.map((pr, idx) => {
              const active = project && pr.dir && project.toLowerCase() === pr.dir.toLowerCase();
              return h_flex()
                .id(safeId(`ops-proj-${idx}-`, pr.name || idx))
                .px(7)
                .py(3)
                .max_w(160)
                .rounded(4)
                .bg(active ? withAlpha("#22C55E", "26") : raised)
                .border(1)
                .border_color(active ? "#22C55E" : border)
                .text_size(10)
                .font_semibold()
                .text_color(active ? "#86EFAC" : muted)
                .hover((s) => s.bg(hoverBg))
                .on_click((_e, cx) => onSelectProject?.(pr.dir, cx))
                .child(div().truncate().child(pr.name || pr.dir));
            }),
          ),
      ),
    );

  if (!timeline) {
    return v_flex()
      .w_full()
      .gap(10)
      .child(filterBar)
      .child(
        renderEmptyBox(
          "ops-tl-loading",
          "작업 타임라인을 불러오는 중입니다.",
          "작업 기록이 준비되면 에이전트별 실행 타임라인이 표시됩니다.",
          theme,
        ),
      );
  }

  const rows = Array.isArray(timeline.rows) ? timeline.rows : [];
  const parallel = Array.isArray(timeline.parallel) ? timeline.parallel : [];
  const tasksMap = timeline.tasks && typeof timeline.tasks === "object" ? timeline.tasks : {};
  const allSegs = rows.flatMap((row) => Array.isArray(row.segments) ? row.segments : []);

  let minMs = Infinity;
  let maxMs = -Infinity;
  for (const seg of allSegs) {
    if (Number.isFinite(seg.start_ms) && seg.start_ms < minMs) minMs = seg.start_ms;
    const end = seg.open ? now : seg.end_ms;
    if (Number.isFinite(end) && end > maxMs) maxMs = end;
  }
  const hasRange = Number.isFinite(minMs) && Number.isFinite(maxMs) && maxMs > minMs;
  if (!hasRange) {
    maxMs = now;
    minMs = now - 3600_000;
  }
  const span = Math.max(1000, maxMs - minMs);
  const labelW = 112;
  const trackW = Math.max(220, Math.round((width || 800) - labelW - 72));
  const xOf = (ms) => Math.max(0, Math.min(trackW, Math.round(((ms - minMs) / span) * trackW)));

  // 시작 시각 기록이 없는 작업 목록 (segments에 없지만 tasks에 존재)
  const segTaskIds = new Set(allSegs.map((s) => s.task_id));
  const unstartedTasks = Object.values(tasksMap)
    .filter((t) => t && !segTaskIds.has(t.id))
    .sort((a, b) => (b.sent_ms ?? 0) - (a.sent_ms ?? 0))
    .slice(0, 12);

  // 타임라인 본문 카드
  const chartCard = v_flex()
    .flex_none()
    .w_full()
    .p(10)
    .gap(8)
    .rounded(8)
    .bg(surface)
    .border(1)
    .border_color(border)
    // 범례 + 시간축 범위
    .child(
      h_flex()
        .w_full()
        .items_center()
        .justify_between()
        .gap(8)
        .flex_wrap()
        .child(
          h_flex()
            .items_center()
            .gap(8)
            .flex_wrap()
            .child(
              h_flex().items_center().gap(4)
                .child(div().w(10).h(6).rounded(2).bg("#60A5FA44"))
                .child(div().text_size(10).text_color(muted).child("대기")),
            )
            .child(
              h_flex().items_center().gap(4)
                .child(div().w(10).h(6).rounded(2).bg("#60A5FA"))
                .child(div().text_size(10).text_color(muted).child("작업")),
            )
            .child(
              h_flex().items_center().gap(4)
                .child(div().w(10).h(6).rounded(2).bg("#EAB30822").border(1).border_color("#EAB308"))
                .child(div().text_size(10).text_color(muted).child("검증")),
            )
            .child(
              h_flex().items_center().gap(4)
                .child(div().w(10).h(6).rounded(2).bg("#EF4444"))
                .child(div().text_size(10).text_color(muted).child("오류")),
            )
            .child(
              h_flex().items_center().gap(4)
                .child(div().w(10).h(6).rounded(2).bg("#38BDF877"))
                .child(div().text_size(10).text_color(muted).child("병렬")),
            ),
        )
        .child(
          div()
            .text_size(10)
            .font_family("JetBrains Mono")
            .text_color(muted)
            .child(hasRange ? `${formatTimeShort(minMs)} ~ ${formatTimeShort(maxMs)}` : "구간 기록 없음"),
        ),
    )
    // 병렬 구간 띠
    .when(parallel.length > 0, (el) =>
      el.child(
        h_flex()
          .w_full()
          .items_center()
          .gap(8)
          .child(
            div()
              .w(labelW)
              .flex_none()
              .text_size(10)
              .font_semibold()
              .text_color("#7DD3FC")
              .child(`병렬 구간 (${parallel.length})`),
          )
          .child(
            div()
              .relative()
              .w(trackW)
              .h(14)
              .rounded(3)
              .bg("#0B0F1C")
              .overflow_hidden()
              .children(
                parallel.map((p, idx) => {
                  const lx = xOf(p.start_ms);
                  const rx = xOf(p.end_ms);
                  const pw = Math.max(6, rx - lx);
                  return div()
                    .id(`ops-par-${idx}`)
                    .absolute()
                    .left(lx)
                    .top(1)
                    .w(pw)
                    .h(12)
                    .rounded(2)
                    .bg("#38BDF866")
                    .border(1)
                    .border_color("#38BDF8")
                    .px(3)
                    .text_size(8)
                    .font_semibold()
                    .text_color("#E0F2FE")
                    .truncate()
                    .child(`×${p.count}`);
                }),
              ),
          ),
      ),
    )
    // 에이전트별 행
    .when(rows.length === 0, (el) =>
      el.child(div().text_size(11).text_color(muted).child("선택한 기간에 표시할 에이전트 행이 없습니다.")),
    )
    .children(
      rows.map((row, rIdx) => {
        const rowCol = row.color || "#60A5FA";
        const segs = Array.isArray(row.segments) ? row.segments : [];
        return h_flex()
          .id(safeId(`ops-row-${rIdx}-`, row.agent || rIdx))
          .w_full()
          .items_center()
          .gap(8)
          .child(
            h_flex()
              .w(labelW)
              .flex_none()
              .items_center()
              .gap(6)
              .child(div().w(8).h(8).rounded(4).bg(rowCol).flex_none())
              .child(
                div()
                  .flex_1()
                  .min_w(0)
                  .text_size(11)
                  .font_semibold()
                  .text_color(fg)
                  .truncate()
                  .child(row.name || row.agent || "-"),
              ),
          )
          .child(
            div()
              .relative()
              .w(trackW)
              .h(24)
              .rounded(4)
              .bg("#0B0F1C")
              .border(1)
              .border_color(border)
              .overflow_hidden()
              .children(
                segs.map((seg, sIdx) => {
                  const endMs = seg.open ? now : seg.end_ms;
                  const lx = xOf(seg.start_ms);
                  const rx = xOf(endMs);
                  const sw = Math.max(6, rx - lx);
                  const isSel = selectedTask === seg.task_id;
                  const isWait = seg.kind === "wait";
                  const isVerify = seg.kind === "verify";
                  const isErr = seg.kind === "error";
                  const segBg = isErr
                    ? "#EF4444"
                    : isWait
                      ? withAlpha(rowCol, "44")
                      : isVerify
                        ? withAlpha(rowCol, "22")
                        : rowCol;
                  const segBorder = isSel
                    ? "#F8FAFC"
                    : isVerify
                      ? "#EAB308"
                      : isErr
                        ? "#FCA5A5"
                        : withAlpha(rowCol, "CC");
                  return div()
                    .id(safeId(`ops-seg-${rIdx}-${sIdx}-`, seg.task_id || sIdx))
                    .absolute()
                    .left(lx)
                    .top(3)
                    .w(sw)
                    .h(16)
                    .rounded(3)
                    .bg(segBg)
                    .border(isSel || isVerify ? 2 : 1)
                    .border_color(segBorder)
                    .px(3)
                    .text_size(9)
                    .font_semibold()
                    .text_color("#F8FAFC")
                    .truncate()
                    .on_click((_e, cx) => onSelectTask?.(seg.task_id, cx))
                    .child(sw >= 42 ? seg.task_id : "");
                }),
              ),
          );
      }),
    )
    // 시작 시각 미기록 작업(점/칩 목록)
    .when(unstartedTasks.length > 0, (el) =>
      el.child(
        v_flex()
          .w_full()
          .pt(4)
          .gap(4)
          .child(
            div()
              .text_size(10)
              .text_color(muted)
              .child(`시작 시각 기록 없는 작업 (${unstartedTasks.length}건, 클릭해 상세 보기)`),
          )
          .child(
            h_flex()
              .w_full()
              .gap(4)
              .flex_wrap()
              .children(
                unstartedTasks.map((tk) => {
                  const isSel = selectedTask === tk.id;
                  const col = taskStateColor(tk.state, theme);
                  return h_flex()
                    .id(safeId("ops-unstarted-", tk.id))
                    .px(6)
                    .py(2)
                    .gap(4)
                    .items_center()
                    .rounded(4)
                    .bg(isSel ? withAlpha(accent, "2E") : raised)
                    .border(1)
                    .border_color(isSel ? accent : withAlpha(col, "66"))
                    .hover((s) => s.bg(hoverBg))
                    .on_click((_e, cx) => onSelectTask?.(tk.id, cx))
                    .child(div().w(6).h(6).rounded(3).bg(col))
                    .child(div().text_size(10).font_family("JetBrains Mono").text_color(fg).child(tk.id));
                }),
              ),
          ),
      ),
    );

  // 선택한 작업 상세 카드
  const detailTask = selectedTask ? tasksMap[selectedTask] ?? null : null;
  const detailCard = detailTask
    ? v_flex()
        .id(safeId("ops-task-detail-", detailTask.id))
        .flex_none()
        .w_full()
        .p(12)
        .gap(6)
        .rounded(8)
        .bg(surface)
        .border(1)
        .border_color(accent)
        .child(
          h_flex()
            .w_full()
            .items_center()
            .justify_between()
            .gap(8)
            .flex_wrap()
            .child(
              div()
                .text_size(12)
                .font_bold()
                .text_color(fg)
                .child(`작업 상세 · ${detailTask.id}`),
            )
            .child(
              div()
                .px(6)
                .py(2)
                .rounded(4)
                .bg(withAlpha(taskStateColor(detailTask.state, theme), "26"))
                .text_size(10)
                .font_semibold()
                .text_color(taskStateColor(detailTask.state, theme))
                .child(taskStateLabel(detailTask.state)),
            ),
        )
        .child(div().text_size(11).text_color(fg).child(clip(detailTask.goal || "-", 200)))
        .child(
          v_flex()
            .w_full()
            .p(8)
            .gap(4)
            .rounded(6)
            .bg(raised)
            .child(div().text_size(10).text_color(muted).child(`담당: ${detailTask.target || "-"} · 지시자: ${detailTask.from || "-"} · 재작업: ${detailTask.rework ?? 0}회 · 재촉(nudge): ${detailTask.nudges ?? 0}회`))
            .child(div().text_size(10).text_color(fg).child(`할당: ${formatDateTime(detailTask.sent_ms)} · 시작: ${detailTask.started_ms != null ? formatDateTime(detailTask.started_ms) : "시작 시각 기록 없음"}`))
            .child(div().text_size(10).text_color(fg).child(`보고: ${detailTask.report_ms != null ? `${formatDateTime(detailTask.report_ms)} (${detailTask.report_status || "-"})` : "-"} · 검증/종료: ${detailTask.closed_ms != null ? `${formatDateTime(detailTask.closed_ms)} (${detailTask.closed_type || "-"})` : "-"}`))
            .child(div().text_size(10).text_color("#7DD3FC").child(`총 소요: ${formatDuration(detailTask.total_ms)} · 대기: ${formatDuration(detailTask.wait_ms)} · 작업: ${formatDuration(detailTask.work_ms)} · 검증: ${formatDuration(detailTask.verify_ms)}`)),
        )
    : renderEmptyBox(
        "ops-task-detail-empty",
        "타임라인 막대나 작업을 클릭하면 상세 정보가 표시됩니다.",
        "ID · 목표 · 담당 · 할당/시작/보고/검증 시각 · 소요/대기 · 재작업 · nudge 횟수를 확인할 수 있습니다.",
        theme,
      );

  return v_flex().w_full().gap(10).child(filterBar).child(chartCard).child(detailCard);
}

function renderIncidentCard(inc, idx, { now, theme, confirming, busy, onAction, onOpen }) {
  const fg = tc(theme, "foreground", "#E2E8F0");
  const muted = tc(theme, "muted", "#94A3B8");
  const surface = tc(theme, "surface", "#15192A");
  const raised = tc(theme, "raised", "#1D2338");
  const hoverBg = tc(theme, "hover", "#26304D");
  const border = tc(theme, "border", "#28304A");

  const isConfirmed = inc.level === "confirmed";
  const levelCol = isConfirmed ? "#EF4444" : "#EAB308";
  const kindLabel = INCIDENT_KIND_LABELS[inc.kind] ?? inc.kind ?? "장애";
  const actions = Array.isArray(inc.actions) ? inc.actions : [];
  const isRestartConfirming =
    confirming != null && confirming.key === inc.key && confirming.action === "restart";

  return v_flex()
    .id(safeId(`ops-inc-${idx}-`, inc.key || idx))
    .flex_none()
    .w_full()
    .p(12)
    .gap(8)
    .rounded(8)
    .bg(surface)
    .border(1)
    .border_color(withAlpha(levelCol, "88"))
    // 헤더
    .child(
      h_flex()
        .w_full()
        .items_center()
        .justify_between()
        .gap(8)
        .flex_wrap()
        .child(
          h_flex()
            .items_center()
            .gap(6)
            .flex_wrap()
            .child(
              div()
                .px(6)
                .py(2)
                .rounded(4)
                .bg(withAlpha(levelCol, "2B"))
                .border(1)
                .border_color(levelCol)
                .text_size(10)
                .font_bold()
                .text_color(levelCol)
                .child(isConfirmed ? "확인된 장애" : "의심 상태"),
            )
            .child(
              div()
                .text_size(12)
                .font_bold()
                .text_color(fg)
                .child(kindLabel),
            )
            .child(
              div()
                .text_size(11)
                .text_color(muted)
                .child(`${inc.name || "-"}${inc.address ? ` (${inc.address})` : ""}`),
            )
            .when(Boolean(inc.task_id), (el) =>
              el.child(
                div()
                  .px(5)
                  .py(1)
                  .rounded(4)
                  .bg(raised)
                  .text_size(10)
                  .font_family("JetBrains Mono")
                  .text_color("#7DD3FC")
                  .child(inc.task_id),
              ),
            ),
        )
        .child(
          div()
            .text_size(10)
            .text_color(muted)
            .child(inc.since_ms != null ? `발생: ${formatAgo(now, inc.since_ms)}` : ""),
        ),
    )
    // 원인 및 메타
    .child(
      v_flex()
        .w_full()
        .p(8)
        .gap(4)
        .rounded(6)
        .bg(raised)
        .child(div().text_size(11).text_color(fg).child(inc.cause || "-"))
        .child(
          div()
            .text_size(10)
            .text_color(muted)
            .child(
              `복구 가능: ${inc.recoverable ? "예" : "수동 확인"} · 복구 시도: ${inc.attempts ?? 0}회 · 마지막 정상: ${inc.last_ok_ms != null ? formatAgo(now, inc.last_ok_ms) : "-"}`,
            ),
        )
        .when(Boolean(inc.log), (el) =>
          el.child(
            div()
              .text_size(10)
              .font_family("JetBrains Mono")
              .text_color("#94A3B8")
              .truncate()
              .child(`로그 확인: ${inc.log}`),
          ),
        ),
    )
    // 동작 버튼들
    .when(actions.length > 0, (el) =>
      el.child(
        h_flex()
          .w_full()
          .items_center()
          .gap(6)
          .flex_wrap()
          .children(
            actions.map((act) => {
              const isOpenAct = act === "open";
              const isRestart = act === "restart";
              const disabled = busy || (isOpenAct && !inc.address && !inc.member_id);
              const label =
                isRestart && isRestartConfirming
                  ? "정말 재시작"
                  : ACTION_LABELS[act] ?? act;
              const danger = isRestart && isRestartConfirming;

              return h_flex()
                .id(safeId(`ops-act-${idx}-${act}-`, inc.key || idx))
                .px(8)
                .py(4)
                .rounded(5)
                .bg(danger ? "#EF4444" : raised)
                .border(1)
                .border_color(danger ? "#FCA5A5" : border)
                .text_size(11)
                .font_semibold()
                .text_color(danger ? "#FFFFFF" : fg)
                .when(disabled, (b) => b.opacity(0.45))
                .when(!disabled, (b) =>
                  b
                    .hover((s) => s.bg(danger ? "#DC2626" : hoverBg))
                    .on_click((_e, cx) => {
                      if (isOpenAct) onOpen?.(inc.member_id || inc.address, cx);
                      else onAction?.(act, inc, cx);
                    }),
                )
                .child(label);
            }),
          )
          .when(isRestartConfirming && !busy, (row) =>
            row.child(
              h_flex()
                .id(safeId(`ops-act-cancel-${idx}-`, inc.key || idx))
                .px(7)
                .py(4)
                .rounded(5)
                .bg(raised)
                .border(1)
                .border_color(border)
                .text_size(10)
                .text_color(muted)
                .hover((s) => s.bg(hoverBg))
                .on_click((_e, cx) => onAction?.("cancel_confirm", inc, cx))
                .child("취소"),
            ),
          ),
      ),
    );
}

function renderIncidentsTab(incidents, { now, theme, confirming, busy, onAction, onOpen }) {
  const list = Array.isArray(incidents) ? incidents : [];
  const confirmed = list.filter((i) => i?.level === "confirmed");
  const suspected = list.filter((i) => i?.level !== "confirmed");

  if (list.length === 0) {
    return renderEmptyBox(
      "ops-inc-empty",
      "감지된 장애나 의심 상태가 없습니다.",
      "모든 에이전트와 작업 흐름이 정상 상태입니다.",
      theme,
    );
  }

  const out = v_flex().w_full().gap(12);
  if (confirmed.length > 0) {
    out.child(
      v_flex()
        .w_full()
        .gap(8)
        .child(
          div()
            .text_size(12)
            .font_bold()
            .text_color("#FCA5A5")
            .child(`확인된 장애 (${confirmed.length})`),
        )
        .children(
          confirmed.map((inc, idx) =>
            renderIncidentCard(inc, idx, { now, theme, confirming, busy, onAction, onOpen }),
          ),
        ),
    );
  }
  if (suspected.length > 0) {
    out.child(
      v_flex()
        .w_full()
        .gap(8)
        .child(
          div()
            .text_size(12)
            .font_bold()
            .text_color("#FDE68A")
            .child(`의심 상태 (${suspected.length})`),
        )
        .children(
          suspected.map((inc, idx) =>
            renderIncidentCard(inc, confirmed.length + idx, { now, theme, confirming, busy, onAction, onOpen }),
          ),
        ),
    );
  }
  return out;
}

export function opsView(
  model,
  {
    width,
    height,
    theme,
    tab = "usage",
    usage = null,
    timeline = null,
    incidents = [],
    period = "24h",
    project = null,
    projects = [],
    selectedTask = null,
    confirming = null,
    busy = false,
    lastResult = null,
    onSelectTab,
    onSelectPeriod,
    onSelectProject,
    onSelectTask,
    onAction,
    onOpen,
    onRefresh,
  } = {},
) {
  const bg = tc(theme, "canvas", "#0E1220");
  const surface = tc(theme, "surface", "#15192A");
  const raised = tc(theme, "raised", "#1D2338");
  const hoverBg = tc(theme, "hover", "#26304D");
  const border = tc(theme, "border", "#28304A");
  const fg = tc(theme, "foreground", "#E2E8F0");
  const muted = tc(theme, "muted", "#94A3B8");
  const accent = tc(theme, "accent", "#3B82F6");

  const now = model?.now ?? Date.now();
  const incList = Array.isArray(incidents) ? incidents : [];
  const confirmedCount = incList.filter((i) => i?.level === "confirmed").length;
  const totalIncCount = incList.length;

  // 상단 탭 바 + 새로고침
  const header = h_flex()
    .id("ops-header")
    .flex_none()
    .w_full()
    .px(12)
    .py(8)
    .gap(8)
    .items_center()
    .justify_between()
    .bg(surface)
    .border_b(1)
    .border_color(border)
    .child(
      h_flex()
        .items_center()
        .gap(4)
        .flex_wrap()
        .children(
          TABS.map((t) => {
            const active = tab === t.id;
            const showBadge = t.id === "incidents" && totalIncCount > 0;
            const badgeCol = confirmedCount > 0 ? "#EF4444" : "#EAB308";
            return h_flex()
              .id(`ops-tab-${t.id}`)
              .h(26)
              .px(10)
              .gap(5)
              .items_center()
              .rounded(5)
              .bg(active ? withAlpha(accent, "2E") : raised)
              .border(1)
              .border_color(active ? accent : border)
              .text_size(11)
              .font_semibold()
              .text_color(active ? fg : muted)
              .hover((s) => s.bg(hoverBg))
              .on_click((_e, cx) => onSelectTab?.(t.id, cx))
              .child(t.label)
              .when(showBadge, (el) =>
                el.child(
                  div()
                    .px(5)
                    .py(1)
                    .rounded(4)
                    .bg(withAlpha(badgeCol, "33"))
                    .text_size(10)
                    .font_bold()
                    .text_color(badgeCol)
                    .child(String(totalIncCount)),
                ),
              );
          }),
        ),
    )
    .child(
      h_flex()
        .id("ops-refresh-btn")
        .flex_none()
        .h(26)
        .px(9)
        .items_center()
        .justify_center()
        .rounded(5)
        .bg(raised)
        .border(1)
        .border_color(border)
        .text_size(11)
        .font_semibold()
        .text_color(fg)
        .when(busy, (el) => el.opacity(0.5))
        .when(!busy, (el) =>
          el
            .hover((s) => s.bg(hoverBg))
            .on_click((_e, cx) => onRefresh?.(cx)),
        )
        .child(busy ? "처리 중..." : "새로고침"),
    );

  // 마지막 제어 실행 결과 배너
  const resultBanner = lastResult?.message
    ? h_flex()
        .id("ops-last-result")
        .flex_none()
        .w_full()
        .px(12)
        .py(6)
        .gap(8)
        .items_center()
        .justify_between()
        .bg(lastResult.ok ? "#22C55E1A" : "#EF44441A")
        .border_b(1)
        .border_color(lastResult.ok ? "#22C55E55" : "#EF444455")
        .child(
          div()
            .flex_1()
            .min_w(0)
            .text_size(11)
            .font_semibold()
            .text_color(lastResult.ok ? "#86EFAC" : "#FCA5A5")
            .truncate()
            .child(String(lastResult.message)),
        )
        .when(lastResult.ms != null, (el) =>
          el.child(div().flex_none().text_size(10).text_color(muted).child(formatAgo(now, lastResult.ms))),
        )
    : null;

  let content;
  if (!model) {
    content = renderEmptyBox(
      "ops-model-err",
      "Herdr Core 연결을 기다리는 중",
      "연결이 복구되면 운영 관리 데이터가 자동으로 표시됩니다.",
      theme,
      false,
    );
  } else if (tab === "timeline") {
    content =
      model.ok === false && (!timeline || (!timeline.rows?.length && !timeline.tasks?.length))
        ? renderEmptyBox(
            "ops-model-err",
            model.error || "Herdr Core 연결을 기다리는 중",
            "연결이 복구되면 작업 타임라인이 자동으로 표시됩니다.",
            theme,
            true,
          )
        : renderTimelineTab(timeline, {
            width,
            now,
            theme,
            period,
            project,
            projects,
            selectedTask,
            onSelectPeriod,
            onSelectProject,
            onSelectTask,
          });
  } else if (tab === "incidents") {
    content = renderIncidentsTab(incList, {
      now,
      theme,
      confirming,
      busy,
      onAction,
      onOpen,
    });
  } else {
    content =
      model.ok === false && !usage
        ? renderEmptyBox(
            "ops-model-err",
            model.error || "Herdr Core 연결을 기다리는 중",
            "연결이 복구되면 AI 사용량이 자동으로 표시됩니다.",
            theme,
            true,
          )
        : renderUsageTab(usage, now, theme);
  }

  return v_flex()
    .id("ops-root")
    .size_full()
    .bg(bg)
    .overflow_hidden()
    .child(header)
    .when(Boolean(resultBanner), (el) => el.child(resultBanner))
    .child(
      div()
        .id("ops-scroll")
        .flex_1()
        .w_full()
        .min_h(0)
        .overflow_y_scrollbar()
        .child(v_flex().w_full().p(12).gap(10).child(content)),
    );
}
