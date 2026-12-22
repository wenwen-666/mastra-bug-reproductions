import { Mastra } from '@mastra/core/mastra';
import { Agent } from '@mastra/core/agent';
import { createMockModel } from '@mastra/core/test-utils/llm-mock';
import { Memory } from '@mastra/memory';
import { LibSQLStore } from '@mastra/libsql';
import { setTimeout as sleep } from 'node:timers/promises';

const storage = new LibSQLStore({
  id: 'test', url: 'file:./om-' + crypto.randomUUID() + '.db'
});
await storage.init();
const db = await storage.getStore('memory');
const model = createMockModel({ mockText: 'OK' });
const memory = new Memory({
  storage,
  options: { observationalMemory: { model, scope: 'thread' } }
});
const agent = new Agent({
  id: 'chat', name: 'Chat', instructions: 'Reply', model, memory
});
const m = new Mastra({ agents: { chat: agent }, storage, workers: false, logger: false });
const ask = (thread, text, abortSignal) => m.getAgent('chat').generate(text, {
  memory: { thread, resource: 'r-' + thread }, abortSignal
});
const save = db.setPendingMessageTokens.bind(db);
for (const suffix of [':other', ':buffering-flag']) {
  const a = crypto.randomUUID();
  const b = a + suffix;
  await ask(a, 'hello');
  await ask(b, 'hello');
  const record = await db.getObservationalMemory(b, 'r-' + b);
  const entered = Promise.withResolvers();
  db.setPendingMessageTokens = async (id, n) => {
    if (id === record.id) {
      entered.resolve();
      await sleep(900);
    }
    return save(id, n);
  };
  const slow = ask(b, 'slow');
  await entered.promise;
  const start = Date.now();
  const result = await ask(a, 'fast', AbortSignal.timeout(250));
  console.log(suffix, Date.now() - start, result.finishReason, JSON.stringify(result.text));
  await slow;
  db.setPendingMessageTokens = save;
}
