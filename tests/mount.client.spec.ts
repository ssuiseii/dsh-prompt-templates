/**
 * Plugin wiring: the launcher gate on the "Use template" and "Enhance
 * prompt" contributions, catalog warming and invalidation, the enhance
 * run lifecycle (capture, settle, cancel-and-restart, retry), and
 * disposal of the contributions, the slot entries, and the Remote mount.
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
import { EnhanceCard, EnhanceRestoreDock } from '../src/client/EnhanceCard.tsx'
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

const ENHANCED = { enhanced: 'Make it better, please.', changes: ['Capitalized the first word'], addedPlaceholders: [] }

function makeActions() {
  return {
    openCard: vi.fn(), closeCard: vi.fn(), setActive: vi.fn(), clearActive: vi.fn(),
    startEnhance: vi.fn(), setEnhanceResult: vi.fn(), setEnhanceError: vi.fn(),
    setEnhanceMode: vi.fn(), setIncludeContext: vi.fn(), discardEnhance: vi.fn(),
    markApplied: vi.fn(), clearApplied: vi.fn(),
  }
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
  const enhance = vi.fn(async () => ({ ok: true as const, value: ENHANCED }))
  const promptTemplates: { list: typeof list; enhance?: typeof enhance } = { list, enhance }
  ctx.provide('remote.promptTemplates', promptTemplates)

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
  const setDraft = (draft: string, draftRev = 0, occurrences: unknown[] = []) => {
    inputState.set({
      draft, attachmentIds: [], draftRev, phase: 'idle', occurrences, queue: [], submitting: false, notices: [],
    } as never)
  }
  return {
    ctx, unmount, list, enhance, promptTemplates, launcher, menu, contributions, entry, remoteListeners,
    focus, notify, inputState, setDraft,
    setSessionOfThrows: (value: boolean) => { sessionOfThrows = value },
  }
}

const session = { sessionId } as never

function contributionNamed(b: Awaited<ReturnType<typeof fixture>>, name: string): CommandContribution {
  const found = b.contributions.find(candidate => candidate.name === name)
  if (found === undefined) throw new Error(`expected a ${name} contribution`)
  return found
}

function runAction(contribution: CommandContribution): void {
  if (contribution.ui.kind !== 'action') throw new Error('expected an action contribution')
  contribution.ui.run(session)
}

it('registers both contributions and all slot entries', async () => {
  expect(inject).toEqual(['remote', 'slots', 'locale'])
  const b = await fixture()
  try {
    await b.ctx.plugin({ inject: [...inject], apply: ctx => mountPromptTemplates(ctx, REMOTE) })
    expect(b.contributions.map(candidate => candidate.name)).toEqual(['template', 'enhance'])
    expect(typeof contributionNamed(b, 'enhance').label?.()).toBe('string')
    expect(typeof contributionNamed(b, 'enhance').description?.()).toBe('string')
    expect(b.entry('conversation.input.overlay', TemplateCard))
      .toMatchObject({ options: { id: 'prompt-templates-card', order: 4 }, locale: 'prompt-templates' })
    expect(b.entry('conversation.input.overlay', EnhanceCard))
      .toMatchObject({ options: { id: 'prompt-templates-enhance', order: 5 }, locale: 'prompt-templates' })
    expect(b.entry('conversation.input.dock', PlaceholderNavigator))
      .toMatchObject({ options: { id: 'prompt-templates-placeholders', order: 30 }, locale: 'prompt-templates' })
    expect(b.entry('conversation.input.dock', EnhanceRestoreDock))
      .toMatchObject({ options: { id: 'prompt-templates-enhance-restore', order: 31 }, locale: 'prompt-templates' })
  } finally {
    await b.ctx.fiber.dispose()
  }
})

it('gates both rows to the programmatic command launcher', async () => {
  const b = await fixture()
  try {
    await b.ctx.plugin({ inject: [...inject], apply: ctx => mountPromptTemplates(ctx, REMOTE) })
    const contribution = contributionNamed(b, 'template')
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

it('hides the enhance row on an empty draft and in a typed menu', async () => {
  const b = await fixture()
  try {
    await b.ctx.plugin({ inject: [...inject], apply: ctx => mountPromptTemplates(ctx, REMOTE) })
    const enhance = contributionNamed(b, 'enhance')
    b.launcher.set('command')
    expect(enhance.available(session)).toBe(false)
    b.setDraft('   ')
    expect(enhance.available(session)).toBe(false)
    b.setDraft('make it better')
    expect(enhance.available(session)).toBe(true)
    // A typed menu never shows the row, draft or not.
    b.launcher.set(null)
    b.menu.set({ open: true })
    expect(enhance.available(session)).toBe(false)
    expect(enhance.available({ sessionId: 'missing' } as never)).toBe(false)
  } finally {
    await b.ctx.fiber.dispose()
  }
})

it('keeps both rows when the launcher flag clears before candidates settle', async () => {
  const b = await fixture()
  try {
    await b.ctx.plugin({ inject: [...inject], apply: ctx => mountPromptTemplates(ctx, REMOTE) })
    // The slot inject runs when the composer renders, before any menu opens;
    // that is what arms the launcher latch.
    const cardEntry = b.entry('conversation.input.overlay', TemplateCard)
    ;(cardEntry?.inject as (id: SessionId, bound: unknown) => unknown)(sessionId, makeActions())
    const contribution = contributionNamed(b, 'template')
    const enhance = contributionNamed(b, 'enhance')
    b.setDraft('make it better')

    // Launcher opens the menu, then the first draft track clears the flag
    // while candidate building still awaits the Host catalog.
    b.launcher.set('command')
    b.menu.set({ open: true })
    b.launcher.set(null)
    expect(contribution.available(session)).toBe(true)
    expect(enhance.available(session)).toBe(true)

    // Closing the menu retires the latch; a typed menu never reopens it.
    b.menu.set({ open: false })
    expect(contribution.available(session)).toBe(false)
    expect(enhance.available(session)).toBe(false)
    b.menu.set({ open: true })
    expect(contribution.available(session)).toBe(false)
    expect(enhance.available(session)).toBe(false)

    // Opening seeds the menu groups through a still-closed snapshot after
    // the launcher is set; that intermediate state must not retire the latch.
    b.menu.set({ open: false })
    b.launcher.set('command')
    b.menu.set({ open: false })
    b.menu.set({ open: true })
    b.launcher.set(null)
    expect(contribution.available(session)).toBe(true)
    expect(enhance.available(session)).toBe(true)
  } finally {
    await b.ctx.fiber.dispose()
  }
})

it('run opens the card through captured actions and warms the catalog', async () => {
  const b = await fixture()
  try {
    await b.ctx.plugin({ inject: [...inject], apply: ctx => mountPromptTemplates(ctx, REMOTE) })
    const cardEntry = b.entry('conversation.input.overlay', TemplateCard)
    const actions = makeActions()
    const face = (cardEntry?.inject as (id: SessionId, bound: unknown) => {
      hooks: { catalog: { getSnapshot: () => unknown } }
    })(sessionId, actions)
    await vi.waitFor(() => { expect(face.hooks.catalog.getSnapshot()).toEqual({ status: 'ready', catalog: CATALOG }) })
    expect(b.list).toHaveBeenCalledWith({ sessionId }, expect.any(AbortSignal))

    runAction(contributionNamed(b, 'template'))
    expect(actions.openCard).toHaveBeenCalledTimes(1)
  } finally {
    await b.ctx.fiber.dispose()
  }
})

it('enhance run captures the draft and settles the preview', async () => {
  const b = await fixture()
  try {
    await b.ctx.plugin({ inject: [...inject], apply: ctx => mountPromptTemplates(ctx, REMOTE) })
    const actions = makeActions()
    const enhanceEntry = b.entry('conversation.input.overlay', EnhanceCard)
    ;(enhanceEntry?.inject as (id: SessionId, bound: unknown) => unknown)(sessionId, actions)
    b.setDraft('make it better', 3)

    runAction(contributionNamed(b, 'enhance'))
    expect(actions.startEnhance).toHaveBeenCalledWith({
      original: 'make it better', draftRev: 3, hasReferences: false, mode: 'rapikan', includeContext: false,
    })
    expect(b.enhance).toHaveBeenCalledWith(
      { sessionId, draft: 'make it better', mode: 'rapikan', includeContext: false },
      expect.any(AbortSignal),
    )
    await vi.waitFor(() => { expect(actions.setEnhanceResult).toHaveBeenCalledWith(ENHANCED) })
    expect(actions.setEnhanceError).not.toHaveBeenCalled()
  } finally {
    await b.ctx.fiber.dispose()
  }
})

it('enhance run captures reference presence for the preview notice', async () => {
  const b = await fixture()
  try {
    await b.ctx.plugin({ inject: [...inject], apply: ctx => mountPromptTemplates(ctx, REMOTE) })
    const actions = makeActions()
    const enhanceEntry = b.entry('conversation.input.overlay', EnhanceCard)
    ;(enhanceEntry?.inject as (id: SessionId, bound: unknown) => unknown)(sessionId, actions)
    b.setDraft('@notes.md hi', 1, [{
      occurrenceId: 1, source: 'test', ref: '@notes.md', offset: 0, length: 9,
      label: '@notes.md', clipboardText: '@notes.md',
    }])

    runAction(contributionNamed(b, 'enhance'))
    expect(actions.startEnhance).toHaveBeenCalledWith(expect.objectContaining({ hasReferences: true }))
  } finally {
    await b.ctx.fiber.dispose()
  }
})

it('enhance run surfaces the Remote failure message', async () => {
  const b = await fixture()
  try {
    await b.ctx.plugin({ inject: [...inject], apply: ctx => mountPromptTemplates(ctx, REMOTE) })
    const actions = makeActions()
    const enhanceEntry = b.entry('conversation.input.overlay', EnhanceCard)
    ;(enhanceEntry?.inject as (id: SessionId, bound: unknown) => unknown)(sessionId, actions)
    b.enhance.mockResolvedValue({
      ok: false,
      error: { code: 'prompt-templates/no-route', message: 'No model route is configured for this session.' },
    } as never)
    b.setDraft('make it better', 0)

    runAction(contributionNamed(b, 'enhance'))
    await vi.waitFor(() => {
      expect(actions.setEnhanceError).toHaveBeenCalledWith('No model route is configured for this session.')
    })
    expect(actions.setEnhanceResult).not.toHaveBeenCalled()
  } finally {
    await b.ctx.fiber.dispose()
  }
})

it('enhance run settles as unavailable when the Remote method is missing', async () => {
  const b = await fixture()
  try {
    await b.ctx.plugin({ inject: [...inject], apply: ctx => mountPromptTemplates(ctx, REMOTE) })
    const actions = makeActions()
    const enhanceEntry = b.entry('conversation.input.overlay', EnhanceCard)
    ;(enhanceEntry?.inject as (id: SessionId, bound: unknown) => unknown)(sessionId, actions)
    delete b.promptTemplates.enhance
    b.setDraft('make it better', 0)

    runAction(contributionNamed(b, 'enhance'))
    expect(actions.startEnhance).toHaveBeenCalledTimes(1)
    expect(actions.setEnhanceError).toHaveBeenCalledWith(expect.any(String))
    expect(actions.setEnhanceResult).not.toHaveBeenCalled()
  } finally {
    await b.ctx.fiber.dispose()
  }
})

it('a second enhance run aborts and supersedes the first', async () => {
  const b = await fixture()
  try {
    await b.ctx.plugin({ inject: [...inject], apply: ctx => mountPromptTemplates(ctx, REMOTE) })
    const actions = makeActions()
    const enhanceEntry = b.entry('conversation.input.overlay', EnhanceCard)
    ;(enhanceEntry?.inject as (id: SessionId, bound: unknown) => unknown)(sessionId, actions)
    const pending: { resolve: (value: unknown) => void; signal: AbortSignal }[] = []
    b.enhance.mockImplementation((_request: unknown, signal: AbortSignal) =>
      new Promise((resolve) => { pending.push({ resolve, signal }) }) as never)
    b.setDraft('make it better', 0)
    const enhance = contributionNamed(b, 'enhance')

    runAction(enhance)
    runAction(enhance)
    expect(actions.startEnhance).toHaveBeenCalledTimes(2)
    expect(pending).toHaveLength(2)
    expect(pending[0]?.signal.aborted).toBe(true)
    expect(pending[1]?.signal.aborted).toBe(false)

    // The superseded run settles late and must not land.
    pending[0]?.resolve({ ok: true, value: { enhanced: 'stale', changes: [], addedPlaceholders: [] } })
    await Promise.resolve()
    expect(actions.setEnhanceResult).not.toHaveBeenCalled()

    pending[1]?.resolve({ ok: true, value: ENHANCED })
    await vi.waitFor(() => { expect(actions.setEnhanceResult).toHaveBeenCalledWith(ENHANCED) })
  } finally {
    await b.ctx.fiber.dispose()
  }
})

it('cancel through the card face aborts the run and discards', async () => {
  const b = await fixture()
  try {
    await b.ctx.plugin({ inject: [...inject], apply: ctx => mountPromptTemplates(ctx, REMOTE) })
    const actions = makeActions()
    const enhanceEntry = b.entry('conversation.input.overlay', EnhanceCard)
    const face = (enhanceEntry?.inject as (id: SessionId, bound: unknown) => {
      cancelEnhance: () => void
    })(sessionId, actions)
    const pending: { resolve: (value: unknown) => void; signal: AbortSignal }[] = []
    b.enhance.mockImplementation((_request: unknown, signal: AbortSignal) =>
      new Promise((resolve) => { pending.push({ resolve, signal }) }) as never)
    b.setDraft('make it better', 0)

    runAction(contributionNamed(b, 'enhance'))
    face.cancelEnhance()
    expect(pending[0]?.signal.aborted).toBe(true)
    expect(actions.discardEnhance).toHaveBeenCalledTimes(1)

    pending[0]?.resolve({ ok: true, value: ENHANCED })
    await Promise.resolve()
    expect(actions.setEnhanceResult).not.toHaveBeenCalled()
    expect(actions.setEnhanceError).not.toHaveBeenCalled()
  } finally {
    await b.ctx.fiber.dispose()
  }
})

it('enhance again re-runs against the original with the selected mode', async () => {
  const b = await fixture()
  try {
    await b.ctx.plugin({ inject: [...inject], apply: ctx => mountPromptTemplates(ctx, REMOTE) })
    const actions = makeActions()
    const enhanceEntry = b.entry('conversation.input.overlay', EnhanceCard)
    const face = (enhanceEntry?.inject as (id: SessionId, bound: unknown) => {
      setMode: (mode: string) => void
      setIncludeContext: (value: boolean) => void
      enhanceAgain: () => void
    })(sessionId, actions)
    const second = { enhanced: 'Make it better with detail.', changes: [], addedPlaceholders: ['target'] }
    b.enhance
      .mockResolvedValueOnce({ ok: true as const, value: ENHANCED })
      .mockResolvedValueOnce({ ok: true as const, value: second })
    b.setDraft('make it better', 0)

    runAction(contributionNamed(b, 'enhance'))
    await vi.waitFor(() => { expect(actions.setEnhanceResult).toHaveBeenCalledWith(ENHANCED) })

    face.setMode('detail')
    face.setIncludeContext(true)
    expect(actions.setEnhanceMode).toHaveBeenCalledWith('detail')
    expect(actions.setIncludeContext).toHaveBeenCalledWith(true)
    // Selection changes alone never run the Remote.
    expect(b.enhance).toHaveBeenCalledTimes(1)

    face.enhanceAgain()
    expect(b.enhance).toHaveBeenLastCalledWith(
      { sessionId, draft: 'make it better', mode: 'detail', includeContext: true },
      expect.any(AbortSignal),
    )
    await vi.waitFor(() => { expect(actions.setEnhanceResult).toHaveBeenLastCalledWith(second) })
  } finally {
    await b.ctx.fiber.dispose()
  }
})

it('refetches the catalog on plugin-manager changes and connection resets', async () => {
  const b = await fixture()
  try {
    await b.ctx.plugin({ inject: [...inject], apply: ctx => mountPromptTemplates(ctx, REMOTE) })
    const cardEntry = b.entry('conversation.input.overlay', TemplateCard)
    const face = (cardEntry?.inject as (id: SessionId, bound: unknown) => {
      hooks: { catalog: { getSnapshot: () => { status: string } } }
    })(sessionId, makeActions())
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

it('disposal removes the contributions, the slot entries, and the Remote mount', async () => {
  const b = await fixture()
  const fiber = await b.ctx.plugin({ inject: [...inject], apply: ctx => mountPromptTemplates(ctx, REMOTE) })
  expect(b.contributions).toHaveLength(2)
  await fiber.dispose()
  expect(b.contributions).toHaveLength(0)
  expect(b.entry('conversation.input.overlay', TemplateCard)).toBeUndefined()
  expect(b.entry('conversation.input.overlay', EnhanceCard)).toBeUndefined()
  expect(b.entry('conversation.input.dock', PlaceholderNavigator)).toBeUndefined()
  expect(b.entry('conversation.input.dock', EnhanceRestoreDock)).toBeUndefined()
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
