/**
 * The prompt-templates package as an operator composes it: the row its patch
 * declares, booted through the real Loader with the real Typert registry and
 * Session store over temporary prompt folders. Only the module resolution
 * table and the temporary filesystem stand in for the installed profile;
 * template discovery, shadowing, and diagnostics run for real. The browser
 * half ships as the package's Client bundle and is covered by the Client
 * suites; the patch carries the single Host row.
 */
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import Include, { parseEntryYaml, type PatchOptions } from '@deepseek-ai/cordis-plugin-include'
import Loader from '@deepseek-ai/cordis-plugin-loader'
import LlmRuntime from '@deepseek-ai/dsh-llm'
import SessionStore from '@deepseek-ai/dsh-session'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { remoteMethods } from '@deepseek-ai/dsh-typert-protocol'
import TypertRegistry from '@deepseek-ai/dsh-typert-registry'
import PromptTemplatesController from '@deepseek-ai/dsh-prompt-templates'
import type { PromptTemplateCatalog, PromptTemplatesListRequest } from '@deepseek-ai/dsh-prompt-templates/types'

const PATCH = fileURLToPath(new URL('../cordis.patch.yml', import.meta.url))

let root: string | undefined
let context: Context | undefined

afterEach(async () => {
  await context?.fiber.dispose()
  context = undefined
  if (root !== undefined) await rm(root, { recursive: true, force: true })
  root = undefined
})

describe('prompt-templates package through a real Loader composition', () => {
  it('inserts the single Host service row', async () => {
    const rows = (parseEntryYaml(await readFile(PATCH, 'utf8')) as PatchOptions[])
      .flatMap(patch => patch.insert ?? [])
    expect(rows).toEqual([
      { id: 'prompt-templates', name: '@deepseek-ai/dsh-prompt-templates' },
    ])
  })

  it('lists project and user templates through the Remote dispatch, project shadowing user', async () => {
    root = await mkdtemp(join(tmpdir(), 'dsh-prompt-templates-'))
    const home = join(root, 'home')
    const project = join(root, 'project')
    await mkdir(join(home, 'prompts'), { recursive: true })
    await mkdir(join(project, '.git'), { recursive: true })
    await mkdir(join(project, '.dsh', 'prompts'), { recursive: true })
    await writeFile(join(home, 'prompts', 'user-template.md'), [
      '---',
      'description: User template',
      '---',
      'Summarize [topic] for [audience].',
      '',
    ].join('\n'))
    await writeFile(join(home, 'prompts', 'audit.md'), 'User audit of [target].\n')
    await writeFile(join(project, '.dsh', 'prompts', 'audit.md'), [
      '---',
      'name: audit',
      'description: Project audit',
      '---',
      'Project audit of [target] on [chain] within [scope]. See the [guide](https://example.invalid/guide).',
      '',
    ].join('\n'))
    await writeFile(join(project, '.dsh', 'prompts', 'broken.md'), '---\nname: broken\nBody without a closing frontmatter line.\n')

    const rows = (parseEntryYaml(await readFile(PATCH, 'utf8')) as PatchOptions[])
      .flatMap(patch => patch.insert ?? [])
    const configPath = join(root, 'cordis.yml')
    await writeFile(configPath, [
      "- name: '@deepseek-ai/dsh-typert-registry'",
      "- name: '@deepseek-ai/dsh-session'",
      "- name: '@deepseek-ai/dsh-llm'",
      ...rows.flatMap(row => [
        `- id: ${JSON.stringify(row.id)}`,
        `  name: ${JSON.stringify(row.name)}`,
        ...(row.id === 'prompt-templates'
          ? ['  config:', `    dshHome: ${JSON.stringify(home)}`]
          : []),
      ]),
      '',
    ].join('\n'))

    context = new Context()
    context.baseUrl = pathToFileURL(root).href + '/'
    await context.plugin(Loader)
    context.loader.builtins.include = Include
    const modules = new Map<string, unknown>([
      ['@deepseek-ai/dsh-typert-registry', TypertRegistry],
      ['@deepseek-ai/dsh-session', SessionStore],
      ['@deepseek-ai/dsh-llm', LlmRuntime],
      ['@deepseek-ai/dsh-prompt-templates', PromptTemplatesController],
    ])
    context.loader.internal = {
      version: 'v2',
      async import(specifier: string) {
        if (!modules.has(specifier)) throw new Error(`unexpected Loader import: ${specifier}`)
        return modules.get(specifier)
      },
    } as never
    await context.loader.create({
      name: 'cordis:include',
      config: { path: pathToFileURL(configPath).href },
    })
    await context.loader.await()

    const entries = [...context.loader.entries()]
    expect(entries.filter(entry => entry.fiber === undefined && !entry.disabled)).toEqual([])
    expect(entries.map(entry => entry.options.id)).toEqual(expect.arrayContaining(['prompt-templates']))
    expect(entries.find(entry => entry.options.id === 'prompt-templates')?.fiber).toBeDefined()

    expect(context.get('typert')).toBeDefined()
    const service = context.promptTemplates
    expect(service).toBeDefined()
    expect(service.typertRemote.namespace).toBe('promptTemplates')
    const marker = remoteMethods(service).find(candidate => (candidate.exportName ?? candidate.method) === 'list')
    expect(marker).toBeDefined()
    expect(marker?.resources?.['session']?.({ sessionId: SessionId('bundle-main') })).toBe('bundle-main')
    const enhanceMarker = remoteMethods(service).find(candidate => (candidate.exportName ?? candidate.method) === 'enhance')
    expect(enhanceMarker).toBeDefined()
    expect(enhanceMarker?.resources?.['session']?.({
      sessionId: SessionId('bundle-main'), draft: 'x', mode: 'rapikan', includeContext: false,
    })).toBe('bundle-main')

    context.sessions.create(SessionId('bundle-main'), { meta: { cwd: project } })
    const list = Reflect.get(service, marker?.method ?? '') as
      (request: PromptTemplatesListRequest, signal: AbortSignal) => Promise<PromptTemplateCatalog>
    const catalog = await list.call(service, { sessionId: SessionId('bundle-main') }, new AbortController().signal)

    expect(catalog.templates).toEqual([
      {
        name: 'audit',
        description: 'Project audit',
        body: 'Project audit of [target] on [chain] within [scope]. See the [guide](https://example.invalid/guide).',
        placeholders: ['target', 'chain', 'scope'],
        source: 'project',
        path: join(project, '.dsh', 'prompts', 'audit.md'),
      },
      {
        name: 'user-template',
        description: 'User template',
        body: 'Summarize [topic] for [audience].',
        placeholders: ['topic', 'audience'],
        source: 'user',
        path: join(home, 'prompts', 'user-template.md'),
      },
    ])
    expect(catalog.diagnostics).toHaveLength(1)
    expect(catalog.diagnostics[0]?.path).toBe(join(project, '.dsh', 'prompts', 'broken.md'))
    expect(catalog.diagnostics[0]?.message).toContain('frontmatter block is not closed')
  })
})
