import * as nodeFs from "node:fs";
import { join } from "node:path";

export const HOLD_SOURCE = "omo-keepwarm";
export const GOAL_LIVENESS_CAPABILITY = "goal-liveness";
export const SENSOR_STALE_MS = 45_000; // omo-health/extension/sensor.mjs heartbeat staleness, same as DAEMON_STALE_MS
export const RECHECK_MS = 10_000;
const ASK_USER = "ask-user";
const TERMINAL_MONITORS = "terminal-monitors";

import { readJsonSafe } from "./fsx.mjs";

export function installBackstop(pi, kw, { homeDir, sessionId, now, config, onError = () => {}, env = process.env, setTimeout: later = setTimeout, clearTimeout: cancel = clearTimeout }) {
  let timer = null;
  const wake = new Map(); // source -> live count
  let armedMonitor = false;
  let goalWait = false; // last value handed to controller.setGoalWait
  let holding = false;
  let tripped = false;
  let heldAtDisarm = false;

  const healthHome = () => env.OMO_HEALTH_HOME || join(homeDir, ".omo-health");

  function healthReady() {
    const sid = sessionId();
    if (typeof sid !== "string" || sid.length === 0) return false;
    if (nodeFs.existsSync(join(healthHome(), "stopped"))) return false;
    const daemon = readJsonSafe(join(healthHome(), "daemon.json"));
    if (!Number.isFinite(daemon?.ts) || daemon.stoppedMs || now() - daemon.ts > SENSOR_STALE_MS) return false;
    if (!Array.isArray(daemon?.capabilities) || !daemon.capabilities.includes(GOAL_LIVENESS_CAPABILITY)) return false;
    if (daemon.goalLiveness?.wakeReady !== true) return false;
    const scope = daemon.goalLiveness.actionScope;
    if (scope !== null && scope !== undefined) {
      if (!Array.isArray(scope)) return false;
      if (scope.length > 0 && !scope.includes(sid)) return false;
    }
    const sensor = readJsonSafe(join(healthHome(), "sensors", `${sid.replace(/[^A-Za-z0-9._-]/g, "_")}.json`));
    return Number.isFinite(sensor?.ts) && now() - sensor.ts <= SENSOR_STALE_MS && sensor.goalLivenessSchema === 1;
  }

  function emitHold(active) {
    const sent = pi.events?.emit?.("continuation_hold_state", { source: HOLD_SOURCE, active });
    if (sent && typeof sent.catch === "function") sent.catch((error) => onError("backstop-emit", error));
  }

  function setHolding(next) {
    if (next === holding) return;
    holding = next;
    emitHold(next);
  }

  function setGoalWait(next, kw) {
    if (next === goalWait) return;
    goalWait = next;
    if (kw) kw.controller.setGoalWait(next);
  }

  function evaluate() {
    try {
      const usable = Boolean(kw?.controller) && kw.isInert?.() !== true;
      const enabled = Boolean(sessionId());
      let total = 0;
      for (const count of wake.values()) total += count;
      const signal = enabled && usable && armedMonitor && total > 0 && !((wake.get(ASK_USER) ?? 0) > 0);
      setGoalWait(signal, usable ? kw : null);
      setHolding(signal && !tripped && kw.controller.snapshot()?.goalWait?.warm === true
        && config.get().backstop !== "off" && healthReady());
    } catch (error) {
      setHolding(false);
      onError("backstop", error);
    }
    if (armedMonitor && sessionId()) {
      if (timer === null) { timer = later(() => { timer = null; evaluate(); }, RECHECK_MS); timer?.unref?.(); }
    } else { cancel(timer); timer = null; }
  }

  const count = (value) => (Number.isFinite(value) ? Math.max(0, value) : 0);
  const on = (name, handler) => pi.events?.on?.(name, (data) => {
    try { handler(data ?? {}); } catch (error) { onError("backstop", error); }
    return undefined;
  });

  on("goal_continuation_timer_state", (data) => {
    const monitor = data.armed === true && data.kind === "monitor";
    if (data.armed === false && armedMonitor) heldAtDisarm = holding;
    if (monitor && !armedMonitor) heldAtDisarm = false;
    armedMonitor = monitor;
    evaluate();
  });
  on("goal_continuation_resumed", (data) => {
    const fired = heldAtDisarm && data.wakeCause === "timer";
    heldAtDisarm = false;
    if (fired) {
      tripped = true;
      onError("backstop-hold", new Error("senpi fired its backstop while held"));
    }
    evaluate();
  });
  on("wake_source_state", (data) => {
    if (typeof data.source === "string" && data.source.length > 0) wake.set(data.source, count(data.activeCount));
    evaluate();
  });
  on("terminal_monitor_state", (data) => {
    wake.set(TERMINAL_MONITORS, count(data.activeCount));
    evaluate();
  });
  on("continuation_hold_state", (data) => {
    if (data.source !== HOLD_SOURCE) evaluate();
  });

  // Session shutdown, /new, /resume: release, stop asking keepwarm for goal-wait warming, forget the old session.
  function reset() {
    armedMonitor = false;
    wake.clear();
    heldAtDisarm = false;
    // tripped stays: a senpi that ignored the hold once is not trusted again in this process.
    try {
      setHolding(false);
      const usable = Boolean(kw?.controller) && kw.isInert?.() !== true;
      setGoalWait(false, usable ? kw : null);
    } catch (error) { onError("backstop", error); }
    cancel(timer); timer = null;
  }
  pi.on("session_shutdown", reset);
  pi.on("session_start", reset);

  return { status: () => ({ holding, tripped }) };
}
