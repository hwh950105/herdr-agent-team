// Agent HQ Git 히스토리 화면 (gpui-kit 네이티브)
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { clip, formatAgo, safeId, tc, withAlpha } from "./ui-common.js";
import { tr } from "./i18n.js";

function refBadgeColor(ref) {
  if (ref.startsWith("HEAD ->")) return "#22C55E";
  if (ref.startsWith("tag:")) return "#EAB308";
  if (ref.includes("/")) return "#38BDF8";
  return "#A855F7";
}

function fileStatusMeta(line) {
  const code = String(line ?? "").slice(0, 2);
  const filePath = String(line ?? "").slice(3).trim() || String(line ?? "");
  if (code === "??") return { code: "??", label: tr`미추적`, color: "#94A3B8", filePath };
  if (code.includes("U") || code === "AA" || code === "DD") {
    return { code: code.trim(), label: tr`충돌`, color: "#EF4444", filePath };
  }
  if (code.includes("D")) return { code: "D", label: tr`삭제`, color: "#EF4444", filePath };
  if (code.includes("A")) return { code: "A", label: tr`추가`, color: "#22C55E", filePath };
  return { code: code.trim() || "M", label: tr`수정`, color: "#F59E0B", filePath };
}

function formatDateTime(ms) {
  if (ms == null || Number.isNaN(ms)) return "-";
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function renderDiffLine(line, idx, fg, muted) {
  let color = fg;
  let bg = null;
  if (line.startsWith("+") && !line.startsWith("+++")) {
    color = "#86EFAC";
    bg = "#22C55E1A";
  } else if (line.startsWith("-") && !line.startsWith("---")) {
    color = "#FCA5A5";
    bg = "#EF44441A";
  } else if (line.startsWith("@@")) {
    color = "#7DD3FC";
    bg = "#38BDF818";
  } else if (line.startsWith("diff --git") || line.startsWith("index ") || line.startsWith("---") || line.startsWith("+++")) {
    color = muted;
  }
  return div()
    .id(`git-diff-${idx}`)
    .w_full()
    .px(6)
    .py(1)
    .when(Boolean(bg), (el) => el.bg(bg))
    .text_size(10)
    .font_family("JetBrains Mono")
    .text_color(color)
    .truncate()
    .child(line || " ");
}

function renderWorkingDetail(
  git,
  theme,
  { selectedFile = null, fileDiff = null, loadingFile = false, onSelectFile } = {},
) {
  const fg = tc(theme, "foreground", "#E2E8F0");
  const muted = tc(theme, "muted", "#94A3B8");
  const surface = tc(theme, "surface", "#15192A");
  const raised = tc(theme, "raised", "#1D2338");
  const hoverBg = tc(theme, "hover", "#26304D");
  const selectedBg = tc(theme, "selected", "#1E293B");
  const border = tc(theme, "border", "#28304A");
  const accent = tc(theme, "accent", "#3B82F6");
  const files = Array.isArray(git?.files) ? git.files : [];
  const total = Object.values(git?.changes ?? {}).reduce((sum, n) => sum + n, 0);

  return div()
    .id("git-detail-working")
    .size_full()
    .overflow_y_scrollbar()
    .child(
      v_flex()
        .w_full()
        .p(12)
        .gap(10)
        .child(
          v_flex()
            .flex_none()
            .w_full()
            .p(10)
            .gap(4)
            .rounded(8)
            .bg(surface)
            .border(1)
            .border_color(border)
            .child(
              div()
                .text_size(13)
                .font_bold()
                .text_color(fg)
                .child(tr`작업 트리 미커밋 변경 (${total}개)` + (total > files.length ? tr` · 앞 ${files.length}개만 표시` : "")),
            )
            .child(
              div()
                .text_size(11)
                .text_color(muted)
                .child(tr`브랜치: ${git.branch}${git.worktree ? " (worktree)" : ""} · 파일을 클릭하면 아래에 변경 사항이 펼쳐집니다`),
            ),
        )
        .child(
          v_flex()
            .flex_none()
            .w_full()
            .p(10)
            .gap(6)
            .rounded(8)
            .bg(surface)
            .border(1)
            .border_color(border)
            .child(div().text_size(11).font_semibold().text_color(muted).child(tr`변경 파일 목록`))
            .when(files.length === 0, (el) =>
              el.child(div().text_size(11).text_color(muted).child(tr`변경된 파일이 없습니다.`)),
            )
            .children(
              files.map((line, idx) => {
                const f = fileStatusMeta(line);
                const isSel = selectedFile === f.filePath;
                const diffLines = isSel && Array.isArray(fileDiff?.lines) ? fileDiff.lines : [];
                return v_flex()
                  .w_full()
                  .gap(4)
                  .child(
                    h_flex()
                      .id(`git-wt-file-${idx}`)
                      .w_full()
                      .px(8)
                      .py(6)
                      .gap(8)
                      .items_center()
                      .rounded(5)
                      .bg(isSel ? selectedBg : raised)
                      .border(1)
                      .border_color(isSel ? accent : "#00000000")
                      .hover((s) => s.bg(hoverBg))
                      .on_click((_e, cx) =>
                        onSelectFile?.(isSel ? null : { filePath: f.filePath, code: f.code }, cx),
                      )
                      .child(
                        div()
                          .flex_none()
                          .px(5)
                          .py(1)
                          .rounded(4)
                          .bg(withAlpha(f.color, "26"))
                          .text_size(10)
                          .font_semibold()
                          .text_color(f.color)
                          .child(f.label),
                      )
                      .child(
                        div()
                          .flex_1()
                          .min_w(0)
                          .text_size(11)
                          .font_family("JetBrains Mono")
                          .text_color(fg)
                          .truncate()
                          .child(f.filePath),
                      )
                      .child(
                        div()
                          .flex_none()
                          .text_size(10)
                          .text_color(isSel ? accent : muted)
                          .child(isSel ? "▼" : "▶"),
                      ),
                  )
                  .when(isSel, (el) =>
                    el.child(
                      v_flex()
                        .w_full()
                        .py(6)
                        .px(4)
                        .gap(2)
                        .rounded(6)
                        .bg("#0B0F1C")
                        .border(1)
                        .border_color(border)
                        .when(loadingFile, (box) =>
                          box.child(
                            div()
                              .px(6)
                              .py(4)
                              .text_size(11)
                              .text_color(muted)
                              .child(tr`변경 사항을 불러오는 중...`),
                          ),
                        )
                        .when(!loadingFile && Boolean(fileDiff?.error), (box) =>
                          box.child(
                            div()
                              .px(6)
                              .py(4)
                              .text_size(11)
                              .text_color("#FCA5A5")
                              .child(fileDiff.error),
                          ),
                        )
                        .when(!loadingFile && !fileDiff?.error && diffLines.length === 0, (box) =>
                          box.child(
                            div()
                              .px(6)
                              .py(4)
                              .text_size(11)
                              .text_color(muted)
                              .child(tr`표시할 텍스트 변경 사항이 없습니다.`),
                          ),
                        )
                        .when(!loadingFile && diffLines.length > 0, (box) =>
                          box
                            .when(Boolean(fileDiff?.note), (b) =>
                              b.child(
                                div()
                                  .px(6)
                                  .pb(4)
                                  .text_size(10)
                                  .text_color("#7DD3FC")
                                  .child(fileDiff.note),
                              ),
                            )
                            .children(diffLines.map((ln, di) => renderDiffLine(ln, di, fg, muted))),
                        ),
                    ),
                  );
              }),
            ),
        ),
    );
}

function renderCommitDetail(commit, detail, loadingDetail, now, theme) {
  const fg = tc(theme, "foreground", "#E2E8F0");
  const muted = tc(theme, "muted", "#94A3B8");
  const surface = tc(theme, "surface", "#15192A");
  const raised = tc(theme, "raised", "#1D2338");
  const border = tc(theme, "border", "#28304A");

  if (!commit) {
    return v_flex()
      .id("git-detail-empty")
      .size_full()
      .items_center()
      .justify_center()
      .p(16)
      .child(div().text_size(12).text_color(muted).child(tr`왼쪽에서 커밋을 선택하세요.`));
  }

  const statLines = Array.isArray(detail?.statLines) ? detail.statLines : [];
  const patchLines = Array.isArray(detail?.patchLines) ? detail.patchLines : [];

  return div()
    .id(safeId("git-detail-", commit.short))
    .size_full()
    .overflow_y_scrollbar()
    .child(
      v_flex()
        .w_full()
        .p(12)
        .gap(10)
        .child(
          v_flex()
            .flex_none()
            .w_full()
            .p(10)
            .gap(6)
            .rounded(8)
            .bg(surface)
            .border(1)
            .border_color(border)
        .child(
          h_flex()
            .w_full()
            .items_center()
            .gap(6)
            .flex_wrap()
            .child(
              div()
                .px(6)
                .py(2)
                .rounded(4)
                .bg("#38BDF826")
                .text_size(11)
                .font_family("JetBrains Mono")
                .font_semibold()
                .text_color("#7DD3FC")
                .child(commit.short),
            )
            .children(
              (commit.refs ?? []).map((rf) => {
                const c = refBadgeColor(rf);
                return div()
                  .px(6)
                  .py(1)
                  .rounded(4)
                  .bg(withAlpha(c, "26"))
                  .border(1)
                  .border_color(withAlpha(c, "88"))
                  .text_size(10)
                  .font_semibold()
                  .text_color(c)
                  .child(rf);
              }),
            ),
        )
        .child(
          div()
            .text_size(13)
            .font_bold()
            .text_color(fg)
            .child(commit.subject || tr`(제목 없음)`),
        )
        .child(
          div()
            .text_size(11)
            .text_color(muted)
            .child(`${commit.author || "-"} · ${formatDateTime(commit.ms)} (${formatAgo(now, commit.ms)})`),
        )
        .when(Boolean(commit.parents?.length), (el) =>
          el.child(
            div()
              .text_size(10)
              .font_family("JetBrains Mono")
              .text_color(muted)
              .truncate()
              .child(tr`부모: ${commit.parents.map((p) => p.slice(0, 7)).join(", ")}`),
          ),
        ),
    )
    .when(loadingDetail, (el) =>
      el.child(
        div()
          .w_full()
          .p(10)
          .rounded(8)
          .bg(surface)
          .text_size(11)
          .text_color(muted)
          .child(tr`커밋 상세를 불러오는 중...`),
      ),
    )
    .when(!loadingDetail && Boolean(detail?.error), (el) =>
      el.child(
        div()
          .w_full()
          .p(10)
          .rounded(8)
          .bg("#EF44441A")
          .border(1)
          .border_color("#EF444466")
          .text_size(11)
          .text_color("#FCA5A5")
          .child(detail.error),
      ),
    )
    .when(!loadingDetail && statLines.length > 0, (el) =>
      el.child(
        v_flex()
          .flex_none()
          .w_full()
          .p(10)
          .gap(4)
          .rounded(8)
          .bg(surface)
          .border(1)
          .border_color(border)
          .child(div().text_size(11).font_semibold().text_color(muted).child(tr`변경 파일 통계`))
          .child(
            v_flex()
              .w_full()
              .p(6)
              .gap(2)
              .rounded(6)
              .bg(raised)
              .children(
                statLines.map((ln, i) =>
                  div()
                    .id(`git-stat-${i}`)
                    .text_size(10)
                    .font_family("JetBrains Mono")
                    .text_color(i === statLines.length - 1 ? "#7DD3FC" : fg)
                    .truncate()
                    .child(ln),
                ),
              ),
          ),
      ),
    )
    .when(!loadingDetail && patchLines.length > 0, (el) =>
      el.child(
        v_flex()
          .flex_none()
          .w_full()
          .p(10)
          .gap(4)
          .rounded(8)
          .bg(surface)
          .border(1)
          .border_color(border)
          .child(
            div()
              .text_size(11)
              .font_semibold()
              .text_color(muted)
              .child(tr`Diff 미리보기${detail?.truncated ? tr` (앞 120줄)` : ""}`),
          )
          .child(
            v_flex()
              .w_full()
              .py(4)
              .rounded(6)
              .bg("#0B0F1C")
              .border(1)
              .border_color(border)
              .children(patchLines.map((ln, i) => renderDiffLine(ln, i, fg, muted))),
          ),
      ),
    ),
    );
}

export function gitView(
  model,
  {
    width,
    height,
    theme,
    selectedCommit = null,
    detail = null,
    loadingDetail = false,
    selectedFile = null,
    fileDiff = null,
    loadingFile = false,
    onSelectCommit,
    onSelectFile,
    onRefresh,
  } = {},
) {
  const bg = tc(theme, "canvas", "#0E1220");
  const surface = tc(theme, "surface", "#15192A");
  const raised = tc(theme, "raised", "#1D2338");
  const hoverBg = tc(theme, "hover", "#26304D");
  const selectedBg = tc(theme, "selected", "#1E293B");
  const border = tc(theme, "border", "#28304A");
  const fg = tc(theme, "foreground", "#E2E8F0");
  const muted = tc(theme, "muted", "#94A3B8");
  const accent = tc(theme, "accent", "#3B82F6");

  const git = model?.git;
  const now = model?.now ?? Date.now();

  if (!git) {
    return v_flex()
      .id("git-empty")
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
          .text_color(fg)
          .child(tr`Git 저장소 정보가 없습니다.`),
      )
      .child(
        div()
          .text_size(12)
          .text_color(muted)
          .child(tr`Git이 초기화된 프로젝트에서 작업 현황을 불러오면 커밋 히스토리가 표시됩니다.`),
      );
  }

  const ch = git.changes ?? {};
  const dirtyCount =
    (ch.modified ?? 0) +
    (ch.added ?? 0) +
    (ch.deleted ?? 0) +
    (ch.untracked ?? 0) +
    (ch.conflicted ?? 0);
  const commits = Array.isArray(git.commits) ? git.commits : [];

  const activeId =
    selectedCommit ??
    (commits[0]?.hash || (dirtyCount > 0 ? "__working__" : null));
  const activeCommit =
    activeId && activeId !== "__working__"
      ? commits.find((c) => c.hash === activeId) ?? commits[0] ?? null
      : null;

  const aheadBehind =
    git.ahead != null || git.behind != null
      ? `↑${git.ahead ?? 0} ↓${git.behind ?? 0}`
      : null;

  // 상단 요약 바
  const header = h_flex()
    .id("git-header")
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
        .flex_1()
        .min_w(0)
        .items_center()
        .gap(8)
        .child(
          div()
            .px(7)
            .py(2)
            .rounded(4)
            .bg("#22C55E26")
            .border(1)
            .border_color("#22C55E88")
            .text_size(11)
            .font_family("JetBrains Mono")
            .font_semibold()
            .text_color("#86EFAC")
            .child(git.branch || "HEAD"),
        )
        .when(Boolean(git.worktree), (el) =>
          el.child(
            div()
              .px(6)
              .py(2)
              .rounded(4)
              .bg("#A855F726")
              .text_size(10)
              .text_color("#D8B4FE")
              .child("worktree"),
          ),
        )
        .when(Boolean(aheadBehind), (el) =>
          el.child(
            div()
              .px(6)
              .py(2)
              .rounded(4)
              .bg(raised)
              .text_size(10)
              .font_family("JetBrains Mono")
              .text_color(muted)
              .child(aheadBehind),
          ),
        )
        .child(
          div()
            .text_size(11)
            .text_color(muted)
            .truncate()
            .child(
              dirtyCount > 0
                ? tr`미커밋 ${dirtyCount}개 · 최근 커밋 ${commits.length}개`
                : tr`작업 트리 깨끗함 · 최근 커밋 ${commits.length}개`,
            ),
        ),
    )
    .child(
      h_flex()
        .id("git-refresh-btn")
        .flex_none()
        .h(24)
        .px(8)
        .items_center()
        .justify_center()
        .rounded(5)
        .bg(raised)
        .border(1)
        .border_color(border)
        .text_size(11)
        .font_semibold()
        .text_color(fg)
        .hover((s) => s.bg(hoverBg))
        .on_click((_e, cx) => onRefresh?.(cx))
        .child(tr`새로고침`),
    );

  // 좌측 커밋 목록
  const listItems = [];
  if (dirtyCount > 0) {
    const isSel = activeId === "__working__";
    listItems.push(
      h_flex()
        .id("git-item-working")
        .w_full()
        .px(10)
        .py(8)
        .gap(8)
        .items_center()
        .rounded(6)
        .bg(isSel ? selectedBg : raised)
        .border(1)
        .border_color(isSel ? "#F59E0B" : "#F59E0B55")
        .hover((s) => s.bg(hoverBg))
        .on_click((_e, cx) => onSelectCommit?.("__working__", cx))
        .child(div().w(8).h(8).rounded(4).bg("#F59E0B").flex_none())
        .child(
          v_flex()
            .flex_1()
            .min_w(0)
            .gap(2)
            .child(
              div()
                .text_size(12)
                .font_semibold()
                .text_color("#FDE68A")
                .truncate()
                .child(tr`작업 중 변경 (${dirtyCount}개)`),
            )
            .child(
              div()
                .text_size(10)
                .text_color(muted)
                .truncate()
                .child(
                  tr`수정 ${ch.modified ?? 0} · 추가 ${ch.added ?? 0} · 삭제 ${ch.deleted ?? 0} · 미추적 ${ch.untracked ?? 0}`,
                ),
            ),
        ),
    );
  }

  commits.forEach((c, idx) => {
    const isSel = activeCommit?.hash === c.hash;
    const isHead = (c.refs ?? []).some((rf) => rf.startsWith("HEAD"));
    const isMerge = (c.parents?.length ?? 0) > 1;
    const dotColor = isHead ? "#22C55E" : isMerge ? "#A855F7" : "#38BDF8";

    listItems.push(
      h_flex()
        .id(safeId("git-commit-", c.short || idx))
        .w_full()
        .px(10)
        .py(7)
        .gap(8)
        .items_center()
        .rounded(6)
        .bg(isSel ? selectedBg : surface)
        .border(1)
        .border_color(isSel ? accent : border)
        .hover((s) => s.bg(hoverBg))
        .on_click((_e, cx) => onSelectCommit?.(c.hash, cx))
        .child(
          v_flex()
            .flex_none()
            .w(12)
            .items_center()
            .justify_center()
            .gap(2)
            .child(div().w(2).h(8).bg(idx === 0 && dirtyCount === 0 ? "#00000000" : "#334155"))
            .child(div().w(8).h(8).rounded(4).bg(dotColor))
            .child(div().w(2).h(8).bg(idx === commits.length - 1 ? "#00000000" : "#334155")),
        )
        .child(
          v_flex()
            .flex_1()
            .min_w(0)
            .gap(3)
            .child(
              h_flex()
                .w_full()
                .items_center()
                .gap(5)
                .child(
                  div()
                    .flex_none()
                    .text_size(10)
                    .font_family("JetBrains Mono")
                    .text_color("#7DD3FC")
                    .child(c.short),
                )
                .child(
                  div()
                    .flex_1()
                    .min_w(0)
                    .text_size(11)
                    .font_semibold()
                    .text_color(fg)
                    .truncate()
                    .child(clip(c.subject || tr`(제목 없음)`, 90)),
                ),
            )
            .child(
              h_flex()
                .w_full()
                .items_center()
                .justify_between()
                .gap(6)
                .child(
                  h_flex()
                    .flex_1()
                    .min_w(0)
                    .items_center()
                    .gap(4)
                    .overflow_hidden()
                    .children(
                      (c.refs ?? []).slice(0, 2).map((rf) => {
                        const rc = refBadgeColor(rf);
                        return div()
                          .flex_none()
                          .px(4)
                          .py(1)
                          .rounded(3)
                          .bg(withAlpha(rc, "24"))
                          .text_size(9)
                          .font_semibold()
                          .text_color(rc)
                          .child(clip(rf, 24));
                      }),
                    )
                    .child(
                      div()
                        .text_size(10)
                        .text_color(muted)
                        .truncate()
                        .child(c.author || "-"),
                    ),
                )
                .child(
                  div()
                    .flex_none()
                    .text_size(10)
                    .text_color(muted)
                    .child(formatAgo(now, c.ms)),
                ),
            ),
        ),
    );
  });

  const isNarrow = typeof width === "number" && width > 0 && width < 700;
  const listPane = v_flex()
    .id("git-commit-list")
    .when(isNarrow, (el) => el.w_full().h(Math.max(180, Math.floor((height || 500) * 0.45))))
    .when(!isNarrow, (el) => el.w(Math.max(280, Math.min(420, Math.floor((width || 800) * 0.44)))).h_full())
    .flex_none()
    .p(10)
    .gap(6)
    .border_r(isNarrow ? 0 : 1)
    .border_b(isNarrow ? 1 : 0)
    .border_color(border)
    .overflow_y_scrollbar()
    .when(listItems.length === 0, (el) =>
      el.child(div().text_size(11).text_color(muted).child(tr`커밋 기록이 없습니다.`)),
    )
    .children(listItems);

  const detailPane = v_flex()
    .flex_1()
    .min_w(0)
    .min_h(0)
    .when(isNarrow, (el) => el.w_full())
    .when(!isNarrow, (el) => el.h_full())
    .overflow_hidden()
    .child(
      activeId === "__working__"
        ? renderWorkingDetail(git, theme, {
            selectedFile,
            fileDiff,
            loadingFile,
            onSelectFile,
          })
        : renderCommitDetail(activeCommit, detail, loadingDetail, now, theme),
    );

  const body = isNarrow
    ? v_flex().flex_1().w_full().min_h(0).child(listPane).child(detailPane)
    : h_flex().flex_1().w_full().min_h(0).items_start().child(listPane).child(detailPane);

  return v_flex()
    .id("git-root")
    .size_full()
    .bg(bg)
    .overflow_hidden()
    .child(header)
    .child(body);
}
