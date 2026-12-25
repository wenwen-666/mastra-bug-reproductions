import { Mastra } from "@mastra/core/mastra";
import { Agent } from "@mastra/core/agent";
import { MastraModelGateway } from "@mastra/core/llm";
import { Memory } from "@mastra/memory";
import { createMockModel } from "@mastra/core/test-utils/llm-mock";
import { LibSQLStore } from "@mastra/libsql";
import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";
const [provider, mode, file, version] = process.argv.slice(2);
const id = provider + "/model";
const storage = new LibSQLStore({ id: "local", url: "file:" + file });
await storage.init();
const history = mode === "append",
  calls = [],
  keys = [],
  routed = [],
  replies = [];
const fact = history
  ? "User prefers coffee at noon."
  : "User prefers tea in the morning.";
function mock(role) {
  const tick = () => calls.push(role);
  const m = createMockModel({
    version: "v2",
    mockText:
      role === "actor"
        ? "Confirmed."
        : "<observations>\nDate: 2026-12-24\n* 🔴 " +
          fact +
          "\n</observations>",
    spyGenerate: tick,
    spyStream: tick,
  });
  m.provider = provider;
  m.modelId = "model";
  return m;
}
const actor = mock("actor"),
  observer = mock("observer");
for (const k of ["doGenerate", "doStream"]) {
  const normal = actor[k].bind(actor);
  actor[k] = async (o) => {
    const system = JSON.stringify(o.prompt.filter((p) => p.role === "system"));
    return /observations|observer/i.test(system) &&
      !system.includes("Reply Confirmed.")
      ? observer[k](o)
      : normal(o);
  };
}
class Local extends MastraModelGateway {
  id = "local";
  name = "Local";
  handlesModel(x) {
    return x === id;
  }
  async fetchProviders() {
    return {
      [provider]: {
        name: provider,
        gateway: "local",
        apiKeyEnvVar: "LOCAL_MOCK_KEY",
        models: ["model"],
      },
    };
  }
  buildUrl() {
    return "http://127.0.0.1:1/v1";
  }
  async getApiKey() {
    return "local";
  }
  resolveLanguageModel({ modelId, providerId }) {
    routed.push([modelId, providerId]);
    return actor;
  }
}
const gateway = new Local();
const catalog = await gateway.fetchProviders();
const config = {
  model: "auto",
  canUseProvider: () => false,
  observation: { messageTokens: 200, bufferTokens: false },
};
if (mode !== "plain")
  config.resolveModel = (key) => {
    keys.push(key);
    const [p, m] = key.split("/");
    if (!Object.hasOwn(catalog, p) || !catalog[p].models.includes(m))
      throw Error("Unknown local model: " + key);
    return observer;
  };
const memory = new Memory({
  storage,
  options: { observationalMemory: config },
});
const agent = new Agent({
  id: "tester",
  name: "Tester",
  instructions: "Reply Confirmed.",
  model: id,
  memory,
});
const mastra = new Mastra({
  storage,
  agents: { tester: agent },
  gateways: { local: gateway },
  logger: false,
});
assert.equal(mastra.getGateway("local"), gateway);
function read() {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    return (
      db
        .prepare("SELECT activeObservations FROM mastra_observational_memory")
        .get()?.activeObservations ?? ""
    );
  } finally {
    db.close();
  }
}
const before = history ? read() : "";
if (history) assert(before.includes("tea"));
const inputs = history
  ? [" I prefer coffee at noon. ".repeat(50)]
  : [
      "I prefer tea in the morning.",
      " I prefer tea in the morning. ".repeat(38),
    ];
for (const input of inputs) {
  const res = await agent.generate(input, {
    memory: { thread: "t", resource: "u" },
  });
  replies.push({
    text: res.text,
    finish: res.finishReason,
    reason: res.tripwire?.reason,
  });
}
await new Promise((r) => setTimeout(r, 450));
await mastra.shutdown();
const after = read();
const report = {
  provider,
  mode,
  version,
  keys,
  routed,
  calls,
  replies,
  before,
  after,
};
console.log("RESULT " + JSON.stringify(report));
const fails =
  version === "original" && mode !== "plain" && provider !== "custom-provider";
if (!history) assert.equal(replies[0].text, "Confirmed.");
if (history) assert(after.includes("tea"));
assert.equal(replies.at(-1).text, fails ? "" : "Confirmed.");
assert.equal(replies.at(-1).finish, fails ? "other" : "stop");
assert.equal(after.includes(fact), !fails);
assert.equal(calls.includes("observer"), !fails);
if (fails) {
  assert.equal(after, before);
  assert.match(replies.at(-1).reason, /Unknown local model: function/);
}
