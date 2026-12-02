import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import runtime from "../src/runtime.mjs";
import { loadHostDeps } from "../src/subscription-warm.mjs";
import { DEFAULTS, createConfigSource, updateConfig } from "../src/config.mjs";
import { economics } from "../src/economics.mjs";
import { keepwarmHome } from "../src/paths.mjs";
import { computeGlobal } from "../src/status.mjs";
import { installBackstop } from "../src/backstop.mjs";

export function readPark(homeDir, id, now) {
  if (!id) return null;
  const blocked = { warm: false, untilMs: null, reason: "policy" };
  let row;
  try { row = JSON.parse(readFileSync(join(homeDir, ".omo/keepalive/park-state", encodeURIComponent(id) + ".json"), "utf8")); }
  catch (e) { return e.code === "ENOENT" ? null : blocked; }
  if (row?.v !== 1 || row.sessionId !== id) return blocked;
  if (row.parked === false) return null;
  if (row.parked !== true || row.allowBackground !== true || !Number.isFinite(row.resetAt) || row.resetAt <= now) return blocked;
  return { warm: true, untilMs: row.resetAt, reason: null };
}

function statusText(s) {
  if (s.mode === "off") return undefined;
  if (s.reason === "fork_builder_unavailable") return "⚠ 포크";
  if (s.mode === "shadow") return "◌ 관찰";
  if (s.phase === "PINGING" || s.phase === "ARMED") return "🔥 대기";
  return s.reason ? "◌ 멈춤" : "◌ 대기";
}

export function start(pi, deps = {}) {
  if (pi.sessionKind === "worker" || process.env.OMO_SENPI_TASK_RPC_CHILD || process.env.SENPI_TASK_MEMBER || process.env.SENPI_TASK_MEMBER_TASK_ID) return;
  const home = deps.home ?? keepwarmHome(), homeDir = deps.homeDir ?? homedir(), now = deps.now ?? Date.now;
  const config = createConfigSource({home, now});
  const piAi = deps.piAi ?? {}; let convert = deps.convertToLlm;
  let cache = null, liveCtx = null, hostReady;
  const park = id => readPark(homeDir, id, now());
  const onView = (ctx, snap) => { try { ctx?.ui?.setStatus?.("omo-keepwarm", statusText(snap)); } catch { /* stale UI */ } };
  const kw = runtime(pi, { ...deps, home, now, config, piAi, readPark: park, onView,
    convertToLlm: (...args) => { if (!convert) throw new Error("senpi message converter unavailable"); return convert(...args); },
    economicSample: id => {
      if (!cache || now() - cache.at >= 3_600_000) cache = { at: now(), lanes: economics(home, now()).lanes };
      return cache.lanes[id];
    },
    prepare: async ctx => {
      liveCtx = ctx;
      // mkdir reports creation to exactly one starter. A pre-existing directory with no config is off.
      const created = mkdirSync(home, {recursive:true});
      try { if (created !== undefined) writeFileSync(join(home,"config.json"), JSON.stringify({v:1, mode:DEFAULTS.mode}) + "\n", {flag:"wx"}); }
      catch (e) { if (e.code !== "EEXIST") throw e; }
      if (!deps.piAi) {
        hostReady ??= loadHostDeps().then(h => { Object.assign(piAi, h.piAi); convert = h.convertToLlm; });
        await hostReady;
      }
    },
  });
  if (!kw) return;
  const currentId = () => liveCtx?.sessionManager?.getSessionId?.();
  pi.events?.on?.("keepalive:park", e => { if (currentId() && e?.sessionId === currentId() && !kw.isInert()) kw.controller.setLimitHold(park(currentId())); });
  const backstop = installBackstop(pi, kw, { config, now, sessionId:currentId, homeDir, ...deps });
  pi.on("session_shutdown", () => { onView(liveCtx, {mode:"off"}); liveCtx=null; });
  pi.registerCommand("keepwarm", { description:"Show warming economics and configure lanes", argumentHint:"[set mode <on|shadow|off> | set lane <id> <on|shadow|off|inherit>]",
    handler: (args,ctx) => {
      const parts=String(args ?? "").trim().split(/\s+/);
      if (parts[0] && parts[0] !== "status") {
        const global=parts.length===3 && parts[0]==="set" && parts[1]==="mode";
        const lane=parts.length===4 && parts[0]==="set" && parts[1]==="lane" && ["claude-subscription","codex-subscription","anthropic-api","openai-api","github-copilot","devin","other"].includes(parts[2]);
        const val=parts.at(-1);
        if (!(global || lane) || !["on","off","shadow",...(lane?["inherit"]:[])].includes(val)) { ctx.ui.notify("/keepwarm set mode on|shadow|off · set lane <id> on|shadow|off|inherit","warning"); return; }
        updateConfig(home,c=>{ if(global)c.mode=val;else {c.lanes??={};const l=c.lanes[parts[2]]??={}; if(val==="inherit")delete l.mode;else l.mode=val;} });
        config.exists(true); kw.controller.checkConfig();
      }
      const s=kw.controller.snapshot(), p=economics(home,now()), g=computeGlobal(home,now());
      const line=(label,v)=>label+"  사용 "+v.spent+" · 절감 추정 "+v.saved+" · 순 "+(v.net>0?"+":"")+v.net+" · 비용 미상 "+v.unknownCost;
      const cfg=config.get();
      const laneModes = Object.entries(cfg.lanes).filter(([,v])=>v.mode).map(([k,v])=>k+": "+v.mode);
      ctx.ui.notify(["캐시  "+(s.lane ?? "—")+" · 기본 "+cfg.mode+(s.reason?" · "+s.reason:""),...laneModes, ...(backstop.status().tripped ? ["backstop: 중지"] : []),
        line("오늘",p.today),line("7일",p.week),"오늘 실패 "+p.today.failed+" · 최근 7일 연속 실패 "+p.week.streak+" · 오늘 오류 "+Math.max(p.today.failed,g.detail.errorsToday)].join("\n"),"info");
    },
  });
  return kw;
}
export default pi => { start(pi); };
