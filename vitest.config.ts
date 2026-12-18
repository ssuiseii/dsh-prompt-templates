/**
 * Source-plane test wiring, mirroring the DeepSeek Harness workspace
 * test configuration: @deepseek-ai/* specifiers resolve to checkout
 * sources, standard decorators are lowered before Vite parses a source
 * file, and the generated `./remote` contribution resolves to the built
 * artifact when present and to a stand-in otherwise. Client component
 * suites select jsdom with a per-file `@vitest-environment` pragma.
 *
 * The alias table is generated from tsconfig.base.json paths. Explicit
 * aliases are used instead of a tsconfig-paths plugin because checkout
 * sources live outside this repository's root, where plugin scope
 * checks skip them.
 */
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { defineConfig } from 'vitest/config'

const decoratorSyntax = /^\s*@[A-Za-z_$][\w$]*/m

/** Transform standard TypeScript decorators before Vite's default parser sees source files. */
function standardDecoratorPlugin() {
  return {
    name: 'dsh-standard-decorators',
    enforce: 'pre' as const,
    transform(code: string, id: string) {
      const file = id.split('?', 1)[0]!
      if (!/\.[cm]?tsx?$/.test(file) || !decoratorSyntax.test(code)) return
      const result = ts.transpileModule(code, {
        fileName: file,
        compilerOptions: {
          target: ts.ScriptTarget.ES2024,
          module: ts.ModuleKind.ESNext,
          jsx: file.endsWith('x') ? ts.JsxEmit.ReactJSX : undefined,
          sourceMap: true,
        },
      })
      return {
        code: result.outputText.replace(/\n?\/\/# sourceMappingURL=.*$/u, '\n'),
        map: result.sourceMapText,
      }
    },
  }
}

const root = dirname(fileURLToPath(import.meta.url))

/** Resolve one tsconfig paths target to the file Vite should load. */
function targetFile(target: string): string {
  const absolute = resolve(root, target)
  if (/\.[cm]?[tj]sx?$/.test(absolute)) return absolute
  for (const index of ['index.ts', 'index.tsx', 'index.js', 'index.mjs']) {
    const candidate = join(absolute, index)
    if (existsSync(candidate)) return candidate
  }
  return absolute
}

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const base = JSON.parse(readFileSync(join(root, 'tsconfig.base.json'), 'utf8')) as {
  compilerOptions: { paths: Record<string, string[]> }
}
const pathAliases = Object.entries(base.compilerOptions.paths)
  .sort(([left], [right]) => right.length - left.length)
  .map(([specifier, targets]) => {
    const target = targets[0]!
    if (specifier.endsWith('/*')) {
      return {
        find: new RegExp(`^${escapeRegExp(specifier.slice(0, -2))}/(.*)$`),
        replacement: `${resolve(root, target.replace(/\/\*$/, ''))}/$1`,
      }
    }
    return { find: new RegExp(`^${escapeRegExp(specifier)}$`), replacement: targetFile(target) }
  })

// Checkout sources resolve bare dependencies from the checkout's own
// node_modules. React must stay a single instance across the checkout
// sources and this repository's test renderer. Aliasing the React
// specifiers alone is not enough: CommonJS dependencies such as
// use-sync-external-store require React themselves, and that require
// resolves relative to the dependency's own location. Every
// React-adjacent package therefore resolves to this repository's copy,
// so its internal requires land on the same React instance.
const singletonPackages = [
  'react',
  'react-dom',
  'use-sync-external-store',
  'zustand',
  '@tanstack/react-virtual',
  '@testing-library/react',
]
const requireFromRoot = createRequire(import.meta.url)
function singletonDepsPlugin() {
  return {
    name: 'dsh-singleton-deps',
    enforce: 'pre' as const,
    resolveId(source: string) {
      if (!singletonPackages.some(name => source === name || source.startsWith(`${name}/`))) return
      return requireFromRoot.resolve(source)
    },
  }
}

const remoteBuild = join(root, 'lib', 'typert.remote-client.js')
const remoteAlias = {
  find: /^@deepseek-ai\/dsh-prompt-templates\/remote$/,
  replacement: existsSync(remoteBuild) ? remoteBuild : join(root, 'tests', 'generated-remote-stub.ts'),
}

// Node lists the positive spelling in allowedNodeEnvironmentFlags for this negatable flag.
const vitestExecArgv = process.allowedNodeEnvironmentFlags.has('--webstorage') ? ['--no-webstorage'] : []

export default defineConfig({
  plugins: [singletonDepsPlugin(), standardDecoratorPlugin()],
  resolve: { alias: [remoteAlias, ...pathAliases], dedupe: ['react', 'react-dom'] },
  test: {
    pool: 'forks',
    execArgv: vitestExecArgv,
    setupFiles: ['./tests/setup.ts'],
    include: ['tests/**/*.spec.{ts,tsx}'],
  },
})
