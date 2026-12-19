import { createServer } from 'node:http';
import { once } from 'node:events';
import { expect, it } from 'vitest';
import { listCustomProviderModels } from './src/agents/custom-provider-check';

const cases = [
  'data-note="x and y"',
  'data-note="x &gt; y"',
  'data-note="x > y"',
  "data-note='x > y'",
];

it.each(cases)('extracts the page title with %s', async attribute => {
  const page = `<!doctype html><html><head><title ${attribute}>Unavailable</title></head><body>Retry later</body></html>`;
  const server = createServer((req, res) => {
    if (req.url !== '/v1/models') {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(503, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(page);
  });

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Missing port');
    const url = `http://127.0.0.1:${address.port}/v1`;
    const details = [];

    for (const options of [{ summaryDetailOnly: true }, {}]) {
      const result = await listCustomProviderModels({ url }, options);
      if (result.ok) throw new Error('Expected HTTP 503');
      expect(result.failure.status).toBe(503);
      details.push(result.failure.detail);
    }

    expect(details).toEqual(['Unavailable', 'Unavailable: Retry later']);
  } finally {
    server.close();
  }
});
