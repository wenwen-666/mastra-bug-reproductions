import { Mastra } from '@mastra/core/mastra';
import { Agent } from '@mastra/core/agent';
import net from 'node:net';
net.Socket.prototype.connect = function () {
  throw Error('network disabled');
};
globalThis.fetch = () => {
  throw Error('network disabled');
};
const usage = { inputTokens: 10, outputTokens: 10, totalTokens: 20 };
const full = process.argv.includes('--all');
let failures = 0;
for (const reg of full ? ['constructor', 'dynamic', 'alias'] : ['constructor'])
  for (const key of ['formatText', 'toString'])
    for (const route of full ? ['direct', 'list', 'name', 'id'] : ['name'])
      for (const mode of full ? ['generate', 'stream'] : ['generate']) {
        let calls = 0,
          inputs = [],
          stage = 'setup',
          out,
          err,
          listed,
          kind;
        const id = reg === 'alias' ? 'format-order' : key;
        const processor = {
          id,
          async processInput({ messages }) {
            calls++;
            return messages.map((m) =>
              m.role !== 'user'
                ? m
                : {
                    ...m,
                    content: {
                      ...m.content,
                      parts: m.content.parts.map((p) => {
                        if (p.type !== 'text') return p;
                        const o = JSON.parse(p.text);
                        return {
                          ...p,
                          text: 'Order ' + o.order + ' x ' + o.qty,
                        };
                      }),
                    },
                  },
            );
          },
        };
        const echo = ({ prompt }) => {
          const msg = prompt.filter((x) => x.role === 'user').at(-1).content;
          const t =
            typeof msg === 'string' ? msg : msg.map((x) => x.text).join('');
          inputs.push(t);
          return t;
        };
        const model = {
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
        try {
          const mastra = new Mastra({
            logger: false,
            workers: false,
            ...(reg === 'dynamic' ? {} : { processors: { [key]: processor } }),
          });
          if (reg === 'dynamic') mastra.addProcessor(processor);
          listed = Object.keys(mastra.listProcessors());
          stage = 'resolve';
          const chain =
            route === 'direct'
              ? [processor]
              : route === 'list'
                ? Object.values(mastra.listProcessors())
                : [
                    route === 'name'
                      ? mastra.getProcessor(key)
                      : mastra.getProcessorById(id),
                  ];
          kind =
            chain[0] === processor
              ? 'actual'
              : chain[0] === Object.prototype.toString
                ? 'inherited'
                : 'empty';
          stage = 'addAgent';
          mastra.addAgent(
            new Agent({
              id: 'order',
              name: 'order',
              instructions: 'Echo',
              model,
              inputProcessors: chain,
            }),
            'order',
          );
          stage = mode;
          const result = await mastra
            .getAgent('order')
            [mode]('{"order":"A17","qty":2}');
          if (mode === 'stream') {
            out = '';
            for await (const s of result.textStream) out += s;
          } else out = result.text;
        } catch (e) {
          err = e.message;
        }
        if (
          err ||
          calls !== 1 ||
          inputs.length !== 1 ||
          inputs[0] !== 'Order A17 x 2' ||
          out !== 'Order A17 x 2'
        )
          failures++;
        console.log(
          JSON.stringify({
            reg,
            key,
            route,
            mode,
            listed,
            kind,
            calls,
            inputs,
            out,
            stage,
            err,
          }),
        );
      }
if (!full) process.exitCode = failures ? 1 : 0;
