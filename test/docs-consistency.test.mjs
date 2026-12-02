import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEFAULTS } from "../src/config.mjs";

for (const file of ["README.md", "README.ko.md"]) {
  test(file + " config example has the default mode and valid lane overrides", () => {
    const text = readFileSync(new URL("../" + file, import.meta.url), "utf8");
    const example = JSON.parse(text.match(/```json\s*([\s\S]*?)```/)[1]);
    assert.equal(example.mode, DEFAULTS.mode);
    assert.equal(example.lanes["claude-subscription"].mode, "on");
    assert.equal(example.lanes["codex-subscription"].mode, "off");
  });
}
