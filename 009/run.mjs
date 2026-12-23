import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const version = JSON.parse(readFileSync('./node_modules/@mastra/core/package.json')).version
console.log('@mastra/core', version)

function run(file, mode, exitCode = 0) {
  const args = ['--import', './offline.mjs']
  if (mode !== 'original') args.push('--import', './diagnostic.mjs')
  args.push(file)
  const r = spawnSync(process.execPath, args, {
    encoding: 'utf8',
    env: { ...process.env, BOTH: mode === 'both' ? '1' : '0' }
  })
  if (r.error) throw r.error
  assert.equal(r.status, exitCode, r.stdout + r.stderr)
  assert.match(r.stderr, /Network attempts 0\b/)
  if (mode !== 'original') assert.match(r.stderr, /Applied resolver change/)
  if (mode === 'both') assert.match(r.stderr, /Applied model change/)
  return r.stdout.trim()
}

const cases = ['gateway', 'direct', 'factory', 'object', 'defaults', 'wrappedDefaults', 'plainDefaults']
for (const mode of ['original', 'resolver', 'both']) {
  const rows = run('repro.mts', mode).split(/\r?\n/).map(s => JSON.parse(s))
  assert.equal(rows.length, 14)
  for (const label of cases) {
    for (const op of ['generate', 'stream']) {
      const row = rows.find(r => r.label === label && r.op === op)
      assert.ok(row, label + ' ' + op)
      assert.equal(row.resolutions, Number(label === 'gateway'))
      const fails = (['direct', 'factory'].includes(label) && mode !== 'both') ||
                    (label === 'defaults' && mode === 'original')
      assert.equal(row.calls, fails ? 0 : 1, JSON.stringify(row))
      if (fails) {
        assert.match(row.result, mode === 'original'
          ? /Class constructor (StaticModel|Defaults) cannot be invoked without/
          : /Invalid model configuration provided/)
      } else {
        assert.equal(row.result, 'OK')
        if (/defaults/i.test(label)) assert.equal(row.temperature, 0.25)
      }
    }
  }
  console.log(mode, rows.filter(r => r.result === 'OK').length + '/14 successful Agent calls')
}
const before = run('unit.mts', 'original', 1)
assert.match(before, /Class constructor StaticValue cannot be invoked without/)
assert.match(before, /pass 1\b/)
const after = run('unit.mts', 'resolver')
assert.match(after, /pass 2\b/)
console.log('Unit checks 1/2 before, 2/2 after. All expected outcomes verified. Network attempts 0.')
