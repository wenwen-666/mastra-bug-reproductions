import { Mastra } from "@mastra/core/mastra";
import { assembleAgentFromFsEntry as make } from "@mastra/core/agent";
import { LibSQLStore } from "@mastra/libsql";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as sleep } from "node:timers/promises";
const [tag, ...cases] = process.argv.slice(2);
import { mkdtempSync } from "node:fs";
const dir = mkdtempSync("run-");
console.log("SQLite files:", dir);
await Promise.all(
  cases.map(async (c) => {
    let events = [],
      db = dir + "/" + tag + c + ".db",
      storage = new LibSQLStore({ id: "test", url: "file:" + db });
    function agent(name, id, keys) {
      const model = {
        specificationVersion: "v2",
        provider: "local",
        modelId: name,
        supportedUrls: {},
        async doGenerate({ prompt }) {
          events.push(["model", name, JSON.stringify(prompt).slice(-160)]);
          return {
            content: [{ type: "text", text: "OK" }],
            finishReason: "stop",
            usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
            warnings: [],
          };
        },
        async doStream() {
          throw Error("stream");
        },
      };
      let a = make({
        name,
        config: { id, model },
        instructionsMd: name,
        schedules: keys.map((key) => ({
          key,
          schedule: {
            cron: "*/5 * * * * *",
            ...(c === "static"
              ? { prompt: "STATIC" }
              : {
                  handler: () => {
                    events.push(["handler", name, key]);
                    return { prompt: "RUN " + key };
                  },
                }),
          },
        })),
      });
      let gen = a.generate.bind(a);
      a.generate = async (p, ...args) => {
        events.push(["generate", name, p]);
        return gen(p, ...args);
      };
      return a;
    }
    let first = agent(
        "first",
        c === "unique" ? "other" : "support",
        c === "dup" ? ["beta"] : c === "split" ? ["alpha"] : [],
      ),
      second = agent("second", "support", ["beta"]);
    const m = new Mastra({
      scheduler: { tickIntervalMs: 150 },
      agents: c === "reverse" ? { second, first } : { first, second },
      storage,
    });
    await m.startWorkers();
    const store = await storage.getStore("schedules"),
      rows = await store.listSchedules();
    let sql = new DatabaseSync(db, { readOnly: true });
    console.log(
      c,
      sql.prepare("select id,status from mastra_schedules").all(),
      rows.map((r) => [r.id, r.status, r.nextFireAt - Date.now()]),
      Object.keys(m.getAgents?.() ?? m.listAgents()),
    );
    await sleep(
      Math.max(0, (rows[0]?.nextFireAt ?? Date.now()) - Date.now()) + 1600,
    );
    await m.stopWorkers();
    if (sql.prepare("select count(*) as n from mastra_schedule_triggers").get().n !== (c === "split" ? 2 : 1)) throw Error("Unexpected trigger count for " + c + ". Retry on an idle machine.");
    console.log(
      JSON.stringify({
        tag,
        c,
        events,
        triggers: sql.prepare("select * from mastra_schedule_triggers").all(),
        after: (await store.listSchedules()).map((r) => [
          r.id,
          r.lastFireAt,
          r.nextFireAt,
        ]),
      }),
    );
  }),
);
process.exit();
