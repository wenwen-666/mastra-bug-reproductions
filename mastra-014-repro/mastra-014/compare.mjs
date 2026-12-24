import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { writeFileSync } from "node:fs";
const jobs = [];
for (const entry of ["handler", "direct"])
  for (const mode of ["collision", "reverse", "clean"])
    for (const v of ["1", "0"])
      for (const stage of ["before", "after"])
        jobs.push([entry, mode, v, stage]);
const rows = [];
async function worker() {
  while (jobs.length) {
    const job = jobs.shift();
    const args = job[3] === "after" ? ["--import", "./fix.mjs"] : [];
    const { stdout } = await promisify(execFile)(
      process.execPath,
      [...args, "reproduce.mjs", ...job],
      { timeout: 90000 },
    );
    const report = JSON.parse(
      stdout
        .split("\n")
        .find((line) => line.startsWith("RESULT "))
        .slice(7),
    );
    rows.push(report);
    console.log(
      ...job,
      report.saved.scorerId,
      report.saved.score,
      report.status,
      report.calls,
    );
  }
}
await Promise.all([worker(), worker(), worker()]);
writeFileSync("comparison.json", JSON.stringify(rows, null, 2));
