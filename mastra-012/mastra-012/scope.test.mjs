import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Mastra } from '@mastra/core/mastra'
import { createWorkflow, createStep } from '@mastra/core/workflows'
import { z } from 'zod/v4'

function checkScope(unregisteredId) {
  const mastra = new Mastra({ logger: false, workers: false })
  const runId = 'beta:run-x'
  const scope = mastra.__createRunScope(runId)
  const schema = z.object({})
  const workflow = createWorkflow({
    id: 'alpha:beta', inputSchema: schema, outputSchema: schema
  }).then(createStep({
    id: 'noop', inputSchema: schema, outputSchema: schema,
    execute: async () => ({})
  })).commit()

  mastra.__registerInternalWorkflow(workflow, 'run-x')
  try {
    assert.strictEqual(mastra.__getRunScope(runId), scope, 'scope missing before unregister')
    mastra.__unregisterInternalWorkflow(unregisteredId, runId)
    assert.strictEqual(mastra.__getRunScope(runId), scope)
  } finally {
    mastra.__releaseRunScope(runId)
    mastra.__unregisterInternalWorkflow(workflow.id, 'run-x')
  }
}

test('control', () => checkScope('other'))
test('regression', () => checkScope('alpha'))
