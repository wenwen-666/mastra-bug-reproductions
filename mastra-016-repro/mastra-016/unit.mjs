import { it } from "node:test";
import assert from "node:assert/strict";
import { RequestContext } from "@mastra/core/request-context";
import { createTool } from "@mastra/core/tools";
import { refreshStepToolsForCaller } from "./node_modules/@mastra/core/dist/utils.js";
function checkMissingTool(name) {
  const tool = createTool({
    id: "local-tool",
    description: "Local deterministic tool",
    execute: async () => "done",
  });
  const refreshed = refreshStepToolsForCaller(
    { [name]: tool },
    {},
    new RequestContext(),
  );
  assert.deepEqual(Object.keys(refreshed), []);
}
it("control", () => checkMissingTool("lookup"));
it("regression", () => checkMissingTool("toString"));
