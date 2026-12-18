/**
 * Plugin wiring: the launcher gate on the "Use template" contribution,
 * catalog warming and invalidation, and disposal of the contribution,
 * both slot entries, and the Remote mount.
 */
import { Context, Service } from '@deepseek-ai/cordis'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { CommandContribution } from '@deepseek-ai/dsh-client-ui-commands/client'
import { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import type { PromptTemplateCatalog } from '@deepseek-ai/dsh-prompt-templates/types'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { TypertRemoteContribution } from '@deepseek-ai/dsh-typert-protocol'
import { expect, it, vi } from 'vitest'
import { inject, mountPromptTemplates } from '../src/client/mount.ts'
import { PlaceholderNavigator } from '../src/client/PlaceholderNavigator.tsx'
import { TemplateCard } from '../src/client/TemplateCard.tsx'

const REMOTE: TypertRemoteContribution = { package: '@deepseek-ai/dsh-prompt-templates', descriptors: [] }
const sessionId = 's1' as SessionId

const CATALOG: PromptTemplateCatalog = {
  templates: [{
    name: 'review', description: 'Review a change', body: 'Review [target]',
    placeholders: ['target'], source: 'project', path: '/repo/.dsh/prompts/review.md',
  }],
  diagnostics: [],
}

async function fixture(options: { failSlots?: boolean } = {}) {
  const ctx = new Context()
  const unmount = vi.fn(async () => {})
  const remoteListeners = new Map<string, () => void>()
  class Remote extends Service {
    constructor() { super(ctx, 'remote') }
    async $mount(contribution: TypertRemoteContribution) {
      expect(contribution).toBe(REMOTE)
      return unmount
    }
    $on(event: string, listener: () => void): void { remoteListeners.set(event, listener) }
  }
  new Remote()
  const list = vi.fn(async () => ({ ok: true as const, value: CATALOG }))
  ctx.provide('remote.promptTemplates', { list })

  // One retained Session scope with a controllable launcher snapshot.
  const actx = new Context()
  const focus = vi.fn()
  const notify = vi.fn()
  const inputState = createSnapshotStore({
    draft: '', attachmentIds: [], draftRev: 0, phase: 'idle', occurrences: [], queue: [], submitting: false, notices: [],
  })
  actx.provide('conversation', { input: { for: () => ({ state: inputState, focus, notify }) } })
  const launcher = createSnapshotStore<string | null>('command')
  const menu = createSnapshotStore({ open: false })
  let sessionOfThrows = false
  ctx.provide('inputTriggers', {
    sessionOf: (scope: Context) => {
      if (sessionOfThrows || scope !== actx) throw new Error('unretained scope')
      return { launcher, menu }
    },
  })
  ctx.provide('sessions', {
    scope: (id: SessionId) => id === sessionId ? actx : undefined,
    binding: (id: SessionId) => id === sessionId ? {} : undefined,
    using: async (id: SessionId, _opts: unknown, fn: (reference: unknown) => Promise<unknown>) => {
      void id
      return fn({ binding: { session: { getSnapshot: () => ({ openState: 'open' }) } } })
    },
  })
  const contributions: CommandContribution[] = []
  ctx.provide('commandUi', {
    register: (contribution: CommandContribution) => {
      contributions.push(contribution)
      return () => {
        const at = contributions.indexOf(contribution)
        if (at >= 0) contributions.splice(at, 1)
      }
    },
  })
  ctx.provide('conversation', { input: { for: () => ({ state: inputState, focus, notify }) } })
  ctx.provide('locale', new LocaleRuntime(ctx))
  await ctx.plugin(SlotRegistry)
  ctx.slots.register({ name: 'root', children: {
    'conversation.input.overlay': { kind: 'list', scope: 'session' },
    'conversation.input.dock': { kind: 'list', scope: 'session' },
  } } as never, () => null)
  if (options.failSlots === true) {
    vi.spyOn(ctx.slots, 'inject').mockImplementationOnce(() => { throw new Error('slot failed') })
  }
  const entry = (slot: 'conversation.input.overlay' | 'conversation.input.dock', component: unknown) =>
    ctx.slots.entries(slot).find(candidate => candidate.component === component)
  return {
    ctx, unmount, list, launcher, menu, contributions, entry, remoteListeners, focus, notify,
    setSessionOfThrows: (value: boolean) => { sessionOfThrows = value },
  }
}

const session = { sessionId } as never

it('registers the contribution and both slot entries', async () => {
  expect(inject).toEqual(['remote', 'slots', 'locale'])
  const b = await fixture()
  try {
    await b.ctx.plugin({ inject: [...inject], apply: ctx => mountPromptTemplates(ctx, REMOTE) })
    expect(b.contributions).toHaveLength(1)
    expect(b.contributions[0]?.name).toBe('template')
    expect(b.entry('conversation.input.overlay', TemplateCard))
      .toMatchObject({ options: { id: 'prompt-templates-card', order: 4 }, locale: 'prompt-templates' })
    expect(b.entry('conversation.input.dock', PlaceholderNavigator))
      .toMatchObject({ options: { id: 'prompt-templates-placeholders', order: 30 }, locale: 'prompt-templates' })
  } finally {
    await b.ctx.fiber.dispose()
  }
})

it('gates the row to the programmatic command launcher', async () => {
  const b = await fixture()
  try {
    await b.ctx.plugin({ inject: [...inject], apply: ctx => mountPromptTemplates(ctx, REMOTE) })
    const contribution = b.contributions[0] as CommandContribution
    b.launcher.set('command')
    expect(contribution.available(session)).toBe(true)
    b.launcher.set(null)
    expect(contribution.available(session)).toBe(false)
    b.launcher.set('reference')
    expect(contribution.available(session)).toBe(false)
    // An unresolvable Session and a throwing sessionOf both hide the row.
    expect(contribution.available({ sessionId: 'missing' } as never)).toBe(false)
    b.launcher.set('command')
    b.setSessionOfThrows(true)
    expect(contribution.available(session)).toBe(false)
  } finally {
    await b.ctx.fiber.dispose()
  }
})

it('keeps the row when the launcher flag clears before candidates settle', async () => {
  const b = await fixture()
  try {
    await b.ctx.plugin({ inject: [...inject], apply: ctx => mountPromptTemplates(ctx, REMOTE) })
    // The slot inject runs when the composer renders, before any menu opens;
    // that is what arms the launcher latch.
    const cardEntry = b.entry('conversation.input.overlay', TemplateCard)
    const actions = { openCard: vi.fn(), closeCard: vi.fn(), setActive: vi.fn(), clearActive: vi.fn() }
    ;(cardEntry?.inject as (id: SessionId, bound: unknown) => unknown)(sessionId, actions)
    const contribution = b.contributions[0] as CommandContribution

    // Launcher opens the menu, then the first draft track clears the flag
    // while candidate building still awaits the Host catalog.
    b.launcher.set('command')
    b.menu.set({ open: true })
    b.launcher.set(null)
    expect(contribution.available(session)).toBe(true)

    // Closing the menu retires the latch; a typed menu never reopens it.
    b.menu.set({ open: false })
    expect(contribution.available(session)).toBe(false)
    b.menu.set({ open: true })
    expect(contribution.available(session)).toBe(false)

    // Opening seeds the menu groups through a still-closed snapshot after
    // the launcher is set; that intermediate state must not retire the latch.
    b.menu.set({ open: false })
    b.launcher.set('command')
    b.menu.set({ open: false })
    b.menu.set({ open: true })
    b.launcher.set(null)
    expect(contribution.available(session)).toBe(true)
  } finally {
    await b.ctx.fiber.dispose()
  }
})

it('run opens the card through captured actions and warms the catalog', async () => {
  const b = await fixture()
  try {
    await b.ctx.plugin({ inject: [...inject], apply: ctx => mountPromptTemplates(ctx, REMOTE) })
    const cardEntry = b.entry('conversation.input.overlay', TemplateCard)
    const openCard = vi.fn()
    const actions = { openCard, closeCard: vi.fn(), setActive: vi.fn(), clearActive: vi.fn() }
    const face = (cardEntry?.inject as (id: SessionId, bound: unknown) => {
      hooks: { catalog: { getSnapshot: () => unknown } }
    })(sessionId, actions)
    await vi.waitFor(() => { expect(face.hooks.catalog.getSnapshot()).toEqual({ status: 'ready', catalog: CATALOG }) })
    expect(b.list).toHaveBeenCalledWith({ sessionId }, expect.any(AbortSignal))

    const contribution = b.contributions[0] as CommandContribution
    if (contribution.ui.kind !== 'action') throw new Error('expected an action contribution')
    contribution.ui.run(session)
    expect(openCard).toHaveBeenCalledTimes(1)
  } finally {
    await b.ctx.fiber.dispose()
  }
})

it('refetches the catalog on plugin-manager changes and connection resets', async () => {
  const b = await fixture()
  try {
    await b.ctx.plugin({ inject: [...inject], apply: ctx => mountPromptTemplates(ctx, REMOTE) })
    const cardEntry = b.entry('conversation.input.overlay', TemplateCard)
    const actions = { openCard: vi.fn(), closeCard: vi.fn(), setActive: vi.fn(), clearActive: vi.fn() }
    const face = (cardEntry?.inject as (id: SessionId, bound: unknown) => {
      hooks: { catalog: { getSnapshot: () => { status: string } } }
    })(sessionId, actions)
    await vi.waitFor(() => { expect(face.hooks.catalog.getSnapshot().status).toBe('ready') })
    expect(b.list).toHaveBeenCalledTimes(1)

    b.remoteListeners.get('plugin-manager/changed')?.()
    await vi.waitFor(() => { expect(b.list).toHaveBeenCalledTimes(2) })
    await vi.waitFor(() => { expect(face.hooks.catalog.getSnapshot().status).toBe('ready') })

    b.ctx.emit('connection/reset' as never)
    await vi.waitFor(() => { expect(b.list).toHaveBeenCalledTimes(3) })
  } finally {
    await b.ctx.fiber.dispose()
  }
})

it('disposal removes the contribution, the slot entries, and the Remote mount', async () => {
  const b = await fixture()
  const fiber = await b.ctx.plugin({ inject: [...inject], apply: ctx => mountPromptTemplates(ctx, REMOTE) })
  expect(b.contributions).toHaveLength(1)
  await fiber.dispose()
  expect(b.contributions).toHaveLength(0)
  expect(b.entry('conversation.input.overlay', TemplateCard)).toBeUndefined()
  expect(b.entry('conversation.input.dock', PlaceholderNavigator)).toBeUndefined()
  expect(b.unmount).toHaveBeenCalledTimes(1)
  await b.ctx.fiber.dispose()
})

it('withdraws the Remote when UI registration fails', async () => {
  const b = await fixture({ failSlots: true })
  await expect(b.ctx.plugin({ inject: [...inject], apply: ctx => mountPromptTemplates(ctx, REMOTE) }))
    .rejects.toThrow('slot failed')
  expect(b.unmount).toHaveBeenCalledTimes(1)
  await b.ctx.fiber.dispose()
})
