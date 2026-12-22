import { expect, it } from 'vitest';
import { z } from 'zod/v4';
import { cloneWorkflow, createWorkflow } from './create';
import { createStep } from './workflow';

function buildWorkflow() {
  const schema = z.object({ value: z.number() });
  const step = (id: string) => createStep({
    id,
    inputSchema: schema,
    outputSchema: schema,
    execute: async ({ inputData }) => inputData,
  });

  return createWorkflow({
    id: 'original',
    inputSchema: schema,
    outputSchema: schema,
  }).then(step('first')).then(step('second')).commit();
}

function checkGraph(clone: boolean) {
  const original = buildWorkflow();
  const workflow = clone ? cloneWorkflow(original, { id: 'copy' }) : original;
  expect(workflow.serializedStepGraph).toMatchObject([
    { type: 'step', step: { id: 'first' } },
    { type: 'step', step: { id: 'second' } },
  ]);
}

it('control', () => checkGraph(false));
it('regression', () => checkGraph(true));
