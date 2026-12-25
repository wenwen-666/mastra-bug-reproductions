import { Mastra } from "@mastra/core/mastra";
import { Agent } from "@mastra/core/agent";
import { createTool } from "@mastra/core/tools";
import { createMockModel } from "@mastra/core/test-utils/llm-mock";
import { MastraServer } from "@mastra/hono";
import { Hono } from "hono";
import { serve } from "@hono/node-server";
import { once } from "node:events";
import { z } from "zod";
import assert from "node:assert/strict";
const full = process.argv.includes("--all");
for (const mode of full
  ? ["global", "snapshot", "direct", "missing", "alias", "dynamic"]
  : ["dynamic"])
  for (const key of ["formatText", "toString", "constructor"]) {
    const id = mode === "alias" ? "format-text" : key;
    const calls = [],
      seen = [];
    const tool = createTool({
      id,
      description: "format",
      inputSchema: z.object({ text: z.string() }),
      execute: async ({ text }) => {
        calls.push(text);
        return { value: text.toUpperCase() };
      },
    });
    const tools = { [key]: tool };
    const m = new Mastra({
      logger: false,
      workers: false,
      tools: ["missing", "direct", "dynamic"].includes(mode) ? {} : tools,
    });
    const model = createMockModel({ version: "v2", mockText: "ok" });
    model.doGenerate = async (o) => {
      const names = (o.tools ?? []).map((t) => t.name);
      seen.push(names);
      const doCall = names.includes(key) && seen.length === 1;
      return {
        content: doCall
          ? [
              {
                type: "tool-call",
                toolCallId: "call-1",
                toolName: key,
                input: JSON.stringify({ text: "agent" }),
              },
            ]
          : [
              {
                type: "text",
                text: JSON.stringify(o.prompt.at(-1)).includes("AGENT")
                  ? "got result"
                  : "no result",
              },
            ],
        finishReason: doCall ? "tool-calls" : "stop",
        usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
        warnings: [],
      };
    };
    const agent = new Agent({
      id: "demo",
      name: "demo",
      instructions: "Use format",
      model,
      tools:
        mode === "dynamic"
          ? async () => tools
          : mode === "direct"
            ? tools
            : mode === "snapshot"
              ? m.listTools()
              : {},
    });
    m.addAgent(agent, "demo");
    let result;
    try {
      const r = await agent.generate("Format agent", { maxSteps: 3 });
      result = [r.text, r.error?.message];
    } catch (e) {
      result = e.message;
    }
    const app = new Hono();
    await new MastraServer({ app, mastra: m }).init();
    const server = serve({ fetch: app.fetch, hostname: "127.0.0.1", port: 0 });
    await once(server, "listening");
    const base = "http://127.0.0.1:" + server.address().port + "/api";
    const responses = [];
    try {
      for (const path of [
        "/tools",
        "/tools/" + id,
        "/tools/" + id + "/execute",
        "/agents/demo/tools/" + id + "/execute",
        ...(mode === "alias" ? ["/tools/" + key + "/execute"] : []),
      ]) {
        const count = calls.length;
        const r = await fetch(
          base + path,
          path.endsWith("execute")
            ? {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ data: { text: "http" } }),
              }
            : {},
        );
        const body = await r.json();
        responses.push({
          path: "/api" + path,
          status: r.status,
          body,
          executions: calls.length - count,
        });
      }
      if (mode === "dynamic") {
        assert.equal(result[0], "got result");
        assert.deepEqual(responses[3].body, { value: "HTTP" });
        assert.equal(responses[3].executions, 1);
      }
      const report = {
        mode,
        key,
        id,
        listed: Object.keys(m.listTools()),
        seen,
        calls,
        result,
        responses,
      };
      if (full) console.log(JSON.stringify(report));
      else
        console.log(
          JSON.stringify({ ...report, responses: responses.slice(2) }, null, 2),
        );
    } finally {
      server.close();
      server.closeAllConnections();
      await m.shutdown();
    }
  }
