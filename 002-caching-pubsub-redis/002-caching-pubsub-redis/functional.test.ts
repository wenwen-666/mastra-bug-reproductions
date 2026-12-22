import { expect, it } from 'vitest'
import type { MastraServerCache } from '../cache/base'
import { CachingPubSub } from './caching-pubsub'
import { PubSub } from './pubsub'
import type { Event, EventCallback, SubscribeOptions } from './types'

class RetainedPubSub extends PubSub {
  private listener?: EventCallback
  private history: Event[] = []

  async emit(type: string) {
    const e: Event = { id: type, type, runId: 'run-1', data: {}, createdAt: new Date(0) }
    this.history.push(e)
    await this.listener?.(e, async () => {}, async () => {})
  }

  async subscribe(_topic: string, cb: EventCallback, options?: SubscribeOptions) {
    if ((options?.startFrom ?? 'earliest') === 'earliest') {
      for (const e of this.history) await cb(e, async () => {}, async () => {})
    }
    this.listener = cb
  }

  async unsubscribe() { this.listener = undefined }
  async publish() {}
  async flush() {}
}

async function observe(options?: SubscribeOptions) {
  const inner = new RetainedPubSub()
  const cache = {
    get: async () => undefined, set: async () => {}, delete: async () => {},
    clear: async () => {}, increment: async () => 1, listPush: async () => {},
    listPushIndexed: async () => 0, listLength: async () => 0,
    listFromTo: async () => []
  } as unknown as MastraServerCache
  const bus = new CachingPubSub(inner, cache)
  const seen: string[] = []
  await inner.emit('historical')
  const cb: EventCallback = async (e, ack) => {
    seen.push(e.type)
    await ack?.()
  }
  await bus.subscribe('topic', cb, options)
  await inner.emit('live')
  await bus.unsubscribe('topic', cb)
  return seen
}

it('control', async () => {
  expect(await observe({ startFrom: 'latest' })).toEqual(['live'])
})
it('regression', async () => {
  expect(await observe()).toEqual(['live'])
})
