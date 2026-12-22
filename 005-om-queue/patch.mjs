import { registerHooks } from 'node:module';
import assert from 'node:assert/strict';
let changed = 0;
registerHooks({
  load(url, ctx, next) {
    const r = next(url, ctx);
    if (!url.includes('/@mastra/memory/dist/') || r.format !== 'module')
      return r;
    const source = String(r.source);
    const old = 'return `${key}:buffering-flag`;';
    if (!source.includes(old)) return r;
    assert.equal(source.split(old).length, 2);
    changed++;
    return { ...r, source: source.replace(old, 'return `flag:${key}`;') };
  },
});
process.on('exit', () => {
  if (changed !== 1) process.exitCode = 2;
});
