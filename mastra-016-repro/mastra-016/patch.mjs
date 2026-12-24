import { registerHooks } from "node:module";
const variant = process.argv[2];
if (variant === "own" || variant === "nullmap") {
  let applied = false;
  registerHooks({
    load(url, ctx, next) {
      const m = next(url, ctx);
      if (!url.endsWith("/@mastra/core/dist/utils-8c2f54d4.js")) return m;
      let s = Buffer.from(m.source).toString();
      const start = s.indexOf("function refreshStepToolsForCaller(");
      const end = s.indexOf("\n}", start);
      const fn = s.slice(start, end);
      if (
        start < 0 ||
        !fn.includes("name in callerTools") ||
        !fn.includes("const next = {};")
      )
        throw Error("Unexpected core build");
      let patched = fn.replace(
        "name in callerTools",
        "Object.hasOwn(callerTools, name)",
      );
      if (variant === "nullmap")
        patched = patched.replace(
          "const next = {};",
          "const next = Object.create(null);",
        );
      applied = true;
      return { ...m, source: s.slice(0, start) + patched + s.slice(end) };
    },
  });
  process.on("exit", () => {
    if (!applied) process.exitCode = 1;
  });
}
