// @vitest-environment jsdom
/**
 * Enhance preview dialog and restore chip behavior: per-state rendering,
 * the draftRev race, verified whole-draft apply, reference-chip notice,
 * error surfacing, and the restore round-trip against a driven editor
 * model.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { bindSnapshotSelector, makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import type { InputActions, InputState } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { en } from '../src/client/locales.ts'
import { createPromptTemplatesStore, type EnhanceCapture, type EnhanceResultData } from '../src/client/store.ts'
import {
  EnhanceRestoreDock, replaceWholeDraft,
  type EnhanceRestoreProps,
} from '../src/client/EnhanceCard.tsx'
import { PromptTemplatesModalHost, type PromptTemplatesModalHostProps } from '../src/client/PromptTemplatesModalHost.tsx'
import type { CatalogState } from '../src/client/catalog.ts'

afterEach(cleanup)

const sid = (id: string): SessionId => id as SessionId

const baseState = (draft: string, draftRev: number, occurrences: InputState['occurrences'] = []): InputState => ({
  draft, attachmentIds: [], draftRev, phase: 'idle', occurrences, queue: [], submitting: false, notices: [],
})

const occurrence = (offset: number, length: number, clipboardText: string): InputState['occurrences'][number] => ({
  occurrenceId: 1, source: 'test', ref: clipboardText, offset, length, label: clipboardText, clipboardText,
})

const capture = (over: Partial<EnhanceCapture> = {}): EnhanceCapture => ({
  original: 'make it better', draftRev: 0, hasReferences: false, mode: 'rapikan', includeContext: false, ...over,
})

const RESULT: EnhanceResultData = {
  enhanced: 'Make it better, please.',
  changes: ['Capitalized the first word'],
  addedPlaceholders: [],
}

function setup(options: {
  draft?: string
  draftRev?: number
  occurrences?: InputState['occurrences']
} = {}) {
  const store = createPromptTemplatesStore().create()
  const inputStore = createSnapshotStore<InputState>(
    baseState(options.draft ?? 'make it better', options.draftRev ?? 0, options.occurrences ?? []),
  )
  const mode = { refuse: false, corrupt: false }
  // Driven editor model: insertText splices detect coordinates (each
  // published chip counts once) and republishes the snapshot.
  const insertText = vi.fn((text: string, span: { start: number; end: number; draftRev: number }): boolean => {
    if (mode.refuse) return false
    const state = inputStore.getSnapshot()
    if (span.draftRev !== state.draftRev) return false
    const clean = text.replace(/[\uE100-\uE11D\uFFFC]/gu, '')
    let detectLength = state.draft.length
    for (const chip of state.occurrences) detectLength -= chip.length - 1
    let draft: string
    if (span.start === 0 && span.end === detectLength) draft = clean
    else if (state.occurrences.length === 0) draft = state.draft.slice(0, span.start) + clean + state.draft.slice(span.end)
    else return false
    if (mode.corrupt) draft += '!'
    inputStore.set(baseState(draft, state.draftRev + 1))
    return true
  })
  const inputActions = { insertText } as unknown as InputActions
  const focusComposer = vi.fn()
  const notify = vi.fn()
  const setMode = vi.fn((next: EnhanceCapture['mode']) => { store.actions.setEnhanceMode(next) })
  const setIncludeContext = vi.fn((next: boolean) => { store.actions.setIncludeContext(next) })
  const enhanceAgain = vi.fn()
  const cancelEnhance = vi.fn(() => { store.actions.discardEnhance() })
  const discardEnhance = vi.fn(() => { store.actions.discardEnhance() })
  const getInputState = () => inputStore.getSnapshot()
  const catalogStore = createSnapshotStore<CatalogState>({ status: 'idle' })
  const writeText = vi.fn(async () => {})
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  const cardProps = {
    sessionId: sid('s1'),
    useStore: bindSnapshotSelector(store),
    actions: store.actions,
    useInput: bindSnapshotSelector(inputStore),
    inputActions,
    useCatalog: bindSnapshotSelector(catalogStore),
    refresh: vi.fn(),
    setMode,
    setIncludeContext,
    enhanceAgain,
    cancelEnhance,
    discardEnhance,
    getInputState,
    focusComposer,
    notify,
    t: makeTranslate(en),
  } as unknown as PromptTemplatesModalHostProps
  const restoreProps = {
    sessionId: sid('s1'),
    useStore: bindSnapshotSelector(store),
    actions: store.actions,
    useInput: bindSnapshotSelector(inputStore),
    inputActions,
    getInputState,
    focusComposer,
    notify,
    t: makeTranslate(en),
  } as unknown as EnhanceRestoreProps
  const view = render(
    <>
      <PromptTemplatesModalHost {...cardProps} />
      <EnhanceRestoreDock {...restoreProps} />
    </>,
  )
  const toPreview = (over: Partial<EnhanceCapture> = {}, result: EnhanceResultData = RESULT) => {
    act(() => {
      store.actions.startEnhance(capture(over))
      store.actions.setEnhanceResult(result)
    })
  }
  return {
    store, inputStore, insertText, mode, focusComposer, notify, writeText,
    setMode, setIncludeContext, enhanceAgain, cancelEnhance, discardEnhance, toPreview, view,
  }
}

describe('Enhance preview dialog', () => {
  it('renders no dialog while idle', () => {
    setup()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Apply' })).toBeNull()
    expect(screen.queryByText('Enhancing your draft…')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Restore original' })).toBeNull()
  })

  it('running shows progress and the original; Cancel closes without touching the draft', () => {
    const { store, inputStore, insertText, cancelEnhance, focusComposer } = setup()
    act(() => { store.actions.startEnhance(capture()) })
    expect(screen.getByRole('dialog', { name: 'Enhance prompt' })).toBeTruthy()
    expect(screen.getByText('Enhancing your draft…')).toBeTruthy()
    expect(screen.queryByText('make it better')).toBeNull()
    fireEvent.click(screen.getByRole('tab', { name: 'Original' }))
    expect(screen.getByText('make it better')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(cancelEnhance).toHaveBeenCalledTimes(1)
    expect(store.getSnapshot().enhanceStatus).toBe('idle')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByText('Enhancing your draft…')).toBeNull()
    expect(insertText).not.toHaveBeenCalled()
    expect(inputStore.getSnapshot().draft).toBe('make it better')
    expect(focusComposer).toHaveBeenCalledTimes(1)
  })

  it('preview tabs show enhanced, original, and changes one section at a time', () => {
    const { toPreview, view } = setup()
    toPreview({}, { ...RESULT, addedPlaceholders: ['target', 'chain'] })
    const dialog = screen.getByRole('dialog', { name: 'Enhance prompt' })
    expect(document.body.contains(dialog)).toBe(true)
    expect(view.container.contains(dialog)).toBe(false)
    expect(screen.getByRole('tab', { name: 'Enhanced' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByText('Make it better, please.')).toBeTruthy()
    expect(screen.queryByText('make it better')).toBeNull()
    expect(screen.queryByText('Capitalized the first word')).toBeNull()
    expect(screen.getByText('New placeholders to fill in: [target], [chain]')).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: 'Original' }))
    expect(screen.getByText('make it better')).toBeTruthy()
    expect(screen.queryByText('Make it better, please.')).toBeNull()
    fireEvent.click(screen.getByRole('tab', { name: 'Changes' }))
    expect(screen.getByText('Capitalized the first word')).toBeTruthy()
    expect(screen.queryByText('make it better')).toBeNull()
    expect(screen.getByRole('button', { name: 'Apply' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Enhance again' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Discard' })).toBeTruthy()
  })

  it('mode and context selection update the store without running', () => {
    const { store, setMode, setIncludeContext, enhanceAgain, toPreview } = setup()
    toPreview()
    expect(screen.getByRole('button', { name: 'Rapikan' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Detail' }))
    expect(setMode).toHaveBeenCalledWith('detail')
    expect(store.getSnapshot().enhanceMode).toBe('detail')
    expect(screen.getByRole('button', { name: 'Detail' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByLabelText('Include session context'))
    expect(setIncludeContext).toHaveBeenCalledWith(true)
    expect(store.getSnapshot().enhanceIncludeContext).toBe(true)
    expect(enhanceAgain).not.toHaveBeenCalled()
  })

  it('Apply replaces the whole draft, records the original, and offers Restore', () => {
    const { store, inputStore, insertText, focusComposer, toPreview } = setup()
    toPreview()
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))
    expect(insertText).toHaveBeenCalledWith('Make it better, please.', { start: 0, end: 14, draftRev: 0 })
    expect(inputStore.getSnapshot().draft).toBe('Make it better, please.')
    expect(store.getSnapshot().enhanceStatus).toBe('idle')
    expect(store.getSnapshot().appliedOriginal).toBe('make it better')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Apply' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Restore original' })).toBeTruthy()
    expect(focusComposer).toHaveBeenCalledTimes(1)
  })

  it('Apply registers added placeholders on the active instance for the navigator', () => {
    const { store, toPreview } = setup()
    toPreview({}, {
      enhanced: 'Measure [provider] on [chain].',
      changes: ['Missing facts became placeholders'],
      addedPlaceholders: ['provider', 'chain'],
    })
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))
    expect(store.getSnapshot().active).toEqual({
      templateName: 'Enhance prompt',
      placeholders: ['provider', 'chain'],
    })
  })

  it('Apply merges added placeholders into an existing active instance', () => {
    const { store, toPreview } = setup()
    act(() => { store.actions.setActive({ templateName: 'review', placeholders: ['target'] }) })
    toPreview({}, {
      enhanced: 'Review [target] on [chain].',
      changes: ['Missing fact became a placeholder'],
      addedPlaceholders: ['chain', 'target'],
    })
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))
    expect(store.getSnapshot().active).toEqual({
      templateName: 'review',
      placeholders: ['target', 'chain'],
    })
  })

  it('typing during enhance makes the preview stale, copyable, and never overwritten', async () => {
    const { inputStore, insertText, writeText, toPreview } = setup()
    toPreview()
    act(() => { inputStore.set(baseState('make it better and more', 1)) })
    expect(screen.getByText(/The draft changed while enhancing/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Apply' })).toBeNull()
    // The enhanced text stays on screen and copies without applying.
    expect(screen.getByText('Make it better, please.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Copy enhanced text' }))
    expect(writeText).toHaveBeenCalledWith('Make it better, please.')
    await act(async () => { await Promise.resolve() })
    expect(screen.getByRole('button', { name: 'Copied' })).toBeTruthy()
    expect(insertText).not.toHaveBeenCalled()
    expect(inputStore.getSnapshot().draft).toBe('make it better and more')
  })

  it('a refused insert keeps the preview open and notifies', () => {
    const { store, mode, notify, toPreview } = setup()
    mode.refuse = true
    toPreview()
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))
    expect(store.getSnapshot().enhanceStatus).toBe('preview')
    expect(store.getSnapshot().appliedOriginal).toBeNull()
    expect(screen.getByRole('button', { name: 'Apply' })).toBeTruthy()
    expect(notify).toHaveBeenCalledWith(
      'The enhanced text could not be applied. The draft may have changed; the preview is still open.',
    )
  })

  it('an unverifiable insert keeps the preview open instead of claiming success', () => {
    const { store, mode, notify, toPreview } = setup()
    mode.corrupt = true
    toPreview()
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))
    expect(store.getSnapshot().enhanceStatus).toBe('preview')
    expect(store.getSnapshot().appliedOriginal).toBeNull()
    expect(notify).toHaveBeenCalledWith(
      'The enhanced text could not be applied. The draft may have changed; the preview is still open.',
    )
    // The wrong edit moved the revision, so the preview now reads stale:
    // Apply retires and the enhanced text stays copyable.
    expect(screen.getByText(/The draft changed while enhancing/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Apply' })).toBeNull()
    expect(screen.getByText('Make it better, please.')).toBeTruthy()
  })

  it('a reference-chip draft shows the replace notice and folds the span', () => {
    const { inputStore, insertText, toPreview } = setup({
      draft: '@notes.md hi',
      occurrences: [occurrence(0, 9, '@notes.md')],
    })
    toPreview({ original: '@notes.md hi', hasReferences: true })
    expect(screen.getByText('Applying replaces the whole draft, including its reference chips.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))
    // Clipboard length 12 folds over the 9-wide chip to a 4-wide detect span.
    expect(insertText).toHaveBeenCalledWith('Make it better, please.', { start: 0, end: 4, draftRev: 0 })
    expect(inputStore.getSnapshot().draft).toBe('Make it better, please.')
  })

  it('error state shows the Remote message; Retry re-runs and Discard closes', () => {
    const { store, enhanceAgain, discardEnhance } = setup()
    act(() => {
      store.actions.startEnhance(capture())
      store.actions.setEnhanceError('No model route is configured for this session.')
    })
    expect(screen.getByRole('alert').textContent).toContain('Could not enhance the draft')
    expect(screen.getByRole('alert').textContent).toContain('No model route is configured for this session.')
    expect(screen.queryByRole('button', { name: 'Apply' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(enhanceAgain).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }))
    expect(discardEnhance).toHaveBeenCalledTimes(1)
    expect(store.getSnapshot().enhanceStatus).toBe('idle')
  })

  it('Enhance again refreshes the preview against the same original', () => {
    const { store, enhanceAgain, toPreview } = setup()
    enhanceAgain.mockImplementation(() => {
      const state = store.getSnapshot()
      store.actions.startEnhance({
        original: state.enhanceOriginal,
        draftRev: state.enhanceDraftRev,
        hasReferences: state.enhanceHasReferences,
        mode: state.enhanceMode,
        includeContext: state.enhanceIncludeContext,
      })
      store.actions.setEnhanceResult({ enhanced: 'Second rewrite.', changes: [], addedPlaceholders: [] })
    })
    toPreview()
    fireEvent.click(screen.getByRole('button', { name: 'Enhance again' }))
    expect(screen.getByText('Second rewrite.')).toBeTruthy()
    expect(screen.queryByText('make it better')).toBeNull()
    fireEvent.click(screen.getByRole('tab', { name: 'Original' }))
    expect(screen.getByText('make it better')).toBeTruthy()
    expect(store.getSnapshot().enhanceOriginal).toBe('make it better')
  })

  it('Discard, Escape, and mask click close without touching the draft', () => {
    const { store, inputStore, insertText, discardEnhance, focusComposer, toPreview } = setup()
    toPreview()
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }))
    expect(discardEnhance).toHaveBeenCalledTimes(1)
    expect(store.getSnapshot().enhanceStatus).toBe('idle')
    expect(insertText).not.toHaveBeenCalled()
    expect(inputStore.getSnapshot().draft).toBe('make it better')
    expect(focusComposer).toHaveBeenCalledTimes(1)

    toPreview()
    fireEvent.keyDown(screen.getByRole('dialog', { name: 'Enhance prompt' }), { key: 'Escape' })
    expect(store.getSnapshot().enhanceStatus).toBe('idle')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(focusComposer).toHaveBeenCalledTimes(2)

    toPreview()
    const dialog = screen.getByRole('dialog', { name: 'Enhance prompt' })
    const mask = dialog.parentElement?.firstElementChild
    if (mask === null || mask === undefined) throw new Error('expected a modal mask')
    fireEvent.click(mask)
    expect(store.getSnapshot().enhanceStatus).toBe('idle')
    expect(insertText).not.toHaveBeenCalled()
    expect(inputStore.getSnapshot().draft).toBe('make it better')
    expect(focusComposer).toHaveBeenCalledTimes(3)
  })
})

describe('EnhanceRestoreDock', () => {
  it('Restore round-trips the draft back to the original', () => {
    const { store, inputStore, toPreview } = setup()
    toPreview()
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))
    expect(inputStore.getSnapshot().draft).toBe('Make it better, please.')
    fireEvent.click(screen.getByRole('button', { name: 'Restore original' }))
    expect(inputStore.getSnapshot().draft).toBe('make it better')
    expect(store.getSnapshot().appliedOriginal).toBeNull()
    expect(screen.queryByRole('button', { name: 'Restore original' })).toBeNull()
  })

  it('a refused restore notifies and keeps the chip', () => {
    const { store, inputStore, mode, notify, toPreview } = setup()
    toPreview()
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))
    mode.refuse = true
    fireEvent.click(screen.getByRole('button', { name: 'Restore original' }))
    expect(notify).toHaveBeenCalledWith(
      'The original draft could not be restored. The draft may have changed; try again.',
    )
    expect(store.getSnapshot().appliedOriginal).toBe('make it better')
    expect(inputStore.getSnapshot().draft).toBe('Make it better, please.')
    expect(screen.getByRole('button', { name: 'Restore original' })).toBeTruthy()
  })

  it('the restore window ends when the draft empties', () => {
    const { store, inputStore, toPreview } = setup()
    toPreview()
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))
    expect(screen.getByRole('button', { name: 'Restore original' })).toBeTruthy()
    act(() => { inputStore.set(baseState('', 9)) })
    expect(store.getSnapshot().appliedOriginal).toBeNull()
    expect(screen.queryByRole('button', { name: 'Restore original' })).toBeNull()
  })
})

describe('replaceWholeDraft', () => {
  it('reports failure when the input state is unavailable', () => {
    expect(replaceWholeDraft({ getState: () => undefined, insertText: () => true }, 'x')).toBe(false)
  })

  it('folds reference chips and a command claim into the span end', () => {
    const state = baseState('/review @notes.md hi', 2, [occurrence(8, 9, '@notes.md')])
    const withClaim: InputState = { ...state, claim: { name: 'review', token: '/review ' } }
    const spans: { start: number; end: number; draftRev: number }[] = []
    let current: InputState = withClaim
    const applied = replaceWholeDraft({
      getState: () => current,
      insertText: (text, span) => {
        spans.push(span)
        current = baseState(text, span.draftRev + 1)
        return true
      },
    }, 'Replacement')
    expect(applied).toBe(true)
    // Clipboard length 20, minus 8 for the chip, minus 6 for the claim token.
    expect(spans).toEqual([{ start: 0, end: 6, draftRev: 2 }])
  })
})
