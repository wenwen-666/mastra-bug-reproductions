import { mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const dir = mkdtempSync('./results-');
for (const extra of [[], ['--import', './patch.mjs']]) {
  execFileSync(
    process.execPath,
    [...extra, 'repro.mjs', '--all', ...(extra.length ? ['--patch'] : [])],
    { env: { ...process.env, OM_RUN_DIR: dir }, stdio: 'inherit' },
  );
}
