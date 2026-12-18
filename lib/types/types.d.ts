/** JSON-safe inputs and results of the experimental prompt-templates Remote namespace. */
import type { SessionId } from '@deepseek-ai/dsh-session/types';
declare module '@deepseek-ai/dsh-typert-protocol' {
    interface RemoteErrorDetailsMap {
        /** No live Session has the requested identity; opening the Session resolves it. */
        'promptTemplates/session-not-found': {
            readonly reason: string;
        };
    }
}
/** Root a prompt template was read from. */
export type PromptTemplateSource = 'project' | 'user';
/** One prompt template ready for a Client to insert into a composer. */
export interface PromptTemplateEntry {
    /** Template name, unique within the catalog; a project template shadows a user template of the same name. */
    readonly name: string;
    /** One-line summary from frontmatter; empty when the file declares none. */
    readonly description: string;
    /** Template text with frontmatter removed and leading and trailing blank lines trimmed. */
    readonly body: string;
    /** Unique `[name]` placeholder names in first-occurrence order. */
    readonly placeholders: readonly string[];
    /** Root the template file was read from. */
    readonly source: PromptTemplateSource;
    /** Absolute path of the template file. */
    readonly path: string;
}
/** One skipped file or root problem found while listing prompt templates. */
export interface PromptTemplateDiagnostic {
    /** Absolute path of the file, or of the root for a root-level problem. */
    readonly path: string;
    /** What was skipped and why, naming the limit or rule that applied. */
    readonly message: string;
}
/** Every prompt template visible to one Session, with the files discovery skipped. */
export interface PromptTemplateCatalog {
    /** Templates sorted by name ascending, project entries shadowing user entries of the same name. */
    readonly templates: readonly PromptTemplateEntry[];
    /** Skipped files and root problems, project root first, then user root. */
    readonly diagnostics: readonly PromptTemplateDiagnostic[];
}
/** One prompt-template listing for the Session whose working directory selects the project root. */
export interface PromptTemplatesListRequest {
    /** Session whose live working directory selects the project prompt root. */
    readonly sessionId: SessionId;
}
//# sourceMappingURL=types.d.ts.map