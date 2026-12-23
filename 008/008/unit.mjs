import { test } from "node:test";
import assert from "node:assert/strict";
import { Mastra } from "@mastra/core/mastra";
for (const name of ["getAgentControllerById", "getAgentController"])
  for (const key of ["code-controller", "toString"])
    test(name + " " + key, () => {
      const m = new Mastra({ logger: false, workers: false });
      assert.equal(m[name](key), undefined);
    });
