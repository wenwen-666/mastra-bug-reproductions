import { expect, it } from 'vitest';
import { getOMLockKey, runOMCommit, runOMFlagWrite } from './commit-queue';

function writeFlagDuringCommit(threadId: string) {
  const commitKey = getOMLockKey('thread', threadId, null);
  const flagKey = getOMLockKey('thread', 'alpha', null);
  return runOMCommit(commitKey, () =>
    runOMFlagWrite(flagKey, async () => 'flag written'),
  );
}

it('control', async () => {
  await expect(writeFlagDuringCommit('alpha:other')).resolves.toBe('flag written');
});

it('regression', async () => {
  await expect(writeFlagDuringCommit('alpha:buffering-flag')).resolves.toBe('flag written');
});
