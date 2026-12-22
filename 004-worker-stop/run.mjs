import { createClient } from 'redis';
import { Mastra } from '@mastra/core/mastra';
import { OrchestrationWorker } from '@mastra/core/worker';
import { RedisStreamsPubSub } from '@mastra/redis-streams';
import { InMemoryStore } from '@mastra/core/storage';
import { createWorkflow, createStep } from '@mastra/core/workflows/evented';
import { z } from 'zod';
import { appendFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdtempSync } from 'node:fs';
import assert from 'node:assert/strict';
const out = mkdtempSync('./results-');
console.log('Output', out);
const probe = createServer();
await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve));
const port = probe.address().port;
await new Promise((resolve) => probe.close(resolve));
const url = 'redis://127.0.0.1:' + port;
const server = spawn(
  'redis-server',
  [
    '--bind',
    '127.0.0.1',
    '--port',
    String(port),
    '--save',
    '',
    '--appendonly',
    'no',
  ],
  { stdio: ['ignore', 'pipe', 'inherit'] },
);
const matrix = process.argv.includes('--matrix');
let exit = 0;
try {
  await new Promise((resolve, reject) => {
    server.on('error', reject);
    server.on('exit', () => reject(Error('Redis exited during startup')));
    server.stdout.on('data', (chunk) => {
      if (/ready to accept connections/i.test(chunk.toString())) resolve();
    });
  });
  for (const scenario of matrix
    ? [
        'control',
        'zero',
        'short',
        'repeat',
        'parallel',
        'race',
        'disconnect',
        'early',
        'late',
        'invalid',
      ]
    : ['early']) {
    const observer = createClient({ url });
    await observer.connect();
    let killed = 0;
    const keyPrefix = crypto.randomUUID(),
      storage = new InMemoryStore(),
      w = new OrchestrationWorker();
    const bus = new RedisStreamsPubSub({ url, keyPrefix, blockMs: 50 }),
      producer = new RedisStreamsPubSub({ url, keyPrefix, blockMs: 50 });
    const schema = z.object({ id: z.string() }),
      events = [],
      status = {},
      ids = {};
    const make = (who) =>
      createWorkflow({
        id: 'orders',
        inputSchema: schema,
        outputSchema: schema,
      })
        .then(
          createStep({
            id: 'write-order',
            inputSchema: schema,
            outputSchema: schema,
            execute: async ({ inputData, runId }) => {
              const row = {
                scenario,
                who,
                id: inputData.id,
                runId,
                running: w.isRunning,
                at: Date.now(),
              };
              appendFileSync(out + '/orders.jsonl', JSON.stringify(row) + '\n');
              events.push(row);
              return inputData;
            },
          }),
        )
        .commit();
    const m = new Mastra({
      storage,
      workflows: { orders: make('worker') },
      pubsub: bus,
      workers: [w],
      logger: false,
    });
    const p = new Mastra({
      storage,
      workflows: { orders: make('producer') },
      pubsub: producer,
      workers: false,
      logger: false,
    });
    const send = async (id) => {
      const r = await p.getWorkflow('orders').createRun();
      ids[id] = r.runId;
      r.start({ inputData: { id } }).then(
        (x) => (status[id] = x.status),
        (e) => (status[id] = e.message),
      );
    };
    const wait = async (ids, ms) => {
      const end = Date.now() + ms;
      while (ids.some((id) => !status[id]) && Date.now() < end) await sleep(20);
    };
    const start = () => m.startWorkers('orchestration'),
      stop = () => m.stopWorkers();
    await start();
    await send('before');
    await wait(['before'], 2000);
    assert.equal(status.before, 'success');
    let error;
    if (scenario === 'early' || scenario === 'late') {
      const orig = bus.unsubscribe.bind(bus);
      let once = true;
      bus.unsubscribe = async (t, c) => {
        if (t !== 'workflows' || !once) return orig(t, c);
        once = false;
        if (scenario === 'late') await orig(t, c);
        throw Error('injected ' + scenario);
      };
    }
    if (scenario === 'repeat')
      for (let i = 0; i < 10; i++) {
        await stop();
        await start();
      }
    if (scenario === 'race')
      for (let i = 0; i < 10; i++) {
        await Promise.all([stop(), start()]);
        await stop();
        await Promise.all([start(), start()]);
      }
    if (scenario === 'parallel') await Promise.all([stop(), stop()]);
    if (scenario === 'disconnect') {
      assert.match(
        await observer.info('server'),
        new RegExp('process_id:' + server.pid + '\\r?\\n'),
      );
      await sleep(20);
      const readers = (await observer.sendCommand(['CLIENT', 'LIST']))
        .split('\n')
        .filter((x) => x.includes('cmd=xreadgroup') && x.includes('flags=b'));
      for (const reader of readers)
        killed += await observer.sendCommand([
          'CLIENT',
          'KILL',
          'ID',
          reader.match(/^id=(\d+)/)[1],
        ]);
    }
    try {
      if (scenario === 'invalid') await w.stop({ drainTimeout: -1 });
      else if (scenario === 'short') await m.stopWorkers({ drainTimeout: 1 });
      else if (scenario === 'zero') await m.stopWorkers({ drainTimeout: 0 });
      else await stop();
    } catch (e) {
      error = e.message;
    }
    await stop();
    await start();
    const batch = Array.from({ length: 10 }, (_, i) => 'active' + i);
    await Promise.all(batch.map(send));
    await wait(batch, 5000);
    assert(batch.every((id) => status[id] === 'success'));
    await stop();
    const stoppedAt = Date.now();
    const after = Array.from({ length: 3 }, (_, i) => 'after' + i);
    await Promise.all(after.map(send));
    await wait(after, 1300);
    await sleep(200);
    const length = await observer.xLen(bus.streamKey('workflows'));
    const summary = () => ({
      scenario,
      killed,
      length,
      error,
      running: w.isRunning,
      stoppedAt,
      ids,
      events: [...events],
      status: { ...status },
    });
    const snap = summary();
    const writes = events.filter((x) => after.includes(x.id));
    console.log(scenario, {
      error,
      running: w.isRunning,
      writes: writes.length,
      success: after.filter((id) => status[id] === 'success').length,
      length,
      killed,
    });
    if (writes.length) exit = 1;
    if (scenario === 'disconnect') assert(killed > 0);
    if (scenario === 'early' || scenario === 'late')
      assert.equal(error, 'injected ' + scenario);
    else if (scenario === 'invalid') assert.match(error, /drainTimeout/);
    else assert.equal(error, undefined);
    assert.equal(w.isRunning, false);
    await start();
    await wait(after, 2500);
    await sleep(300);
    await stop();
    console.log(
      'recovery',
      events.length,
      new Set(events.map((e) => e.runId)).size,
      Object.values(status).filter((x) => x === 'success').length,
    );
    appendFileSync(
      out + '/runs.jsonl',
      JSON.stringify({ snap, recovery: summary() }) + '\n',
    );
    assert.equal(new Set(events.map((e) => e.runId)).size, 14);
    assert.equal(events.length, 14);
    assert(
      events.every(
        (e) =>
          ids[e.id] === e.runId &&
          e.who === 'worker' &&
          status[e.id] === 'success',
      ),
    );
    await observer.quit();
    await producer.close();
    await bus.close();
  }
} catch (e) {
  console.error(e);
  exit = 2;
} finally {
  server.kill('SIGTERM');
}
process.exit(exit);
