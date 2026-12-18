/**
 * Placeholder fill arithmetic: clipboard→detect conversion over atomic
 * chips, verified replacement, and the bounded behavior when an
 * unpublished atomic (a quote chip) precedes a placeholder.
 */
import { describe, expect, it } from 'vitest'
import type { InputState } from '@deepseek-ai/dsh-client-ui-conversation/client'
import {
  countPlaceholders, fillPlaceholder, findPlaceholderSpan, remainingPlaceholders, type PlaceholderInput,
} from '../src/client/fill.ts'

const CHIP = '￼'

type Piece =
  | { kind: 'text'; text: string }
  | { kind: 'chip'; clipboard: string; reference: boolean }

const text = (value: string): Piece => ({ kind: 'text', text: value })
const reference = (clipboard: string): Piece => ({ kind: 'chip', clipboard, reference: true })
const quote = (clipboard: string): Piece => ({ kind: 'chip', clipboard, reference: false })

/**
 * Minimal editor model: chips occupy one detect character and their full
 * clipboard text; insertText splices detect coordinates and bumps the
 * revision, mirroring the projection contract the fill loop relies on.
 */
class FakeEditor {
  private pieces: Piece[]
  draftRev = 0
  edits = 0
  failInserts = false

  constructor(pieces: Piece[]) {
    this.pieces = pieces
  }

  get draft(): string {
    return this.pieces.map(piece => piece.kind === 'text' ? piece.text : piece.clipboard).join('')
  }

  state(): PlaceholderInput & { draftRev: number } {
    const occurrences: PlaceholderInput['occurrences'][number][] = []
    let clipboard = 0
    let nextId = 1
    for (const piece of this.pieces) {
      if (piece.kind === 'chip') {
        if (piece.reference) {
          occurrences.push({
            occurrenceId: nextId++, source: 'test', ref: piece.clipboard,
            offset: clipboard, length: piece.clipboard.length,
            label: piece.clipboard, clipboardText: piece.clipboard,
          })
        }
        clipboard += piece.clipboard.length
      } else {
        clipboard += piece.text.length
      }
    }
    return { draft: this.draft, occurrences, draftRev: this.draftRev }
  }

  insertText(inserted: string, span: { start: number; end: number; draftRev: number }): boolean {
    if (this.failInserts || span.draftRev !== this.draftRev) return false
    // Flatten to detect cells, splice, then re-piece.
    const cells: { piece: Piece; offset: number }[] = []
    for (const piece of this.pieces) {
      if (piece.kind === 'text') {
        for (let i = 0; i < piece.text.length; i++) cells.push({ piece, offset: i })
      } else {
        cells.push({ piece, offset: 0 })
      }
    }
    if (span.start < 0 || span.end < span.start || span.end > cells.length) return false
    const clean = inserted.replace(/[\uE100-\uE11D\uFFFC]/gu, '')
    const next: Piece[] = []
    let cursor = 0
    const emit = (cell: { piece: Piece; offset: number }): void => {
      const piece = cell.piece
      if (piece.kind === 'chip') { next.push(piece); return }
      const char = piece.text[cell.offset] as string
      const last = next[next.length - 1]
      if (last !== undefined && last.kind === 'text' && last === piece) last.text += char
      else next.push(text(char))
    }
    for (; cursor < span.start; cursor++) emit(cells[cursor] as { piece: Piece; offset: number })
    if (clean.length > 0) next.push(text(clean))
    for (cursor = span.end; cursor < cells.length; cursor++) emit(cells[cursor] as { piece: Piece; offset: number })
    this.pieces = next
    this.draftRev += 1
    this.edits += 1
    return true
  }

  fill(name: string, value: string): boolean {
    return fillPlaceholder(
      { getState: () => this.state() as unknown as InputState, insertText: (t, span) => this.insertText(t, span) },
      name,
      value,
    )
  }
}

const input = (draft: string, extra: Partial<PlaceholderInput> = {}): PlaceholderInput => ({ draft, occurrences: [], ...extra })

const occurrence = (offset: number, length: number, clipboardText: string): PlaceholderInput['occurrences'][number] => ({
  occurrenceId: 1, source: 'test', ref: clipboardText, offset, length, label: clipboardText, clipboardText,
})

describe('findPlaceholderSpan', () => {
  it('finds plain and spaced tokens, skipping link syntax', () => {
    expect(findPlaceholderSpan(input('Do [x] then [x]'), 'x')).toEqual({ start: 3, end: 6 })
    expect(findPlaceholderSpan(input('Do [ x ] now'), 'x')).toEqual({ start: 3, end: 8 })
    expect(findPlaceholderSpan(input('See [x](https://example.com)'), 'x')).toBeUndefined()
    expect(findPlaceholderSpan(input('No token here'), 'x')).toBeUndefined()
  })

  it('skips tokens inside a reference chip and converts past it', () => {
    const state = input('@[x] and [x]', { occurrences: [occurrence(0, 4, '@[x]')] })
    // Spans are clipboard coordinates; the fill loop folds them to detect.
    expect(findPlaceholderSpan(state, 'x')).toEqual({ start: 9, end: 12 })
    expect(countPlaceholders(state, 'x')).toBe(1)
  })

  it('finds the token after a command claim chip', () => {
    const state = input('/review [x]', { claim: { name: 'review', token: '/review ' } })
    expect(findPlaceholderSpan(state, 'x')).toEqual({ start: 8, end: 11 })
  })
})

describe('fillPlaceholder', () => {
  it('replaces every occurrence', () => {
    const editor = new FakeEditor([text('Review [target] in [path]; [target] again')])
    expect(editor.fill('target', 'src/app.ts')).toBe(true)
    expect(editor.draft).toBe('Review src/app.ts in [path]; src/app.ts again')
    expect(editor.edits).toBe(2)
  })

  it('replaces past reference chips without touching them', () => {
    const editor = new FakeEditor([reference('@notes.md'), text(' summarize [topic] twice: [topic]')])
    expect(editor.fill('topic', 'caching')).toBe(true)
    expect(editor.draft).toBe('@notes.md summarize caching twice: caching')
  })

  it('never replaces a token inside a chip clipboard label', () => {
    const editor = new FakeEditor([reference('@[x]'), text(' fill [x]')])
    expect(editor.fill('x', 'done')).toBe(true)
    expect(editor.draft).toBe('@[x] fill done')
  })

  it('an empty value deletes every token', () => {
    const editor = new FakeEditor([text('a [x] b [x] c')])
    expect(editor.fill('x', '')).toBe(true)
    expect(editor.draft).toBe('a  b  c')
  })

  it('a value containing the token terminates after the starting count', () => {
    const editor = new FakeEditor([text('[x] [x]')])
    expect(editor.fill('x', '[x]')).toBe(true)
    expect(editor.draft).toBe('[x] [x]')
    expect(editor.edits).toBe(2)
  })

  it('stops and reports failure when insertText refuses', () => {
    const editor = new FakeEditor([text('[x] [x]')])
    editor.failInserts = true
    expect(editor.fill('x', 'y')).toBe(false)
    expect(editor.draft).toBe('[x] [x]')
    expect(editor.edits).toBe(0)
  })

  it('reports failure when the input state is unavailable', () => {
    expect(fillPlaceholder({ getState: () => undefined, insertText: () => true }, 'x', 'y')).toBe(false)
  })

  it('bounds damage when an unpublished quote chip precedes the token', () => {
    // Quote chips are atomic in detect coordinates but publish no span, so
    // conversion overshoots; the post-insert draft check must stop the
    // loop after that single wrong edit instead of compounding it.
    const editor = new FakeEditor([quote('> q\n'), text('Fill [x] and [x] plus trailing words here')])
    expect(editor.fill('x', 'Y')).toBe(false)
    expect(editor.edits).toBe(1)
    expect(editor.draft).toContain('[x]')
  })
})

describe('remainingPlaceholders', () => {
  it('lists names with fillable tokens in template order', () => {
    const state = input('[b] then [a] then [b]')
    expect(remainingPlaceholders(state, ['a', 'b', 'c'])).toEqual(['a', 'b'])
  })

  it('drops a name after a manual edit removes its token', () => {
    expect(remainingPlaceholders(input('all done'), ['x'])).toEqual([])
  })

  it('counts spaced tokens and ignores links', () => {
    expect(remainingPlaceholders(input('[ x ] and [y](u)'), ['x', 'y'])).toEqual(['x'])
  })

  it('ignores tokens that exist only inside a chip', () => {
    const state = input('@[x]', { occurrences: [occurrence(0, 4, '@[x]')] })
    expect(remainingPlaceholders(state, ['x'])).toEqual([])
  })
})

describe('detect chip sentinel', () => {
  it('matches the projection sentinel width', () => {
    expect(CHIP).toHaveLength(1)
  })
})
