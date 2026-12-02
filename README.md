# omo-keepwarm

English | [한국어](README.ko.md)

Keeps a session’s prompt cache warm while you are away, without adding a conversation turn. [omo-keepalive](https://github.com/yjacket/omo-keepalive) handles usage limits and resuming goals; it is optional here.

## Install and configure

Install with `omo install git:github.com/yjacket/omo-keepwarm` and reload the session. Use the git package, not the retired copy installer. If you still have the old manually installed `omo-keepwarm.ts` stub, remove that stub before enabling this package. Avoid loading both this extension and an older keepalive with embedded warming. Existing `~/.omo-keepwarm/config.json`, ledger, records and status directories stay in place. An existing off setting stays off. Removing the config from an existing data directory also keeps it off; only a new directory is initialized. A fresh interactive session starts in **shadow**: it records decisions but sends no ping.

```json
{
  "v": 1,
  "mode": "shadow",
  "lanes": {
    "claude-subscription": { "mode": "on" },
    "codex-subscription": { "mode": "off" }
  }
}
```

- `/keepwarm`: status and P&L for today and the last seven local calendar days, including today. User-return cancellations do not count as failures. Shows failed attempts and the current failure streak in that seven-day window. The status bar uses the key `omo-keepwarm`.
- `/keepwarm set mode on|shadow|off`: change the global default. On sends eligible pings; off does not observe or ping.
- `/keepwarm set lane claude-subscription on`: override one lane, even when the global default is off. Use `inherit` to remove the override. IDs describe provider lanes, not individual credentials within a lane.
- Existing expiry, return-habit, verification, spend caps and backstop settings still apply. `node bin/omo-keepwarm.mjs expiry` lists the available expiry steps; the CLI also supports habit, status, report and calibrate.

## What the numbers mean

The P&L compares **estimated cache-write token equivalents**, not dollars or a subscription invoice. One cache-write token is the unit. On the Claude subscription, input costs 0.5 units and output 2.5 (a 1h write costs twice input); on Codex the weights are 1 and 8. API lanes use model prices when available. Cached reads use the lane’s read/write ratio. Savings are estimated only for a measured human-return cache hit following a real refresh, when the original prefix would have expired. Credit is limited to the original prefix, discounted by the read cost. Shadow decisions and ping hits alone earn nothing. Failed requests without usage show as unknown cost rather than known-free. Net is estimated savings minus known spend. An open episode’s pings count on the day they finish.

Auto expiry starts from the return-habit model. After three priced real pings on a lane it uses measured ping cost per prefix token over the last 28 local days, refreshed hourly: expensive misses shorten the economical window. A manual expiry still wins. During a keepalive park the session reads the optional per-session park-state JSON and never extends warming to a distant reset: both the economical expiry and 90th-percentile return time cap the wait. No ping is sent if the last refresh before that cap would expire by reset, or if the unrefreshed cache already covers the wait. Unknown, expired or ineligible parks permit no ping. Outside a park, an eligible goal wait can hold senpi’s backstop only when a fresh omo-health sensor and daemon can wake that session.

## Engine support

Claude resumes a bound SDK session as a non-persisted fork, using **the session’s absolute cwd** for both provider settings and query construction. Codex replays a captured request with `store:false` under its cache key. Bundled omo ≥5.1.88 does not expose the Claude fork builder/fingerprint; keepwarm reports `fork_builder_unavailable` rather than sending a normal turn. API lanes remain subject to verification and spend limits.

Run `npm test` with Node 24 and the unbundled omo 5.1.83 engine available. Windows CI exercises the real Claude options builder with a fake SDK transport; it does not request a real cache hit.
