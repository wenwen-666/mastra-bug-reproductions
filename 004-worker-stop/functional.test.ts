import { expect, it } from 'vitest';
import { PubSub } from '../../events/pubsub';
import type { EventCallback } from '../../events/types';
import { OrchestrationWorker } from './orchestration-worker';

class LocalPubSub extends PubSub {
  readonly active = new Set<EventCallback>();
  failOnce = false;
  async publish() {}
  async flush() {}
  async subscribe(_topic: string, callback: EventCallback) {
    this.active.add(callback);
  }
  async unsubscribe(_topic: string, callback: EventCallback) {
    if (this.failOnce) {
      this.failOnce = false;
      return Promise.reject(new Error('unsubscribe failed'));
    }
    this.active.delete(callback);
  }
}

async function checkRestart(failOnce: boolean) {
  const { Mastra } = await import('../../mastra');
  const pubsub = new LocalPubSub();
  const worker = new OrchestrationWorker();
  const mastra = new Mastra({ logger: false, pubsub, workers: [worker] });
  await mastra.startWorkers('orchestration');
  try {
    expect(pubsub.active.size).toBe(1);
    pubsub.failOnce = failOnce;
    const stopError = await worker.stop().then(() => undefined, error => error);
    expect(stopError).toEqual(failOnce ? new Error('unsubscribe failed') : undefined);
    await worker.start();
    expect(worker.isRunning).toBe(true);
    expect(pubsub.active.size).toBe(1);
  } finally {
    await worker.stop();
    pubsub.active.clear();
  }
}

it('control', () => checkRestart(false));
it('regression', () => checkRestart(true));
