import { registerHooks } from "node:module";
import assert from "node:assert/strict";
let applied = false;
registerHooks({
  load(url, c, next) {
    const r = next(url, c);
    if (/\/core\/dist\/to-prompt-[^/]+\.js$/.test(url)) {
      const s = r.source.toString();
      const old = "const isImage = mediaType.startsWith";
      assert.ok(s.includes(old));
      r.source = s.replace(
        old,
        "const isImage = mediaType.toLowerCase().startsWith",
      );
      applied = true;
    }
    return r;
  },
});
process.on("exit", () => {
  if (!applied) process.exitCode = 1;
});
