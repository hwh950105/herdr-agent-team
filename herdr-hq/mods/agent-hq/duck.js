// Agent HQ pixel mascots — unified 200x200 pixel-art proportions modeled after the iconic Claude crab,
// customized per agent company (Anthropic Claude, OpenAI Codex, Google Antigravity, OpenCode, Hermes, Oh My Pi, Guest).
// Herdr draws SVG still, so every motion here is a native .loop():
// no timers, no re-renders, and it only runs while the mascot is on screen.
//
// Units are the canvas's, with the origin at the body group. The canvas always
// leaves room on the left for the desk props, so swapping moods never moves the body.
//
//   working  ("stab")    – typing on a laptop, company logo glowing on the lid
//   blocked  ("angry")   – waving an arm, a "!" blinking: needs you
//   waiting  ("scowl")   – same, urgent: "!!" blinking faster, arm waving harder
//   done     ("happy")   – arms up, hopping, sparkles
//   idle     ("content") – coffee break, eyes closed, steam rising
// Everyone wears a company badge on a lanyard.

import { div } from "gpui-kit";

const AMBER = "#F2C94C";
const MUG = "#F4E9DC";
const STEAM = "#FFFFFF";
const BADGE_TOP = "#8C4A33";

// Google 4-color brand palette for Antigravity
const G_RED = "#EA4335";
const G_YELLOW = "#FBBC04";
const G_GREEN = "#34A853";
const G_BLUE = "#4285F4";

// One species per agent company/program — all share the same 200x200 pixel silhouette, outline, shading,
// expressive eyes, blush, and company badge so the whole team feels like one cohesive cast.
const SPECIES = {
  herald: { body: "#2F3346", shade: "#22263A", eye: "#F5F1E6", badge: "#E8B04A", badgeTop: "#8A621A", wings: true },
  crab: { body: "#D97757", shade: "#B5593B", eye: "#2A1A14", badge: "#F4E9DC", badgeTop: BADGE_TOP },
  bot: { body: "#10A37F", shade: "#0B7A5E", eye: "#E2F8FF", badge: "#F4E9DC", badgeTop: "#0F172A", bot: true, screen: "#131C2E", legs: [68, 152], legW: 30 },
  penguin: { body: "#35425E", shade: "#262F44", eye: "#1B2130", badge: "#F2A33A", badgeTop: "#1B2130", round: true },
  arch: { body: "#4285F4", shade: "#2B62C2", eye: "#1A1D2E", badge: "#F4E9DC", badgeTop: "#1E3A8A", arch: true, legs: [68, 152], legW: 30 },
  pi: { body: "#9B4DFF", shade: "#ED4ABF", eye: "#5AD8E6", badge: "#5AD8E6", badgeTop: "#4C1D95", face: "#0F0A14" },
  sheep: { body: "#F1E7D3", shade: "#4A3B33", eye: "#FFFFFF", badge: "#E8744F", badgeTop: "#4A3B33", face: "#4A3B33" },
};

const AGENTS = [
  { match: (k) => k.includes("hermes"), species: "herald", role: "Chief of Staff" },
  { match: (k) => k.includes("claude"), species: "crab", role: "Staff Engineer" },
  { match: (k) => k.includes("codex"), species: "bot", role: "Code Reviewer" },
  { match: (k) => k.includes("opencode"), species: "penguin", role: "Platform Engineer" },
  { match: (k) => k.includes("antigravity") || k === "agy", species: "arch", role: "Systems Architect" },
  { match: (k) => k === "omp" || k.includes("oh my pi"), species: "pi", role: "Pi Engineer" },
];
export function agentOf(key) {
  const k = String(key ?? "").toLowerCase();
  return AGENTS.find((a) => a.match(k)) ?? null;
}
export const speciesOf = (key) => agentOf(key)?.species ?? "sheep";

// Hermes: a gold helmet across the top of the head and a white wing on each side of it, flapping.
const GOLD = "#E8B04A", GOLD_DARK = "#B8862E", FEATHER = "#F5F1E6", FEATHER_SHADE = "#C9C3B4";
function heraldHelmet(rect, motion, px, { cheer, typing, urging, fast = (ms) => ms }) {
  const wing = (side) => {
    const x = (v, w) => (side < 0 ? v : 250 - v - w);
    return div().absolute().left(0).top(0).w(px(1)).h(px(1))
      .child(rect(x(0, 25), 2, 25, 10, FEATHER))
      .child(rect(x(5, 20), 12, 20, 10, FEATHER))
      .child(rect(x(11, 14), 22, 14, 8, FEATHER_SHADE));
  };
  const period = cheer || urging ? 240 : typing ? fast(520) : 1100;
  const flap = (el) => motion(el, "top", { from: px(0), to: px(-5), period, easing: "ease-in-out" });
  return [
    rect(21, 0, 208, 28, "#0B102055"),
    rect(25, 0, 200, 24, GOLD),
    rect(25, 24, 200, 6, GOLD_DARK),
    rect(115, 0, 20, 24, "#F4CB6E"),
    rect(40, 4, 52, 4, "#FFF3C4AA"),
    flap(wing(-1)),
    flap(wing(1)),
  ];
}

// Anthropic / Claude pixel sparkle emblem (chest left)
function claudeSpark(rect) {
  return [
    rect(66, 118, 84, 48, "#ffffff1a"),
    rect(93, 127, 6, 30, "#FFF4EADD"),
    rect(81, 139, 30, 6, "#FFF4EADD"),
    rect(85, 131, 6, 6, "#FFF4EA99"),
    rect(101, 131, 6, 6, "#FFF4EA99"),
    rect(85, 147, 6, 6, "#FFF4EA99"),
    rect(101, 147, 6, 6, "#FFF4EA99"),
    rect(93, 139, 6, 6, "#FFFFFF"),
  ];
}

// OpenAI / Codex pixel hexagon-knot emblem + mini terminal cursor (chest left)
function openaiEmblem(rect, motion) {
  return [
    rect(66, 118, 56, 48, "#0F172A44"),
    // Hexagonal blossom knot
    rect(82, 122, 24, 5, "#FFFFFFEE"),
    rect(82, 157, 24, 5, "#FFFFFFEE"),
    rect(72, 127, 10, 8, "#FFFFFFDD"),
    rect(106, 127, 10, 8, "#FFFFFFDD"),
    rect(72, 149, 10, 8, "#FFFFFFDD"),
    rect(106, 149, 10, 8, "#FFFFFFDD"),
    rect(68, 134, 6, 16, "#FFFFFFEE"),
    rect(114, 134, 6, 16, "#FFFFFFEE"),
    // Inner woven bars + center hollow
    rect(82, 133, 24, 4, "#FFFFFF99"),
    rect(82, 147, 24, 4, "#FFFFFF99"),
    rect(90, 137, 8, 10, "#0F172A77"),
    // Tiny terminal prompt indicator beneath the emblem
    rect(72, 169, 12, 4, "#A7F3D0"),
    motion(rect(88, 169, 10, 4, "#FFFFFF"), "opacity", { from: 0.2, to: 1, period: 700, easing: "linear" }),
  ];
}

// Google / Antigravity 4-color arch crown, Gemini 4-point star on forehead, and chest A-arch badge
function googleArchDetails(rect, motion) {
  const star = motion(
    div().absolute().left(0).top(0).w(1).h(1)
      .child(rect(123, 13, 4, 18, "#FFFFFFEE"))
      .child(rect(116, 20, 18, 4, "#FFFFFFEE"))
      .child(rect(120, 17, 10, 10, "#BAE6FDAA"))
      .child(rect(123, 20, 4, 4, "#FFFFFF")),
    "opacity",
    { from: 0.72, to: 1, period: 1600, easing: "ease-in-out" },
  );
  return [
    // Google 4-color arch crown sitting neatly on top of the 200x200 head
    rect(46, -14, 158, 18, "#0B102055"),
    rect(50, -10, 38, 12, G_RED),
    rect(88, -12, 37, 14, G_YELLOW),
    rect(125, -12, 37, 14, G_GREEN),
    rect(162, -10, 38, 12, G_BLUE),
    rect(54, -8, 142, 3, "#ffffff44"),
    // Gemini 4-point sparkle between the crown and eyes
    star,
    // Crisp white chest patch with the 4-color Antigravity arch ("A") mark
    rect(64, 118, 56, 48, "#FFFFFFE8"),
    rect(64, 118, 56, 3, "#0B10201A"),
    rect(64, 163, 56, 3, "#0B102022"),
    rect(86, 125, 12, 5, G_RED),
    rect(80, 130, 24, 5, G_YELLOW),
    rect(74, 135, 36, 5, G_GREEN),
    rect(72, 140, 12, 18, G_BLUE),
    rect(100, 140, 12, 18, G_BLUE),
    rect(80, 140, 24, 5, G_BLUE),
  ];
}

// Company logo shown on the back of the laptop lid while typing
function laptopLogo(rect, { isCrab, isBot, isArch }, SILVER) {
  if (isArch) {
    // Google / Antigravity 4-color arch
    return div().absolute().left(0).top(0).w(1).h(1)
      .child(rect(120, 130, 12, 4, G_RED))
      .child(rect(116, 134, 20, 4, G_YELLOW))
      .child(rect(112, 138, 28, 4, G_GREEN))
      .child(rect(110, 142, 10, 12, G_BLUE))
      .child(rect(132, 142, 10, 12, G_BLUE))
      .child(rect(114, 142, 24, 4, G_BLUE));
  }
  if (isBot) {
    // OpenAI hexagon knot
    return div().absolute().left(0).top(0).w(1).h(1)
      .child(rect(118, 129, 16, 4, "#ffffff"))
      .child(rect(118, 151, 16, 4, "#ffffff"))
      .child(rect(112, 133, 6, 18, "#ffffff"))
      .child(rect(134, 133, 6, 18, "#ffffff"))
      .child(rect(118, 137, 16, 4, "#ffffffbb"))
      .child(rect(118, 143, 16, 4, "#ffffffbb"))
      .child(rect(123, 139, 6, 6, SILVER));
  }
  if (isCrab) {
    // Anthropic / Claude sparkle
    return div().absolute().left(0).top(0).w(1).h(1)
      .child(rect(123, 128, 6, 28, "#ffffff"))
      .child(rect(112, 139, 28, 6, "#ffffff"))
      .child(rect(116, 132, 6, 6, "#ffffffcc"))
      .child(rect(130, 132, 6, 6, "#ffffffcc"))
      .child(rect(116, 146, 6, 6, "#ffffffcc"))
      .child(rect(130, 146, 6, 6, "#ffffffcc"));
  }
  // Classic apple for other agents
  return div().absolute().left(0).top(0).w(1).h(1)
    .child(rect(126, 128, 6, 4, "#ffffff")).child(rect(114, 134, 24, 4, "#ffffff")).child(rect(110, 138, 32, 12, "#ffffff"))
    .child(rect(114, 150, 24, 6, "#ffffff")).child(rect(138, 138, 6, 6, SILVER));
}

const PENGUIN_FEET = [[62, 204, 44, 16, "#F5A623"], [144, 204, 44, 16, "#F5A623"]];

const ROOM = 118; // desk props reach left of the body group
const WIDTH = ROOM + 250;
const HEIGHT = 240;
const BOB = { period: 1200, easing: "ease-out" };

export const BLOCKED_SCOWL = 60 * 1000;
export const IDLE_SNOOZE = 120 * 1000;
export const IDLE_URGE = 300 * 1000;

export function mood(status, waited = 0) {
  if (status === "working") return "stab";
  if (status === "blocked") return waited < BLOCKED_SCOWL ? "angry" : "scowl";
  if (status === "done") return "happy";
  if (status === "idle") {
    if (waited >= IDLE_URGE) return "urge";
    if (waited >= IDLE_SNOOZE) return "snooze";
  }
  return "content";
}

export const duckWidth = (height) => Math.round((height * WIDTH) / HEIGHT);
// Where the body's middle sits across the canvas (0..1): other figures centre here.
export const DUCK_CENTER = (ROOM + 125) / WIDTH;

// The moods a figure set can pick, in the order the editor shows them.
export const MOODS = [
  { id: "stab", label: "Typing" },
  { id: "angry", label: "Waving" },
  { id: "scowl", label: "Waving, urgent" },
  { id: "happy", label: "Celebrating" },
  { id: "content", label: "Coffee break" },
  { id: "snooze", label: "Snoozing" },
  { id: "urge", label: "Urge / Wake up" },
];

export function duck(status, height, waited = 0) {
  return duckMood(mood(status, waited), height);
}

// One mood; `still` draws it without any motion.
// `pace` (1 to 2) speeds the typing up when more is going on at the desk (sub-agents, shell jobs).
export function duckMood(m, height, { still = false, species = "crab", pace = 1, colors = null } = {}) {
  const fast = (ms) => Math.round(ms / Math.max(1, Math.min(2, pace)));
  // agent-hq: colors ({body, shade}) tints a figure in its role color.
  const sp = { ...(SPECIES[species] ?? SPECIES.crab), ...(colors ?? {}) };
  const BODY = sp.body, SHADE = sp.shade, EYE = sp.eye, BADGE = sp.badge;
  const badgeTop = sp.badgeTop ?? BADGE_TOP;
  const s = height / HEIGHT;
  const motion = (el, prop, policy) => (still ? el : el.loop(prop, policy));
  const px = (v) => v * s;
  const rect = (x, y, w, h, color) => div().absolute().left(px(x)).top(px(y)).w(px(w)).h(px(h)).bg(color);

  const typing = m === "stab";
  const waving = m === "angry" || m === "scowl";
  const urgent = m === "scowl";
  const cheer = m === "happy";
  const rest = m === "content" || m === "snooze" || m === "urge";
  const snoozing = m === "snooze";
  const urging = m === "urge";

  const isBot = Boolean(sp.bot);
  const isArch = Boolean(sp.arch);
  const isPenguin = Boolean(sp.round);
  const isCrab = species === "crab" || (!isBot && !isArch && !isPenguin && !sp.face && !sp.wings);
  const isSheep = species === "sheep";
  const isPi = species === "pi";
  const WH = "#ffffff";
  const OUTLINE = "#0B102055";
  const BLUSH = isBot ? "#6EE7B799" : sp.face ? "#FF8FA3AA" : "#FF7A9599";

  // Unified expressive eyes across all species: open glossy pixels with highlights & blush,
  // happy arches when cheering, closed lines when resting, wide eyes + sweat drop when urging.
  const archEye = (x, y) => [rect(x, y + 5, 10, 15, EYE), rect(x + 25, y + 5, 10, 15, EYE), rect(x + 5, y, 25, 10, EYE)];
  const cheekEls = isBot
    ? [rect(50, 76, 14, 7, BLUSH), rect(186, 76, 14, 7, BLUSH)]
    : sp.face
      ? [rect(70, 82, 16, 8, BLUSH), rect(154, 82, 16, 8, BLUSH)]
      : [rect(36, 76, 18, 10, BLUSH), rect(196, 76, 18, 10, BLUSH)];

  const eyes = [
    ...(cheer
      ? [...archEye(48, 52), ...archEye(157, 52)]
      : urging
        ? [
            rect(52, 38, 26, 34, EYE), rect(152, 38, 26, 34, EYE),
            rect(56, 42, 10, 12, WH), rect(156, 42, 10, 12, WH),
            rect(194, 28, 10, 14, "#89dceb"), rect(196, 22, 6, 6, "#89dceb"),
          ]
        : rest
          ? [rect(52, 66, 36, 8, EYE), rect(152, 66, 36, 8, EYE)]
          : isBot
            ? [
                // Crisp glowing LED eyes inside the visor, matching the same cute proportions
                rect(58, 42, 22, 28, EYE), rect(170, 42, 22, 28, EYE),
                rect(62, 46, 8, 8, WH), rect(174, 46, 8, 8, WH),
                rect(70, 60, 5, 5, "#7DD3FC"), rect(182, 60, 5, 5, "#7DD3FC"),
              ]
            : [
                rect(55, 42, 22, 30, EYE), rect(163, 42, 22, 30, EYE),
                rect(59, 46, 8, 8, WH), rect(167, 46, 8, 8, WH),
                rect(69, 62, 4, 4, "#ffffffaa"), rect(177, 62, 4, 4, "#ffffffaa"),
              ]),
    ...cheekEls,
    ...(isPenguin
      ? [
          rect(112, 74, 26, 10, "#F5A623"),
          rect(116, 76, 12, 3, "#FDE68ACC"),
          rect(116, 84, 18, 6, "#E0861C"),
        ]
      : []),
  ];

  // Arms / Claws: unified coordinates (0, 225, width 25) with subtle species-specific styling.
  const LX = 0, RX = 225, CW = 25;
  const makeArm = (x, y, h, side) => {
    if (isCrab) {
      // Claude crab pincers: notched V-claw + subtle highlight
      return div().absolute().left(px(x)).top(px(y)).w(px(CW + 4)).h(px(h))
        .child(rect(0, 10, CW, h - 10, SHADE))
        .child(rect(side < 0 ? 0 : 4, 0, 10, 14, BODY))
        .child(rect(side < 0 ? 14 : 16, 0, 9, 14, BODY))
        .child(rect(side < 0 ? 4 : 16, 16, 6, 8, "#ffffff33"));
    }
    if (isBot) {
      // OpenAI mechanical arm: dark shoulder joint + sleek limb + bright trim
      return div().absolute().left(px(x)).top(px(y)).w(px(CW)).h(px(h))
        .child(rect(0, 0, CW, h, SHADE))
        .child(rect(0, 0, CW, 8, "#0F172A99"))
        .child(rect(side < 0 ? 4 : 15, 12, 6, Math.max(8, h - 22), "#ffffff33"));
    }
    if (isArch) {
      // Google Antigravity floating sleeve arm with clean white cuff highlight
      return div().absolute().left(px(x)).top(px(y)).w(px(CW)).h(px(h))
        .child(rect(0, 0, CW, h, SHADE))
        .child(rect(0, 4, CW, 5, "#ffffff44"))
        .child(rect(0, Math.max(10, h - 10), CW, 6, "#ffffff33"));
    }
    return rect(x, y, CW, h, SHADE);
  };

  let leftArm = makeArm(LX, 122, 40, -1);
  let rightArm = makeArm(RX, 122, 40, 1);
  if (typing) {
    leftArm = motion(makeArm(LX, 122, 40, -1), "top", { from: px(122), to: px(110), period: fast(240), easing: "ease-in-out" });
    rightArm = motion(makeArm(RX, 122, 40, 1), "top", { from: px(110), to: px(122), period: fast(240), easing: "ease-in-out" });
  } else if (waving) {
    rightArm = motion(makeArm(RX, 55, 85, 1), "top", { from: px(48), to: px(66), period: urgent ? 260 : 480, easing: "ease-in-out" });
  } else if (cheer) {
    leftArm = motion(makeArm(LX, 60, 80, -1), "top", { from: px(50), to: px(70), period: 300, easing: "ease-in-out" });
    rightArm = motion(makeArm(RX, 60, 80, 1), "top", { from: px(70), to: px(50), period: 300, easing: "ease-in-out" });
  } else if (urging) {
    leftArm = motion(makeArm(LX, 120, 40, -1), "top", { from: px(120), to: px(112), period: 180, easing: "ease-in-out" });
    rightArm = motion(makeArm(RX, 112, 40, 1), "top", { from: px(112), to: px(120), period: 180, easing: "ease-in-out" });
  }

  // Desk props in the room on the left.
  let props = null;
  if (typing) {
    // Sitting behind a laptop: silver lid with the agent company's glowing logo.
    const SILVER = "#c9ced6", EDGE = "#a7adb8", DECK = "#aeb4c0";
    const glow = motion(rect(40, 56, 170, 44, "#8fd0ff"), "opacity", { from: 0.06, to: 0.2, period: fast(900), easing: "ease-in-out" });
    const lid = laptopLogo(rect, { isCrab, isBot, isArch }, SILVER);
    const logoGlow = motion(lid, "opacity", { from: 0.55, to: 1, period: 1400, easing: "ease-in-out" });
    props = div().absolute().left(0).top(0).w(px(1)).h(px(1))
      .child(glow)
      .child(rect(36, 100, 178, 88, SILVER)).child(rect(36, 100, 178, 4, "#e6e9ee")).child(rect(36, 184, 178, 4, EDGE))
      .child(rect(36, 104, 4, 80, "#d9dde3")).child(rect(210, 104, 4, 80, EDGE))
      .child(logoGlow)
      .child(rect(22, 188, 206, 10, DECK)).child(rect(22, 198, 206, 4, "#8d93a0"));
  } else if (waving) {
    const bar = (x) => [rect(x, 6, 16, 52, AMBER), rect(x, 66, 16, 16, AMBER)];
    const mark = div().absolute().left(0).top(0).w(px(1)).h(px(1)).children(urgent ? [...bar(-84), ...bar(-58)] : bar(-70));
    props = motion(mark, "opacity", { from: 0.25, to: 1, period: urgent ? 280 : 560, easing: "linear" });
  } else if (cheer) {
    const star = (x, y) => [rect(x, y + 12, 36, 12, AMBER), rect(x + 12, y, 12, 36, AMBER)];
    const sparks = div().absolute().left(0).top(0).w(px(1)).h(px(1)).children([...star(-80, 20), ...star(-46, 78)]);
    props = motion(sparks, "opacity", { from: 0.2, to: 1, period: 420, easing: "ease-in-out" });
  } else if (rest) {
    if (urging) {
      const ALARM = "#fab387", DARK = "#181825", BELL = "#f9e2af", LEG = "#b5593b";
      const clockBody = [
        rect(-84, 120, 52, 48, ALARM),
        rect(-78, 114, 40, 60, ALARM),
        rect(-76, 122, 36, 44, DARK),
        rect(-60, 132, 4, 16, BELL),
        rect(-56, 140, 12, 4, BELL),
        rect(-60, 140, 4, 4, "#ff5370"),
        rect(-86, 102, 18, 10, BELL),
        rect(-82, 96, 10, 6, ALARM),
        rect(-38, 102, 18, 10, BELL),
        rect(-34, 96, 10, 6, ALARM),
        rect(-62, 100, 12, 8, "#cdd6f4"),
        rect(-82, 172, 8, 14, LEG),
        rect(-34, 172, 8, 14, LEG),
      ];
      const soundWaves = [
        rect(-94, 124, 4, 14, BELL),
        rect(-102, 118, 4, 26, ALARM),
        rect(-16, 124, 4, 14, BELL),
        rect(-8, 118, 4, 26, ALARM),
      ];
      const clockEl = motion(div().absolute().left(0).top(0).w(px(1)).h(px(1)).children(clockBody), "left", { from: px(-3), to: px(3), period: 100, easing: "linear" });
      const wavesEl = motion(div().absolute().left(0).top(0).w(px(1)).h(px(1)).children(soundWaves), "opacity", { from: 0.2, to: 1, period: 200, easing: "linear" });
      props = div().absolute().left(0).top(0).w(px(1)).h(px(1)).child(clockEl).child(wavesEl);
    } else if (snoozing) {
      const z = (x, y, w, col) => [
        rect(x, y, w, Math.max(2, Math.round(w * 0.22)), col),
        rect(x + Math.round(w * 0.52), y + Math.round(w * 0.22), Math.max(2, Math.round(w * 0.26)), Math.max(2, Math.round(w * 0.26)), col),
        rect(x + Math.round(w * 0.24), y + Math.round(w * 0.48), Math.max(2, Math.round(w * 0.26)), Math.max(2, Math.round(w * 0.26)), col),
        rect(x, y + Math.round(w * 0.74), w, Math.max(2, Math.round(w * 0.22)), col),
      ];
      const zzz = motion(
        div().absolute().left(0).top(0).w(px(1)).h(px(1)).children([
          ...z(-72, 84, 16, "#b4befe"),
          ...z(-52, 54, 22, "#cdd6f4"),
          ...z(-28, 20, 28, "#89b4fa"),
        ]),
        "top", { from: px(0), to: px(-16), period: 1800, easing: "ease-out" },
      );
      props = div().absolute().left(0).top(0).w(px(1)).h(px(1))
        .child(zzz)
        .child(rect(-86, 132, 56, 54, MUG))
        .child(rect(-30, 142, 16, 28, MUG))
        .child(rect(-76, 142, 36, 8, "#3c3836"));
    } else {
      const steam = motion(div().absolute().left(0).top(0).w(px(1)).h(px(1))
        .child(rect(-76, 96, 8, 28, STEAM)).child(rect(-56, 84, 8, 36, STEAM)), "opacity", { from: 0.1, to: 0.8, period: 1500, easing: "ease-in-out" });
      props = div().absolute().left(0).top(0).w(px(1)).h(px(1))
        .child(steam)
        .child(rect(-86, 132, 56, 54, MUG))
        .child(rect(-30, 142, 16, 28, MUG))
        .child(rect(-76, 142, 36, 8, "#6B3F2A"));
    }
  }

  // Unified 200x200 body group with per-company details layered cleanly on top.
  const botTip = motion(rect(115, -24, 20, 8, "#A7F3D0"), "opacity", { from: 0.45, to: 1, period: 1100, easing: "ease-in-out" });
  let group = div().absolute().left(px(ROOM)).top(0).w(px(250)).h(px(207))
    .child(leftArm)
    .child(rightArm)
    // Shared pixel mascot base (1px outline + 200x200 body + top sheen + bottom shade)
    .child(rect(20, -4, 210, 208, OUTLINE))
    .child(rect(25, 0, 200, 200, BODY))
    .child(rect(33, 4, 184, 10, "#ffffff26"))
    .child(rect(25, 180, 200, 20, SHADE))
    // Anthropic Claude: sparkle emblem on chest
    .when(isCrab, (el) => el.children(claudeSpark(rect)))
    // OpenAI Codex: antenna, headset earpads, sleek glass visor, hexagon-knot emblem
    .when(isBot, (el) => el
      .child(rect(121, -18, 8, 18, SHADE))
      .child(botTip)
      .child(rect(121, -22, 8, 4, "#FFFFFF"))
      .child(rect(15, 44, 10, 38, SHADE)).child(rect(225, 44, 10, 38, SHADE))
      .child(rect(17, 50, 4, 26, "#ffffff44")).child(rect(229, 50, 4, 26, "#ffffff44"))
      .child(rect(39, 26, 172, 70, "#0F172A"))
      .child(rect(43, 30, 164, 62, sp.screen ?? "#131C2E"))
      .child(rect(47, 34, 42, 5, "#ffffff22"))
      .children(openaiEmblem(rect, motion)))
    // Google Antigravity: 4-color arch crown, Gemini sparkle, white chest patch with 4-color A-arch
    .when(isArch, (el) => el.children(googleArchDetails(rect, motion)))
    // OpenCode penguin: head tuft + cream belly/face patch
    .when(isPenguin, (el) => el
      .child(rect(116, -10, 8, 10, BODY)).child(rect(126, -14, 8, 14, BODY))
      .child(rect(46, 26, 158, 154, "#F7F4EC"))
      .child(rect(112, 26, 26, 12, BODY)))
    // Guest sheep: fluffy wool tuft
    .when(isSheep, (el) => el
      .child(rect(42, -8, 48, 16, BODY)).child(rect(96, -12, 58, 18, BODY)).child(rect(160, -8, 48, 16, BODY))
      .child(rect(104, -8, 42, 6, "#ffffff44")))
    // Oh My Pi: neon headband + π symbol
    .when(isPi, (el) => el
      .child(rect(42, -8, 166, 12, SHADE))
      .child(rect(108, 4, 34, 6, "#5AD8E6")).child(rect(114, 10, 6, 10, "#5AD8E6")).child(rect(130, 10, 6, 10, "#5AD8E6")))
    .when(Boolean(sp.face), (el) => el.child(rect(64, 22, 112, 88, sp.face)).child(rect(14, 40, 26, 18, sp.face)).child(rect(200, 40, 26, 18, sp.face)))
    .when(Boolean(sp.wings), (el) => el.children(heraldHelmet(rect, motion, px, { cheer, typing, urging, fast })))
    .children(eyes)
    // Shared company badge on a lanyard, hanging at the right side of the chest
    .child(rect(181, isBot ? 96 : 82, 6, isBot ? 24 : 38, badgeTop))
    .child(rect(163, 120, 42, 56, BADGE))
    .child(rect(163, 120, 42, 12, badgeTop))
    .child(rect(174, 140, 20, 16, SHADE))
    .child(rect(170, 162, 28, 6, SHADE))
    .when(Boolean(props), (el) => el.child(props));

  group = cheer
    ? motion(group, "top", { from: 0, to: px(-18), period: 300, easing: "ease-in-out" })
    : urging
      ? motion(group, "top", { from: 0, to: px(3), period: 160, easing: "linear" })
      : snoozing
        ? motion(group, "top", { from: 0, to: px(8), period: 1800, easing: "ease-in-out" })
        : motion(group, "top", { from: 0, to: px(typing ? 3 : 7), ...(typing ? { period: fast(480), easing: "ease-in-out" } : BOB) });

  // Legs: species-tuned feet while keeping identical bottom baseline (y=200..240).
  let legs;
  if (isPenguin) {
    legs = PENGUIN_FEET.map(([x, y, w, h, c], i) =>
      cheer ? motion(rect(ROOM + x, y, w, h, c), "top", { from: px(i % 2 ? y - 8 : y), to: px(i % 2 ? y : y - 8), period: 600, easing: "ease-in-out" }) : rect(ROOM + x, y, w, h, c),
    );
  } else if (isArch) {
    // Antigravity hover boots + subtle glowing anti-gravity thruster pads underneath
    legs = (sp.legs ?? [68, 152]).flatMap((x, i) => {
      const boot = div().absolute().left(px(ROOM + x)).top(px(200)).w(px(sp.legW ?? 30)).h(px(26))
        .child(rect(0, 0, sp.legW ?? 30, 26, SHADE))
        .child(rect(4, 20, (sp.legW ?? 30) - 8, 4, "#ffffff55"));
      const hover = motion(rect(ROOM + x + 4, 230, (sp.legW ?? 30) - 8, 6, "#7DD3FC"), "opacity", { from: 0.35, to: 0.95, period: 900, easing: "ease-in-out" });
      return [
        cheer ? motion(boot, "top", { from: px(i % 2 ? 192 : 200), to: px(i % 2 ? 200 : 192), period: 600, easing: "ease-in-out" }) : boot,
        hover,
      ];
    });
  } else {
    legs = (sp.legs ?? [45, 90, 145, 190]).map((x, i) => {
      const leg = rect(ROOM + x, 200, sp.legW ?? 22, 40, SHADE);
      return cheer ? motion(leg, "top", { from: px(i % 2 ? 194 : 200), to: px(i % 2 ? 200 : 194), period: 600, easing: "ease-in-out" }) : leg;
    });
  }

  const whole = div().absolute().left(0).top(0).w(px(WIDTH)).h(px(HEIGHT)).children(legs).child(group);

  return div().relative().flex_none().w(px(WIDTH)).h(px(HEIGHT)).child(whole);
}
