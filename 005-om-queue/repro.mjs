import { Mastra } from '@mastra/core/mastra';
import { Agent } from '@mastra/core/agent';
import { Memory } from '@mastra/memory';
import { LibSQLStore } from '@mastra/libsql';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as sleep } from 'node:timers/promises';
import { mkdtempSync, appendFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import net from 'node:net';
net.Socket.prototype.connect = () => {
  throw Error('network disabled');
};
globalThis.fetch = () => {
  throw Error('network disabled');
};
const full = process.argv.includes('--all');
const phase = process.argv.includes('--patch') ? 'patched' : 'original';
const dir = process.env.OM_RUN_DIR || mkdtempSync('./results-');
const file = resolve(dir, phase + '.db');
const storage = new LibSQLStore({ id: 'test', url: pathToFileURL(file).href });
await storage.init();
const db = await storage.getStore('memory');
const sql = new DatabaseSync(file, { readOnly: true });
let t0,
  trace = [];
const log = (...args) => trace.push([Date.now() - t0, ...args]);
const usage = { inputTokens: 10, outputTokens: 10, totalTokens: 20 };
function localModel(observer = false) {
  const echo = ({ prompt }) => {
    if (observer) {
      log('observer');
      return '<observations>\nDate: Dec 22, 2026\n* 🟡 (10:00) User prefers tea.\n</observations>';
    }
    const t = prompt.filter((x) => x.role === 'user').at(-1).content[0].text;
    log('model', t.slice(0, 10));
    return 'answer-' + t.slice(0, 10);
  };
  return {
    specificationVersion: 'v2',
    provider: 'local',
    modelId: 'echo',
    supportedUrls: {},
    async doGenerate(opts) {
      return {
        content: [{ type: 'text', text: echo(opts) }],
        finishReason: 'stop',
        usage,
        warnings: [],
      };
    },
    async doStream(opts) {
      return {
        stream: ReadableStream.from([
          { type: 'stream-start', warnings: [] },
          { type: 'text-start', id: 't' },
          { type: 'text-delta', id: 't', delta: echo(opts) },
          { type: 'text-end', id: 't' },
          { type: 'finish', finishReason: 'stop', usage },
        ]),
        warnings: [],
      };
    },
  };
}
const memory = new Memory({
  storage,
  options: {
    observationalMemory: {
      model: localModel(true),
      scope: 'thread',
      observation: { messageTokens: 6000, bufferTokens: 200 },
    },
  },
});
const agent = new Agent({
  id: 'chat',
  name: 'chat',
  instructions: 'Respond',
  model: localModel(),
  memory,
});
const mastra = new Mastra({
  logger: false,
  storage,
  agents: { chat: agent },
  workers: false,
});
const bot = mastra.getAgent('chat');
async function call(thread, text, abortSignal, method = 'generate') {
  const r = await bot[method](text, {
    memory: { thread, resource: 'r-' + thread },
    abortSignal,
  });
  let answer = '';
  if (method === 'stream') {
    for await (const s of r.textStream) answer += s;
  } else answer = r.text;
  return { answer, finish: await r.finishReason };
}
let target, gate, entered, direction;
for (const [kind, name] of [
  ['tokens', 'setPendingMessageTokens'],
  ['flag', 'setBufferingObservationFlag'],
]) {
  const original = db[name].bind(db);
  db[name] = async (id, ...args) => {
    const slow = id === target;
    log(kind, slow ? 'B' : 'A', args[0]);
    if (slow && direction === kind && (kind === 'tokens' || args[0] === true)) {
      entered.resolve();
      await gate.promise;
      log('release');
    }
    return original(id, ...args);
  };
}
const record = (id) => db.getObservationalMemory(id, 'r-' + id);
const tokens = (id) =>
  sql
    .prepare(
      'SELECT pendingMessageTokens AS n FROM mastra_observational_memory WHERE threadId=?',
    )
    .get(id).n;
let failures = 0;
for (direction of full ? ['tokens', 'flag'] : ['tokens'])
  for (const method of full ? ['generate', 'stream'] : ['generate'])
    for (const deadline of full ? [0, 250] : [250])
      for (const suffix of [':other', ':buffering-flag']) {
        const base = crypto.randomUUID();
        const [a, b] =
          direction === 'tokens'
            ? [base, base + suffix]
            : [base + suffix, base];
        target = null;
        await call(a, 'init-a');
        await call(b, 'init-b');
        const prev = tokens(a);
        target = (await record(b)).id;
        gate = Promise.withResolvers();
        entered = Promise.withResolvers();
        trace = [];
        t0 = Date.now();
        const slow = call(
          b,
          direction === 'tokens' ? 'slow' : 'I like tea. '.repeat(150),
          undefined,
          method,
        );
        await Promise.race([
          entered.promise,
          sleep(5000, undefined, { ref: false }).then(() => {
            throw Error('Delayed write not reached');
          }),
        ]);
        const timer = setTimeout(() => gate.resolve(), 900);
        const c = new AbortController();
        const alarm = deadline
          ? setTimeout(() => {
              log('deadline');
              c.abort(new DOMException('deadline', 'AbortError'));
            }, deadline)
          : null;
        const start = Date.now();
        const result = await call(a, 'fast', c.signal, method);
        const elapsed = Date.now() - start;
        clearTimeout(alarm);
        await slow;
        clearTimeout(timer);
        await sleep(80);
        const current = tokens(a);
        const messages = sql
          .prepare(
            'SELECT role,content FROM mastra_messages WHERE thread_id=? ORDER BY createdAt',
          )
          .all(a)
          .map((m) => [
            m.role,
            JSON.parse(m.content)
              .parts.filter((p) => p.type === 'text')
              .map((p) => p.text)
              .join(''),
          ]);
        const captured = trace;
        trace = [];
        const followup = await call(a, 'followup');
        assert.equal(followup.answer, 'answer-followup');
        const calls = captured.filter(
          (e) => e[1] === 'model' && e[2] === 'fast',
        ).length;
        const row = {
          phase,
          direction,
          method,
          deadline,
          suffix,
          a,
          b,
          elapsed,
          prev,
          current,
          messages,
          calls,
          ...result,
          followup,
          after: tokens(a),
          trace: captured,
        };
        appendFileSync(dir + '/runs.jsonl', JSON.stringify(row) + '\n');
        console.log(
          phase,
          direction,
          method,
          deadline,
          suffix,
          elapsed,
          result.finish,
          calls,
          prev,
          current,
          row.after,
        );
        if (
          result.answer !== 'answer-fast' ||
          current === prev ||
          elapsed >= 900
        )
          failures++;
      }
sql.close();
console.log('Results', dir);
process.exit(!full && failures ? 1 : 0);
