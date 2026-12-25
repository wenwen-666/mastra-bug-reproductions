import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtempSync, writeFileSync } from "node:fs";
import { DatabaseSync, backup } from "node:sqlite";
const dir = mkdtempSync("run-");
const rows = [];
async function run(provider, mode, version) {
  const file = dir + "/" + [provider, mode, version].join("-") + ".db";
  if (mode === "append") {
    const db = new DatabaseSync(dir + "/" + provider + "-plain-original.db", {
      readOnly: true,
    });
    await backup(db, file);
    db.close();
  }
  const extra = version === "patched" ? ["--import", "./fix.mjs"] : [];
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [...extra, "scenario.mjs", provider, mode, file, version],
    { timeout: 90000 },
  );
  const row = JSON.parse(
    stdout
      .split("\n")
      .find((x) => x.startsWith("RESULT "))
      .slice(7),
  );
  rows.push(row);
  console.log(JSON.stringify(row));
}
if (process.argv.includes("--all")) {
  await Promise.all(
    ["constructor", "toString", "custom-provider"].map(async (p) => {
      for (const m of ["plain", "fresh", "append"])
        for (const v of ["original", "patched"]) await run(p, m, v);
    }),
  );
} else {
  await run("constructor", "plain", "original");
  for (const v of ["original", "patched"])
    await run("constructor", "append", v);
}
writeFileSync(dir + "/results.json", JSON.stringify(rows, null, 2));
console.log(dir);
