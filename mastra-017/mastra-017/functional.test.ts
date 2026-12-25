import { expect, it } from 'vitest';
import { z } from 'zod/v4';
import { getZodTypeName } from './zod-utils';

it('control', () => {
  expect(getZodTypeName(z.number())).toBe('ZodNumber');
});

it('regression', () => {
  expect(getZodTypeName(z.bigint())).toBe('ZodBigInt');
});
