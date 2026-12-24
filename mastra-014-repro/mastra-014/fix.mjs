// In-memory source change for the patched comparison only.
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
let changed = 0;
registerHooks({
  load(url, ctx, next) {
    const r = next(url, ctx);
    if (/\/core\/dist\/mastra-[\w]+\.js$/.test(url)) {
      const s = Buffer.from(r.source).toString();
      const marker = "getScorerById(id) {";
      if (s.includes(marker)) {
        changed++;
        return {
          ...r,
          source: s.replace(
            marker,
            marker +
              "\nfor (const value of Object.values(this.#scorers ?? {})) if (value.id === id) return value;",
          ),
        };
      }
    }
    return r;
  },
});
process.on("exit", () => assert.equal(changed, 1));
