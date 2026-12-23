import { expect, it } from 'vitest';
import { Mastra } from './index';

function checkMissingController(id: string) {
  const mastra = new Mastra({ logger: false, workers: false });
  expect(mastra.getAgentControllerById(id)).toBeUndefined();
}

it('control', () => checkMissingController('code-controller'));
it('regression', () => checkMissingController('toString'));
