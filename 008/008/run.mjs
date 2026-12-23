import { execFileSync } from "node:child_process";
import { readFileSync, mkdirSync, mkdtempSync } from "node:fs";
import { resolve, join } from "node:path";
import assert from "node:assert/strict";
const dir = mkdtempSync(resolve("results-"));
console.log(dir);
for (const mode of ["stock", "byId", "both"]) {
  for (const old of ["old", "toString"]) {
    const cwd = join(dir, mode + "-" + old);
    mkdirSync(cwd);
    const [a, b] = ["create", "restart"].map((phase) => {
      execFileSync(
        process.execPath,
        [
          ...(mode === "stock" ? [] : ["--import", resolve("fix.mjs")]),
          resolve("phase.mjs"),
          old,
          phase,
        ],
        { cwd, env: { ...process.env, COMPARE: mode }, stdio: "inherit" },
      );
      return JSON.parse(readFileSync(join(cwd, phase + ".json")));
    });
    const codes = b.logs.map((x) => x.status);
    console.log(
      mode,
      old,
      "created",
      a.logs.map((x) => x.status).join(","),
      "lookup",
      b.lookup,
      "stale",
      codes.slice(0, 7).join(","),
      "new",
      codes.slice(7).join(","),
      "model calls",
      a.calls,
      b.calls,
    );
    assert.ok(codes.slice(7).every((x) => x === 200));
    if (old === "old" || mode === "both")
      assert.ok(codes.slice(0, 7).every((x) => x === 404));
  }
}
