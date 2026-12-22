import { Mastra } from '@mastra/core/mastra';
import { OrchestrationWorker } from '@mastra/core/worker';
import { InMemoryStore } from '@mastra/core/storage';
import { createWorkflow, createStep } from '@mastra/core/workflows/evented';
import { RedisStreamsPubSub } from '@mastra/redis-streams';
import { appendFileSync, mkdtempSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { z } from 'zod';

const opts = { url: 'redis://127.0.0.1:16389',
  keyPrefix: crypto.randomUUID(), blockMs: 50 };
const bus = new RedisStreamsPubSub(opts);
const sender = new RedisStreamsPubSub(opts);
const worker = new OrchestrationWorker();
const storage = new InMemoryStore();
const file = mkdtempSync('./orders-') + '/orders.jsonl';
const schema = z.object({ order: z.string() });
const make = owner => createWorkflow({
  id: 'orders', inputSchema: schema, outputSchema: schema
}).then(createStep({
  id: 'write-order', inputSchema: schema, outputSchema: schema,
  execute: async ({ inputData, runId }) => {
    const row = { owner, runId, ...inputData, running: worker.isRunning };
    appendFileSync(file, JSON.stringify(row) + '\n');
    console.log(row);
    return inputData;
  }
})).commit();

const m = new Mastra({ logger: false, storage, pubsub: bus,
  workers: [worker], workflows: { orders: make('worker') } });
const p = new Mastra({ logger: false, storage, pubsub: sender,
  workers: false, workflows: { orders: make('producer') } });

try {
  await m.startWorkers('orchestration');
  const original = bus.unsubscribe.bind(bus);
  let once = true;
  bus.unsubscribe = async (topic, cb) => {
    if (topic === 'workflows' && once) {
      once = false;
      throw new Error('injected unsubscribe failure');
    }
    return original(topic, cb);
  };
  try {
    await m.stopWorkers();
  } catch (e) {
    if (e.message !== 'injected unsubscribe failure') throw e;
  }
  await m.stopWorkers();
  await m.startWorkers('orchestration');
  await m.stopWorkers();
  console.log('Stopped', worker.isRunning, file);

  const run = await p.getWorkflow('orders').createRun();
  const done = run.start({ inputData: { order: 'A17' } });
  console.log(await Promise.race([
    done.then(r => r.status), sleep(1500).then(() => 'pending')
  ]));
  await m.startWorkers('orchestration');
  await done;
  await m.stopWorkers();
} finally {
  await sender.close();
  await bus.close();
}
