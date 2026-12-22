import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cloneWorkflow,
  createStep,
  createWorkflow,
} from "@mastra/core/workflows";
import { z } from "zod/v4";
const schema = z.object({ value: z.number() });
const step = (id) =>
  createStep({
    id,
    inputSchema: schema,
    outputSchema: schema,
    execute: async ({ inputData }) => inputData,
  });
for (const copy of [false, true])
  test(copy ? "clone" : "control", () => {
    const original = createWorkflow({
      id: "original",
      inputSchema: schema,
      outputSchema: schema,
    })
      .then(step("first"))
      .then(step("second"))
      .commit();
    const w = copy ? cloneWorkflow(original, { id: "copy" }) : original;
    assert.deepEqual(
      w.serializedStepGraph.map(({ type, step }) => [type, step.id]),
      [
        ["step", "first"],
        ["step", "second"],
      ],
    );
  });
