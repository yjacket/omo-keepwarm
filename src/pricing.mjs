// Estimated cache-write equivalents, not a provider invoice. Subscription ratios are lane assumptions.
// A 1h Claude cache write costs 2x input (5m: 1.25x); Codex has no separate write premium.
const prices = {
  "claude-subscription": { writePerInput: 2, outputPerInput: 5, overhead: 100 },
  "codex-subscription": { writePerInput: 1, outputPerInput: 8, overhead: 600 },
  "anthropic-api": { writePerInput: 1.25, outputPerInput: 5, overhead: 300 },
  "openai-api": { writePerInput: 1, outputPerInput: 8, overhead: 300 },
};
export const pingOverhead = id => prices[id]?.overhead ?? 300;

export function tokenWeights(lane, cost) {
  const p = prices[lane.id];
  if (!p) return null;
  const api = lane.id.endsWith("-api");
  const longClaude = lane.id === "anthropic-api" && lane.ttlSec === 3600;
  const writePerInput = api && cost?.input > 0 && cost.cacheWrite > 0
    ? cost.cacheWrite / cost.input * (longClaude ? 1.6 : 1) : longClaude ? 2 : p.writePerInput;
  const outputPerInput = api && cost?.input > 0 && cost.output > 0 ? cost.output / cost.input : p.outputPerInput;
  return { input: 1 / writePerInput, output: outputPerInput / writePerInput };
}
