import { RedisStreamsPubSub } from './transport.ts'
import { CachingPubSub } from './caching-pubsub.ts'
import { setTimeout as sleep } from 'node:timers/promises'

let failures = 0
for (const cacheOn of [false, true]) {
  for (const startFrom of [undefined, 'earliest', 'latest']) {
    const inner = new RedisStreamsPubSub({
      url: 'redis://127.0.0.1:16388', blockMs: 50
    })
    let writes = 0
    const cache = { listPushIndexed: async () => writes++ }
    const bus = new CachingPubSub(inner, cache, { shouldCache: () => cacheOn })
    const topic = crypto.randomUUID()
    const seen = []
    const send = type => bus.publish(topic, { type, runId: 'run-1', data: {} })
    const cb = async (event, ack) => {
      seen.push(event.type)
      await ack()
    }
    try {
      await send('historical')
      if (startFrom === undefined) await bus.subscribe(topic, cb)
      else await bus.subscribe(topic, cb, { startFrom })
      await send('live')
      for (let i = 0; i < 200 && !seen.includes('live'); i++) await sleep(25)
      if (!seen.includes('live')) throw Error('Timed out waiting for live')
      console.log(cacheOn, startFrom ?? 'omitted', writes, seen.join(','))
      const expected = startFrom === "earliest" ? "historical,live" : "live"
      if (seen.join(",") !== expected || writes !== (cacheOn ? 2 : 0)) failures++
      await bus.unsubscribe(topic, cb)
    } finally {
      await inner.close()
    }
  }
}
console.log(failures, "of 6 cases failed")
process.exitCode = failures ? 1 : 0
