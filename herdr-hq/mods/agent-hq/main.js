// Agent HQ: herdr-agent-team 관제실. 한 mod를 props.view(top·office·panel)로 나눠 쓰고,
// loader 복사본 하나만 .hc·git을 읽는다(feed.mjs). 나머지는 공유 상태와 Herdr 실시간 데이터로 그린다.
import { View, div } from "gpui-kit";
import { InputState } from "gpui-base";
import {
  terminals, agents, spaces, theme, shared, setShared, run, exec, appHome, readTextFile,
  watchFolder, window, checking, layoutOptions, nextCommand, layout, props, machines, panes, hc, setBadge,
} from "herdr";
import { buildModel, deliveriesOf } from "./model.js";
import { officeView } from "./office.js";
import { panelView } from "./panel.js";
import { topView } from "./top.js";
import { gitView } from "./git-view.js";
import { footerView } from "./limits-view.js";
import { settingsView } from "./settings.js";
import { setLang, tr } from "./i18n.js";

const K = { feed: "agent-hq.feed", roles: "agent-hq.roles", sel: "agent-hq.selected", totoName: "agent-hq.totoName", limits: "agent-hq.limits", lang: "agent-hq.lang" };
const FALLBACK_ROLES = {
  roles: [{ key: "pm", name: "PM", label: "PM · 총괄", color: "#F59E0B", prompt: ".hc/prompts/pm.md", zone: "pm", seat: true, match: { lead: true } }],
  fallback: { key: "guest", label: "게스트", agent: "기타", color: "#94A3B8", species: "sheep", zone: "lounge", seat: false },
};
const LIMITS_MS = 300000; // 한도는 CLI를 띄워 묻기 때문에 5분마다만 읽는다.
const POLL_MS = 30000; // git 변경처럼 감시로 잡히지 않는 것만 이 간격으로 다시 읽는다.
const norm = (p) => String(p ?? "").replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();

function findNode(node, id) {
  if (!node || typeof node !== "object") return null;
  if (node.id === id) return node;
  for (const c of node.children ?? []) { const f = findNode(c, id); if (f) return f; }
  return null;
}

// macOS Herdr는 터미널에 herdr.space 라벨을 붙이지 않는다: 없으면 agents()의 space로,
// 그것도 없으면(pane 없는 하위 에이전트) 부모 쪽으로 올라가며 찾은 space로 채운다.
function withSpaceLabels(all) {
  const byAddr = new Map(all.map((t) => [t.address, t]));
  const agentSpace = new Map((agents() ?? []).map((a) => [a.address, a.space]));
  const spaceOf = (t) => {
    for (let cur = t, hops = 0; cur && hops < 16; cur = byAddr.get(cur.parent), hops++) {
      const s = cur.labels?.["herdr.space"] ?? agentSpace.get(cur.address);
      if (s != null) return s;
      if (cur.parent == null || cur.parent === cur.address) break;
    }
    return null;
  };
  return all.map((t) => {
    if (t.labels?.["herdr.space"] != null) return t;
    const s = spaceOf(t);
    return s == null ? t : { ...t, labels: { ...(t.labels ?? {}), "herdr.space": s } };
  });
}

// tick()용 경량 조회: buildModel 전체를 돌리지 않고 model.js와 같은 규칙으로 활성 공간 리더의 cwd만 찾는다.
function activeProjectDir() {
  const active = (spaces() ?? []).find((s) => s.active) ?? null;
  const spaceId = active?.id ?? null;
  if (spaceId == null) return null;
  const all = withSpaceLabels(terminals() ?? []);
  const liveChildCount = new Map();
  for (const t of all) {
    if (t.state === "live" && t.parent != null && t.parent !== t.address) {
      liveChildCount.set(t.parent, (liveChildCount.get(t.parent) ?? 0) + 1);
    }
  }
  const lead = all
    .filter((t) => t.labels?.["herdr.space"] === spaceId && t.state === "live" && t.status)
    .sort((a, b) => (liveChildCount.get(b.address) ?? 0) - (liveChildCount.get(a.address) ?? 0) || (b.status_ms ?? 0) - (a.status_ms ?? 0))[0];
  return lead?.foreground?.cwd || lead?.cwd || null;
}

// 화면이 보는 모델: 터미널만으로 한 번 만들고, 같은 프로젝트의 feed가 있으면 그것까지 넣어 다시 만든다.
export function currentModel() {
  const named = (r) => ({ ...r, label: tr(r.label), agent: r.agent && tr(r.agent) });
  const saved = shared(K.roles) ?? FALLBACK_ROLES, roles = { roles: saved.roles.map(named), fallback: named(saved.fallback) };
  const all = withSpaceLabels(terminals() ?? []);
  const sp = spaces() ?? [];
  const active = sp.find((s) => s.active) ?? null;
  const input = { terminals: all, spaces: sp, activeSpace: active?.id ?? null, roles, now: Date.now(),
    // 상태가 바뀐 시각. 리더 선출은 원본 status_ms를 그대로 쓴다.
    since: new Map((agents() ?? []).filter((a) => a.since != null).map((a) => [a.address, a.since])) };
  let model = buildModel({ ...input, feed: null });
  const feed = shared(K.feed);
  if (feed && model.project && norm(feed.dir) === norm(model.project.dir)) model = buildModel({ ...input, feed });
  // feed 실패는 알림으로만(model.alerts에 이미 있다): 터미널 상태는 계속 보여 준다.
  if (!model.ok && model.members.length) model = { ...model, ok: true };
  const core = (machines() ?? []).find((m) => (m.name ?? null) === (active?.machine ?? null));
  if (core?.layout === "unavailable") model = { ...model, ok: false, error: tr`Herdr Core에 연결할 수 없습니다. 복구되면 자동으로 다시 그립니다(터미널·에이전트 세션은 그대로 유지).` };
  else if (core?.layout === "loading") model = { ...model, ok: false, error: tr`Herdr Core 연결을 기다리는 중` };
  else if (!model.members.some((m) => m.address) && model.ok) model = { ...model, members: [], error: tr`이 Workspace에는 아직 에이전트가 없습니다.` };   // 빈 자리만 있으면 비운다. 오류가 아니므로 ok 는 그대로 둔다
  return model;
}

// 화면에서 git을 직접 부르지 않는다: 저장소 설정에 적힌 프로그램이 실행될 수 있다(git-detail.mjs).
const gitDetail = (dir, kind, value) => exec("node", [`${appHome()}/mods/agent-hq/git-detail.mjs`, dir, kind, value], { timeout: 25000 });

function validRoles(r) {
  const ok = (x) => x && typeof x.key === "string" && typeof x.color === "string" && typeof x.zone === "string";
  return Array.isArray(r?.roles) && r.roles.every(ok) && ok(r.fallback);
}

// feed.mjs에 넘길 팀원의 앱과 프로세스 번호. 터미널 정보에 PID가 없으면 hc에 묻는다.
async function agentArgs() {
  const byAddr = new Map((terminals() ?? []).map((t) => [t.address, t]));
  const args = await Promise.all(currentModel().members.map(async (m) => {
    if (!m.address || m.state === "OFFLINE" || !["claude-code", "codex", "antigravity"].includes(m.app)) return [];
    let pid = byAddr.get(m.address)?.foreground?.pid;
    if (!pid) {
      try { pid = JSON.parse((await hc(["get", m.address, "--json"])).stdout).foreground?.pid; } catch {}
    }
    return Number.isInteger(pid) && pid > 0 ? ["--agent", `${m.address}:${m.app}:${pid}`] : [];
  }));
  return args.flat();
}

export default class AgentHq extends View {
  init(initial, cx) {
    const p = props() ?? initial ?? {}; // 레이아웃 block의 content.props
    this.view = p.view ?? "office";
    this.size = null;
    this.hot = false;
    this.landed = new Set(); // 받는 자리에 도착한(또는 날아가는 중인) 서류
    this.launching = false;
    this.ticks = 0;
    this.totoEditing = false;
    this.totoInput = null;
    this.panelMore = false; // 오른쪽 패널: 자세히 보기
    this.promptOpen = false;
    this.promptCache = {};
    this.loadingPrompt = null;
    this.promptDir = null;
    this.catalog = null; // 고를 수 있는 AI·모델(catalog.mjs)
    this.team = { saving: false, error: null, dir: null, editing: null, input: null, menu: null, applying: false, applied: null }; // 운영 설정 편집 상태
    try {
      const saved = cx?.window?.localStorage?.getItem(K.totoName);
      if (saved && typeof saved === "string" && saved.trim()) setShared(K.totoName, saved.trim());
    } catch {}
    try { setShared(K.lang, cx?.window?.localStorage?.getItem(K.lang) === "en" ? "en" : "ko"); } catch {}
    this.resetGitState(null);
    if (p.loader) {
      cx.spawn(async (cx) => { for (;;) { const c = await nextCommand(); if (c === "toggle") this.toggleView(); if (c === "refresh") this.dirty = true; if (c === "limits") this.loadLimits(cx); cx.notify(); } });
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
    cx.spawn(async () => {
      try {
        const text = await readTextFile(`${appHome()}/mods/agent-hq/roles.json`);
        const roles = JSON.parse(String(text ?? "").replace(/^﻿/, ""));
        if (!validRoles(roles)) throw new Error(tr`roles·fallback의 key·color·zone이 필요합니다`);
        setShared(K.roles, roles);
      } catch (e) {
        console.log(tr`agent-hq: roles.json 읽기 실패, 기본 역할 사용: ${e?.message ?? e}`);
        setShared(K.roles, FALLBACK_ROLES);
      }
    });
    cx.timer.every(1000, (cx) => this.tick(cx));
  }

  // 1초마다 값만 확인한다(다시 그리지 않음). 실제 읽기는 감시 신호나 30초 주기일 때 한 번에 하나만.
  tick(cx) {
    // Dock 배지: 모든 Workspace의 승인 대기 터미널 수(macOS만 표시된다). 창을 숨겼을 때 더 필요하므로 먼저 갱신한다.
    const waiting = (terminals() ?? []).filter((t) => t.state === "live" && t.status === "blocked").length;
    if (waiting !== this.badge) { this.badge = waiting; setBadge(waiting ? String(waiting) : null); }
    if (window()?.visible === false) return; // 숨긴 창: 감시 신호는 dirty로 남겨 두고 돌아오면 한 번 읽는다.
    if (Date.now() - (shared(K.limits)?.at ?? 0) > LIMITS_MS) this.loadLimits(cx);
    let dir = null;
    try { dir = activeProjectDir(); } catch { dir = null; }
    const now = Date.now();
    if (norm(dir) !== norm(this.dir)) { this.dir = dir; this.dirty = true; this.watch(cx, dir); }
    else if (dir && this.watchDir == null && now - (this.watchFailedAt ?? 0) > POLL_MS) this.watch(cx, dir);
    if (!dir || this.busy) return;
    if (this.dirty || now - this.last > POLL_MS) this.fetchFeed(cx, dir);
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
    cx.spawn(async () => {
      let feed;
      try {
        const r = await exec("node", [`${appHome()}/mods/agent-hq/feed.mjs`, dir, "--limit", "40", ...(await agentArgs())], { timeout: 30000 });
        try { feed = JSON.parse(r.stdout); } catch { feed = { ok: false, error: tr`작업 현황 출력을 해석하지 못했습니다(feed.mjs 종료 코드 ${r.code})` }; }
      } catch (e) {
        const msg = String(e?.message ?? e);
        feed = { ok: false, error: /time/i.test(msg) ? tr`작업 현황 읽기가 30초 안에 끝나지 않았습니다(git이 느릴 수 있음)` : tr`node를 실행하지 못해 작업 현황을 읽지 못했습니다: ${msg.slice(0, 100)}` };
      }
      this.busy = false;
      if (norm(dir) !== norm(this.dir)) { this.dirty = true; return; } // 읽는 사이 프로젝트가 바뀌었다: 버리고 새 프로젝트를 읽는다.
      // 내용이 같으면 공유 상태를 건드리지 않는다(모든 mod가 다시 그려지므로).
      const key = norm(dir) + JSON.stringify({ ...feed, generated_ms: 0 });
      if (key === this.lastKey) return;
      this.lastKey = key;
      setShared(K.feed, { ...feed, dir });
    });
  }

  currentView() {
    return findNode(layout(), "center")?.active ?? "office";
  }

  selectView(child) {
    run("layout.select", { stack: "center", child });
    if (child === "dev") this.showLead();
  }

  // 개발 화면은 항상 PM(리더) 세션을 보여 준다. 리더가 pane 없는 하위 터미널이면(공간의 셸에서 띄운 claude 등)
  // 한 번 탭을 만들어 주고(terminal.keep), 이미 pane이 있으면 그 pane에 초점을 둔다.
  showLead() {
    const lead = currentModel().members.find((m) => m.lead)?.address;
    if (!lead) return;
    // keep은 새 탭을 만들어 바로 보여 주지만 비동기라, 이어서 pane.focus를 보내면 "no such pane"이 된다.
    if ((panes() ?? []).some((p) => p.terminal === lead)) run("pane.focus", { terminal: lead });
    else run("terminal.keep", { terminal: lead });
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
        const r = await gitDetail(dir, "commit", hash);
        if (r.code !== 0) {
          result = { error: tr`커밋 상세를 읽지 못했습니다 (종료 코드 ${r.code}).` };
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
        result = { error: tr`git show 실행 실패: ${String(e?.message ?? e).slice(0, 120)}` };
      }
      if (norm(this.gitDir) !== reqDir) return; // 읽는 사이 프로젝트가 바뀌었다: 결과를 버린다.
      this.commitDetails[hash] = result;
      if (this.loadingCommit === hash) this.loadingCommit = null;
      cx.notify();
    });
  }

  loadWorkingFileDiff(fileInfo, dir, top, cx) {
    const filePath = fileInfo?.filePath;
    if (!filePath || !dir) return;
    if (this.loadingWorkingFile === filePath) return;
    const reqDir = norm(dir);
    this.loadingWorkingFile = filePath;
    cx.spawn(async (cx) => {
      let result;
      try {
        if (fileInfo.code === "??") {
          const base = String(top ?? dir).replace(/[\\/]+$/, "");
          const text = await readTextFile(`${base}/${filePath}`);
          if (text == null) {
            result = { error: tr`새 파일 내용을 읽을 수 없습니다(폴더이거나 바이너리일 수 있음).` };
          } else {
            const raw = String(text).split(/\r?\n/);
            result = {
              note: tr`새 파일 미리보기${raw.length > 120 ? tr` (앞 120줄 / 전체 ${raw.length}줄)` : tr` (${raw.length}줄)`}`,
              lines: raw.slice(0, 120).map((l) => `+ ${l}`),
            };
          }
        } else {
          const r = await gitDetail(dir, "file", filePath);
          if (r.code !== 0) {
            result = { error: tr`git diff 실행 실패 (종료 코드 ${r.code}).` };
          } else {
            const raw = String(r.stdout ?? "").split(/\r?\n/);
            const clean = raw.length === 1 && raw[0] === "" ? [] : raw;
            result = {
              note: clean.length > 120 ? tr`변경 내용 (앞 120줄 / 전체 ${clean.length}줄)` : null,
              lines: clean.slice(0, 120),
            };
          }
        }
      } catch (e) {
        result = { error: tr`변경 사항 읽기 실패: ${String(e?.message ?? e).slice(0, 120)}` };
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
    if (m?.address) run("terminal.peek", { terminal: m.address }); // 모든 봇 공통: 탭 위 팝업(닫기·탭으로 두기 버튼 포함)
  }

  getTotoName(cx) {
    const cur = shared(K.totoName);
    if (typeof cur === "string" && cur.trim()) return cur.trim();
    try {
      const saved = cx?.window?.localStorage?.getItem(K.totoName);
      if (typeof saved === "string" && saved.trim()) return saved.trim();
    } catch {}
    return tr`토토`;
  }

  openTotoEditor(cx) {
    if (this.totoEditing && this.totoInput) {
      try { this.totoInput.focus(); } catch {}
      return;
    }
    try {
      const cur = this.getTotoName(cx);
      const st = InputState.new({ placeholder: tr`봇 이름`, value: cur });
      st.on("submit", (_ev, subCx) => this.commitTotoName(subCx));
      this.totoInput = st;
      this.totoEditing = true;
      st.focus();
      cx.notify();
    } catch {
      this.totoEditing = false;
      this.totoInput = null;
    }
  }

  commitTotoName(cx) {
    let raw = "";
    try { raw = String(this.totoInput?.value() ?? ""); } catch {}
    const next = raw.replace(/\s+/g, " ").trim().slice(0, 20) || tr`토토`;
    setShared(K.totoName, next);
    try { cx?.window?.localStorage?.setItem(K.totoName, next); } catch {}
    this.closeTotoEditor(cx);
  }

  closeTotoEditor(cx) {
    const prev = this.totoInput;
    this.totoEditing = false;
    this.totoInput = null;
    if (prev) {
      try { prev.release(); } catch {}
    }
    cx.notify();
  }

  // 운영 설정 한 항목 저장. 검증과 쓰기는 설치된 team.mjs가 한다(프로젝트 폴더의 스크립트는 실행하지 않는다).
  setTeam(key, value, dir, cx) {
    if (!dir || this.team.saving) return;
    this.team.saving = true;
    this.team.error = null;
    this.team.dir = dir;
    cx.notify();
    cx.spawn(async (cx) => {
      let error = null;
      try {
        const r = await exec("node", [`${appHome()}/mods/agent-hq/team.mjs`, "set", key, String(value), "--root", dir], { timeout: 10000 });
        if (r.code !== 0) error = String(r.stderr ?? "").trim().slice(0, 300) || tr`저장 실패(종료 코드 ${r.code})`;
      } catch (e) {
        error = tr`저장하지 못했습니다: ${String(e?.message ?? e).slice(0, 120)}`;
      }
      this.team.saving = false;
      if (this.team.dir !== dir) { cx.notify(); return; } // 저장하는 동안 다른 프로젝트로 옮겼으면 결과를 새 화면에 섞지 않는다
      this.team.error = error;
      if (!error) {
        if (/\.(model|ai|label)$/.test(key) || value === "remove") this.closeModelEditor();
        run("agent-hq.refresh");
      }
      cx.notify();
    });
  }

  // 적용: 설정 파일만 커밋하고 바뀐 팀원만 새로 띄운다(apply.mjs → 프로젝트의 up --apply).
  applyTeam(dir, pm, cx) {
    if (!dir || this.team.applying || this.team.saving) return;
    Object.assign(this.team, { applying: true, applied: null, dir });
    cx.notify();
    cx.spawn(async (cx) => {
      let applied;
      try {
        const r = await exec("node", [`${appHome()}/mods/agent-hq/apply.mjs`, "--root", dir, ...(pm ? ["--pm", pm] : [])], { timeout: 360000 });
        const lines = (text) => String(text ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        applied = { dir, ok: r.code === 0, lines: [...lines(r.stdout), ...(r.code === 0 ? [] : lines(r.stderr))].slice(0, 12) };
      } catch (e) {
        applied = { dir, ok: false, lines: [tr`적용하지 못했습니다: ${String(e?.message ?? e).slice(0, 160)}`] };
      }
      Object.assign(this.team, { applying: false, applied });
      run("agent-hq.refresh");
      cx.notify();
    });
  }

  // loader 복사본만 부른다. 결과는 왼쪽 하단 줄과 설정 화면이 함께 쓴다.
  loadLimits(cx) {
    const old = shared(K.limits) ?? {};
    if (old.loading) return;
    setShared(K.limits, { ...old, at: Date.now(), loading: true });
    cx.spawn(async () => {
      let next;
      try {
        const r = await exec("node", [`${appHome()}/mods/agent-hq/limits.mjs`], { timeout: 25000 });
        next = { data: JSON.parse(r.stdout), error: null };
      } catch (e) {
        next = { data: old.data ?? null, error: tr`한도를 읽지 못했습니다: ${String(e?.message ?? e).slice(0, 120)}` };
      }
      setShared(K.limits, { ...next, at: Date.now(), loading: false });
    });
  }

  loadCatalog(cx) {
    this.catalog = {};
    cx.spawn(async (cx) => {
      try {
        const r = await exec("node", [`${appHome()}/mods/agent-hq/catalog.mjs`], { timeout: 20000 });
        if (r.code !== 0) throw new Error(String(r.stderr ?? "").trim().slice(0, 200) || tr`종료 코드 ${r.code}`);
        this.catalog = JSON.parse(r.stdout);
      } catch (e) {
        this.catalog = { error: tr`AI·모델 목록을 읽지 못했습니다: ${String(e?.message ?? e).slice(0, 200)}` };
      }
      cx.notify();
    });
  }

  // key: "<역할>.model" 또는 "<역할>.label"
  openModelEditor(key, current, dir, cx) {
    this.closeModelEditor();
    const input = InputState.new({ placeholder: key.endsWith(".label") ? tr`역할 이름 (비우면 기본 이름)` : tr`모델 ID (비우면 CLI 기본값)`, value: current ?? "" });
    input.on("submit", (_ev, subCx) => this.saveModel(dir, subCx));
    Object.assign(this.team, { editing: key, input, error: null, dir });
    input.focus();
    cx.notify();
  }

  saveModel(dir, cx) {
    const { editing, input } = this.team;
    if (editing && input) this.setTeam(`roles.${editing}`, String(input.value() ?? "").trim() || "default", dir, cx);
  }

  closeModelEditor() {
    const { input } = this.team;
    Object.assign(this.team, { editing: null, input: null, error: null });
    try { input?.release(); } catch {}
  }

  loadPromptText(relPath, projectDir, cx, force = false) {
    if (!relPath || !projectDir) return;
    if (norm(this.promptDir) !== norm(projectDir)) {
      this.promptDir = projectDir;
      this.promptCache = {};
      this.loadingPrompt = null;
    }
    if (!force && (this.promptCache[relPath] || this.loadingPrompt === relPath)) return;
    this.loadingPrompt = relPath;
    const reqDir = norm(projectDir);
    const cleanRel = String(relPath).replace(/^\/+/, "");
    const sep = projectDir.includes("\\") ? "\\" : "/";
    const fullPath = projectDir.replace(/[/\\]+$/, "") + sep + cleanRel.replace(/\//g, sep);
    cx.spawn(async (cx) => {
      let entry;
      try {
        const raw = await readTextFile(fullPath);
        const text = String(raw ?? "").replace(/^\uFEFF/, "").trim();
        const lines = text ? text.split(/\r?\n/) : [];
        entry = { ok: true, lines, lineCount: lines.length, charCount: text.length };
      } catch (e) {
        entry = { ok: false, error: tr`프롬프트 파일을 읽지 못했습니다 (${relPath}): ${String(e?.message ?? e).slice(0, 100)}` };
      }
      if (norm(this.promptDir) !== reqDir) return;
      this.promptCache[relPath] = entry;
      if (this.loadingPrompt === relPath) this.loadingPrompt = null;
      cx.notify();
    });
  }

  render(cx) {
    const t = theme();
    const lang = shared(K.lang) ?? "ko";
    setLang(lang);
    let model;
    try { model = currentModel(); } catch (e) {
      return div().id(`ahq-${this.view}-err`).size_full().p(12).text_size(12).text_color(t.blocked).child(tr`Agent HQ 모델 오류: ${e?.message ?? e}`);
    }
    this.hot = model.links.length > 0 || model.members.some((m) => m.state === "COMMUNICATING");
    const selected = shared(K.sel) ?? model.members.find((m) => m.lead)?.id ?? null;
    const animate = layoutOptions().animate !== false;
    const size = this.size ?? { width: 800, height: 500 };
    const onSelect = (id) => this.select(id, model);
    const onOpen = (id) => this.open(id, model);

    let body;
    try {
      if (this.view === "top") {
        body = topView(model, {
          width: size.width, theme: t, view: this.currentView(), onSelect,
          onSelectView: (child) => this.selectView(child),
          onToggleView: () => this.toggleView(),
        });
      } else if (this.view === "panel") {
        const projectDir = model.project?.dir ?? null;
        if (norm(projectDir) !== norm(this.promptDir)) {
          this.promptDir = projectDir;
          this.promptCache = {};
          this.loadingPrompt = null;
        }
        const activeMember =
          (selected ? model.members.find((m) => m.id === selected || m.address === selected) : null) ??
          model.members.find((m) => m.lead) ??
          model.members[0] ??
          null;
        const promptPath = activeMember?.role?.prompt ?? null;
        if (!checking() && this.panelMore && this.promptOpen && promptPath && projectDir && !this.promptCache[promptPath] && this.loadingPrompt !== promptPath) {
          this.loadPromptText(promptPath, projectDir, cx);
        }
        body = panelView(model, {
          width: size.width,
          height: size.height,
          selected,
          theme: t,
          onSelect,
          onOpen,
          more: this.panelMore,
          onToggleMore: (clickCx) => { this.panelMore = !this.panelMore; clickCx.notify(); },
          promptOpen: this.promptOpen,
          promptDetail: promptPath ? this.promptCache[promptPath] ?? null : null,
          loadingPrompt: Boolean(promptPath && this.loadingPrompt === promptPath),
          onTogglePrompt: (relPath, clickCx) => {
            this.promptOpen = !this.promptOpen;
            if (this.promptOpen && relPath && model.project?.dir) {
              this.loadPromptText(relPath, model.project.dir, clickCx);
            }
            clickCx.notify();
          },
          onReloadPrompt: (relPath, clickCx) => {
            if (relPath && model.project?.dir) {
              this.loadPromptText(relPath, model.project.dir, clickCx, true);
            }
            clickCx.notify();
          },
        });
      } else if (this.view === "footer") {
        body = footerView(shared(K.limits), { theme: t, onOpen: () => this.selectView("settings") });
      } else if (this.view === "settings") {
        const projectDir = model.project?.dir ?? null;
        // 다른 프로젝트로 옮기면 편집을 닫는다: 앞 프로젝트에 쓰려던 값이 새 프로젝트에 저장되지 않게.
        if (this.team.dir && norm(this.team.dir) !== norm(projectDir)) {
          this.closeModelEditor();
          this.team.dir = null;
        }
        if (!checking() && !this.catalog && this.currentView() === "settings") this.loadCatalog(cx);
        body = settingsView(model, {
          theme: t,
          lang,
          onLang: (next, clickCx) => {
            setShared(K.lang, next);
            try { clickCx?.window?.localStorage?.setItem(K.lang, next); } catch {}
            clickCx.notify();
          },
          catalog: this.catalog,
          edit: this.team,
          limits: shared(K.limits),
          onMenu: (id, clickCx) => { this.team.menu = id; clickCx.notify(); },
          onApply: (clickCx) => this.applyTeam(projectDir, model.members.find((m) => m.lead)?.address ?? null, clickCx),
          onRefreshLimits: () => run("agent-hq.limits"),
          onSet: (key, value, clickCx) => this.setTeam(key, value, projectDir, clickCx),
          onEditModel: (key, current, clickCx) => this.openModelEditor(key, current, projectDir, clickCx),
          onSaveModel: (clickCx) => this.saveModel(projectDir, clickCx),
          onCancelModel: (clickCx) => { this.closeModelEditor(); clickCx.notify(); },
          onRetry: (clickCx) => this.loadCatalog(clickCx),
        });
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
              this.loadWorkingFileDiff(fileInfo, model.project.dir, model.git?.toplevel, clickCx); // 파일 경로는 저장소 맨 위 폴더 기준이다
            }
            clickCx.notify();
          },
          onRefresh: () => {
            this.commitDetails = {};
            this.workingFileDiffs = {};
            run("agent-hq.refresh");
          },
        });
      } else {
        // 크기를 알기 전에 그리면 출발 자리가 틀리므로 그때는 서류를 뺀다.
        const deliveries = this.size ? deliveriesOf(model.links) : [];
        if (animate && !this.launching && deliveries.some((d) => !this.landed.has(d.key))) {
          cx.timer.after(80, (cx) => { this.launching = false; for (const d of deliveries) this.landed.add(d.key); cx.notify(); }); // 보낸 자리에 한 번 그린 뒤 받는 자리로 옮긴다.
          this.launching = true;
        }
        body = officeView(model, {
          deliveries,
          landed: this.landed,
          width: size.width,
          height: size.height,
          selected,
          animate,
          theme: t,
          onSelect,
          onOpen,
          totoName: this.getTotoName(cx),
          totoEditing: this.totoEditing,
          totoInput: this.totoInput,
          onEditToto: (clickCx) => this.openTotoEditor(clickCx),
          onSaveToto: (clickCx) => this.commitTotoName(clickCx),
          onCancelToto: (clickCx) => this.closeTotoEditor(clickCx),
        });
      }
    } catch (e) {
      body = div().p(12).text_size(12).text_color(t.blocked).child(tr`Agent HQ 화면 오류(${this.view}): ${e?.message ?? e}`);
    }
    return div().id(`ahq-root-${this.view}`).size_full().overflow_hidden()
      .on_size_change((s, cx) => { this.size = s; cx.notify(); })
      .child(body);
  }
}
