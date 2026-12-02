// Estimates use one common unit: cache-write token equivalents. Shadow activity never earns savings.
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { layout, localMonth } from "./paths.mjs";
import { readJsonLines } from "./fsx.mjs";
import { tokenWeights } from "./pricing.mjs";
import { isHit } from "./warm.mjs";

const amount = x => Number.isFinite(x) && x > 0 ? x : 0;
const empty = () => ({ spent: 0, saved: 0, net: 0, failed: 0, streak: 0, unknownCost: 0 });
function names(dir) { try { return readdirSync(dir).sort(); } catch { return []; } }
function midnight(now, daysAgo) {
  const d = new Date(now); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - daysAgo); return +d;
}
export function learnedRatio(base, sample) {
  return sample?.n >= 3 && sample.prefix > 0 ? Math.min(1, Math.max(.001, sample.spent / sample.prefix)) : base;
}
export function economics(home, now = Date.now()) {
  const today = empty(), week = empty(), lanes = Object.create(null), attempts = [];
  const dayStart = midnight(now, 0), weekStart = midnight(now, 6), learnStart = midnight(now, 27);
  const dir = layout(home).recordsDir;
  // Keep one earlier month to join opens to closes across midnight/month boundaries.
  const from = new Date(learnStart); from.setDate(1); from.setMonth(from.getMonth() - 1);
  const sessions = new Map();
  for (const month of names(dir).filter(m => /^\d{4}-\d{2}$/.test(m) && m >= localMonth(+from) && m <= localMonth(now))) {
    for (const file of names(join(dir, month)).filter(f => f.endsWith(".jsonl"))) {
      for (const row of readJsonLines(join(dir, month, file))) {
        const t = Date.parse(row?.ts); if (!Number.isFinite(t) || t > now || row.v !== 1) continue;
        const key = row.session;
        if (row.type === "episode_open") { sessions.set(key, { open: row, refreshed: false }); continue; }
        const state = sessions.get(key); if (!state || state.open.episode !== row.episode) continue;
        const { open } = state;
        const totals = t >= weekStart ? (t >= dayStart ? [today, week] : [week]) : [];
        const r = open.r;
        if (row.type === "ping") {
          if (row.error?.kind !== "aborted") {
            if (t >= weekStart) attempts.push({ t, ok: row.ok });
            if (row.ok === false) for (const v of totals) v.failed++;
          }
          // Old records lack model prices: use the documented default for that lane.
          const weights = open.priceWeights ?? tokenWeights({ id: open.lane });
          if (!weights || !row.usage || !(r > 0 && r < 1)) { for (const v of totals) v.unknownCost++; continue; }
          const u = row.usage;
          const cost = amount(u.input) * weights.input + amount(u.output) * weights.output + amount(u.cacheWrite) + amount(u.cacheRead) * r;
          for (const v of totals) v.spent += cost;
          if (!row.stale && row.ok === true) {
            state.refreshed = true;
            if (t >= learnStart && open.mode === "on" && open.contextTokens > 0) {
              const l = lanes[open.lane] ??= { n: 0, spent: 0, prefix: 0 };
              l.n++; l.spent += cost; l.prefix += open.contextTokens;
            }
          }
        } else if (row.type === "turn" || row.type === "segment_open") {
          // A later real request/changed prefix breaks attribution to an earlier warm ping.
          state.refreshed = false;
        } else if (row.type === "episode_close") state.close = row;
        else if (row.type === "return_usage" && !state.counted) {
          state.counted = true;
          if (open.mode !== "on" || !state.refreshed || state.close?.kind !== "human_return" ||
              !state.close.coveredAtReturn || !state.close.coldWithoutWarm || row.model !== open.model || !isHit(row)) continue;
          const saving = Math.min(amount(row.cacheRead), amount(open.contextTokens)) * (1 - r);
          for (const v of totals) v.saved += saving;
        }
      }
    }
  }
  for (const a of attempts.sort((x,y) => x.t-y.t)) {
    week.streak = a.ok ? 0 : week.streak+1;
    if (a.t >= dayStart) today.streak = a.ok ? 0 : today.streak+1;
  }
  for (const v of [today, week]) { v.saved = Math.round(v.saved); v.spent = Math.round(v.spent); v.net = v.saved - v.spent; }
  return { today, week, lanes };
}
