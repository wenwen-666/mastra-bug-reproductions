import { expect, it, vi } from 'vitest';
import { AISDKV6LanguageModel } from './model';

async function checkImage(mediaType: string) {
  const doStream = vi.fn().mockResolvedValue({
    stream: new ReadableStream({ start(controller) { controller.close(); } }),
  });
  const model = new AISDKV6LanguageModel({
    specificationVersion: 'v3',
    provider: 'local',
    modelId: 'fixture',
    supportedUrls: {},
    doGenerate: vi.fn(),
    doStream,
  });
  const data = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const options = {
    prompt: [{
      role: 'tool',
      content: [{
        type: 'tool-result',
        toolCallId: 'call_1',
        toolName: 'read_image',
        output: {
          type: 'content',
          value: [{ type: 'media', data, mediaType }],
        },
      }],
    }],
  };
  // The wrapper accepts legacy V2 media parts from ModelRouter.
  await model.doStream(options as unknown as Parameters<typeof model.doStream>[0]);
  expect(doStream.mock.calls[0]![0].prompt[0].content[0].output.value).toEqual([
    { type: 'image-data', data, mediaType },
  ]);
}

it('control', async () => {
  await checkImage('image/png');
});

it('regression', async () => {
  await checkImage('IMAGE/PNG');
});
