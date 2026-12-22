import { createServer } from "node:http";
import { once } from "node:events";
let data =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
import { Agent } from "@mastra/core/agent";
import { createTool } from "@mastra/core/tools";
import { z } from "zod/v4";
import { createAnthropic } from "@ai-sdk/anthropic";
import { readFileSync } from "node:fs";
let mediaType,
  type,
  count,
  captured,
  gets = 0;
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { appendFileSync, mkdirSync } from "node:fs";
import sources from "./sources.json" with { type: "json" };
const fixed = process.argv.includes("--fixed");
const matrix = process.argv.includes("--matrix");
const stage = fixed ? "after" : "before";
mkdirSync("results", { recursive: true });
const rows = [];

const server = createServer(async (req, res) => {
  if (req.url === "/png") {
    gets++;
    res.writeHead(200, { "Content-Type": mediaType });
    return res.end(Buffer.from(data, "base64"));
  }
  let s = "";
  for await (const chunk of req) s += chunk;
  const b = JSON.parse(s);
  const first = ++count === 1;
  if (!first) {
    captured = b.messages.at(-1).content[0].content;
    if (process.argv.includes("--raw"))
      appendFileSync(
        "results/" + stage + "-bodies.jsonl",
        JSON.stringify(b) + "\n",
      );
  }
  const msg = {
    type: "message",
    id: "msg_1",
    role: "assistant",
    model: b.model,
    content: first
      ? [{ type: "tool_use", id: "toolu_1", name: "read_image", input: {} }]
      : [{ type: "text", text: "ok" }],
    stop_reason: first ? "tool_use" : "end_turn",
    stop_sequence: null,
    usage: { input_tokens: 10, output_tokens: 3 },
  };
  if (!b.stream) {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify(msg));
  }
  res.writeHead(200, { "Content-Type": "text/event-stream" });
  const send = (type, x) =>
    res.write(
      "event: " + type + "\ndata: " + JSON.stringify({ type, ...x }) + "\n\n",
    );
  send("message_start", {
    message: { ...msg, content: [], stop_reason: null },
  });
  send("content_block_start", {
    index: 0,
    content_block: first ? msg.content[0] : { type: "text", text: "" },
  });
  send("content_block_delta", {
    index: 0,
    delta: first
      ? { type: "input_json_delta", partial_json: "{}" }
      : { type: "text_delta", text: "ok" },
  });
  send("content_block_stop", { index: 0 });
  send("message_delta", {
    delta: { stop_reason: msg.stop_reason, stop_sequence: null },
    usage: msg.usage,
  });
  send("message_stop", {});
  res.end();
}).listen(0, "127.0.0.1");
await once(server, "listening");
const base = "http://127.0.0.1:" + server.address().port;
const model = createAnthropic({ baseURL: base + "/v1", apiKey: "local" })(
  "claude-sonnet-4-5",
);
const read_image = createTool({
  id: "read_image",
  description: "Read PNG",
  inputSchema: z.object({}),
  execute: async () => {
    const r = await fetch(base + "/png");
    return {
      mediaType: r.headers.get("content-type"),
      data: Buffer.from(await r.arrayBuffer()).toString("base64"),
    };
  },
  toModelOutput: (o) => ({ type: "content", value: [{ type, ...o }] }),
});
const a = new Agent({
  id: "test",
  name: "test",
  instructions: "read image",
  tools: { read_image },
  model,
});
type = "image-data";
try {
  for (const [i, source] of (matrix
    ? sources
    : [{ mediaType: "image/png" }]
  ).entries()) {
    if (matrix) {
      const bytes = readFileSync("samples/" + i + ".png");
      const digest = createHash("sha256").update(bytes).digest("hex");
      if (digest !== source.sha256)
        console.warn("Source bytes changed since capture:", source.url, digest);
      data = bytes.toString("base64");
    }
    const ct = source.mediaType;
    for (const variant of ["original", "IMAGE/PNG", "Image/Png"])
      for (const method of ["generate", "stream"]) {
        mediaType =
          variant === "original" ? ct : ct.replace("image/png", variant);
        count = 0;
        captured = null;
        const r = await a[method]("read it", { maxSteps: 2 });
        assert.equal(await r.text, "ok");
        assert.equal(count, 2);
        assert.ok(Array.isArray(captured));
        const src = captured[0]?.source;
        const match =
          captured.length === 1 &&
          captured[0].type === "image" &&
          src?.media_type === mediaType &&
          src?.data === data;
        rows.push({
          stage,
          i,
          variant,
          mediaType,
          method,
          count,
          parts: captured.length,
          match,
        });
        console.log(JSON.stringify(rows.at(-1)));
      }
  }
  assert.equal(gets, rows.length);
  const matched = rows.filter((x) => x.match).length;
  console.log({
    stage,
    runs: rows.length,
    modelRequests: rows.reduce((n, x) => n + x.count, 0),
    imageGets: gets,
    matched,
    empty: rows.filter((x) => x.parts === 0).length,
  });
  if (fixed) assert.equal(matched, rows.length);
} finally {
  server.close();
}
