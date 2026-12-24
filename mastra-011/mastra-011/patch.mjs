import { registerHooks } from "node:module";
registerHooks({
  load(url, ctx, next) {
    const r = next(url, ctx);
    if (!/\/(mastra|worker)-[\da-f]+\.js$/.test(url)) return r;
    let s = String(r.source);
    if (s.includes("function findFsAgentScheduleHandler(")) {
      s = s.replace(
        "agent.id === parsed.agentId)).find",
        "agent.id === parsed.agentId && declaredSchedulesOf(agent).some(d=>d.key===parsed.key))).find",
      );
      console.log("lookup patched", url);
    }
    if (
      process.env.MODE === "both" &&
      s.includes("async function executeAgentSchedule(")
    ) {
      s = s.replace(
        "const resolved = await resolveAgentById(mastra, agentId);",
        `const parsedOwner=parseFsAgentScheduleRowId(scheduleId);
const owner=parsedOwner && parsedOwner.agentId===agentId && Object.values(mastra.listAgents()).find(a=>a.id===agentId && a.getDeclaredSchedules?.().some(d=>d.key===parsedOwner.key));
const resolved=owner?{status:'found',agent:owner}:await resolveAgentById(mastra,agentId);`,
      );
      console.log("owner patched", url);
    }
    return { ...r, source: s };
  },
});
