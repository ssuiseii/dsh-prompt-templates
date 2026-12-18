/**
 * Placeholder replacement over the composer's two text projections. The
 * published draft is clipboard text (reference chips expand to their
 * clipboard form), while `insertText` spans address detect text, where
 * every chip counts as one character. This module finds `[name]` spans in
 * clipboard coordinates, folds them to detect coordinates over the atomic
 * spans the input state publishes, and replaces every occurrence through
 * fresh snapshots.
 *
 * The input state publishes reference-chip spans (`occurrences`) and the
 * command claim, whose chip leads the document; both fold here. Quote
 * chips also count as one detect character, but the input state does not
 * publish their spans, so a quote before a placeholder shifts the fold.
 * Each replacement therefore verifies that the draft changed exactly as
 * the clipboard arithmetic predicted and stops at the first mismatch, so
 * an unverifiable draft takes at most one wrong edit (one undo step)
 * instead of a run of them.
 */
import type { InputState, TokenSpan } from '@deepseek-ai/dsh-client-ui-conversation/client'

/** The input-state fields placeholder arithmetic reads. */
export interface PlaceholderInput {
  /** Clipboard-text projection of the editor document. */
  readonly draft: string
  /** Reference occurrence view of the editor's chips, in clipboard coordinates. */
  readonly occurrences: InputState['occurrences']
  /** Claim snapshot while a command chip opens the draft; undefined otherwise. */
  readonly claim?: InputState['claim']
}

/** One atomic chip span in clipboard coordinates; it occupies one detect character. */
interface AtomicSpan {
  readonly start: number
  readonly end: number
}

/** One `[name]` span in clipboard coordinates. */
export interface PlaceholderSpan {
  readonly start: number
  readonly end: number
}

/** Live input access one fill run drives. */
export interface FillDeps {
  /**
   * Read the current input snapshot.
   * @returns the fresh snapshot, or undefined when the Session scope is gone.
   */
  getState(): InputState | undefined
  /**
   * Replace one detect-coordinate span with plain text.
   * @param text - replacement text.
   * @param span - captured span and draft revision.
   * @returns whether the editor applied the edit.
   */
  insertText(text: string, span: TokenSpan): boolean
}

/** Characters the editor strips from inserted text (its reference placeholders). */
const STRIPPED_FROM_INSERT = /[\uE100-\uE11D\uFFFC]/gu

/** Atomic chip spans the input state publishes, in clipboard coordinates. */
function atomicSpans(state: PlaceholderInput): readonly AtomicSpan[] {
  const spans: AtomicSpan[] = state.occurrences.map(occurrence => ({
    start: occurrence.offset,
    end: occurrence.offset + occurrence.length,
  }))
  const token = state.claim?.token.trimEnd()
  if (token !== undefined && token !== '' && state.draft.startsWith(token)) {
    spans.push({ start: 0, end: token.length })
  }
  return spans.sort((left, right) => left.start - right.start)
}

/** Whether one clipboard span overlaps any atomic chip span. */
function intersectsAtomic(span: PlaceholderSpan, atomics: readonly AtomicSpan[]): boolean {
  return atomics.some(atomic => span.start < atomic.end && atomic.start < span.end)
}

/**
 * Find the first placeholder span for one name at or after a clipboard offset.
 * The scan mirrors the Host extraction: a bracketed span whose trimmed
 * content equals the name, excluding a span immediately followed by `(`
 * (a Markdown link), and skipping spans inside atomic chips.
 * @param state - current input fields.
 * @param name - placeholder name to find.
 * @param from - clipboard offset to start scanning from.
 * @returns the span, or undefined when no fillable occurrence remains.
 */
export function findPlaceholderSpan(
  state: PlaceholderInput,
  name: string,
  from = 0,
): PlaceholderSpan | undefined {
  const atomics = atomicSpans(state)
  let open = state.draft.indexOf('[', from)
  while (open !== -1) {
    const close = state.draft.indexOf(']', open + 1)
    if (close === -1) return undefined
    const inner = state.draft.slice(open + 1, close)
    if (!inner.includes('[') && !inner.includes('\n') && inner.trim() === name
      && state.draft[close + 1] !== '(') {
      const span = { start: open, end: close + 1 }
      if (!intersectsAtomic(span, atomics)) return span
    }
    open = state.draft.indexOf('[', open + 1)
  }
  return undefined
}

/**
 * Count the fillable occurrences of one placeholder.
 * @param state - current input fields.
 * @param name - placeholder name to count.
 * @returns how many spans a fill run replaces.
 */
export function countPlaceholders(state: PlaceholderInput, name: string): number {
  let count = 0
  let from = 0
  while (true) {
    const span = findPlaceholderSpan(state, name, from)
    if (span === undefined) return count
    count += 1
    from = span.end
  }
}

/**
 * The placeholders of one active instance that still occur in the draft.
 * @param state - current input fields.
 * @param placeholders - the active instance's placeholder names.
 * @returns the names with at least one fillable occurrence, in instance order.
 */
export function remainingPlaceholders(
  state: PlaceholderInput,
  placeholders: readonly string[],
): readonly string[] {
  return placeholders.filter(name => findPlaceholderSpan(state, name) !== undefined)
}

/** Fold one clipboard offset to detect coordinates over the atomic spans before it. */
function toDetectOffset(clipboardOffset: number, atomics: readonly AtomicSpan[]): number {
  let detect = clipboardOffset
  for (const atomic of atomics) {
    if (atomic.end <= clipboardOffset) detect -= atomic.end - atomic.start - 1
  }
  return detect
}

/**
 * Replace every fillable occurrence of one placeholder with a value.
 * Each replacement reads a fresh snapshot, folds the span to detect
 * coordinates, applies one `insertText`, and verifies the resulting
 * draft against the clipboard prediction. The run replaces at most the
 * occurrences present when it started, so a value holding the token
 * itself still terminates.
 * @param deps - live input access.
 * @param name - placeholder name to fill.
 * @param value - replacement text; empty deletes the token.
 * @returns whether every starting occurrence was replaced and verified.
 */
export function fillPlaceholder(deps: FillDeps, name: string, value: string): boolean {
  const initial = deps.getState()
  if (initial === undefined) return false
  const total = countPlaceholders(initial, name)
  const clean = value.replace(STRIPPED_FROM_INSERT, '')
  for (let replaced = 0; replaced < total; replaced += 1) {
    const state = deps.getState()
    if (state === undefined) return false
    const span = findPlaceholderSpan(state, name)
    if (span === undefined) return true
    const atomics = atomicSpans(state)
    const expected = state.draft.slice(0, span.start) + clean + state.draft.slice(span.end)
    const applied = deps.insertText(value, {
      start: toDetectOffset(span.start, atomics),
      end: toDetectOffset(span.end, atomics),
      draftRev: state.draftRev,
    })
    if (!applied) return false
    if (deps.getState()?.draft !== expected) return false
  }
  return true
}
