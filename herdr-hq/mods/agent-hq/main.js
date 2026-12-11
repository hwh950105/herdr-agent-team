// Agent HQ: herdr-agent-team 관제실. 한 mod를 props.view(top·office·panel)로 나눠 쓰고,
// loader 복사본 하나만 .hc·git을 읽는다(feed.mjs). 나머지는 공유 상태와 Herdr 실시간 데이터로 그린다.
import { View, div } from "gpui-kit";
import {
  terminals, agents, spaces, theme, shared, setShared, run, exec, appHome, readTextFile,
  watchFolder, window, checking, layoutOptions, nextCommand, layout, setAgentOrder, props, machines, notify,
} from "herdr";
import { buildModel } from "./model.js";
import { officeView } from "./office.js";
import { panelView } from "./panel.js";
import { topView } from "./top.js";
import { gitView } from "./git-view.js";
import { opsView } from "./ops-view.js";
import { buildTimeline, buildIncidents } from "./ops-model.js";

const K = {
  feed: "agent-hq.feed",
  roles: "agent-hq.roles",
  sel: "agent-hq.selected",
  anim: "agent-hq.animate",
  usage: "agent-hq.usage",
};
const FALLBACK_ROLES = {
  roles: [{ key: "pm", label: "PM · 총괄", agent: "Claude Code", color: "#F59E0B", species: "crab", zone: "pm", seat: true, match: { lead: true } }],
  fallback: { key: "guest", label: "게스트", agent: "기타", color: "#94A3B8", species: "sheep", zone: "lounge", seat: false },
};
const POLL_MS = 30000; // git 변경처럼 감시로 잡히지 않는 것만 이 간격으로 다시 읽는다.
const USAGE_OPS_MS = 60000;
const USAGE_BG_MS = 300000;
const INCIDENT_POLL_MS = 10000;
const norm = (p) => String(p ?? "").replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();

function findNode(node, id) {
  if (!node || typeof node !== "object") return null;
  if (node.id === id) return node;
  for (const c of node.children ?? []) { const f = findNode(c, id); if (f) return f; }
  return null;
}

function buildLiveChildCount(all) {
  const counts = new Map();
  for (const t of all) {
    if (t.state === "live" && t.parent != null && t.parent !== t.address) {
      counts.set(t.parent, (counts.get(t.parent) ?? 0) + 1);
    }
  }
  return counts;
}

function spaceLeadTerminal(spaceId, all, liveChildCount) {
  if (spaceId == null) return null;
  return (
    all
      .filter((t) => t.labels?.["herdr.space"] === spaceId && t.state === "live" && t.status)
      .sort((a, b) => (liveChildCount.get(b.address) ?? 0) - (liveChildCount.get(a.address) ?? 0) || (b.status_ms ?? 0) - (a.status_ms ?? 0))[0] ?? null
  );
}

// tick()용 경량 조회: buildModel 전체를 돌리지 않고 model.js와 같은 규칙으로 활성 공간 리더의 cwd만 찾는다.
function activeProjectDir() {
  const active = (spaces() ?? []).find((s) => s.active) ?? null;
  if (!active) return null;
  const all = terminals() ?? [];
  const lead = spaceLeadTerminal(active.id, all, buildLiveChildCount(all));
  return lead?.foreground?.cwd || lead?.cwd || null;
}

// 운영 관리 타임라인용: 모든 Workspace에 같은 리더 규칙을 적용해 프로젝트 목록을 만든다.
function workspaceProjects() {
  const sp = spaces() ?? [];
  const all = terminals() ?? [];
  const counts = buildLiveChildCount(all);
  const seen = new Set();
  const out = [];
  for (const s of sp) {
    const lead = spaceLeadTerminal(s.id, all, counts);
    const dir = lead?.foreground?.cwd || lead?.cwd || null;
    if (!dir) continue;
    const key = norm(dir);
    if (seen.has(key)) continue;
    seen.add(key);
    const parts = String(dir).replace(/[\\/]+$/, "").split(/[\\/]/);
    const name = s.name || parts[parts.length - 1] || dir;
    out.push({ dir, name });
  }
  return out;
}

function activeCoreLayout() {
  const active = (spaces() ?? []).find((s) => s.active) ?? null;
  const core = (machines() ?? []).find((m) => (m.name ?? null) === (active?.machine ?? null));
  return core?.layout ?? null;
}

function periodRange(period, now) {
  const ts = typeof now === "number" ? now : Date.now();
  if (period === "today") {
    const d = new Date(ts);
    return { from: new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(), to: ts };
  }
  if (period === "7d") return { from: ts - 7 * 24 * 60 * 60 * 1000, to: ts };
  if (period === "all") return { from: null, to: ts };
  return { from: ts - 24 * 60 * 60 * 1000, to: ts };
}

// 화면이 보는 모델: 터미널만으로 한 번 만들고, 같은 프로젝트의 feed가 있으면 그것까지 넣어 다시 만든다.
export function currentModel() {
  const roles = shared(K.roles) ?? FALLBACK_ROLES;
  const all = terminals() ?? [];
  const sp = spaces() ?? [];
  const active = sp.find((s) => s.active) ?? null;
  const input = { terminals: all, spaces: sp, activeSpace: active?.id ?? null, roles, now: Date.now() };
  let model = buildModel({ ...input, feed: null });
  const feed = shared(K.feed);
  if (feed && model.project && norm(feed.dir) === norm(model.project.dir)) model = buildModel({ ...input, feed });
  // 상태 유지 시간 표시만 상태가 바뀐 시각(agents().since)으로 바꾼다. 리더 선출은 원본 status_ms 그대로.
  const since = new Map((agents() ?? []).filter((a) => a.since != null).map((a) => [a.address, a.since]));
  model.members = model.members.map((m) => (since.has(m.address) ? { ...m, since_ms: since.get(m.address) } : m));
  // feed 실패는 알림으로만: 터미널 상태는 계속 보여 준다.
  if (!model.ok && model.members.length) {
    model = { ...model, ok: true, alerts: [{ level: "error", text: model.error, member: null }, ...model.alerts] };
  }
  const core = (machines() ?? []).find((m) => (m.name ?? null) === (active?.machine ?? null));
  if (core?.layout === "unavailable") model = { ...model, ok: false, error: "Herdr Core에 연결할 수 없습니다. 복구되면 자동으로 다시 그립니다(터미널·에이전트 세션은 그대로 유지)." };
  else if (core?.layout === "loading") model = { ...model, ok: false, error: "Herdr Core 연결을 기다리는 중" };
  else if (!model.members.length && model.ok) model = { ...model, ok: false, error: "이 Workspace에는 에이전트가 없습니다. 좌측에서 팀이 있는 Workspace를 고르세요." };
  return model;
}

function validRoles(r) {
  const ok = (x) => x && typeof x.key === "string" && typeof x.color === "string" && typeof x.zone === "string";
  return Array.isArray(r?.roles) && r.roles.every(ok) && ok(r.fallback);
}

export default class AgentHq extends View {
  init(initial, cx) {
    const p = props() ?? initial ?? {}; // 레이아웃 block의 content.props
    this.view = p.view ?? "office";
    this.size = null;
    this.hot = false;
    this.ticks = 0;
    this.resetGitState(null);
    this.opsTab = "usage";
    this.opsPeriod = "24h";
    this.opsProject = null;
    this.opsSelectedTask = null;
    this.opsConfirming = null;
    this.opsBusy = false;
    this.opsLastResult = null;
    this.opsExtFeeds = {};
    this.opsLoadingExt = null;
    if (p.loader) {
      cx.spawn(async (cx) => {
        for (;;) {
          const c = await nextCommand();
          if (c === "toggle") this.toggleView();
          if (c === "refresh") { this.dirty = true; this.usageDirty = true; }
          if (c === "animate") this.toggleAnimate();
          cx.notify();
        }
      });
      if (!checking()) this.startLoader(cx);
    }
    // 시간이 지나면 바뀌는 상태(소통 중 20초, 연결선 60초, 완료 10분)만 다시 그린다. 움직임은 .loop()가 맡는다.
    if (!checking()) {
      cx.timer.every(5000, (cx) => {
        if (window()?.visible === false) return;
        this.ticks++;
        if (this.hot || this.ticks % 6 === 0) cx.notify();
      });
    }
  }

  startLoader(cx) {
    this.dir = null; this.busy = false; this.dirty = true; this.last = 0; this.lastKey = null; this.watchDir = null;
    this.usageBusy = false; this.usageDirty = true; this.usageLast = 0; this.usageLastKey = null;
    this.openIncidentKeys = new Set(); this.incidentDir = null; this.incidentSeeded = null; this.incidentAt = 0;
    cx.spawn(async () => {
      try {
        const text = await readTextFile(`${appHome()}/mods/agent-hq/roles.json`);
        const roles = JSON.parse(String(text ?? "").replace(/^﻿/, ""));
        if (!validRoles(roles)) throw new Error("roles·fallback의 key·color·zone이 필요합니다");
        setShared(K.roles, roles);
      } catch (e) {
        console.log(`agent-hq: roles.json 읽기 실패, 기본 역할 사용: ${e?.message ?? e}`);
        setShared(K.roles, FALLBACK_ROLES);
      }
    });
    cx.timer.every(1000, (cx) => this.tick(cx));
  }

  // 1초마다 값만 확인한다(다시 그리지 않음). 실제 읽기는 감시 신호나 주기일 때 한 번에 하나만.
  tick(cx) {
    if (window()?.visible === false) return; // 숨긴 창: 감시 신호는 dirty로 남겨 두고 돌아오면 한 번 읽는다.
    let dir = null;
    try { dir = activeProjectDir(); } catch { dir = null; }
    const now = Date.now();
    if (norm(dir) !== norm(this.dir)) {
      this.dir = dir;
      this.dirty = true;
      this.usageDirty = true;
      this.openIncidentKeys = new Set();
      this.incidentDir = norm(dir);
      this.incidentSeeded = null;
      this.incidentAt = 0;
      this.watch(cx, dir);
    } else if (dir && this.watchDir == null && now - (this.watchFailedAt ?? 0) > POLL_MS) {
      this.watch(cx, dir);
    }
    if (!dir) return;
    if (!this.busy && (this.dirty || now - this.last > POLL_MS)) this.fetchFeed(cx, dir);
    const usageInterval = this.currentView() === "ops" ? USAGE_OPS_MS : USAGE_BG_MS;
    if (!this.usageBusy && (this.usageDirty || now - this.usageLast > usageInterval)) this.fetchUsage(cx, dir);
    if (now - (this.incidentAt ?? 0) >= INCIDENT_POLL_MS) {
      this.incidentAt = now;
      this.syncIncidentHistory(cx, dir);
    }
  }

  watch(cx, dir) {
    this.pending?.cancel?.();
    this.watchDir = dir;
    if (!dir) return;
    cx.spawn(async () => {
      for (;;) {
        if (this.watchDir !== dir) return;
        let changed;
        try {
          this.pending = watchFolder(`${dir}/.hc`);
          changed = await this.pending;
        } catch {
          // .hc가 없거나 감시 한도 초과: 30초 뒤 tick이 다시 등록한다. 그동안은 주기 읽기.
          if (this.watchDir === dir) { this.watchDir = null; this.watchFailedAt = Date.now(); }
          return;
        }
        if (this.watchDir !== dir) return;
        if (!changed?.length) continue; // cancel()의 빈 결과
        this.dirty = true;
      }
    });
  }

  fetchFeed(cx, dir) {
    this.busy = true; this.dirty = false; this.last = Date.now();
    cx.spawn(async (cx) => {
      let feed;
      try {
        const r = await exec("node", [`${appHome()}/mods/agent-hq/feed.mjs`, dir, "--limit", "40"], { timeout: 30000 });
        try { feed = JSON.parse(r.stdout); } catch { feed = { ok: false, error: `작업 현황 출력을 해석하지 못했습니다(feed.mjs 종료 코드 ${r.code})` }; }
      } catch (e) {
        const msg = String(e?.message ?? e);
        feed = { ok: false, error: /time/i.test(msg) ? "작업 현황 읽기가 30초 안에 끝나지 않았습니다(git이 느릴 수 있음)" : `node를 실행하지 못해 작업 현황을 읽지 못했습니다: ${msg.slice(0, 100)}` };
      }
      this.busy = false;
      if (norm(dir) !== norm(this.dir)) { this.dirty = true; return; } // 읽는 사이 프로젝트가 바뀌었다: 버리고 새 프로젝트를 읽는다.
      // 내용이 같으면 공유 상태를 건드리지 않는다(모든 mod가 다시 그려지므로).
      const key = norm(dir) + JSON.stringify({ ...feed, generated_ms: 0 });
      if (key !== this.lastKey) {
        this.lastKey = key;
        setShared(K.feed, { ...feed, dir });
        this.incidentAt = Date.now();
        this.syncIncidentHistory(cx, dir);
      } else if (this.incidentSeeded !== norm(dir)) {
        this.incidentAt = Date.now();
        this.syncIncidentHistory(cx, dir);
      }
    });
  }

  fetchUsage(cx, dir) {
    this.usageBusy = true; this.usageDirty = false; this.usageLast = Date.now();
    cx.spawn(async (cx) => {
      let usage;
      try {
        const r = await exec("node", [`${appHome()}/mods/agent-hq/usage.mjs`, dir], { timeout: 30000 });
        try { usage = JSON.parse(r.stdout); } catch { usage = { ok: false, error: `AI 사용량 출력을 해석하지 못했습니다(usage.mjs 종료 코드 ${r.code})`, tools: [] }; }
      } catch (e) {
        const msg = String(e?.message ?? e);
        usage = { ok: false, error: /time/i.test(msg) ? "AI 사용량 읽기가 30초 안에 끝나지 않았습니다." : `usage.mjs 실행 실패: ${msg.slice(0, 100)}`, tools: [] };
      }
      this.usageBusy = false;
      if (norm(dir) !== norm(this.dir)) { this.usageDirty = true; return; }
      const key = norm(dir) + JSON.stringify({ ...usage, generated_ms: 0 });
      if (key === this.usageLastKey) return;
      this.usageLastKey = key;
      setShared(K.usage, { ...usage, dir });
      this.incidentAt = Date.now();
      this.syncIncidentHistory(cx, dir);
    });
  }

  syncIncidentHistory(cx, dir) {
    if (!dir || norm(dir) !== this.incidentDir) return;
    const feed = shared(K.feed);
    if (!feed || feed.ok === false || norm(feed.dir) !== norm(dir)) return;
    if (this.incidentSeeded !== norm(dir)) {
      const last = new Map();
      const history = Array.isArray(feed.ops_history) ? feed.ops_history : [];
      for (const e of [...history].reverse()) {
        if (e?.action === "record" && e.key && e.ok !== false && (e.state === "open" || e.state === "resolved")) {
          last.set(e.key, e.state);
        }
      }
      this.openIncidentKeys = new Set([...last].filter(([, s]) => s === "open").map(([k]) => k));
      this.incidentSeeded = norm(dir);
    }
    let model;
    try { model = currentModel(); } catch { return; }
    const leadAddr = model.members.find((m) => m.lead)?.address ?? null;
    if (!leadAddr) return;
    const usage = shared(K.usage);
    let incidents;
    try {
      incidents = buildIncidents({
        model,
        terminals: terminals() ?? [],
        timeline: Array.isArray(feed.timeline) ? feed.timeline : [],
        usage: usage && norm(usage.dir) === norm(dir) ? usage : null,
        history: Array.isArray(feed.ops_history) ? feed.ops_history : [],
        core: activeCoreLayout(),
        now: Date.now(),
      });
    } catch { return; }
    const nextKeys = new Set((Array.isArray(incidents) ? incidents : []).map((i) => i?.key).filter(Boolean));
    const prevKeys = this.openIncidentKeys ?? new Set();
    const added = [...nextKeys].filter((k) => !prevKeys.has(k));
    const removed = [...prevKeys].filter((k) => !nextKeys.has(k));
    if (!added.length && !removed.length) return;
    this.openIncidentKeys = nextKeys;
    const script = `${appHome()}/mods/agent-hq/ops-control.mjs`;
    cx.spawn(async () => {
      for (const k of added) {
        try { await exec("node", [script, dir, "record", "--lead", leadAddr, "--key", k, "--state", "open"], { timeout: 10000 }); } catch {}
      }
      for (const k of removed) {
        try { await exec("node", [script, dir, "record", "--lead", leadAddr, "--key", k, "--state", "resolved"], { timeout: 10000 }); } catch {}
      }
    });
  }

  loadOpsProjectTimeline(dir, cx) {
    if (!dir) return;
    const key = norm(dir);
    if (this.opsLoadingExt === key) return;
    this.opsLoadingExt = key;
    cx.spawn(async (cx) => {
      let result;
      try {
        const r = await exec("node", [`${appHome()}/mods/agent-hq/feed.mjs`, dir, "--timeline"], { timeout: 20000 });
        try { result = JSON.parse(r.stdout); } catch { result = { ok: false, dir, timeline: [], ops_history: [], error: `타임라인 해석 실패(종료 코드 ${r.code})` }; }
      } catch (e) {
        result = { ok: false, dir, timeline: [], ops_history: [], error: `타임라인 읽기 실패: ${String(e?.message ?? e).slice(0, 100)}` };
      }
      this.opsExtFeeds[key] = result;
      if (this.opsLoadingExt === key) this.opsLoadingExt = null;
      cx.notify();
    });
  }

  runOpsAction(action, incident, dir, leadAddr, cx) {
    if (this.opsBusy) return;
    if (action === "cancel_confirm") {
      this.opsConfirming = null;
      cx.notify();
      return;
    }
    let confirmed = false;
    if (action === "restart") {
      const same = this.opsConfirming?.key === incident?.key && this.opsConfirming?.action === "restart";
      if (!same) {
        this.opsConfirming = { key: incident?.key ?? "", action: "restart" };
        cx.notify();
        return;
      }
      this.opsConfirming = null;
      confirmed = true;
    } else {
      this.opsConfirming = null;
    }
    if (!dir || !leadAddr) {
      this.opsLastResult = { ok: false, message: "프로젝트 폴더 또는 리더 주소를 찾을 수 없습니다.", ms: Date.now() };
      cx.notify();
      return;
    }
    const args = [`${appHome()}/mods/agent-hq/ops-control.mjs`, dir, action, "--lead", leadAddr];
    if (incident?.task_id) args.push("--task", String(incident.task_id));
    if (incident?.address) args.push("--target", String(incident.address));
    if (incident?.key) args.push("--key", String(incident.key));
    if (confirmed) args.push("--confirm");
    this.opsBusy = true;
    cx.notify();
    cx.spawn(async (cx) => {
      let res;
      try {
        // restart 는 kill(30s)+up(180s), retry 등은 스크립트 제출 확인 대기를 포함한다.
        const r = await exec("node", args, { timeout: action === "restart" ? 240000 : 120000 });
        try { res = JSON.parse(r.stdout); } catch { res = { ok: r.code === 0, message: `응답을 해석하지 못했습니다(종료 코드 ${r.code}).` }; }
      } catch (e) {
        res = { ok: false, message: `제어 명령 실행 실패: ${String(e?.message ?? e).slice(0, 120)}` };
      }
      this.opsBusy = false;
      this.opsLastResult = {
        ok: Boolean(res?.ok),
        message: res?.message || (res?.ok ? "요청을 처리했습니다." : "요청 처리에 실패했습니다."),
        ms: Date.now(),
      };
      run("agent-hq.refresh");
      cx.notify();
    });
  }

  currentView() {
    return findNode(layout(), "center")?.active ?? "office";
  }

  toggleAnimate() {
    if (layoutOptions().animate === false) {
      notify({ title: "애니메이션은 설정에서 꺼져 있습니다", body: "설정 > Look > Agent HQ > 캐릭터 애니메이션에서 켜세요.", level: "info" });
      return;
    }
    setShared(K.anim, shared(K.anim) === false);
  }

  selectView(child) {
    run("layout.select", { stack: "center", child });
  }

  toggleView() {
    this.selectView(this.currentView() === "office" ? "dev" : "office");
  }

  resetGitState(dir) {
    this.gitDir = dir ?? null;
    this.selectedCommit = null;
    this.commitDetails = {};
    this.loadingCommit = null;
    this.selectedWorkingFile = null;
    this.workingFileDiffs = {};
    this.loadingWorkingFile = null;
  }

  loadCommitDetail(hash, dir, cx) {
    if (!hash || hash === "__working__" || !dir) return;
    if (this.commitDetails[hash] || this.loadingCommit === hash) return;
    const reqDir = norm(dir);
    this.loadingCommit = hash;
    cx.spawn(async (cx) => {
      let result;
      try {
        const r = await exec(
          "git",
          ["--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "core.quotepath=false", "show", "--no-ext-diff", "--no-textconv", "--stat", "--patch", "--format=", hash],
          { cwd: dir, timeout: 10000 },
        );
        if (r.code !== 0) {
          result = { error: `커밋 상세를 읽지 못했습니다 (종료 코드 ${r.code}).` };
        } else {
          const allLines = String(r.stdout ?? "").split(/\r?\n/);
          const diffIdx = allLines.findIndex((l) => l.startsWith("diff --git "));
          const statLines = (diffIdx >= 0 ? allLines.slice(0, diffIdx) : allLines).filter((l) => l.trim());
          const rawPatch = diffIdx >= 0 ? allLines.slice(diffIdx) : [];
          result = {
            statLines: statLines.slice(0, 40),
            patchLines: rawPatch.slice(0, 120),
            truncated: rawPatch.length > 120,
          };
        }
      } catch (e) {
        result = { error: `git show 실행 실패: ${String(e?.message ?? e).slice(0, 120)}` };
      }
      if (norm(this.gitDir) !== reqDir) return; // 읽는 사이 프로젝트가 바뀌었다: 결과를 버린다.
      this.commitDetails[hash] = result;
      if (this.loadingCommit === hash) this.loadingCommit = null;
      cx.notify();
    });
  }

  loadWorkingFileDiff(fileInfo, dir, cx) {
    const filePath = fileInfo?.filePath;
    if (!filePath || !dir) return;
    if (this.loadingWorkingFile === filePath) return;
    const reqDir = norm(dir);
    this.loadingWorkingFile = filePath;
    cx.spawn(async (cx) => {
      let result;
      try {
        if (fileInfo.code === "??") {
          const base = String(dir).replace(/[\\/]+$/, "");
          const text = await readTextFile(`${base}/${filePath}`);
          if (text == null) {
            result = { error: "새 파일 내용을 읽을 수 없습니다(폴더이거나 바이너리일 수 있음)." };
          } else {
            const raw = String(text).split(/\r?\n/);
            result = {
              note: `새 파일 미리보기${raw.length > 120 ? ` (앞 120줄 / 전체 ${raw.length}줄)` : ` (${raw.length}줄)`}`,
              lines: raw.slice(0, 120).map((l) => `+ ${l}`),
            };
          }
        } else {
          let r = await exec(
            "git",
            ["--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "core.quotepath=false", "diff", "--no-ext-diff", "--no-textconv", "HEAD", "--", filePath],
            { cwd: dir, timeout: 10000 },
          );
          if (r.code !== 0) {
            r = await exec(
              "git",
              ["--no-optional-locks", "-c", "core.fsmonitor=false", "-c", "core.quotepath=false", "diff", "--no-ext-diff", "--no-textconv", "--", filePath],
              { cwd: dir, timeout: 10000 },
            );
          }
          if (r.code !== 0) {
            result = { error: `git diff 실행 실패 (종료 코드 ${r.code}).` };
          } else {
            const raw = String(r.stdout ?? "").split(/\r?\n/);
            const clean = raw.length === 1 && raw[0] === "" ? [] : raw;
            result = {
              note: clean.length > 120 ? `변경 내용 (앞 120줄 / 전체 ${clean.length}줄)` : null,
              lines: clean.slice(0, 120),
            };
          }
        }
      } catch (e) {
        result = { error: `변경 사항 읽기 실패: ${String(e?.message ?? e).slice(0, 120)}` };
      }
      if (norm(this.gitDir) !== reqDir) return; // 읽는 사이 프로젝트가 바뀌었다: 결과를 버린다.
      this.workingFileDiffs[filePath] = result;
      if (this.loadingWorkingFile === filePath) this.loadingWorkingFile = null;
      cx.notify();
    });
  }

  member(model, id) {
    return model.members.find((m) => m.id === id) ?? null;
  }

  select(id, model) {
    setShared(K.sel, id); // 한 번 클릭: 오른쪽 상세만. 터미널 팝업은 더블 클릭(office.js).
  }

  open(id, model) {
    const m = this.member(model, id);
    const addr = m?.address ?? (typeof id === "string" && id ? id : null);
    if (addr) run("terminal.peek", { terminal: addr }); // 모든 봇 공통: 탭 위 팝업(닫기·탭으로 두기 버튼 포함)
  }

  render(cx) {
    const t = theme();
    let model;
    try { model = currentModel(); } catch (e) {
      return div().id(`ahq-${this.view}-err`).size_full().p(12).text_size(12).text_color(t.blocked).child(`Agent HQ 모델 오류: ${e?.message ?? e}`);
    }
    this.hot = model.links.length > 0 || model.members.some((m) => m.state === "COMMUNICATING");
    const selected = shared(K.sel) ?? model.members.find((m) => m.lead)?.id ?? null;
    const animate = layoutOptions().animate !== false && shared(K.anim) !== false;
    const size = this.size ?? { width: 800, height: 500 };
    const onSelect = (id) => this.select(id, model);
    const onOpen = (id) => this.open(id, model);

    let body;
    try {
      if (this.view === "top") {
        body = topView(model, {
          width: size.width, theme: t, view: this.currentView(), animate, onSelect,
          onSelectView: (child) => this.selectView(child),
          onToggleView: () => this.toggleView(),
          onToggleAnimate: () => this.toggleAnimate(),
        });
      } else if (this.view === "panel") {
        body = panelView(model, { width: size.width, height: size.height, selected, theme: t, onSelect, onOpen });
      } else if (this.view === "git") {
        const projectDir = model.project?.dir ?? null;
        if (norm(projectDir) !== norm(this.gitDir)) {
          this.resetGitState(projectDir);
        }
        const commits = Array.isArray(model.git?.commits) ? model.git.commits : [];
        const hasSelected =
          this.selectedCommit === "__working__" ||
          (this.selectedCommit != null && commits.some((c) => c.hash === this.selectedCommit));
        const activeCommit = hasSelected ? this.selectedCommit : (commits[0]?.hash ?? null);
        if (!checking() && activeCommit && activeCommit !== "__working__" && projectDir && !this.commitDetails[activeCommit] && this.loadingCommit !== activeCommit) {
          this.loadCommitDetail(activeCommit, projectDir, cx);
        }
        body = gitView(model, {
          width: size.width,
          height: size.height,
          theme: t,
          selectedCommit: activeCommit,
          detail: activeCommit ? this.commitDetails[activeCommit] ?? null : null,
          loadingDetail: Boolean(activeCommit && this.loadingCommit === activeCommit),
          selectedFile: this.selectedWorkingFile,
          fileDiff: this.selectedWorkingFile ? this.workingFileDiffs[this.selectedWorkingFile] ?? null : null,
          loadingFile: Boolean(this.selectedWorkingFile && this.loadingWorkingFile === this.selectedWorkingFile),
          onSelectCommit: (hash, clickCx) => {
            this.selectedCommit = hash;
            if (hash !== "__working__") this.selectedWorkingFile = null;
            if (hash && hash !== "__working__" && model.project?.dir) {
              this.loadCommitDetail(hash, model.project.dir, clickCx);
            }
            clickCx.notify();
          },
          onSelectFile: (fileInfo, clickCx) => {
            this.selectedWorkingFile = fileInfo?.filePath ?? null;
            if (fileInfo?.filePath && model.project?.dir) {
              this.loadWorkingFileDiff(fileInfo, model.project.dir, clickCx);
            }
            clickCx.notify();
          },
          onRefresh: () => {
            this.commitDetails = {};
            this.workingFileDiffs = {};
            run("agent-hq.refresh");
          },
        });
      } else if (this.view === "ops") {
        const curDir = model.project?.dir ?? null;
        const projects = workspaceProjects();
        const selDir = this.opsProject ?? curDir ?? projects[0]?.dir ?? null;
        const isSameProj = Boolean(selDir && curDir && norm(selDir) === norm(curDir));
        const curFeed = shared(K.feed);
        const curFeedMatches = Boolean(curFeed && curDir && norm(curFeed.dir) === norm(curDir));
        const extFeed = !isSameProj && selDir ? this.opsExtFeeds[norm(selDir)] ?? null : null;
        if (!checking() && selDir && !isSameProj && !extFeed && this.opsLoadingExt !== norm(selDir)) {
          this.loadOpsProjectTimeline(selDir, cx);
        }
        const tlFeed = isSameProj ? (curFeedMatches ? curFeed : null) : extFeed;
        const tlRecords = Array.isArray(tlFeed?.timeline) ? tlFeed.timeline : [];
        const { from, to } = periodRange(this.opsPeriod, model.now);
        let tlData = null;
        if (tlFeed) {
          try {
            tlData = buildTimeline(tlRecords, { now: model.now, from, to, members: isSameProj ? model.members : [], roles: shared(K.roles) ?? FALLBACK_ROLES });
          } catch { tlData = { rows: [], parallel: [], tasks: [] }; }
        }
        const sharedUsage = shared(K.usage);
        const curUsage = sharedUsage && (!curDir || norm(sharedUsage.dir) === norm(curDir)) ? sharedUsage : null;
        let incData = [];
        try {
          incData = buildIncidents({
            model,
            terminals: terminals() ?? [],
            timeline: curFeedMatches && Array.isArray(curFeed.timeline) ? curFeed.timeline : [],
            usage: curUsage,
            history: curFeedMatches && Array.isArray(curFeed.ops_history) ? curFeed.ops_history : [],
            core: activeCoreLayout(),
            now: model.now,
          }) ?? [];
        } catch { incData = []; }
        const leadAddr = model.members.find((m) => m.lead)?.address ?? null;
        body = opsView(model, {
          width: size.width,
          height: size.height,
          theme: t,
          tab: this.opsTab,
          usage: curUsage,
          timeline: tlData,
          incidents: incData,
          period: this.opsPeriod,
          project: selDir,
          projects,
          selectedTask: this.opsSelectedTask,
          confirming: this.opsConfirming,
          busy: this.opsBusy,
          lastResult: this.opsLastResult,
          onSelectTab: (tabId, clickCx) => {
            this.opsTab = tabId;
            this.opsConfirming = null;
            clickCx.notify();
          },
          onSelectPeriod: (p, clickCx) => {
            this.opsPeriod = p;
            this.opsSelectedTask = null;
            clickCx.notify();
          },
          onSelectProject: (dir, clickCx) => {
            this.opsProject = curDir && norm(dir) === norm(curDir) ? null : dir;
            this.opsSelectedTask = null;
            if (dir && (!curDir || norm(dir) !== norm(curDir))) {
              this.loadOpsProjectTimeline(dir, clickCx);
            }
            clickCx.notify();
          },
          onSelectTask: (taskId, clickCx) => {
            this.opsSelectedTask = this.opsSelectedTask === taskId ? null : taskId;
            clickCx.notify();
          },
          onAction: (action, inc, clickCx) => this.runOpsAction(action, inc, curDir, leadAddr, clickCx),
          onOpen,
          onRefresh: (clickCx) => {
            this.opsExtFeeds = {};
            this.opsConfirming = null;
            if (selDir && !isSameProj) this.loadOpsProjectTimeline(selDir, clickCx);
            run("agent-hq.refresh");
            clickCx.notify();
          },
        });
      } else {
        setAgentOrder(model.members.filter((m) => m.address).map((m) => m.address));
        body = officeView(model, { width: size.width, height: size.height, selected, animate, theme: t, onSelect, onOpen });
      }
    } catch (e) {
      body = div().p(12).text_size(12).text_color(t.blocked).child(`Agent HQ 화면 오류(${this.view}): ${e?.message ?? e}`);
    }
    return div().id(`ahq-root-${this.view}`).size_full().overflow_hidden()
      .on_size_change((s, cx) => { this.size = s; cx.notify(); })
      .child(body);
  }
}
