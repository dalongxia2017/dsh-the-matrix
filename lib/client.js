window.__ModuleLoader__.load({ id: "dsh-the-matrix", factory(require) { const module = { exports: {} }; const exports = module.exports;
"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __export = (target, all) => {
  for (var name2 in all)
    __defProp(target, name2, { get: all[name2], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

// src/client/index.tsx
var index_exports = {};
__export(index_exports, {
  apply: () => apply,
  inject: () => inject,
  name: () => name
});
module.exports = __toCommonJS(index_exports);
var import_react9 = require("react");

// src/client/MatrixView.tsx
var import_react7 = require("react");

// src/shared/selectors.ts
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function asNumber(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : void 0;
}
function asString(value) {
  return typeof value === "string" && value !== "" ? value : void 0;
}
function isVisibleNode(node) {
  if (node === void 0) return false;
  return node.visibility === void 0 || node.visibility === "visible";
}
function nodeData(node) {
  return isRecord(node.data) ? node.data : void 0;
}
function assistantText(node) {
  const data = nodeData(node);
  const blocks = data !== void 0 && Array.isArray(data.blocks) ? data.blocks : [];
  let out = "";
  for (const block of blocks) {
    if (isRecord(block) && block.kind === "text" && typeof block.text === "string") out += block.text;
  }
  return out;
}
function userText(node) {
  const data = nodeData(node);
  const content = data !== void 0 && Array.isArray(data.content) ? data.content : [];
  const parts = [];
  for (const block of content) {
    if (typeof block === "string") {
      parts.push(block);
      continue;
    }
    if (!isRecord(block)) continue;
    if (typeof block.text === "string" && (block.type === "text" || block.type === void 0)) {
      parts.push(block.text);
      continue;
    }
    if (block.type === "image" || block.kind === "image") parts.push("▣");
  }
  return parts.join("\n");
}
function assistantStatus(node) {
  if (node.kind !== "assistant-step") return void 0;
  const status = nodeData(node)?.status;
  return status === "running" || status === "settled" || status === "interrupted" ? status : void 0;
}
function retryInfo(node) {
  if (node.kind !== "model-retry") return void 0;
  const data = nodeData(node);
  if (data === void 0) return void 0;
  const inFlight = data.inFlight === true;
  if (!inFlight) return void 0;
  const rawAttempts = data.attempts;
  const attempts = typeof rawAttempts === "number" ? rawAttempts : Array.isArray(rawAttempts) ? rawAttempts.length : void 0;
  return {
    inFlight: true,
    ...attempts !== void 0 ? { attempts } : {},
    ...asNumber(data.current) !== void 0 ? { current: data.current } : {}
  };
}
function entryKind(node) {
  if (!isVisibleNode(node)) return void 0;
  if (node.kind === "assistant-step") return "assistant";
  if ((node.kind === "user" || node.kind === "steering") && userText(node) !== "") return "user";
  if (node.kind === "model-retry" && retryInfo(node) !== void 0) return "retry";
  return void 0;
}
function selectEntries(order, getNode) {
  const entries = [];
  for (const key of order) {
    const node = getNode(key);
    if (node === void 0) continue;
    const kind = entryKind(node);
    if (kind !== void 0) entries.push({ key, kind });
  }
  return entries;
}
function isStreaming(order, getNode) {
  for (const key of order) {
    const node = getNode(key);
    if (node === void 0 || !isVisibleNode(node)) continue;
    if (node.kind === "assistant-step" && assistantStatus(node) === "running") return true;
  }
  return false;
}
function scanErrors(order, getNode, openError) {
  let errorIndex = -1;
  let errorNode;
  let retry;
  let retryIndex = -1;
  for (let i = 0; i < order.length; i += 1) {
    const key = order[i];
    if (key === void 0) continue;
    const node = getNode(key);
    if (node === void 0 || !isVisibleNode(node)) continue;
    if (node.kind === "turn-error") {
      errorIndex = i;
      errorNode = node;
      continue;
    }
    if (node.kind === "model-retry") {
      const info = retryInfo(node);
      retryIndex = i;
      retry = info;
    }
  }
  const hasTurnError = errorNode !== void 0;
  let activeError;
  if (errorNode !== void 0) {
    let superseded = false;
    for (let i = errorIndex + 1; i < order.length; i += 1) {
      const key = order[i];
      if (key === void 0) continue;
      const node = getNode(key);
      if (node === void 0 || !isVisibleNode(node)) continue;
      if (node.kind === "model-retry" || node.kind === "assistant-step" || node.kind === "user" || node.kind === "steering") {
        superseded = true;
        break;
      }
    }
    if (!superseded) {
      const data = nodeData(errorNode) ?? {};
      const turn = asNumber(data.turn);
      const step = asNumber(data.step);
      const seq = asNumber(data.seq) ?? asNumber(errorNode.anchorSeq);
      const code = asString(data.code);
      const time = asNumber(data.time);
      const message = typeof data.message === "string" ? data.message : "";
      activeError = {
        id: `turn:${turn ?? "?"}:${step ?? "?"}:${seq ?? errorIndex}`,
        source: "turn",
        message,
        ...turn !== void 0 ? { turn } : {},
        ...step !== void 0 ? { step } : {},
        ...seq !== void 0 ? { seq } : {},
        ...code !== void 0 ? { code } : {},
        ...time !== void 0 ? { time } : {}
      };
    }
  } else if (openError !== void 0 && openError !== null) {
    let message = "";
    let code;
    if (typeof openError === "string") message = openError;
    else if (isRecord(openError)) {
      if (typeof openError.message === "string") message = openError.message;
      else if (isRecord(openError.error) && typeof openError.error.message === "string") message = openError.error.message;
      if (isRecord(openError.error)) code = asString(openError.error.code);
      if (code === void 0) code = asString(openError.code);
    }
    activeError = {
      id: "session-open",
      source: "session-open",
      message,
      ...code !== void 0 ? { code } : {}
    };
  }
  const activeRetry = retry !== void 0 && retryIndex >= 0 ? retry : void 0;
  return {
    ...activeError !== void 0 ? { activeError } : {},
    ...activeRetry !== void 0 ? { retry: activeRetry } : {},
    hasTurnError
  };
}

// src/shared/activity.ts
function isRecord2(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function asString2(value) {
  return typeof value === "string" && value !== "" ? value : void 0;
}
function asPositiveInt(value) {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.floor(value) : void 0;
}
function isEarlier(a, b) {
  return a.order < b.order || a.order === b.order && a.seq < b.seq;
}
function latestOf(entries) {
  let latest;
  for (const entry of entries) {
    if (latest === void 0 || isEarlier(latest, entry)) latest = entry;
  }
  return latest;
}
function collectToolCall(root, orderIndex) {
  const active = /* @__PURE__ */ new Map();
  const results = /* @__PURE__ */ new Map();
  const visited = /* @__PURE__ */ new Set();
  const stack = [root];
  let seq = 0;
  while (stack.length > 0) {
    const current = stack.pop();
    if (!isRecord2(current) || visited.has(current)) continue;
    visited.add(current);
    const isRoot = seq === 0;
    seq += 1;
    const callId = asString2(current.callId);
    const name2 = asString2(current.name);
    const phase = current.phase === "preparing" || current.phase === "start" ? current.phase : void 0;
    const key = callId !== void 0 ? `call:${callId}` : `anon:${orderIndex}:${seq}`;
    if (phase !== void 0) {
      const entry = {
        tool: {
          phase,
          ...name2 !== void 0 ? { name: name2 } : {},
          ...callId !== void 0 ? { callId } : {}
        },
        order: orderIndex,
        seq
      };
      const existing = active.get(key);
      const keepStarted = existing !== void 0 && existing.tool.phase === "start" && phase === "preparing";
      if (!keepStarted) active.set(key, entry);
      results.delete(key);
    } else if (current.kind === "tool-result" && !active.has(key)) {
      const result = {
        id: `tool:${key}`,
        ...callId !== void 0 ? { callId } : {},
        ...name2 !== void 0 ? { name: name2 } : {},
        isError: current.isError === true
      };
      const resultSeq = isRoot ? Number.MAX_SAFE_INTEGER : seq;
      const existing = results.get(key);
      if (existing === void 0 || isEarlier(existing, { order: orderIndex, seq: resultSeq })) {
        results.set(key, { result, order: orderIndex, seq: resultSeq });
      }
    }
    const subCalls = current.subCalls;
    if (Array.isArray(subCalls)) {
      for (let i = subCalls.length - 1; i >= 0; i -= 1) stack.push(subCalls[i]);
    }
  }
  return { active, results };
}
function runningStepSignal(node) {
  const data = isRecord2(node.data) ? node.data : void 0;
  const blocks = data !== void 0 && Array.isArray(data.blocks) ? data.blocks : [];
  for (let i = blocks.length - 1; i >= 0; i -= 1) {
    const block = blocks[i];
    if (!isRecord2(block)) continue;
    if (block.kind === "reasoning") return "thinking";
    if (block.kind === "text") {
      if (typeof block.text === "string" && block.text.length > 0) return "generating";
      continue;
    }
    if (block.kind === "tool-call") return "neutral";
  }
  return "thinking";
}
function deriveActivity(input) {
  const { order, getNode, sessionRunning = false, retry } = input;
  const active = /* @__PURE__ */ new Map();
  const results = /* @__PURE__ */ new Map();
  let lastRunningStep;
  for (let i = 0; i < order.length; i += 1) {
    const key = order[i];
    if (key === void 0) continue;
    const node = getNode(key);
    if (node === void 0 || !isVisibleNode(node)) continue;
    if (node.kind === "assistant-step") {
      if (assistantStatus(node) === "running") lastRunningStep = node;
      continue;
    }
    if (node.kind !== "tool-call") continue;
    const data = isRecord2(node.data) ? node.data : void 0;
    if (data === void 0 || data.root === void 0) continue;
    const collected = collectToolCall(data.root, i);
    for (const [callKey, entry] of collected.active) {
      const existing = active.get(callKey);
      if (existing !== void 0 && existing.tool.phase === "start" && entry.tool.phase === "preparing") continue;
      active.set(callKey, entry);
      results.delete(callKey);
    }
    for (const [callKey, entry] of collected.results) {
      if (active.has(callKey)) continue;
      const existing = results.get(callKey);
      if (existing === void 0 || isEarlier(existing, entry)) results.set(callKey, entry);
    }
  }
  const activeEntries = [...active.values()];
  const started = activeEntries.filter((entry) => entry.tool.phase === "start");
  const chosen = latestOf(started.length > 0 ? started : activeEntries);
  const latestResult = latestOf([...results.values()]);
  const retryInFlight = retry?.inFlight === true;
  const retryAttempt = retryInFlight ? asPositiveInt(retry.current) ?? asPositiveInt(retry.attempts) : void 0;
  let kind;
  if (chosen !== void 0) {
    kind = chosen.tool.phase === "start" ? "tool-running" : "tool-preparing";
  } else if (retryInFlight) {
    kind = "retrying";
  } else if (lastRunningStep !== void 0) {
    const signal = runningStepSignal(lastRunningStep);
    if (signal === "thinking") kind = "thinking";
    else if (signal === "generating") kind = "generating";
    else kind = "processing";
  } else if (sessionRunning) {
    kind = "processing";
  } else {
    kind = "idle";
  }
  return {
    kind,
    toolCount: activeEntries.length,
    ...chosen !== void 0 ? { tool: chosen.tool } : {},
    ...retryAttempt !== void 0 ? { retryAttempt } : {},
    ...latestResult !== void 0 ? { latestToolResult: latestResult.result } : {}
  };
}
function describeActivity(activity, flash, t) {
  if (flash !== void 0 && activity.kind !== "tool-preparing" && activity.kind !== "tool-running" && activity.kind !== "retrying") {
    const params = flash.name !== void 0 ? { name: flash.name } : void 0;
    if (flash.isError) {
      return {
        kind: "tool-failed",
        label: t(params !== void 0 ? "activity.toolFailedNamed" : "activity.toolFailed", params)
      };
    }
    return {
      kind: "tool-succeeded",
      label: t(params !== void 0 ? "activity.toolSucceededNamed" : "activity.toolSucceeded", params)
    };
  }
  switch (activity.kind) {
    case "idle":
      return void 0;
    case "thinking":
      return { kind: "thinking", label: t("activity.thinking") };
    case "generating":
      return { kind: "generating", label: t("activity.generating") };
    case "processing":
      return { kind: "processing", label: t("activity.processing") };
    case "tool-preparing": {
      const name2 = activity.tool?.name;
      return {
        kind: "tool-preparing",
        label: t(name2 !== void 0 ? "activity.toolPreparingNamed" : "activity.toolPreparing", name2 !== void 0 ? { name: name2 } : void 0),
        ...activity.toolCount > 1 ? { more: t("activity.more", { n: activity.toolCount - 1 }) } : {}
      };
    }
    case "tool-running": {
      const name2 = activity.tool?.name;
      return {
        kind: "tool-running",
        label: t(name2 !== void 0 ? "activity.toolRunningNamed" : "activity.toolRunning", name2 !== void 0 ? { name: name2 } : void 0),
        ...activity.toolCount > 1 ? { more: t("activity.more", { n: activity.toolCount - 1 }) } : {}
      };
    }
    case "retrying": {
      const attempt = activity.retryAttempt;
      return {
        kind: "retrying",
        label: attempt !== void 0 ? t("activity.retryingNamed", { n: attempt }) : t("activity.retrying")
      };
    }
  }
}

// src/shared/completion.ts
function createCompletionLedger(maxSessions = 8) {
  const snapshots = /* @__PURE__ */ new Map();
  const limit = Number.isFinite(maxSessions) && maxSessions > 0 ? Math.floor(maxSessions) : 8;
  const keyFor = (sessionId) => sessionId ?? "none";
  return {
    load(sessionId) {
      const key = keyFor(sessionId);
      const snapshot = snapshots.get(key);
      if (snapshot === void 0) return void 0;
      snapshots.delete(key);
      snapshots.set(key, snapshot);
      return snapshot;
    },
    save(sessionId, snapshot) {
      const key = keyFor(sessionId);
      snapshots.delete(key);
      snapshots.set(key, { result: { ...snapshot.result }, dismissed: snapshot.dismissed });
      while (snapshots.size > limit) {
        const oldest = snapshots.keys().next().value;
        if (oldest === void 0) break;
        snapshots.delete(oldest);
      }
    },
    clear(sessionId) {
      snapshots.delete(keyFor(sessionId));
    }
  };
}
function deriveCompletionVisibility(input) {
  const liveId = input.live?.id;
  const eligible = input.mode === "idle" && liveId !== void 0 && input.current?.id === liveId;
  if (!eligible) return { open: false, reopenable: false };
  if (input.dismissedId === liveId) return { open: false, reopenable: true };
  return { open: true, reopenable: false };
}
function selectCompletion(order, getNode, options = {}) {
  if (options.sessionRunning === true) return void 0;
  let finalKey;
  let finalNode;
  let finalIndex = -1;
  let lastToolIndex = -1;
  for (let index = 0; index < order.length; index += 1) {
    const key = order[index];
    if (key === void 0) continue;
    const node = getNode(key);
    if (node === void 0 || !isVisibleNode(node)) continue;
    if (node.kind === "user" || node.kind === "steering") {
      finalKey = void 0;
      finalNode = void 0;
      finalIndex = -1;
      lastToolIndex = -1;
      continue;
    }
    if (node.kind === "assistant-step") {
      finalKey = key;
      finalNode = node;
      finalIndex = index;
      continue;
    }
    if (node.kind === "tool-call") lastToolIndex = index;
  }
  if (finalKey === void 0 || finalNode === void 0) return void 0;
  if (finalIndex < lastToolIndex) return void 0;
  if (assistantStatus(finalNode) !== "settled") return void 0;
  const text = assistantText(finalNode);
  if (text.trim() === "") return void 0;
  return { id: `assistant:${finalKey}`, text };
}

// src/shared/motion.ts
var EASE = {
  settle: [0.16, 1, 0.3, 1],
  enter: [0.22, 1, 0.36, 1],
  standard: [0.4, 0, 0.2, 1],
  exit: [0.4, 0, 1, 1]
};
function cubicBezier(x1, y1, x2, y2) {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sampleX = (t) => ((ax * t + bx) * t + cx) * t;
  const sampleY = (t) => ((ay * t + by) * t + cy) * t;
  const sampleDX = (t) => (3 * ax * t + 2 * bx) * t + cx;
  return (x) => {
    if (!(x > 0)) return 0;
    if (x >= 1) return 1;
    let t = x;
    let refined = false;
    for (let i = 0; i < 8; i += 1) {
      const error = sampleX(t) - x;
      if (Math.abs(error) < 1e-6) {
        refined = true;
        break;
      }
      const d = sampleDX(t);
      if (Math.abs(d) < 1e-6) break;
      t -= error / d;
      if (t < 0 || t > 1) {
        t = x;
        break;
      }
    }
    if (!refined) {
      let lo = 0;
      let hi = 1;
      t = Math.min(1, Math.max(0, t));
      for (let i = 0; i < 16; i += 1) {
        const value = sampleX(t);
        if (Math.abs(value - x) < 1e-6) break;
        if (value < x) lo = t;
        else hi = t;
        t = (lo + hi) / 2;
      }
    }
    return sampleY(t);
  };
}
var EASINGS = {
  settle: cubicBezier(...EASE.settle),
  enter: cubicBezier(...EASE.enter),
  standard: cubicBezier(...EASE.standard),
  exit: cubicBezier(...EASE.exit)
};
var THEME_MS = {
  "idle>idle": 0,
  "active>active": 0,
  "review>review": 0,
  "error>error": 0,
  "idle>active": 420,
  "active>idle": 620,
  "idle>review": 460,
  "review>idle": 440,
  "idle>error": 260,
  "error>idle": 560,
  "active>review": 360,
  "review>active": 360,
  "active>error": 240,
  "error>active": 420,
  "review>error": 260,
  "error>review": 380
};
var RAIN_MS = {
  "idle>idle": 600,
  "active>active": 600,
  "review>review": 600,
  "error>error": 600,
  "idle>active": 600,
  "active>idle": 700,
  "idle>review": 600,
  "review>idle": 600,
  "idle>error": 420,
  "error>idle": 700,
  "active>review": 520,
  "review>active": 520,
  "active>error": 360,
  "error>active": 560,
  "review>error": 420,
  "error>review": 600
};
function transitionKey(from, to) {
  return `${from}>${to}`;
}
var MOTION = {
  lineEnterMs: 480,
  lineEnterMaxMs: 560,
  lineEnterOffsetPx: 18,
  lineStaggerMs: 40,
  lineStaggerCapMs: 220,
  lineExitMs: 180,
  panelEnterMs: 320,
  panelEnterDelayMs: 100,
  panelEnterOffsetPx: 12,
  panelExitMs: 180,
  backdropMs: 180,
  completionEnterMs: 480,
  completionExitMs: 220,
  completionCopyFlashMs: 1800,
  completionSweepMs: 5200,
  cardEnterMs: 260,
  cardExitMs: 220,
  cardOffsetPx: 6,
  flashMs: 90,
  /** How long a finished/failed tool result stays in the activity pill. */
  toolFlashMs: 1600,
  textColorMs: 160,
  bottomFadePx: 80,
  rainParamsMs: 2400,
  decodeStepMinMs: 12,
  decodeStepMaxMs: 18,
  decodeLineCapMs: 220,
  trailFadeMinMs: 420,
  trailFadeMaxMs: 650,
  trailDropMinPx: 60,
  trailDropMaxPx: 140,
  errorTearInMs: 120,
  errorTearIntervalMinMs: 8e3,
  errorTearIntervalMaxMs: 12e3,
  errorTearMaxMs: 100,
  errorFlashMs: 90,
  mountFadeMs: 240
};
var MODE_RAIN = {
  idle: { speedMul: 0.85, density: 0.55, trailMin: 12, trailMax: 28, farDensity: 0.25, farSpeedMul: 0.5, jitterFraction: 0 },
  active: { speedMul: 1.15, density: 0.7, trailMin: 12, trailMax: 28, farDensity: 0.25, farSpeedMul: 0.5, jitterFraction: 0 },
  review: { speedMul: 0.55, density: 0.35, trailMin: 16, trailMax: 30, farDensity: 0.15, farSpeedMul: 0.5, jitterFraction: 0 },
  error: { speedMul: 1.45, density: 0.8, trailMin: 8, trailMax: 18, farDensity: 0.25, farSpeedMul: 0.5, jitterFraction: 0.08 }
};
var RAIN_BASE = {
  speedMin: 110,
  speedMax: 210,
  farSpeedMin: 55,
  farSpeedMax: 110,
  speedJitter: 0.15,
  cellWidth: 16,
  cellHeight: 18,
  narrowCellWidth: 12,
  narrowCellHeight: 15,
  narrowBreakpointPx: 720,
  fontSize: 14,
  narrowFontSize: 11,
  pulseRatePerSec: 7,
  maxCharsPerFrame: 24,
  errorJitterPx: 2,
  errorJitterHzMin: 2,
  errorJitterHzMax: 4,
  errorFlashMaxAlpha: 0.12
};
function mixRainParams(from, to, t) {
  if (!(t > 0)) return from;
  if (t >= 1) return to;
  const lerp = (a, b) => a + (b - a) * t;
  return {
    speedMul: lerp(from.speedMul, to.speedMul),
    density: lerp(from.density, to.density),
    trailMin: lerp(from.trailMin, to.trailMin),
    trailMax: lerp(from.trailMax, to.trailMax),
    farDensity: lerp(from.farDensity, to.farDensity),
    farSpeedMul: lerp(from.farSpeedMul, to.farSpeedMul),
    jitterFraction: lerp(from.jitterFraction, to.jitterFraction)
  };
}

// src/shared/rainSources.ts
function isRecord3(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function nodeData2(node) {
  return isRecord3(node.data) ? node.data : void 0;
}
function asString3(value) {
  return typeof value === "string" ? value : "";
}
function assistantReasoningText(node) {
  const data = nodeData2(node);
  const blocks = data !== void 0 && Array.isArray(data.blocks) ? data.blocks : [];
  let out = "";
  for (const block of blocks) {
    if (isRecord3(block) && block.kind === "reasoning" && typeof block.text === "string") out += block.text;
  }
  return out;
}
function toolCallText(node) {
  if (node.kind !== "tool-call") return "";
  const data = nodeData2(node);
  const root = data !== void 0 ? data.root : void 0;
  if (root === void 0 || root === null) return "";
  const parts = [];
  const seen = /* @__PURE__ */ new Set();
  const stack = [root];
  while (stack.length > 0) {
    const current = stack.pop();
    if (!isRecord3(current)) continue;
    if (seen.has(current)) continue;
    seen.add(current);
    let entry = "";
    if (current.phase === "preparing" || current.phase === "start") {
      entry = asString3(current.name) + asString3(current.argsRaw);
    } else if (current.kind === "tool-result") {
      const call = isRecord3(current.call) ? current.call : void 0;
      const callName = call !== void 0 ? asString3(call.name) : "";
      const name2 = callName !== "" ? callName : asString3(current.name);
      entry = name2 + (call !== void 0 ? asString3(call.argsRaw) : "");
    }
    if (entry !== "") parts.push(entry);
    const children = Array.isArray(current.subCalls) ? current.subCalls : [];
    for (let i = children.length - 1; i >= 0; i -= 1) stack.push(children[i]);
  }
  return parts.join("\n");
}
function toolCallLive(node) {
  if (node.kind !== "tool-call") return false;
  const data = nodeData2(node);
  const root = data !== void 0 ? data.root : void 0;
  return isRecord3(root) && (root.phase === "preparing" || root.phase === "start");
}
function rainSourceId(nodeKey, stream) {
  return `${stream}:${nodeKey}`;
}
function collectRainSources(order, getNode, streaming, sessionRunning) {
  const sources = [];
  for (const key of order) {
    const node = getNode(key);
    if (node === void 0 || !isVisibleNode(node)) continue;
    if (node.kind === "assistant-step") {
      const live = streaming || assistantStatus(node) === "running";
      const text = assistantText(node);
      if (text !== "") sources.push({ id: rainSourceId(key, "text"), stream: "text", text, live });
      const reasoning = assistantReasoningText(node);
      if (reasoning !== "") {
        sources.push({ id: rainSourceId(key, "reasoning"), stream: "reasoning", text: reasoning, live });
      }
    } else if (node.kind === "tool-call") {
      const text = toolCallText(node);
      if (text === "") continue;
      sources.push({
        id: rainSourceId(key, "tool"),
        stream: "tool",
        text,
        live: streaming || sessionRunning || toolCallLive(node)
      });
    }
  }
  return sources;
}
function rainTextDelta(previous, next) {
  if (next === previous) return null;
  if (next.startsWith(previous)) return next.length > previous.length ? next.slice(previous.length) : null;
  if (previous.startsWith(next)) return null;
  return next !== "" ? next : null;
}

// src/shared/state.ts
function deriveMode(inputs) {
  if (inputs.hasActiveError) return "error";
  if (inputs.hasPendingReviews) return "review";
  return inputs.isActive ? "active" : "idle";
}
function approvalReviewId(id) {
  return `approval:${id}`;
}
function questionReviewId(callId) {
  return `question:${callId}`;
}
function buildReviewItems(approvals, questions) {
  const items = [];
  if (Array.isArray(approvals)) {
    for (const approval of approvals) {
      if (typeof approval !== "object" || approval === null) continue;
      if (typeof approval.id !== "string" || approval.id === "") continue;
      items.push({
        kind: "approval",
        id: approvalReviewId(approval.id),
        toolName: typeof approval.toolName === "string" && approval.toolName !== "" ? approval.toolName : "tool",
        ...typeof approval.reason === "string" && approval.reason !== "" ? { reason: approval.reason } : {},
        ...typeof approval.askedAt === "number" ? { askedAt: approval.askedAt } : {}
      });
    }
  }
  if (Array.isArray(questions)) {
    for (const pending of questions) {
      if (typeof pending !== "object" || pending === null) continue;
      if (typeof pending.callId !== "string" || pending.callId === "") continue;
      const list = Array.isArray(pending.questions) ? pending.questions : [];
      items.push({
        kind: "question",
        id: questionReviewId(pending.callId),
        callId: pending.callId,
        state: pending.state === "continued" ? "continued" : "open",
        questions: list
      });
    }
  }
  return items;
}

// src/shared/types.ts
var RAIN_STREAMS = ["text", "reasoning", "tool"];

// src/client/components/ActivityFx.tsx
var import_jsx_runtime = require("react/jsx-runtime");
function ActivityFx(props) {
  const { phase } = props;
  if (phase === void 0 || phase === "idle") return null;
  return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "tm-activity-fx", "data-tm-fx": phase, "aria-hidden": "true" });
}

// src/client/components/ActivityStatus.tsx
var import_jsx_runtime2 = require("react/jsx-runtime");
function ActivityStatus(props) {
  const { presentation } = props;
  if (presentation === void 0) return null;
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
    "div",
    {
      className: "tm-activity",
      role: "status",
      "aria-live": "polite",
      "aria-atomic": "true",
      "data-tm-activity-pill": presentation.kind,
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "tm-activity-dot", "aria-hidden": "true" }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "tm-activity-label", children: presentation.label }),
        presentation.more !== void 0 ? /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "tm-activity-more", children: presentation.more }) : null
      ]
    }
  );
}

// src/client/components/CompletionPanel.tsx
var import_react = require("react");
var import_jsx_runtime3 = require("react/jsx-runtime");
function CompletionSigil() {
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("svg", { viewBox: "0 0 52 52", width: "48", height: "48", "aria-hidden": "true", focusable: "false", children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("path", { d: "M26 3.5 45 14.5v23L26 48.5 7 37.5v-23Z", fill: "none", stroke: "currentColor", strokeWidth: "1.2", opacity: "0.55" }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("path", { d: "M26 10.5 39.5 18.4v15.2L26 41.5 12.5 33.6V18.4Z", fill: "currentColor", fillOpacity: "0.08", stroke: "currentColor", strokeWidth: "1.1" }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("path", { d: "m18.7 26.4 5.2 5.2 10-11.2", fill: "none", stroke: "currentColor", strokeWidth: "2.4", strokeLinecap: "round", strokeLinejoin: "round" })
  ] });
}
function CopyGlyph({ state }) {
  if (state === "copied") {
    return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("svg", { viewBox: "0 0 20 20", width: "15", height: "15", "aria-hidden": "true", focusable: "false", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("path", { d: "m4.5 10.5 3.5 3.5 7.5-8", fill: "none", stroke: "currentColor", strokeWidth: "1.8", strokeLinecap: "round", strokeLinejoin: "round" }) });
  }
  if (state === "failed") {
    return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("svg", { viewBox: "0 0 20 20", width: "15", height: "15", "aria-hidden": "true", focusable: "false", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("circle", { cx: "10", cy: "10", r: "7", fill: "none", stroke: "currentColor", strokeWidth: "1.6" }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("path", { d: "M10 6v4.8M10 13.7v.2", fill: "none", stroke: "currentColor", strokeWidth: "1.8", strokeLinecap: "round" })
    ] });
  }
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("svg", { viewBox: "0 0 20 20", width: "15", height: "15", "aria-hidden": "true", focusable: "false", children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("rect", { x: "7", y: "7", width: "9", height: "10", rx: "2", fill: "none", stroke: "currentColor", strokeWidth: "1.6" }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("path", { d: "M13 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2", fill: "none", stroke: "currentColor", strokeWidth: "1.6", strokeLinecap: "round" })
  ] });
}
function DismissGlyph() {
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("svg", { viewBox: "0 0 20 20", width: "15", height: "15", "aria-hidden": "true", focusable: "false", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("path", { d: "m5 7.5 5 5 5-5", fill: "none", stroke: "currentColor", strokeWidth: "1.8", strokeLinecap: "round", strokeLinejoin: "round" }) });
}
function ReopenGlyph() {
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("svg", { viewBox: "0 0 16 16", width: "14", height: "14", "aria-hidden": "true", focusable: "false", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("path", { d: "M4.5 11.5 11.5 4.5M6 4.5h5.5V10", fill: "none", stroke: "currentColor", strokeWidth: "1.6", strokeLinecap: "round", strokeLinejoin: "round" }) });
}
function CompletionPanel({ open, completion, t, onDismiss }) {
  const active = open && completion !== void 0;
  const [mounted, setMounted] = (0, import_react.useState)(active);
  const lastResultRef = (0, import_react.useRef)(completion);
  if (active) lastResultRef.current = completion;
  const shown = active ? completion : lastResultRef.current;
  (0, import_react.useEffect)(() => {
    if (active) {
      setMounted(true);
      return void 0;
    }
    if (!mounted) return void 0;
    const timer = window.setTimeout(() => setMounted(false), MOTION.completionExitMs);
    return () => window.clearTimeout(timer);
  }, [active, mounted]);
  const [copyState, setCopyState] = (0, import_react.useState)("idle");
  const copyTimerRef = (0, import_react.useRef)(void 0);
  const shownId = shown?.id;
  (0, import_react.useEffect)(() => {
    setCopyState("idle");
    if (copyTimerRef.current !== void 0) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = void 0;
    }
  }, [active, shownId]);
  (0, import_react.useEffect)(() => () => {
    if (copyTimerRef.current !== void 0) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = void 0;
    }
  }, []);
  (0, import_react.useEffect)(() => {
    if (!active) return void 0;
    const onEscape = (event) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      onDismiss();
    };
    window.addEventListener("keydown", onEscape, true);
    return () => window.removeEventListener("keydown", onEscape, true);
  }, [active, onDismiss]);
  if (!mounted && !active) return null;
  if (shown === void 0) return null;
  const closing = !active;
  const finishCopy = (next) => {
    setCopyState(next);
    if (copyTimerRef.current !== void 0) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => {
      copyTimerRef.current = void 0;
      setCopyState("idle");
    }, MOTION.completionCopyFlashMs);
  };
  const onCopy = () => {
    let write;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard !== void 0 && typeof navigator.clipboard.writeText === "function") {
        write = navigator.clipboard.writeText(shown.text);
      }
    } catch {
      write = void 0;
    }
    if (write === void 0) {
      finishCopy("failed");
      return;
    }
    void write.then(() => finishCopy("copied"), () => finishCopy("failed"));
  };
  const onKeyDown = (event) => {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    onDismiss();
  };
  const copyLabel = copyState === "copied" ? t("completion.copied") : copyState === "failed" ? t("completion.copyFailed") : t("completion.copy");
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: `tm-completion-layer${closing ? " tm-completion-layer-leave" : ""}`, "data-tm-completion-layer": "", children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "tm-completion-backdrop", "aria-hidden": "true", onClick: onDismiss, "data-tm-completion-backdrop": "" }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(
      "section",
      {
        className: `tm-completion ${closing ? "tm-completion-leave" : "tm-completion-enter"}`,
        role: "dialog",
        "aria-labelledby": "tm-completion-title",
        "data-tm-completion": "",
        onKeyDown,
        children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("header", { className: "tm-completion-head", children: [
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "tm-completion-sigil", "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(CompletionSigil, {}) }),
            /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "tm-completion-heading", children: [
              /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "tm-completion-kicker", children: t("completion.kicker") }),
              /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("h2", { className: "tm-completion-title", id: "tm-completion-title", children: t("completion.title") })
            ] })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "tm-completion-body", tabIndex: 0, role: "region", "aria-label": t("completion.resultLabel"), "data-tm-completion-body": "", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "tm-completion-text", children: shown.text }) }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("footer", { className: "tm-completion-foot", children: [
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "tm-completion-spark", "aria-hidden": "true" }),
            /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "tm-completion-actions", children: [
              /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(
                "button",
                {
                  type: "button",
                  className: `tm-completion-action${copyState === "failed" ? " tm-completion-action-failed" : ""}`,
                  onClick: onCopy,
                  "aria-live": "polite",
                  children: [
                    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(CopyGlyph, { state: copyState }),
                    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { children: copyLabel })
                  ]
                }
              ),
              /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("button", { type: "button", className: "tm-completion-action tm-completion-action-primary", onClick: onDismiss, children: [
                /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(DismissGlyph, {}),
                /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { children: t("completion.dismiss") })
              ] })
            ] })
          ] })
        ]
      }
    )
  ] });
}
function CompletionReopen({ t, onReopen }) {
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(
    "button",
    {
      type: "button",
      className: "tm-completion-reopen",
      onClick: onReopen,
      title: t("completion.reopen"),
      "aria-haspopup": "dialog",
      "data-tm-completion-reopen": "",
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "tm-completion-reopen-sigil", "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(CompletionSigil, {}) }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "tm-completion-reopen-label", children: t("completion.reopen") }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "tm-completion-reopen-arrow", "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(ReopenGlyph, {}) })
      ]
    }
  );
}

// src/client/components/ErrorBanner.tsx
var import_react2 = require("react");
var import_jsx_runtime4 = require("react/jsx-runtime");
function formatErrorDetails(incident) {
  const ordered = {
    id: incident.id,
    source: incident.source,
    title: incident.title,
    code: incident.code ?? null,
    turn: incident.turn ?? null,
    step: incident.step ?? null,
    seq: incident.seq ?? null,
    time: incident.time ?? null,
    message: incident.message
  };
  return JSON.stringify(ordered, null, 2);
}
function formatTime(time) {
  if (time === void 0 || !Number.isFinite(time)) return void 0;
  try {
    return new Date(time).toLocaleTimeString();
  } catch {
    return new Date(time).toISOString();
  }
}
function OctagonIcon() {
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("svg", { viewBox: "0 0 24 24", width: "22", height: "22", "aria-hidden": "true", focusable: "false", children: [
    /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
      "polygon",
      {
        points: "7.5 2.5 16.5 2.5 21.5 7.5 21.5 16.5 16.5 21.5 7.5 21.5 2.5 16.5 2.5 7.5",
        fill: "none",
        stroke: "currentColor",
        strokeWidth: "1.9",
        strokeLinejoin: "round"
      }
    ),
    /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("circle", { cx: "12", cy: "12", r: "2.2", fill: "currentColor" })
  ] });
}
function ErrorBanner({ incident, retry, detailsExpanded, t, onDismiss, onRetry }) {
  const [copyState, setCopyState] = (0, import_react2.useState)("idle");
  const [leaving, setLeaving] = (0, import_react2.useState)(false);
  const detailsRef = (0, import_react2.useRef)(null);
  const leaveTimerRef = (0, import_react2.useRef)(null);
  (0, import_react2.useEffect)(() => {
    if (detailsRef.current !== null) detailsRef.current.open = detailsExpanded;
  }, [incident.id, detailsExpanded]);
  (0, import_react2.useEffect)(() => {
    if (copyState === "idle") return void 0;
    const timer = window.setTimeout(() => setCopyState("idle"), 2e3);
    return () => window.clearTimeout(timer);
  }, [copyState]);
  (0, import_react2.useEffect)(() => () => {
    if (leaveTimerRef.current !== null) window.clearTimeout(leaveTimerRef.current);
  }, []);
  const onDismissClick = () => {
    if (leaving) return;
    setLeaving(true);
    leaveTimerRef.current = window.setTimeout(() => {
      leaveTimerRef.current = null;
      onDismiss();
    }, MOTION.cardExitMs);
  };
  const title = incident.source === "session-open" ? t("error.sessionOpenTitle") : incident.title !== void 0 && incident.title.trim() !== "" ? incident.title : t("error.title");
  const message = incident.message.trim() !== "" ? incident.message : t("error.fallbackMessage");
  const metaParts = [];
  if (incident.turn !== void 0 || incident.step !== void 0) {
    metaParts.push(t("error.meta", { turn: incident.turn ?? "–", step: incident.step ?? "–" }));
  }
  const timeText = formatTime(incident.time);
  if (timeText !== void 0) metaParts.push(t("error.time", { time: timeText }));
  const copyLabel = copyState === "copied" ? t("error.copied") : copyState === "failed" ? t("error.copyFailed") : t("error.copy");
  const onCopy = () => {
    const text = formatErrorDetails(incident);
    try {
      const clipboard = typeof navigator !== "undefined" ? navigator.clipboard : void 0;
      if (clipboard === void 0 || typeof clipboard.writeText !== "function") {
        setCopyState("failed");
        return;
      }
      clipboard.writeText(text).then(
        () => setCopyState("copied"),
        () => setCopyState("failed")
      );
    } catch {
      setCopyState("failed");
    }
  };
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("aside", { className: `tm-error${leaving ? " tm-error-leave" : ""}`, role: "alert", "aria-atomic": "true", "data-tm-error": "", children: [
    /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "tm-error-bar", "aria-hidden": "true" }),
    /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "tm-error-main", children: [
      /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("header", { className: "tm-error-head", children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "tm-error-icon", "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(OctagonIcon, {}) }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("h2", { className: "tm-error-title", children: title }),
        incident.code !== void 0 && incident.code !== "" ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("code", { className: "tm-error-code", children: incident.code }) : null
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("p", { className: "tm-error-message", children: message }),
      metaParts.length > 0 ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("p", { className: "tm-error-meta", children: metaParts.join(" · ") }) : null,
      retry !== void 0 && retry.inFlight ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("p", { className: "tm-error-retry", children: t("error.retryNote") }) : null,
      /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "tm-error-actions", children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("button", { type: "button", className: "tm-btn", onClick: onCopy, children: copyLabel }),
        onRetry !== void 0 ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("button", { type: "button", className: "tm-btn tm-btn-primary", onClick: onRetry, children: t("error.retry") }) : null,
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("button", { type: "button", className: "tm-btn", onClick: onDismissClick, disabled: leaving, children: t("error.dismiss") }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "tm-sr", "aria-live": "polite", children: copyState === "idle" ? "" : copyLabel })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("p", { className: "tm-error-hint", children: t("error.dismissHint") }),
      /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("details", { className: "tm-error-details", ref: detailsRef, children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("summary", { children: t("error.details") }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("pre", { className: "tm-error-pre", tabIndex: 0, "aria-label": t("error.detailsHeading"), children: formatErrorDetails(incident) })
      ] })
    ] })
  ] });
}

// src/client/components/RainStage.tsx
var import_jsx_runtime5 = require("react/jsx-runtime");
function RainStage({ canvasRef, flashKey }) {
  return /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)(import_jsx_runtime5.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("div", { className: "tm-backdrop", "aria-hidden": "true" }),
    /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("canvas", { ref: canvasRef, className: "tm-rain", "aria-hidden": "true", "data-tm-rain": "" }),
    /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("div", { className: "tm-scrim", "aria-hidden": "true" }),
    flashKey > 0 ? /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("div", { className: "tm-error-flash", "aria-hidden": "true", "data-tm-flash": "" }, flashKey) : null
  ] });
}

// src/client/components/ReviewPanel.tsx
var import_react3 = require("react");

// src/client/hostNav.ts
function goToHostChat(from) {
  if (from === null) return false;
  let node = from;
  while (node !== null) {
    let tabs = null;
    try {
      tabs = node.querySelector("[data-conversation-tabs]");
    } catch {
      tabs = null;
    }
    if (tabs !== null) {
      const buttons = tabs.querySelectorAll('button[role="tab"]');
      const first = buttons[0];
      if (first === void 0 || !(first instanceof HTMLElement)) return false;
      if (first.getAttribute("aria-selected") === "true") return true;
      first.click();
      return true;
    }
    node = node.parentElement;
  }
  return false;
}

// src/client/components/ReviewPanel.tsx
var import_jsx_runtime6 = require("react/jsx-runtime");
function DiamondIcon() {
  return /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("svg", { viewBox: "0 0 24 24", width: "18", height: "18", "aria-hidden": "true", focusable: "false", children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("polygon", { points: "12 2 22 12 12 22 2 12", fill: "none", stroke: "currentColor", strokeWidth: "2" }) });
}
function QuestionBlock({ question, t }) {
  return /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("li", { className: "tm-review-question", children: [
    /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "tm-review-qhead", children: [
      question.header !== void 0 && question.header !== "" ? /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "tm-review-qheader", children: question.header }) : null,
      question.multiSelect === true ? /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "tm-review-qtag", children: t("review.multiSelect") }) : null
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("p", { className: "tm-review-qtext", children: question.question }),
    question.detail !== void 0 && question.detail !== "" ? /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "tm-review-detail", children: [
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "tm-review-detail-label", children: t("review.planDetail") }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("pre", { className: "tm-plan-detail", tabIndex: 0, children: question.detail })
    ] }) : null,
    question.options !== void 0 && question.options.length > 0 ? /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("ul", { className: "tm-options", children: question.options.map((option, index) => /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("li", { className: "tm-option", children: [
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "tm-option-label", children: option.label }),
      option.description !== void 0 && option.description !== "" ? /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "tm-option-desc", children: option.description }) : null
    ] }, index)) }) : null
  ] });
}
function ReviewItemView({ item, t }) {
  if (item.kind === "approval") {
    const title = item.toolName === "tool" || item.toolName === "" ? t("review.approvalGeneric") : t("review.approvalTitle", { name: item.toolName });
    return /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("li", { className: "tm-review-item", "data-tm-review-kind": "approval", children: [
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "tm-review-badge", children: t("review.kindApproval") }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("h3", { className: "tm-review-item-title", children: title }),
      item.reason !== void 0 && item.reason !== "" ? /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("p", { className: "tm-review-reason", children: item.reason }) : null
    ] });
  }
  return /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("li", { className: "tm-review-item", "data-tm-review-kind": "question", children: [
    /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "tm-review-badge", children: t("review.kindQuestion") }),
    item.state === "continued" ? /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "tm-review-note", children: t("review.continued") }) : null,
    item.questions.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("p", { className: "tm-review-reason", children: t("review.questionEmpty") }) : /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("ul", { className: "tm-review-questions", children: item.questions.map((question, index) => /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(QuestionBlock, { question, t }, question.id !== "" ? question.id : String(index))) })
  ] });
}
function ReviewPanel({ open, items, presentation, t }) {
  const [mounted, setMounted] = (0, import_react3.useState)(open);
  const lastItemsRef = (0, import_react3.useRef)(items);
  if (items.length > 0) lastItemsRef.current = items;
  (0, import_react3.useEffect)(() => {
    if (open) {
      setMounted(true);
      return void 0;
    }
    if (!mounted) return void 0;
    const timer = window.setTimeout(() => setMounted(false), MOTION.panelExitMs);
    return () => window.clearTimeout(timer);
  }, [open, mounted]);
  const panelRef = (0, import_react3.useRef)(null);
  const [jumpFailed, setJumpFailed] = (0, import_react3.useState)(false);
  (0, import_react3.useEffect)(() => {
    if (open) setJumpFailed(false);
  }, [open]);
  (0, import_react3.useEffect)(() => {
    if (!open || presentation !== "modal") return void 0;
    const panel = panelRef.current;
    if (panel === null) return void 0;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panel.focus({ preventScroll: true });
    const focusable = () => Array.from(panel.querySelectorAll('button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'));
    const onKeyDown = (event) => {
      if (event.key !== "Tab") return;
      const nodes = focusable();
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (first === void 0 || last === void 0) {
        event.preventDefault();
        return;
      }
      const active = document.activeElement;
      if (event.shiftKey) {
        if (active === first || active === panel || active === null || !panel.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    const onFocusIn = (event) => {
      if (event.target instanceof Node && !panel.contains(event.target)) panel.focus({ preventScroll: true });
    };
    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("focusin", onFocusIn);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("focusin", onFocusIn);
      if (previous !== null && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, [open, presentation]);
  if (!mounted && !open) return null;
  const shown = items.length > 0 ? items : lastItemsRef.current;
  if (shown.length === 0) return null;
  const closing = !open;
  const modal = presentation === "modal";
  const onGo = () => {
    const ok = goToHostChat(panelRef.current);
    if (!ok) setJumpFailed(true);
  };
  return /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: `tm-review-layer${modal ? " tm-review-modal" : ""}`, "data-tm-review-layer": "", children: [
    modal ? /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "tm-review-backdrop", "aria-hidden": "true" }) : null,
    /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(
      "section",
      {
        ref: panelRef,
        className: `tm-panel ${closing ? "tm-panel-leave" : "tm-panel-enter"}`,
        role: "dialog",
        "aria-modal": modal ? true : void 0,
        "aria-label": t("review.title"),
        tabIndex: modal ? -1 : void 0,
        "data-tm-panel": "",
        children: [
          /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("header", { className: "tm-panel-head", children: [
            /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "tm-panel-icon", "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(DiamondIcon, {}) }),
            /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("h2", { className: "tm-panel-title", children: t("review.title") }),
            /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "tm-panel-count", children: t("review.count", { n: shown.length }) })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "tm-panel-body", children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("ul", { className: "tm-review-list", children: shown.map((item) => /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(ReviewItemView, { item, t }, item.id)) }) }),
          /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("footer", { className: "tm-panel-foot", children: [
            /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("p", { className: "tm-panel-note", children: t("review.readonly") }),
            jumpFailed ? /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("p", { className: "tm-panel-warn", role: "status", children: t("review.goUnavailable") }) : null,
            /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("button", { type: "button", className: "tm-btn tm-btn-primary", onClick: onGo, children: t("review.go") })
          ] })
        ]
      }
    )
  ] });
}

// src/shared/palette.ts
var PALETTE_ROLES = [
  "bgA",
  "bgB",
  "glow",
  "grid",
  "rainDeep",
  "rainMid",
  "rainBright",
  "rainHead",
  "text",
  "textDim",
  "hud",
  "accent",
  "codeBg",
  "panelBg",
  "panelBorder",
  "panelText",
  "mask"
];
var IDLE_PALETTE = {
  bgA: "#020D08",
  bgB: "#062015",
  glow: "rgba(34,197,94,0.20)",
  grid: "rgba(110,231,183,0.07)",
  rainDeep: "#0B5A3A",
  rainMid: "#10B981",
  rainBright: "#34D399",
  rainHead: "#D1FAE5",
  text: "#EAFFF4",
  textDim: "#A7D9C0",
  hud: "#6EE7B7",
  accent: "#34D399",
  codeBg: "rgba(3,22,15,0.84)",
  panelBg: "rgba(6,28,19,0.94)",
  panelBorder: "rgba(110,231,183,0.45)",
  panelText: "#EAFFF4",
  mask: "rgba(16,185,129,0)"
};
var ACTIVE_PALETTE = {
  bgA: "#02060D",
  bgB: "#061425",
  glow: "rgba(30,144,255,0.22)",
  grid: "rgba(125,211,252,0.06)",
  rainDeep: "#0B3F8C",
  rainMid: "#1E90FF",
  rainBright: "#38BDF8",
  rainHead: "#CFF6FF",
  text: "#EAF7FF",
  textDim: "#A6C3D8",
  hud: "#7DD3FC",
  accent: "#38BDF8",
  codeBg: "rgba(3,16,29,0.82)",
  panelBg: "rgba(8,22,40,0.94)",
  panelBorder: "rgba(125,211,252,0.45)",
  panelText: "#EAF7FF",
  mask: "rgba(2,6,13,0)"
};
var REVIEW_PALETTE = {
  bgA: "#141003",
  bgB: "#2B2406",
  glow: "rgba(250,204,21,0.20)",
  grid: "rgba(253,224,71,0.08)",
  rainDeep: "#7A5D06",
  rainMid: "#EAB308",
  rainBright: "#FDE047",
  rainHead: "#FEF9C3",
  text: "#FFFCEB",
  textDim: "#E8D9A0",
  hud: "#FDE047",
  accent: "#FACC15",
  codeBg: "rgba(32,26,4,0.84)",
  panelBg: "rgba(28,22,4,0.95)",
  panelBorder: "rgba(253,224,71,0.55)",
  panelText: "#FFFBEB",
  mask: "rgba(250,204,21,0.26)"
};
var ERROR_PALETTE = {
  bgA: "#130305",
  bgB: "#26060B",
  glow: "rgba(255,44,68,0.20)",
  grid: "rgba(255,93,112,0.07)",
  rainDeep: "#7C1222",
  rainMid: "#E0243D",
  rainBright: "#FF4258",
  rainHead: "#FFD7DD",
  text: "#FFF1F2",
  textDim: "#F3C7CC",
  hud: "#FF5D70",
  accent: "#FF5D70",
  codeBg: "rgba(36,6,11,0.92)",
  panelBg: "rgba(24,4,8,0.96)",
  panelBorder: "rgba(255,93,112,0.60)",
  panelText: "#FFF1F2",
  mask: "rgba(255,44,68,0)"
};
var PALETTES = {
  idle: IDLE_PALETTE,
  active: ACTIVE_PALETTE,
  review: REVIEW_PALETTE,
  error: ERROR_PALETTE
};
var REASONING_TINT = {
  deep: "#3B1E8A",
  mid: "#7C4DFF",
  bright: "#B794FF",
  head: "#F3E8FF"
};
var TOOL_TINT = {
  deep: "#8A3B0C",
  mid: "#EA7317",
  bright: "#FBAA5C",
  head: "#FFF1DC"
};
function streamTint(palette, stream) {
  if (stream === "reasoning") return REASONING_TINT;
  if (stream === "tool") return TOOL_TINT;
  return {
    deep: palette.rainDeep,
    mid: palette.rainMid,
    bright: palette.rainBright,
    head: palette.rainHead
  };
}
var PALETTE_CSS_VARS = {
  bgA: "--tm-bg-a",
  bgB: "--tm-bg-b",
  glow: "--tm-glow",
  grid: "--tm-grid",
  rainDeep: "--tm-rain-deep",
  rainMid: "--tm-rain-mid",
  rainBright: "--tm-rain-bright",
  rainHead: "--tm-rain-head",
  text: "--tm-text",
  textDim: "--tm-text-dim",
  hud: "--tm-hud",
  accent: "--tm-accent",
  codeBg: "--tm-code-bg",
  panelBg: "--tm-panel-bg",
  panelBorder: "--tm-panel-border",
  panelText: "--tm-panel-text",
  mask: "--tm-mask"
};
function clamp01(value) {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}
function parseColor(input) {
  const text = input.trim().toLowerCase();
  if (text === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
  if (text.startsWith("#")) {
    const hex = text.slice(1);
    if (hex.length === 3 || hex.length === 4) {
      const r = parseInt(hex.charAt(0) + hex.charAt(0), 16);
      const g = parseInt(hex.charAt(1) + hex.charAt(1), 16);
      const b = parseInt(hex.charAt(2) + hex.charAt(2), 16);
      const a = hex.length === 4 ? parseInt(hex.charAt(3) + hex.charAt(3), 16) / 255 : 1;
      return { r: r / 255, g: g / 255, b: b / 255, a };
    }
    if (hex.length === 6 || hex.length === 8) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
      return { r: r / 255, g: g / 255, b: b / 255, a };
    }
    return { r: 0, g: 0, b: 0, a: 1 };
  }
  const match = /^rgba?\(([^)]+)\)$/.exec(text);
  if (match !== null && match[1] !== void 0) {
    const parts = match[1].split(/[,/\s]+/).filter((part) => part !== "").map(Number);
    const [r = 0, g = 0, b = 0, a = 1] = parts;
    return { r: clamp01(r / 255), g: clamp01(g / 255), b: clamp01(b / 255), a: clamp01(a) };
  }
  return { r: 0, g: 0, b: 0, a: 1 };
}
function toLinear(channel) {
  return channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);
}
function fromLinear(channel) {
  const c = clamp01(channel);
  return c <= 31308e-7 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}
function srgbToOklab(color) {
  const r = toLinear(color.r);
  const g = toLinear(color.g);
  const b = toLinear(color.b);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  ];
}
function oklabToSrgb(lab, alpha) {
  const [L, A, B] = lab;
  const l = Math.pow(L + 0.3963377774 * A + 0.2158037573 * B, 3);
  const m = Math.pow(L - 0.1055613458 * A - 0.0638541728 * B, 3);
  const s = Math.pow(L - 0.0894841775 * A - 1.291485548 * B, 3);
  const r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const b = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
  return { r: fromLinear(r), g: fromLinear(g), b: fromLinear(b), a: clamp01(alpha) };
}
function formatColor(color) {
  const r = Math.round(clamp01(color.r) * 255);
  const g = Math.round(clamp01(color.g) * 255);
  const b = Math.round(clamp01(color.b) * 255);
  const a = Math.round(clamp01(color.a) * 1e3) / 1e3;
  return a >= 1 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${a})`;
}
function mixColor(from, to, t) {
  if (!(t > 0)) return from;
  if (t >= 1) return to;
  const a = srgbToOklab(parseColor(from));
  const b = srgbToOklab(parseColor(to));
  const lab = [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t
  ];
  const alphaA = parseColor(from).a;
  const alphaB = parseColor(to).a;
  return formatColor(oklabToSrgb(lab, alphaA + (alphaB - alphaA) * t));
}
function mixPalette(from, to, t) {
  if (!(t > 0)) return from;
  if (t >= 1) return to;
  const out = {};
  for (const role of PALETTE_ROLES) out[role] = mixColor(from[role], to[role], t);
  return out;
}
function writePaletteToStyle(style, palette) {
  for (const role of PALETTE_ROLES) style.setProperty(PALETTE_CSS_VARS[role], palette[role]);
}
var PRIMARY_COLOR = /^#[0-9a-fA-F]{6}$/;
function recolorPalette(base, primary) {
  if (!PRIMARY_COLOR.test(primary)) return base;
  const next = primary.toUpperCase();
  if (next === base.rainMid.toUpperCase()) return base;
  const baseLab = srgbToOklab(parseColor(base.rainMid));
  const nextLab = srgbToOklab(parseColor(next));
  const baseChroma = Math.hypot(baseLab[1], baseLab[2]);
  const nextChroma = Math.hypot(nextLab[1], nextLab[2]);
  const delta = Math.atan2(nextLab[2], nextLab[1]) - Math.atan2(baseLab[2], baseLab[1]);
  const cos = Math.cos(delta);
  const sin = Math.sin(delta);
  const scale = baseChroma > 1e-4 ? nextChroma / baseChroma : 0;
  const out = {};
  for (const role of PALETTE_ROLES) {
    if (role === "rainMid") {
      out[role] = next;
      continue;
    }
    const rgba = parseColor(base[role]);
    const lab = srgbToOklab(rgba);
    const a = (lab[1] * cos - lab[2] * sin) * scale;
    const b = (lab[1] * sin + lab[2] * cos) * scale;
    out[role] = formatColor(oklabToSrgb([lab[0], a, b], rgba.a));
  }
  return out;
}
function palettesFromColors(colors) {
  const idle = recolorPalette(IDLE_PALETTE, colors.idle);
  const active = recolorPalette(ACTIVE_PALETTE, colors.active);
  const review = recolorPalette(REVIEW_PALETTE, colors.review);
  const error = recolorPalette(ERROR_PALETTE, colors.error);
  if (idle === IDLE_PALETTE && active === ACTIVE_PALETTE && review === REVIEW_PALETTE && error === ERROR_PALETTE) return PALETTES;
  return { idle, active, review, error };
}

// src/client/engine/LaserGrid.ts
var LASER_GRID = {
  /** World-space spacing between neighbouring lines, in viewport heights. */
  spacing: 0.09,
  /** Perspective focal length: smaller values magnify the near folds more strongly. */
  focal: 1.55,
  /** Travelling wave along columns, rows and diagonals that gently bends the sheet. */
  waveXAmp: 0.18,
  waveXK: 2.7,
  waveXSpeed: 0.42,
  waveYAmp: 0.14,
  waveYK: 4.6,
  waveYSpeed: 0.34,
  crossAmp: 0.09,
  crossK: 3.1,
  crossSpeed: 0.5,
  /** Lens term: cells compress slightly toward the edges like a fisheye projection. */
  lens: 0.13,
  /** Points per polyline: enough for smooth bends, cheap enough for 60 fps. */
  samples: 44,
  /** Generation factor past the viewport (covers the strongest perspective shrink). */
  coverage: 2.05,
  /** Upper bound on the lens radius term so extreme aspect ratios stay covered. */
  lensRadiusMax: 3.2,
  /** Share of intersections that flare as soft light nodes. */
  hotFraction: 0.06,
  hotSeed: 7919,
  maxHotNodes: 22,
  /** Soft flare size range of a hot node (CSS px): min + span × size, size ∈ [0.55, 1.4]. */
  hotRadiusMin: 24,
  hotRadiusSpan: 60,
  /** Core stroke and additive halo widths (CSS px) and opacities. */
  coreWidth: 1.3,
  coreAlpha: 0.58,
  haloWidth: 4.2,
  haloAlpha: 0.16,
  glowWidth: 11,
  glowAlpha: 0.065,
  /** Fixed time used for reduced-motion frames. */
  stillTimeSec: 1.7
};
function clampSetting(value, min, max) {
  if (!Number.isFinite(value)) return 1;
  return Math.min(max, Math.max(min, value));
}
function tuneLaserGrid(tuning, base = LASER_GRID) {
  const amplitude = clampSetting(tuning.waveAmplitude ?? 1, 0, 3);
  const speed = clampSetting(tuning.waveSpeed ?? 1, 0, 3);
  const spacing = clampSetting(tuning.spacingScale ?? 1, 0.5, 2);
  return {
    ...base,
    spacing: base.spacing * spacing,
    waveXAmp: base.waveXAmp * amplitude,
    waveYAmp: base.waveYAmp * amplitude,
    crossAmp: base.crossAmp * amplitude,
    lens: base.lens * amplitude,
    waveXSpeed: base.waveXSpeed * speed,
    waveYSpeed: base.waveYSpeed * speed,
    crossSpeed: base.crossSpeed * speed
  };
}
function clamp012(value) {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}
function hash01(a, b, c, d = 0) {
  let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 2246822519) + Math.imul(d | 0, 3266489917);
  h = Math.imul(h ^ h >>> 13, 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function project(X, Y, width, height, timeSec, params) {
  const phaseX = X * params.waveXK + timeSec * params.waveXSpeed;
  const phaseY = Y * params.waveYK - timeSec * params.waveYSpeed;
  const phaseD = (X * 0.8 + Y) * params.crossK + timeSec * params.crossSpeed;
  const radius2 = Math.min(X * X + 0.7 * Y * Y, params.lensRadiusMax);
  const dz = params.waveXAmp * Math.sin(phaseX) + params.waveYAmp * Math.sin(phaseY) + params.crossAmp * Math.sin(phaseD) + params.lens * radius2;
  const m = params.focal / Math.max(params.focal * 0.3, params.focal + dz);
  const amp = params.waveXAmp + params.waveYAmp + params.crossAmp;
  return {
    x: width / 2 + X * height * m,
    y: height / 2 + Y * height * m,
    near: amp > 1e-6 ? clamp012(0.5 - dz / (2 * amp)) : 0.5
  };
}
function laserGridFrame(width, height, timeSec, params = LASER_GRID) {
  const w = Number.isFinite(width) && width > 0 ? width : 1;
  const h = Number.isFinite(height) && height > 0 ? height : 1;
  const t = Number.isFinite(timeSec) ? timeSec : 0;
  const s = params.spacing;
  const halfH = 0.5 * params.coverage;
  const halfW = Math.max(0.5, w / h / 2) * params.coverage;
  const colMin = Math.ceil(-halfW / s);
  const colMax = Math.floor(halfW / s);
  const rowMin = Math.ceil(-halfH / s);
  const rowMax = Math.floor(halfH / s);
  const samples = params.samples;
  const lines = [];
  let id = 0;
  for (let i = colMin; i <= colMax; i += 1) {
    const X = i * s;
    const points = [];
    for (let k = 0; k <= samples; k += 1) {
      points.push(project(X, -halfH + 2 * halfH * k / samples, w, h, t, params));
    }
    lines.push({ id, family: "col", points });
    id += 1;
  }
  for (let j = rowMin; j <= rowMax; j += 1) {
    const Y = j * s;
    const points = [];
    for (let k = 0; k <= samples; k += 1) {
      points.push(project(-halfW + 2 * halfW * k / samples, Y, w, h, t, params));
    }
    lines.push({ id, family: "row", points });
    id += 1;
  }
  const candidates = [];
  for (let i = colMin; i <= colMax; i += 1) {
    for (let j = rowMin; j <= rowMax; j += 1) {
      if (hash01(i, j, params.hotSeed) >= params.hotFraction) continue;
      const p = project(i * s, j * s, w, h, t, params);
      if (p.x < -40 || p.x > w + 40 || p.y < -40 || p.y > h + 40) continue;
      const phase = hash01(i, j, params.hotSeed + 1) * Math.PI * 2;
      const speed = 0.9 + hash01(i, j, params.hotSeed + 2) * 1.7;
      const twinkle = 0.5 + 0.5 * Math.sin(t * speed + phase);
      const size = 0.55 + hash01(i, j, params.hotSeed + 3) * 0.85;
      const raw = (0.45 + 0.4 * size) * (0.4 + 0.6 * twinkle) * (0.45 + 0.55 * p.near);
      candidates.push({
        x: p.x,
        y: p.y,
        radius: params.hotRadiusMin + params.hotRadiusSpan * size,
        intensity: raw > 1 ? 1 : raw
      });
    }
  }
  candidates.sort((a, b) => b.intensity * b.radius - a.intensity * a.radius);
  return {
    lines,
    hotNodes: candidates.slice(0, params.maxHotNodes),
    columns: colMax - colMin + 1,
    rows: rowMax - rowMin + 1
  };
}
var SPRITE_SIZE = 128;
var nodeSprites = /* @__PURE__ */ new Map();
function nodeSprite(color) {
  if (typeof document === "undefined" || typeof document.createElement !== "function") return null;
  const cached = nodeSprites.get(color);
  if (cached !== void 0) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = SPRITE_SIZE;
  canvas.height = SPRITE_SIZE;
  const g = canvas.getContext("2d");
  if (g === null) return null;
  const c = parseColor(color);
  const half = SPRITE_SIZE / 2;
  const gradient = g.createRadialGradient(half, half, 0, half, half, half);
  gradient.addColorStop(0, `rgba(${c.r},${c.g},${c.b},1)`);
  gradient.addColorStop(0.18, `rgba(${c.r},${c.g},${c.b},0.6)`);
  gradient.addColorStop(0.46, `rgba(${c.r},${c.g},${c.b},0.16)`);
  gradient.addColorStop(1, `rgba(${c.r},${c.g},${c.b},0)`);
  g.fillStyle = gradient;
  g.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
  if (nodeSprites.size >= 24) nodeSprites.clear();
  nodeSprites.set(color, canvas);
  return canvas;
}
function drawLaserGrid(ctx, options) {
  const { width, height, timeSec, from, to, blend, glow } = options;
  if (!(width > 0) || !(height > 0) || !Number.isFinite(timeSec)) return;
  const params = options.params ?? LASER_GRID;
  const frame = laserGridFrame(width, height, timeSec, params);
  const deep = mixColor(from.rainDeep, to.rainDeep, blend);
  const mid = mixColor(from.rainMid, to.rainMid, blend);
  const bright = mixColor(from.rainBright, to.rainBright, blend);
  const head = mixColor(from.rainHead, to.rainHead, blend);
  const cx = width / 2;
  const cy = height / 2;
  const radius = Math.hypot(width, height) * 0.62;
  const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
  gradient.addColorStop(0, head);
  gradient.addColorStop(0.5, bright);
  gradient.addColorStop(0.84, mid);
  gradient.addColorStop(1, deep);
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  const trace = () => {
    ctx.beginPath();
    for (const line of frame.lines) {
      const first = line.points[0];
      if (first === void 0) continue;
      ctx.moveTo(first.x, first.y);
      for (let k = 1; k < line.points.length; k += 1) {
        const p = line.points[k];
        if (p === void 0) continue;
        ctx.lineTo(p.x, p.y);
      }
    }
  };
  if (glow) {
    trace();
    ctx.strokeStyle = bright;
    ctx.globalAlpha = params.glowAlpha;
    ctx.lineWidth = params.glowWidth;
    ctx.stroke();
    trace();
    ctx.strokeStyle = bright;
    ctx.globalAlpha = params.haloAlpha;
    ctx.lineWidth = params.haloWidth;
    ctx.stroke();
  }
  trace();
  ctx.strokeStyle = gradient;
  ctx.globalAlpha = glow ? params.coreAlpha : clamp012(params.coreAlpha * 1.15);
  ctx.lineWidth = glow ? params.coreWidth : params.coreWidth + 0.2;
  ctx.stroke();
  if (glow) {
    const sprite = nodeSprite(bright);
    for (const node of frame.hotNodes) {
      if (sprite !== null) {
        ctx.globalAlpha = clamp012(node.intensity);
        ctx.drawImage(sprite, node.x - node.radius, node.y - node.radius, node.radius * 2, node.radius * 2);
      }
      ctx.globalAlpha = clamp012(node.intensity * 0.85);
      ctx.fillStyle = head;
      ctx.beginPath();
      ctx.arc(node.x, node.y, 1.2 + node.radius * 0.04, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    ctx.fillStyle = head;
    for (const node of frame.hotNodes) {
      if (node.intensity < 0.32) continue;
      ctx.globalAlpha = clamp012(node.intensity * 0.55);
      ctx.beginPath();
      ctx.arc(node.x, node.y, 1.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

// src/client/engine/GlyphAtlas.ts
var RAIN_FONT_FAMILY = '"JetBrains Mono","Cascadia Mono",Consolas,"Microsoft YaHei UI","Noto Sans Mono CJK SC",monospace';
var CONTENT_CHUNK_GLYPHS = 128;
function variantRow(far, cellIndex, trailLen) {
  if (far) {
    if (cellIndex === 0 || cellIndex < Math.max(2, trailLen * 0.4)) return 5;
    return 4;
  }
  if (cellIndex === 0) return 3;
  if (cellIndex <= 2) return 2;
  if (cellIndex < trailLen * 0.55) return 1;
  return 0;
}
function makeCanvas(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.ceil(width));
  canvas.height = Math.max(1, Math.ceil(height));
  return canvas;
}
function paintSheet(glyphs, colors, glowRows, options) {
  const dpr = options.dpr;
  const padCss = 6;
  const padDev = Math.ceil(padCss * dpr);
  const cellWDev = Math.round(options.cellW * dpr);
  const cellHDev = Math.round(options.cellH * dpr);
  const slotW = cellWDev + padDev * 2;
  const slotH = cellHDev + padDev * 2;
  const rows = colors.length;
  const glyphCount = Math.max(1, glyphs.length);
  const canvas = makeCanvas(slotW * glyphCount, slotH * rows);
  const ctx = canvas.getContext("2d");
  if (ctx !== null) {
    const family = options.fontFamily ?? RAIN_FONT_FAMILY;
    ctx.font = `700 ${Math.round(options.fontSize * dpr)}px ${family}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let row = 0; row < rows; row += 1) {
      const color = colors[row] ?? "#ffffff";
      ctx.fillStyle = color;
      if (options.glow && glowRows.has(row)) {
        ctx.shadowColor = color;
        ctx.shadowBlur = 9 * dpr;
      } else {
        ctx.shadowBlur = 0;
        ctx.shadowColor = "transparent";
      }
      for (let g = 0; g < glyphs.length; g += 1) {
        const glyph = glyphs[g];
        if (glyph === void 0) continue;
        ctx.fillText(glyph, g * slotW + padDev + cellWDev / 2, row * slotH + padDev + cellHDev / 2 + dpr * 0.5);
      }
    }
  }
  return { canvas, glyphCount, slotW, slotH, padCss, rows };
}
function buildContentSheet(tint, chars, options) {
  if (chars.length === 0) return null;
  return paintSheet(
    chars,
    [tint.deep, tint.mid, tint.bright, tint.head],
    /* @__PURE__ */ new Set([3]),
    options
  );
}

// src/client/engine/TextRainBuffer.ts
var RAIN_TEXT_MAX_CHARS = 65536;
var RAIN_TEXT_MAX_UNIQUE = 1200;
var TextRainBuffer = class {
  constructor() {
    __publicField(this, "chars", []);
    __publicField(this, "unique", []);
    __publicField(this, "uniqueIndex", /* @__PURE__ */ new Map());
    __publicField(this, "versionValue", 0);
  }
  /** Number of characters still waiting to fall. */
  get length() {
    return this.chars.length;
  }
  /** Distinct glyphs in first-seen order; this is what gets painted into the atlas. */
  get uniqueChars() {
    return this.unique;
  }
  /** Bumped whenever a new distinct glyph is added, so atlases know to repaint. */
  get version() {
    return this.versionValue;
  }
  /** Append visible model output. Whitespace and control characters never become rain. */
  push(text) {
    let added = false;
    for (const ch of text) {
      if (/\s/u.test(ch)) continue;
      const code = ch.codePointAt(0) ?? 0;
      if (code < 32 || code === 127) continue;
      this.chars.push(ch);
      if (!this.uniqueIndex.has(ch) && this.unique.length < RAIN_TEXT_MAX_UNIQUE) {
        this.uniqueIndex.set(ch, this.unique.length);
        this.unique.push(ch);
        this.versionValue += 1;
        added = true;
      }
    }
    const overflow = this.chars.length - RAIN_TEXT_MAX_CHARS;
    if (overflow > 0) this.chars.splice(0, overflow);
    return added;
  }
  /** Index of a distinct glyph in the atlas, or undefined when it is not painted. */
  indexOf(ch) {
    return this.uniqueIndex.get(ch);
  }
  /**
   * Take up to `count` characters from the front of the pending queue and remove them for
   * good. Returns null when nothing is pending (or count <= 0); a shorter array when fewer
   * than `count` characters remain. A taken character is never handed out again.
   */
  take(count) {
    const total = this.chars.length;
    if (total === 0 || count <= 0) return null;
    if (count >= total) {
      const out = this.chars;
      this.chars = [];
      return out;
    }
    return this.chars.splice(0, count);
  }
  /** Character at a wrapping position of the pending queue; used by the deterministic still frame. */
  at(position) {
    const total = this.chars.length;
    if (total === 0) return void 0;
    const wrapped = (position % total + total) % total;
    return this.chars[wrapped];
  }
  /** Snapshot of the pending queue in arrival order, without consuming it. */
  pending() {
    return this.chars.slice();
  }
  clear() {
    this.chars = [];
    this.unique.length = 0;
    this.uniqueIndex.clear();
    this.versionValue = 0;
  }
};

// src/client/engine/quality.ts
var TIER_PROFILES = {
  high: { dprCap: 2, densityMul: 1, glow: true, farLayer: true, jitter: true, tear: true, fpsCap: null },
  medium: { dprCap: 1.5, densityMul: 0.8, glow: false, farLayer: false, jitter: true, tear: true, fpsCap: null },
  low: { dprCap: 1, densityMul: 0.5, glow: false, farLayer: false, jitter: false, tear: false, fpsCap: 30 }
};
var DOWNGRADE_FRAME_MS = 22;
var GOVERNOR_WINDOW_MS = 2e3;
var GOVERNOR_MIN_SPAN_MS = 1500;
var GOVERNOR_MIN_SAMPLES = 20;
function nextTierDown(tier) {
  if (tier === "high") return "medium";
  if (tier === "medium") return "low";
  return null;
}
function decideDowngrade(samples, now) {
  let count = 0;
  let sum = 0;
  let oldest = now;
  for (const sample of samples) {
    if (now - sample.time > GOVERNOR_WINDOW_MS) continue;
    count += 1;
    sum += sample.frameMs;
    if (sample.time < oldest) oldest = sample.time;
  }
  if (count < GOVERNOR_MIN_SAMPLES) return false;
  if (now - oldest < GOVERNOR_MIN_SPAN_MS) return false;
  return sum / count > DOWNGRADE_FRAME_MS;
}
var QualityGovernor = class {
  constructor(quality) {
    __publicField(this, "quality");
    __publicField(this, "tier");
    __publicField(this, "samples", []);
    this.quality = quality;
    this.tier = quality === "auto" ? "high" : quality;
  }
  get current() {
    return this.tier;
  }
  get auto() {
    return this.quality === "auto";
  }
  /** Apply a configured quality. Fixed tiers pin the tier; switching to auto restarts at high. */
  setQuality(quality) {
    if (quality === this.quality) return this.tier;
    this.quality = quality;
    this.samples = [];
    this.tier = quality === "auto" ? "high" : quality;
    return this.tier;
  }
  /** Feed one rendered frame duration. Returns a newly downgraded tier, or null. */
  observe(frameMs, now) {
    if (this.quality !== "auto" || this.tier === "low") return null;
    if (!(frameMs > 0) || !Number.isFinite(frameMs)) return null;
    this.samples.push({ time: now, frameMs });
    while (this.samples.length > 0 && now - (this.samples[0]?.time ?? now) > GOVERNOR_WINDOW_MS) this.samples.shift();
    if (!decideDowngrade(this.samples, now)) return null;
    const next = nextTierDown(this.tier);
    this.samples = [];
    if (next === null) return null;
    this.tier = next;
    return next;
  }
};

// src/client/engine/RainEngine.ts
var MAX_PULSES = 6;
var PULSE_RATE_MS = 140;
var CONTENT_REBUILD_MS = 400;
var BOTTOM_FADE_PX = MOTION.bottomFadePx;
var TEAR_BAND_PX = 22;
var TEAR_BUCKET_MS = 30;
var TEAR_PERIODIC_MIN_MS = MOTION.errorTearIntervalMinMs;
var TEAR_PERIODIC_MAX_MS = MOTION.errorTearIntervalMaxMs;
var TEAR_PERIODIC_DURATION_MS = MOTION.errorTearMaxMs;
var STILL_ALPHA = 0.6;
function emptyAtlasSet() {
  return { contentChunks: [], contentVersion: -1, builtAt: -Infinity };
}
function clamp013(value) {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}
function randomInt(min, max) {
  const lo = Math.ceil(Math.min(min, max));
  const hi = Math.floor(Math.max(min, max));
  return lo + Math.floor(Math.random() * (hi - lo + 1));
}
function hash012(a, b, c, d = 0) {
  let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 2246822519) + Math.imul(d | 0, 3266489917);
  h = Math.imul(h ^ h >>> 13, 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function clockNow() {
  if (typeof performance !== "undefined" && typeof performance.now === "function") return performance.now();
  return Date.now();
}
var RainEngine = class {
  constructor(canvas) {
    __publicField(this, "canvas");
    __publicField(this, "ctx");
    __publicField(this, "width", 0);
    __publicField(this, "height", 0);
    __publicField(this, "dpr", 1);
    __publicField(this, "cellW", RAIN_BASE.cellWidth);
    __publicField(this, "cellH", RAIN_BASE.cellHeight);
    __publicField(this, "fontSize", RAIN_BASE.fontSize);
    __publicField(this, "cols", 1);
    __publicField(this, "drops", []);
    __publicField(this, "pulses", []);
    __publicField(this, "initialised", false);
    /** Three independent glyph queues: answers, reasoning text and tool-call invocation text. */
    __publicField(this, "buffers", {
      text: new TextRainBuffer(),
      reasoning: new TextRainBuffer(),
      tool: new TextRainBuffer()
    });
    __publicField(this, "fillCursor", 0);
    __publicField(this, "pulseCursor", 0);
    __publicField(this, "fromPalette", null);
    __publicField(this, "toPalette", null);
    __publicField(this, "blend", 0);
    __publicField(this, "params", MODE_RAIN.idle);
    __publicField(this, "densityScale", 1);
    __publicField(this, "speedScale", 1);
    __publicField(this, "glyphScale", 1);
    __publicField(this, "laser", LASER_GRID);
    __publicField(this, "tier", "high");
    __publicField(this, "glowSetting", true);
    __publicField(this, "atlases", /* @__PURE__ */ new Map());
    __publicField(this, "lastPulseAt", -1e9);
    __publicField(this, "tearUntil", 0);
    __publicField(this, "tearDuration", 1);
    __publicField(this, "tearSeed", 1);
    __publicField(this, "nextPeriodicTearAt", 0);
    __publicField(this, "lastNow", 0);
    __publicField(this, "reduced", false);
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: true });
  }
  // ── configuration ───────────────────────────────────────────────────────────
  configure(settings) {
    const nextGlow = settings.glowOn;
    if (nextGlow !== this.glowSetting) {
      this.glowSetting = nextGlow;
      this.atlases.clear();
    }
    const rawGlyphScale = settings.glyphScale;
    const nextGlyphScale = rawGlyphScale !== void 0 && Number.isFinite(rawGlyphScale) && rawGlyphScale > 0 ? rawGlyphScale : 1;
    const glyphChanged = nextGlyphScale !== this.glyphScale;
    if (glyphChanged) {
      this.glyphScale = nextGlyphScale;
      this.atlases.clear();
    }
    this.tier = settings.tier;
    this.densityScale = settings.densityScale;
    this.speedScale = settings.speedScale;
    this.laser = settings.laser ?? LASER_GRID;
    if (glyphChanged && this.width > 0 && this.height > 0) this.resize(this.width, this.height);
  }
  setParams(params) {
    this.params = params;
  }
  setAppearance(from, to, blend) {
    this.fromPalette = from;
    this.toPalette = to;
    this.blend = clamp013(blend);
  }
  /** Called by the driver when the web font set finishes loading: sprite sheets are repainted. */
  invalidateFonts() {
    this.atlases.clear();
  }
  // ── layout ──────────────────────────────────────────────────────────────────
  resize(cssWidth, cssHeight) {
    const width = Math.max(1, Math.floor(cssWidth));
    const height = Math.max(1, Math.floor(cssHeight));
    const narrow = width < RAIN_BASE.narrowBreakpointPx;
    const cellW = (narrow ? RAIN_BASE.narrowCellWidth : RAIN_BASE.cellWidth) * this.glyphScale;
    const cellH = (narrow ? RAIN_BASE.narrowCellHeight : RAIN_BASE.cellHeight) * this.glyphScale;
    const fontSize = (narrow ? RAIN_BASE.narrowFontSize : RAIN_BASE.fontSize) * this.glyphScale;
    const deviceDpr = typeof window !== "undefined" && typeof window.devicePixelRatio === "number" && window.devicePixelRatio > 0 ? window.devicePixelRatio : 1;
    const dpr = Math.min(deviceDpr, this.profile().dprCap);
    const metricsChanged = cellW !== this.cellW || cellH !== this.cellH || fontSize !== this.fontSize || dpr !== this.dpr;
    this.width = width;
    this.height = height;
    if (dpr !== this.dpr) this.dpr = dpr;
    if (metricsChanged) {
      this.cellW = cellW;
      this.cellH = cellH;
      this.fontSize = fontSize;
      this.atlases.clear();
    }
    const backingW = Math.max(1, Math.round(width * this.dpr));
    const backingH = Math.max(1, Math.round(height * this.dpr));
    if (this.canvas.width !== backingW) this.canvas.width = backingW;
    if (this.canvas.height !== backingH) this.canvas.height = backingH;
    const cols = Math.max(1, Math.floor(width / cellW));
    if (metricsChanged || cols !== this.cols) {
      this.cols = cols;
      this.drops = [];
      this.pulses = [];
      this.initialised = false;
    }
  }
  profile() {
    return TIER_PROFILES[this.tier];
  }
  // ── data-driven input ───────────────────────────────────────────────────────
  /**
   * Feed model-authored text into one stream. Every drop, pulse and still-frame glyph
   * afterwards is taken from that stream exactly once: taking removes the characters, so
   * each one falls once.
   */
  emitText(text, stream = "text") {
    this.buffers[stream].push(text);
  }
  hasPendingText() {
    for (const stream of RAIN_STREAMS) if (this.buffers[stream].length > 0) return true;
    return false;
  }
  nextPendingStream(start) {
    for (let i = 0; i < RAIN_STREAMS.length; i += 1) {
      const stream = RAIN_STREAMS[(start + i) % RAIN_STREAMS.length];
      if (stream !== void 0 && this.buffers[stream].length > 0) return stream;
    }
    return void 0;
  }
  /** Take one chunk for a drop, rotating across streams that still have queued characters. */
  takeStreamText(count) {
    const stream = this.nextPendingStream(this.fillCursor);
    if (stream === void 0) return null;
    const chars = this.buffers[stream].take(count);
    if (chars === null) return null;
    this.fillCursor = (RAIN_STREAMS.indexOf(stream) + 1) % RAIN_STREAMS.length;
    return { stream, chars };
  }
  fillDrop(drop, count) {
    const next = this.takeStreamText(count);
    if (next === null) return false;
    drop.stream = next.stream;
    drop.content = next.chars;
    return true;
  }
  /**
   * Per-stream characters that were fed but have not fallen off the bottom yet: those riding
   * live drops or pulses plus those still queued. Used to hand unfinished rain over to a new
   * engine when the view is remounted, so nothing already fallen is rained a second time.
   */
  remainingStreams() {
    const remaining = { text: "", reasoning: "", tool: "" };
    for (const stream of RAIN_STREAMS) {
      const parts = [];
      for (const drop of this.drops) {
        if (drop.stream === stream && drop.content !== null) for (const ch of drop.content) parts.push(ch);
      }
      for (const pulse of this.pulses) {
        if (pulse.stream === stream && pulse.chars !== null) for (const ch of pulse.chars) parts.push(ch);
      }
      for (const ch of this.buffers[stream].pending()) parts.push(ch);
      remaining[stream] = parts.join("");
    }
    return remaining;
  }
  /** Remaining characters of one stream (defaults to the visible answer stream). */
  remainingText(stream = "text") {
    return this.remainingStreams()[stream];
  }
  /**
   * Spawn a short-lived "line pulse": 6–12 glyphs travelling 60–140 px while fading over
   * 420–650 ms. Rate-limited so bursts of text never become a strobe.
   */
  pulse(nowMs2) {
    if (this.reduced) return;
    if (nowMs2 - this.lastPulseAt < PULSE_RATE_MS) return;
    const stream = this.nextPendingStream(this.pulseCursor);
    if (stream === void 0) return;
    this.lastPulseAt = nowMs2;
    if (this.pulses.length >= MAX_PULSES) this.pulses.shift();
    const col = randomInt(0, this.cols - 1);
    const trail = randomInt(6, 12);
    const distance = MOTION.trailDropMinPx + Math.random() * (MOTION.trailDropMaxPx - MOTION.trailDropMinPx);
    const ttl = MOTION.trailFadeMinMs + Math.random() * (MOTION.trailFadeMaxMs - MOTION.trailFadeMinMs);
    const chars = this.buffers[stream].take(trail);
    if (chars === null) return;
    this.pulseCursor = (RAIN_STREAMS.indexOf(stream) + 1) % RAIN_STREAMS.length;
    const x = col * this.cellW;
    const y = Math.random() * Math.max(1, this.height - distance - trail * this.cellH) + trail * this.cellH;
    this.pulses.push({
      x,
      y,
      speed: distance / (ttl / 1e3),
      trail,
      seed: randomInt(1, 2147483e3),
      ageMs: 0,
      ttlMs: ttl,
      chars,
      stream
    });
  }
  /** Horizontal tearing shift: 120 ms on error entry, then at most 100 ms every 8–12 s. */
  triggerTear(nowMs2, durationMs) {
    const profile = this.profile();
    if (this.reduced || !profile.tear) return;
    this.tearUntil = Math.max(this.tearUntil, nowMs2 + durationMs);
    this.tearDuration = Math.max(1, durationMs);
    this.tearSeed = Math.imul(this.tearSeed, 1664525) + 1013904223 | 0;
  }
  setReduced(reduced) {
    this.reduced = reduced;
  }
  // ── population ──────────────────────────────────────────────────────────────
  resetDrop(drop, initial) {
    const p = this.params;
    const trailMin = Math.max(4, Math.round(p.trailMin));
    const trailMax = Math.max(trailMin, Math.round(p.trailMax));
    const trail = randomInt(trailMin, trailMax);
    const minSpeed = drop.far ? RAIN_BASE.farSpeedMin * (p.farSpeedMul / 0.5) * 0.5 : RAIN_BASE.speedMin;
    const maxSpeed = drop.far ? RAIN_BASE.farSpeedMax * (p.farSpeedMul / 0.5) * 0.5 : RAIN_BASE.speedMax;
    const spread = 1 + (Math.random() * 2 - 1) * RAIN_BASE.speedJitter;
    drop.trail = trail;
    drop.baseSpeed = (minSpeed + Math.random() * (maxSpeed - minSpeed)) * spread;
    drop.seed = randomInt(1, 2147483e3);
    drop.retiring = false;
    drop.jitter = !drop.far && p.jitterFraction > 0 && Math.random() < p.jitterFraction;
    drop.jitterHz = RAIN_BASE.errorJitterHzMin + Math.random() * (RAIN_BASE.errorJitterHzMax - RAIN_BASE.errorJitterHzMin);
    drop.jitterPhase = Math.random() * Math.PI * 2;
    drop.content = null;
    drop.stream = "text";
    this.fillDrop(drop, trail);
    if (initial) {
      drop.y = Math.random() * (this.height + trail * this.cellH * 0.5) - trail * this.cellH * 0.5;
    } else {
      drop.y = -trail * this.cellH - Math.random() * this.cellH * 2;
    }
  }
  createDrop(far, initial) {
    const drop = {
      far,
      col: randomInt(0, this.cols - 1),
      y: 0,
      baseSpeed: 150,
      trail: 16,
      seed: 1,
      content: null,
      stream: "text",
      retiring: false,
      jitter: false,
      jitterHz: 3,
      jitterPhase: 0
    };
    this.resetDrop(drop, initial);
    return drop;
  }
  adjustPopulation(desiredMain, desiredFar) {
    for (const far of [false, true]) {
      const desired = far ? desiredFar : desiredMain;
      let active = 0;
      for (const drop of this.drops) if (drop.far === far && !drop.retiring) active += 1;
      if (active < desired) {
        let need = desired - active;
        for (const drop of this.drops) {
          if (need <= 0) break;
          if (drop.far === far && drop.retiring) {
            drop.retiring = false;
            need -= 1;
          }
        }
        while (need > 0) {
          this.drops.push(this.createDrop(far, !this.initialised));
          need -= 1;
        }
      } else if (active > desired) {
        let excess = active - desired;
        for (const drop of this.drops) {
          if (excess <= 0) break;
          if (drop.far === far && !drop.retiring) {
            drop.retiring = true;
            excess -= 1;
          }
        }
      }
    }
    this.initialised = true;
  }
  // ── simulation ──────────────────────────────────────────────────────────────
  /** Advance the simulation by `dtSec` and draw the frame at `nowMs`. */
  step(dtSec, nowMs2) {
    this.lastNow = nowMs2;
    const profile = this.profile();
    const desiredMain = Math.round(this.cols * this.params.density * this.densityScale * profile.densityMul);
    const desiredFar = profile.farLayer ? Math.round(this.cols * this.params.farDensity * this.densityScale * profile.densityMul) : 0;
    this.adjustPopulation(desiredMain, desiredFar);
    if (this.hasPendingText()) {
      for (const drop of this.drops) {
        if (drop.content !== null) continue;
        if (!this.fillDrop(drop, drop.trail)) break;
        drop.y = -drop.trail * this.cellH - Math.random() * this.cellH * 2;
      }
    }
    if (this.params.jitterFraction > 1e-3 && profile.tear && !this.reduced) {
      if (this.nextPeriodicTearAt === 0) {
        this.nextPeriodicTearAt = nowMs2 + TEAR_PERIODIC_MIN_MS + Math.random() * (TEAR_PERIODIC_MAX_MS - TEAR_PERIODIC_MIN_MS);
      } else if (nowMs2 >= this.nextPeriodicTearAt) {
        this.triggerTear(nowMs2, TEAR_PERIODIC_DURATION_MS);
        this.nextPeriodicTearAt = nowMs2 + TEAR_PERIODIC_MIN_MS + Math.random() * (TEAR_PERIODIC_MAX_MS - TEAR_PERIODIC_MIN_MS);
      }
    } else {
      this.nextPeriodicTearAt = 0;
    }
    const speedMul = this.params.speedMul * this.speedScale;
    const kept = [];
    for (const drop of this.drops) {
      drop.y += drop.baseSpeed * speedMul * dtSec;
      if (drop.y - drop.trail * this.cellH > this.height + this.cellH) {
        if (drop.retiring) continue;
        this.resetDrop(drop, false);
      }
      kept.push(drop);
    }
    this.drops = kept;
    for (const pulse of this.pulses) pulse.ageMs += dtSec * 1e3;
    this.pulses = this.pulses.filter((pulse) => pulse.ageMs < pulse.ttlMs);
    this.draw(nowMs2);
  }
  // ── sprite sheets ───────────────────────────────────────────────────────────
  /**
   * Atlas set for one palette and one stream. Sheets hold only that stream's distinct
   * characters split into chunks of CONTENT_CHUNK_GLYPHS; just the chunk that received new
   * glyphs is repainted, at most once per CONTENT_REBUILD_MS (the very first build is immediate).
   */
  atlasFor(palette, stream, nowMs2) {
    let group = this.atlases.get(palette);
    if (group === void 0) {
      group = { text: emptyAtlasSet(), reasoning: emptyAtlasSet(), tool: emptyAtlasSet() };
      this.atlases.set(palette, group);
    }
    const set = group[stream];
    const buffer = this.buffers[stream];
    const version = buffer.version;
    if (set.contentVersion !== version) {
      const unique = buffer.uniqueChars;
      if (unique.length === 0) {
        set.contentVersion = version;
        return set;
      }
      const firstBuild = set.contentChunks.length === 0;
      if (!firstBuild && nowMs2 - set.builtAt <= CONTENT_REBUILD_MS) return set;
      const options = {
        cellW: this.cellW,
        cellH: this.cellH,
        fontSize: this.fontSize,
        dpr: this.dpr,
        glow: this.glowSetting
      };
      const chunkCount = Math.ceil(unique.length / CONTENT_CHUNK_GLYPHS);
      while (set.contentChunks.length > chunkCount) set.contentChunks.pop();
      const tint = streamTint(palette, stream);
      for (let c = 0; c < chunkCount; c += 1) {
        const existing = set.contentChunks[c];
        if (existing !== void 0 && existing.glyphCount === CONTENT_CHUNK_GLYPHS) continue;
        const chars = unique.slice(c * CONTENT_CHUNK_GLYPHS, (c + 1) * CONTENT_CHUNK_GLYPHS);
        const sheet = buildContentSheet(tint, chars, options);
        if (sheet !== null) set.contentChunks[c] = sheet;
      }
      set.contentVersion = version;
      set.builtAt = nowMs2;
    }
    return set;
  }
  /** Locate the sprite for one character inside the chunked text atlas. */
  resolveGlyph(stream, set, ch) {
    const index = this.buffers[stream].indexOf(ch);
    if (index === void 0) return null;
    const chunkIndex = Math.floor(index / CONTENT_CHUNK_GLYPHS);
    const sheet = set.contentChunks[chunkIndex];
    if (sheet === void 0) return null;
    const glyph = index - chunkIndex * CONTENT_CHUNK_GLYPHS;
    if (glyph < 0 || glyph >= sheet.glyphCount) return null;
    return { sheet, glyph };
  }
  /** Keep at most the two palettes a transition can touch; old ones are dropped. */
  pruneAtlases(keepA, keepB) {
    if (this.atlases.size <= 2) return;
    for (const key of this.atlases.keys()) {
      if (key !== keepA && key !== keepB) this.atlases.delete(key);
    }
  }
  // ── rendering ───────────────────────────────────────────────────────────────
  draw(nowMs2) {
    const ctx = this.ctx;
    if (ctx === null || this.width <= 0 || this.height <= 0) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const to = this.toPalette;
    if (to === null) return;
    const from = this.fromPalette ?? to;
    const blend = this.blend;
    this.pruneAtlases(from, to);
    const hasRain = this.hasContent();
    const layers = [];
    if (hasRain) {
      if (from === to || blend >= 1) layers.push({ palette: to, alpha: 1 });
      else if (blend <= 0) layers.push({ palette: from, alpha: 1 });
      else {
        layers.push({ palette: from, alpha: 1 - blend });
        layers.push({ palette: to, alpha: blend });
      }
    }
    ctx.globalCompositeOperation = "lighter";
    drawLaserGrid(ctx, {
      width: this.width,
      height: this.height,
      timeSec: nowMs2 / 1e3,
      from,
      to,
      blend,
      glow: this.glowSetting,
      params: this.laser
    });
    for (const layer of layers) this.drawWorld(ctx, layer.palette, layer.alpha, nowMs2);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
  }
  /**
   * True while any drop or pulse still carries characters. The pending queue may already be
   * empty while the last chunks are still on their way down; those must keep being drawn
   * until they leave the bottom. Once nothing carries characters the canvas stays blank.
   */
  hasContent() {
    for (const drop of this.drops) if (drop.content !== null) return true;
    for (const pulse of this.pulses) if (pulse.chars !== null) return true;
    return false;
  }
  drawWorld(ctx, palette, weight, nowMs2) {
    const profile = this.profile();
    const errorJitter = MODE_RAIN.error.jitterFraction;
    const jitterAmp = profile.jitter && errorJitter > 0 ? clamp013(this.params.jitterFraction / errorJitter) : 0;
    const tearF = profile.tear && nowMs2 < this.tearUntil && this.tearDuration > 0 ? clamp013((this.tearUntil - nowMs2) / this.tearDuration) : 0;
    const tearShiftMax = tearF > 0 ? Math.max(1, Math.round(4 * tearF)) : 0;
    const bucket = Math.floor(nowMs2 / TEAR_BUCKET_MS);
    const sets = {
      text: this.atlasFor(palette, "text", nowMs2),
      reasoning: this.atlasFor(palette, "reasoning", nowMs2),
      tool: this.atlasFor(palette, "tool", nowMs2)
    };
    for (const pass of [1, 0]) {
      const far = pass === 1;
      for (const drop of this.drops) {
        if (drop.far !== far) continue;
        this.drawColumn(ctx, sets[drop.stream], drop, far, weight, nowMs2, jitterAmp, tearShiftMax, bucket);
      }
    }
    this.drawPulses(ctx, sets, weight, nowMs2, bucket);
  }
  drawColumn(ctx, set, drop, far, weight, nowMs2, jitterAmp, tearShiftMax, bucket) {
    const xBase = drop.col * this.cellW;
    const trail = drop.trail;
    const content = drop.content;
    if (content === null) return;
    let jitter = 0;
    if (!far && jitterAmp > 0 && drop.jitter) {
      jitter = Math.sin(nowMs2 / 1e3 * Math.PI * 2 * drop.jitterHz + drop.jitterPhase) * RAIN_BASE.errorJitterPx * jitterAmp;
    }
    const layerAlpha = far ? 0.5 : 0.92;
    for (let i = 0; i < trail; i += 1) {
      const cellY = drop.y - i * this.cellH;
      if (cellY < -this.cellH || cellY > this.height) continue;
      const fromBottom = this.height - cellY;
      if (fromBottom <= 0) continue;
      const fadeTrail = Math.pow(1 - i / trail, 1.45);
      const fadeBottom = fromBottom >= BOTTOM_FADE_PX ? 1 : fromBottom / BOTTOM_FADE_PX;
      const alpha = fadeTrail * fadeBottom * layerAlpha * weight;
      if (alpha <= 0.012) continue;
      const ch = i < content.length ? content[content.length - 1 - i] : void 0;
      if (ch === void 0) continue;
      const sprite = this.resolveGlyph(drop.stream, set, ch);
      if (sprite === null) continue;
      const sheet = sprite.sheet;
      const row = variantRow(far, i, trail);
      const spriteRow = row >= 4 ? row - 4 : row;
      let offsetX = 0;
      if (tearShiftMax > 0) {
        const band = Math.floor((cellY + 8192) / TEAR_BAND_PX);
        offsetX = Math.round((hash012(this.tearSeed, band, bucket) * 2 - 1) * tearShiftMax);
      }
      ctx.globalAlpha = clamp013(alpha);
      ctx.drawImage(
        sheet.canvas,
        sprite.glyph * sheet.slotW,
        spriteRow * sheet.slotH,
        sheet.slotW,
        sheet.slotH,
        xBase + jitter + offsetX - sheet.padCss,
        cellY - sheet.padCss,
        this.cellW + sheet.padCss * 2,
        this.cellH + sheet.padCss * 2
      );
    }
  }
  drawPulses(ctx, sets, weight, nowMs2, bucket) {
    for (const pulse of this.pulses) {
      const progress = clamp013(pulse.ageMs / pulse.ttlMs);
      const fade = Math.pow(1 - progress, 1.2) * weight;
      if (fade <= 0.012) continue;
      const headY = pulse.y + pulse.speed * (pulse.ageMs / 1e3);
      const chars = pulse.chars;
      if (chars === null) continue;
      for (let i = 0; i < pulse.trail; i += 1) {
        const cellY = headY - i * this.cellH;
        if (cellY < -this.cellH || cellY > this.height) continue;
        const fromBottom = this.height - cellY;
        if (fromBottom <= 0) continue;
        const fadeBottom = fromBottom >= BOTTOM_FADE_PX ? 1 : fromBottom / BOTTOM_FADE_PX;
        const trailFade = Math.pow(1 - i / pulse.trail, 1.35);
        const alpha = fade * fadeBottom * trailFade * 0.9;
        if (alpha <= 0.012) continue;
        const ch = i < chars.length ? chars[chars.length - 1 - i] : void 0;
        if (ch === void 0) continue;
        const sprite = this.resolveGlyph(pulse.stream, sets[pulse.stream], ch);
        if (sprite === null) continue;
        const sheet = sprite.sheet;
        const row = variantRow(false, i, pulse.trail);
        const sweep = Math.round((hash012(pulse.seed, bucket, 7) * 2 - 1) * 1.5);
        ctx.globalAlpha = clamp013(alpha);
        ctx.drawImage(
          sheet.canvas,
          sprite.glyph * sheet.slotW,
          row * sheet.slotH,
          sheet.slotW,
          sheet.slotH,
          pulse.x + sweep - sheet.padCss,
          cellY - sheet.padCss,
          this.cellW + sheet.padCss * 2,
          this.cellH + sheet.padCss * 2
        );
      }
    }
  }
  /**
   * Static frame for reduced-motion / paused states: deterministic, sparse text columns per
   * stream (answer palette, violet reasoning, amber tool calls), no glow, no animation, no
   * decorative glyphs. Each stream paints its pending queue, or — once drained into drops —
   * its characters still falling on screen; when nothing remains the canvas stays blank.
   * The semantic colours and DOM panels stay intact.
   */
  renderStill() {
    const ctx = this.ctx;
    if (ctx === null || this.width <= 0 || this.height <= 0) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const palette = this.toPalette;
    if (palette === null) return;
    ctx.globalCompositeOperation = "lighter";
    drawLaserGrid(ctx, {
      width: this.width,
      height: this.height,
      timeSec: LASER_GRID.stillTimeSec,
      from: palette,
      to: palette,
      blend: 1,
      glow: this.glowSetting,
      params: this.laser
    });
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    const sources = [];
    for (const stream of RAIN_STREAMS) {
      const buffer = this.buffers[stream];
      if (buffer.length > 0) {
        sources.push({ stream, usePending: true, chars: [] });
        continue;
      }
      const inFlight = [];
      for (const drop of this.drops) {
        if (drop.stream === stream && drop.content !== null) for (const ch of drop.content) inFlight.push(ch);
      }
      for (const pulse of this.pulses) {
        if (pulse.stream === stream && pulse.chars !== null) for (const ch of pulse.chars) inFlight.push(ch);
      }
      if (inFlight.length > 0) sources.push({ stream, usePending: false, chars: inFlight });
    }
    if (sources.length === 0) return;
    const clock = clockNow();
    this.lastNow = clock;
    const sets = {
      text: this.atlasFor(palette, "text", clock),
      reasoning: this.atlasFor(palette, "reasoning", clock),
      tool: this.atlasFor(palette, "tool", clock)
    };
    if (sources.every((source) => sets[source.stream].contentChunks.length === 0)) return;
    for (let col = 0; col < this.cols; col += 1) {
      if (hash012(col, 17, 3) < 0.22) continue;
      const source = sources[col % sources.length];
      if (source === void 0) continue;
      const set = sets[source.stream];
      if (set.contentChunks.length === 0) continue;
      const buffer = this.buffers[source.stream];
      const total = source.usePending ? buffer.length : source.chars.length;
      if (total === 0) continue;
      const trail = 6 + Math.floor(hash012(col, 5, 9) * 9);
      const headY = hash012(col, 2, 7) * (this.height + 30) - 15;
      const start = Math.floor(hash012(col, 3, 5) * total);
      for (let i = 0; i < trail; i += 1) {
        const cellY = headY - i * this.cellH;
        if (cellY < -this.cellH || cellY > this.height) continue;
        const position = start + trail - 1 - i;
        const ch = source.usePending ? buffer.at(position) : source.chars[(position % total + total) % total];
        if (ch === void 0) continue;
        const sprite = this.resolveGlyph(source.stream, set, ch);
        if (sprite === null) continue;
        const sheet = sprite.sheet;
        const row = variantRow(false, i, trail);
        ctx.globalAlpha = Math.pow(1 - i / trail, 1.4) * STILL_ALPHA;
        ctx.drawImage(
          sheet.canvas,
          sprite.glyph * sheet.slotW,
          row * sheet.slotH,
          sheet.slotW,
          sheet.slotH,
          col * this.cellW - sheet.padCss,
          cellY - sheet.padCss,
          this.cellW + sheet.padCss * 2,
          this.cellH + sheet.padCss * 2
        );
      }
    }
    ctx.globalAlpha = 1;
  }
  /** Drop all references so a disposed session cannot keep drawing. */
  dispose() {
    this.drops = [];
    this.pulses = [];
    for (const stream of RAIN_STREAMS) this.buffers[stream].clear();
    this.fillCursor = 0;
    this.pulseCursor = 0;
    this.atlases.clear();
    this.fromPalette = null;
    this.toPalette = null;
    this.initialised = false;
  }
};

// src/client/engine/VisualStateController.ts
function progressAt(now, startedAt, durationMs) {
  if (!(durationMs > 0)) return 1;
  const raw = (now - startedAt) / durationMs;
  if (!(raw > 0)) return 0;
  return raw >= 1 ? 1 : raw;
}
function desiredRainParams(mode) {
  return MODE_RAIN[mode];
}
var PALETTE_SWITCH_MS = 220;
function samePalette(a, b) {
  if (a === b) return true;
  for (const role of PALETTE_ROLES) {
    if (a[role] !== b[role]) return false;
  }
  return true;
}
var VisualStateController = class {
  constructor(initial = "idle", palettes = PALETTES) {
    __publicField(this, "mode");
    __publicField(this, "theme", null);
    __publicField(this, "rain", null);
    __publicField(this, "enteredErrorAt", null);
    __publicField(this, "revision", 0);
    __publicField(this, "palettes");
    this.mode = initial;
    this.palettes = palettes;
  }
  get target() {
    return this.mode;
  }
  /**
   * Swap the colour set (user edits a stage colour). Returns false when every role already
   * matches, so unrelated config edits never restart a colour fade. When colours did change the
   * current on-screen palette (including a mid-flight mix) fades to the new target palette.
   */
  setPalettes(next, now) {
    const modes = ["idle", "active", "review", "error"];
    if (modes.every((mode) => samePalette(this.palettes[mode], next[mode]))) return false;
    const from = this.currentPalette(now);
    this.palettes = next;
    this.revision += 1;
    const to = next[this.mode];
    this.theme = samePalette(from, to) ? null : { from, to, startedAt: now, durationMs: PALETTE_SWITCH_MS };
    return true;
  }
  /** Palette currently on screen at `now` (no easing applied twice; already interpolated). */
  currentPalette(now) {
    const theme = this.theme;
    if (theme === null) return this.palettes[this.mode];
    const blend = EASINGS.standard(progressAt(now, theme.startedAt, theme.durationMs));
    return blend >= 1 ? theme.to : mixPalette(theme.from, theme.to, blend);
  }
  currentRain(now) {
    const rain = this.rain;
    if (rain === null) return desiredRainParams(this.mode);
    const blend = EASINGS.standard(progressAt(now, rain.startedAt, rain.durationMs));
    return blend >= 1 ? rain.to : mixRainParams(rain.from, rain.to, blend);
  }
  /**
   * Change the semantic target. Returns true only when the target actually changed, so a
   * repeated event for the same mode never replays an entrance animation.
   */
  setTarget(next, now) {
    if (next === this.mode) return false;
    const previous = this.mode;
    const fromPalette = this.currentPalette(now);
    const fromRain = this.currentRain(now);
    this.mode = next;
    this.revision += 1;
    if (next === "error") this.enteredErrorAt = now;
    else this.enteredErrorAt = null;
    const key = transitionKey(previous, next);
    const themeMs = THEME_MS[key];
    const targetPalette = this.palettes[next];
    this.theme = themeMs > 0 && !samePalette(fromPalette, targetPalette) ? { from: fromPalette, to: targetPalette, startedAt: now, durationMs: themeMs } : null;
    const rainMs = RAIN_MS[key];
    const toRain = desiredRainParams(next);
    this.rain = rainMs > 0 ? { from: fromRain, to: toRain, startedAt: now, durationMs: rainMs } : null;
    return true;
  }
  /** Jump straight to the target (reduced motion, or first paint of a restored session). */
  finish() {
    this.theme = null;
    this.rain = null;
  }
  snapshot(now) {
    const theme = this.theme;
    let themeState;
    let themeActive = false;
    if (theme === null) {
      const settled = this.palettes[this.mode];
      themeState = { from: settled, to: settled, blend: 1 };
    } else {
      const linear = progressAt(now, theme.startedAt, theme.durationMs);
      if (linear >= 1) {
        this.theme = null;
        const settled = this.palettes[this.mode];
        themeState = { from: settled, to: settled, blend: 1 };
      } else {
        themeActive = true;
        themeState = { from: theme.from, to: theme.to, blend: EASINGS.standard(linear) };
      }
    }
    const rain = this.rain;
    let rainParams;
    let rainActive = false;
    if (rain === null) {
      rainParams = desiredRainParams(this.mode);
    } else {
      const linear = progressAt(now, rain.startedAt, rain.durationMs);
      if (linear >= 1) {
        this.rain = null;
        rainParams = rain.to;
      } else {
        rainActive = true;
        rainParams = mixRainParams(rain.from, rain.to, EASINGS.standard(linear));
      }
    }
    return {
      target: this.mode,
      theme: themeState,
      rain: rainParams,
      themeActive,
      rainActive,
      enteredErrorAt: this.enteredErrorAt,
      revision: this.revision
    };
  }
};

// src/client/engine/RainDriver.ts
var MAX_PENDING_TEXT = 12e4;
function nowMs() {
  return typeof performance !== "undefined" && typeof performance.now === "function" ? performance.now() : Date.now();
}
var RainDriver = class {
  constructor(options) {
    __publicField(this, "canvas");
    __publicField(this, "engine");
    __publicField(this, "controller");
    __publicField(this, "governor");
    __publicField(this, "config");
    __publicField(this, "onTierChange");
    __publicField(this, "onTier", (tier) => {
      if (this.onTierChange !== void 0) this.onTierChange(tier);
    });
    __publicField(this, "root", null);
    __publicField(this, "rafId", 0);
    __publicField(this, "running", false);
    __publicField(this, "disposed", false);
    __publicField(this, "lastTickAt", 0);
    __publicField(this, "lastDrawAt", 0);
    __publicField(this, "lastRevisionSeen", 0);
    __publicField(this, "lastEnteredErrorAt", null);
    __publicField(this, "lastWrittenPaletteKey", "");
    __publicField(this, "pending", { text: "", reasoning: "", tool: "" });
    __publicField(this, "drainCursor", 0);
    __publicField(this, "cssW", 0);
    __publicField(this, "cssH", 0);
    __publicField(this, "reduced", false);
    __publicField(this, "hidden", false);
    __publicField(this, "offscreen", false);
    __publicField(this, "listeners", []);
    __publicField(this, "resizeObserver", null);
    __publicField(this, "intersectionObserver", null);
    __publicField(this, "mediaQuery", null);
    __publicField(this, "tick", (now) => {
      if (!this.running || this.disposed) return;
      this.rafId = requestAnimationFrame(this.tick);
      const rawDt = this.lastTickAt === 0 ? 0 : now - this.lastTickAt;
      this.lastTickAt = now;
      const cap = this.effectiveCap();
      const minInterval = 1e3 / cap - 0.5;
      if (this.lastDrawAt !== 0 && now - this.lastDrawAt < minInterval) return;
      if (rawDt > 0 && this.config.quality === "auto" && this.config.motion.fpsCap >= 60) {
        const downgraded = this.governor.observe(rawDt, now);
        if (downgraded !== null) {
          this.configureEngine();
          this.resizeCanvas();
          this.onTier(downgraded);
        }
      }
      const dtSec = this.lastDrawAt === 0 ? 0 : Math.min(0.1, (now - this.lastDrawAt) / 1e3);
      this.lastDrawAt = now;
      this.drainText(now);
      const snap = this.controller.snapshot(now);
      if (snap.target === "error" && snap.enteredErrorAt !== null && snap.enteredErrorAt !== this.lastEnteredErrorAt) {
        this.lastEnteredErrorAt = snap.enteredErrorAt;
        this.engine.triggerTear(now, MOTION.errorTearInMs);
      } else if (snap.target !== "error") {
        this.lastEnteredErrorAt = null;
      }
      this.engine.setParams(snap.rain);
      this.engine.setAppearance(snap.theme.from, snap.theme.to, snap.theme.blend);
      this.syncRootTheme(snap, false);
      this.engine.step(dtSec, now);
    });
    this.canvas = options.canvas;
    this.config = options.config;
    this.onTierChange = options.onTierChange;
    this.engine = new RainEngine(options.canvas);
    this.controller = new VisualStateController(options.initialMode ?? "idle", palettesFromColors(options.config.appearance.colors));
    this.governor = new QualityGovernor(options.config.quality);
    this.reduced = this.computeReduced();
    this.engine.setReduced(this.reduced);
    this.configureEngine();
    this.lastRevisionSeen = 0;
  }
  // ── public controls ─────────────────────────────────────────────────────────
  get tier() {
    return this.governor.current;
  }
  get isReduced() {
    return this.reduced;
  }
  /** Root element that carries the `--tm-*` palette custom properties (the stage root). */
  attachRoot(root) {
    this.root = root;
    this.lastWrittenPaletteKey = "";
    this.syncStaticNow();
  }
  setConfig(config) {
    const previous = this.config;
    this.config = config;
    const before = this.governor.current;
    if (config.quality !== previous.quality) {
      this.governor = new QualityGovernor(config.quality);
      if (config.quality === "auto") this.governor.setQuality("auto");
    }
    const tierAfter = this.governor.current;
    this.configureEngine();
    if (tierAfter !== before) {
      this.resizeCanvas();
      this.onTier(tierAfter);
    }
    const reducedNow = this.computeReduced();
    const reducedChanged = reducedNow !== this.reduced;
    if (reducedChanged) {
      this.reduced = reducedNow;
      this.engine.setReduced(reducedNow);
      if (reducedNow) this.flushPendingIntoEngine();
    }
    const palettesChanged = this.controller.setPalettes(palettesFromColors(config.appearance.colors), nowMs());
    if (this.reduced && (reducedChanged || palettesChanged)) {
      this.paintStatic();
    } else {
      this.syncStaticNow();
    }
    this.refreshRunState();
  }
  setMode(mode) {
    if (this.disposed) return;
    const now = nowMs();
    const changed = this.controller.setTarget(mode, now);
    if (!changed) return;
    if (this.reduced) this.paintStatic();
  }
  /** Feed freshly arrived model-authored text into one rain stream. */
  emitText(text, stream = "text") {
    if (this.disposed || text.length === 0) return;
    if (this.reduced) {
      this.engine.emitText(text, stream);
      this.engine.renderStill();
      return;
    }
    let pending = this.pending[stream] + text;
    if (pending.length > MAX_PENDING_TEXT) pending = pending.slice(-MAX_PENDING_TEXT);
    this.pending[stream] = pending;
    if (!this.running) this.drainText(nowMs());
  }
  /**
   * Feed model-authored text that already existed (mount, session switch, history load).
   * It goes straight into the rain buffer without pacing or line pulses, so the rain spells
   * the session's output immediately; an empty string seeds nothing.
   */
  seedText(text, stream = "text") {
    if (this.disposed || text.length === 0) return;
    this.engine.emitText(text, stream);
    if (this.reduced) this.engine.renderStill();
  }
  /**
   * Per-stream characters already fed that have not finished falling (queued, in drops or in pulses).
   * A remount can seed exactly this remainder instead of replaying the whole history.
   */
  remainingStreams() {
    return this.engine.remainingStreams();
  }
  /** Remaining characters of one stream (defaults to the visible answer stream). */
  remainingText(stream = "text") {
    return this.engine.remainingText(stream);
  }
  /** Move any queued streaming text into the engine when the loop stops (reduced motion). */
  flushPendingIntoEngine() {
    for (const stream of RAIN_STREAMS) {
      const pending = this.pending[stream];
      if (pending.length === 0) continue;
      this.engine.emitText(pending, stream);
      this.pending[stream] = "";
    }
  }
  /** Start observing the canvas and, when motion is allowed, start the single rAF loop. */
  start() {
    if (this.disposed) return;
    this.observe();
    this.resizeCanvas();
    this.refreshRunState();
  }
  stop() {
    this.cancelLoop();
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.cancelLoop();
    for (const off of this.listeners) off();
    this.listeners = [];
    if (this.resizeObserver !== null) this.resizeObserver.disconnect();
    if (this.intersectionObserver !== null) this.intersectionObserver.disconnect();
    this.resizeObserver = null;
    this.intersectionObserver = null;
    this.engine.dispose();
    this.pending = { text: "", reasoning: "", tool: "" };
    this.drainCursor = 0;
  }
  // ── environment observation ─────────────────────────────────────────────────
  computeReduced() {
    const setting = this.config.motion.reducedMotion;
    if (setting === "on") return true;
    if (setting === "off") return false;
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }
  observe() {
    if (typeof window === "undefined") return;
    try {
      const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
      this.mediaQuery = mq;
      const onReduced = () => this.handleReducedChange();
      if (typeof mq.addEventListener === "function") {
        mq.addEventListener("change", onReduced);
        this.listeners.push(() => mq.removeEventListener("change", onReduced));
      }
    } catch {
      this.mediaQuery = null;
    }
    if (typeof document !== "undefined") {
      this.hidden = document.visibilityState === "hidden";
      const onVisibility = () => {
        this.hidden = document.visibilityState === "hidden";
        this.refreshRunState();
      };
      document.addEventListener("visibilitychange", onVisibility);
      this.listeners.push(() => document.removeEventListener("visibilitychange", onVisibility));
    }
    const onResize = () => this.resizeCanvas();
    window.addEventListener("resize", onResize);
    this.listeners.push(() => window.removeEventListener("resize", onResize));
    if (typeof ResizeObserver !== "undefined") {
      try {
        const ro = new ResizeObserver(onResize);
        ro.observe(this.canvas);
        this.resizeObserver = ro;
      } catch {
        this.resizeObserver = null;
      }
    }
    if (typeof IntersectionObserver !== "undefined") {
      try {
        const io = new IntersectionObserver((entries) => {
          const entry = entries[entries.length - 1];
          if (entry !== void 0) {
            this.offscreen = !(entry.isIntersecting || entry.intersectionRatio > 0);
            this.refreshRunState();
          }
        });
        io.observe(this.canvas);
        this.intersectionObserver = io;
      } catch {
        this.intersectionObserver = null;
      }
    }
    const fonts = document.fonts;
    if (fonts !== void 0 && typeof fonts.ready?.then === "function") {
      const onFonts = () => {
        this.engine.invalidateFonts();
        if (this.reduced) this.engine.renderStill();
      };
      fonts.ready.then(onFonts).catch(() => void 0);
      if (typeof fonts.addEventListener === "function") {
        fonts.addEventListener("loadingdone", onFonts);
        this.listeners.push(() => fonts.removeEventListener("loadingdone", onFonts));
      }
    }
  }
  handleReducedChange() {
    const next = this.computeReduced();
    if (next === this.reduced) return;
    this.reduced = next;
    this.engine.setReduced(next);
    if (next) {
      this.flushPendingIntoEngine();
      this.paintStatic();
    }
    this.refreshRunState();
  }
  shouldAnimate() {
    if (this.disposed || this.reduced) return false;
    if (this.config.motion.pauseWhenHidden && (this.hidden || this.offscreen)) return false;
    if (typeof document !== "undefined" && document.visibilityState === "hidden") return false;
    return true;
  }
  refreshRunState() {
    if (this.shouldAnimate()) {
      if (!this.running) this.startLoop();
    } else {
      this.cancelLoop();
      if (this.reduced) {
        this.flushPendingIntoEngine();
        this.paintStatic();
      }
    }
  }
  // ── sizing ──────────────────────────────────────────────────────────────────
  resizeCanvas() {
    if (this.disposed) return;
    let width = 0;
    let height = 0;
    try {
      const rect = this.canvas.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
    } catch {
      width = 0;
      height = 0;
    }
    if (!(width > 0) || !(height > 0)) {
      width = typeof window !== "undefined" ? window.innerWidth : 0;
      height = typeof window !== "undefined" ? window.innerHeight : 0;
    }
    if (!(width > 0) || !(height > 0)) return;
    if (Math.abs(width - this.cssW) < 0.5 && Math.abs(height - this.cssH) < 0.5) return;
    this.cssW = width;
    this.cssH = height;
    this.engine.resize(width, height);
    if (this.reduced) this.paintStatic();
  }
  // ── engine configuration ────────────────────────────────────────────────────
  configureEngine() {
    const tier = this.governor.current;
    const profile = TIER_PROFILES[tier];
    const glowSetting = this.config.appearance.glow;
    const glowOn = !this.reduced && tier !== "low" && (glowSetting === "auto" ? profile.glow : glowSetting === "on");
    this.engine.configure({
      densityScale: this.config.appearance.densityScale,
      speedScale: this.config.appearance.speedScale,
      glyphScale: this.config.appearance.glyphScale,
      tier,
      glowOn,
      laser: tuneLaserGrid(this.config.appearance.grid)
    });
  }
  // ── loop ────────────────────────────────────────────────────────────────────
  startLoop() {
    this.running = true;
    this.lastTickAt = 0;
    this.lastDrawAt = 0;
    this.rafId = requestAnimationFrame(this.tick);
  }
  cancelLoop() {
    this.running = false;
    if (this.rafId !== 0) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }
  effectiveCap() {
    const cfgCap = this.config.motion.fpsCap;
    const tierCap = TIER_PROFILES[this.governor.current].fpsCap;
    return tierCap === null ? cfgCap : Math.min(cfgCap, tierCap);
  }
  drainText(now) {
    const active = [];
    for (const stream of RAIN_STREAMS) {
      if (this.pending[stream].length > 0) active.push(stream);
    }
    if (active.length === 0) return;
    const share = Math.ceil(RAIN_BASE.maxCharsPerFrame / active.length);
    let emitted = false;
    for (let i = 0; i < active.length; i += 1) {
      const stream = active[(this.drainCursor + i) % active.length];
      if (stream === void 0) continue;
      const pending = this.pending[stream];
      const take = Math.min(share, pending.length);
      if (take <= 0) continue;
      const chunk = pending.slice(0, take);
      this.pending[stream] = pending.slice(take);
      this.engine.emitText(chunk, stream);
      emitted = true;
    }
    this.drainCursor = (this.drainCursor + 1) % active.length;
    if (emitted) this.engine.pulse(now);
  }
  // ── CSS palette sync ────────────────────────────────────────────────────────
  syncRootTheme(snap, staticOnly) {
    const root = this.root;
    if (root === null) return;
    try {
      if (staticOnly || !snap.themeActive) {
        const palette = snap.theme.to;
        const key = `settled:${snap.target}:${snap.revision}`;
        if (key !== this.lastWrittenPaletteKey) {
          writePaletteToStyle(root.style, palette);
          this.lastWrittenPaletteKey = key;
        }
      } else {
        const mixed = mixPalette(snap.theme.from, snap.theme.to, snap.theme.blend);
        writePaletteToStyle(root.style, mixed);
        this.lastWrittenPaletteKey = "";
      }
    } catch {
    }
  }
  syncStaticNow() {
    if (this.root === null) return;
    const now = nowMs();
    const snap = this.controller.snapshot(now);
    if (this.reduced) {
      this.engine.setAppearance(snap.theme.from, snap.theme.to, snap.theme.blend);
      this.syncRootTheme({ ...snap, themeActive: false }, true);
    } else {
      this.syncRootTheme(snap, false);
    }
  }
  /** Paint the deterministic still frame (reduced motion / paused): palette, canvas and CSS vars together. */
  paintStatic() {
    this.controller.finish();
    const now = nowMs();
    const snap = this.controller.snapshot(now);
    this.engine.setAppearance(snap.theme.from, snap.theme.to, snap.theme.blend);
    this.engine.renderStill();
    this.syncRootTheme({ ...snap, themeActive: false }, true);
  }
};

// src/client/hooks/useMatrixModel.ts
var import_react4 = require("react");

// src/shared/config.ts
var CONFIG_LIMITS = {
  speedScale: { min: 0.5, max: 1.5, fallback: 1 },
  densityScale: { min: 0.4, max: 1, fallback: 1 },
  glyphScale: { min: 0.5, max: 2, fallback: 1 },
  waveAmplitude: { min: 0, max: 3, fallback: 1 },
  waveSpeed: { min: 0, max: 3, fallback: 1 },
  spacingScale: { min: 0.5, max: 2, fallback: 1 }
};
var DEFAULT_STAGE_COLORS = {
  idle: "#10B981",
  active: "#1E90FF",
  review: "#EAB308",
  error: "#E0243D"
};
var DEFAULT_GRID_TUNING = {
  waveAmplitude: 1,
  waveSpeed: 1,
  spacingScale: 1
};
var DEFAULT_CONFIG = {
  appearance: {
    speedScale: 1,
    densityScale: 1,
    glyphScale: 1,
    glow: "auto",
    colors: { ...DEFAULT_STAGE_COLORS },
    grid: { ...DEFAULT_GRID_TUNING }
  },
  motion: {
    reducedMotion: "system",
    pauseWhenHidden: true,
    fpsCap: 60
  },
  quality: "auto",
  review: {
    presentation: "floating"
  },
  error: {
    detailsExpanded: false
  }
};
function isRecord4(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function unwrapVolatile(value) {
  if (typeof value === "object" && value !== null && typeof value.get === "function") {
    try {
      return value.get();
    } catch {
      return void 0;
    }
  }
  return value;
}
function section(raw, key) {
  const value = unwrapVolatile(raw[key]);
  return isRecord4(value) ? value : {};
}
function pickNumber(raw, limit) {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return limit.fallback;
  return Math.min(limit.max, Math.max(limit.min, raw));
}
function pickEnum(raw, allowed, fallback) {
  return (typeof raw === "string" || typeof raw === "number") && allowed.includes(raw) ? raw : fallback;
}
function pickBoolean(raw, fallback) {
  return typeof raw === "boolean" ? raw : fallback;
}
var HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
function pickColor(raw, fallback) {
  return typeof raw === "string" && HEX_COLOR.test(raw.trim()) ? raw.trim().toUpperCase() : fallback;
}
function normalizeConfig(raw) {
  const unwrapped = unwrapVolatile(raw);
  const root = isRecord4(unwrapped) ? unwrapped : {};
  const appearance = section(root, "appearance");
  const colors = section(appearance, "colors");
  const grid = section(appearance, "grid");
  const motion = section(root, "motion");
  const review = section(root, "review");
  const error = section(root, "error");
  const defaults = DEFAULT_CONFIG;
  return {
    appearance: {
      speedScale: pickNumber(appearance.speedScale, CONFIG_LIMITS.speedScale),
      densityScale: pickNumber(appearance.densityScale, CONFIG_LIMITS.densityScale),
      glyphScale: pickNumber(appearance.glyphScale, CONFIG_LIMITS.glyphScale),
      glow: pickEnum(appearance.glow, ["auto", "on", "off"], defaults.appearance.glow),
      colors: {
        idle: pickColor(colors.idle, defaults.appearance.colors.idle),
        active: pickColor(colors.active, defaults.appearance.colors.active),
        review: pickColor(colors.review, defaults.appearance.colors.review),
        error: pickColor(colors.error, defaults.appearance.colors.error)
      },
      grid: {
        waveAmplitude: pickNumber(grid.waveAmplitude, CONFIG_LIMITS.waveAmplitude),
        waveSpeed: pickNumber(grid.waveSpeed, CONFIG_LIMITS.waveSpeed),
        spacingScale: pickNumber(grid.spacingScale, CONFIG_LIMITS.spacingScale)
      }
    },
    motion: {
      reducedMotion: pickEnum(motion.reducedMotion, ["system", "on", "off"], defaults.motion.reducedMotion),
      pauseWhenHidden: pickBoolean(motion.pauseWhenHidden, defaults.motion.pauseWhenHidden),
      fpsCap: pickEnum(motion.fpsCap, [30, 60], defaults.motion.fpsCap)
    },
    quality: pickEnum(root.quality, ["auto", "high", "medium", "low"], defaults.quality),
    review: {
      presentation: pickEnum(review.presentation, ["floating", "modal"], defaults.review.presentation)
    },
    error: {
      detailsExpanded: pickBoolean(error.detailsExpanded, defaults.error.detailsExpanded)
    }
  };
}

// src/shared/protocol.ts
var MATRIX_PROJECTION_KEY = "thematrix";

// src/client/hooks/useMatrixModel.ts
var EMPTY_ORDER = [];
var EMPTY_CHAT = { order: EMPTY_ORDER, nodes: { get: () => void 0 } };
var EMPTY_SESSION = {};
function fallbackUseChat(selector) {
  return selector(EMPTY_CHAT);
}
function fallbackUseSession(selector) {
  return selector(EMPTY_SESSION);
}
function fallbackUseProjection(_key) {
  return void 0;
}
function isRecord5(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function isApproval(value) {
  return isRecord5(value) && typeof value.id === "string" && typeof value.toolName === "string";
}
function isPendingQuestion(value) {
  return isRecord5(value) && typeof value.callId === "string" && Array.isArray(value.questions);
}
function readApprovals(wire) {
  if (!isRecord5(wire) || !Array.isArray(wire.pending)) return [];
  return wire.pending.filter(isApproval);
}
function readPendingQuestions(projection) {
  if (!isRecord5(projection) || !Array.isArray(projection.active)) return [];
  return projection.active.filter(isPendingQuestion);
}
function useMatrixModel(deps) {
  const useChat = deps.useChat ?? fallbackUseChat;
  const useSession = deps.useSession ?? fallbackUseSession;
  const useProjection = deps.useProjection ?? fallbackUseProjection;
  const chatRaw = useChat((snapshot) => snapshot);
  const chat = chatRaw ?? EMPTY_CHAT;
  const sessionRaw = useSession((snapshot) => snapshot);
  const session = sessionRaw ?? EMPTY_SESSION;
  const wire = useProjection(MATRIX_PROJECTION_KEY);
  const questions = useProjection("userQuestions");
  const config = (0, import_react4.useMemo)(() => normalizeConfig(isRecord5(wire) ? wire.config : void 0), [wire]);
  const approvals = (0, import_react4.useMemo)(() => readApprovals(wire), [wire]);
  const pendingQuestions = (0, import_react4.useMemo)(() => readPendingQuestions(questions), [questions]);
  const reviewItems = (0, import_react4.useMemo)(() => buildReviewItems(approvals, pendingQuestions), [approvals, pendingQuestions]);
  const order = Array.isArray(chat.order) ? chat.order : EMPTY_ORDER;
  const getNode = (0, import_react4.useMemo)(() => (key) => {
    try {
      return chat.nodes?.get(key);
    } catch {
      return void 0;
    }
  }, [chat]);
  const entries = (0, import_react4.useMemo)(() => selectEntries(order, getNode), [order, getNode, chat]);
  const streaming = (0, import_react4.useMemo)(() => isStreaming(order, getNode), [order, getNode, chat]);
  const scan = (0, import_react4.useMemo)(() => scanErrors(order, getNode, session.openError), [order, getNode, session.openError, chat]);
  const activity = (0, import_react4.useMemo)(() => deriveActivity({
    order,
    getNode,
    sessionRunning: session.running === true,
    ...scan.retry !== void 0 ? { retry: scan.retry } : {}
  }), [order, getNode, session.running, scan.retry, chat]);
  const completion = (0, import_react4.useMemo)(() => {
    if (activity.kind !== "idle") return void 0;
    return selectCompletion(order, getNode, { sessionRunning: session.running === true });
  }, [order, getNode, chat, activity.kind, session.running]);
  const mode = deriveMode({
    hasPendingReviews: reviewItems.length > 0,
    hasActiveError: scan.activeError !== void 0,
    isActive: activity.kind !== "idle"
  });
  return {
    chat,
    session,
    order,
    entries,
    streaming,
    activity,
    ...scan.activeError !== void 0 ? { error: scan.activeError } : {},
    ...scan.retry !== void 0 ? { retry: scan.retry } : {},
    reviewItems,
    ...completion !== void 0 ? { completion } : {},
    mode,
    config,
    getNode
  };
}

// src/client/hooks/useLiveConfig.ts
var import_react5 = require("react");

// src/client/config/configForm.ts
var MATRIX_CONFIG_NAMESPACE = "dsh-the-matrix";
var MATRIX_CONFIG_ROW_KEY = "dsh-the-matrix#dsh-the-matrix";
function isFunction(value) {
  return typeof value === "function";
}
function isConfigFormsLike(value) {
  if (typeof value !== "object" || value === null) return false;
  const record = value;
  return isFunction(record.get) && isFunction(record.whileServed);
}
var UNAVAILABLE_CONFIG_SNAPSHOT = Object.freeze({
  status: "unavailable",
  value: void 0,
  base: void 0,
  user: void 0,
  revision: void 0,
  writable: false
});
function mergeLiveConfig(base, snapshot) {
  if (snapshot.status !== "ready" || snapshot.value === void 0) return base;
  const value = snapshot.value;
  if (typeof value !== "object" || value === null || Array.isArray(value)) return base;
  const appearance = value.appearance;
  if (appearance === void 0) return base;
  return normalizeConfig({ ...base, appearance });
}

// src/client/hooks/useLiveConfig.ts
var NOOP_SUBSCRIBE = () => void 0;
function useLiveConfig(base, form) {
  const snapshot = (0, import_react5.useSyncExternalStore)(
    (onStoreChange) => form === null ? NOOP_SUBSCRIBE : form.subscribe(onStoreChange),
    () => form === null ? UNAVAILABLE_CONFIG_SNAPSHOT : form.getSnapshot(),
    () => UNAVAILABLE_CONFIG_SNAPSHOT
  );
  return (0, import_react5.useMemo)(() => mergeLiveConfig(base, snapshot), [base, snapshot]);
}

// src/client/hooks/useReducedMotion.ts
var import_react6 = require("react");
function systemPrefersReduced() {
  try {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}
function useReducedMotion(setting) {
  const [system, setSystem] = (0, import_react6.useState)(systemPrefersReduced);
  (0, import_react6.useEffect)(() => {
    if (setting !== "system") return void 0;
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return void 0;
    let mq;
    try {
      mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    } catch {
      return void 0;
    }
    const onChange = () => setSystem(mq.matches);
    setSystem(mq.matches);
    if (typeof mq.addEventListener === "function") {
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    }
    return void 0;
  }, [setting]);
  if (setting === "on") return true;
  if (setting === "off") return false;
  return system;
}

// src/client/MatrixView.tsx
var import_jsx_runtime7 = require("react/jsx-runtime");
var rainLedgers = /* @__PURE__ */ new Map();
var MAX_RAIN_LEDGERS = 8;
var completionLedger = createCompletionLedger();
function ledgerKey(sessionId) {
  return sessionId ?? "none";
}
function loadRainLedger(key) {
  const ledger = rainLedgers.get(key);
  if (ledger === void 0) return void 0;
  rainLedgers.delete(key);
  rainLedgers.set(key, ledger);
  return ledger;
}
function saveRainLedger(key, remaining, texts) {
  rainLedgers.delete(key);
  rainLedgers.set(key, { remaining: { ...remaining }, texts: new Map(texts) });
  while (rainLedgers.size > MAX_RAIN_LEDGERS) {
    const oldest = rainLedgers.keys().next().value;
    if (oldest === void 0) break;
    rainLedgers.delete(oldest);
  }
}
function MatrixView(props) {
  const { t, sessionId } = props;
  const model = useMatrixModel({ useChat: props.useChat, useSession: props.useSession, useProjection: props.useProjection });
  const config = useLiveConfig(model.config, props.configForm ?? null);
  const { streaming, reviewItems, getNode, activity } = model;
  const rootRef = (0, import_react7.useRef)(null);
  const canvasRef = (0, import_react7.useRef)(null);
  const driverRef = (0, import_react7.useRef)(null);
  const [flashKey, setFlashKey] = (0, import_react7.useState)(0);
  const [dismissedErrorId, setDismissedErrorId] = (0, import_react7.useState)(null);
  const [liveCompletion, setLiveCompletion] = (0, import_react7.useState)(void 0);
  const [dismissedCompletionId, setDismissedCompletionId] = (0, import_react7.useState)(null);
  const [announce, setAnnounce] = (0, import_react7.useState)("");
  const feedRef = (0, import_react7.useRef)({ session: void 0, primed: false, texts: /* @__PURE__ */ new Map() });
  const [toolFlash, setToolFlash] = (0, import_react7.useState)(null);
  const toolFlashRef = (0, import_react7.useRef)({ session: void 0, latestId: void 0, primed: false, timer: void 0 });
  const reduced = useReducedMotion(config.motion.reducedMotion);
  const activeError = model.error !== void 0 && model.error.id !== dismissedErrorId ? model.error : void 0;
  const mode = deriveMode({
    hasPendingReviews: reviewItems.length > 0,
    hasActiveError: activeError !== void 0,
    // Only real assistant work (thinking, generating, tools, retrying, processing) turns the stage blue.
    isActive: activity.kind !== "idle"
  });
  const presentation = describeActivity(activity, toolFlash ?? void 0, t);
  const showActivity = (mode === "idle" || mode === "active") && presentation !== void 0;
  const completionView = deriveCompletionVisibility({
    mode,
    current: model.completion,
    live: liveCompletion,
    dismissedId: dismissedCompletionId
  });
  const completionOpen = completionView.open;
  const latestRef = (0, import_react7.useRef)({ config, mode });
  latestRef.current = { config, mode };
  (0, import_react7.useEffect)(() => {
    const canvas = canvasRef.current;
    if (canvas === null) return void 0;
    const driver = new RainDriver({
      canvas,
      config: latestRef.current.config,
      initialMode: latestRef.current.mode
    });
    driver.attachRoot(rootRef.current);
    driverRef.current = driver;
    prevModeRef.current = latestRef.current.mode;
    driver.start();
    return () => {
      const feed = feedRef.current;
      if (feed.session === sessionId) {
        saveRainLedger(ledgerKey(sessionId), driver.remainingStreams(), feed.texts);
        feed.primed = false;
      }
      driverRef.current = null;
      driver.dispose();
    };
  }, [sessionId]);
  const prevModeRef = (0, import_react7.useRef)(null);
  (0, import_react7.useEffect)(() => {
    const driver = driverRef.current;
    if (driver !== null) driver.setConfig(config);
  }, [config]);
  (0, import_react7.useEffect)(() => {
    const driver = driverRef.current;
    const previous = prevModeRef.current;
    if (driver !== null) driver.setMode(mode);
    if (mode === "error" && previous !== null && previous !== "error") setFlashKey((k) => k + 1);
    prevModeRef.current = mode;
  }, [mode, sessionId]);
  const prevReviewIdsRef = (0, import_react7.useRef)(null);
  const reviewSessionRef = (0, import_react7.useRef)(void 0);
  (0, import_react7.useEffect)(() => {
    const ids = reviewItems.map((item) => item.id);
    const prev = prevReviewIdsRef.current;
    prevReviewIdsRef.current = ids;
    if (prev === null || reviewSessionRef.current !== sessionId) {
      reviewSessionRef.current = sessionId;
      return;
    }
    let added = 0;
    for (const id of ids) if (!prev.includes(id)) added += 1;
    if (added > 0) setAnnounce(t("a11y.reviewAdded", { n: added }));
  }, [reviewItems, sessionId, t]);
  (0, import_react7.useEffect)(() => {
    setDismissedErrorId(null);
    setDismissedCompletionId(null);
    setAnnounce("");
    prevReviewIdsRef.current = null;
  }, [sessionId]);
  const completionTrackRef = (0, import_react7.useRef)({ session: void 0, primed: false, seenId: void 0 });
  (0, import_react7.useEffect)(() => {
    const current = model.completion;
    const slot = completionTrackRef.current;
    if (!slot.primed || slot.session !== sessionId) {
      slot.primed = true;
      slot.session = sessionId;
      slot.seenId = current?.id;
      const saved = completionLedger.load(sessionId);
      if (saved !== void 0 && current?.id === saved.result.id) {
        setLiveCompletion(saved.result);
        setDismissedCompletionId(saved.dismissed ? saved.result.id : null);
      } else {
        setLiveCompletion(void 0);
        setDismissedCompletionId(null);
      }
      return;
    }
    if (slot.seenId === current?.id) return;
    slot.seenId = current?.id;
    if (current === void 0) {
      completionLedger.clear(sessionId);
      setLiveCompletion(void 0);
      setDismissedCompletionId(null);
      return;
    }
    completionLedger.save(sessionId, { result: current, dismissed: false });
    setDismissedCompletionId(null);
    setLiveCompletion(current);
  }, [model.completion, sessionId]);
  (0, import_react7.useEffect)(() => {
    if (mode !== "review" && mode !== "error") return;
    setDismissedCompletionId(model.completion?.id ?? null);
    if (liveCompletion !== void 0) {
      completionLedger.save(sessionId, { result: liveCompletion, dismissed: true });
    }
  }, [mode, model.completion?.id, liveCompletion, sessionId]);
  (0, import_react7.useEffect)(() => {
    if (!completionOpen) return;
    setAnnounce(t("completion.announce"));
  }, [completionOpen, liveCompletion?.id, t]);
  (0, import_react7.useEffect)(() => {
    const slot = toolFlashRef.current;
    const latest = activity.latestToolResult;
    const latestId = latest?.id;
    const clearTimer = () => {
      if (slot.timer !== void 0) {
        window.clearTimeout(slot.timer);
        slot.timer = void 0;
      }
    };
    if (!slot.primed || slot.session !== sessionId) {
      slot.primed = true;
      slot.session = sessionId;
      slot.latestId = latestId;
      clearTimer();
      setToolFlash(null);
      return;
    }
    if (latestId === slot.latestId) return;
    slot.latestId = latestId;
    clearTimer();
    if (latest === void 0) {
      setToolFlash(null);
      return;
    }
    setToolFlash(latest);
    slot.timer = window.setTimeout(() => {
      slot.timer = void 0;
      setToolFlash(null);
    }, MOTION.toolFlashMs);
  }, [activity.latestToolResult, sessionId]);
  (0, import_react7.useEffect)(() => {
    if (mode === "idle" || mode === "active") return;
    const slot = toolFlashRef.current;
    if (slot.timer !== void 0) {
      window.clearTimeout(slot.timer);
      slot.timer = void 0;
    }
    setToolFlash(null);
  }, [mode]);
  (0, import_react7.useEffect)(() => () => {
    const slot = toolFlashRef.current;
    if (slot.timer !== void 0) {
      window.clearTimeout(slot.timer);
      slot.timer = void 0;
    }
  }, []);
  (0, import_react7.useEffect)(() => {
    const root = rootRef.current;
    if (root === null) return void 0;
    const card = root.querySelector("[data-tm-error]");
    if (card === null) {
      root.style.removeProperty("--tm-error-height");
      return void 0;
    }
    const publish = () => {
      root.style.setProperty("--tm-error-height", `${Math.ceil(card.getBoundingClientRect().height)}px`);
    };
    publish();
    if (typeof ResizeObserver !== "function") return void 0;
    const observer = new ResizeObserver(publish);
    observer.observe(card);
    return () => observer.disconnect();
  }, [activeError?.id]);
  (0, import_react7.useEffect)(() => {
    const driver = driverRef.current;
    const feed = feedRef.current;
    if (feed.session !== sessionId) {
      feed.session = sessionId;
      feed.texts.clear();
      feed.primed = false;
    }
    const sources = collectRainSources(model.order, getNode, streaming, model.session.running === true);
    if (!feed.primed) {
      feed.primed = true;
      if (driver === null) return;
      const ledger = loadRainLedger(ledgerKey(sessionId));
      if (ledger === void 0) {
        for (const source of sources) {
          feed.texts.set(source.id, source.text);
          driver.seedText(source.text, source.stream);
        }
        return;
      }
      for (const [id, text] of ledger.texts) feed.texts.set(id, text);
      for (const stream of RAIN_STREAMS) {
        const remaining = ledger.remaining[stream];
        if (remaining !== "") driver.seedText(remaining, stream);
      }
    }
    if (driver === null) return;
    for (const source of sources) {
      const previous = feed.texts.get(source.id);
      if (previous === void 0) {
        feed.texts.set(source.id, source.text);
        if (source.live) driver.emitText(source.text, source.stream);
        else driver.seedText(source.text, source.stream);
        continue;
      }
      if (source.text === previous) continue;
      feed.texts.set(source.id, source.text);
      const delta = rainTextDelta(previous, source.text);
      if (delta !== null) driver.emitText(delta, source.stream);
    }
  }, [model.order, getNode, streaming, sessionId, model.session.running, model.chat]);
  return /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(
    "div",
    {
      ref: rootRef,
      className: `tm-root tm-mode-${mode}${reduced ? " tm-reduced" : ""}`,
      "data-tm-root": "",
      "data-tm-mode": mode,
      "data-tm-reduced": reduced ? "true" : "false",
      "data-tm-activity": activity.kind,
      "data-conversation-composer-overlay": "",
      children: [
        showActivity ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(ActivityFx, { phase: presentation?.kind }) : null,
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(RainStage, { canvasRef, flashKey }),
        showActivity ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(ActivityStatus, { presentation }) : null,
        activeError !== void 0 ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
          ErrorBanner,
          {
            incident: activeError,
            retry: model.retry,
            detailsExpanded: config.error.detailsExpanded,
            t,
            onDismiss: () => setDismissedErrorId(activeError.id)
          },
          activeError.id
        ) : null,
        completionView.reopenable ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
          CompletionReopen,
          {
            t,
            onReopen: () => {
              setDismissedCompletionId(null);
              if (liveCompletion !== void 0) {
                completionLedger.save(sessionId, { result: liveCompletion, dismissed: false });
              }
            }
          }
        ) : null,
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
          CompletionPanel,
          {
            open: completionOpen,
            completion: liveCompletion,
            t,
            onDismiss: () => {
              if (liveCompletion !== void 0) {
                setDismissedCompletionId(liveCompletion.id);
                completionLedger.save(sessionId, { result: liveCompletion, dismissed: true });
              }
              setAnnounce("");
            }
          },
          sessionId ?? "none"
        ),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(ReviewPanel, { open: reviewItems.length > 0, items: reviewItems, presentation: config.review.presentation, t }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { className: "tm-sr", "aria-live": "polite", "aria-atomic": "true", children: announce })
      ]
    }
  );
}

// src/client/components/MatrixConfigPage.tsx
var import_react8 = require("react");

// src/client/config/appearanceDraft.ts
var STAGE_COLOR_MODES = ["idle", "active", "review", "error"];
var NUMERIC_FIELDS = [
  { key: "speedScale", labelKey: "config.speedScale", hintKey: "config.speedScaleHint", ...CONFIG_LIMITS.speedScale, step: 0.05, path: ["speedScale"] },
  { key: "densityScale", labelKey: "config.densityScale", hintKey: "config.densityScaleHint", ...CONFIG_LIMITS.densityScale, step: 0.05, path: ["densityScale"] },
  { key: "glyphScale", labelKey: "config.glyphScale", hintKey: "config.glyphScaleHint", ...CONFIG_LIMITS.glyphScale, step: 0.05, path: ["glyphScale"] },
  { key: "waveAmplitude", labelKey: "config.waveAmplitude", hintKey: "config.waveAmplitudeHint", ...CONFIG_LIMITS.waveAmplitude, step: 0.05, path: ["grid", "waveAmplitude"] },
  { key: "waveSpeed", labelKey: "config.waveSpeed", hintKey: "config.waveSpeedHint", ...CONFIG_LIMITS.waveSpeed, step: 0.05, path: ["grid", "waveSpeed"] },
  { key: "spacingScale", labelKey: "config.spacingScale", hintKey: "config.spacingScaleHint", ...CONFIG_LIMITS.spacingScale, step: 0.05, path: ["grid", "spacingScale"] }
];
var GLOW_SETTINGS = ["auto", "on", "off"];
var HEX_COLOR2 = /^#[0-9a-fA-F]{6}$/;
function formatDraftNumber(value) {
  if (!Number.isFinite(value)) return "";
  return String(Math.round(value * 100) / 100);
}
function normalizeHexColor(raw) {
  const trimmed = raw.trim();
  return HEX_COLOR2.test(trimmed) ? trimmed.toUpperCase() : null;
}
function numberFieldValue(appearance, key) {
  switch (key) {
    case "speedScale":
      return appearance.speedScale;
    case "densityScale":
      return appearance.densityScale;
    case "glyphScale":
      return appearance.glyphScale;
    case "waveAmplitude":
      return appearance.grid.waveAmplitude;
    case "waveSpeed":
      return appearance.grid.waveSpeed;
    case "spacingScale":
      return appearance.grid.spacingScale;
  }
}
function parseDraftNumber(spec, raw) {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return null;
  if (parsed < spec.min || parsed > spec.max) return null;
  const rounded = Math.round(parsed * 100) / 100;
  return Math.min(spec.max, Math.max(spec.min, rounded));
}
function sliderValue(spec, raw) {
  const parsed = parseDraftNumber(spec, raw);
  if (parsed !== null) return parsed;
  const asNumber2 = Number(raw.trim());
  if (raw.trim() === "" || !Number.isFinite(asNumber2)) return spec.min;
  return Math.min(spec.max, Math.max(spec.min, asNumber2));
}
function appearanceToDraft(appearance) {
  return {
    numbers: {
      speedScale: formatDraftNumber(appearance.speedScale),
      densityScale: formatDraftNumber(appearance.densityScale),
      glyphScale: formatDraftNumber(appearance.glyphScale),
      waveAmplitude: formatDraftNumber(appearance.grid.waveAmplitude),
      waveSpeed: formatDraftNumber(appearance.grid.waveSpeed),
      spacingScale: formatDraftNumber(appearance.grid.spacingScale)
    },
    glow: appearance.glow,
    colors: {
      idle: appearance.colors.idle.toUpperCase(),
      active: appearance.colors.active.toUpperCase(),
      review: appearance.colors.review.toUpperCase(),
      error: appearance.colors.error.toUpperCase()
    }
  };
}
function appearanceFromValue(value) {
  const root = typeof value === "object" && value !== null && !Array.isArray(value) ? value : {};
  return normalizeConfig({ appearance: root.appearance }).appearance;
}
function buildAppearance(current, draft) {
  const ops = [];
  const invalid = [];
  for (const spec of NUMERIC_FIELDS) {
    const parsed = parseDraftNumber(spec, draft.numbers[spec.key]);
    if (parsed === null) {
      invalid.push({
        field: spec.key,
        messageKey: "config.invalidNumber",
        labelKey: spec.labelKey,
        params: { min: spec.min, max: spec.max }
      });
      continue;
    }
    if (parsed !== numberFieldValue(current, spec.key)) {
      ops.push({ op: "set", path: ["appearance", ...spec.path], value: parsed });
    }
  }
  for (const mode of STAGE_COLOR_MODES) {
    const normalized = normalizeHexColor(draft.colors[mode]);
    if (normalized === null) {
      invalid.push({ field: `color:${mode}`, messageKey: "config.invalidColor", labelKey: `config.color.${mode}` });
      continue;
    }
    if (normalized !== current.colors[mode].toUpperCase()) {
      ops.push({ op: "set", path: ["appearance", "colors", mode], value: normalized });
    }
  }
  if (draft.glow !== current.glow) {
    ops.push({ op: "set", path: ["appearance", "glow"], value: draft.glow });
  }
  let value = null;
  if (invalid.length === 0) {
    const numbers = {};
    for (const spec of NUMERIC_FIELDS) {
      numbers[spec.key] = parseDraftNumber(spec, draft.numbers[spec.key]) ?? numberFieldValue(current, spec.key);
    }
    value = {
      speedScale: numbers.speedScale,
      densityScale: numbers.densityScale,
      glyphScale: numbers.glyphScale,
      glow: draft.glow,
      colors: {
        idle: normalizeHexColor(draft.colors.idle) ?? current.colors.idle,
        active: normalizeHexColor(draft.colors.active) ?? current.colors.active,
        review: normalizeHexColor(draft.colors.review) ?? current.colors.review,
        error: normalizeHexColor(draft.colors.error) ?? current.colors.error
      },
      grid: {
        waveAmplitude: numbers.waveAmplitude,
        waveSpeed: numbers.waveSpeed,
        spacingScale: numbers.spacingScale
      }
    };
  }
  return { ops, invalid, value };
}
function hasUnsavedEdits(current, draft) {
  const built = buildAppearance(current, draft);
  return built.ops.length > 0 || built.invalid.length > 0;
}

// src/client/i18n/zh-CN.ts
var zhCN = {
  "view.label": "The Matrix",
  "hud.idle": "空闲 · 已完成",
  "hud.active": "对话 / 思考中",
  "hud.review": "等待审核",
  "hud.error": "输出中断",
  "hud.quality": "画质 {tier}",
  "hud.reduced": "已减少动态",
  "empty.title": "THE MATRIX",
  "empty.tagline": "系统就绪 · 等待 AI 输出",
  "empty.hint": "在 Chat 视图中发送消息，AI 的输出会化作字符雨落在这里。",
  "row.assistant": "AI 输出",
  "row.user": "你",
  "row.steering": "补充指令",
  "row.waiting": "正在等待输出…",
  "retry.label": "正在自动重试第 {n} 次…",
  "retry.labelGeneric": "正在自动重试…",
  "retry.note": "请求遇到临时问题，宿主正在重试；重试期间不会进入报错状态。",
  "review.aria": "待审核内容",
  "review.title": "等待你的审核",
  "review.count": "{n} 项待处理",
  "review.kindApproval": "权限审批",
  "review.kindQuestion": "需要你的回答",
  "review.approvalTitle": "工具 {name} 请求执行",
  "review.approvalGeneric": "有一项工具调用等待你的批准",
  "review.questionEmpty": "（待处理的问题没有可显示的文本）",
  "review.multiSelect": "可多选",
  "review.planDetail": "计划详情",
  "review.continued": "该请求已有进展",
  "review.readonly": "本视图是只读镜像，不会代为批准、拒绝或回答。请在 DeepSeek Harness 的标准界面中完成操作。",
  "review.go": "前往 Chat 处理",
  "review.goUnavailable": "没有找到可点击的 Chat 标签页（它可能被收进了“更多”菜单），请手动切换到 Chat 视图处理。",
  "review.itemApprovalFallback": "工具调用",
  "error.title": "输出中断",
  "error.sessionOpenTitle": "会话打开失败",
  "error.fallbackMessage": "本轮输出未能完成，宿主没有提供更多说明。",
  "error.meta": "第 {turn} 轮 · 第 {step} 步",
  "error.time": "时间 {time}",
  "error.code": "错误代码 {code}",
  "error.details": "技术详情",
  "error.copy": "复制技术详情",
  "error.copied": "已复制",
  "error.copyFailed": "复制失败，请手动选择文本",
  "error.dismiss": "收起",
  "error.retry": "重试",
  "error.dismissHint": "收起只隐藏醒目卡片，不会删除会话中的错误记录。",
  "error.retryNote": "宿主正在重试；重试期间保留此卡片，直到出现新的进展。",
  "error.detailsHeading": "错误事件",
  "activity.thinking": "思考中",
  "activity.generating": "生成中",
  "activity.processing": "处理中",
  "activity.toolPreparing": "准备调用工具",
  "activity.toolPreparingNamed": "准备调用工具 · {name}",
  "activity.toolRunning": "调用工具",
  "activity.toolRunningNamed": "调用工具 · {name}",
  "activity.toolSucceeded": "工具完成",
  "activity.toolSucceededNamed": "工具完成 · {name}",
  "activity.toolFailed": "工具失败",
  "activity.toolFailedNamed": "工具失败 · {name}",
  "activity.more": "+{n}",
  "activity.retrying": "重试中",
  "activity.retryingNamed": "重试中 · 第 {n} 次",
  "a11y.reviewAdded": "有新的待审核内容，共 {n} 项",
  "config.summary": "调整激光雨的外观：雨速、雨幕密度、字符大小、泛光、四种状态主色，以及背景激光网格的波动幅度、速度与网格间距。保存后立即生效。",
  "config.title": "The Matrix · 外观配置",
  "config.language": "界面语言",
  "config.language.zh-CN": "中文",
  "config.language.en-US": "English",
  "config.subtitle": "修改雨幕、状态配色与背景激光网格。保存后立即生效，无需重载插件；刷新或重启后依然保留。",
  "config.loading": "正在读取配置…",
  "config.unavailable": "配置服务暂不可用，无法读取或修改外观设置。",
  "config.readonly": "当前配置为只读，保存已禁用。",
  "config.section.rain": "雨幕",
  "config.section.rainHint": "控制下落的字符雨：速度、密度与字符大小。",
  "config.speedScale": "雨速倍率",
  "config.speedScaleHint": "所有雨滴下落速度的整体倍率，1 为默认。",
  "config.densityScale": "雨幕密度",
  "config.densityScaleHint": "同时下落的雨滴列数比例，数值越大越密，1 为默认。",
  "config.glyphScale": "字符大小",
  "config.glyphScaleHint": "雨滴字符与格子的缩放倍率，1 为默认，数值越大字符越大。",
  "config.glow": "字符泛光",
  "config.glowHint": "auto 跟随画质档位；on 强制开启；off 关闭。",
  "config.glow.auto": "自动（跟随画质）",
  "config.glow.on": "开启",
  "config.glow.off": "关闭",
  "config.section.colors": "状态配色",
  "config.section.colorsHint": "设置四种状态舞台的主色。雨滴、背景激光网格与界面强调色会按主色自动调和；调色不会改变四种状态的优先级与判定规则。",
  "config.color.idle": "空闲 / 已完成",
  "config.color.active": "对话 / 思考中",
  "config.color.review": "待审核",
  "config.color.error": "报错",
  "config.color.pick": "选择{label}的颜色",
  "config.colorHex": "{label}的十六进制颜色值",
  "config.section.grid": "背景激光网格",
  "config.section.gridHint": "控制背景晶格波动的起伏幅度、流动速度与网格疏密。",
  "config.waveAmplitude": "波动幅度",
  "config.waveAmplitudeHint": "晶格弯曲与镜头起伏的强度，0 为完全平坦，1 为默认。",
  "config.waveSpeed": "波动速度",
  "config.waveSpeedHint": "波形流动的快慢，0 为静止，1 为默认。",
  "config.spacingScale": "网格间距",
  "config.spacingScaleHint": "数值越大网格越稀疏，越小越密集，1 为默认。",
  "config.invalidNumber": "{label} 需要 {min}–{max} 之间的数字",
  "config.invalidColor": "{label} 需要 #RRGGBB 格式的 6 位十六进制颜色",
  "config.save": "保存并应用",
  "config.saving": "正在保存…",
  "config.saved": "已保存并立即生效。",
  "config.discard": "放弃修改",
  "config.reset": "恢复默认值",
  "config.dirty": "有未保存的修改",
  "config.clean": "当前显示的是已保存的数值",
  "config.refused": "保存未生效：配置可能已被其他窗口修改，已重新读取最新值，请再试一次。",
  "config.failed": "保存失败：{message}",
  "config.numberInput": "{label}的数值",
  "config.rangeInput": "{label}的滑杆",
  "config.footerHint": "提示：修改只影响外观表现；运行中打开 The Matrix 标签页即可看到新设置。",
  "completion.kicker": "TRANSMISSION COMPLETE",
  "completion.title": "最终结果",
  "completion.copy": "复制文本",
  "completion.copied": "已复制",
  "completion.copyFailed": "复制失败",
  "completion.dismiss": "收起",
  "completion.reopen": "查看结果",
  "completion.resultLabel": "返回的文本内容",
  "completion.announce": "回复已完成，最终结果已展示。"
};
var zh_CN_default = zhCN;

// src/client/i18n/en-US.ts
var enUS = {
  "view.label": "The Matrix",
  "hud.idle": "IDLE · DONE",
  "hud.active": "ACTIVE",
  "hud.review": "AWAITING REVIEW",
  "hud.error": "OUTPUT INTERRUPTED",
  "hud.quality": "QUALITY {tier}",
  "hud.reduced": "REDUCED MOTION",
  "empty.title": "THE MATRIX",
  "empty.tagline": "SYSTEM READY · AWAITING AI OUTPUT",
  "empty.hint": "Send a message in the Chat view and the AI output will pour down here as code rain.",
  "row.assistant": "AI OUTPUT",
  "row.user": "YOU",
  "row.steering": "STEERING",
  "row.waiting": "Waiting for output…",
  "retry.label": "Automatic retry {n} in progress…",
  "retry.labelGeneric": "Automatic retry in progress…",
  "retry.note": "The host is retrying a transient request problem; the stage stays calm until it settles.",
  "review.aria": "Items awaiting review",
  "review.title": "Waiting for your review",
  "review.count": "{n} pending",
  "review.kindApproval": "Permission approval",
  "review.kindQuestion": "Your answer is needed",
  "review.approvalTitle": "Tool {name} requests to run",
  "review.approvalGeneric": "A tool call is waiting for your approval",
  "review.questionEmpty": "(The pending question has no displayable text)",
  "review.multiSelect": "Multiple answers allowed",
  "review.planDetail": "Plan details",
  "review.continued": "This request has already progressed",
  "review.readonly": "This view is a read-only mirror. It never approves, rejects or answers on your behalf. Complete the action in the standard DeepSeek Harness interface.",
  "review.go": "Open Chat to handle it",
  "review.goUnavailable": "No clickable Chat tab was found (it may be tucked into the “More” menu). Switch to the Chat view manually to handle this item.",
  "review.itemApprovalFallback": "Tool call",
  "error.title": "Output interrupted",
  "error.sessionOpenTitle": "Could not open the session",
  "error.fallbackMessage": "This turn did not complete and the host provided no further description.",
  "error.meta": "Turn {turn} · Step {step}",
  "error.time": "Time {time}",
  "error.code": "Code {code}",
  "error.details": "Technical details",
  "error.copy": "Copy technical details",
  "error.copied": "Copied",
  "error.copyFailed": "Copy failed — select the text manually",
  "error.dismiss": "Dismiss",
  "error.retry": "Retry",
  "error.dismissHint": "Dismissing only hides the prominent card; the session error record is kept.",
  "error.retryNote": "The host is retrying; this card stays until something new happens.",
  "error.detailsHeading": "Error event",
  "activity.thinking": "Thinking",
  "activity.generating": "Generating",
  "activity.processing": "Working",
  "activity.toolPreparing": "Preparing tool",
  "activity.toolPreparingNamed": "Preparing tool · {name}",
  "activity.toolRunning": "Running tool",
  "activity.toolRunningNamed": "Running tool · {name}",
  "activity.toolSucceeded": "Tool finished",
  "activity.toolSucceededNamed": "Tool finished · {name}",
  "activity.toolFailed": "Tool failed",
  "activity.toolFailedNamed": "Tool failed · {name}",
  "activity.more": "+{n}",
  "activity.retrying": "Retrying",
  "activity.retryingNamed": "Retrying · attempt {n}",
  "a11y.reviewAdded": "New content is awaiting review, {n} pending",
  "config.summary": "Adjust the laser rain appearance: rain speed, density, glyph size, glow, the four stage colours, and the background laser grid amplitude, speed and spacing. Saved changes apply live.",
  "config.title": "The Matrix · Appearance",
  "config.language": "Interface language",
  "config.language.zh-CN": "中文",
  "config.language.en-US": "English",
  "config.subtitle": "Tune the rain, stage colours and background laser grid. Saved changes apply live without reloading the plugin and persist across refreshes and restarts.",
  "config.loading": "Reading configuration…",
  "config.unavailable": "The configuration service is unavailable; appearance settings cannot be read or changed right now.",
  "config.readonly": "This configuration is read-only; saving is disabled.",
  "config.section.rain": "Rain",
  "config.section.rainHint": "Speed, density and glyph size of the falling character rain.",
  "config.speedScale": "Rain speed",
  "config.speedScaleHint": "Overall multiplier for how fast drops fall. 1 is the default.",
  "config.densityScale": "Rain density",
  "config.densityScaleHint": "Share of columns carrying drops; higher is denser. 1 is the default.",
  "config.glyphScale": "Glyph size",
  "config.glyphScaleHint": "Scale of rain glyphs and their cells. 1 is the default; larger values draw bigger characters.",
  "config.glow": "Glyph glow",
  "config.glowHint": "auto follows the quality tier; on forces glow on; off disables it.",
  "config.glow.auto": "Auto (follow quality)",
  "config.glow.on": "On",
  "config.glow.off": "Off",
  "config.section.colors": "Stage colours",
  "config.section.colorsHint": "Primary colour of each stage. Rain, the laser grid and UI accents are harmonised from it; changing colours never changes state priority or detection rules.",
  "config.color.idle": "Idle / done",
  "config.color.active": "Chat / thinking",
  "config.color.review": "Awaiting review",
  "config.color.error": "Error",
  "config.color.pick": "Pick a colour for {label}",
  "config.colorHex": "Hex colour value for {label}",
  "config.section.grid": "Background laser grid",
  "config.section.gridHint": "Amplitude, flow speed and spacing of the background lattice waves.",
  "config.waveAmplitude": "Wave amplitude",
  "config.waveAmplitudeHint": "Strength of lattice bending and lens motion; 0 is completely flat, 1 is the default.",
  "config.waveSpeed": "Wave speed",
  "config.waveSpeedHint": "How fast the waves flow; 0 is still, 1 is the default.",
  "config.spacingScale": "Grid spacing",
  "config.spacingScaleHint": "Larger values make the lattice sparser, smaller values denser. 1 is the default.",
  "config.invalidNumber": "{label} needs a number between {min} and {max}",
  "config.invalidColor": "{label} needs a 6-digit hex colour in #RRGGBB format",
  "config.save": "Save & apply",
  "config.saving": "Saving…",
  "config.saved": "Saved and applied live.",
  "config.discard": "Discard changes",
  "config.reset": "Restore defaults",
  "config.dirty": "You have unsaved changes",
  "config.clean": "Showing the saved values",
  "config.refused": "The save was not applied: the configuration may have changed in another window. Latest values were reloaded — please try again.",
  "config.failed": "Save failed: {message}",
  "config.numberInput": "Numeric value for {label}",
  "config.rangeInput": "Slider for {label}",
  "config.footerHint": "Tip: these settings only change the look. Open The Matrix tab while it is running to see them live.",
  "completion.kicker": "TRANSMISSION COMPLETE",
  "completion.title": "Final result",
  "completion.copy": "Copy text",
  "completion.copied": "Copied",
  "completion.copyFailed": "Copy failed",
  "completion.dismiss": "Dismiss",
  "completion.reopen": "View result",
  "completion.resultLabel": "Returned text",
  "completion.announce": "Response complete. The final result is shown."
};
var en_US_default = enUS;

// src/client/i18n/index.ts
var LOCALES = ["zh-CN", "en-US"];
var DEFAULT_LOCALE = "zh-CN";
var LOCALE_STORAGE_KEY = "dsh-the-matrix.locale";
function isLocale(value) {
  return value === "zh-CN" || value === "en-US";
}
function defaultStorage() {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}
function readStoredLocale(storage) {
  if (storage === null) return null;
  try {
    const raw = storage.getItem(LOCALE_STORAGE_KEY);
    return isLocale(raw) ? raw : null;
  } catch {
    return null;
  }
}
function writeStoredLocale(storage, locale) {
  if (storage === null) return;
  try {
    storage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
  }
}
function detectLocale(storage = defaultStorage()) {
  return readStoredLocale(storage) ?? DEFAULT_LOCALE;
}
function createLocaleStore(storage = defaultStorage(), initial) {
  let current = initial !== void 0 && isLocale(initial) ? initial : detectLocale(storage);
  const listeners = /* @__PURE__ */ new Set();
  return {
    get: () => current,
    set: (locale) => {
      if (!isLocale(locale) || locale === current) return;
      current = locale;
      writeStoredLocale(storage, locale);
      for (const listener of Array.from(listeners)) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    }
  };
}
function translate(locale, key, params) {
  const table = locale === "zh-CN" ? zh_CN_default : en_US_default;
  let template = table[key] ?? en_US_default[key] ?? key;
  if (params !== void 0) {
    for (const [name2, value] of Object.entries(params)) {
      template = template.split(`{${name2}}`).join(String(value));
    }
  }
  return template;
}
function createLiveTranslator(store) {
  return (key, params) => translate(store.get(), key, params);
}

// src/client/components/MatrixConfigPage.tsx
var import_jsx_runtime8 = require("react/jsx-runtime");
var NOOP_SUBSCRIBE2 = () => void 0;
function useFormSnapshot(form) {
  return (0, import_react8.useSyncExternalStore)(
    (onStoreChange) => form === null ? NOOP_SUBSCRIBE2 : form.subscribe(onStoreChange),
    () => form === null ? UNAVAILABLE_CONFIG_SNAPSHOT : form.getSnapshot(),
    () => UNAVAILABLE_CONFIG_SNAPSHOT
  );
}
function isGlowSetting(value) {
  return value === "auto" || value === "on" || value === "off";
}
function issueMessage(issue, t) {
  return t(issue.messageKey, { ...issue.params, label: t(issue.labelKey) });
}
function describeError(error) {
  if (error instanceof Error && error.message !== "") return error.message;
  return String(error);
}
function defaultsDraft() {
  return appearanceToDraft(DEFAULT_CONFIG.appearance);
}
function MatrixConfigPage(props) {
  const { form, t, view, locale, onLocaleChange } = props;
  const snapshot = useFormSnapshot(form);
  const live = (0, import_react8.useMemo)(() => appearanceFromValue(snapshot.value), [snapshot]);
  const [draft, setDraft] = (0, import_react8.useState)(null);
  const [saving, setSaving] = (0, import_react8.useState)(false);
  const [notice, setNotice] = (0, import_react8.useState)({ kind: "idle" });
  const baselineRef = (0, import_react8.useRef)(live);
  (0, import_react8.useEffect)(() => {
    const previous = baselineRef.current;
    setDraft((prev) => prev === null || !hasUnsavedEdits(previous, prev) ? appearanceToDraft(live) : prev);
    baselineRef.current = live;
  }, [live]);
  const built = (0, import_react8.useMemo)(() => draft === null ? null : buildAppearance(live, draft), [live, draft]);
  const issueByField = (0, import_react8.useMemo)(() => {
    const map = /* @__PURE__ */ new Map();
    if (built !== null) for (const issue of built.invalid) map.set(issue.field, issue);
    return map;
  }, [built]);
  if (view === "summary") {
    return /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("p", { className: "tm-config-summary", children: t("config.summary") });
  }
  const header = /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("header", { className: "tm-config-head", children: [
    /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { className: "tm-config-head-row", children: [
      /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("h3", { className: "tm-config-title", children: t("config.title") }),
      /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("div", { className: "tm-config-lang", role: "group", "aria-label": t("config.language"), children: LOCALES.map((option) => /* @__PURE__ */ (0, import_jsx_runtime8.jsx)(
        "button",
        {
          type: "button",
          className: `tm-config-lang-button${locale === option ? " tm-config-lang-button--active" : ""}`,
          "aria-pressed": locale === option,
          onClick: () => {
            if (option !== locale) onLocaleChange(option);
          },
          children: t(`config.language.${option}`)
        },
        option
      )) })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("p", { className: "tm-config-subtitle", children: t("config.subtitle") })
  ] });
  if (form === null || snapshot.status === "unavailable") {
    return /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("section", { className: "tm-config", "aria-label": t("config.title"), children: [
      header,
      /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("p", { className: "tm-config-banner tm-config-banner--muted", role: "status", children: t("config.unavailable") })
    ] });
  }
  if (snapshot.status === "loading" || draft === null || built === null) {
    return /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("section", { className: "tm-config", "aria-label": t("config.title"), "aria-busy": "true", children: [
      header,
      /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("p", { className: "tm-config-banner tm-config-banner--muted", role: "status", children: t("config.loading") })
    ] });
  }
  const writable = snapshot.writable && !saving;
  const dirty = built.ops.length > 0 || built.invalid.length > 0;
  const canSave = writable && snapshot.status === "ready" && built.ops.length > 0 && built.invalid.length === 0 && built.value !== null;
  const editDraft = (update) => {
    setDraft((previous) => previous === null ? previous : update(previous));
    setNotice((previousNotice) => previousNotice.kind === "idle" ? previousNotice : { kind: "idle" });
  };
  const setNumber = (key, raw) => {
    editDraft((previous) => ({ ...previous, numbers: { ...previous.numbers, [key]: raw } }));
  };
  const setColor = (mode, raw) => {
    editDraft((previous) => ({ ...previous, colors: { ...previous.colors, [mode]: raw } }));
  };
  const setGlow = (value) => {
    editDraft((previous) => ({ ...previous, glow: value }));
  };
  const discard = () => {
    baselineRef.current = live;
    setDraft(appearanceToDraft(live));
    setNotice({ kind: "idle" });
  };
  const restoreDefaults = () => {
    setDraft(defaultsDraft());
    setNotice({ kind: "idle" });
  };
  const save = async () => {
    if (form === null || saving || !canSave || built.value === null) return;
    if (built.invalid.length > 0 || built.ops.length === 0) return;
    const acceptedValue = built.value;
    setSaving(true);
    setNotice({ kind: "idle" });
    try {
      const accepted = await form.mutate(built.ops, snapshot.revision);
      if (accepted) {
        baselineRef.current = acceptedValue;
        setDraft(appearanceToDraft(acceptedValue));
        setNotice({ kind: "saved" });
      } else {
        setNotice({ kind: "refused" });
      }
    } catch (error) {
      setNotice({ kind: "error", message: describeError(error) });
    } finally {
      setSaving(false);
    }
  };
  const renderNumericField = (key) => {
    const spec = NUMERIC_FIELDS.find((field) => field.key === key);
    if (spec === void 0) return null;
    const raw = draft.numbers[spec.key];
    const label = t(spec.labelKey);
    const issue = issueByField.get(spec.key);
    const rangeId = `tm-config-${spec.key}-range`;
    const numberId = `tm-config-${spec.key}-number`;
    const errorId = `tm-config-${spec.key}-error`;
    return /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { className: `tm-config-field${issue === void 0 ? "" : " tm-config-field--invalid"}`, children: [
      /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { className: "tm-config-field-head", children: [
        /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("label", { className: "tm-config-label", htmlFor: numberId, children: label }),
        /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("span", { className: "tm-config-bounds", children: [
          spec.min,
          " – ",
          spec.max
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { className: "tm-config-number-row", children: [
        /* @__PURE__ */ (0, import_jsx_runtime8.jsx)(
          "input",
          {
            id: rangeId,
            className: "tm-config-range",
            type: "range",
            min: spec.min,
            max: spec.max,
            step: spec.step,
            value: sliderValue(spec, raw),
            onChange: (event) => setNumber(spec.key, formatDraftNumber(Number(event.target.value))),
            "aria-label": t("config.rangeInput", { label }),
            disabled: !writable
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime8.jsx)(
          "input",
          {
            id: numberId,
            className: "tm-config-number",
            type: "text",
            inputMode: "decimal",
            autoComplete: "off",
            spellCheck: false,
            value: raw,
            onChange: (event) => setNumber(spec.key, event.target.value),
            "aria-label": t("config.numberInput", { label }),
            "aria-invalid": issue !== void 0,
            "aria-describedby": issue === void 0 ? void 0 : errorId,
            disabled: !writable
          }
        )
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("p", { className: "tm-config-hint", children: t(spec.hintKey) }),
      issue !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("p", { id: errorId, className: "tm-config-error", children: issueMessage(issue, t) })
    ] }, spec.key);
  };
  return /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("section", { className: "tm-config", "aria-label": t("config.title"), children: [
    header,
    /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { className: "tm-config-card", children: [
      /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { className: "tm-config-card-head", children: [
        /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("h4", { className: "tm-config-card-title", children: t("config.section.rain") }),
        /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("p", { className: "tm-config-card-hint", children: t("config.section.rainHint") })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { className: "tm-config-grid", children: [
        NUMERIC_FIELDS.filter((spec) => spec.key === "speedScale" || spec.key === "densityScale" || spec.key === "glyphScale").map((spec) => renderNumericField(spec.key)),
        /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { className: "tm-config-field", children: [
          /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("label", { className: "tm-config-label", htmlFor: "tm-config-glow", children: t("config.glow") }),
          /* @__PURE__ */ (0, import_jsx_runtime8.jsx)(
            "select",
            {
              id: "tm-config-glow",
              className: "tm-config-select",
              value: draft.glow,
              onChange: (event) => {
                if (isGlowSetting(event.target.value)) setGlow(event.target.value);
              },
              disabled: !writable,
              children: GLOW_SETTINGS.map((setting) => /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("option", { value: setting, children: t(`config.glow.${setting}`) }, setting))
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("p", { className: "tm-config-hint", children: t("config.glowHint") })
        ] })
      ] })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { className: "tm-config-card", children: [
      /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { className: "tm-config-card-head", children: [
        /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("h4", { className: "tm-config-card-title", children: t("config.section.colors") }),
        /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("p", { className: "tm-config-card-hint", children: t("config.section.colorsHint") })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("div", { className: "tm-config-colors", children: STAGE_COLOR_MODES.map((mode) => {
        const raw = draft.colors[mode];
        const normalized = normalizeHexColor(raw);
        const label = t(`config.color.${mode}`);
        const issue = issueByField.get(`color:${mode}`);
        const textId = `tm-config-color-${mode}-hex`;
        const errorId = `tm-config-color-${mode}-error`;
        return /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { className: `tm-config-color${issue === void 0 ? "" : " tm-config-color--invalid"}`, children: [
          /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("label", { className: "tm-config-label tm-config-color-label", htmlFor: textId, children: [
            /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("span", { className: `tm-config-dot tm-config-dot--${mode}`, "aria-hidden": "true" }),
            label
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { className: "tm-config-color-controls", children: [
            /* @__PURE__ */ (0, import_jsx_runtime8.jsx)(
              "input",
              {
                className: "tm-config-picker",
                type: "color",
                value: normalized ?? live.colors[mode].toLowerCase(),
                onChange: (event) => setColor(mode, event.target.value.toUpperCase()),
                "aria-label": t("config.color.pick", { label }),
                disabled: !writable
              }
            ),
            /* @__PURE__ */ (0, import_jsx_runtime8.jsx)(
              "input",
              {
                id: textId,
                className: "tm-config-hex",
                type: "text",
                inputMode: "text",
                autoComplete: "off",
                spellCheck: false,
                maxLength: 9,
                value: raw,
                onChange: (event) => setColor(mode, event.target.value),
                "aria-label": t("config.colorHex", { label }),
                "aria-invalid": issue !== void 0,
                "aria-describedby": issue === void 0 ? void 0 : errorId,
                disabled: !writable
              }
            )
          ] }),
          issue !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("p", { id: errorId, className: "tm-config-error", children: issueMessage(issue, t) })
        ] }, mode);
      }) })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { className: "tm-config-card", children: [
      /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { className: "tm-config-card-head", children: [
        /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("h4", { className: "tm-config-card-title", children: t("config.section.grid") }),
        /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("p", { className: "tm-config-card-hint", children: t("config.section.gridHint") })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("div", { className: "tm-config-grid", children: NUMERIC_FIELDS.filter((spec) => spec.key === "waveAmplitude" || spec.key === "waveSpeed" || spec.key === "spacingScale").map((spec) => renderNumericField(spec.key)) })
    ] }),
    !snapshot.writable && /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("p", { className: "tm-config-banner tm-config-banner--warning", role: "alert", children: t("config.readonly") }),
    /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { className: "tm-config-actions", children: [
      /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { className: "tm-config-action-buttons", children: [
        /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("button", { type: "button", className: "tm-config-button tm-config-button--primary", onClick: () => {
          void save();
        }, disabled: !canSave, children: saving ? t("config.saving") : t("config.save") }),
        /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("button", { type: "button", className: "tm-config-button", onClick: discard, disabled: !dirty || saving, children: t("config.discard") }),
        /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("button", { type: "button", className: "tm-config-button", onClick: restoreDefaults, disabled: !writable, children: t("config.reset") })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("p", { className: "tm-config-state", role: "status", "aria-live": "polite", children: notice.kind === "saved" ? t("config.saved") : dirty ? t("config.dirty") : t("config.clean") })
    ] }),
    notice.kind === "refused" && /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("p", { className: "tm-config-banner tm-config-banner--warning", role: "alert", children: t("config.refused") }),
    notice.kind === "error" && /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("p", { className: "tm-config-banner tm-config-banner--error", role: "alert", children: t("config.failed", { message: notice.message }) }),
    /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("p", { className: "tm-config-footer-hint", children: t("config.footerHint") })
  ] });
}

// src/client/styles/config.css
var config_default = '/*\n * Styles for the TheMatrix plugin configuration page (rendered inside DSH\'s Plugins page).\n * Scoped to `.tm-config*` / `.tm-config-summary` only; colours are mixed from `currentColor`\n * so the page follows the host\'s light or dark theme without touching host selectors.\n */\n.tm-config {\n  --tm-config-accent: #10b981;\n  --tm-config-accent-strong: #059669;\n  --tm-config-line: color-mix(in srgb, currentColor 14%, transparent);\n  --tm-config-line-strong: color-mix(in srgb, currentColor 24%, transparent);\n  --tm-config-surface: color-mix(in srgb, currentColor 4%, transparent);\n  --tm-config-surface-raised: color-mix(in srgb, currentColor 8%, transparent);\n  --tm-config-muted: color-mix(in srgb, currentColor 64%, transparent);\n  --tm-config-error: color-mix(in srgb, #ef4444 88%, currentColor);\n  --tm-config-warning: color-mix(in srgb, #f59e0b 88%, currentColor);\n\n  display: flex;\n  flex-direction: column;\n  gap: 16px;\n  box-sizing: border-box;\n  width: 100%;\n  max-width: 880px;\n  margin: 6px 0 4px;\n  color: inherit;\n  font-family: "Inter", "Segoe UI Variable Text", "Segoe UI", "PingFang SC", "Microsoft YaHei UI", "Noto Sans SC", system-ui, sans-serif;\n  font-size: 13px;\n  line-height: 1.5;\n  text-align: left;\n}\n\n.tm-config *,\n.tm-config *::before,\n.tm-config *::after {\n  box-sizing: border-box;\n}\n\n.tm-config-summary {\n  margin: 0;\n  color: inherit;\n  font-size: inherit;\n  line-height: 1.55;\n  opacity: 0.86;\n}\n\n.tm-config-head {\n  display: flex;\n  flex-direction: column;\n  gap: 4px;\n}\n\n.tm-config-head-row {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  justify-content: space-between;\n  gap: 8px 12px;\n}\n\n.tm-config-title {\n  margin: 0;\n  font-size: 16px;\n  font-weight: 650;\n  letter-spacing: 0.005em;\n  color: inherit;\n}\n\n.tm-config-lang {\n  display: inline-flex;\n  flex: none;\n  align-items: center;\n  gap: 2px;\n  padding: 2px;\n  border: 1px solid var(--tm-config-line);\n  border-radius: 9px;\n  background: var(--tm-config-surface);\n}\n\n.tm-config-lang-button {\n  appearance: none;\n  -webkit-appearance: none;\n  padding: 4px 10px;\n  border: 1px solid transparent;\n  border-radius: 7px;\n  background: transparent;\n  color: var(--tm-config-muted);\n  font: inherit;\n  font-size: 12px;\n  font-weight: 600;\n  line-height: 1.3;\n  white-space: nowrap;\n  cursor: pointer;\n  transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease;\n}\n\n.tm-config-lang-button:hover {\n  color: inherit;\n}\n\n.tm-config-lang-button:focus-visible {\n  outline: 2px solid var(--tm-config-accent);\n  outline-offset: 2px;\n}\n\n.tm-config-lang-button--active {\n  border-color: var(--tm-config-line-strong);\n  background: var(--tm-config-surface-raised);\n  color: inherit;\n}\n\n.tm-config-subtitle {\n  margin: 0;\n  font-size: 12.5px;\n  line-height: 1.55;\n  color: var(--tm-config-muted);\n}\n\n.tm-config-card {\n  display: flex;\n  flex-direction: column;\n  gap: 14px;\n  padding: 16px 18px 18px;\n  border: 1px solid var(--tm-config-line);\n  border-radius: 14px;\n  background:\n    radial-gradient(120% 140% at 0% 0%, color-mix(in srgb, var(--tm-config-accent) 6%, transparent), transparent 52%),\n    var(--tm-config-surface);\n}\n\n.tm-config-card-head {\n  display: flex;\n  flex-direction: column;\n  gap: 3px;\n}\n\n.tm-config-card-title {\n  margin: 0;\n  font-size: 13.5px;\n  font-weight: 650;\n  letter-spacing: 0.01em;\n  color: inherit;\n}\n\n.tm-config-card-hint {\n  margin: 0;\n  font-size: 12px;\n  line-height: 1.5;\n  color: var(--tm-config-muted);\n}\n\n.tm-config-grid {\n  display: grid;\n  grid-template-columns: repeat(auto-fit, minmax(228px, 1fr));\n  gap: 16px 24px;\n  align-items: start;\n}\n\n.tm-config-field {\n  display: flex;\n  flex-direction: column;\n  gap: 6px;\n  min-width: 0;\n}\n\n.tm-config-field-head {\n  display: flex;\n  align-items: baseline;\n  justify-content: space-between;\n  gap: 8px;\n}\n\n.tm-config-label {\n  font-size: 13px;\n  font-weight: 600;\n  color: inherit;\n  cursor: default;\n}\n\n.tm-config-bounds {\n  flex: none;\n  font-size: 11px;\n  font-variant-numeric: tabular-nums;\n  color: var(--tm-config-muted);\n  opacity: 0.9;\n}\n\n.tm-config-number-row {\n  display: flex;\n  align-items: center;\n  gap: 10px;\n  min-height: 32px;\n}\n\n.tm-config-range {\n  flex: 1 1 auto;\n  min-width: 0;\n  height: 20px;\n  margin: 0;\n  padding: 0;\n  appearance: none;\n  -webkit-appearance: none;\n  background: transparent;\n  cursor: pointer;\n}\n\n.tm-config-range::-webkit-slider-runnable-track {\n  height: 4px;\n  border-radius: 999px;\n  background: linear-gradient(90deg, color-mix(in srgb, var(--tm-config-accent) 82%, transparent), color-mix(in srgb, currentColor 16%, transparent));\n}\n\n.tm-config-range::-webkit-slider-thumb {\n  -webkit-appearance: none;\n  appearance: none;\n  width: 14px;\n  height: 14px;\n  margin-top: -5px;\n  border: none;\n  border-radius: 50%;\n  background: var(--tm-config-accent);\n  box-shadow: 0 0 0 3px color-mix(in srgb, var(--tm-config-accent) 20%, transparent);\n  cursor: pointer;\n  transition: box-shadow 140ms ease, transform 140ms ease;\n}\n\n.tm-config-range:hover:not(:disabled)::-webkit-slider-thumb {\n  box-shadow: 0 0 0 5px color-mix(in srgb, var(--tm-config-accent) 24%, transparent);\n}\n\n.tm-config-range:focus-visible {\n  outline: none;\n}\n\n.tm-config-range:focus-visible::-webkit-slider-thumb {\n  box-shadow: 0 0 0 5px color-mix(in srgb, var(--tm-config-accent) 38%, transparent);\n}\n\n.tm-config-range:disabled {\n  cursor: not-allowed;\n  opacity: 0.5;\n}\n\n.tm-config-number {\n  flex: none;\n  width: 68px;\n  height: 30px;\n  padding: 0 8px;\n  border: 1px solid var(--tm-config-line-strong);\n  border-radius: 8px;\n  background: transparent;\n  color: inherit;\n  font: inherit;\n  font-size: 12.5px;\n  font-variant-numeric: tabular-nums;\n  text-align: right;\n  transition: border-color 140ms ease, box-shadow 140ms ease;\n}\n\n.tm-config-number:hover:not(:disabled),\n.tm-config-hex:hover:not(:disabled),\n.tm-config-select:hover:not(:disabled) {\n  border-color: color-mix(in srgb, var(--tm-config-accent) 55%, var(--tm-config-line-strong));\n}\n\n.tm-config-number:focus-visible,\n.tm-config-hex:focus-visible,\n.tm-config-select:focus-visible,\n.tm-config-picker:focus-visible {\n  outline: none;\n  border-color: var(--tm-config-accent);\n  box-shadow: 0 0 0 3px color-mix(in srgb, var(--tm-config-accent) 24%, transparent);\n}\n\n.tm-config-number:disabled,\n.tm-config-hex:disabled,\n.tm-config-select:disabled,\n.tm-config-picker:disabled {\n  cursor: not-allowed;\n  opacity: 0.5;\n}\n\n.tm-config-hint {\n  margin: 0;\n  font-size: 11.5px;\n  line-height: 1.45;\n  color: var(--tm-config-muted);\n}\n\n.tm-config-error {\n  margin: 0;\n  font-size: 11.5px;\n  line-height: 1.45;\n  color: var(--tm-config-error);\n}\n\n.tm-config-field--invalid .tm-config-number,\n.tm-config-color--invalid .tm-config-hex {\n  border-color: var(--tm-config-error);\n  box-shadow: 0 0 0 3px color-mix(in srgb, var(--tm-config-error) 16%, transparent);\n}\n\n.tm-config-select {\n  width: 100%;\n  max-width: 236px;\n  height: 32px;\n  padding: 0 8px;\n  border: 1px solid var(--tm-config-line-strong);\n  border-radius: 8px;\n  background: transparent;\n  color: inherit;\n  font: inherit;\n  font-size: 12.5px;\n  cursor: pointer;\n  transition: border-color 140ms ease, box-shadow 140ms ease;\n}\n\n.tm-config-colors {\n  display: grid;\n  grid-template-columns: repeat(auto-fit, minmax(236px, 1fr));\n  gap: 10px 24px;\n}\n\n.tm-config-color {\n  display: flex;\n  flex-direction: column;\n  gap: 6px;\n  min-width: 0;\n  padding: 9px 11px 10px;\n  border: 1px solid transparent;\n  border-radius: 10px;\n  background: color-mix(in srgb, currentColor 3%, transparent);\n}\n\n.tm-config-color--invalid {\n  border-color: color-mix(in srgb, var(--tm-config-error) 55%, transparent);\n}\n\n.tm-config-color-label {\n  display: inline-flex;\n  align-items: center;\n  gap: 8px;\n}\n\n.tm-config-dot {\n  display: inline-block;\n  flex: none;\n  width: 9px;\n  height: 9px;\n  border-radius: 50%;\n  box-shadow: 0 0 0 2px color-mix(in srgb, currentColor 10%, transparent);\n}\n\n.tm-config-dot--idle { background: #10b981; }\n.tm-config-dot--active { background: #1e90ff; }\n.tm-config-dot--review { background: #eab308; }\n.tm-config-dot--error { background: #e0243d; }\n\n.tm-config-color-controls {\n  display: flex;\n  align-items: center;\n  gap: 8px;\n}\n\n.tm-config-picker {\n  flex: none;\n  width: 40px;\n  height: 30px;\n  padding: 0;\n  border: 1px solid var(--tm-config-line-strong);\n  border-radius: 8px;\n  background: transparent;\n  cursor: pointer;\n  overflow: hidden;\n  transition: border-color 140ms ease, box-shadow 140ms ease;\n}\n\n.tm-config-picker::-webkit-color-swatch-wrapper {\n  padding: 2px;\n}\n\n.tm-config-picker::-webkit-color-swatch {\n  border: none;\n  border-radius: 5px;\n}\n\n.tm-config-hex {\n  flex: 1 1 auto;\n  min-width: 0;\n  height: 30px;\n  padding: 0 9px;\n  border: 1px solid var(--tm-config-line-strong);\n  border-radius: 8px;\n  background: transparent;\n  color: inherit;\n  font-family: "JetBrains Mono", "Cascadia Mono", Consolas, ui-monospace, monospace;\n  font-size: 12.5px;\n  letter-spacing: 0.03em;\n  text-transform: uppercase;\n  transition: border-color 140ms ease, box-shadow 140ms ease;\n}\n\n.tm-config-hex::placeholder {\n  color: var(--tm-config-muted);\n  text-transform: none;\n}\n\n.tm-config-actions {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  justify-content: space-between;\n  gap: 10px 16px;\n  padding-top: 2px;\n}\n\n.tm-config-action-buttons {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 8px;\n}\n\n.tm-config-button {\n  appearance: none;\n  -webkit-appearance: none;\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  min-height: 32px;\n  padding: 6px 15px;\n  border: 1px solid var(--tm-config-line-strong);\n  border-radius: 9px;\n  background: var(--tm-config-surface-raised);\n  color: inherit;\n  font: inherit;\n  font-size: 12.5px;\n  font-weight: 600;\n  line-height: 1.3;\n  white-space: nowrap;\n  cursor: pointer;\n  transition: background-color 140ms ease, border-color 140ms ease, transform 80ms ease, opacity 140ms ease;\n}\n\n.tm-config-button:hover:not(:disabled) {\n  border-color: color-mix(in srgb, var(--tm-config-accent) 60%, var(--tm-config-line-strong));\n  background: color-mix(in srgb, var(--tm-config-accent) 10%, var(--tm-config-surface-raised));\n}\n\n.tm-config-button:active:not(:disabled) {\n  transform: translateY(1px);\n}\n\n.tm-config-button:focus-visible {\n  outline: 2px solid var(--tm-config-accent);\n  outline-offset: 2px;\n}\n\n.tm-config-button:disabled {\n  opacity: 0.42;\n  cursor: not-allowed;\n}\n\n.tm-config-button--primary {\n  border-color: transparent;\n  background: linear-gradient(180deg, #10b981, #059669);\n  color: #02140c;\n  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.22), inset 0 1px 0 rgba(255, 255, 255, 0.16);\n}\n\n.tm-config-button--primary:hover:not(:disabled) {\n  border-color: transparent;\n  background: linear-gradient(180deg, #17c78d, #06a878);\n}\n\n.tm-config-state {\n  flex: 1 1 auto;\n  min-width: 150px;\n  margin: 0;\n  font-size: 12px;\n  line-height: 1.45;\n  color: var(--tm-config-muted);\n  text-align: right;\n}\n\n.tm-config-banner {\n  margin: 0;\n  padding: 9px 12px;\n  border: 1px solid var(--tm-config-line);\n  border-radius: 10px;\n  background: var(--tm-config-surface);\n  color: inherit;\n  font-size: 12.5px;\n  line-height: 1.5;\n}\n\n.tm-config-banner--muted {\n  color: var(--tm-config-muted);\n}\n\n.tm-config-banner--warning {\n  border-color: color-mix(in srgb, var(--tm-config-warning) 48%, transparent);\n  background: color-mix(in srgb, var(--tm-config-warning) 10%, transparent);\n}\n\n.tm-config-banner--error {\n  border-color: color-mix(in srgb, var(--tm-config-error) 48%, transparent);\n  background: color-mix(in srgb, var(--tm-config-error) 10%, transparent);\n}\n\n.tm-config-footer-hint {\n  margin: 0;\n  font-size: 11.5px;\n  line-height: 1.5;\n  color: var(--tm-config-muted);\n  opacity: 0.9;\n}\n\n@media (max-width: 520px) {\n  .tm-config-card {\n    padding: 14px 13px 15px;\n  }\n\n  .tm-config-state {\n    text-align: left;\n  }\n}\n\n@media (prefers-reduced-motion: reduce) {\n  .tm-config-range::-webkit-slider-thumb,\n  .tm-config-number,\n  .tm-config-hex,\n  .tm-config-select,\n  .tm-config-picker,\n  .tm-config-button,\n  .tm-config-lang-button {\n    transition: none;\n  }\n\n  .tm-config-button:active:not(:disabled) {\n    transform: none;\n  }\n}\n';

// src/client/styles/matrix.css
var matrix_default = '/*\n * TheMatrix stage — every selector is scoped under .tm-root / .tm-* so host styles are untouched.\n * Layer order (z-index): 0 activity ambience + backdrop · 1 rain canvas · 2 state tint mask ·\n * 8 error flash · 12 activity pill · 19 modal backdrop · 20 review panel · 30 error card. The transcript lane and HUD rules further\n * down are kept with their components but are not rendered by MatrixView (rain + host composer).\n */\n\n/* ── root stage ─────────────────────────────────────────────────────────── */\n.tm-root {\n  position: relative;\n  flex: 1 1 auto;\n  display: flex;\n  flex-direction: column;\n  height: var(--dsh-conversation-viewport-height, 100%);\n  max-height: 100%;\n  min-height: 0;\n  overflow: hidden;\n  isolation: isolate;\n  color: var(--tm-text);\n  font-family: var(--tm-font-body);\n  background:\n    radial-gradient(120% 80% at 50% -10%, var(--tm-glow) 0%, transparent 55%),\n    linear-gradient(180deg, var(--tm-bg-a) 0%, var(--tm-bg-b) 100%);\n  -webkit-font-smoothing: antialiased;\n  animation: tm-mount var(--tm-mount-ms) var(--tm-ease-standard) both;\n}\n\n.tm-root,\n.tm-root *,\n.tm-root *::before,\n.tm-root *::after {\n  box-sizing: border-box;\n}\n\n.tm-root button {\n  font-family: inherit;\n}\n\n/* Visually hidden but announced. */\n.tm-sr {\n  position: absolute;\n  width: 1px;\n  height: 1px;\n  margin: -1px;\n  padding: 0;\n  overflow: hidden;\n  clip: rect(0 0 0 0);\n  white-space: nowrap;\n  border: 0;\n}\n\n/* ── decorative layers ──────────────────────────────────────────────────── */\n.tm-backdrop {\n  position: absolute;\n  inset: 0;\n  z-index: 0;\n  pointer-events: none;\n  background-image:\n    linear-gradient(var(--tm-grid) 1px, transparent 1px),\n    linear-gradient(90deg, var(--tm-grid) 1px, transparent 1px);\n  background-size: 44px 44px;\n  -webkit-mask-image: radial-gradient(ellipse 85% 75% at 50% 45%, #000 30%, transparent 100%);\n  mask-image: radial-gradient(ellipse 85% 75% at 50% 45%, #000 30%, transparent 100%);\n}\n\n.tm-rain {\n  position: absolute;\n  inset: 0;\n  z-index: 1;\n  display: block;\n  width: 100%;\n  height: 100%;\n  pointer-events: none;\n}\n\n.tm-scrim {\n  position: absolute;\n  inset: 0;\n  z-index: 2;\n  pointer-events: none;\n}\n\n/* Tint mask carried by --tm-mask: transparent in idle/active, warm in review, empty in error (the\n * crimson stage colour already carries the state). With the transcript gone the rain itself is the\n * whole background. */\n.tm-scrim::after {\n  content: "";\n  position: absolute;\n  inset: 0;\n  background: var(--tm-mask);\n}\n\n.tm-error-flash {\n  position: absolute;\n  inset: 0;\n  z-index: 8;\n  pointer-events: none;\n  background: rgb(255 44 68);\n  opacity: 0;\n  animation: tm-flash var(--tm-flash-ms) linear both;\n}\n\n/* ── agent activity pill + stage ambience (idle/active modes only; hidden in review/error) ── */\n.tm-activity-fx {\n  position: absolute;\n  inset: 0;\n  z-index: 0;\n  overflow: hidden;\n  pointer-events: none;\n}\n\n/* Soft top glow: slow breathing while thinking/processing, a single bloom for tools. */\n.tm-activity-fx::before {\n  content: "";\n  position: absolute;\n  inset: 0;\n  opacity: 0;\n  background: radial-gradient(58% 42% at 50% 0%, var(--tm-accent) 0%, transparent 72%);\n}\n\n/* One thin horizontal scanline that drifts down the stage while a tool is prepared or running. */\n.tm-activity-fx::after {\n  content: "";\n  position: absolute;\n  top: -2px;\n  right: 6%;\n  left: 6%;\n  height: 1px;\n  opacity: 0;\n  background: linear-gradient(90deg, transparent 0%, var(--tm-hud) 50%, transparent 100%);\n  box-shadow: 0 0 14px var(--tm-accent);\n}\n\n.tm-activity-fx[data-tm-fx="thinking"]::before,\n.tm-activity-fx[data-tm-fx="processing"]::before {\n  animation: tm-activity-breathe var(--tm-activity-breathe-ms) var(--tm-ease-standard) infinite;\n}\n\n.tm-activity-fx[data-tm-fx="tool-preparing"]::before {\n  opacity: 0.055;\n}\n\n.tm-activity-fx[data-tm-fx="tool-preparing"]::after,\n.tm-activity-fx[data-tm-fx="tool-running"]::after {\n  animation: tm-activity-scan var(--tm-activity-scan-ms) linear infinite;\n}\n\n.tm-activity-fx[data-tm-fx="tool-running"]::before {\n  animation: tm-activity-pulse-once var(--tm-activity-flash-ms) var(--tm-ease-settle) 1 both;\n}\n\n.tm-activity-fx[data-tm-fx="retrying"]::before {\n  animation: tm-activity-breathe var(--tm-activity-retry-ms) var(--tm-ease-standard) infinite;\n}\n\n.tm-activity-fx[data-tm-fx="tool-succeeded"]::before,\n.tm-activity-fx[data-tm-fx="tool-failed"]::before {\n  animation: tm-activity-pulse-once var(--tm-activity-flash-ms) var(--tm-ease-settle) 1 both;\n}\n\n.tm-activity {\n  position: absolute;\n  top: clamp(14px, 2.4vh, 26px);\n  left: 50%;\n  z-index: 12;\n  display: inline-flex;\n  align-items: center;\n  gap: 8px;\n  max-width: min(76vw, 520px);\n  padding: 6px 14px 6px 11px;\n  border: 1px solid var(--tm-panel-border);\n  border-radius: 999px;\n  color: var(--tm-panel-text);\n  background: var(--tm-code-bg);\n  box-shadow:\n    0 0 18px var(--tm-glow),\n    0 6px 18px rgba(0, 0, 0, 0.28);\n  font-size: 12px;\n  font-weight: 500;\n  line-height: 1.35;\n  letter-spacing: 0.03em;\n  white-space: nowrap;\n  pointer-events: none;\n  user-select: none;\n  transform: translateX(-50%);\n  animation: tm-activity-pill-in 220ms var(--tm-ease-enter) both;\n}\n\n.tm-activity-dot {\n  flex: none;\n  width: 6px;\n  height: 6px;\n  border-radius: 50%;\n  background: var(--tm-hud);\n  box-shadow: 0 0 8px var(--tm-accent);\n}\n\n.tm-activity-label {\n  min-width: 0;\n  overflow: hidden;\n  text-overflow: ellipsis;\n}\n\n.tm-activity-more {\n  flex: none;\n  color: var(--tm-hud);\n  font-family: var(--tm-font-mono);\n  font-size: 11px;\n  font-variant-numeric: tabular-nums;\n}\n\n.tm-activity[data-tm-activity-pill="thinking"] .tm-activity-dot,\n.tm-activity[data-tm-activity-pill="processing"] .tm-activity-dot {\n  animation: tm-activity-dot-pulse var(--tm-activity-breathe-ms) var(--tm-ease-standard) infinite;\n}\n\n.tm-activity[data-tm-activity-pill="tool-preparing"] .tm-activity-dot,\n.tm-activity[data-tm-activity-pill="tool-running"] .tm-activity-dot,\n.tm-activity[data-tm-activity-pill="retrying"] .tm-activity-dot {\n  animation: tm-activity-dot-pulse var(--tm-activity-retry-ms) var(--tm-ease-standard) infinite;\n}\n\n/* ── transcript lane (retained, not rendered by MatrixView) ─────────────── */\n.tm-lane-wrap {\n  position: relative;\n  z-index: 3;\n  display: flex;\n  flex: 1 1 auto;\n  min-height: 0;\n}\n\n.tm-lane {\n  flex: 1 1 auto;\n  min-height: 0;\n  overflow-y: auto;\n  overscroll-behavior: contain;\n  /* Top: room for the HUD chip. Bottom: room for the host composer that floats over the view. */\n  padding: 58px 24px 200px;\n  scrollbar-width: thin;\n  scrollbar-color: color-mix(in srgb, var(--tm-accent) 42%, transparent) transparent;\n}\n\n.tm-lane::-webkit-scrollbar {\n  width: 8px;\n}\n\n.tm-lane::-webkit-scrollbar-thumb {\n  background: color-mix(in srgb, var(--tm-accent) 36%, transparent);\n  border-radius: 999px;\n}\n\n.tm-lane-inner {\n  display: flex;\n  flex-direction: column;\n  width: 100%;\n  max-width: 860px;\n  min-height: 100%;\n  margin: 0 auto;\n}\n\n.tm-lane-fade {\n  position: absolute;\n  left: 0;\n  right: 0;\n  bottom: 0;\n  height: var(--tm-bottom-fade);\n  pointer-events: none;\n  background: linear-gradient(to top, var(--tm-bg-b), transparent);\n}\n\n/* Top edge: scrolled lines pass under the HUD chip and dissolve into the stage. */\n.tm-lane-top {\n  position: absolute;\n  left: 0;\n  right: 0;\n  top: 0;\n  height: 54px;\n  z-index: 1;\n  pointer-events: none;\n  background: linear-gradient(\n    to bottom,\n    var(--tm-bg-a) 0%,\n    color-mix(in srgb, var(--tm-bg-a) 78%, transparent) 48%,\n    transparent 100%\n  );\n}\n\n/* ── rows ───────────────────────────────────────────────────────────────── */\n.tm-row {\n  position: relative;\n  color: var(--tm-text);\n  font-family: var(--tm-font-body);\n  font-size: 16px;\n  line-height: 1.7;\n  letter-spacing: 0.005em;\n  transition: color var(--tm-text-color-ms) linear;\n}\n\n.tm-row-assistant {\n  margin: 0 0 22px;\n  white-space: pre-wrap;\n  overflow-wrap: anywhere;\n}\n\n.tm-row-user {\n  margin: 14px 0 22px;\n  padding: 10px 14px;\n  border-left: 2px solid color-mix(in srgb, var(--tm-accent) 60%, transparent);\n  border-radius: 0 10px 10px 0;\n  background: color-mix(in srgb, var(--tm-code-bg) 55%, transparent);\n  color: var(--tm-text-dim);\n  font-size: 15px;\n  line-height: 1.65;\n}\n\n.tm-row-user-text {\n  white-space: pre-wrap;\n  overflow-wrap: anywhere;\n}\n\n.tm-row-tag {\n  display: flex;\n  align-items: center;\n  gap: 8px;\n  margin-bottom: 8px;\n  color: var(--tm-hud);\n  font-family: var(--tm-font-mono);\n  font-size: 11px;\n  line-height: 1;\n  letter-spacing: 0.14em;\n  text-transform: uppercase;\n}\n\n.tm-row-glyph {\n  font-size: 10px;\n  opacity: 0.9;\n}\n\n.tm-row-text {\n  position: relative;\n}\n\n.tm-row-waiting {\n  margin: 0;\n  color: var(--tm-text-dim);\n  font-size: 14px;\n  line-height: 1.6;\n}\n\n.tm-caret {\n  display: inline-block;\n  width: 7px;\n  height: 12px;\n  background: var(--tm-hud);\n  box-shadow: 0 0 8px var(--tm-hud);\n  animation: tm-caret 1.1s steps(1, end) infinite;\n}\n\n.tm-row-enter {\n  animation: tm-line-enter var(--tm-line-enter-ms) var(--tm-ease-settle) both;\n}\n\n.tm-decode-seg {\n  white-space: pre-wrap;\n}\n\n.tm-decode-char {\n  display: inline;\n  animation: tm-char-in var(--tm-char-in-ms) var(--tm-ease-settle) both;\n}\n\n.tm-decode-chunk {\n  display: inline;\n}\n\n.tm-row-retry {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 8px;\n  margin: 0 0 18px;\n  color: var(--tm-text-dim);\n  font-size: 12px;\n  line-height: 1.5;\n}\n\n.tm-retry-dot {\n  flex: none;\n  width: 7px;\n  height: 7px;\n  border-radius: 50%;\n  background: var(--tm-accent);\n  box-shadow: 0 0 10px var(--tm-accent);\n  animation: tm-retry-pulse 1.6s var(--tm-ease-standard) infinite;\n}\n\n.tm-retry-label {\n  color: var(--tm-accent);\n  font-family: var(--tm-font-mono);\n  font-size: 12px;\n  letter-spacing: 0.04em;\n}\n\n.tm-retry-note {\n  flex: 1 1 240px;\n  min-width: 0;\n  font-size: 12px;\n  line-height: 1.5;\n  color: var(--tm-text-dim);\n}\n\n/* ── empty state ────────────────────────────────────────────────────────── */\n.tm-empty {\n  display: flex;\n  flex-direction: column;\n  gap: 10px;\n  max-width: 560px;\n  margin: auto;\n  padding: 24px;\n  text-align: center;\n}\n\n.tm-empty-title {\n  color: var(--tm-hud);\n  font-family: var(--tm-font-mono);\n  font-size: clamp(28px, 6vw, 44px);\n  font-weight: 700;\n  letter-spacing: 0.22em;\n  text-shadow:\n    0 0 18px color-mix(in srgb, var(--tm-rain-bright) 55%, transparent),\n    0 0 46px color-mix(in srgb, var(--tm-rain-mid) 35%, transparent);\n}\n\n.tm-empty-tagline {\n  color: var(--tm-text-dim);\n  font-family: var(--tm-font-mono);\n  font-size: 12px;\n  letter-spacing: 0.24em;\n  text-transform: uppercase;\n}\n\n.tm-empty-hint {\n  margin: 8px 0 0;\n  color: var(--tm-text-dim);\n  font-size: 14px;\n  line-height: 1.7;\n}\n\n/* ── HUD ────────────────────────────────────────────────────────────────── */\n.tm-hud {\n  position: absolute;\n  left: 20px;\n  top: 14px;\n  z-index: 6;\n  display: flex;\n  align-items: center;\n  gap: 8px;\n  max-width: calc(100% - 40px);\n  padding: 6px 12px;\n  overflow: hidden;\n  border: 1px solid var(--tm-panel-border);\n  border-radius: 999px;\n  background: var(--tm-panel-bg);\n  color: var(--tm-hud);\n  font-family: var(--tm-font-mono);\n  font-size: 12px;\n  line-height: 1.3;\n  letter-spacing: 0.08em;\n  text-transform: uppercase;\n  white-space: nowrap;\n  pointer-events: none;\n  -webkit-backdrop-filter: blur(8px);\n  backdrop-filter: blur(8px);\n  transition: color var(--tm-text-color-ms) linear, border-color 220ms linear;\n}\n\n.tm-hud-item {\n  display: inline-flex;\n  align-items: center;\n  gap: 6px;\n  flex: 0 1 auto;\n  min-width: 0;\n  overflow: hidden;\n}\n\n.tm-hud-mode {\n  flex: 0 2 auto;\n}\n\n.tm-hud-label,\n.tm-hud-activity,\n.tm-hud-reduced {\n  min-width: 0;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n\n.tm-hud-sep {\n  flex: none;\n  opacity: 0.45;\n}\n\n.tm-root[data-tm-mode="error"] .tm-hud {\n  display: none;\n}\n\n.tm-shape {\n  display: block;\n  flex: none;\n}\n\n/* ── buttons ────────────────────────────────────────────────────────────── */\n.tm-btn {\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  min-height: 34px;\n  padding: 8px 14px;\n  border: 1px solid var(--tm-panel-border);\n  border-radius: 999px;\n  background: transparent;\n  color: var(--tm-panel-text);\n  font-size: 13px;\n  line-height: 1.2;\n  cursor: pointer;\n  transition:\n    background-color var(--tm-text-color-ms) var(--tm-ease-standard),\n    border-color var(--tm-text-color-ms) var(--tm-ease-standard),\n    transform var(--tm-text-color-ms) var(--tm-ease-standard);\n}\n\n.tm-btn:hover {\n  background: color-mix(in srgb, var(--tm-accent) 14%, transparent);\n}\n\n.tm-btn:active {\n  transform: translateY(1px);\n}\n\n.tm-btn:focus-visible {\n  outline: 2px solid var(--tm-accent);\n  outline-offset: 2px;\n}\n\n.tm-btn-primary {\n  border-color: transparent;\n  background: var(--tm-accent);\n  color: #08121c;\n  font-weight: 600;\n}\n\n.tm-btn-primary:hover {\n  background: color-mix(in srgb, var(--tm-accent) 86%, #ffffff);\n}\n\n/* ── review panel ───────────────────────────────────────────────────────── */\n.tm-review-layer {\n  position: absolute;\n  inset: 0;\n  z-index: 20;\n  pointer-events: none;\n}\n\n.tm-review-backdrop {\n  position: absolute;\n  inset: 0;\n  z-index: 0;\n  pointer-events: auto;\n  background: rgba(0, 0, 0, 0.45);\n  animation: tm-fade-in var(--tm-backdrop-ms) var(--tm-ease-standard) both;\n}\n\n.tm-panel {\n  position: absolute;\n  top: 10%;\n  left: 50%;\n  z-index: 1;\n  display: flex;\n  flex-direction: column;\n  width: min(560px, calc(100vw - 32px));\n  max-width: calc(100% - 32px);\n  max-height: min(calc(100% - 10% - 16px), 720px);\n  overflow: hidden;\n  border: 1px solid var(--tm-panel-border);\n  border-radius: 16px;\n  background: var(--tm-panel-bg);\n  color: var(--tm-panel-text);\n  box-shadow:\n    0 24px 70px rgba(0, 0, 0, 0.5),\n    0 0 44px color-mix(in srgb, var(--tm-accent) 20%, transparent);\n  -webkit-backdrop-filter: blur(14px) saturate(1.15);\n  backdrop-filter: blur(14px) saturate(1.15);\n  transform: translateX(-50%);\n  pointer-events: auto;\n  transition: top 220ms var(--tm-ease-standard), max-height 220ms var(--tm-ease-standard);\n}\n\n.tm-panel-enter {\n  animation: tm-panel-in var(--tm-panel-enter-ms) var(--tm-ease-enter) var(--tm-panel-enter-delay) both;\n}\n\n.tm-panel-leave {\n  animation: tm-panel-out var(--tm-panel-exit-ms) var(--tm-ease-exit) both;\n}\n\n.tm-panel-head {\n  display: flex;\n  flex: none;\n  align-items: center;\n  gap: 10px;\n  padding: 16px 20px 14px;\n  border-bottom: 1px solid color-mix(in srgb, var(--tm-panel-border) 55%, transparent);\n}\n\n.tm-panel-icon {\n  display: inline-flex;\n  flex: none;\n  color: var(--tm-accent);\n}\n\n.tm-panel-title {\n  flex: 1 1 auto;\n  min-width: 0;\n  margin: 0;\n  font-size: 20px;\n  font-weight: 600;\n  line-height: 1.3;\n  letter-spacing: 0.01em;\n}\n\n.tm-panel-count {\n  flex: none;\n  color: var(--tm-accent);\n  font-family: var(--tm-font-mono);\n  font-size: 12px;\n  letter-spacing: 0.06em;\n  white-space: nowrap;\n}\n\n.tm-panel-body {\n  flex: 1 1 auto;\n  min-height: 0;\n  padding: 14px 20px;\n  overflow-y: auto;\n  overscroll-behavior: contain;\n  scrollbar-width: thin;\n  scrollbar-color: color-mix(in srgb, var(--tm-accent) 42%, transparent) transparent;\n}\n\n.tm-review-list {\n  display: flex;\n  flex-direction: column;\n  gap: 12px;\n  margin: 0;\n  padding: 0;\n  list-style: none;\n}\n\n.tm-review-item {\n  display: flex;\n  flex-direction: column;\n  gap: 8px;\n  padding: 12px 14px;\n  border: 1px solid color-mix(in srgb, var(--tm-panel-border) 45%, transparent);\n  border-radius: 12px;\n  background: color-mix(in srgb, var(--tm-code-bg) 70%, transparent);\n}\n\n.tm-review-badge {\n  align-self: flex-start;\n  padding: 3px 9px;\n  border: 1px solid color-mix(in srgb, var(--tm-accent) 50%, transparent);\n  border-radius: 999px;\n  color: var(--tm-accent);\n  font-family: var(--tm-font-mono);\n  font-size: 11px;\n  line-height: 1.3;\n  letter-spacing: 0.1em;\n  text-transform: uppercase;\n}\n\n.tm-review-item-title {\n  margin: 0;\n  font-size: 16px;\n  font-weight: 600;\n  line-height: 1.45;\n  overflow-wrap: anywhere;\n}\n\n.tm-review-reason {\n  margin: 0;\n  color: var(--tm-text-dim);\n  font-size: 14px;\n  line-height: 1.6;\n  white-space: pre-wrap;\n  overflow-wrap: anywhere;\n}\n\n.tm-review-note {\n  color: var(--tm-text-dim);\n  font-size: 12px;\n}\n\n.tm-review-questions {\n  display: flex;\n  flex-direction: column;\n  gap: 10px;\n  margin: 0;\n  padding: 0;\n  list-style: none;\n}\n\n.tm-review-question {\n  display: flex;\n  flex-direction: column;\n  gap: 6px;\n}\n\n.tm-review-qhead {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 8px;\n}\n\n.tm-review-qheader {\n  color: var(--tm-accent);\n  font-family: var(--tm-font-mono);\n  font-size: 12px;\n  letter-spacing: 0.06em;\n}\n\n.tm-review-qtag {\n  padding: 1px 7px;\n  border: 1px solid color-mix(in srgb, var(--tm-panel-border) 50%, transparent);\n  border-radius: 999px;\n  color: var(--tm-text-dim);\n  font-size: 11px;\n}\n\n.tm-review-qtext {\n  margin: 0;\n  font-size: 15px;\n  line-height: 1.65;\n  white-space: pre-wrap;\n  overflow-wrap: anywhere;\n}\n\n.tm-review-detail {\n  display: flex;\n  flex-direction: column;\n  gap: 4px;\n}\n\n.tm-review-detail-label {\n  color: var(--tm-text-dim);\n  font-family: var(--tm-font-mono);\n  font-size: 11px;\n  letter-spacing: 0.1em;\n  text-transform: uppercase;\n}\n\n.tm-plan-detail {\n  max-height: 200px;\n  margin: 0;\n  padding: 10px 12px;\n  overflow: auto;\n  border-radius: 10px;\n  background: var(--tm-code-bg);\n  color: var(--tm-panel-text);\n  font-family: var(--tm-font-mono);\n  font-size: 13.5px;\n  line-height: 1.6;\n  white-space: pre-wrap;\n  overflow-wrap: anywhere;\n}\n\n.tm-options {\n  display: flex;\n  flex-direction: column;\n  gap: 6px;\n  margin: 0;\n  padding: 0;\n  list-style: none;\n}\n\n.tm-option {\n  display: flex;\n  flex-direction: column;\n  gap: 2px;\n  padding: 2px 0 2px 10px;\n  border-left: 2px solid color-mix(in srgb, var(--tm-accent) 45%, transparent);\n}\n\n.tm-option-label {\n  color: var(--tm-panel-text);\n  font-size: 14px;\n  font-weight: 550;\n  line-height: 1.5;\n}\n\n.tm-option-desc {\n  color: var(--tm-text-dim);\n  font-size: 12.5px;\n  line-height: 1.5;\n}\n\n.tm-panel-foot {\n  display: flex;\n  flex: none;\n  flex-direction: column;\n  align-items: flex-start;\n  gap: 10px;\n  padding: 12px 20px 16px;\n  border-top: 1px solid color-mix(in srgb, var(--tm-panel-border) 45%, transparent);\n}\n\n.tm-panel-note {\n  margin: 0;\n  color: var(--tm-text-dim);\n  font-size: 12.5px;\n  line-height: 1.55;\n}\n\n.tm-panel-warn {\n  margin: 0;\n  color: var(--tm-accent);\n  font-size: 12.5px;\n  line-height: 1.55;\n}\n\n/* With an error card on screen the review panel slides below its measured height. */\n.tm-root[data-tm-mode="error"] .tm-panel {\n  top: calc(24px + var(--tm-error-height, 0px) + 12px);\n  max-height: min(calc(100% - 24px - var(--tm-error-height, 0px) - 12px - 16px), 720px);\n}\n\n/* ── error card ─────────────────────────────────────────────────────────── */\n.tm-error {\n  position: absolute;\n  top: 24px;\n  left: 50%;\n  z-index: 30;\n  display: flex;\n  width: min(720px, calc(100vw - 32px));\n  max-width: calc(100% - 32px);\n  max-height: min(420px, calc(100% - 48px));\n  overflow: hidden;\n  border: 1px solid var(--tm-panel-border);\n  border-radius: 14px;\n  background: var(--tm-panel-bg);\n  color: var(--tm-panel-text);\n  box-shadow:\n    0 22px 60px rgba(0, 0, 0, 0.55),\n    0 0 40px color-mix(in srgb, var(--tm-accent) 24%, transparent);\n  -webkit-backdrop-filter: blur(14px);\n  backdrop-filter: blur(14px);\n  transform: translateX(-50%);\n  animation: tm-card-in var(--tm-card-enter-ms) var(--tm-ease-enter) both;\n}\n\n.tm-error-bar {\n  position: absolute;\n  top: 0;\n  bottom: 0;\n  left: 0;\n  width: 4px;\n  background: var(--tm-accent);\n}\n\n.tm-error-main {\n  display: flex;\n  flex: 1 1 auto;\n  flex-direction: column;\n  gap: 10px;\n  min-width: 0;\n  min-height: 0;\n  padding: 16px 20px 14px 22px;\n  overflow-y: auto;\n  overscroll-behavior: contain;\n  scrollbar-width: thin;\n  scrollbar-color: color-mix(in srgb, var(--tm-accent) 42%, transparent) transparent;\n}\n\n.tm-error-head {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 10px;\n}\n\n.tm-error-icon {\n  display: inline-flex;\n  flex: none;\n  color: var(--tm-accent);\n}\n\n.tm-error-title {\n  flex: 1 1 auto;\n  min-width: 0;\n  margin: 0;\n  font-size: 26px;\n  font-weight: 650;\n  line-height: 1.25;\n  letter-spacing: 0.005em;\n}\n\n.tm-error-code {\n  flex: none;\n  max-width: 100%;\n  padding: 2px 8px;\n  border: 1px solid var(--tm-panel-border);\n  border-radius: 6px;\n  background: var(--tm-code-bg);\n  color: var(--tm-accent);\n  font-family: var(--tm-font-mono);\n  font-size: 12px;\n  letter-spacing: 0.04em;\n  overflow-wrap: anywhere;\n}\n\n.tm-error-message {\n  margin: 0;\n  color: var(--tm-panel-text);\n  font-size: 15px;\n  line-height: 1.65;\n  white-space: pre-wrap;\n  overflow-wrap: anywhere;\n}\n\n.tm-error-meta {\n  margin: 0;\n  color: var(--tm-text-dim);\n  font-family: var(--tm-font-mono);\n  font-size: 12px;\n  letter-spacing: 0.04em;\n}\n\n.tm-error-retry {\n  margin: 0;\n  color: var(--tm-text-dim);\n  font-size: 13px;\n  line-height: 1.5;\n}\n\n.tm-error-actions {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 8px;\n}\n\n.tm-error-hint {\n  margin: 0;\n  color: var(--tm-text-dim);\n  font-size: 12px;\n  line-height: 1.5;\n}\n\n.tm-error-details {\n  color: var(--tm-text-dim);\n  font-size: 12.5px;\n  line-height: 1.5;\n}\n\n.tm-error-details summary {\n  width: fit-content;\n  cursor: pointer;\n  user-select: none;\n}\n\n.tm-error-details summary:focus-visible {\n  outline: 2px solid var(--tm-accent);\n  outline-offset: 2px;\n  border-radius: 4px;\n}\n\n.tm-error-pre {\n  max-height: 220px;\n  margin: 8px 0 0;\n  padding: 12px 14px;\n  overflow: auto;\n  border-radius: 10px;\n  background: var(--tm-code-bg);\n  color: var(--tm-panel-text);\n  font-family: var(--tm-font-mono);\n  font-size: 13px;\n  line-height: 1.6;\n  white-space: pre-wrap;\n  overflow-wrap: anywhere;\n}\n\n/* ── keyframes ──────────────────────────────────────────────────────────── */\n@keyframes tm-mount {\n  from { opacity: 0; }\n  to { opacity: 1; }\n}\n\n@keyframes tm-line-enter {\n  from {\n    opacity: 0;\n    transform: translateY(calc(-1 * var(--tm-line-enter-offset)));\n    filter: blur(2px);\n  }\n  to {\n    opacity: 1;\n    transform: translateY(0);\n    filter: blur(0);\n  }\n}\n\n@keyframes tm-char-in {\n  from {\n    opacity: 0;\n    text-shadow: 0 0 10px var(--tm-rain-bright);\n  }\n  to {\n    opacity: 1;\n    text-shadow: 0 0 0 transparent;\n  }\n}\n\n@keyframes tm-caret {\n  0%, 61% { opacity: 0.95; }\n  62%, 100% { opacity: 0.18; }\n}\n\n@keyframes tm-retry-pulse {\n  0%, 100% { opacity: 0.55; transform: scale(0.92); }\n  50% { opacity: 1; transform: scale(1.08); }\n}\n\n@keyframes tm-fade-in {\n  from { opacity: 0; }\n  to { opacity: 1; }\n}\n\n@keyframes tm-panel-in {\n  from {\n    opacity: 0;\n    transform: translate(-50%, 12px) scale(0.985);\n  }\n  to {\n    opacity: 1;\n    transform: translate(-50%, 0) scale(1);\n  }\n}\n\n@keyframes tm-panel-out {\n  from {\n    opacity: 1;\n    transform: translate(-50%, 0) scale(1);\n  }\n  to {\n    opacity: 0;\n    transform: translate(-50%, 8px) scale(0.99);\n  }\n}\n\n@keyframes tm-panel-in-narrow {\n  from {\n    opacity: 0;\n    transform: translateY(18px);\n  }\n  to {\n    opacity: 1;\n    transform: translateY(0);\n  }\n}\n\n@keyframes tm-panel-out-narrow {\n  from {\n    opacity: 1;\n    transform: translateY(0);\n  }\n  to {\n    opacity: 0;\n    transform: translateY(12px);\n  }\n}\n\n@keyframes tm-card-in {\n  from {\n    opacity: 0;\n    transform: translate(-50%, calc(-1 * var(--tm-card-offset)));\n  }\n  to {\n    opacity: 1;\n    transform: translate(-50%, 0);\n  }\n}\n\n@keyframes tm-flash {\n  0% { opacity: 0; }\n  45% { opacity: var(--tm-state-flash-alpha); }\n  100% { opacity: 0; }\n}\n\n@keyframes tm-activity-breathe {\n  0%, 100% { opacity: 0.025; }\n  50% { opacity: 0.095; }\n}\n\n@keyframes tm-activity-pulse-once {\n  0% { opacity: 0; }\n  20% { opacity: 0.1; }\n  100% { opacity: 0; }\n}\n\n@keyframes tm-activity-scan {\n  0% { top: -2px; opacity: 0; }\n  10% { opacity: 0.3; }\n  85% { opacity: 0.3; }\n  100% { top: 100%; opacity: 0; }\n}\n\n@keyframes tm-activity-dot-pulse {\n  0%, 100% { opacity: 0.55; transform: scale(0.85); }\n  50% { opacity: 1; transform: scale(1); }\n}\n\n@keyframes tm-activity-pill-in {\n  from { opacity: 0; transform: translate(-50%, -4px); }\n  to { opacity: 1; transform: translate(-50%, 0); }\n}\n\n/* ── narrow screens ─────────────────────────────────────────────────────── */\n@media (max-width: 720px) {\n  .tm-lane {\n    padding: 52px 16px 180px;\n  }\n\n  .tm-row {\n    font-size: 15px;\n    line-height: 1.65;\n  }\n\n  .tm-row-user {\n    font-size: 14px;\n    line-height: 1.6;\n  }\n\n  .tm-hud {\n    left: 12px;\n    top: 10px;\n    max-width: calc(100% - 24px);\n    font-size: 11px;\n  }\n\n  .tm-error {\n    top: 12px;\n    width: calc(100% - 24px);\n    max-width: calc(100% - 24px);\n    max-height: min(42%, 240px);\n  }\n\n  .tm-error-title {\n    font-size: 22px;\n  }\n}\n\n@media (max-width: 640px) {\n  .tm-panel {\n    top: auto;\n    right: 0;\n    bottom: 0;\n    left: 0;\n    width: 100%;\n    max-width: none;\n    max-height: min(86%, 100%);\n    border-bottom: none;\n    border-radius: 16px 16px 0 0;\n    transform: none;\n  }\n\n  .tm-root[data-tm-mode="error"] .tm-panel {\n    top: auto;\n    bottom: 0;\n    max-height: min(calc(100% - 12px - var(--tm-error-height, 0px) - 12px), 100%);\n  }\n\n  .tm-panel-enter {\n    animation-name: tm-panel-in-narrow;\n  }\n\n  .tm-panel-leave {\n    animation-name: tm-panel-out-narrow;\n  }\n\n  .tm-activity {\n    top: 12px;\n    max-width: calc(100% - 24px);\n    padding: 5px 12px 5px 10px;\n    font-size: 11.5px;\n  }\n}\n\n@media (max-width: 560px) {\n  .tm-hud-tier,\n  .tm-hud-tier-sep {\n    display: none;\n  }\n}\n\n/* ── reduced motion: no rain animation, no decoding, no jitter, no flash ── */\n.tm-root.tm-reduced,\n.tm-root.tm-reduced *,\n.tm-root.tm-reduced *::before,\n.tm-root.tm-reduced *::after {\n  animation: none !important;\n  transition: none !important;\n}\n\n.tm-root.tm-reduced .tm-error-flash {\n  display: none;\n}\n\n.tm-root.tm-reduced .tm-activity-fx {\n  display: none;\n}\n\n.tm-root.tm-reduced .tm-error,\n.tm-root.tm-reduced .tm-panel-enter,\n.tm-root.tm-reduced .tm-panel-leave {\n  opacity: 1;\n}\n\n.tm-root.tm-reduced .tm-error {\n  transform: translateX(-50%);\n}\n\n.tm-root.tm-reduced .tm-panel-enter,\n.tm-root.tm-reduced .tm-panel-leave {\n  transform: translateX(-50%);\n}\n\n@media (max-width: 640px) {\n  .tm-root.tm-reduced .tm-panel-enter,\n  .tm-root.tm-reduced .tm-panel-leave {\n    transform: none;\n  }\n}\n\n.tm-error-leave {\n  animation: tm-card-out var(--tm-card-exit-ms) var(--tm-ease-exit) both;\n}\n\n@keyframes tm-card-out {\n  from {\n    opacity: 1;\n    transform: translate(-50%, 0);\n  }\n  to {\n    opacity: 0;\n    transform: translate(-50%, -6px);\n  }\n}\n\n/* ── completion overlay ─────────────────────────────────────────────────── */\n/* Sits above the rain, feedback pill and activity ambience, below the review (20) and error (30)\n   layers. Stays inside the stage; the final visible answer text is the only content. */\n.tm-root .tm-completion-layer {\n  position: absolute;\n  inset: 0;\n  z-index: 19;\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  padding: 24px 16px;\n  pointer-events: none;\n}\n\n.tm-root .tm-completion-layer-leave {\n  pointer-events: none;\n}\n\n.tm-root .tm-completion-backdrop {\n  position: absolute;\n  inset: 0;\n  background:\n    radial-gradient(ellipse at 50% 46%, color-mix(in srgb, var(--tm-accent) 10%, transparent), transparent 62%),\n    rgba(1, 5, 8, 0.66);\n  pointer-events: auto;\n  animation: tm-completion-veil-in var(--tm-backdrop-ms) var(--tm-ease-standard) both;\n}\n\n.tm-root .tm-completion-layer-leave .tm-completion-backdrop {\n  pointer-events: none;\n  animation: tm-completion-veil-out var(--tm-completion-exit-ms) var(--tm-ease-exit) both;\n}\n\n.tm-root .tm-completion {\n  position: relative;\n  z-index: 1;\n  isolation: isolate;\n  display: flex;\n  flex-direction: column;\n  width: min(660px, calc(100vw - 32px));\n  max-width: 100%;\n  max-height: min(calc(100% - 48px), 620px);\n  overflow: hidden;\n  border: 1px solid color-mix(in srgb, var(--tm-accent) 38%, rgba(255, 255, 255, 0.12));\n  border-radius: 20px;\n  background:\n    linear-gradient(180deg, color-mix(in srgb, var(--tm-accent) 8%, rgba(6, 15, 20, 0.96)) 0%, rgba(4, 11, 16, 0.97) 34%, rgba(3, 8, 12, 0.985) 100%);\n  color: var(--tm-panel-text);\n  box-shadow:\n    0 1px 0 rgba(255, 255, 255, 0.14) inset,\n    0 0 0 1px rgba(255, 255, 255, 0.035) inset,\n    0 36px 96px -24px rgba(0, 0, 0, 0.86),\n    0 0 90px -32px color-mix(in srgb, var(--tm-accent) 62%, transparent);\n  -webkit-backdrop-filter: blur(22px) saturate(1.25);\n  backdrop-filter: blur(22px) saturate(1.25);\n  pointer-events: auto;\n}\n\n.tm-root .tm-completion::before {\n  content: "";\n  position: absolute;\n  inset: 0;\n  z-index: 0;\n  border-radius: inherit;\n  background-image:\n    linear-gradient(color-mix(in srgb, var(--tm-hud) 8%, transparent) 1px, transparent 1px),\n    linear-gradient(90deg, color-mix(in srgb, var(--tm-hud) 8%, transparent) 1px, transparent 1px);\n  background-size: 28px 28px;\n  -webkit-mask-image: radial-gradient(ellipse 90% 82% at 12% 0%, #000 0%, transparent 72%);\n  mask-image: radial-gradient(ellipse 90% 82% at 12% 0%, #000 0%, transparent 72%);\n  opacity: 0.7;\n  pointer-events: none;\n}\n\n.tm-root .tm-completion::after {\n  content: "";\n  position: absolute;\n  top: -1px;\n  right: 14%;\n  left: 14%;\n  z-index: 2;\n  height: 1px;\n  background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--tm-rain-head) 88%, transparent) 50%, transparent);\n  box-shadow: 0 0 18px 2px color-mix(in srgb, var(--tm-accent) 46%, transparent);\n  opacity: 0.9;\n  pointer-events: none;\n}\n\n.tm-root .tm-completion > * {\n  position: relative;\n  z-index: 1;\n}\n\n.tm-root .tm-completion-enter {\n  animation: tm-completion-in var(--tm-completion-enter-ms) var(--tm-ease-enter) both;\n}\n\n.tm-root .tm-completion-leave {\n  animation: tm-completion-out var(--tm-completion-exit-ms) var(--tm-ease-exit) both;\n  pointer-events: none;\n}\n\n.tm-root .tm-completion-head {\n  display: flex;\n  flex: none;\n  align-items: center;\n  gap: 16px;\n  padding: 22px 28px 18px;\n  overflow: hidden;\n  border-bottom: 1px solid color-mix(in srgb, var(--tm-accent) 16%, transparent);\n  background: linear-gradient(180deg, color-mix(in srgb, var(--tm-accent) 7%, transparent), transparent);\n}\n\n.tm-root .tm-completion-head::after {\n  content: "";\n  position: absolute;\n  bottom: -1px;\n  left: 0;\n  width: 34%;\n  height: 1px;\n  background: linear-gradient(90deg, transparent, var(--tm-rain-head), transparent);\n  filter: drop-shadow(0 0 5px var(--tm-accent));\n  opacity: 0;\n  pointer-events: none;\n  animation: tm-completion-sheen var(--tm-completion-sweep-ms) var(--tm-ease-standard) infinite;\n}\n\n.tm-root .tm-completion-sigil {\n  position: relative;\n  display: grid;\n  flex: none;\n  place-items: center;\n  width: 54px;\n  height: 54px;\n  color: var(--tm-rain-head);\n  filter: drop-shadow(0 0 10px color-mix(in srgb, var(--tm-accent) 62%, transparent));\n}\n\n.tm-root .tm-completion-sigil svg {\n  position: relative;\n  z-index: 1;\n  width: 100%;\n  height: 100%;\n}\n\n.tm-root .tm-completion-sigil::before {\n  content: "";\n  position: absolute;\n  inset: -10px;\n  border-radius: 50%;\n  background: radial-gradient(circle, color-mix(in srgb, var(--tm-accent) 34%, transparent) 0%, transparent 68%);\n  opacity: 0.9;\n  pointer-events: none;\n}\n\n.tm-root .tm-completion-sigil::after {\n  content: "";\n  position: absolute;\n  inset: -4px;\n  border: 1px solid color-mix(in srgb, var(--tm-accent) 22%, transparent);\n  border-top-color: var(--tm-accent);\n  border-right-color: color-mix(in srgb, var(--tm-accent) 55%, transparent);\n  border-radius: 50%;\n  opacity: 0.8;\n  pointer-events: none;\n  animation: tm-completion-orbit 14s linear infinite;\n}\n\n.tm-root .tm-completion-heading {\n  display: flex;\n  flex: 1 1 auto;\n  flex-direction: column;\n  gap: 4px;\n  min-width: 0;\n}\n\n.tm-root .tm-completion-kicker {\n  overflow: hidden;\n  color: var(--tm-hud);\n  font-family: var(--tm-font-mono);\n  font-size: 10.5px;\n  font-weight: 500;\n  line-height: 1.2;\n  letter-spacing: 0.24em;\n  text-overflow: ellipsis;\n  text-transform: uppercase;\n  white-space: nowrap;\n  opacity: 0.86;\n}\n\n.tm-root .tm-completion-title {\n  margin: 0;\n  color: var(--tm-panel-text);\n  font-family: var(--tm-font-body);\n  font-size: 23px;\n  font-weight: 600;\n  line-height: 1.25;\n  letter-spacing: 0.02em;\n  text-shadow: 0 0 20px color-mix(in srgb, var(--tm-accent) 22%, transparent);\n}\n\n.tm-root .tm-completion-body {\n  flex: 1 1 auto;\n  min-height: 0;\n  max-height: min(46vh, 420px);\n  padding: 24px 28px;\n  overflow: auto;\n  overscroll-behavior: contain;\n  scrollbar-color: color-mix(in srgb, var(--tm-accent) 42%, transparent) transparent;\n  scrollbar-width: thin;\n  background: linear-gradient(180deg, rgba(255, 255, 255, 0.022), transparent 72%);\n}\n\n.tm-root .tm-completion-body::-webkit-scrollbar {\n  width: 6px;\n}\n\n.tm-root .tm-completion-body::-webkit-scrollbar-track {\n  background: transparent;\n}\n\n.tm-root .tm-completion-body::-webkit-scrollbar-thumb {\n  border-radius: 999px;\n  background: color-mix(in srgb, var(--tm-accent) 38%, transparent);\n}\n\n.tm-root .tm-completion-body:focus-visible {\n  outline: 2px solid color-mix(in srgb, var(--tm-accent) 78%, transparent);\n  outline-offset: -3px;\n}\n\n.tm-root .tm-completion-text {\n  color: var(--tm-panel-text);\n  font-family: var(--tm-font-body);\n  font-size: 15.5px;\n  font-weight: 400;\n  line-height: 1.82;\n  letter-spacing: 0.004em;\n  white-space: pre-wrap;\n  overflow-wrap: anywhere;\n  user-select: text;\n  -webkit-user-select: text;\n}\n\n.tm-root .tm-completion-foot {\n  display: flex;\n  flex: none;\n  align-items: center;\n  justify-content: space-between;\n  gap: 16px;\n  padding: 14px 22px 16px 28px;\n  border-top: 1px solid color-mix(in srgb, var(--tm-accent) 13%, transparent);\n  background: linear-gradient(180deg, transparent, rgba(0, 0, 0, 0.22));\n}\n\n.tm-root .tm-completion-spark {\n  flex: none;\n  width: 72px;\n  height: 6px;\n  background-image: radial-gradient(circle, var(--tm-accent) 1px, transparent 1.5px);\n  background-repeat: repeat-x;\n  background-size: 8px 6px;\n  -webkit-mask-image: linear-gradient(90deg, #000, transparent);\n  mask-image: linear-gradient(90deg, #000, transparent);\n  opacity: 0.72;\n}\n\n.tm-root .tm-completion-actions {\n  display: flex;\n  align-items: center;\n  justify-content: flex-end;\n  gap: 8px;\n  margin-left: auto;\n}\n\n.tm-root .tm-completion-action {\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  gap: 7px;\n  min-height: 36px;\n  padding: 0 14px;\n  border: 1px solid color-mix(in srgb, var(--tm-hud) 22%, transparent);\n  border-radius: 10px;\n  background: color-mix(in srgb, var(--tm-accent) 5%, rgba(255, 255, 255, 0.025));\n  color: color-mix(in srgb, var(--tm-panel-text) 88%, transparent);\n  font-family: var(--tm-font-body);\n  font-size: 13px;\n  font-weight: 500;\n  line-height: 1;\n  letter-spacing: 0.02em;\n  white-space: nowrap;\n  cursor: pointer;\n  user-select: none;\n  -webkit-user-select: none;\n  transition:\n    background-color var(--tm-text-color-ms) var(--tm-ease-standard),\n    border-color var(--tm-text-color-ms) var(--tm-ease-standard),\n    color var(--tm-text-color-ms) var(--tm-ease-standard),\n    box-shadow var(--tm-text-color-ms) var(--tm-ease-standard),\n    transform var(--tm-text-color-ms) var(--tm-ease-standard);\n}\n\n.tm-root .tm-completion-action:hover {\n  border-color: color-mix(in srgb, var(--tm-hud) 48%, transparent);\n  background: color-mix(in srgb, var(--tm-accent) 12%, rgba(255, 255, 255, 0.03));\n  color: var(--tm-panel-text);\n  box-shadow: 0 0 22px -8px color-mix(in srgb, var(--tm-accent) 64%, transparent);\n}\n\n.tm-root .tm-completion-action:active {\n  transform: translateY(1px);\n}\n\n.tm-root .tm-completion-action:focus-visible {\n  outline: 2px solid var(--tm-accent);\n  outline-offset: 2px;\n}\n\n.tm-root .tm-completion-action:disabled {\n  cursor: default;\n  opacity: 0.6;\n}\n\n.tm-root .tm-completion-action-failed {\n  border-color: color-mix(in srgb, var(--tm-rain-head) 55%, transparent);\n  color: var(--tm-rain-head);\n}\n\n.tm-root .tm-completion-action-primary {\n  border-color: color-mix(in srgb, var(--tm-rain-head) 42%, transparent);\n  background: linear-gradient(135deg, color-mix(in srgb, var(--tm-accent) 82%, #ffffff) 0%, var(--tm-accent) 58%);\n  color: #04120f;\n  font-weight: 650;\n  box-shadow:\n    0 10px 26px -12px color-mix(in srgb, var(--tm-accent) 82%, transparent),\n    0 1px 0 rgba(255, 255, 255, 0.32) inset;\n}\n\n.tm-root .tm-completion-action-primary:hover {\n  border-color: color-mix(in srgb, var(--tm-rain-head) 68%, transparent);\n  background: linear-gradient(135deg, color-mix(in srgb, var(--tm-accent) 70%, #ffffff) 0%, color-mix(in srgb, var(--tm-accent) 88%, #ffffff) 100%);\n  color: #04120f;\n  box-shadow:\n    0 12px 30px -10px color-mix(in srgb, var(--tm-accent) 86%, transparent),\n    0 1px 0 rgba(255, 255, 255, 0.4) inset;\n}\n\n@keyframes tm-completion-veil-in {\n  from { opacity: 0; }\n  to { opacity: 1; }\n}\n\n@keyframes tm-completion-veil-out {\n  from { opacity: 1; }\n  to { opacity: 0; }\n}\n\n@keyframes tm-completion-in {\n  from {\n    opacity: 0;\n    filter: blur(5px);\n    transform: translateY(18px) scale(0.965);\n  }\n  to {\n    opacity: 1;\n    filter: blur(0);\n    transform: translateY(0) scale(1);\n  }\n}\n\n@keyframes tm-completion-out {\n  from {\n    opacity: 1;\n    filter: blur(0);\n    transform: translateY(0) scale(1);\n  }\n  to {\n    opacity: 0;\n    filter: blur(3px);\n    transform: translateY(8px) scale(0.985);\n  }\n}\n\n@keyframes tm-completion-orbit {\n  to { transform: rotate(360deg); }\n}\n\n@keyframes tm-completion-sheen {\n  0% { opacity: 0; transform: translateX(-140%); }\n  12% { opacity: 0.9; }\n  58% { opacity: 0.55; }\n  76%, 100% { opacity: 0; transform: translateX(340%); }\n}\n\n@keyframes tm-completion-in-narrow {\n  from {\n    opacity: 0;\n    transform: translateY(34px);\n  }\n  to {\n    opacity: 1;\n    transform: translateY(0);\n  }\n}\n\n@keyframes tm-completion-out-narrow {\n  from {\n    opacity: 1;\n    transform: translateY(0);\n  }\n  to {\n    opacity: 0;\n    transform: translateY(20px);\n  }\n}\n\n@media (max-width: 640px) {\n  .tm-root .tm-completion-layer {\n    align-items: flex-end;\n    padding: 12px 0 0;\n  }\n\n  .tm-root .tm-completion {\n    width: 100%;\n    max-width: none;\n    max-height: min(84%, 100%);\n    border-bottom: none;\n    border-radius: 20px 20px 0 0;\n  }\n\n  .tm-root .tm-completion-enter {\n    animation-name: tm-completion-in-narrow;\n    animation-duration: var(--tm-completion-enter-ms);\n    animation-timing-function: var(--tm-ease-enter);\n  }\n\n  .tm-root .tm-completion-leave {\n    animation-name: tm-completion-out-narrow;\n    animation-duration: var(--tm-completion-exit-ms);\n    animation-timing-function: var(--tm-ease-exit);\n  }\n\n  .tm-root .tm-completion-head {\n    gap: 12px;\n    padding: 18px 20px 15px;\n  }\n\n  .tm-root .tm-completion-sigil {\n    width: 44px;\n    height: 44px;\n  }\n\n  .tm-root .tm-completion-title {\n    font-size: 20px;\n  }\n\n  .tm-root .tm-completion-kicker {\n    font-size: 9.5px;\n    letter-spacing: 0.2em;\n  }\n\n  .tm-root .tm-completion-body {\n    max-height: min(40vh, 340px);\n    padding: 18px 20px;\n  }\n\n  .tm-root .tm-completion-text {\n    font-size: 15px;\n    line-height: 1.76;\n  }\n\n  .tm-root .tm-completion-foot {\n    padding: 12px 16px 14px 20px;\n  }\n\n  .tm-root .tm-completion-spark {\n    display: none;\n  }\n\n  .tm-root .tm-completion-action {\n    min-height: 40px;\n    padding: 0 16px;\n  }\n}\n\n.tm-root.tm-reduced .tm-completion-enter,\n.tm-root.tm-reduced .tm-completion-leave {\n  opacity: 1;\n  filter: none;\n  transform: none;\n}\n\n.tm-root.tm-reduced .tm-completion-head::after {\n  left: 33%;\n  opacity: 0.6;\n  transform: none;\n}\n\n.tm-root.tm-reduced .tm-completion-sigil::after {\n  opacity: 0.55;\n  transform: none;\n}\n\n/* A dismissed live result leaves one quiet stage-resident trigger at the upper right.\n   It sits under the completion dialog layer so the backdrop fade reveals it smoothly. */\n.tm-root .tm-completion-reopen {\n  position: absolute;\n  top: 20px;\n  right: clamp(16px, 2.4vw, 28px);\n  z-index: 18;\n  isolation: isolate;\n  display: inline-flex;\n  align-items: center;\n  gap: 10px;\n  height: 46px;\n  padding: 0 11px 0 7px;\n  overflow: hidden;\n  border: 1px solid color-mix(in srgb, var(--tm-accent) 46%, rgba(255, 255, 255, 0.14));\n  border-radius: 13px;\n  background:\n    linear-gradient(180deg, rgba(255, 255, 255, 0.07) 0%, transparent 46%),\n    linear-gradient(135deg, color-mix(in srgb, var(--tm-accent) 16%, rgba(5, 14, 18, 0.95)) 0%, rgba(3, 9, 13, 0.965) 66%);\n  color: var(--tm-panel-text);\n  cursor: pointer;\n  box-shadow:\n    0 1px 0 rgba(255, 255, 255, 0.16) inset,\n    0 0 0 1px rgba(255, 255, 255, 0.035) inset,\n    0 16px 38px -16px rgba(0, 0, 0, 0.9),\n    0 0 36px -16px color-mix(in srgb, var(--tm-accent) 72%, transparent);\n  -webkit-backdrop-filter: blur(16px) saturate(1.25);\n  backdrop-filter: blur(16px) saturate(1.25);\n  animation: tm-completion-reopen-in 360ms var(--tm-ease-enter) both;\n  transition:\n    border-color 180ms var(--tm-ease-standard),\n    box-shadow 180ms var(--tm-ease-standard),\n    filter 180ms var(--tm-ease-standard);\n}\n\n.tm-root .tm-completion-reopen::before {\n  content: "";\n  position: absolute;\n  inset: 0;\n  z-index: -1;\n  border-radius: inherit;\n  background: linear-gradient(112deg, transparent 12%, color-mix(in srgb, var(--tm-rain-head) 12%, transparent) 46%, transparent 70%);\n  opacity: 0.6;\n  pointer-events: none;\n}\n\n.tm-root .tm-completion-reopen:hover {\n  border-color: color-mix(in srgb, var(--tm-accent) 70%, rgba(255, 255, 255, 0.18));\n  filter: brightness(1.08);\n  box-shadow:\n    0 1px 0 rgba(255, 255, 255, 0.2) inset,\n    0 0 0 1px rgba(255, 255, 255, 0.04) inset,\n    0 18px 42px -14px rgba(0, 0, 0, 0.9),\n    0 0 46px -14px color-mix(in srgb, var(--tm-accent) 86%, transparent);\n}\n\n.tm-root .tm-completion-reopen:active {\n  filter: brightness(0.96);\n}\n\n.tm-root .tm-completion-reopen:focus-visible {\n  outline: 2px solid var(--tm-accent);\n  outline-offset: 3px;\n}\n\n.tm-root .tm-completion-reopen-sigil {\n  display: grid;\n  flex: none;\n  place-items: center;\n  width: 32px;\n  height: 32px;\n  border: 1px solid color-mix(in srgb, var(--tm-accent) 34%, transparent);\n  border-radius: 9px;\n  background: radial-gradient(circle at 50% 32%, color-mix(in srgb, var(--tm-accent) 30%, transparent), color-mix(in srgb, var(--tm-accent) 7%, transparent));\n  color: var(--tm-rain-head);\n  box-shadow:\n    0 0 20px -8px color-mix(in srgb, var(--tm-accent) 76%, transparent),\n    0 1px 0 rgba(255, 255, 255, 0.12) inset;\n  pointer-events: none;\n}\n\n.tm-root .tm-completion-reopen-sigil svg {\n  display: block;\n  width: 24px;\n  height: 24px;\n}\n\n.tm-root .tm-completion-reopen-label {\n  color: var(--tm-panel-text);\n  font-size: 13px;\n  font-weight: 650;\n  letter-spacing: 0.055em;\n  line-height: 1;\n  white-space: nowrap;\n  text-shadow: 0 1px 12px rgba(0, 0, 0, 0.55);\n  pointer-events: none;\n}\n\n.tm-root .tm-completion-reopen-arrow {\n  display: grid;\n  flex: none;\n  place-items: center;\n  width: 23px;\n  height: 23px;\n  border: 1px solid color-mix(in srgb, var(--tm-accent) 26%, transparent);\n  border-radius: 7px;\n  background: color-mix(in srgb, var(--tm-accent) 10%, transparent);\n  color: var(--tm-accent);\n  pointer-events: none;\n  transition:\n    transform 200ms var(--tm-ease-settle),\n    color 180ms var(--tm-ease-standard),\n    background-color 180ms var(--tm-ease-standard);\n}\n\n.tm-root .tm-completion-reopen:hover .tm-completion-reopen-arrow {\n  color: var(--tm-rain-head);\n  background: color-mix(in srgb, var(--tm-accent) 22%, transparent);\n  transform: translate(1px, -1px);\n}\n\n@keyframes tm-completion-reopen-in {\n  from {\n    opacity: 0;\n    filter: blur(4px);\n    transform: translateY(-10px) scale(0.94);\n  }\n  to {\n    opacity: 1;\n    filter: blur(0);\n    transform: translateY(0) scale(1);\n  }\n}\n\n@media (max-width: 640px) {\n  .tm-root .tm-completion-reopen {\n    top: 12px;\n    right: 12px;\n    gap: 8px;\n    height: 42px;\n    padding: 0 9px 0 5px;\n    border-radius: 12px;\n  }\n\n  .tm-root .tm-completion-reopen-sigil {\n    width: 30px;\n    height: 30px;\n    border-radius: 8px;\n  }\n\n  .tm-root .tm-completion-reopen-label {\n    font-size: 12.5px;\n  }\n}\n\n.tm-root.tm-reduced .tm-completion-reopen {\n  opacity: 1;\n  filter: none;\n  transform: none;\n}\n\n.tm-root.tm-reduced .tm-completion-reopen-arrow {\n  transition: none;\n}\n';

// src/client/styles/tokens.css
var tokens_default = '/*\n * Design tokens for the TheMatrix conversation view.\n * Everything is scoped to .tm-root so the host shell is never affected.\n * The rain driver overwrites the palette custom properties (--tm-bg-a … --tm-mask) inline on the\n * root while a state transition is in flight; the values here are the idle-mode (green) defaults\n * used for the very first paint. The driver then keeps the variables in sync with the live mode.\n */\n.tm-root {\n  --tm-bg-a: #020d08;\n  --tm-bg-b: #062015;\n  --tm-glow: rgba(34, 197, 94, 0.2);\n  --tm-grid: rgba(110, 231, 183, 0.07);\n  --tm-rain-deep: #0b5a3a;\n  --tm-rain-mid: #10b981;\n  --tm-rain-bright: #34d399;\n  --tm-rain-head: #d1fae5;\n  --tm-text: #eafff4;\n  --tm-text-dim: #a7d9c0;\n  --tm-hud: #6ee7b7;\n  --tm-accent: #34d399;\n  --tm-code-bg: rgba(3, 22, 15, 0.84);\n  --tm-panel-bg: rgba(6, 28, 19, 0.94);\n  --tm-panel-border: rgba(110, 231, 183, 0.45);\n  --tm-panel-text: #eafff4;\n  --tm-mask: rgba(16, 185, 129, 0);\n\n  --tm-font-rain: "JetBrains Mono", "Cascadia Mono", Consolas, "Microsoft YaHei UI", "Noto Sans Mono CJK SC", monospace;\n  --tm-font-mono: "JetBrains Mono", "Cascadia Mono", Consolas, "Microsoft YaHei UI", "Noto Sans Mono CJK SC", monospace;\n  --tm-font-body: "Inter", "Segoe UI Variable Text", "Segoe UI", "PingFang SC", "Microsoft YaHei UI", "Noto Sans SC", system-ui, sans-serif;\n\n  /* Motion curves (must mirror EASE in src/shared/motion.ts). */\n  --tm-ease-settle: cubic-bezier(0.16, 1, 0.3, 1);\n  --tm-ease-enter: cubic-bezier(0.22, 1, 0.36, 1);\n  --tm-ease-standard: cubic-bezier(0.4, 0, 0.2, 1);\n  --tm-ease-exit: cubic-bezier(0.4, 0, 1, 1);\n\n  /* Durations (must mirror MOTION in src/shared/motion.ts). */\n  --tm-mount-ms: 240ms;\n  --tm-line-enter-ms: 480ms;\n  --tm-line-enter-max-ms: 560ms;\n  --tm-line-enter-offset: 18px;\n  --tm-char-in-ms: 240ms;\n  --tm-panel-enter-ms: 320ms;\n  --tm-panel-enter-delay: 100ms;\n  --tm-panel-exit-ms: 180ms;\n  --tm-backdrop-ms: 180ms;\n  --tm-completion-enter-ms: 480ms;\n  --tm-completion-exit-ms: 220ms;\n  --tm-completion-copy-flash-ms: 1800ms;\n  --tm-completion-sweep-ms: 5200ms;\n  --tm-card-enter-ms: 260ms;\n  --tm-card-exit-ms: 220ms;\n  --tm-card-offset: 6px;\n  --tm-flash-ms: 90ms;\n  --tm-activity-flash-ms: 1600ms;\n  --tm-activity-breathe-ms: 2600ms;\n  --tm-activity-retry-ms: 1800ms;\n  --tm-activity-scan-ms: 3600ms;\n  --tm-text-color-ms: 160ms;\n  --tm-bottom-fade: 80px;\n  --tm-state-flash-alpha: 0.12;\n}\n';

// src/client/index.tsx
var import_jsx_runtime9 = require("react/jsx-runtime");
var name = "dsh-the-matrix";
var inject = ["slots"];
var STYLE_ATTRIBUTE = "data-dsh-the-matrix";
function apply(ctx) {
  const localeStore = createLocaleStore();
  const t = createLiveTranslator(localeStore);
  const configFormRef = { current: null };
  let configPageRegistered = false;
  const mountStyles = () => {
    if (typeof document === "undefined") return () => void 0;
    const style = document.createElement("style");
    style.setAttribute(STYLE_ATTRIBUTE, "");
    style.textContent = `${tokens_default}
${matrix_default}
${config_default}`;
    document.documentElement.appendChild(style);
    return () => {
      style.remove();
    };
  };
  if (typeof ctx.effect === "function") {
    ctx.effect(mountStyles, "the-matrix: styles");
  } else {
    mountStyles();
  }
  function MatrixBoundView(props) {
    (0, import_react9.useSyncExternalStore)(localeStore.subscribe, localeStore.get, localeStore.get);
    return /* @__PURE__ */ (0, import_jsx_runtime9.jsx)(MatrixView, { ...props, configForm: configFormRef.current, t });
  }
  function MatrixConfigBoundPage(props) {
    const locale = (0, import_react9.useSyncExternalStore)(localeStore.subscribe, localeStore.get, localeStore.get);
    return /* @__PURE__ */ (0, import_jsx_runtime9.jsx)(
      MatrixConfigPage,
      {
        view: props.view,
        form: configFormRef.current,
        t,
        locale,
        onLocaleChange: localeStore.set
      }
    );
  }
  const attachConfigForms = (candidate) => {
    if (!isConfigFormsLike(candidate)) return;
    const services = candidate;
    let form;
    try {
      form = services.get(MATRIX_CONFIG_NAMESPACE);
    } catch {
      return;
    }
    if (form === null || typeof form !== "object") return;
    configFormRef.current = form;
    if (configPageRegistered) return;
    configPageRegistered = true;
    const registerPage = () => ctx.slots.inject("plugins.row.config", () => ctx.slots.register(
      { name: "plugins.row.config", key: MATRIX_CONFIG_ROW_KEY },
      MatrixConfigBoundPage
    ));
    if (typeof ctx.effect === "function") {
      ctx.effect(() => services.whileServed([MATRIX_CONFIG_NAMESPACE], registerPage), "the-matrix: configuration page");
    } else {
      services.whileServed([MATRIX_CONFIG_NAMESPACE], registerPage);
    }
  };
  ctx.slots.inject("conversation.view", () => ctx.slots.register(
    { name: "conversation.view", id: "thematrix", order: 50, label: () => t("view.label") },
    MatrixBoundView
  ));
  let direct;
  try {
    direct = typeof ctx.get === "function" ? ctx.get("configForms") : void 0;
  } catch {
    direct = void 0;
  }
  attachConfigForms(direct);
  if (configFormRef.current === null && typeof ctx.inject === "function") {
    ctx.inject(["configForms"], (child) => {
      let childService = child.configForms;
      if (childService === void 0 && typeof child.get === "function") {
        try {
          childService = child.get("configForms");
        } catch {
          childService = void 0;
        }
      }
      attachConfigForms(childService);
    });
  }
}
return module.exports; }, });
