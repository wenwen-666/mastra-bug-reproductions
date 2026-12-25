import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';

const cli = resolve('node_modules/vitest/vitest.mjs');
function change(file, from, to) {
  const source = readFileSync(file, 'utf8');
  assert.equal(source.split(from).length, 2, 'Unexpected source in ' + file);
  writeFileSync(file, source.replace(from, to));
}
const dir = mkdtempSync(resolve('comparison-'));
const report = [];
try {
  for (const file of ['routes.test.ts','route-test-suite.ts','route-test-utils.ts']) {
    cpSync(file, dir + '/' + file);
  }
  const core = dir + '/node_modules/@mastra/core';
  cpSync('node_modules/@mastra/core', core, {recursive:true});
  for (const variant of ['Original', 'Fix-A', 'Fix-B']) {
    if (variant === 'Fix-A') {
      const line = 'const zod4Type = schemaAny._def?.type;';
      change(core + '/dist/zod-utils-0154874b.js', line,
        line + '\n if (zod4Type === "bigint") return "ZodBigInt";\n if (zod4Type === "nan") return "ZodNaN";');
    }
    if (variant === 'Fix-B') {
      const line = "if (typeName === 'ZodBigInt') return 0n;";
      change(dir + '/route-test-utils.ts', line, line + "\n  if (typeName === 'ZodNaN') return Number.NaN;");
    }
    const result = spawnSync(process.execPath, [cli,'run','routes.test.ts','--no-cache','--reporter=json','--outputFile=report.json'], {cwd:dir,encoding:'utf8'});
    if (result.error) throw result.error;
    const raw = JSON.parse(readFileSync(dir + '/report.json','utf8'));
    rmSync(dir + '/report.json');
    const rows = raw.testResults.flatMap(s=>s.assertionResults.map(t=>({
      variant, test:t.fullName.trim(), status:t.status
    })));
    assert.equal(rows.length,42,result.stderr);
    const failures = rows.filter(r=>r.status==='failed');
    console.log(variant, raw.numPassedTests + '/42 passed');
    for (const row of failures) console.log('  FAIL',row.test);
    assert.equal(raw.numPassedTests, {Original:36,'Fix-A':38,'Fix-B':42}[variant]);
    for (const row of rows) {
      const schemaCheck = /should validate (query parameters|request body schema)/.test(row.test);
      const expectedFailure = schemaCheck && ((variant==='Original' && row.test.includes('/v4/bigint')) ||
        (variant!=='Fix-B' && row.test.includes('/nan')));
      assert.equal(row.status,expectedFailure?'failed':'passed',row.test);
    }
    report.push(...rows);
  }
  writeFileSync('results.json',JSON.stringify(report,null,2)+'\n');
} finally {
  rmSync(dir,{recursive:true,force:true});
}
