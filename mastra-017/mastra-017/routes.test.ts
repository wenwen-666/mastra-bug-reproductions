import { z as v3 } from 'zod/v3';
import { z as v4 } from 'zod/v4';
import { createRouteTestSuite } from './route-test-suite';

for (const [version, z] of Object.entries({ v3, v4 })) {
  for (const kind of ['bigint', 'nan', 'number'] as const) {
    const schema = z.object({ count: z[kind]() });
    createRouteTestSuite({
      routes: [{
        method: 'POST',
        path: '/' + version + '/' + kind,
        queryParamSchema: schema,
        bodySchema: schema,
        openapi: { summary: 'Test', description: 'Test route' },
        responseType: 'json',
        responseSchema: z.object({}),
        handler: async () => ({}),
      }],
    });
  }
}
