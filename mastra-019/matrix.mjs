import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import assert from "node:assert/strict";
const runs = [];
for (const variant of ["original", "memory", "bridge", "both"])
  for (const scenario of ["normal", "blocked"]) {
    const output = execFileSync(
      process.execPath,
      ["case.mjs", variant, scenario],
      { encoding: "utf8", timeout: 35000 },
    );
    const row = JSON.parse(
      output
        .split("\n")
        .find((s) => s.startsWith("RESULT "))
        .slice(7),
    );
    console.log(
      variant,
      scenario,
      row.waitResult,
      row.second.finishReason,
      row.calls,
      row.assistants,
    );
    runs.push(row);
    const missed =
      scenario === "blocked" && ["original", "memory"].includes(variant);
    const waitMissed =
      scenario === "blocked" && ["original", "bridge"].includes(variant);
    assert(row.aborted);
    assert.equal(
      row.waitResult,
      waitMissed ? "resolved" : "rejected with reason",
    );
    assert.equal(row.second.finishReason, missed ? "stop" : "aborted");
    assert.equal(row.second.text, missed ? "OK" : "");
    assert.equal(row.assistants, missed ? 2 : 1);
    assert.equal(row.calls, row.assistants);
  }
writeFileSync("runs/results.json", JSON.stringify(runs, null, 2));
