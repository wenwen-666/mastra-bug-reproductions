import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { cloneStep, createStep, createWorkflow } from '@mastra/core/workflows';
import { RequestContext } from '@mastra/core/request-context';
import { z } from 'zod/v4';

const dir = mkdtempSync('run-');
const db = new DatabaseSync(dir + '/locale.db');
// No affinity on locale so SQLite preserves the input type.
db.exec('CREATE TABLE writes (caseId INTEGER, variant TEXT, locale)');
const insert = db.prepare('INSERT INTO writes VALUES (?, ?, ?)');
const read = db.prepare('SELECT locale FROM writes WHERE caseId = ? AND variant = ?');
const schema = z.object({ value: z.string() });
const results = [];

async function run(caseId, validation, locale, variant) {
  let calls = 0;
  const source = createStep({
    id: 'original',
    inputSchema: schema,
    outputSchema: schema,
    requestContextSchema: z.object({ locale: z.string() }),
    execute: async ({ inputData, requestContext }) => {
      calls++;
      insert.run(caseId, variant, requestContext.get('locale') ?? null);
      return inputData;
    },
  });
  const clone = cloneStep(source, { id: 'copy' });
  const restored = { ...clone, requestContextSchema: source.requestContextSchema };
  const step = { source, clone, restored }[variant];
  const workflow = createWorkflow({
    id: 'check',
    inputSchema: schema,
    outputSchema: schema,
    ...(validation === 'default' ? {} : { options: { validateInputs: validation } }),
  }).then(step).commit();
  const requestContext = new RequestContext();
  if (locale !== undefined) requestContext.set('locale', locale);
  const result = await (await workflow.createRun()).start({
    inputData: { value: 'hello' },
    requestContext,
  });
  const persisted = read.all(caseId, variant).map(row => row.locale);
  const row = {
    caseId, validation, locale: locale ?? '(missing)', variant,
    sameSchema: step.requestContextSchema === source.requestContextSchema,
    status: result.status, calls, persisted,
    error: result.error?.message ?? null,
  };
  console.log(JSON.stringify(row));
  results.push(row);
  // Check the published baseline and the one-field restoration separately.
  const reject = validation !== false && typeof locale !== 'string' && variant !== 'clone';
  assert.equal(row.sameSchema, variant !== 'clone');
  assert.equal(result.status, reject ? 'failed' : 'success');
  assert.equal(calls, reject ? 0 : 1);
  assert.deepEqual(persisted, reject ? [] : [locale ?? null]);
  if (reject) assert.match(row.error, /request context validation failed[\s\S]*locale/i);
}
try {
  let caseId = 0;
  for (const validation of ['default', true, false]) {
    for (const locale of [undefined, 123, 'zh-CN']) {
      caseId++;
      if (!process.argv.includes('--all') && caseId !== 1) continue;
      for (const variant of ['source', 'clone', 'restored']) {
        await run(caseId, validation, locale, variant);
      }
    }
  }
  writeFileSync(dir + '/results.json', JSON.stringify(results, null, 2));
  console.log('Output directory', dir);
} finally {
  db.close();
}
