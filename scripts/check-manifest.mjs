/**
 * Manifest sanity checks for the built package: the bundle patch
 * resolves and names only this package, the Client declaration is
 * present, and every export target exists on disk. Run after
 * `pnpm run build`.
 */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const failures = []
const check = (condition, message) => { if (!condition) failures.push(message) }

check(manifest.name === '@deepseek-ai/dsh-prompt-templates', `name is ${JSON.stringify(manifest.name)}`)
const patch = manifest.dsh?.bundle?.patch
check(typeof patch === 'string', 'dsh.bundle.patch is missing')
const patchPath = typeof patch === 'string' ? join(root, patch) : ''
check(patchPath !== '' && existsSync(patchPath), `dsh.bundle.patch target ${JSON.stringify(patch)} does not exist`)
if (patchPath !== '' && existsSync(patchPath)) {
  const rows = [...readFileSync(patchPath, 'utf8').matchAll(/name:\s*'([^']+)'/g)].map(match => match[1])
  check(rows.length > 0, 'cordis.patch.yml declares no rows')
  check(rows.every(name => name === '@deepseek-ai/dsh-prompt-templates'),
    `cordis.patch.yml rows reference ${JSON.stringify(rows)}`)
}
check(manifest.dsh?.client?.platform === 'web', 'dsh.client.platform is not "web"')
check(Array.isArray(manifest.dsh?.client?.inject) && manifest.dsh.client.inject.length > 0,
  'dsh.client.inject is missing or empty')

const targets = []
const collect = (value) => {
  if (typeof value === 'string') targets.push(value)
  else if (value !== null && typeof value === 'object') Object.values(value).forEach(collect)
}
collect(manifest.exports)
for (const target of targets) {
  if (target.includes('*')) {
    const dir = join(root, target.slice(0, target.indexOf('*')))
    check(existsSync(dir), `exports target ${target} has no directory ${dir}`)
  } else {
    check(existsSync(join(root, target)), `exports target ${target} does not exist`)
  }
}

if (failures.length > 0) {
  console.error(`check-manifest: ${failures.length} failure(s)`)
  for (const failure of failures) console.error(`  - ${failure}`)
  process.exit(1)
}
console.log(`check-manifest: ok (name, dsh.bundle.patch -> ${patch}, single-package patch rows, dsh.client, ${targets.length} export targets on disk)`)
