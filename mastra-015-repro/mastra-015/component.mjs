import { RedisStreamsPubSub } from "@mastra/redis-streams";
import { CachingPubSub } from "@mastra/core/events";
import { InMemoryServerCache } from "@mastra/core/cache";
import { createClient } from "redis";
import { DatabaseSync } from "node:sqlite";
const url = process.env.LOCAL_REDIS,
  inner = new RedisStreamsPubSub({ url }),
  r = createClient({ url });
await r.connect();
const sql = new DatabaseSync(":memory:");
sql.exec("create table kv(k text);pragma query_only=on");
class Adapter extends InMemoryServerCache {
  delete(k) {
    if (k.endsWith(":counter")) sql.prepare("delete from kv where k=?").run(k);
    return super.delete(k);
  }
}
for (let fix of [false, true])
  for (let c of ["normal", "reject", "sync1", "sync2", "sqlite"]) {
    let topic = "workflow.events.v2." + crypto.randomUUID(),
      key = inner.streamKey(topic),
      errs = 0;
    let cache = c === "sqlite" ? new Adapter() : new InMemoryServerCache();
    let pub = new CachingPubSub(inner, cache, {
      logger: {
        error() {
          errs++;
        },
      },
    });
    await pub.publish(topic, { type: "done", data: { ok: true } });
    let original = cache.delete.bind(cache),
      calls = 0;
    cache.delete = (k) => {
      calls++;
      if (c === "sync" + calls) throw Error("sync");
      if (c === "reject" && calls === 2) return Promise.reject(Error("reject"));
      return original(k);
    };
    if (fix)
      pub.clearTopic = async function (t) {
        this.undeliveredIndices.delete(t);
        const results = await Promise.allSettled(
          [
            async () => this.cache.delete(this.getCacheKey(t)),
            async () => this.cache.delete(this.getCounterKey(t)),
            async () => this.inner.clearTopic(t),
          ].map((f) => f()),
        );
        for (const item of results)
          if (item.status === "rejected") this.logError("clear", item.reason);
      };
    let before = await r.xLen(key);
    await pub.clearTopic(topic);
    await new Promise((res) => setTimeout(res, 200));
    console.log(
      fix,
      c,
      before,
      await r.xLen(key),
      await r.ttl(key),
      calls,
      errs,
    );
  }
await inner.close();
r.destroy();
