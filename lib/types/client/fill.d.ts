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
import type { InputState, TokenSpan } from '@deepseek-ai/dsh-client-ui-conversation/client';
/** The input-state fields placeholder arithmetic reads. */
export interface PlaceholderInput {
    /** Clipboard-text projection of the editor document. */
    readonly draft: string;
    /** Reference occurrence view of the editor's chips, in clipboard coordinates. */
    readonly occurrences: InputState['occurrences'];
    /** Claim snapshot while a command chip opens the draft; undefined otherwise. */
    readonly claim?: InputState['claim'];
}
/** One `[name]` span in clipboard coordinates. */
export interface PlaceholderSpan {
    readonly start: number;
    readonly end: number;
}
/** Live input access one fill run drives. */
export interface FillDeps {
    /**
     * Read the current input snapshot.
     * @returns the fresh snapshot, or undefined when the Session scope is gone.
     */
    getState(): InputState | undefined;
    /**
     * Replace one detect-coordinate span with plain text.
     * @param text - replacement text.
     * @param span - captured span and draft revision.
     * @returns whether the editor applied the edit.
     */
    insertText(text: string, span: TokenSpan): boolean;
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
export declare function findPlaceholderSpan(state: PlaceholderInput, name: string, from?: number): PlaceholderSpan | undefined;
/**
 * Count the fillable occurrences of one placeholder.
 * @param state - current input fields.
 * @param name - placeholder name to count.
 * @returns how many spans a fill run replaces.
 */
export declare function countPlaceholders(state: PlaceholderInput, name: string): number;
/**
 * The placeholders of one active instance that still occur in the draft.
 * @param state - current input fields.
 * @param placeholders - the active instance's placeholder names.
 * @returns the names with at least one fillable occurrence, in instance order.
 */
export declare function remainingPlaceholders(state: PlaceholderInput, placeholders: readonly string[]): readonly string[];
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
export declare function fillPlaceholder(deps: FillDeps, name: string, value: string): boolean;
//# sourceMappingURL=fill.d.ts.map