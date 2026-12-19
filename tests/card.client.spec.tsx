// @vitest-environment jsdom
/**
 * Template picker dialog behavior: catalog states, search filtering,
 * keyboard and pointer picking, insert failure, modal dismissal, and
 * focus return.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { bindSnapshotSelector, makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import type { InputActions, InputState } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { PromptTemplateCatalog } from '@deepseek-ai/dsh-prompt-templates/types'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { en } from '../src/client/locales.ts'
import type { CatalogState } from '../src/client/catalog.ts'
import { createPromptTemplatesStore } from '../src/client/store.ts'
import { PromptTemplatesModalHost, type PromptTemplatesModalHostProps } from '../src/client/PromptTemplatesModalHost.tsx'

// jsdom has no scrollIntoView; the card calls it on the highlighted row.
Element.prototype.scrollIntoView = vi.fn()

afterEach(cleanup)

const sid = (id: string): SessionId => id as SessionId

const catalog: PromptTemplateCatalog = {
  templates: [
    {
      name: 'review', description: 'Review a change', body: 'Review [target]',
      placeholders: ['target'], source: 'project', path: '/repo/.dsh/prompts/review.md',
    },
    {
      name: 'summarize', description: 'Summarize notes', body: 'Summarize [topic]',
      placeholders: ['topic'], source: 'user', path: '/home/u/.dsh/prompts/summarize.md',
    },
  ],
  diagnostics: [],
}

const idleInput: InputState = {
  draft: '', attachmentIds: [], draftRev: 0, phase: 'idle', occurrences: [], queue: [], submitting: false, notices: [],
}

function setup(options: {
  catalogState?: CatalogState
  insertResult?: boolean
  open?: boolean
} = {}) {
  const store = createPromptTemplatesStore().create()
  if (options.open !== false) store.actions.openCard()
  const catalogStore = createSnapshotStore<CatalogState>(options.catalogState ?? { status: 'ready', catalog })
  const inputStore = createSnapshotStore<InputState>(idleInput)
  const captureInsertion = vi.fn(() => ({ start: 2, end: 2, draftRev: 0 }))
  const insertText = vi.fn(() => options.insertResult ?? true)
  const inputActions = { captureInsertion, insertText } as unknown as InputActions
  const refresh = vi.fn()
  const focusComposer = vi.fn()
  const notify = vi.fn()
  const props = {
    sessionId: sid('s1'),
    useStore: bindSnapshotSelector(store),
    actions: store.actions,
    useInput: bindSnapshotSelector(inputStore),
    inputActions,
    useCatalog: bindSnapshotSelector(catalogStore),
    refresh,
    setMode: vi.fn(),
    setIncludeContext: vi.fn(),
    enhanceAgain: vi.fn(),
    cancelEnhance: vi.fn(),
    discardEnhance: vi.fn(),
    getInputState: () => inputStore.getSnapshot(),
    focusComposer,
    notify,
    t: makeTranslate(en),
  } as unknown as PromptTemplatesModalHostProps
  const view = render(<PromptTemplatesModalHost {...props} />)
  return { store, catalogStore, captureInsertion, insertText, refresh, focusComposer, notify, view }
}

describe('Template picker dialog', () => {
  it('renders nothing while closed', () => {
    setup({ open: false })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('renders catalog rows in a body-portaled dialog and focuses search on open', () => {
    const { view } = setup()
    const dialog = screen.getByRole('dialog', { name: 'Prompt templates' })
    expect(document.body.contains(dialog)).toBe(true)
    expect(view.container.contains(dialog)).toBe(false)
    expect(screen.getByRole('option', { name: /review/ })).toBeTruthy()
    expect(screen.getByRole('option', { name: /summarize/ })).toBeTruthy()
    expect(screen.getByText('Project')).toBeTruthy()
    expect(screen.getByText('User')).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByLabelText('Search prompt templates'))
  })

  it('filters by fuzzy name and description substring', () => {
    setup()
    const search = screen.getByLabelText('Search prompt templates')
    fireEvent.change(search, { target: { value: 'rvw' } })
    expect(screen.getByRole('option', { name: /review/ })).toBeTruthy()
    expect(screen.queryByRole('option', { name: /summarize/ })).toBeNull()
    fireEvent.change(search, { target: { value: 'notes' } })
    expect(screen.getByRole('option', { name: /summarize/ })).toBeTruthy()
    expect(screen.queryByRole('option', { name: /review/ })).toBeNull()
    fireEvent.change(search, { target: { value: 'nothing-matches' } })
    expect(screen.getByText('No templates match your search')).toBeTruthy()
  })

  it('picking inserts the body at the captured span, records the instance, closes, and refocuses', () => {
    const { store, captureInsertion, insertText, focusComposer } = setup()
    fireEvent.click(screen.getByRole('option', { name: /review/ }))
    expect(captureInsertion).toHaveBeenCalledTimes(1)
    expect(insertText).toHaveBeenCalledWith('Review [target]', { start: 2, end: 2, draftRev: 0 })
    expect(store.getSnapshot()).toEqual({
      cardOpen: false,
      active: { templateName: 'review', placeholders: ['target'] },
      enhanceStatus: 'idle',
      enhanceMode: 'rapikan',
      enhanceIncludeContext: false,
      enhanceOriginal: '',
      enhanceEnhanced: '',
      enhanceChanges: [],
      enhanceAddedPlaceholders: [],
      enhanceDraftRev: 0,
      enhanceHasReferences: false,
      enhanceErrorMessage: null,
      appliedOriginal: null,
    })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(focusComposer).toHaveBeenCalledTimes(1)
  })

  it('a refused insert keeps the dialog open and notifies', () => {
    const { store, notify, focusComposer } = setup({ insertResult: false })
    fireEvent.click(screen.getByRole('option', { name: /review/ }))
    expect(store.getSnapshot().cardOpen).toBe(true)
    expect(store.getSnapshot().active).toBeNull()
    expect(screen.getByRole('dialog', { name: 'Prompt templates' })).toBeTruthy()
    expect(notify).toHaveBeenCalledWith('The template could not be inserted. The draft may have changed; try again.')
    expect(focusComposer).not.toHaveBeenCalled()
  })

  it('keyboard: arrows move the highlight, Enter picks, Escape closes with focus return', () => {
    const { store, insertText, focusComposer } = setup()
    const search = screen.getByLabelText('Search prompt templates')
    fireEvent.keyDown(search, { key: 'ArrowDown' })
    fireEvent.keyDown(search, { key: 'Enter' })
    expect(insertText).toHaveBeenCalledWith('Summarize [topic]', expect.anything())
    expect(store.getSnapshot().active?.templateName).toBe('summarize')
    expect(focusComposer).toHaveBeenCalledTimes(1)

    act(() => { store.actions.openCard() })
    const searchAgain = screen.getByLabelText('Search prompt templates')
    fireEvent.keyDown(searchAgain, { key: 'Escape' })
    expect(store.getSnapshot().cardOpen).toBe(false)
    expect(focusComposer).toHaveBeenCalledTimes(2)
  })

  it('shows loading, empty, and error states; retry and refresh refetch', () => {
    const { catalogStore, refresh } = setup({ catalogState: { status: 'loading' } })
    expect(screen.getByText('Loading templates…')).toBeTruthy()

    act(() => { catalogStore.set({ status: 'ready', catalog: { templates: [], diagnostics: [] } }) })
    expect(screen.getByText(/Add Markdown files to \.dsh\/prompts/)).toBeTruthy()

    act(() => { catalogStore.set({ status: 'error', message: 'boom' }) })
    expect(screen.getByRole('alert').textContent).toContain('boom')
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(refresh).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: 'Refresh templates' }))
    expect(refresh).toHaveBeenCalledTimes(2)
  })

  it('surfaces diagnostics with count and first message', () => {
    setup({
      catalogState: {
        status: 'ready',
        catalog: { templates: catalog.templates, diagnostics: [{ path: '/x/bad.md', message: 'no name' }] },
      },
    })
    const summary = screen.getByText('1 template file was skipped')
    expect(summary).toBeTruthy()
    fireEvent.click(summary)
    expect(screen.getByText('/x/bad.md: no name')).toBeTruthy()
  })

  it('mask click and the footer Close button dismiss with focus return', () => {
    const { store, focusComposer } = setup()
    const dialog = screen.getByRole('dialog', { name: 'Prompt templates' })
    const mask = dialog.parentElement?.firstElementChild
    if (mask === null || mask === undefined) throw new Error('expected a modal mask')
    fireEvent.click(mask)
    expect(store.getSnapshot().cardOpen).toBe(false)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(focusComposer).toHaveBeenCalledTimes(1)

    act(() => { store.actions.openCard() })
    const closeButtons = screen.getAllByRole('button', { name: 'Close' })
    expect(closeButtons).toHaveLength(2)
    fireEvent.click(closeButtons[1] as HTMLElement)
    expect(store.getSnapshot().cardOpen).toBe(false)
    expect(focusComposer).toHaveBeenCalledTimes(2)
  })
})
