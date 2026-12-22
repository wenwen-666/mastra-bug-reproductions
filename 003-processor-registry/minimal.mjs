import { Mastra } from '@mastra/core/mastra';
import { Agent } from '@mastra/core/agent';

for (const key of ['formatText', 'toString']) {
  let calls = 0;
  const processor = {
    id: key,
    async processInput({ messages }) {
      calls++;
      for (const m of messages) {
        if (m.role !== 'user') continue;
        for (const part of m.content.parts) {
          if (part.type !== 'text') continue;
          const { order, qty } = JSON.parse(part.text);
          part.text = `Order ${order} x ${qty}`;
        }
      }
      return messages;
    }
  };
  const mastra = new Mastra({
    logger: false, workers: false, processors: { [key]: processor }
  });
  const inputs = [];
  function echo({ prompt }) {
    const text = prompt.findLast(m => m.role === 'user').content[0].text;
    inputs.push(text);
    return text;
  }
  const usage = { inputTokens: 10, outputTokens: 10, totalTokens: 20 };
  const model = {
    specificationVersion: 'v2', provider: 'local', modelId: 'echo',
    supportedUrls: {},
    async doGenerate(p) {
      return { content: [{ type: 'text', text: echo(p) }],
        finishReason: 'stop', usage, warnings: [] };
    },
    async doStream(p) {
      return { warnings: [], stream: ReadableStream.from([
        { type: 'stream-start', warnings: [] },
        { type: 'text-start', id: 't' },
        { type: 'text-delta', id: 't', delta: echo(p) },
        { type: 'text-end', id: 't' },
        { type: 'finish', finishReason: 'stop', usage }
      ]) };
    }
  };
  const resolved = mastra.getProcessor(key);
  mastra.addAgent(new Agent({
    id: 'order', name: 'Order', instructions: 'Echo', model,
    inputProcessors: [resolved]
  }), 'order');
  const result = await mastra.getAgent('order')
    .generate('{"order":"A17","qty":2}');
  console.log({ key, same: resolved === processor, calls, inputs, output: result.text });
  if (calls !== 1 || inputs[0] !== 'Order A17 x 2') process.exitCode = 1;
}
