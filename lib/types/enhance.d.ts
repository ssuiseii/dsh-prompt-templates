/**
 * Model-free halves of one draft enhancement: the fixed rewrite policy per
 * mode, the strict parser for the model's JSON reply, and the validator that
 * decides whether a rewritten draft may replace the original. Nothing here
 * calls a model or touches a Session, so every acceptance rule is testable
 * on plain strings.
 * @module @deepseek-ai/dsh-prompt-templates/enhance
 */
import type { EnhanceMode } from './types.ts';
/** Every rewrite mode the host accepts, in menu order. */
export declare const ENHANCE_MODES: readonly ["rapikan", "detail", "singkat"];
/** Character budget of one background-context package. */
export declare const CONTEXT_PACKAGE_MAX_CHARS = 2000;
/**
 * Whether one untrusted value names a rewrite mode.
 * @param value - candidate mode from a request.
 * @returns true when the value is one of the accepted modes.
 */
export declare function isEnhanceMode(value: unknown): value is EnhanceMode;
/**
 * Build the fixed system prompt of one enhancement call.
 * @param mode - rewrite mode selecting the policy tail.
 * @returns the shared policy plus the mode tail.
 */
export declare function buildSystemPrompt(mode: EnhanceMode): string;
/** Background facts one enhancement may carry beside its draft. */
export interface EnhanceContextPieces {
    /** Session title text, when the deployment maintains one. */
    readonly title?: string;
    /** Project name: the basename of the Session's project root. */
    readonly projectName?: string;
    /** Recent human messages of the Session, oldest first; only the last two are used. */
    readonly userMessages?: readonly string[];
}
/**
 * Assemble the bounded background-context package of one enhancement. Pieces
 * that are absent or blank are omitted; the package never exceeds the
 * character budget, cutting message text first.
 * @param pieces - gathered background facts.
 * @param maxChars - character budget of the whole package.
 * @returns the package text, or undefined when no piece survives.
 */
export declare function buildContextPackage(pieces: EnhanceContextPieces, maxChars?: number): string | undefined;
/**
 * Build the single user message of one enhancement call: an optional
 * background-context block, then the draft inside its tags. Tag closers
 * inside either text are escaped so neither can break out of its block.
 * @param draft - draft prompt text to rewrite.
 * @param contextPackage - bounded background package, when context was requested.
 * @returns the user message text.
 */
export declare function buildEnhanceUserMessage(draft: string, contextPackage?: string): string;
/** One parsed model reply, or the named reasons it was refused. */
export type EnhanceParseResult = {
    /** The reply held exactly one well-shaped JSON object. */
    readonly ok: true;
    /** Rewritten prompt text as the model returned it. */
    readonly enhanced: string;
    /** Change notes with surrounding whitespace removed and blank notes dropped. */
    readonly changes: string[];
} | {
    /** The reply broke the output contract. */
    readonly ok: false;
    /** Named refusal reasons, one per defect found. */
    readonly errors: string[];
};
/**
 * Parse one model reply as exactly one JSON object holding an `enhanced`
 * string and a `changes` array of strings. Fences, surrounding prose,
 * repeated members, extra or missing members, and wrong shapes all refuse.
 * @param text - complete text of the model's reply.
 * @returns the parsed rewrite, or the named refusal reasons.
 */
export declare function parseEnhanceOutput(text: string): EnhanceParseResult;
/**
 * Extract the unique `[name]` placeholder names of one text, in
 * first-occurrence order. A bracketed span immediately followed by `(` is a
 * Markdown link, not a placeholder, and empty or whitespace-only names are
 * left out.
 * @param text - text to scan.
 * @returns placeholder names, each trimmed, in first-occurrence order.
 */
export declare function placeholdersOf(text: string): string[];
/**
 * Extract the literal anchors of one text in occurrence order: 32-byte
 * hashes, 20-byte addresses, URLs with sentence punctuation trimmed off the
 * end, and code spans with their backticks.
 * @param text - text to scan.
 * @returns anchor texts in occurrence order, duplicates kept.
 */
export declare function anchorsOf(text: string): string[];
/** Whether one rewritten draft may replace its original, and why not when it may not. */
export interface EnhanceValidation {
    /** True when every acceptance rule held. */
    readonly ok: boolean;
    /** Named refusal reasons, one per defect found. */
    readonly errors: string[];
    /** Placeholder names the rewrite added, in first-occurrence order. */
    readonly addedPlaceholders: string[];
}
/**
 * Decide whether one rewritten draft may replace its original: placeholders
 * survive character for character and at least as often as they appeared,
 * literal anchors survive, the text is not fence-wrapped, its length stays
 * in bounds, and it differs from the original. Added placeholders pass only
 * in detail mode.
 * @param original - draft text before the rewrite.
 * @param enhanced - rewritten text to judge.
 * @param mode - rewrite mode the text was produced under.
 * @returns the verdict, its named refusal reasons, and the placeholders the rewrite added.
 */
export declare function validateEnhancement(original: string, enhanced: string, mode: EnhanceMode): EnhanceValidation;
//# sourceMappingURL=enhance.d.ts.map