import sources from "./sources.json" with { type: "json" };
import { mkdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
mkdirSync("samples", { recursive: true });
for (const [i, s] of sources.entries()) {
  console.log(s.url);
  const bytes = execFileSync(
    "curl",
    ["-fsSL", "--retry", "2", "--max-time", "45", s.url],
    { maxBuffer: 8 * 1024 * 1024 },
  );
  assert.equal(bytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  writeFileSync("samples/" + i + ".png", bytes);
}
