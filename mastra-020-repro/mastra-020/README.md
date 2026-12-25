# 020 — Dynamic tools and global HTTP execution

Ubuntu 22.04 LTS, Node.js 24.24.0. Run from this directory.

    npm ci --ignore-scripts
    node reproduce.mjs

The default demo tests formatText, toString and constructor. Each Agent has a dynamic tools resolver. An in-process mock model only requests a tool when it appears in the tool definitions it receives. It checks for the uppercase tool result in the next request. All HTTP calls use the official Hono adapter on an ephemeral IPv4 loopback port. No remote inference or credentials are needed.

For toString and constructor on the original build, inspect responses in the output. The global execution route returns 400 with zero executions. The agent route returns 200 and calls the tool once. The ordinary name returns 200 on both routes.

## Full comparison

    node compare.mjs

The comparison includes the dynamic demo. It starts three fresh Node processes, each running 18 scenarios and 75 HTTP requests. It asserts the observed global execution statuses and call counts, writing results.json. recorded.json contains the reference output. The standalone demo is separate from these counts.

- original uses the locked dependencies.
- registry adds own-key checks in addTool, getTool and removeTool.
- full also checks ownership in the getToolById key fallback.

patch.mjs changes only the loaded code in the comparison process. The dependency files remain unchanged.

Modes:
- global registers the tool on Mastra only.
- snapshot passes mastra.listTools() to the Agent.
- direct supplies the tool directly to the Agent.
- missing leaves both registries empty.
- alias registers the same tool ID format-text under three different keys in independent cases.
- dynamic uses an async Agent tool resolver.

For each mode the keys are formatText, toString and constructor. Response order is global list, global detail, global execution by ID, agent execution by ID, and (alias only) global execution by key. The executions field counts actual tool invocations during each HTTP request. All POSTs use the same JSON payload.
