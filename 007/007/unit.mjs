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
import { test } from "node:test";
import assert from "node:assert/strict";
for (const mime of ["image/png", "IMAGE/PNG"])
  test(mime, async () => {
    let value;
    const model = await resolveModelConfig({
      specificationVersion: "v3",
      provider: "local",
      modelId: "fixture",
      supportedUrls: {},
      doGenerate: async () => {
        throw Error("unexpected");
      },
      doStream: async (o) => {
        value = o.prompt.at(-1).content[0].output.value;
        return {
          stream: new ReadableStream({
            start(c) {
              c.close();
            },
          }),
        };
      },
    });
    await model.doStream(options(mime));
    assert.deepEqual(value, [{ type: "image-data", data, mediaType: mime }]);
  });
