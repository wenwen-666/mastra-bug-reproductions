import { expect, it } from 'vitest';
import { RequestContext } from './request-context';
import { createTool } from './tools/tool';
import { refreshStepToolsForCaller } from './utils';

function checkMissingTool(name: string) {
  const tool = createTool({
    id: 'local-tool',
    description: 'Local deterministic tool',
    execute: async () => 'done',
  });
  const refreshed = refreshStepToolsForCaller({ [name]: tool }, {}, new RequestContext());
  expect(Object.keys(refreshed)).toEqual([]);
}

it('control', () => {
  checkMissingTool('lookup');
});

it('regression', () => {
  checkMissingTool('toString');
});
