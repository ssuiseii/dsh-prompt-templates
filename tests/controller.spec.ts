/** Prompt-template listing through a composed Host context with a real Session store. */
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import SessionStore from '@deepseek-ai/dsh-session'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { remoteMethods } from '@deepseek-ai/dsh-typert-protocol'
import TypertRegistry from '@deepseek-ai/dsh-typert-registry'
import { afterEach, expect, it } from 'vitest'
import PromptTemplatesController, { type Config } from '../src/index.ts'

const roots: Context[] = []
const tempDirs: string[] = []
const savedDshHome = process.env.DSH_HOME

afterEach(async () => {
  await Promise.all(roots.splice(0).map(root => root.fiber.dispose()))
  await Promise.all(tempDirs.splice(0).map(dir => rm(dir, { recursive: true, force: true })))
  if (savedDshHome === undefined) delete process.env.DSH_HOME
  else process.env.DSH_HOME = savedDshHome
})

const never = new AbortController().signal

interface Fixture {
  readonly ctx: Context
  readonly home: string
  readonly project: string
}

async function fixture(config: Partial<Config> = {}): Promise<Fixture> {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-prompt-templates-'))
  tempDirs.push(dir)
  const home = join(dir, 'home')
  const project = join(dir, 'project')
  await mkdir(join(home, 'prompts'), { recursive: true })
  await mkdir(join(project, '.git'), { recursive: true })
  await mkdir(join(project, '.dsh', 'prompts'), { recursive: true })
  await writeFile(join(home, 'prompts', 'review.md'), 'User review of [target].')
  await writeFile(join(home, 'prompts', 'summarize.md'), '---\ndescription: Summarize text\n---\nSummarize [text].')
  await writeFile(join(project, '.dsh', 'prompts', 'review.md'), 'Project review of [target] against [base].')
  const ctx = new Context()
  roots.push(ctx)
  await ctx.plugin(TypertRegistry)
  await ctx.plugin(SessionStore)
  await ctx.plugin(PromptTemplatesController, { dshHome: home, maxFilesPerRoot: 200, maxFileBytes: 262_144, ...config })
  return { ctx, home, project }
}

it('lists project and user templates for a Session, project shadowing user by name', async () => {
  const { ctx, home, project } = await fixture()
  const nested = join(project, 'packages', 'app')
  await mkdir(nested, { recursive: true })
  ctx.sessions.create(SessionId('main'), { meta: { cwd: nested } })
  const catalog = await ctx.promptTemplates.list({ sessionId: SessionId('main') }, never)
  expect(catalog.diagnostics).toEqual([])
  expect(catalog.templates).toEqual([
    {
      name: 'review', description: '', body: 'Project review of [target] against [base].',
      placeholders: ['target', 'base'], source: 'project', path: join(project, '.dsh', 'prompts', 'review.md'),
    },
    {
      name: 'summarize', description: 'Summarize text', body: 'Summarize [text].',
      placeholders: ['text'], source: 'user', path: join(home, 'prompts', 'summarize.md'),
    },
  ])
})

it('serves user templates only for a Session without a working directory', async () => {
  const { ctx } = await fixture()
  ctx.sessions.create(SessionId('bare'))
  const catalog = await ctx.promptTemplates.list({ sessionId: SessionId('bare') }, never)
  expect(catalog.diagnostics).toEqual([])
  expect(catalog.templates.map(template => [template.name, template.source])).toEqual([
    ['review', 'user'], ['summarize', 'user'],
  ])
})

it('rejects an unknown Session with an actionable RemoteError', async () => {
  const { ctx } = await fixture()
  await expect(ctx.promptTemplates.list({ sessionId: SessionId('gone') }, never)).rejects.toMatchObject({
    code: 'promptTemplates/session-not-found',
    message: 'No live Session "gone" is available; open the Session, then list its prompt templates again',
    details: { reason: 'session-not-found' },
  })
})

it('propagates Client cancellation instead of listing', async () => {
  const { ctx, project } = await fixture()
  ctx.sessions.create(SessionId('main'), { meta: { cwd: project } })
  const controller = new AbortController()
  controller.abort(new Error('client left'))
  await expect(ctx.promptTemplates.list({ sessionId: SessionId('main') }, controller.signal)).rejects.toThrow('client left')
})

it('applies the configured per-root cap and reports it as a diagnostic', async () => {
  const { ctx, project } = await fixture({ maxFilesPerRoot: 1 })
  ctx.sessions.create(SessionId('main'), { meta: { cwd: project } })
  const catalog = await ctx.promptTemplates.list({ sessionId: SessionId('main') }, never)
  expect(catalog.templates.map(template => template.name)).toEqual(['review'])
  expect(catalog.diagnostics).toHaveLength(1)
  expect(catalog.diagnostics[0]?.message).toContain('over the limit of 1 files per root')
})

it('reads the user root from $DSH_HOME when no home is configured', async () => {
  const { home, project } = await fixture()
  process.env.DSH_HOME = home
  const ctx = new Context()
  roots.push(ctx)
  await ctx.plugin(TypertRegistry)
  await ctx.plugin(SessionStore)
  await ctx.plugin(PromptTemplatesController, { maxFilesPerRoot: 200, maxFileBytes: 262_144 })
  ctx.sessions.create(SessionId('main'), { meta: { cwd: project } })
  const catalog = await ctx.promptTemplates.list({ sessionId: SessionId('main') }, never)
  expect(catalog.templates.map(template => template.name)).toEqual(['review', 'summarize'])
})

it('names the Session each listing touches, so access is decided per Session', async () => {
  const { ctx } = await fixture()
  const readers = new Map(remoteMethods(ctx.promptTemplates).map(marker => [marker.method, marker.resources]))
  expect(readers.get('list')?.['session']?.({ sessionId: SessionId('main') })).toBe('main')
})

it('defaults and validates its configuration through the schema', () => {
  expect(PromptTemplatesController.Config({})).toEqual({ maxFilesPerRoot: 200, maxFileBytes: 262_144 })
  expect(() => PromptTemplatesController.Config({ maxFilesPerRoot: 0 })).toThrow()
  expect(() => PromptTemplatesController.Config({ maxFileBytes: 1.5 })).toThrow()
})
