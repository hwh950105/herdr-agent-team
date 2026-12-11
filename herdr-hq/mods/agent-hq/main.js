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

const K = { feed: "agent-hq.feed", roles: "agent-hq.roles", sel: "agent-hq.selected", anim: "agent-hq.animate" };
const FALLBACK_ROLES = {
  roles: [{ key: "pm", label: "PM · 총괄", agent: "Claude Code", color: "#F59E0B", species: "crab", zone: "pm", seat: true, match: { lead: true } }],
  fallback: { key: "guest", label: "게스트", agent: "기타", color: "#94A3B8", species: "sheep", zone: "lounge", seat: false },
};
const POLL_MS = 30000; // git 변경처럼 감시로 잡히지 않는 것만 이 간격으로 다시 읽는다.
const norm = (p) => String(p ?? "").replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();

function findNode(node, id) {
  if (!node || typeof node !== "object") return null;
  if (node.id === id) return node;
  for (const c of node.children ?? []) { const f = findNode(c, id); if (f) return f; }
  return null;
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
    if (p.loader) {
      cx.spawn(async (cx) => { for (;;) { const c = await nextCommand(); if (c === "toggle") this.toggleView(); if (c === "refresh") this.dirty = true; if (c === "animate") this.toggleAnimate(); cx.notify(); } });
      if (!checking()) this.startLoader(cx);
    }
    // 시간이 지나면 바뀌는 상태(소통 중 20초, 연결선 60초, 완료 10분)만 다시 그린다. 움직임은 .loop()가 맡는다.
    cx.timer.every(5000, (cx) => {
      if (window()?.visible === false) return;
      this.ticks++;
      if (this.hot || this.ticks % 6 === 0) cx.notify();
    });
  }

  startLoader(cx) {
    this.dir = null; this.busy = false; this.dirty = true; this.last = 0; this.lastKey = null; this.watchDir = null;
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

  // 1초마다 값만 확인한다(다시 그리지 않음). 실제 읽기는 감시 신호나 30초 주기일 때 한 번에 하나만.
  tick(cx) {
    if (window()?.visible === false) return; // 숨긴 창: 감시 신호는 dirty로 남겨 두고 돌아오면 한 번 읽는다.
    let dir = null;
    try { dir = currentModel().project?.dir ?? null; } catch { dir = null; }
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
      if (key === this.lastKey) return;
      this.lastKey = key;
      setShared(K.feed, { ...feed, dir });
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

  toggleView() {
    run("layout.select", { stack: "center", child: this.currentView() === "office" ? "dev" : "office" });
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
          onToggleView: () => this.toggleView(),
          onToggleAnimate: () => this.toggleAnimate(),
        });
      } else if (this.view === "panel") {
        body = panelView(model, { width: size.width, height: size.height, selected, theme: t, onSelect, onOpen });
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
