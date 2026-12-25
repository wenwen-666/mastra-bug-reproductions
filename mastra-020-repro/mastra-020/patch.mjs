import { registerHooks } from "node:module";
registerHooks({
  load(url, ctx, next) {
    const r = next(url, ctx);
    if (url.endsWith("/core/dist/mastra-89a52036.js")) {
      let s = Buffer.from(r.source)
        .toString()
        .replace(
          "!this.#tools || !this.#tools[name]",
          "!this.#tools || !Object.hasOwn(this.#tools,name) || !this.#tools[name]",
        )
        .replace(
          "if (tools[toolKey]) return;",
          "if (Object.hasOwn(tools,toolKey) && tools[toolKey]) return;",
        )
        .replace(
          "if (!tools[key]) return false;",
          "if (!Object.hasOwn(tools,key) || !tools[key]) return false;",
        );
      if (process.env.VARIANT === "full")
        s = s.replace(
          "const toolByKey = allTools[id];",
          "const toolByKey = Object.hasOwn(allTools,id) ? allTools[id] : undefined;",
        );
      if (
        !s.includes("Object.hasOwn(this.#tools,name)") ||
        !s.includes("Object.hasOwn(tools,toolKey)") ||
        !s.includes("Object.hasOwn(tools,key)") ||
        (process.env.VARIANT === "full" &&
          !s.includes("Object.hasOwn(allTools,id)"))
      )
        throw Error("Unexpected core build");
      return { ...r, source: s };
    }
    return r;
  },
});
