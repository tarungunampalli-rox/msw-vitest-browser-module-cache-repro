// Generates the module graph, runs `vitest run` once per variant and prints a comparison table.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'

const MODULES = 200
const TEST_FILES = 5
const variants = process.argv[2] ? [process.argv[2]] : ['none', 'msw', 'msw-bypass']

fs.rmSync('src/graph', { recursive: true, force: true })
fs.mkdirSync('src/graph', { recursive: true })
for (let i = 0; i < MODULES; i++) {
  const next = i + 1 < MODULES ? `import { value as next } from './m${i + 1}.js'\n` : 'const next = 0\n'
  fs.writeFileSync(`src/graph/m${i}.js`, `${next}// ${'x'.repeat(2000)}\nexport const value = next + 1\n`)
}
fs.writeFileSync('src/graph/index.js', `export { value } from './m0.js'\n`)

fs.rmSync('results', { recursive: true, force: true })
const rows = []
for (const variant of variants) {
  const start = Date.now()
  const run = spawnSync('npx', ['vitest', 'run'], {
    stdio: 'inherit',
    env: { ...process.env, VARIANT: variant },
  })
  if (run.status !== 0) process.exit(run.status ?? 1)
  rows.push({ ...JSON.parse(fs.readFileSync(`results/${variant}.json`, 'utf8')), seconds: ((Date.now() - start) / 1000).toFixed(1) })
}

const perFile = Array.from({ length: TEST_FILES }, (_, i) => `file ${i + 1}`)
console.log(`\nRequests for the ${MODULES + 1} shared graph modules that reached the Vite server, per test file:\n`)
console.log(`| variant | ${perFile.join(' | ')} | total | \`sec-fetch-dest\` seen by server | response status | responses with \`cache-control: private,max-age=31536000\` | \`vitest run\` wall time |`)
console.log(`| --- | ${perFile.map(() => '---').join(' | ')} | --- | --- | --- | --- | --- |`)
for (const row of rows) {
  const counts = (o) => Object.entries(o).map(([k, v]) => `${k}: ${v}`).join(', ')
  console.log(`| ${row.variant} | ${row.perFile.join(' | ')} | ${row.total} | ${counts(row.secFetchDest)} | ${counts(row.status)} | ${row.cacheable} | ${row.seconds}s |`)
}
