import { registerHooks } from "node:module";
registerHooks({
  load(url, ctx, next) {
    let m = next(url, ctx);
    if (url.endsWith("tool-ca9617c7.js")) {
      const s = Buffer.from(m.source).toString();
      const start = s.indexOf("function createToolObserve(");
      const stop = s.indexOf("\n}", start);
      const fn = s.slice(start, stop);
      if (!fn.includes("new Error(String(error))"))
        throw new Error("patch not applied");
      m = {
        ...m,
        source:
          s.slice(0, start) +
          fn.replace(
            "new Error(String(error))",
            'new Error((()=>{try{return String(error)}catch{return "Non-stringifiable rejection"}})())',
          ) +
          s.slice(stop),
      };
    }
    return m;
  },
});
