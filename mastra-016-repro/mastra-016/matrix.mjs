import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync, mkdtempSync } from "node:fs";
import assert from "node:assert/strict";
mkdirSync("runs", { recursive: true });
const dir = mkdtempSync("runs/session-");
console.log(dir);
for (const v of process.argv[2]
  ? ["unchanged"]
  : ["unchanged", "own", "nullmap"]) {
  const raw = execFileSync(
    process.execPath,
    ["--import", "./patch.mjs", "repro.mjs", v, dir],
    { encoding: "utf8" },
  );
  writeFileSync(dir + "/" + v + ".jsonl", raw);
  const rows = raw
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l));
  assert.equal(new Set(rows.map((r) => r.run)).size, 18);
  let pass = 0;
  for (const r of rows) {
    assert.equal(r.thrown, undefined);
    assert.equal(r.before, "suspended");
    assert.equal(r.after, "stop");
    assert.deepEqual(r.calls, r.remove ? [0] : [0, 1]);
    assert.deepEqual(
      r.snapshot
        .filter((x) => x.status === "suspended")
        .map((x) => x.workflow_name)
        .sort(),
      ["agentic-loop", "executionWorkflow"],
    );
    const p = r.modelCalls[1].prompt;
    const call = p
      .find((x) => x.role === "assistant")
      ?.content.find((x) => x.type === "tool-call");
    const result = p.find((x) => x.role === "tool")?.content[0];
    const ok =
      call?.toolName === r.name &&
      call.toolCallId === "c1" &&
      result?.toolCallId === "c1" &&
      result.toolName === r.name &&
      (r.remove
        ? result.output.type === "error-text" &&
          result.output.value.includes('Tool "' + r.name + '" not found')
        : result.output.value === "DONE");
    if (ok) pass++;
    console.log(
      v,
      r.name,
      r.remove ? "remove" : "keep",
      r.text,
      ok ? "PASS" : "MISSING PAIR",
    );
  }
  console.log(v, pass + "/18 matching the expected behavior");
  assert.equal(
    pass,
    v === "nullmap" ? 18 : 12,
    "Observed counts differ from the recorded reproduction",
  );
}
