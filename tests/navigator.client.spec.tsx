// @vitest-environment jsdom
/**
 * Placeholder navigator behavior: remaining derivation from the live
 * draft, fill-all against a driven editor model, manual-edit updates,
 * empty-value deletion, and dismissal.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { bindSnapshotSelector, makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import type { InputActions, InputState } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { en } from '../src/client/locales.ts'
import { createPromptTemplatesStore } from '../src/client/store.ts'
import { PlaceholderNavigator, type PlaceholderNavigatorProps } from '../src/client/PlaceholderNavigator.tsx'

afterEach(cleanup)

const sid = (id: string): SessionId => id as SessionId

const baseState = (draft: string, draftRev: number): InputState => ({
  draft, attachmentIds: [], draftRev, phase: 'idle', occurrences: [], queue: [], submitting: false, notices: [],
})

function setup(initialDraft: string, placeholders: string[] = ['target', 'path'], refuseInserts = false) {
  const store = createPromptTemplatesStore().create()
  store.actions.setActive({ templateName: 'review', placeholders })
  const inputStore = createSnapshotStore<InputState>(baseState(initialDraft, 0))
  // Driven editor model: plain-text draft, insertText splices detect
  // coordinates (identical to clipboard here; chip conversion is covered
  // by the fill spec) and republishes the snapshot.
  const insertText = vi.fn((text: string, span: { start: number; end: number; draftRev: number }): boolean => {
    if (refuseInserts) return false
    const state = inputStore.getSnapshot()
    if (span.draftRev !== state.draftRev) return false
    const draft = state.draft.slice(0, span.start) + text + state.draft.slice(span.end)
    inputStore.set(baseState(draft, state.draftRev + 1))
    return true
  })
  const inputActions = { insertText } as unknown as InputActions
  const notify = vi.fn()
  const props = {
    sessionId: sid('s1'),
    useStore: bindSnapshotSelector(store),
    actions: store.actions,
    useInput: bindSnapshotSelector(inputStore),
    inputActions,
    getInputState: () => inputStore.getSnapshot(),
    notify,
    t: makeTranslate(en),
  } as unknown as PlaceholderNavigatorProps
  const view = render(<PlaceholderNavigator {...props} />)
  return { store, inputStore, insertText, notify, view }
}

describe('PlaceholderNavigator', () => {
  it('lists one row per remaining placeholder', () => {
    setup('Review [target] in [path]')
    expect(screen.getByLabelText('Value for [target]')).toBeTruthy()
    expect(screen.getByLabelText('Value for [path]')).toBeTruthy()
    expect(screen.getByText('Fill in review')).toBeTruthy()
  })

  it('renders nothing without an active instance or remaining tokens', () => {
    const { store } = setup('Review [target] in [path]')
    act(() => { store.actions.clearActive() })
    expect(screen.queryByLabelText('Value for [target]')).toBeNull()
    act(() => { store.actions.setActive({ templateName: 'review', placeholders: ['target'] }) })
    expect(screen.getByLabelText('Value for [target]')).toBeTruthy()
  })

  it('Fill replaces every occurrence and drops the row', () => {
    const { inputStore, insertText } = setup('[target] and [target] in [path]')
    fireEvent.change(screen.getByLabelText('Value for [target]'), { target: { value: 'src/app.ts' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Fill' })[0] as HTMLElement)
    expect(inputStore.getSnapshot().draft).toBe('src/app.ts and src/app.ts in [path]')
    expect(insertText).toHaveBeenCalledTimes(2)
    expect(screen.queryByLabelText('Value for [target]')).toBeNull()
    expect(screen.getByLabelText('Value for [path]')).toBeTruthy()
  })

  it('Enter fills a typed value; Enter on an empty value does not delete the token', () => {
    const { inputStore } = setup('[target] [path]')
    const target = screen.getByLabelText('Value for [target]')
    fireEvent.keyDown(target, { key: 'Enter' })
    expect(inputStore.getSnapshot().draft).toBe('[target] [path]')
    fireEvent.change(target, { target: { value: 'x' } })
    fireEvent.keyDown(target, { key: 'Enter' })
    expect(inputStore.getSnapshot().draft).toBe('x [path]')
  })

  it('the Fill button with an empty value deletes the token', () => {
    const { inputStore } = setup('a [target] b [path]')
    fireEvent.click(screen.getAllByRole('button', { name: 'Fill' })[0] as HTMLElement)
    expect(inputStore.getSnapshot().draft).toBe('a  b [path]')
  })

  it('a manual composer edit removing a token updates the list live', () => {
    const { inputStore } = setup('[target] [path]')
    act(() => { inputStore.set(baseState('typed over [path]', 1)) })
    expect(screen.queryByLabelText('Value for [target]')).toBeNull()
    expect(screen.getByLabelText('Value for [path]')).toBeTruthy()
    act(() => { inputStore.set(baseState('typed over everything', 2)) })
    expect(screen.queryByText('Fill in review')).toBeNull()
  })

  it('dismiss clears the active instance', () => {
    const { store } = setup('[target]')
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss placeholder filling' }))
    expect(store.getSnapshot().active).toBeNull()
    expect(screen.queryByLabelText('Value for [target]')).toBeNull()
  })

  it('a refused fill notifies and keeps the row', () => {
    const { inputStore, notify } = setup('[target]', ['target'], true)
    fireEvent.change(screen.getByLabelText('Value for [target]'), { target: { value: 'x' } })
    fireEvent.click(screen.getByRole('button', { name: 'Fill' }))
    expect(inputStore.getSnapshot().draft).toBe('[target]')
    expect(notify).toHaveBeenCalledWith('The placeholder could not be filled. The draft may have changed; try again.')
    expect(screen.getByLabelText('Value for [target]')).toBeTruthy()
  })
})
