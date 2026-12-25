import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import assert from "node:assert/strict";
const results = {};
for (const variant of ["original", "registry", "full"]) {
  const args = variant === "original" ? [] : ["--import", "./patch.mjs"];
  const out = execFileSync(
    process.execPath,
    [...args, "reproduce.mjs", "--all"],
    {
      encoding: "utf8",
      env: { ...process.env, VARIANT: variant },
      timeout: 120000,
    },
  );
  const rows = out
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.equal(rows.length, 18);
  assert.equal(rows.flatMap((x) => x.responses).length, 75);
  for (const { mode, key, responses: r } of rows) {
    const special = key !== "formatText";
    const skip = special && variant === "original";
    const fallback = special && variant !== "full";
    let expected = 200;
    if (mode === "missing") expected = fallback ? 400 : 404;
    else if (mode === "dynamic") expected = fallback ? 400 : 200;
    else if (skip) expected = mode === "alias" ? 404 : 400;
    assert.equal(r[2].status, expected);
    assert.equal(r[2].executions, expected === 200 ? 1 : 0);
    if (expected === 200) assert.deepEqual(r[2].body, { value: "HTTP" });
    if (expected === 400)
      assert.equal(r[2].body.error, "Tool is not executable");
    console.log(variant, mode, key, ...r.map((x) => x.status));
  }
  results[variant] = rows;
}
writeFileSync("results.json", JSON.stringify(results, null, 2));
