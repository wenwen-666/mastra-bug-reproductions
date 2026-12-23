import { registerHooks } from "node:module";
import assert from "node:assert/strict";
let applied = false;
registerHooks({
  load(url, c, next) {
    const r = next(url, c);
    if (/\/core\/dist\/mastra-[^/]+\.js$/.test(url)) {
      let s = r.source.toString();
      if (s.includes("getAgentControllerById(id) {")) {
        const a = "?? this.#harnesses[id];",
          b = "return this.#harnesses[key];";
        assert.ok(s.includes(a) && s.includes(b));
        s = s.replace(
          a,
          "?? (Object.hasOwn(this.#harnesses,id)?this.#harnesses[id]:undefined);",
        );
        if (process.env.COMPARE === "both")
          s = s.replace(
            b,
            "return Object.hasOwn(this.#harnesses,key)?this.#harnesses[key]:undefined;",
          );
        r.source = s;
        applied = true;
      }
    }
    return r;
  },
});
process.on("exit", () => {
  if (!applied) process.exitCode = 1;
});
