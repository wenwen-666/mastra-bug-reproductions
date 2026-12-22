import { expect, it } from 'vitest';
import { Mastra } from './index';

function checkProcessor(key: string) {
  const processor = { id: 'local-processor' };
  const mastra = new Mastra({
    logger: false,
    workers: false,
    processors: { [key]: processor },
  });
  const listed = mastra.listProcessors();
  expect(Object.entries(listed ?? {})).toEqual([[key, processor]]);
}

it('control', () => { checkProcessor('validator'); });
it('regression', () => { checkProcessor('hasOwnProperty'); });
