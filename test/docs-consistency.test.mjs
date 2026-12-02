import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEFAULTS } from "../src/config.mjs";

for (const file of ["README.md", "README.ko.md"]) {
  test(file + " documents the package, default mode, overrides and engine limitation", () => {
    const text = readFileSync(new URL("../" + file, import.meta.url), "utf8");
    const example = JSON.parse(text.match(/```json\s*([\s\S]*?)```/)[1]);
    assert.equal(example.mode, DEFAULTS.mode);
    assert.equal(example.lanes["claude-subscription"].mode, "on");
    assert.equal(example.lanes["codex-subscription"].mode, "off");
    for (const term of ["/keepwarm set lane", "fork_builder_unavailable", "omo install git:github.com/yjacket/omo-keepwarm"]) assert.ok(text.includes(term));
  });
}
