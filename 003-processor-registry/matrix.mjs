import {
  cpSync,
  readFileSync,
  writeFileSync,
  mkdtempSync,
  rmSync,
  readdirSync,
} from 'node:fs';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
const all = [];
for (const [base, version] of [
  ['.', '1.91.0'],
  ['alpha', '1.92.0-alpha.2'],
]) {
  const dir = mkdtempSync('./matrix-');
  try {
    cpSync(base + '/node_modules', dir + '/node_modules', { recursive: true });
    cpSync('repro.mjs', dir + '/repro.mjs');
    const core = dir + '/node_modules/@mastra/core';
    assert.equal(
      JSON.parse(readFileSync(core + '/package.json')).version,
      version,
    );
    for (const variant of ['original', 'patched']) {
      if (variant === 'patched') {
        const literal = 'this.#processors = {};';
        const files = readdirSync(core + '/dist')
          .filter((f) => /^mastra-.*\.js$/.test(f))
          .map((f) => core + '/dist/' + f)
          .filter((f) => readFileSync(f, 'utf8').includes(literal));
        assert.equal(files.length, 1);
        const src = readFileSync(files[0], 'utf8');
        assert.equal(src.split(literal).length, 2);
        writeFileSync(
          files[0],
          src.replace(literal, 'this.#processors = Object.create(null);'),
        );
      }
      const rows = execFileSync(process.execPath, ['repro.mjs', '--all'], {
        cwd: dir,
        encoding: 'utf8',
      })
        .trim()
        .split('\n')
        .map((s) => JSON.parse(s));
      assert.equal(rows.length, 48);
      const counts = {};
      for (const r of rows) {
        const match = (text) =>
          r.inputs.length === 1 && r.inputs[0] === text && r.out === text;
        const outcome = r.err
          ? r.stage === 'resolve' &&
            r.err === 'Processor with id format-order not found' &&
            r.inputs.length === 0
            ? 'lookup-error'
            : 'unexpected'
          : r.calls === 1 && match('Order A17 x 2')
            ? 'converted'
            : r.calls === 0 && match('{"order":"A17","qty":2}')
              ? 'skipped'
              : 'unexpected';
        counts[outcome] = (counts[outcome] || 0) + 1;
        all.push({ version, variant, ...r, outcome });
      }
      console.log(version, variant, counts);
      if (
        counts.unexpected ||
        (variant === 'patched' && counts.converted !== 48)
      )
        process.exitCode = 1;
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
writeFileSync(
  'results.jsonl',
  all.map((x) => JSON.stringify(x)).join('\n') + '\n',
);
