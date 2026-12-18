import type { PromptTemplateCatalog } from './types.ts';
/** Inputs of one discovery pass over the project and user prompt roots. */
export interface PromptTemplateDiscoveryOptions {
    /** Directory holding user prompt templates (`$DSH_HOME/prompts`). */
    readonly userRoot: string;
    /** Directory holding project prompt templates (`<project>/.dsh/prompts`); `undefined` when the Session has no working directory. */
    readonly projectRoot: string | undefined;
    /** Maximum number of template files read from one root. */
    readonly maxFilesPerRoot: number;
    /** Maximum size, in bytes, of one template file. */
    readonly maxFileBytes: number;
    /** Cancellation for the pass; checked between file reads. */
    readonly signal: AbortSignal;
}
/** One parsed template file, or the reason the file was skipped. */
export type ParsedPromptTemplate = {
    /** The file holds a usable template. */
    readonly kind: 'template';
    /** Template name: the trimmed frontmatter name, or the trimmed filename stem. */
    readonly name: string;
    /** One-line summary from frontmatter; empty when the file declares none. */
    readonly description: string;
    /** Template text with frontmatter removed and leading and trailing blank lines trimmed. */
    readonly body: string;
    /** Unique `[name]` placeholder names in first-occurrence order. */
    readonly placeholders: readonly string[];
} | {
    /** The file was skipped. */
    readonly kind: 'diagnostic';
    /** What rule the file broke and that it was skipped. */
    readonly message: string;
};
/**
 * List every prompt template in the project and user roots. Project entries
 * shadow user entries of the same name, and the merged catalog is sorted by
 * name ascending.
 * @param options - roots, per-root and per-file limits, and cancellation.
 * @returns the merged catalog with one diagnostic per skipped file or root problem.
 */
export declare function discoverPromptTemplates(options: PromptTemplateDiscoveryOptions): Promise<PromptTemplateCatalog>;
/**
 * Find the project root for one working directory: the nearest ancestor
 * holding a `.git` entry, or the directory itself when no ancestor holds one.
 * @param cwd - absolute working directory to start from.
 * @param signal - cancellation, checked between ancestor probes.
 * @returns the project root directory.
 */
export declare function findProjectRoot(cwd: string, signal: AbortSignal): Promise<string>;
/**
 * Parse one prompt template file. A leading `---` block holds scalar
 * `name` and `description` lines; the name defaults to the filename stem.
 * @param content - complete file text.
 * @param filenameStem - filename without the `.md` suffix, used when frontmatter declares no name.
 * @returns the parsed template, or a diagnostic naming the rule the file broke.
 */
export declare function parsePromptTemplate(content: string, filenameStem: string): ParsedPromptTemplate;
/**
 * Extract the unique `[name]` placeholder names of one template body, in
 * first-occurrence order. A bracketed span immediately followed by `(` is a
 * Markdown link, not a placeholder, and empty or whitespace-only names are
 * left out.
 * @param body - template text to scan.
 * @returns placeholder names, each trimmed, in first-occurrence order.
 */
export declare function extractPlaceholders(body: string): readonly string[];
//# sourceMappingURL=discovery.d.ts.map