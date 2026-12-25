import { DatabaseSync } from "node:sqlite";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
const quick = process.argv[2] === "quick";
mkdirSync("runs", { recursive: true });
const dir = mkdtempSync("runs/session-");
const rows = [];
for (const variant of quick ? ["original"] : ["original", "fixed"])
  for (const mode of quick ? ["auto"] : ["off", "auto", "insert-only"]) {
    const label = dir + "/" + variant + "-" + mode;
    const argv = variant === "fixed" ? ["--import", "./fix.mjs"] : [];
    const output = execFileSync(
      process.execPath,
      [...argv, "agent.mjs", label, mode],
      { encoding: "utf8" },
    );
    const records = output
      .trim()
      .split("\n")
      .filter((s) => s.startsWith("{"))
      .map((s) => JSON.parse(s));
    const { events, incomplete } = records.pop();
    assert.equal(records.length, 12);
    const db = new DatabaseSync(label + ".db", { readOnly: true });
    const get = db.prepare(
      "select name,endedAt is not null as ended,error is not null as hasError from mastra_ai_spans where name=?",
    );
    let preserved = 0,
      stored = 0,
      ended = 0;
    for (const r of records) {
      const spans = get.all(r.id);
      const seq = events.filter((a) => a[1] === r.id).map((a) => a[0]);
      const loader = r.id.startsWith("inner-loader");
      const traced = mode !== "off";
      const affected =
        variant === "original" &&
        traced &&
        (loader || r.id.startsWith("inner-query"));
      if (loader) {
        assert.equal(r.proto, true);
        assert.equal(r.raw, true);
      }
      assert.equal(r.finish, "stop");
      assert.equal(r.model, 2);
      assert.equal(r.same, !affected);
      assert.equal(
        r.text,
        affected ? "UNEXPECTED" : loader ? "TYPE_ERROR" : "FALLBACK",
      );
      assert.deepEqual(
        seq,
        !traced
          ? []
          : affected
            ? ["span_started"]
            : ["span_started", "span_ended"],
      );
      assert.equal(
        spans.length,
        Number(traced && !(affected && mode === "insert-only")),
      );
      if (spans.length) {
        assert.equal(spans[0].ended, Number(!affected));
        assert.equal(spans[0].hasError, Number(!affected));
      }
      preserved += Number(r.same);
      stored += spans.length;
      ended += Number(seq.includes("span_ended"));
      rows.push({ variant, mode, ...r, events: seq, sqlite: spans[0] ?? null });
    }
    assert.equal(incomplete, variant === "original" && mode !== "off" ? 6 : 0);
    db.close();
    console.log(variant, mode, { preserved, incomplete, stored, ended });
  }
writeFileSync(dir + "/results.json", JSON.stringify(rows, null, 2) + "\n");
console.log(dir, rows.length, "Agent runs verified");
