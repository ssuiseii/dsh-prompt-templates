/**
 * Generate lib/typert.host.* and lib/typert.remote-client.* for this
 * package with the DeepSeek Harness Typert generator.
 *
 * The generator discovers packages from a workspace root: an aggregate
 * tsconfig.host.json whose project references name packages below
 * <root>/packages. This standalone repository is not laid out that way,
 * so the script stages a minimal workspace under .typert-workspace/ —
 * a copy of package.json and src/ at packages/prompt-templates, an
 * aggregate tsconfig.host.json referencing it, and a tsconfig.base.json
 * derived from the checkout's source-plane paths — runs the generator
 * against the staged copy, and writes the artifacts into this
 * repository's lib/. The checkout is only read.
 *
 * The checkout location comes from DSH_CHECKOUT, defaulting to
 * ../deepseek-harness relative to this repository.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import ts from 'typescript'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const checkout = resolve(repoRoot, process.env.DSH_CHECKOUT ?? '../deepseek-harness')
const staging = join(repoRoot, '.typert-workspace')
const stagedPackage = join(staging, 'packages', 'prompt-templates')

function fail(message) {
  console.error(`generate-typert: ${message}`)
  process.exit(1)
}

if (!existsSync(join(checkout, 'tsconfig.base.json'))) {
  fail(`no DeepSeek Harness checkout at ${checkout}; set DSH_CHECKOUT to the checkout directory`)
}

// The generator's compiled entry lives under lib/types in a checkout that
// has run the TypeScript pass; its bundled lib/index.js needs the bundling
// pass, which a source checkout may not have run.
const generatorEntry = join(checkout, 'packages', 'typert', 'generator', 'lib', 'types', 'index.js')
if (!existsSync(generatorEntry)) {
  fail(`Typert generator build output missing at ${generatorEntry}; build the checkout first (pnpm run build)`)
}
const { WorkspaceTypertGenerator, writePackageArtifacts } = await import(pathToFileURL(generatorEntry).href)

// Derive the staged source-plane paths from the checkout's own facade:
// every alias keeps its target, rebased from the checkout root onto the
// staging root, except this package's own specifiers, which name the
// staged copy.
const checkoutBase = ts.readConfigFile(join(checkout, 'tsconfig.base.json'), ts.sys.readFile)
if (checkoutBase.error !== undefined) {
  fail(`cannot parse ${join(checkout, 'tsconfig.base.json')}: ${ts.flattenDiagnosticMessageText(checkoutBase.error.messageText, '\n')}`)
}
const checkoutOptions = checkoutBase.config.compilerOptions ?? {}
const stagedPaths = {}
for (const [specifier, targets] of Object.entries(checkoutOptions.paths ?? {})) {
  if (specifier.startsWith('@deepseek-ai/dsh-client-ui-prompt-templates')) continue
  if (specifier.startsWith('@deepseek-ai/dsh-prompt-templates-bundle')) continue
  stagedPaths[specifier] = targets.map(target => target.startsWith('./')
    ? `../../deepseek-harness/${target.slice(2)}`
    : target)
}
stagedPaths['@deepseek-ai/dsh-prompt-templates'] = ['./packages/prompt-templates/src/index.ts']
stagedPaths['@deepseek-ai/dsh-prompt-templates/types'] = ['./packages/prompt-templates/src/types.ts']
stagedPaths['@deepseek-ai/dsh-prompt-templates/remote'] = ['./packages/prompt-templates/lib/typert.remote-client.d.ts']
stagedPaths['@deepseek-ai/dsh-prompt-templates/typert'] = ['./packages/prompt-templates/lib/typert.host.d.ts']
// The analyzer recognizes Remote decorators, the TypertRemoteService
// heritage, and Session boundary types only on declarations owned by a
// registered workspace package, so the protocol and session packages are
// staged as registered copies and their specifiers resolve to the copies.
// Every other specifier keeps resolving to the checkout sources.
stagedPaths['@deepseek-ai/dsh-typert-protocol'] = ['./packages/typert/protocol/src/index.ts']
stagedPaths['@deepseek-ai/dsh-typert-protocol/types'] = ['./packages/typert/protocol/src/types.ts']
stagedPaths['@deepseek-ai/dsh-typert-protocol/remote-info'] = ['./packages/typert/protocol/src/remote-info.ts']
stagedPaths['@deepseek-ai/dsh-session'] = ['./packages/core/session/src/index.ts']
stagedPaths['@deepseek-ai/dsh-session/types'] = ['./packages/core/session/src/types.ts']
stagedPaths['@deepseek-ai/dsh-session/fork'] = ['./packages/core/session/src/fork.ts']
stagedPaths['@deepseek-ai/dsh-session/surface'] = ['./packages/core/session/src/surface.ts']
stagedPaths['@deepseek-ai/dsh-session/chunk-rows'] = ['./packages/core/session/src/chunk-rows.ts']
stagedPaths['@deepseek-ai/dsh-brand'] = ['./packages/util/brand/src/index.ts']

rmSync(staging, { recursive: true, force: true })
mkdirSync(stagedPackage, { recursive: true })
cpSync(join(repoRoot, 'package.json'), join(stagedPackage, 'package.json'))
cpSync(join(repoRoot, 'src'), join(stagedPackage, 'src'), { recursive: true })
for (const relative of ['packages/typert/protocol', 'packages/core/session', 'packages/util/brand']) {
  const staged = join(staging, relative)
  mkdirSync(staged, { recursive: true })
  cpSync(join(checkout, relative, 'package.json'), join(staged, 'package.json'))
  cpSync(join(checkout, relative, 'tsconfig.json'), join(staged, 'tsconfig.json'))
  cpSync(join(checkout, relative, 'src'), join(staged, 'src'), { recursive: true })
}
writeFileSync(join(staging, 'tsconfig.base.json'), `${JSON.stringify({
  compilerOptions: { ...checkoutOptions, paths: stagedPaths },
}, null, 2)}\n`)
writeFileSync(join(staging, 'tsconfig.host.json'), `${JSON.stringify({
  extends: './tsconfig.base.json',
  compilerOptions: { noEmit: true, rewriteRelativeImportExtensions: false },
  references: [
    { path: './packages/prompt-templates/tsconfig.host.json' },
    { path: './packages/typert/protocol/tsconfig.json' },
    { path: './packages/core/session/tsconfig.json' },
    { path: './packages/util/brand/tsconfig.json' },
  ],
}, null, 2)}\n`)
writeFileSync(join(stagedPackage, 'tsconfig.host.json'), `${JSON.stringify({
  extends: '../../tsconfig.base.json',
  compilerOptions: { rootDir: 'src', outDir: 'lib/types' },
  files: ['src/index.ts', 'src/discovery.ts', 'src/types.ts'],
}, null, 2)}\n`)

let artifacts
try {
  artifacts = new WorkspaceTypertGenerator(staging, { checkDiagnostics: false, rejectBuildOutputs: true })
    .generateContributors(['host'])
} catch (error) {
  fail(error instanceof Error ? `${error.name}: ${error.message}` : String(error))
}
const own = artifacts.filter(artifact => artifact.package === '@deepseek-ai/dsh-prompt-templates')
if (own.length !== 1) fail(`expected one Host artifact for @deepseek-ai/dsh-prompt-templates, got ${own.length}`)
const remote = own[0].remote
if (remote === undefined || !remote.js.includes("'promptTemplates/list'")) {
  fail("generated Remote client does not expose 'promptTemplates/list'")
}
writePackageArtifacts(repoRoot, own)
console.log('generate-typert: wrote lib/typert.host.js, lib/typert.host.d.ts, lib/typert.remote-client.js, lib/typert.remote-client.d.ts, lib/typert.remote-client.d.ts.map')
console.log("generate-typert: Remote client exposes 'promptTemplates/list'")
