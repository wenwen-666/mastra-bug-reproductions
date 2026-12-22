import { resolveModelConfig } from "@mastra/core/llm";
const data =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const options = (mediaType, type = "media") => ({
  prompt: [
    { role: "user", content: [{ type: "text", text: "inspect" }] },
    {
      role: "assistant",
      content: [
        {
          type: "tool-call",
          toolCallId: "call_1",
          toolName: "read_image",
          input: {},
        },
      ],
    },
    {
      role: "tool",
      content: [
        {
          type: "tool-result",
          toolCallId: "call_1",
          toolName: "read_image",
          output: { type: "content", value: [{ type, data, mediaType }] },
        },
      ],
    },
  ],
});
import { createOpenAI } from "@ai-sdk/openai";
import assert from "node:assert/strict";
let body;
const client = createOpenAI({
  apiKey: "local",
  baseURL: "http://127.0.0.1/v1",
  fetch: async (_, opts) => {
    body = JSON.parse(opts.body);
    return new Response('{"error":{"message":"local capture"}}', {
      status: 418,
      headers: { "content-type": "application/json" },
    });
  },
});
const model = await resolveModelConfig(client.responses("gpt-4.1"));
for (const method of ["doGenerate", "doStream"])
  for (const mime of ["image/png", "IMAGE/PNG"]) {
    body = null;
    try {
      await model[method](options(mime));
    } catch (e) {
      if (e.statusCode !== 418) throw e;
    }
    const out = body.input.find((x) => x.type === "function_call_output")
      .output[0];
    console.log(method, mime, out.type);
    assert.ok((out.image_url ?? out.file_data).endsWith(data));
    if (process.argv.includes("--fixed") || mime === "image/png")
      assert.equal(out.type, "input_image");
  }
